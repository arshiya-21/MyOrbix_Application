// Customer user management, as SandMan /customer/admin (users, user_mgmt, access_control, disable, lock),
// with MyOrbix roles: a role = pages + actions; a user = one role + extra / removed pages.
// The customer admin (users.is_admin = 1) is the "Admin" role: every page and action the plan allows.
// Only the customer admin calls the changing functions; the server checks that before calling.
import { AuthError } from './auth.js'
import { sandmanHash } from './password.js'

/** Pages a role can tick (same keys and order as the Role & Access screen). */
export const PAGES = Object.freeze(['twin', 'dash', 'eq', 'wos', 'plans', 'stock', 'io', 'masters', 'admin', 'library'])
/** Maintenance actions a role can tick. */
export const ACTIONS = Object.freeze(['eq', 'stage0', 'stage1', 'stock', 'approve', 'assign', 'close', 'work', 'meter', 'admin'])
/** Which plan module each page belongs to (as the app shell's PLAN map). */
export const PAGE_MODULE = Object.freeze({
  twin: 'twin', dash: 'maint', eq: 'maint', wos: 'maint', plans: 'maint', stock: 'data', io: 'data', masters: 'data', admin: 'admin', library: null // Library (training videos) is in every plan
})
export const ADMIN_ROLE = 'Admin'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (v) => String(v ?? '').trim()
const json = (v) => { if (v == null) return []; try { return Array.isArray(v) ? v : JSON.parse(v) } catch { return [] } }

function keyList (label, value, allowed, problems) {
  if (value == null) return []
  if (!Array.isArray(value)) { problems.push(`${label} must be a list.`); return [] }
  const bad = value.filter((k) => !allowed.includes(k))
  if (bad.length) problems.push(`${label}: unknown ${bad.join(', ')}.`)
  return allowed.filter((k) => value.includes(k)) // known keys, fixed order, no repeats
}

/** Pages a user can open: Admin = all; others role + extra - removed; never outside the plan's modules. */
export function effectivePages ({ isAdmin, rolePages = [], extraPages = [], removedPages = [] }, planModules) {
  const inPlan = (p) => !planModules || !PAGE_MODULE[p] || planModules.includes(PAGE_MODULE[p])
  const base = isAdmin ? PAGES : PAGES.filter((p) => (rolePages.includes(p) || extraPages.includes(p)) && !removedPages.includes(p))
  return base.filter(inPlan)
}

// ---- roles --------------------------------------------------------------------------------

export function validateRole (body) {
  const problems = []
  const name = text(body.name).replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 80) problems.push('Role name: 2-80 characters.')
  if (name.toLowerCase() === ADMIN_ROLE.toLowerCase()) problems.push('"Admin" is kept for the company admin. Choose another name.')
  const pages = keyList('Pages', body.pages, PAGES, problems)
  const actions = keyList('Actions', body.actions, ACTIONS, problems)
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ name, pages, actions })
}

export async function listRoles (central, customerPkey) {
  const [rows] = await central.query(
    `SELECT r.pkey, r.name, r.pages, r.actions,
            (SELECT COUNT(*) FROM users u WHERE u.role_pkey = r.pkey AND u.deleted = 0) AS users
       FROM customer_role r WHERE r.customer_pkey = ? AND r.deleted = 0 ORDER BY r.name`, [customerPkey])
  return rows.map((r) => ({ pkey: r.pkey, name: r.name, pages: json(r.pages), actions: json(r.actions), users: Number(r.users) }))
}

const dupRole = (err) => {
  if (err.code === 'ER_DUP_ENTRY') throw new AuthError('A role with that name already exists.')
  throw err
}

export async function createRole (central, customerPkey, r, actor) {
  const [res] = await central.query(
    'INSERT INTO customer_role (customer_pkey, name, pages, actions, created_by) VALUES (?, ?, ?, ?, ?)',
    [customerPkey, r.name, JSON.stringify(r.pages), JSON.stringify(r.actions), actor]).catch(dupRole)
  return res.insertId
}

export async function updateRole (central, customerPkey, rolePkey, r, actor) {
  const [res] = await central.query(
    `UPDATE customer_role SET name = ?, pages = ?, actions = ?, last_updated_by = ?, version = version + 1
      WHERE pkey = ? AND customer_pkey = ? AND deleted = 0`,
    [r.name, JSON.stringify(r.pages), JSON.stringify(r.actions), actor, rolePkey, customerPkey]).catch(dupRole)
  if (!res.affectedRows) throw new AuthError('That role does not exist.')
}

export async function deleteRole (central, customerPkey, rolePkey, actor) {
  const [[n]] = await central.query('SELECT COUNT(*) AS c FROM users WHERE role_pkey = ? AND deleted = 0', [rolePkey])
  if (Number(n.c)) throw new AuthError('Users still have this role. Give them another role first.')
  const [res] = await central.query(
    'UPDATE customer_role SET deleted = 1, last_updated_by = ? WHERE pkey = ? AND customer_pkey = ? AND deleted = 0',
    [actor, rolePkey, customerPkey])
  if (!res.affectedRows) throw new AuthError('That role does not exist.')
}

/** Pkeys of users who have a role (their access changes with it). */
export async function usersWithRole (central, customerPkey, rolePkey) {
  const [rows] = await central.query(
    'SELECT pkey FROM users WHERE customer_pkey = ? AND role_pkey = ? AND deleted = 0', [customerPkey, rolePkey])
  return rows.map((r) => r.pkey)
}

// ---- users --------------------------------------------------------------------------------

/** Clean, frozen user from the admin's form. isNew also needs userName and a temporary password. */
export function validateUser (body, { isNew }) {
  const problems = []
  const u = {
    firstName: text(body.firstName), lastName: text(body.lastName), email: text(body.email).toLowerCase(),
    contactNo: text(body.contactNo), designation: text(body.designation), department: text(body.department),
    rolePkey: Number(body.rolePkey), enabled: body.enabled !== false
  }
  if (!u.firstName || u.firstName.length > 100) problems.push('First name is required (up to 100 characters).')
  if (u.lastName.length > 100) problems.push('Last name is longer than 100 characters.')
  if (!EMAIL_RE.test(u.email) || u.email.length > 255) problems.push('E-mail is not valid.')
  if (u.contactNo.length > 40) problems.push('Phone is longer than 40 characters.')
  if (u.designation.length > 120 || u.department.length > 120) problems.push('Designation and department: up to 120 characters.')
  if (!Number.isInteger(u.rolePkey) || u.rolePkey < 1) problems.push('Choose a role.')
  const extraPages = keyList('Extra pages', body.extraPages, PAGES, problems)
  const removedPages = keyList('Removed pages', body.removedPages, PAGES, problems)
  if (extraPages.some((p) => removedPages.includes(p))) problems.push('A page cannot be both added and removed.')
  // a new user is invited: they choose their own user name and password from the e-mail (lib/user-invite.js)
  if (isNew && !u.designation) problems.push('Designation is required.')
  if (isNew && !u.department) problems.push('Department is required.')
  const userName = null
  const password = null
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ ...u, extraPages, removedPages, userName, password })
}

const USER_COLS = `u.pkey, u.user_name, u.first_name, u.last_name, u.email_id, u.contact_no, u.designation, u.department,
  u.is_admin, u.enabled, u.account_non_locked, u.pwd_reset_required, u.invalid_attempts, u.role_pkey,
  u.extra_pages, u.removed_pages, r.name AS role_name, r.pages AS role_pages, r.actions AS role_actions,
  (SELECT MAX(t.expires_on) FROM user_token t WHERE t.user_type = 'customer_user' AND t.user_pkey = u.pkey AND t.purpose = 'invite'
      AND t.used_on IS NULL AND t.revoked_on IS NULL) AS invite_expires`

const userView = (r) => ({
  pkey: r.pkey, userName: r.user_name, firstName: r.first_name, lastName: r.last_name ?? '',
  name: [r.first_name, r.last_name].filter(Boolean).join(' '),
  email: r.email_id, contactNo: r.contact_no ?? '', designation: r.designation ?? '', department: r.department ?? '',
  isAdmin: r.is_admin === 1, enabled: r.enabled === 1, locked: r.account_non_locked !== 1,
  mustChangePassword: r.pwd_reset_required === 1, invalidAttempts: r.invalid_attempts,
  rolePkey: r.is_admin === 1 ? null : r.role_pkey, role: r.is_admin === 1 ? ADMIN_ROLE : (r.role_name ?? ''),
  extraPages: json(r.extra_pages), removedPages: json(r.removed_pages),
  invited: r.user_name == null,
  inviteExpiresOn: r.user_name == null && r.invite_expires ? new Date(r.invite_expires).toISOString() : null
})

export async function listUsers (central, customerPkey) {
  const [rows] = await central.query(
    `SELECT ${USER_COLS} FROM users u LEFT JOIN customer_role r ON r.pkey = u.role_pkey AND r.deleted = 0
      WHERE u.customer_pkey = ? AND u.deleted = 0 ORDER BY u.is_admin DESC, u.first_name, u.last_name`, [customerPkey])
  return rows.map(userView)
}

/** What one user may open and do (for the app and the server's page guard). */
export async function userAccess (central, userPkey, planModules) {
  const [[r]] = await central.query(
    `SELECT ${USER_COLS} FROM users u LEFT JOIN customer_role r ON r.pkey = u.role_pkey AND r.deleted = 0
      WHERE u.pkey = ? AND u.deleted = 0`, [userPkey])
  if (!r) return null
  const v = userView(r)
  const pages = effectivePages({ isAdmin: v.isAdmin, rolePages: json(r.role_pages), extraPages: v.extraPages, removedPages: v.removedPages }, planModules)
  const actions = v.isAdmin ? [...ACTIONS] : json(r.role_actions).filter((a) => ACTIONS.includes(a))
  return Object.freeze({ pkey: v.pkey, userName: v.userName, name: v.name, role: v.role, isAdmin: v.isAdmin, pages, actions })
}

async function roleOfCustomer (conn, customerPkey, rolePkey) {
  const [[r]] = await conn.query('SELECT pkey FROM customer_role WHERE pkey = ? AND customer_pkey = ? AND deleted = 0', [rolePkey, customerPkey])
  if (!r) throw new AuthError('That role does not exist. Reload the page and try again.')
}

/** The target user, only if it belongs to this customer and is not the admin (MPM manages the admin). */
async function memberOf (central, customerPkey, userPkey) {
  const [[u]] = await central.query(
    'SELECT pkey, user_name, is_admin FROM users WHERE pkey = ? AND customer_pkey = ? AND deleted = 0', [userPkey, customerPkey])
  if (!u) throw new AuthError('That user does not exist.')
  if (u.is_admin === 1) throw new AuthError('The company admin account is managed by MPM. Contact MPM to change it.')
  return u
}

const dupUser = (err) => {
  if (err.code !== 'ER_DUP_ENTRY') throw err
  if (/uq_users_email/.test(err.message)) throw new AuthError('That e-mail is already used by another user.')
  throw new AuthError('That user name is already taken. Choose another.')
}

/** New user with a temporary password; must choose their own at first sign-in (pwd_reset_required). */
export async function createUser (central, customerPkey, u, actor) {
  await roleOfCustomer(central, customerPkey, u.rolePkey)
  // no user name or password yet: the person sets both from the invite e-mail; until then nobody can sign in as them
  const [res] = await central.query(
    `INSERT INTO users (customer_pkey, user_name, password, first_name, last_name, email_id, contact_no, designation,
                        department, role_pkey, extra_pages, removed_pages, is_admin, enabled, pwd_reset_required, created_by)
     VALUES (?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?)`,
    [customerPkey, u.firstName, u.lastName || null, u.email,
      u.contactNo || null, u.designation || null, u.department || null, u.rolePkey,
      JSON.stringify(u.extraPages), JSON.stringify(u.removedPages), u.enabled ? 1 : 0, actor]).catch(dupUser)
  return res.insertId
}

export async function updateUser (central, customerPkey, userPkey, u, actor) {
  await memberOf(central, customerPkey, userPkey)
  await roleOfCustomer(central, customerPkey, u.rolePkey)
  await central.query(
    `UPDATE users SET first_name = ?, last_name = ?, email_id = ?, contact_no = ?, designation = ?, department = ?,
            role_pkey = ?, extra_pages = ?, removed_pages = ?, enabled = ?, last_updated_by = ?, version = version + 1
      WHERE pkey = ?`,
    [u.firstName, u.lastName || null, u.email, u.contactNo || null, u.designation || null, u.department || null,
      u.rolePkey, JSON.stringify(u.extraPages), JSON.stringify(u.removedPages), u.enabled ? 1 : 0, actor, userPkey]).catch(dupUser)
}

export async function setUserEnabled (central, customerPkey, userPkey, enabled, actor) {
  await memberOf(central, customerPkey, userPkey)
  await central.query('UPDATE users SET enabled = ?, last_updated_by = ? WHERE pkey = ?', [enabled ? 1 : 0, actor, userPkey])
}

/** Unlocking also clears the wrong-password count (as SandMan). */
export async function setUserLocked (central, customerPkey, userPkey, locked, actor) {
  await memberOf(central, customerPkey, userPkey)
  await central.query(
    `UPDATE users SET account_non_locked = ?, invalid_attempts = IF(? = 1, invalid_attempts, 0), last_updated_by = ?
      WHERE pkey = ?`, [locked ? 0 : 1, locked ? 1 : 0, actor, userPkey])
}

/** New temporary password; the user must choose their own at next sign-in. Also unlocks. */
export async function resetUserPassword (central, customerPkey, userPkey, password, actor) {
  const u = await memberOf(central, customerPkey, userPkey)
  if (u.user_name == null) throw new AuthError('This person has not joined yet. Send the invite again instead.')
  await central.query(
    `UPDATE users SET password = ?, pwd_reset_required = 1, account_non_locked = 1, invalid_attempts = 0,
            last_updated_by = ? WHERE pkey = ?`, [sandmanHash(password, u.user_name), actor, userPkey])
}
