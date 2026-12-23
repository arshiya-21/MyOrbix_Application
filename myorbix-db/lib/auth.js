// Sign-in and customer-admin creation against orbix_dev, as SandMan:
// users sign in by user name (/home), the one super admin by user name (/mosa/home),
// passwords are SHA-256 of password{user_name}.
import { sandmanHash, sandmanVerify } from './password.js'
import { USER_NAME_RE, MIN_PASSWORD } from './super-admin.js'

export const MAX_INVALID_ATTEMPTS = 5
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const WRONG = 'The user name or password is not correct.'

/** An error whose message is safe to show in the browser. */
export class AuthError extends Error {}

/** A sign-in refusal, with what the activity log needs: result (login_history.result) and the user when found. */
const refused = (message, result, row = null) => Object.assign(new AuthError(message), {
  result, user: row ? { userPkey: row.pkey, customerPkey: row.customer_pkey } : null
})

function dbNameOf (dbProperties) {
  const url = (typeof dbProperties === 'string' ? JSON.parse(dbProperties) : dbProperties)?.url
  return url ? url.split('/').pop() : null
}

export const LOCKED = 'This account is locked. Ask your company admin to unlock it, or MPM if you are the admin.'

/** Counts a wrong password; the account locks at MAX_INVALID_ATTEMPTS. Returns the message to show. */
async function recordFailure (central, row) {
  const attempts = row.invalid_attempts + 1
  await central.query(
    `UPDATE users SET invalid_attempts = ?, last_invalid_date_time = NOW(),
       account_non_locked = IF(? >= ?, 0, account_non_locked) WHERE pkey = ?`,
    [attempts, attempts, MAX_INVALID_ATTEMPTS, row.pkey])
  const left = MAX_INVALID_ATTEMPTS - attempts
  if (left <= 0) return 'Too many wrong passwords. ' + LOCKED
  return left <= 2 ? `${WRONG} ${left} ${left === 1 ? 'try' : 'tries'} left before the account is locked.` : WRONG
}

/** Customer user sign-in. Returns the session user, or throws AuthError. */
export async function signInUser (central, customerPools, userName, password) {
  const [rows] = await central.query(
    `SELECT u.pkey, u.user_name, u.password, u.first_name, u.last_name, u.email_id, u.is_admin,
            u.enabled, u.account_non_locked, u.invalid_attempts, u.customer_pkey, u.pwd_reset_required,
            c.name AS customer_name, c.is_active, c.full_version, c.db_properties
       FROM users u JOIN customers c ON c.pkey = u.customer_pkey
      WHERE u.user_name = ? AND u.deleted = 0 AND c.deleted = 0`, [String(userName ?? '').trim()])
  const row = rows[0]
  if (!row) {
    sandmanHash(String(password ?? ''), 'no-such-user') // same work as a real check
    throw refused(WRONG, 'unknown_user')
  }
  if (!row.account_non_locked) throw refused(LOCKED, 'locked', row)
  if (!sandmanVerify(String(password ?? ''), row.user_name, row.password)) {
    const message = await recordFailure(central, row)
    throw Object.assign(refused(message, 'wrong_password', row), { lockedNow: row.invalid_attempts + 1 >= MAX_INVALID_ATTEMPTS })
  }
  if (!row.is_active) throw refused("Your company's MyOrbix access is not active. Contact MPM.", 'customer_suspended', row)
  if (!row.enabled) throw refused('This account is not active. Ask your administrator.', 'disabled', row)
  try {
    await customerPools.get(row.customer_pkey, row.db_properties).query('SELECT 1')
  } catch {
    throw new AuthError('Your plant database cannot be reached right now. Contact MPM support.')
  }
  await central.query('UPDATE users SET invalid_attempts = 0 WHERE pkey = ?', [row.pkey])
  return Object.freeze({
    kind: 'user',
    userPkey: row.pkey,
    userName: row.user_name,
    name: [row.first_name, row.last_name].filter(Boolean).join(' '),
    email: row.email_id,
    isAdmin: row.is_admin === 1,
    customerPkey: row.customer_pkey,
    customerName: row.customer_name,
    fullVersion: row.full_version === 1,
    dbName: dbNameOf(row.db_properties),
    mustChangePassword: row.pwd_reset_required === 1
  })
}

/** Super admin sign-in (/mosa/home). Returns the session user, or throws AuthError. */
export async function signInSuperAdmin (central, userName, password) {
  const [rows] = await central.query(
    'SELECT pkey, user_name, name, email_id, password FROM super_admin_user WHERE user_name = ? AND deleted = 0',
    [String(userName ?? '').trim()])
  const row = rows[0]
  if (!row || !sandmanVerify(String(password ?? ''), row.user_name, row.password)) {
    if (!row) sandmanHash(String(password ?? ''), 'no-such-user')
    throw new AuthError(WRONG)
  }
  return Object.freeze({ kind: 'super_admin', pkey: row.pkey, userName: row.user_name, name: row.name, email: row.email_id })
}

/** Customers for the super admin console. Never returns the database password. */
export async function listCustomers (central) {
  const [rows] = await central.query(
    `SELECT c.pkey, c.name, c.is_active, c.full_version, c.db_properties, c.created_on,
            a.user_name AS admin_user_name, TRIM(CONCAT(a.first_name, ' ', COALESCE(a.last_name, ''))) AS admin_name,
            a.email_id AS admin_email,
            IF(i.company_logo IS NULL, NULL, UNIX_TIMESTAMP(i.logo_updated_on)) AS logo_v,
            i.managing_dir, i.address_1, i.city, i.phone_1, i.email_1,
            DATE_FORMAT(s.start_date, '%Y-%m-%d') AS sub_start, DATE_FORMAT(s.end_date, '%Y-%m-%d') AS sub_end
       FROM customers c LEFT JOIN users a ON a.pkey = c.admin_pkey AND a.deleted = 0
       LEFT JOIN customer_info i ON i.customer_pkey = c.pkey AND i.deleted = 0
       LEFT JOIN customer_subscription s ON s.pkey = (
         SELECT s2.pkey FROM customer_subscription s2
          WHERE s2.customer_pkey = c.pkey AND s2.is_active = 1 AND s2.deleted = 0 ORDER BY s2.end_date DESC LIMIT 1)
      WHERE c.deleted = 0 ORDER BY c.name`)
  return rows.map((r) => Object.freeze({
    pkey: r.pkey,
    name: r.name,
    isActive: r.is_active === 1,
    fullVersion: r.full_version === 1,
    dbName: dbNameOf(r.db_properties),
    logoVersion: r.logo_v != null ? Number(r.logo_v) : null,
    createdOn: r.created_on,
    admin: r.admin_user_name ? { userName: r.admin_user_name, name: r.admin_name, email: r.admin_email } : null,
    // the Customers list, as SandMan's customers_info: director, address, phone, e-mail, active subscription
    director: r.managing_dir ?? '',
    address: [r.address_1, r.city].filter(Boolean).join(', '),
    phone: r.phone_1 ?? '',
    email: r.email_1 ?? '',
    subscription: r.sub_start ? { start: r.sub_start, end: r.sub_end } : null
  }))
}

/** Clean, frozen customer-admin request, or AuthError listing every problem. */
export function validateAdminRequest ({ userName, firstName, lastName, email, password, confirm }) {
  const problems = []
  const u = String(userName ?? '').trim()
  const f = String(firstName ?? '').trim()
  const l = String(lastName ?? '').trim()
  const e = String(email ?? '').trim().toLowerCase()
  const p = String(password ?? '')
  if (!USER_NAME_RE.test(u)) problems.push('User name: 3-100 characters, letters, digits, . _ - only.')
  if (!f || f.length > 100) problems.push('First name is required (up to 100 characters).')
  if (l.length > 100) problems.push('Last name is longer than 100 characters.')
  if (!EMAIL_RE.test(e) || e.length > 255) problems.push('E-mail is not valid.')
  if (p.length < MIN_PASSWORD) problems.push(`Password must be at least ${MIN_PASSWORD} characters.`)
  if (p !== String(confirm ?? '')) problems.push('The two passwords are not the same.')
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ userName: u, firstName: f, lastName: l || null, email: e, password: p })
}

/** Creates the customer's one admin (is_admin = 1) and points customers.admin_pkey at it. */
export async function createCustomerAdmin (central, customerPkey, req, actor) {
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [[cust]] = await conn.query(
      'SELECT pkey, admin_pkey FROM customers WHERE pkey = ? AND deleted = 0 FOR UPDATE', [customerPkey])
    if (!cust) throw new AuthError('That customer does not exist.')
    if (cust.admin_pkey) throw new AuthError('This customer already has an admin. Only one is allowed.')
    const [res] = await conn.query(
      `INSERT INTO users (customer_pkey, user_name, password, first_name, last_name, email_id,
                          is_admin, enabled, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      [customerPkey, req.userName, sandmanHash(req.password, req.userName), req.firstName, req.lastName, req.email, actor])
    await conn.query('UPDATE customers SET admin_pkey = ?, last_updated_by = ? WHERE pkey = ?', [res.insertId, actor, customerPkey])
    await conn.commit()
    return res.insertId
  } catch (err) {
    await conn.rollback()
    if (err.code === 'ER_DUP_ENTRY') {
      if (/uq_users_one_admin/.test(err.message)) throw new AuthError('This customer already has an admin. Only one is allowed.')
      if (/uq_users_email/.test(err.message)) throw new AuthError('That e-mail is already used by another user.')
      throw new AuthError('That user name is already taken.')
    }
    throw err
  } finally {
    conn.release()
  }
}

// ---- customer admin credentials (super admin console, as SandMan) -------------------------

/** New password typed twice; AuthError if not acceptable. */
export function validateNewPassword ({ password, confirm }) {
  const p = String(password ?? '')
  const problems = []
  if (p.length < MIN_PASSWORD) problems.push(`Password must be at least ${MIN_PASSWORD} characters.`)
  if (p.length > 200) problems.push('Password is too long.')
  if (p !== String(confirm ?? '')) problems.push('The two passwords are not the same.')
  if (problems.length) throw new AuthError(problems.join(' '))
  return p
}

async function adminOfCustomer (central, customerPkey) {
  const [[a]] = await central.query(
    `SELECT u.pkey, u.user_name FROM customers c JOIN users u ON u.pkey = c.admin_pkey AND u.deleted = 0
      WHERE c.pkey = ? AND c.deleted = 0`, [customerPkey])
  if (!a) throw new AuthError('This customer has no admin yet.')
  return a
}

/** Super admin sets a new password; the admin must change it at next sign-in (pwd_reset_required). */
export async function resetAdminPassword (central, customerPkey, password, actor) {
  const a = await adminOfCustomer(central, customerPkey)
  await central.query(
    `UPDATE users SET password = ?, pwd_reset_required = 1, invalid_attempts = 0, account_non_locked = 1,
            last_updated_by = ? WHERE pkey = ?`,
    [sandmanHash(password, a.user_name), actor, a.pkey])
  return a
}

/** As SandMan disable_admin_user: lock / unlock (account_non_locked). Unlock clears wrong attempts. */
export async function setAdminLocked (central, customerPkey, locked, actor) {
  const a = await adminOfCustomer(central, customerPkey)
  await central.query(
    `UPDATE users SET account_non_locked = ?, invalid_attempts = IF(? = 1, invalid_attempts, 0), last_updated_by = ?
      WHERE pkey = ?`, [locked ? 0 : 1, locked ? 1 : 0, actor, a.pkey])
  return a
}

/** Name, e-mail, contact number. The user name never changes (the password hash uses it). */
export function validateAdminDetails ({ firstName, lastName, email, contactNo }) {
  const f = String(firstName ?? '').trim()
  const l = String(lastName ?? '').trim()
  const e = String(email ?? '').trim().toLowerCase()
  const c = String(contactNo ?? '').trim()
  const problems = []
  if (!f || f.length > 100) problems.push('First name is required (up to 100 characters).')
  if (l.length > 100) problems.push('Last name is longer than 100 characters.')
  if (!EMAIL_RE.test(e) || e.length > 255) problems.push('E-mail is not valid.')
  if (c && !/^[0-9+()\- ]{5,30}$/.test(c)) problems.push('Contact number may only use digits, spaces and + ( ) -.')
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ firstName: f, lastName: l || null, email: e, contactNo: c || null })
}

export async function updateAdminDetails (central, customerPkey, d, actor) {
  const a = await adminOfCustomer(central, customerPkey)
  try {
    await central.query(
      'UPDATE users SET first_name = ?, last_name = ?, email_id = ?, contact_no = ?, last_updated_by = ? WHERE pkey = ?',
      [d.firstName, d.lastName, d.email, d.contactNo, actor, a.pkey])
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new AuthError('That e-mail is already used by another user.')
    throw err
  }
  return a
}

/** A signed-in user changes their own password (needed after a reset). */
export async function changeOwnPassword (central, userPkey, current, password) {
  const [[u]] = await central.query('SELECT pkey, user_name, password FROM users WHERE pkey = ? AND deleted = 0', [userPkey])
  if (!u || !sandmanVerify(String(current ?? ''), u.user_name, u.password)) {
    throw new AuthError('The current password is not correct.')
  }
  if (sandmanVerify(password, u.user_name, u.password)) throw new AuthError('Choose a password different from the current one.')
  await central.query(
    `UPDATE users SET password = ?, pwd_reset_required = 0, last_pwd_changed_on = NOW(), last_updated_by = user_name
      WHERE pkey = ?`, [sandmanHash(password, u.user_name), u.pkey])
}
