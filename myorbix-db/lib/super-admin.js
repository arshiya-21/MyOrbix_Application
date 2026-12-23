// The one super admin (SandMan: super_admin_user), who signs in at /mosa/home.
// Only one may exist: this code refuses a second, and so does the table
// (unique key on single_super_admin).
import mysql from 'mysql2/promise'
import { sandmanHash } from './password.js'
import { secureOptions } from './db.js'

export const USER_NAME_RE = /^[A-Za-z0-9._-]{3,100}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MIN_PASSWORD = 10

/** Returns a clean, frozen request or throws with every problem listed. */
export function validateSuperAdmin ({ userName, email, name, password, confirm }) {
  const problems = []
  const u = String(userName ?? '').trim()
  const e = String(email ?? '').trim().toLowerCase()
  const n = String(name ?? '').trim()
  const p = String(password ?? '')
  if (!USER_NAME_RE.test(u)) problems.push('user name: 3-100 characters, letters, digits, . _ - only')
  if (!EMAIL_RE.test(e) || e.length > 255) problems.push('e-mail is not valid')
  if (n.length > 200) problems.push('name is longer than 200 characters')
  if (p.length < MIN_PASSWORD) problems.push(`password must be at least ${MIN_PASSWORD} characters`)
  if (p !== String(confirm ?? '')) problems.push('the two passwords are not the same')
  if (problems.length) throw new Error(problems.join('\n'))
  return Object.freeze({ userName: u, email: e, name: n || null, password: p })
}

/** Creates the super admin; refuses if one already exists. Returns its pkey. */
export async function createSuperAdmin (cfg, req, { actor = 'create-super-admin' } = {}) {
  const conn = await mysql.createConnection({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database: cfg.centralDb,
    ...secureOptions(cfg.host)
  })
  try {
    const [rows] = await conn.query('SELECT user_name FROM super_admin_user WHERE deleted = 0')
    if (rows.length) {
      throw new Error(`A super admin already exists (${rows[0].user_name}). Only one is allowed.`)
    }
    const [res] = await conn.query(
      'INSERT INTO super_admin_user (user_name, email_id, name, password, created_by) VALUES (?, ?, ?, ?, ?)',
      [req.userName, req.email, req.name, sandmanHash(req.password, req.userName), actor])
    return res.insertId
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new Error('A super admin already exists. Only one is allowed.')
    throw err
  } finally {
    await conn.end()
  }
}
