// Plant database connections of a customer (customer database, table data_source - the same rows the Studio's
// /api/data-sources reads). Managed by the company admin on Data Management → Data Connection.
// The row shape used here (uid, label, username, password, tunnel_*) is mapped to data_source's columns in
// SELECT_ROW and COLUMN below; uid is 'ds_<id>', the id the Studio uses for a data source.
// No function here returns a password, SSH private key or passphrase: `publicShape` is all that leaves.
// 23 Dec 2026: password, SSH private key and passphrase are stored encrypted (secret-box.js, AES-256-GCM). They are
// sealed in createConnection / updateConnection / saveKeyPair and opened in listConnections / getConnection, so the
// rest of the server works with plain values and the database never holds one.
import { AuthError } from './auth.js'
import { ENGINES, DEFAULT_PORT, REQUIRES_TLS } from './db-connect.js'
import { seal, open as openSecret, SecretKeyError } from './secret-box.js'
import { recordChange } from './activity.js'

const SECRET_COLUMNS = ['password', 'tunnel_private_key', 'tunnel_passphrase']

/** The row with its secrets readable (server only). A secret that cannot be opened is dropped and the reason kept. */
export function openRow (row) {
  if (!row) return row
  const out = { ...row }
  for (const c of SECRET_COLUMNS) {
    try { out[c] = openSecret(row[c]) } catch (err) { out[c] = null; out.secret_error = err.message }
  }
  return out
}

/** The fields with their secrets encrypted, ready to store. */
function sealFields (fields) {
  const out = { ...fields }
  try {
    for (const c of SECRET_COLUMNS) if (out[c] !== undefined) out[c] = seal(out[c])
  } catch (err) {
    if (err instanceof SecretKeyError) throw new AuthError(err.message)
    throw err
  }
  return out
}

const UID_RE = /^ds_(\d{1,18})$/
/** data_source column for each field of the row shape used here. */
const COLUMN = {
  label: 'name', engine: 'engine', host: 'host', port: 'port', database_name: 'database_name', username: 'user_name',
  password: 'password_encrypted', use_tls: 'use_tls', tunnel_host: 'ssh_host', tunnel_port: 'ssh_port', tunnel_user: 'ssh_user',
  tunnel_private_key: 'ssh_private_key_encrypted', tunnel_public_key: 'ssh_public_key', tunnel_passphrase: 'ssh_passphrase_encrypted'
}
const SELECT_ROW = `SELECT id AS pkey, CONCAT('ds_', id) AS uid, plant_id, name AS label,
  CASE engine WHEN 'mssql' THEN 'sqlserver' WHEN 'postgresql' THEN 'postgres' ELSE engine END AS engine,
  host, port, database_name, user_name AS username, password_encrypted AS password, use_tls,
  ssh_host AS tunnel_host, ssh_port AS tunnel_port, ssh_user AS tunnel_user, ssh_private_key_encrypted AS tunnel_private_key,
  ssh_public_key AS tunnel_public_key, ssh_passphrase_encrypted AS tunnel_passphrase,
  last_tested_at, last_test_ok, last_test_error, created_by, created_at AS created_on, updated_at AS last_updated_on
  FROM data_source`
const userId = (by) => (Number.isInteger(by) ? by : null)
// Control characters (line breaks, tabs, ...) are removed: names end up in logs and the audit log.
const text = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '')

function port (value, what) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new AuthError(`${what} must be a number from 1 to 65535.`)
  return n
}

/**
 * Reads the Add / Edit form. `partial` (edit): only what was sent changes.
 * Password and SSH secrets: absent = keep, '' = remove.
 */
export function readBody (body, partial) {
  if (!body || typeof body !== 'object') throw new AuthError('Send the connection details.')
  const out = {}
  const label = text(body.label)
  if (label) out.label = label.slice(0, 120)
  else if (!partial) throw new AuthError('Give the connection a name.')

  if (body.engine !== undefined || !partial) {
    const engine = text(body.engine)
    if (!ENGINES.includes(engine)) throw new AuthError('Choose the database type.')
    out.engine = engine
  }
  if (body.host !== undefined || !partial) {
    const host = text(body.host)
    if (!host) throw new AuthError('Enter the host (server name or IP address).')
    if (!/^[A-Za-z0-9._:\-[\]]{1,255}$/.test(host)) throw new AuthError('The host may contain only letters, digits, dots, dashes and colons.')
    out.host = host
  }
  if (body.port !== undefined && body.port !== '' && body.port !== null) out.port = port(body.port, 'Port')
  if (body.database !== undefined || !partial) {
    const db = text(body.database)
    if (!db) throw new AuthError('Enter the database name.')
    out.database_name = db.slice(0, 128)
  }
  if (body.username !== undefined || !partial) {
    const u = text(body.username)
    if (!u) throw new AuthError('Enter the user name.')
    out.username = u.slice(0, 128)
  }
  if (body.useTls !== undefined) out.use_tls = body.useTls ? 1 : 0
  if (body.password !== undefined) {
    if (typeof body.password !== 'string' || body.password.length > 500) throw new AuthError('The password is not valid.')
    out.password = body.password === '' ? null : body.password
  }
  if (body.tunnel !== undefined) Object.assign(out, readTunnel(body.tunnel))
  if (out.engine && REQUIRES_TLS.has(out.engine)) out.use_tls = 1
  return out
}

/** `tunnel: null` turns the SSH tunnel off and removes its key. */
function readTunnel (t) {
  if (t === null) {
    return { tunnel_host: null, tunnel_port: null, tunnel_user: null, tunnel_private_key: null, tunnel_public_key: null, tunnel_passphrase: null }
  }
  if (typeof t !== 'object') throw new AuthError('The SSH tunnel settings are not valid.')
  const host = text(t.host)
  const user = text(t.user)
  if (!host || !user) throw new AuthError('The SSH tunnel needs a host and a user (or turn the tunnel off).')
  if (!/^[A-Za-z0-9._:\-[\]]{1,255}$/.test(host)) throw new AuthError('The SSH host may contain only letters, digits, dots, dashes and colons.')
  const out = {
    tunnel_host: host,
    tunnel_port: t.port === undefined || t.port === '' || t.port === null ? 22 : port(t.port, 'SSH port'),
    tunnel_user: user.slice(0, 128)
  }
  if (t.privateKey !== undefined) {
    const key = String(t.privateKey)
    if (key.trim()) {
      if (!/BEGIN [A-Z ]*PRIVATE KEY/.test(key) || key.length > 20000) {
        throw new AuthError('That does not look like a private key file. Paste the whole file, with its BEGIN and END lines.')
      }
      out.tunnel_private_key = key
      out.tunnel_public_key = null // a pasted key's public half is with whoever made it
    } else {
      out.tunnel_private_key = null
      out.tunnel_public_key = null
    }
  }
  if (t.passphrase !== undefined) {
    const p = String(t.passphrase)
    if (p.length > 500) throw new AuthError('The key passphrase is too long.')
    out.tunnel_passphrase = p || null
  }
  return out
}

const iso = (d) => (d ? new Date(d).toISOString() : null)

/** What a connection looks like outside the server. Never a secret: only whether one is set. */
export function publicShape (row) {
  return {
    id: row.uid,
    label: row.label,
    engine: row.engine,
    host: row.host,
    port: row.port,
    database: row.database_name,
    username: row.username,
    useTls: Boolean(row.use_tls),
    hasPassword: Boolean(row.password),
    tunnel: row.tunnel_host
      ? { host: row.tunnel_host, port: row.tunnel_port, user: row.tunnel_user, publicKey: row.tunnel_public_key || null, hasKey: Boolean(row.tunnel_private_key), hasPassphrase: Boolean(row.tunnel_passphrase) }
      : null,
    lastTest: row.last_tested_at ? { at: iso(row.last_tested_at), ok: Boolean(row.last_test_ok), error: row.last_test_error || null } : null,
    createdBy: row.created_by,
    createdOn: iso(row.created_on),
    updatedOn: iso(row.last_updated_on)
  }
}

/** The customer's connections (its own database holds only its own). linePkey is kept for the callers' sake. */
export async function listConnections (pool, customerPkey, linePkey) {
  const [rows] = await pool.query(`${SELECT_ROW} ORDER BY name`)
  return rows.map(openRow)
}

/** The stored row (with secrets, for the server only), or "No such connection" for another line's or customer's. */
export async function getConnection (pool, customerPkey, linePkey, uid) {
  const m = UID_RE.exec(String(uid))
  if (!m) throw new AuthError('No such connection.')
  const [[row]] = await pool.query(`${SELECT_ROW} WHERE id = ?`, [m[1]])
  if (!row) throw new AuthError('No such connection.')
  return openRow(row)
}

function duplicate (err) {
  if (err?.code === 'ER_DUP_ENTRY') return new AuthError('A connection with this name already exists. Choose another name.')
  return err
}

export async function createConnection (pool, customerPkey, linePkey, fields, by) {
  const row = sealFields({ port: DEFAULT_PORT[fields.engine], use_tls: 0, ...fields }) // 24 Dec: no TLS choice in the form; cloud engines that need it get it (validate)
  const cols = Object.keys(row).filter((c) => COLUMN[c])
  let id
  try {
    const [res] = await pool.query(
      `INSERT INTO data_source (${cols.map((c) => COLUMN[c]).join(', ')}, created_by) VALUES (${cols.map(() => '?').join(', ')}, ?)`,
      [...cols.map((c) => row[c]), userId(by)])
    id = res.insertId
  } catch (err) { throw duplicate(err) }
  return getConnection(pool, customerPkey, linePkey, 'ds_' + id)
}

/** Changes what was sent. A changed host, port, database, user or secret clears the last test result. */
export async function updateConnection (pool, existing, changes, by) {
  const fields = { ...changes }
  if (fields.password === undefined && existing.password && movesTarget(fields, existing)) throw new AuthError(RETYPE)
  if (fields.engine && fields.port === undefined && existing.port === DEFAULT_PORT[existing.engine]) fields.port = DEFAULT_PORT[fields.engine]
  if (fields.engine && REQUIRES_TLS.has(fields.engine)) fields.use_tls = 1
  const cols = Object.keys(fields).filter((c) => COLUMN[c])
  if (!cols.length) return existing
  const retest = cols.some((c) => c !== 'label')
  const stored = sealFields(fields)
  try {
    await pool.query(
      `UPDATE data_source SET ${cols.map((c) => `${COLUMN[c]} = ?`).join(', ')}${retest ? ', last_tested_at = NULL, last_test_ok = NULL, last_test_error = NULL' : ''},
              updated_by = ? WHERE id = ?`,
      [...cols.map((c) => stored[c]), userId(by), existing.pkey])
  } catch (err) { throw duplicate(err) }
  return getConnection(pool, null, null, existing.uid)
}

/** Removes the row itself (its table list goes with it), so the password does not stay behind. */
export async function deleteConnection (pool, existing) {
  await pool.query('DELETE FROM data_source_table WHERE data_source_id = ?', [existing.pkey]).catch(() => {}) // no table yet = nothing to remove
  await pool.query('DELETE FROM data_source WHERE id = ?', [existing.pkey])
}

/* ------------------------------------------------------------------ tables in use (24 Dec)
   The company admin ticks the tables of a connection that MyOrbix should use (Data Connection › Tables).
   Only those are offered in Process View › Data when linking readings. No ticked table = every table.
   Kept in data_source_table (schema/customer-schema.sql); made here on first use for databases created before it. */
export const SOURCE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS data_source_table (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  data_source_id  BIGINT UNSIGNED NOT NULL,
  table_name      VARCHAR(160)    NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_data_source_table (data_source_id, table_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Tables offered in "Add reading". No rows for a source = all its tables'`
export const MAX_CHOSEN_TABLES = 2000
const madeTable = new WeakSet()
async function ensureSourceTable (pool) {
  if (madeTable.has(pool)) return
  await pool.query(SOURCE_TABLE_SQL)
  madeTable.add(pool)
}

/** The ticked table names of a connection, sorted; [] = every table. */
export async function chosenTables (pool, existing) {
  await ensureSourceTable(pool)
  const [rows] = await pool.query('SELECT table_name FROM data_source_table WHERE data_source_id = ? ORDER BY table_name', [existing.pkey])
  return rows.map((r) => r.table_name)
}

/** Replaces the ticked tables of a connection. names: table names; [] = every table. Returns the saved list. */
export async function saveChosenTables (pool, existing, names) {
  if (!Array.isArray(names)) throw new AuthError('Send the list of tables to use.')
  const clean = [...new Set(names.map((n) => text(n)).filter(Boolean))]
  if (clean.length > MAX_CHOSEN_TABLES) throw new AuthError(`Choose at most ${MAX_CHOSEN_TABLES} tables.`)
  if (clean.some((n) => n.length > 160)) throw new AuthError('A table name is longer than 160 characters.')
  await ensureSourceTable(pool)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.query('DELETE FROM data_source_table WHERE data_source_id = ?', [existing.pkey])
    if (clean.length) await conn.query('INSERT INTO data_source_table (data_source_id, table_name) VALUES ?', [clean.map((n) => [existing.pkey, n])])
    await conn.commit()
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
  return clean.sort()
}

/** Keeps only the ticked tables of a list of { name } (or names); everything when nothing is ticked. */
export function onlyChosen (tables, chosen) {
  if (!chosen?.length) return tables
  const keep = new Set(chosen.map((n) => n.toLowerCase()))
  return tables.filter((t) => keep.has(String(typeof t === 'string' ? t : t.name).toLowerCase()))
}

export async function recordTest (pool, existing, result) {
  await pool.query(
    'UPDATE data_source SET last_tested_at = NOW(3), last_test_ok = ?, last_test_error = ? WHERE id = ?',
    [result.ok ? 1 : 0, result.ok ? null : String(result.error || '').slice(0, 500), existing.pkey])
}

export async function saveKeyPair (pool, existing, privateKey, publicKey, by) {
  await pool.query(
    `UPDATE data_source SET ssh_private_key_encrypted = ?, ssh_public_key = ?, last_tested_at = NULL, last_test_ok = NULL,
            last_test_error = NULL, updated_by = ? WHERE id = ?`,
    [sealFields({ tunnel_private_key: privateKey }).tunnel_private_key, publicKey, userId(by), existing.pkey])
}

/** Fields that decide where the saved password goes. */
const TARGET = ['engine', 'host', 'port', 'username', 'tunnel_host', 'tunnel_port']

/**
 * True when `fields` send the connection somewhere other than `stored`. Then the saved password must not be
 * reused: it would be handed to the new server (MEDIUM finding of the 22 Dec security review).
 */
export function movesTarget (fields, stored) {
  const after = { ...stored, ...fields }
  if (fields.port === undefined && fields.engine && fields.engine !== stored.engine && stored.port === DEFAULT_PORT[stored.engine]) after.port = DEFAULT_PORT[fields.engine]
  return TARGET.some((k) => String(after[k] ?? '') !== String(stored[k] ?? ''))
}

export const RETYPE = 'Type the password again: the database type, host, port, user name or SSH jump box changed.'

/**
 * The row to test from the form, before saving. `stored` (editing an existing one): secrets left blank in the
 * form are borrowed from it, so the admin need not type the password again.
 */
export function rowForTest (fields, stored = null) {
  const row = {
    engine: fields.engine,
    host: fields.host,
    port: fields.port ?? DEFAULT_PORT[fields.engine],
    database_name: fields.database_name,
    username: fields.username,
    password: fields.password ?? null,
    use_tls: fields.use_tls ?? (stored ? stored.use_tls : 0),
    tunnel_host: fields.tunnel_host ?? null,
    tunnel_port: fields.tunnel_port ?? null,
    tunnel_user: fields.tunnel_user ?? null,
    tunnel_private_key: fields.tunnel_private_key ?? null,
    tunnel_passphrase: fields.tunnel_passphrase ?? null
  }
  if (stored) {
    if (fields.password === undefined && stored.password) {
      if (movesTarget(rowToFields(row), stored)) throw new AuthError(RETYPE)
      row.password = stored.password
    }
    if (row.tunnel_host && fields.tunnel_private_key === undefined) row.tunnel_private_key = stored.tunnel_private_key
    if (row.tunnel_host && fields.tunnel_passphrase === undefined) row.tunnel_passphrase = stored.tunnel_passphrase
  }
  return row
}

/** The test row in the column names movesTarget compares. */
function rowToFields (row) {
  return { engine: row.engine, host: row.host, port: row.port, username: row.username, tunnel_host: row.tunnel_host, tunnel_port: row.tunnel_port }
}

/** One line in the central activity log (user_activity, lib/activity.js). `detail` must never hold a secret. */
export async function audit (central, customerPkey, userPkey, action, entityId, detail) {
  const id = UID_RE.exec(String(entityId ?? ''))
  await recordChange(central, {
    by: { type: 'customer_user', pkey: userPkey }, customerPkey, action, entityType: 'data_source',
    entityId: id ? Number(id[1]) : null, summary: detail ? JSON.stringify(detail) : action
  })
}
