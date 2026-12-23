// Data sources: the plant databases MyOrbix reads readings from, kept in the customer's own database
// (data_source, customer-schema.sql). A plant may have several (additives, PLC, lab ...). Passwords are stored
// AES-256 encrypted (secret-box.js) and never leave the server. Connecting is done by db-connect.js (from
// Digital Loop): metadata only, unsafe addresses refused, one connection per question, short timeouts.
import { AuthError } from './auth.js'
import { ensurePlant } from './lines.js'
import { encryptSecret, decryptSecret } from './secret-box.js'
import { ENGINES, DEFAULT_PORT, REQUIRES_TLS, testConnection, listColumns } from './db-connect.js'

/** data_source.engine (db-connect.js engines) -> the database type the Studio shows. */
const STUDIO_TYPES = { mssql: 'mssql', sqlserver: 'mssql', azuresql: 'mssql', postgres: 'postgres', postgresql: 'postgres', mysql: 'mysql', mariadb: 'mysql', oracle: 'oracle' }
/** The Studio's type list -> the engine stored. */
const ENGINE_OF_TYPE = { mysql: 'mysql', mssql: 'sqlserver', postgres: 'postgres' }
const HOST_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,253}[A-Za-z0-9])?$/
const DB_NAME_RE = /^[A-Za-z0-9_$-]{1,64}$/
const NAME_MAX = 160
const USER_MAX = 160
const PASSWORD_MAX = 200
const ERROR_MAX = 500

const PUBLIC_COLUMNS = `id, plant_id, name, is_plant_database, engine, host, port, database_name, user_name,
  use_tls, password_encrypted IS NOT NULL AS has_password, last_tested_at, last_test_ok, last_test_error`

const iso = (d) => (d ? new Date(d).toISOString() : null)

/** A row as the app sees it: no password, no SSH keys. */
function publicSource (r) {
  return {
    id: r.id,
    plantId: r.plant_id,
    name: r.name,
    isPlantDatabase: Boolean(r.is_plant_database),
    engine: r.engine,
    type: STUDIO_TYPES[String(r.engine).toLowerCase()] ?? r.engine,
    host: r.host,
    port: r.port,
    database: r.database_name,
    user: r.user_name,
    useTls: Boolean(r.use_tls),
    hasPassword: Boolean(r.has_password),
    lastTest: r.last_tested_at ? { on: iso(r.last_tested_at), ok: Boolean(r.last_test_ok), error: r.last_test_error } : null
  }
}

/**
 * Checks what the user typed. password: a string to set it, undefined to keep the stored one.
 * @returns {{ name, engine, host, port, database, user, password, isPlantDatabase }}
 */
export function validateSourceInput (body) {
  const b = body && typeof body === 'object' ? body : {}
  const name = String(b.name ?? '').trim()
  if (!name || name.length > NAME_MAX) throw new AuthError(`Give the data source a name (up to ${NAME_MAX} characters).`)
  const asked = String(b.engine ?? 'mysql').toLowerCase()
  const engine = ENGINES.includes(asked) ? asked : ENGINE_OF_TYPE[asked]
  if (!engine) throw new AuthError('Choose MySQL / MariaDB, SQL Server or PostgreSQL.')
  const host = String(b.host ?? '').trim()
  if (!HOST_RE.test(host)) throw new AuthError('Enter the server name or IP address, e.g. 192.168.1.20 or sql.plant.local.')
  const port = Number(b.port || DEFAULT_PORT[engine])
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new AuthError('The port must be a number from 1 to 65535.')
  const database = String(b.database ?? '').trim()
  if (!DB_NAME_RE.test(database)) throw new AuthError('Enter the database name (letters, digits, _ $ -).')
  const user = String(b.user ?? '').trim()
  if (!user || user.length > USER_MAX || /[\u0000-\u001f]/.test(user)) throw new AuthError('Enter the database user name.')
  let password
  if (b.password !== undefined && b.password !== null && b.password !== '') {
    password = String(b.password)
    if (password.length > PASSWORD_MAX) throw new AuthError(`The password can have up to ${PASSWORD_MAX} characters.`)
  }
  return { name, engine, host, port, database, user, password, useTls: b.useTls === true, isPlantDatabase: b.isPlantDatabase === true }
}

export async function listSources (pool) {
  const [rows] = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM data_source ORDER BY name`)
  return rows.map(publicSource)
}

async function sourceRow (pool, id) {
  const n = Number(id)
  if (!Number.isInteger(n) || n < 1) throw new AuthError('Choose a data source.')
  const [[row]] = await pool.query('SELECT * FROM data_source WHERE id = ?', [n])
  if (!row) throw new AuthError('That data source no longer exists.')
  return row
}

async function nameTaken (pool, name, exceptId = 0) {
  const [[row]] = await pool.query('SELECT id FROM data_source WHERE name = ? AND id <> ?', [name, exceptId])
  return Boolean(row)
}

/** Only one source per customer is marked as the plant's main database. */
async function clearPlantDatabase (pool, exceptId) {
  await pool.query('UPDATE data_source SET is_plant_database = 0 WHERE id <> ?', [exceptId])
}

/** @returns {Promise<number>} the new source's id */
export async function createSource (pool, input, { customerName, userPkey, key }) {
  if (await nameTaken(pool, input.name)) throw new AuthError('A data source with this name already exists.')
  const plantId = await ensurePlant(pool, customerName)
  const secret = input.password === undefined ? null : encryptSecret(key, input.password)
  const [res] = await pool.query(
    `INSERT INTO data_source (plant_id, name, is_plant_database, engine, host, port, database_name, user_name, password_encrypted, use_tls, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [plantId, input.name, input.isPlantDatabase ? 1 : 0, input.engine, input.host, input.port, input.database, input.user, secret, input.useTls ? 1 : 0, userPkey ?? null, userPkey ?? null])
  if (input.isPlantDatabase) await clearPlantDatabase(pool, res.insertId)
  return res.insertId
}

export async function updateSource (pool, id, input, { userPkey, key }) {
  const row = await sourceRow(pool, id)
  if (await nameTaken(pool, input.name, row.id)) throw new AuthError('A data source with this name already exists.')
  const secret = input.password === undefined ? row.password_encrypted : encryptSecret(key, input.password)
  await pool.query(
    `UPDATE data_source SET name = ?, is_plant_database = ?, engine = ?, host = ?, port = ?, database_name = ?, user_name = ?,
            password_encrypted = ?, use_tls = ?, updated_by = ? WHERE id = ?`,
    [input.name, input.isPlantDatabase ? 1 : 0, input.engine, input.host, input.port, input.database, input.user, secret, input.useTls ? 1 : 0, userPkey ?? null, row.id])
  if (input.isPlantDatabase) await clearPlantDatabase(pool, row.id)
}

export async function deleteSource (pool, id) {
  const row = await sourceRow(pool, id)
  await pool.query('DELETE FROM data_source WHERE id = ?', [row.id])
}

/**
 * The row db-connect.js connects with, for a saved source (id) and/or a form being edited (input wins).
 * The password is decrypted here, on the server, and goes no further than db-connect.js.
 */
export async function connectionOf (pool, id, key, input = null) {
  const row = id ? await sourceRow(pool, id) : null
  const typed = input?.password !== undefined && input?.password !== null && input?.password !== ''
  const password = typed ? String(input.password) : row?.password_encrypted ? decryptSecret(key, row.password_encrypted) : ''
  const engine = input?.engine ?? row.engine
  return {
    engine,
    host: input?.host ?? row.host,
    port: input?.port ?? row.port,
    database_name: input?.database ?? row.database_name,
    username: input?.user ?? row.user_name,
    password,
    use_tls: REQUIRES_TLS.has(engine) || Boolean(input ? input.useTls : row.use_tls)
  }
}

/** Tests a connection: { ok, version, tableCount, canWrite } or { ok: false, error }. Never throws. */
export function testSource (conn, opts = {}) {
  return testConnection(conn, opts)
}

/** The tables and columns, as the Studio lists them: [{ name, key, cols: [{ n, t }] }]. */
export function readCatalog (conn, opts = {}) {
  return listColumns(conn, opts)
}

export async function recordTest (pool, id, result) {
  await pool.query('UPDATE data_source SET last_tested_at = NOW(3), last_test_ok = ?, last_test_error = ? WHERE id = ?',
    [result.ok ? 1 : 0, result.ok ? null : String(result.error).slice(0, ERROR_MAX), id])
}

/**
 * The customer's plant database (is_plant_database = 1), without any secret; null when none is set up.
 * @returns {Promise<null | { id: number, name: string, type: string, host: string, port: number, db: string }>}
 */
export async function plantDatabase (pool) {
  const [rows] = await pool.query(
    `SELECT id, name, engine, host, port, database_name FROM data_source
      WHERE is_plant_database = 1 ORDER BY id LIMIT 1`)
  const r = rows[0]
  if (!r) return null
  const engine = String(r.engine || '').toLowerCase()
  return { id: r.id, name: r.name, type: STUDIO_TYPES[engine] ?? engine, host: r.host, port: r.port, db: r.database_name }
}
