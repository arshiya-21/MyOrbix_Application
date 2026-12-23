// Creates the central database on server start when it is missing, the way customer
// databases are created by onboarding: CREATE DATABASE IF NOT EXISTS, then the tables.
//
// The central tables are built only when the database has none. The demo account's tables
// (customer-schema.sql, the same as every customer database, as SandMan's master) are added
// when none of them is there yet. Nothing else in an existing database is changed here.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import mysql from 'mysql2/promise'
import { secureOptions } from './db.js'

/**
 * The central database, relative to the myorbix-db folder, built in this order: the central
 * design (orbix_dev_central.sql), then the tables taken from schema/orbix-schema.sql that it lacks.
 */
export const CENTRAL_SCHEMA_FILES = Object.freeze(['orbix_dev_central.sql', 'schema/central-extra.sql'])

const DB_NAME_RE = /^[A-Za-z0-9_]{1,64}$/

/** The central SQL without its own CREATE DATABASE / USE lines, so it runs in the configured database. */
export function centralSchemaFor (sql) {
  return String(sql)
    .replace(/^\s*CREATE DATABASE[^;]*;/im, '')
    .replace(/^\s*USE\s+[^;]*;/im, '')
}

/** Table names of every CREATE TABLE in the SQL, lower case, in file order. */
export function customerTableNames (sql) {
  return [...String(sql).matchAll(/^\s*CREATE TABLE (?:IF NOT EXISTS )?`?(\w+)`?/gim)].map((m) => m[1].toLowerCase())
}

const countTables = async (conn, dbName) => Number((await conn.query(
  'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?', [dbName]))[0][0].n)

/** Adds the demo account's tables when none is there; refuses a half-built set. Returns true when added. */
async function ensureDemoTables (conn, dbName, customerSql) {
  const names = customerTableNames(customerSql)
  if (!names.length) return false
  const [found] = await conn.query(
    'SELECT LOWER(table_name) AS t FROM information_schema.tables WHERE table_schema = ? AND table_name IN (?)',
    [dbName, names])
  if (found.length === names.length) return false
  if (found.length > 0) {
    const have = new Set(found.map((r) => r.t))
    throw new Error(`only some demo tables exist; missing: ${names.filter((t) => !have.has(t)).join(', ')}`)
  }
  await conn.query(`USE \`${dbName}\``)
  await conn.query(customerSql)
  return true
}

/**
 * Makes sure the central database exists with its tables and the demo account's tables.
 * conn: a connection opened without a database, with multipleStatements on.
 * Returns { created, demoTablesAdded, tables }.
 */
export async function ensureCentralDb (conn, dbName, sql, customerSql = '') {
  if (!DB_NAME_RE.test(String(dbName ?? ''))) throw new Error(`"${dbName}" is not a valid database name`)
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  const created = await countTables(conn, dbName) === 0
  if (created) {
    await conn.query(`USE \`${dbName}\``)
    await conn.query(centralSchemaFor(sql))
  }
  const demoTablesAdded = await ensureDemoTables(conn, dbName, customerSql)
  return { created, demoTablesAdded, tables: await countTables(conn, dbName) }
}

/** Reads the central schema files (CENTRAL_SCHEMA_FILES) from the myorbix-db folder as one SQL text. */
export async function readCentralSchema (rootDir) {
  const parts = await Promise.all(CENTRAL_SCHEMA_FILES.map((f) => readFile(join(rootDir, f), 'utf8')))
  return parts.join('\n')
}

/** Opens its own connection from the settings, runs ensureCentralDb and closes it. */
export async function setUpCentralDb (cfg, sql, customerSql = '') {
  const conn = await mysql.createConnection({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password,
    multipleStatements: true, ...secureOptions(cfg.host)
  })
  try {
    return await ensureCentralDb(conn, cfg.centralDb, sql, customerSql)
  } finally {
    await conn.end()
  }
}
