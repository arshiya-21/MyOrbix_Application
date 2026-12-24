// Onboard a customer, the way SandMan's createDBForCustomer does:
// customer row in the central DB, its own database with the tables, its lines,
// and the connection saved in customers.db_properties.
// Safe to run again: every step checks what is already there.
import mysql from 'mysql2/promise'
import { secureOptions } from './db.js'
import { ensurePlant, insertLine } from './lines.js'
import { CUSTOMER_UPDATES } from './schema-updates.js'
import { updateDatabase } from './schema-sync.js'
import { makeBackup } from './db-backup.js'

export const DB_NAME_RE = /^[A-Za-z0-9_]{1,64}$/
const MAX_NAME = 200
const MAX_LINE = 160

/** "MPM Demo" + "_orbix" -> "mpm_demo_orbix" */
export function defaultDbName (customerName, suffix) {
  const slug = customerName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return `${slug}${suffix}`
}

/** Returns a clean, frozen request or throws with every problem listed. */
export function validateRequest ({ name, dbName, lines, fullVersion = false }, suffix) {
  const problems = []
  const cleanName = String(name ?? '').trim()
  if (!cleanName) problems.push('--name is required')
  if (cleanName.length > MAX_NAME) problems.push(`--name is longer than ${MAX_NAME} characters`)
  const db = String(dbName ?? '').trim() || (cleanName ? defaultDbName(cleanName, suffix) : '')
  if (cleanName && !DB_NAME_RE.test(db)) problems.push(`database name "${db}" may only use letters, digits and _ (max 64)`)
  const cleanLines = [...new Set((lines ?? []).map((l) => String(l).trim()).filter(Boolean))]
  if (cleanLines.length === 0) problems.push('at least one --line is required')
  for (const l of cleanLines) if (l.length > MAX_LINE) problems.push(`line "${l}" is longer than ${MAX_LINE} characters`)
  if (problems.length) throw new Error(problems.join('\n'))
  return Object.freeze({ name: cleanName, dbName: db, lines: Object.freeze(cleanLines), fullVersion: Boolean(fullVersion) })
}

export function dbProperties (cfg, dbName) {
  return { url: `jdbc:mysql://${cfg.host}:${cfg.port}/${dbName}`, username: cfg.user, password: cfg.password }
}

async function findOrCreateCustomer (conn, central, req, actor, log) {
  const [rows] = await conn.query(
    `SELECT pkey, db_properties FROM ${central}.customers WHERE name = ? AND deleted = 0`, [req.name])
  if (rows.length) {
    const url = rows[0].db_properties?.url
    if (url && !url.endsWith(`/${req.dbName}`)) {
      throw new Error(`Customer "${req.name}" already uses another database (${url.split('/').pop()})`)
    }
    log(`customer "${req.name}" already exists (pkey ${rows[0].pkey})`)
    return rows[0].pkey
  }
  const [res] = await conn.query(
    `INSERT INTO ${central}.customers (name, is_active, full_version, created_by) VALUES (?, 1, ?, ?)`,
    [req.name, req.fullVersion ? 1 : 0, actor])
  await conn.query(
    `INSERT INTO ${central}.customer_info (customer_pkey, created_by) VALUES (?, ?)`, [res.insertId, actor])
  log(`customer "${req.name}" created (pkey ${res.insertId})`)
  return res.insertId
}

async function createCustomerDb (conn, dbId, schemaSql, log, cfg) {
  await conn.query(`CREATE DATABASE IF NOT EXISTS ${dbId} DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await conn.query(`USE ${dbId}`)
  const count = async () => (await conn.query(
    'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()'))[0][0].n
  // the same check the server runs at every start: builds an empty database, completes a half-made one
  const res = await updateDatabase(conn, { kind: 'customer', sql: schemaSql, updates: CUSTOMER_UPDATES, log, force: true, backup: makeBackup(cfg) })
  if (res.refused) throw new Error(`database ${dbId}: ${res.refused}`)
  if (res.failed.length) throw new Error(`database ${dbId} could not be completed: ${res.failed[0]}`)
  log(`database ${dbId} ready (${await count()} tables)`)
}

async function addLines (conn, customerName, lines, log) {
  const plantId = await ensurePlant(conn, customerName)
  for (const line of lines) {
    const { added } = await insertLine(conn, plantId, line)
    log(added ? `line "${line}" added` : `line "${line}" already exists`)
  }
}

/** Runs every step; returns { customerPkey, dbName, lines }. */
export async function onboardCustomer (cfg, req, schemaSql, { actor = 'onboard-cli', log = () => {} } = {}) {
  const conn = await mysql.createConnection({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, multipleStatements: true,
    ...secureOptions(cfg.host)
  })
  try {
    const central = mysql.escapeId(cfg.centralDb)
    const dbId = mysql.escapeId(req.dbName)
    const customerPkey = await findOrCreateCustomer(conn, central, req, actor, log)
    await createCustomerDb(conn, dbId, schemaSql, log, cfg)
    await addLines(conn, req.name, req.lines, log)
    await conn.query(
      `UPDATE ${central}.customers SET db_properties = ?, last_updated_by = ? WHERE pkey = ?`,
      [JSON.stringify(dbProperties(cfg, req.dbName)), actor, customerPkey])
    log('db_properties saved on the customer')
    return { customerPkey, dbName: req.dbName, lines: req.lines }
  } finally {
    await conn.end()
  }
}
