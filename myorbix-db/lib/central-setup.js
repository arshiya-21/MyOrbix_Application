// Every database is brought up to date when the server starts (24 Dec), from two files only:
//   schema/central-extra.sql   -> the central database (super admin side: customers, users, sign-ins, libraries)
//   schema/customer-schema.sql -> every customer database (<name>_orbix), the same tables for all
// Change a file and restart the server: missing tables, columns, indexes and keys are added and changed columns
// are altered, and what the file no longer has is dropped (lib/schema-sync.js) - always after a full backup of that
// database (lib/db-backup.js). Renames are named updates in lib/schema-updates.js.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import mysql from 'mysql2/promise'
import { makeBackup } from './db-backup.js'
import { parseJdbcUrl, secureOptions } from './db.js'
import { CENTRAL_UPDATES, CUSTOMER_UPDATES } from './schema-updates.js'
import { describeResult, updateDatabase } from './schema-sync.js'

/** The central database's schema file, relative to the myorbix-db folder. */
export const CENTRAL_SCHEMA_FILE = 'schema/central-extra.sql'

const DB_NAME_RE = /^[A-Za-z0-9_]{1,64}$/

/** Reads the central schema file from the myorbix-db folder. */
export const readCentralSchema = (rootDir) => readFile(join(rootDir, CENTRAL_SCHEMA_FILE), 'utf8')

const connect = (cfg, database) => mysql.createConnection({
  host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, ...(database ? { database } : {}), ...secureOptions(cfg.host)
})

/** Names of central users by pkey (first + last name, else user name), for the loop history. */
const userNamesFrom = (central, dbName) => async (pkeys) => {
  const ids = [...new Set(pkeys.map(Number).filter(Number.isInteger))]
  if (!ids.length) return new Map()
  const [rows] = await central.query(`SELECT pkey, first_name, last_name, user_name FROM \`${dbName}\`.users WHERE pkey IN (?)`, [ids])
  return new Map(rows.map((r) => [Number(r.pkey), [r.first_name, r.last_name].filter(Boolean).join(' ') || r.user_name || null]).filter(([, n]) => n))
}

/**
 * Creates the central database when it is missing and brings it, then every customer database, up to date.
 * A customer database that cannot be reached is logged and skipped; the next start tries again.
 * Returns { central: { created, tables, result }, customers: [{ name, database, result | error }] }.
 */
export async function updateAllDatabases (cfg, { centralSql, customerSql, log = () => {}, force = false }) {
  if (!DB_NAME_RE.test(String(cfg.centralDb ?? ''))) throw new Error(`"${cfg.centralDb}" is not a valid database name`)
  const dbName = cfg.centralDb
  const backup = makeBackup(cfg) // taken before any existing database is changed
  const conn = await connect(cfg)
  const out = { central: null, customers: [] }
  try {
    const [[before]] = await conn.query('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?', [dbName])
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
    await conn.query(`USE \`${dbName}\``)
    const result = await updateDatabase(conn, { kind: 'central', sql: centralSql, updates: CENTRAL_UPDATES, ctx: { customerSql }, log, force, backup })
    const [[after]] = await conn.query('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?', [dbName])
    out.central = { created: Number(before.n) === 0, tables: Number(after.n), result }
    log(describeResult(`database ${dbName} (${after.n} tables)`, result))
    for (const n of result.notes) log(`  ${n}`)

    const [customers] = await conn.query('SELECT pkey, name, db_properties FROM customers WHERE db_properties IS NOT NULL ORDER BY pkey')
    for (const c of customers) {
      let database
      try {
        const props = typeof c.db_properties === 'string' ? JSON.parse(c.db_properties) : c.db_properties
        database = parseJdbcUrl(props?.url).database
      } catch { continue } // no database made for this customer yet
      if (!DB_NAME_RE.test(String(database ?? ''))) continue
      let cc
      try {
        cc = await connect(cfg, database)
        const res = await updateDatabase(cc, {
          kind: 'customer', sql: customerSql, updates: CUSTOMER_UPDATES, ctx: { userNames: userNamesFrom(conn, dbName) }, log, force, backup
        })
        out.customers.push({ name: c.name, database, result: res })
        log(describeResult(`database ${database} (${c.name})`, res))
        for (const n of res.notes) log(`  ${n}`)
      } catch (err) {
        out.customers.push({ name: c.name, database, error: err.message })
        log(`database ${database} (${c.name}): could not be checked - ${err.message} (tried again at the next start)`)
      } finally {
        if (cc) await cc.end().catch(() => {})
      }
    }
  } finally {
    await conn.end()
  }
  return out
}
