// Creates the central database on server start when it is missing, the way customer
// databases are created by onboarding: CREATE DATABASE IF NOT EXISTS, then the tables.
//
// The tables are built only when the database has none. A database that already has
// tables is never changed here. Upgrades of an existing database are done with migration files.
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

/**
 * Makes sure the central database exists and has its tables.
 * conn: a connection opened without a database, with multipleStatements on.
 * Returns { created, tables }: created is true when the tables were built now.
 */
export async function ensureCentralDb (conn, dbName, sql) {
  if (!DB_NAME_RE.test(String(dbName ?? ''))) throw new Error(`"${dbName}" is not a valid database name`)
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  const [[{ n }]] = await conn.query(
    'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?', [dbName])
  if (Number(n) > 0) return { created: false, tables: Number(n) }
  await conn.query(`USE \`${dbName}\``)
  await conn.query(centralSchemaFor(sql))
  const [[{ n: built }]] = await conn.query(
    'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = ?', [dbName])
  return { created: true, tables: Number(built) }
}

/** Reads the central schema files (CENTRAL_SCHEMA_FILES) from the myorbix-db folder as one SQL text. */
export async function readCentralSchema (rootDir) {
  const parts = await Promise.all(CENTRAL_SCHEMA_FILES.map((f) => readFile(join(rootDir, f), 'utf8')))
  return parts.join('\n')
}

/** Opens its own connection from the settings, runs ensureCentralDb and closes it. */
export async function setUpCentralDb (cfg, sql) {
  const conn = await mysql.createConnection({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password,
    multipleStatements: true, ...secureOptions(cfg.host)
  })
  try {
    return await ensureCentralDb(conn, cfg.centralDb, sql)
  } finally {
    await conn.end()
  }
}
