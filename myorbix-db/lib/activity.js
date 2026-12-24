// User activity, as SandMan master's audit_login / audit_pages, in the tables central-extra.sql already has:
//   user_session   one signed-in browser: when it started, when and how it ended (logout, expired, revoked, disabled)
//   login_history  every sign-in try: success, wrong password, locked, ... with IP and browser
//   module_usage   each module / page opened from the side menu
//   user_activity  changes made by an admin or MPM: user added, locked, password reset link sent, ...
// Only the SHA-256 of a session cookie is stored, never the cookie.
import { createHash } from 'node:crypto'

export const END_REASONS = Object.freeze(['logout', 'expired', 'revoked', 'disabled'])
export const LOGIN_RESULTS = Object.freeze(['success', 'wrong_password', 'unknown_user', 'locked', 'disabled', 'customer_suspended'])
const MAX_ROWS = 2000
const MAX_DAYS = 366
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const cut = (v, n) => (v == null ? null : String(v).replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, n) || null)
const sha = (v) => createHash('sha256').update(String(v)).digest('hex')

/** A new session row; returns its id. */
export async function startSession (central, { sid, userPkey, customerPkey, ip, userAgent, idleMs }) {
  const [r] = await central.query(
    `INSERT INTO user_session (token_hash, user_type, user_pkey, customer_pkey, ip_address, user_agent, expires_on)
     VALUES (?, 'customer_user', ?, ?, ?, ?, DATE_ADD(NOW(3), INTERVAL ? SECOND))`,
    [sha(sid), userPkey, customerPkey, cut(ip, 45), cut(userAgent, 500), Math.round(idleMs / 1000)])
  return r.insertId
}

/** Ends a session row (and its sign-in row) once; later calls do nothing. */
export async function endSession (central, sessionId, reason) {
  const why = END_REASONS.includes(reason) ? reason : 'revoked'
  await central.query('UPDATE user_session SET ended_on = NOW(3), end_reason = ? WHERE pkey = ? AND ended_on IS NULL', [why, sessionId])
  await central.query('UPDATE login_history SET logout_on = NOW(3) WHERE session_pkey = ? AND logout_on IS NULL', [sessionId])
}

/** At server start every session in memory is gone: close what the log still has open. */
export async function endAllOpenSessions (central) {
  const [r] = await central.query("UPDATE user_session SET ended_on = NOW(3), end_reason = 'expired' WHERE ended_on IS NULL")
  await central.query('UPDATE login_history h JOIN user_session s ON s.pkey = h.session_pkey SET h.logout_on = s.ended_on WHERE h.logout_on IS NULL')
  return r.affectedRows
}

/** One sign-in try. user = { userPkey, customerPkey } when the user name was found. */
export async function recordLogin (central, { userName, user = null, result, sessionId = null, ip, userAgent }) {
  const res = LOGIN_RESULTS.includes(result) ? result : 'wrong_password'
  await central.query(
    `INSERT INTO login_history (user_type, user_pkey, customer_pkey, user_name_entered, result, session_pkey, ip_address, user_agent)
     VALUES ('customer_user', ?, ?, ?, ?, ?, ?, ?)`,
    [user?.userPkey ?? null, user?.customerPkey ?? null, cut(userName, 255) ?? '', res, sessionId, cut(ip, 45), cut(userAgent, 500)])
}

/** A module / page opened from the side menu. */
export async function recordPage (central, { sessionId, userPkey, customerPkey, module, page }) {
  const p = cut(page, 80)
  if (!sessionId || !p) return
  await central.query(
    `INSERT INTO module_usage (session_pkey, customer_pkey, user_pkey, module_key, page_key, opened_on)
     VALUES (?, ?, ?, ?, ?, NOW(3))`, [sessionId, customerPkey, userPkey, cut(module, 40) ?? '-', p])
}

/** A change made by a customer admin or MPM. by = { type: 'customer_user' | 'super_admin', pkey }. */
export async function recordChange (central, { by, customerPkey, action, entityType = null, entityId = null, summary, ip = null }) {
  await central.query(
    `INSERT INTO user_activity (user_type, user_pkey, customer_pkey, action, entity_type, entity_pkey, summary, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [by.type === 'super_admin' ? 'super_admin' : 'customer_user', by.pkey ?? 0, customerPkey, cut(action, 60), cut(entityType, 40),
      entityId, cut(summary, 500), cut(ip, 45)])
}

/** The filter from the page: from / to as YYYY-MM-DD (both days included), an optional user, admins left out or not. */
export function validateActivityFilter (q) {
  const from = String(q.from ?? ''), to = String(q.to ?? '')
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    throw Object.assign(new Error('Choose a start date and an end date.'), { status: 400 })
  }
  const days = (Date.parse(to) - Date.parse(from)) / 864e5
  if (days < 0) throw Object.assign(new Error('The end date is before the start date.'), { status: 400 })
  if (days > MAX_DAYS) throw Object.assign(new Error('Choose at most one year at a time.'), { status: 400 })
  const user = q.user ? Number(q.user) : null
  if (user !== null && (!Number.isInteger(user) || user < 1)) throw Object.assign(new Error('That user is not valid.'), { status: 400 })
  return Object.freeze({ from, to, user, nonAdmin: q.nonAdmin === '1' || q.nonAdmin === true })
}

const nameOf = (r) => [r.first_name, r.last_name].filter(Boolean).join(' ')

/** Sign-ins, pages and changes of one customer between from and to (inclusive). Newest first, at most MAX_ROWS each. */
export async function listActivity (central, customerPkey, f) {
  const range = [`${f.from} 00:00:00`, `${f.to} 23:59:59.999`]
  const userSql = (col) => (f.user ? ` AND ${col} = ${Number(f.user)}` : '') + (f.nonAdmin ? ' AND (u.is_admin IS NULL OR u.is_admin = 0)' : '')
  const [logins] = await central.query(
    `SELECT h.login_on, h.logout_on, h.result, h.user_name_entered, h.ip_address, h.user_agent, s.end_reason,
            u.first_name, u.last_name, u.is_admin
       FROM login_history h LEFT JOIN users u ON u.pkey = h.user_pkey LEFT JOIN user_session s ON s.pkey = h.session_pkey
      WHERE h.user_type = 'customer_user' AND h.customer_pkey = ? AND h.login_on BETWEEN ? AND ?${userSql('h.user_pkey')}
      ORDER BY h.login_on DESC LIMIT ${MAX_ROWS}`, [customerPkey, ...range])
  const [pages] = await central.query(
    `SELECT m.opened_on, m.module_key, m.page_key, u.user_name, u.first_name, u.last_name, u.is_admin
       FROM module_usage m LEFT JOIN users u ON u.pkey = m.user_pkey
      WHERE m.customer_pkey = ? AND m.opened_on BETWEEN ? AND ?${userSql('m.user_pkey')}
      ORDER BY m.opened_on DESC LIMIT ${MAX_ROWS}`, [customerPkey, ...range])
  const [changes] = await central.query(
    `SELECT a.created_on, a.user_type, a.action, a.summary, a.ip_address, a.entity_pkey,
            u.user_name, u.first_name, u.last_name, u.is_admin, sa.user_name AS sa_name
       FROM user_activity a
       LEFT JOIN users u ON a.user_type = 'customer_user' AND u.pkey = a.user_pkey
       LEFT JOIN super_admin_user sa ON a.user_type = 'super_admin' AND sa.pkey = a.user_pkey
      WHERE a.customer_pkey = ? AND a.created_on BETWEEN ? AND ?` +
      (f.user ? ` AND (a.entity_pkey = ${Number(f.user)} OR (a.user_type = 'customer_user' AND a.user_pkey = ${Number(f.user)}))` : '') +
      ` ORDER BY a.created_on DESC LIMIT ${MAX_ROWS}`, [customerPkey, ...range])
  return Object.freeze({
    logins: logins.map((r) => ({
      at: r.login_on, out: r.logout_on, result: r.result, endReason: r.end_reason ?? null, userName: r.user_name_entered,
      name: nameOf(r), isAdmin: r.is_admin === 1, ip: r.ip_address, browser: r.user_agent
    })),
    pages: pages.map((r) => ({ at: r.opened_on, module: r.module_key, page: r.page_key, userName: r.user_name, name: nameOf(r), isAdmin: r.is_admin === 1 })),
    changes: changes.map((r) => ({
      at: r.created_on, by: r.user_type === 'super_admin' ? `MPM (${r.sa_name ?? 'super admin'})` : (nameOf(r) || r.user_name || '-'),
      action: r.action, summary: r.summary, ip: r.ip_address
    })),
    limit: MAX_ROWS
  })
}

/** Last successful sign-in of every user of one customer: Map(user pkey -> date). (Administration › Users, 24 Dec) */
export async function lastSignIns (central, customerPkey) {
  const [rows] = await central.query(
    `SELECT user_pkey, MAX(login_on) AS at FROM login_history
      WHERE user_type = 'customer_user' AND customer_pkey = ? AND result = 'success' AND user_pkey IS NOT NULL
      GROUP BY user_pkey`, [customerPkey])
  return new Map(rows.map((r) => [Number(r.user_pkey), r.at]))
}

/** Changes whose action starts with prefix (e.g. 'equipment.'), any customer or none: newest first. (Equipment library › History, 24 Dec) */
export async function listLibraryChanges (central, prefix, limit = 300) {
  const [rows] = await central.query(
    `SELECT a.created_on, a.action, a.summary, a.customer_pkey, c.name AS customer_name, sa.user_name AS sa_name
       FROM user_activity a
       LEFT JOIN super_admin_user sa ON a.user_type = 'super_admin' AND sa.pkey = a.user_pkey
       LEFT JOIN customers c ON c.pkey = a.customer_pkey
      WHERE a.action LIKE ? ORDER BY a.created_on DESC LIMIT ${Math.min(Math.max(Number(limit) || 300, 1), MAX_ROWS)}`,
    [String(prefix).replace(/[%_\\]/g, '\\$&') + '%'])
  return rows.map((r) => ({ at: r.created_on, by: r.sa_name ?? 'super admin', action: r.action, summary: r.summary, customer: r.customer_pkey ? (r.customer_name || `customer ${r.customer_pkey}`) : null }))
}
