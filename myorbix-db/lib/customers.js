// Super admin customer management, as SandMan master's /smsa/admin pages:
// add customer (+ its own database and tables), lines (customer DB + central copy),
// database properties (db_settings), active / inactive (disable_customer),
// customer details (customers + customer_info).
import mysql from 'mysql2/promise'
import { AuthError } from './auth.js'
import { DB_NAME_RE, onboardCustomer } from './onboard.js'
import { parseJdbcUrl, secureOptions } from './db.js'
import { ensurePlant, insertLine, listLines, updateLineActive, renameLine } from './lines.js'

export const DB_SUFFIX = '_orbix'
const MAX_LINE = 160
const HOST_RE = /^[A-Za-z0-9.-]{1,253}$/
const DB_USER_RE = /^[A-Za-z0-9_.-]{1,32}$/
const CONNECT_TIMEOUT_MS = 5000
const INFO_FIELDS = Object.freeze({
  managingDir: ['managing_dir', 200], shortName: ['short_name', 60], address1: ['address_1', 255],
  address2: ['address_2', 255], city: ['city', 120], state: ['state', 120], country: ['country', 120],
  zip: ['zip', 20], email1: ['email_1', 255], email2: ['email_2', 255], phone1: ['phone_1', 40],
  phone2: ['phone_2', 40], timezone: ['timezone', 64], currency: ['currency', 10]
})

const clean = (v) => String(v ?? '').trim()
const fail = (problems) => { if (problems.length) throw new AuthError(problems.join(' ')) }

/** "Acme Castings" -> "acme_castings_orbix"; "acme" -> "acme_orbix"; "acme_orbix" stays. */
export function orbixDbName (typed) {
  const slug = clean(typed).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
  if (!slug) return ''
  return slug.endsWith(DB_SUFFIX) ? slug : `${slug}${DB_SUFFIX}`
}

// ---- reading ------------------------------------------------------------------

function dbView (dbProperties) {
  const p = typeof dbProperties === 'string' ? JSON.parse(dbProperties) : dbProperties
  if (!p?.url) return null
  try {
    const { host, port, database } = parseJdbcUrl(p.url)
    return { host, port, dbName: database, username: p.username ?? '', hasPassword: Boolean(p.password) }
  } catch {
    return null
  }
}

/** Everything the console shows for one customer. Never returns a password. */
export async function getCustomer (central, pkey) {
  const [[c]] = await central.query(
    `SELECT c.pkey, c.name, c.website, c.is_active, c.full_version, c.db_properties, c.created_on, c.created_by,
            i.managing_dir, i.short_name, i.address_1, i.address_2, i.city, i.state, i.country, i.zip,
            i.email_1, i.email_2, i.phone_1, i.phone_2, i.timezone, i.currency,
            IF(i.company_logo IS NULL, NULL, UNIX_TIMESTAMP(i.logo_updated_on)) AS logo_v, i.logo_file_name,
            a.pkey AS a_pkey, a.user_name AS a_user, a.first_name AS a_first, a.last_name AS a_last,
            a.email_id AS a_email, a.contact_no AS a_contact, a.enabled AS a_enabled,
            a.account_non_locked AS a_unlocked, a.invalid_attempts AS a_attempts, a.pwd_reset_required AS a_reset
       FROM customers c
       LEFT JOIN customer_info i ON i.customer_pkey = c.pkey AND i.deleted = 0
       LEFT JOIN users a ON a.pkey = c.admin_pkey AND a.deleted = 0
      WHERE c.pkey = ? AND c.deleted = 0`, [pkey])
  if (!c) throw new AuthError('That customer does not exist.')
  const [lines] = await central.query(
    `SELECT l.pkey, l.line_pkey, l.name, l.description, l.is_active,
            DATE_FORMAT(s.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(s.end_date, '%Y-%m-%d') AS end_date,
            IF(s.pkey IS NULL, NULL, DATEDIFF(s.end_date, CURDATE())) AS days_left
       FROM customer_line l
       LEFT JOIN line_subscription s ON s.customer_line_pkey = l.pkey AND s.deleted = 0
      WHERE l.customer_pkey = ? AND l.deleted = 0 ORDER BY l.line_pkey`, [pkey])
  const [[{ users }]] = await central.query(
    'SELECT COUNT(*) AS users FROM users WHERE customer_pkey = ? AND deleted = 0', [pkey])
  const info = Object.fromEntries(Object.entries(INFO_FIELDS).map(([k, [col]]) => [k, c[col] ?? '']))
  return {
    pkey: c.pkey, name: c.name, website: c.website ?? '', isActive: c.is_active === 1, fullVersion: c.full_version === 1,
    createdOn: c.created_on, createdBy: c.created_by, users, info,
    logo: c.logo_v != null ? { version: Number(c.logo_v), fileName: c.logo_file_name ?? 'logo' } : null,
    db: dbView(c.db_properties),
    lines: lines.map((l) => ({
      pkey: l.pkey, linePkey: l.line_pkey, name: l.name, description: l.description ?? '', isActive: l.is_active === 1,
      startDate: l.start_date ?? null, endDate: l.end_date ?? null, daysLeft: l.days_left ?? null // subscription dates (line_subscription)
    })),
    admin: c.a_pkey
      ? {
          pkey: c.a_pkey, userName: c.a_user, firstName: c.a_first ?? '', lastName: c.a_last ?? '', email: c.a_email ?? '',
          contactNo: c.a_contact ?? '', enabled: c.a_enabled === 1, locked: c.a_unlocked !== 1,
          invalidAttempts: c.a_attempts, mustChangePassword: c.a_reset === 1
        }
      : null
  }
}

// ---- add customer ---------------------------------------------------------------

/** Clean, frozen "add customer" request, or AuthError listing every problem. */
export function validateNewCustomer ({ name, website, fullVersion, dbName, lineName }) {
  const n = clean(name)
  const w = clean(website)
  const db = orbixDbName(dbName || n)
  const line = clean(lineName)
  const problems = []
  if (!n || n.length > 200) problems.push('Customer name is required (up to 200 characters).')
  if (w.length > 255) problems.push('Website is longer than 255 characters.')
  if (!DB_NAME_RE.test(db)) problems.push(`Database name must be letters, digits and _ only, at most 64 characters, ending in ${DB_SUFFIX}.`)
  if (!line || line.length > MAX_LINE) problems.push(`First line name is required (up to ${MAX_LINE} characters).`)
  fail(problems)
  return Object.freeze({ name: n, website: w || null, fullVersion: Boolean(fullVersion), dbName: db, lineName: line })
}

/** Copies the customer database's production_line rows into orbix_dev.customer_line (adds missing ones). */
export async function syncLines (central, customerPool, customerPkey, actor) {
  const rows = await listLines(customerPool)
  for (const r of rows) {
    await central.query(
      `INSERT INTO customer_line (customer_pkey, line_pkey, name, is_active, created_by)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name), is_active = VALUES(is_active)`,
      [customerPkey, r.id, r.name, r.is_active, actor])
  }
  return rows.length
}

/**
 * New customer, as SandMan's register + db_settings: customer row, its own database with all
 * tables, its first line, db_properties saved, lines copied to orbix_dev. Refuses a used name or database.
 */
export async function createCustomer ({ cfg, central, customerPools, schemaSql }, req, actor) {
  const [[byName]] = await central.query('SELECT pkey FROM customers WHERE name = ? AND deleted = 0', [req.name])
  if (byName) throw new AuthError(`A customer named "${req.name}" already exists.`)
  const [[usedDb]] = await central.query(
    "SELECT name FROM customers WHERE deleted = 0 AND JSON_UNQUOTE(JSON_EXTRACT(db_properties, '$.url')) LIKE ?",
    [`%/${req.dbName}`])
  if (usedDb) throw new AuthError(`Database ${req.dbName} is already used by "${usedDb.name}".`)
  const [[exists]] = await central.query(
    'SELECT COUNT(*) AS n FROM information_schema.schemata WHERE schema_name = ?', [req.dbName])
  if (exists.n) throw new AuthError(`A database named ${req.dbName} already exists on the server. Choose another name.`)

  const { customerPkey } = await onboardCustomer(cfg,
    { name: req.name, dbName: req.dbName, lines: [req.lineName], fullVersion: req.fullVersion }, schemaSql, { actor })
  if (req.website) await central.query('UPDATE customers SET website = ? WHERE pkey = ?', [req.website, customerPkey])
  const [[row]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
  await syncLines(central, customerPools.get(customerPkey, row.db_properties), customerPkey, actor)
  return customerPkey
}

// ---- lines ------------------------------------------------------------------------

/**
 * Adds a line in the customer's own database (production_line, in its first plant) and its copy in
 * orbix_dev (customer_line). The description is kept only in the central copy: production_line has none.
 */
export async function addLine ({ central, customerPools }, customerPkey, { name, description }, actor) {
  const n = clean(name)
  const d = clean(description)
  fail([
    ...(!n || n.length > MAX_LINE ? [`Line name is required (up to ${MAX_LINE} characters).`] : []),
    ...(d.length > 500 ? ['Description is longer than 500 characters.'] : [])
  ])
  const [[c]] = await central.query('SELECT name, db_properties FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!c) throw new AuthError('That customer does not exist.')
  if (!c.db_properties) throw new AuthError('Set up the customer database first.')
  const pool = customerPools.get(customerPkey, c.db_properties)
  const { id, added } = await insertLine(pool, await ensurePlant(pool, c.name), n)
  if (!added) throw new AuthError(`Line "${n}" already exists for this customer.`)
  await central.query(
    `INSERT INTO customer_line (customer_pkey, line_pkey, name, description, created_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description)`,
    [customerPkey, id, n, d || null, actor])
  return id
}

/** Changes a line's name (customer database and orbix_dev) and description (orbix_dev). */
export async function updateLine ({ central, customerPools }, customerPkey, linePkey, { name, description }, actor) {
  const n = clean(name)
  const d = clean(description)
  fail([
    ...(!n || n.length > MAX_LINE ? [`Line name is required (up to ${MAX_LINE} characters).`] : []),
    ...(d.length > 500 ? ['Description is longer than 500 characters.'] : [])
  ])
  const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!c?.db_properties) throw new AuthError('That customer does not exist or has no database.')
  const [[cl]] = await central.query('SELECT pkey FROM customer_line WHERE customer_pkey = ? AND line_pkey = ? AND deleted = 0', [customerPkey, linePkey])
  if (!cl) throw new AuthError('That line does not exist.')
  const result = await renameLine(customerPools.get(customerPkey, c.db_properties), linePkey, n)
  if (result === 'missing') throw new AuthError('That line does not exist in the customer database.')
  if (result === 'taken') throw new AuthError(`Line "${n}" already exists for this customer.`)
  await central.query(
    'UPDATE customer_line SET name = ?, description = ?, last_updated_by = ? WHERE pkey = ?',
    [n, d || null, actor, cl.pkey])
}

/** Turns a line on or off, in the customer database and in orbix_dev. */
export async function setLineActive ({ central, customerPools }, customerPkey, linePkey, active, actor) {
  const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!c?.db_properties) throw new AuthError('That customer does not exist or has no database.')
  const found = await updateLineActive(customerPools.get(customerPkey, c.db_properties), linePkey, active)
  if (!found) throw new AuthError('That line does not exist.')
  await central.query(
    'UPDATE customer_line SET is_active = ?, last_updated_by = ? WHERE customer_pkey = ? AND line_pkey = ?',
    [active ? 1 : 0, actor, customerPkey, linePkey])
}

// ---- database properties (SandMan /admin/db_settings) -------------------------------

/**
 * Clean, frozen DB settings. Blank password = keep the saved one (when one is saved).
 * Names end in _orbix, except the central database itself (centralDb): the demo account keeps its tables there.
 */
export function validateDbSettings ({ host, port, dbName, username, password }, { centralDb = '' } = {}) {
  const h = clean(host) || 'localhost'
  const p = Number(clean(port) || 3306)
  const typed = clean(dbName).toLowerCase()
  const db = centralDb && typed === centralDb.toLowerCase() ? centralDb : orbixDbName(dbName)
  const u = clean(username)
  const problems = []
  if (!HOST_RE.test(h)) problems.push('Host may only use letters, digits, dots and dashes.')
  if (!Number.isInteger(p) || p < 1 || p > 65535) problems.push('Port must be a number from 1 to 65535.')
  if (!DB_NAME_RE.test(db)) problems.push(`Database name must be letters, digits and _ only, ending in ${DB_SUFFIX}.`)
  if (!DB_USER_RE.test(u)) problems.push('Database user name is required (letters, digits, _ . - ; up to 32).')
  if (String(password ?? '').length > 200) problems.push('Password is too long.')
  fail(problems)
  return Object.freeze({ host: h, port: p, dbName: db, username: u, password: String(password ?? '') })
}

async function savedPassword (central, customerPkey) {
  const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!c) throw new AuthError('That customer does not exist.')
  const p = typeof c.db_properties === 'string' ? JSON.parse(c.db_properties) : c.db_properties
  return p?.password ?? ''
}

/** Connects with the settings; returns { tables } or throws AuthError with a plain reason. */
export async function testDbSettings (central, customerPkey, s) {
  const password = s.password || await savedPassword(central, customerPkey)
  let conn
  try {
    conn = await mysql.createConnection({
      host: s.host, port: s.port, user: s.username, password, database: s.dbName, connectTimeout: CONNECT_TIMEOUT_MS,
      ...secureOptions(s.host)
    })
    const [[{ n }]] = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE()')
    const [[{ fl }]] = await conn.query(
      "SELECT COUNT(*) AS fl FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'production_line'")
    return { tables: n, hasLines: fl === 1 }
  } catch (err) {
    if (err instanceof AuthError) throw err
    const why = {
      ER_ACCESS_DENIED_ERROR: 'the user name or password was refused',
      PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED: 'the user name or password was refused (or this server needs a secure connection)',
      ER_BAD_DB_ERROR: `database ${s.dbName} does not exist`,
      ER_DBACCESS_DENIED_ERROR: `that user has no rights on ${s.dbName}`,
      ECONNREFUSED: 'nothing is listening on that host and port',
      ETIMEDOUT: 'the server did not answer in time',
      ENOTFOUND: 'that host name is unknown'
    }[err.code] ?? 'the database did not answer'
    throw new AuthError(`Cannot connect: ${why}.`)
  } finally {
    if (conn) await conn.end().catch(() => {})
  }
}

/** Tests, then saves customers.db_properties (as SandMan: url, username, password). */
export async function saveDbSettings ({ central, customerPools }, customerPkey, s, actor) {
  const result = await testDbSettings(central, customerPkey, s)
  if (!result.hasLines) throw new AuthError(`Database ${s.dbName} has no MyOrbix tables (production_line missing).`)
  const [[usedBy]] = await central.query(
    "SELECT name FROM customers WHERE deleted = 0 AND pkey <> ? AND JSON_UNQUOTE(JSON_EXTRACT(db_properties, '$.url')) LIKE ?",
    [customerPkey, `%/${s.dbName}`])
  if (usedBy) throw new AuthError(`Database ${s.dbName} is already used by "${usedBy.name}".`)
  const password = s.password || await savedPassword(central, customerPkey)
  const props = { url: `jdbc:mysql://${s.host}:${s.port}/${s.dbName}`, username: s.username, password }
  await central.query('UPDATE customers SET db_properties = ?, last_updated_by = ? WHERE pkey = ?',
    [JSON.stringify(props), actor, customerPkey])
  await customerPools.forget(customerPkey)
  return result
}

// ---- active / inactive (SandMan /admin/disable_customer) ------------------------------

/** Active: customer on and all its users enabled. Inactive: customer off and all its users disabled. */
export async function setCustomerActive (central, customerPkey, active, actor) {
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [res] = await conn.query('UPDATE customers SET is_active = ?, last_updated_by = ? WHERE pkey = ? AND deleted = 0',
      [active ? 1 : 0, actor, customerPkey])
    if (!res.affectedRows) throw new AuthError('That customer does not exist.')
    const [u] = await conn.query('UPDATE users SET enabled = ?, last_updated_by = ? WHERE customer_pkey = ? AND deleted = 0',
      [active ? 1 : 0, actor, customerPkey])
    await conn.commit()
    return u.affectedRows
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

// ---- customer details -------------------------------------------------------------------

/** Clean, frozen customer details (customers + customer_info), or AuthError. */
export function validateCustomerDetails (body) {
  const problems = []
  const name = clean(body.name)
  const website = clean(body.website)
  if (!name || name.length > 200) problems.push('Customer name is required (up to 200 characters).')
  if (website.length > 255) problems.push('Website is longer than 255 characters.')
  const info = {}
  for (const [key, [, max]] of Object.entries(INFO_FIELDS)) {
    const v = clean(body.info?.[key])
    if (v.length > max) problems.push(`${key} is longer than ${max} characters.`)
    info[key] = v || null
  }
  for (const k of ['email1', 'email2']) {
    if (info[k] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info[k])) problems.push(`E-mail "${info[k]}" is not valid.`)
  }
  fail(problems)
  return Object.freeze({ name, website: website || null, fullVersion: Boolean(body.fullVersion), info: Object.freeze(info) })
}

export async function updateCustomerDetails (central, customerPkey, d, actor) {
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [res] = await conn.query(
      'UPDATE customers SET name = ?, website = ?, full_version = ?, last_updated_by = ? WHERE pkey = ? AND deleted = 0',
      [d.name, d.website, d.fullVersion ? 1 : 0, actor, customerPkey])
    if (!res.affectedRows) throw new AuthError('That customer does not exist.')
    const cols = Object.values(INFO_FIELDS).map(([col]) => col)
    const vals = Object.keys(INFO_FIELDS).map((k) => d.info[k])
    await conn.query(
      `INSERT INTO customer_info (customer_pkey, ${cols.join(', ')}, created_by) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)
       ON DUPLICATE KEY UPDATE ${cols.map((c) => `${c} = VALUES(${c})`).join(', ')}, last_updated_by = VALUES(created_by)`,
      [customerPkey, ...vals, actor])
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    if (err.code === 'ER_DUP_ENTRY') throw new AuthError(`A customer named "${d.name}" already exists.`)
    throw err
  } finally {
    conn.release()
  }
}
