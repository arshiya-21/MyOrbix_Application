// Password reset by e-mail link, started by MPM (super admin) for a customer's user, or by the person themselves with
// "Forgot password?" on the sign-in page (24 Dec; at most SELF_RESET_PER_HOUR links an hour): nobody types or sees the new
// password. The link works once, for 24 hours; only its SHA-256 is stored (orbix_dev.user_token, purpose
// 'password_reset'). Using it sets the new password and unlocks the account.
import { randomBytes } from 'node:crypto'
import { AuthError, validateNewPassword } from './auth.js'
import { sandmanHash } from './password.js'
import { TOKEN_RE, newToken, mailPage, INFO_MAIL } from './invite-mail.js'
import { inviteTokenHash, INVITE_HOURS } from './user-invite.js'

export const RESET_HOURS = INVITE_HOURS
export const SELF_RESET_PER_HOUR = 3
const WHO_RE = /^\S{3,254}$/
const MAX_MATCHES = 5
const NOT_VALID = 'This link is not valid any more: it was used, replaced or is older than 24 hours. Ask for a new one.'

const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export const resetLink = (baseUrl, token) => `${String(baseUrl).replace(/\/+$/, '')}/reset/${token}`

/** The reset e-mail: the person's name, their user name, the company and the link; no password. */
export function resetMail ({ firstName, lastName, userName, company }, url) {
  const name = oneLine([firstName, lastName].filter(Boolean).join(' ')) || 'Sir / Madam'
  const lead = `A new password was asked for your MyOrbix login "${oneLine(userName)}" at ${oneLine(company)}.`
  const next = `Open the link below to choose a new password. The link works once, for ${RESET_HOURS} hours.`
  const html = mailPage([
    `Dear ${esc(name)},`, esc(lead), esc(next),
    `<b><a href="${esc(url)}">Choose a new password</a></b>`,
    `If you did not ask for this, ignore this e-mail: your password stays the same. For help, write to <a href="mailto:${INFO_MAIL}">${INFO_MAIL}</a>.`
  ])
  const body = `Dear ${name},\n\n${lead}\n\n${next}\n\n${url}\n\n` +
    `If you did not ask for this, ignore this e-mail: your password stays the same. For help, write to ${INFO_MAIL}.\n\nThank You.\nMPM Infosoft.`
  return Object.freeze({ subject: 'MyOrbix - Choose a new password', body, html })
}

/** Queues a reset link for a user of this customer who has joined; any earlier reset link stops working.
 *  byType: who asked (super_admin, or customer_user when the person asked themselves); ip: where the ask came from. */
export async function sendPasswordReset (central, { userPkey, customerPkey, sentBy = null, byType = 'super_admin', ip = null, baseUrl, rand }) {
  const [[u]] = await central.query(
    `SELECT u.pkey, u.first_name, u.last_name, u.email_id, u.user_name, c.name AS customer_name
       FROM users u JOIN customers c ON c.pkey = u.customer_pkey
      WHERE u.pkey = ? AND u.customer_pkey = ? AND u.deleted = 0`, [userPkey, customerPkey])
  if (!u) throw new AuthError('That user does not exist.')
  if (u.user_name == null) throw new AuthError('This person has not joined yet. Send the invite again instead.')
  if (!u.email_id) throw new AuthError('This user has no e-mail address. Add one first.')
  const token = newToken(rand ?? randomBytes(32))
  await central.query(
    `UPDATE user_token SET revoked_on = NOW(3)
      WHERE user_type = 'customer_user' AND user_pkey = ? AND purpose = 'password_reset' AND used_on IS NULL AND revoked_on IS NULL`, [u.pkey])
  await central.query(
    `INSERT INTO user_token (purpose, user_type, user_pkey, token_hash, created_by_type, created_by_pkey, requested_ip, expires_on)
     VALUES ('password_reset', 'customer_user', ?, ?, ?, ?, ?, DATE_ADD(NOW(3), INTERVAL ? HOUR))`,
    [u.pkey, inviteTokenHash(token), byType, sentBy, ip ? String(ip).slice(0, 45) : null, RESET_HOURS])
  const mail = resetMail({ firstName: u.first_name, lastName: u.last_name, userName: u.user_name, company: u.customer_name },
    resetLink(baseUrl, token))
  await central.query('INSERT INTO mail_outbox (to_email, subject, body, body_html) VALUES (?, ?, ?, ?)',
    [u.email_id, mail.subject, mail.body, mail.html])
  return Object.freeze({ token, email: u.email_id })
}

/**
 * "Forgot password?": who is a user name or e-mail address. Every active user who has joined and matches gets the
 * reset link, unless they already asked SELF_RESET_PER_HOUR times in the last hour. Never throws for an unknown
 * person: the caller answers the same way whatever happens, so the page cannot tell which accounts exist.
 * Returns [{ userPkey, customerPkey, sent, reason }] for the server log and the activity log only.
 */
export async function requestOwnPasswordReset (central, { who, baseUrl, ip = null, rand }) {
  const id = typeof who === 'string' ? who.trim() : ''
  if (!WHO_RE.test(id)) return []
  const [rows] = await central.query(
    `SELECT u.pkey, u.customer_pkey FROM users u JOIN customers c ON c.pkey = u.customer_pkey
      WHERE u.deleted = 0 AND c.deleted = 0 AND u.user_name IS NOT NULL AND (u.user_name = ? OR u.email_id = ?)
      ORDER BY u.pkey LIMIT ${MAX_MATCHES}`, [id, id])
  const out = []
  for (const r of rows) out.push(await resetOne(central, r, { baseUrl, ip, rand }))
  return out
}

async function resetOne (central, r, { baseUrl, ip, rand }) {
  const result = (sent, reason) => Object.freeze({ userPkey: r.pkey, customerPkey: r.customer_pkey, sent, reason })
  const [[c]] = await central.query(
    `SELECT COUNT(*) AS n FROM user_token
      WHERE user_type = 'customer_user' AND user_pkey = ? AND purpose = 'password_reset' AND created_by_type = 'customer_user'
        AND created_on > NOW(3) - INTERVAL 1 HOUR`, [r.pkey])
  if (Number(c?.n) >= SELF_RESET_PER_HOUR) return result(false, 'limit')
  try {
    await sendPasswordReset(central, { userPkey: r.pkey, customerPkey: r.customer_pkey, sentBy: r.pkey, byType: 'customer_user', ip, baseUrl, rand })
    return result(true, null)
  } catch (err) {
    if (!(err instanceof AuthError)) throw err
    return result(false, 'no-email')
  }
}

/** The person behind a reset link that still works, or AuthError. */
export async function findPasswordReset (central, token) {
  if (!TOKEN_RE.test(String(token ?? ''))) throw new AuthError(NOT_VALID)
  const [[r]] = await central.query(
    `SELECT t.pkey AS token_id, u.pkey AS user_pkey, u.customer_pkey, u.user_name, u.first_name, u.last_name, c.name AS customer_name
       FROM user_token t JOIN users u ON u.pkey = t.user_pkey JOIN customers c ON c.pkey = u.customer_pkey
      WHERE t.token_hash = ? AND t.purpose = 'password_reset' AND t.user_type = 'customer_user'
        AND t.used_on IS NULL AND t.revoked_on IS NULL AND t.expires_on > NOW(3)
        AND u.deleted = 0 AND u.user_name IS NOT NULL AND c.deleted = 0`, [inviteTokenHash(token)])
  if (!r) throw new AuthError(NOT_VALID)
  return Object.freeze({
    tokenId: r.token_id, userPkey: r.user_pkey, customerPkey: r.customer_pkey, userName: r.user_name,
    name: oneLine([r.first_name, r.last_name].filter(Boolean).join(' ')), company: r.customer_name ?? ''
  })
}

/** Sets the new password from the link, unlocks the account. Returns { userPkey, userName, company }. */
export async function acceptPasswordReset (central, token, body) {
  const reset = await findPasswordReset(central, token)
  const password = validateNewPassword({ password: body?.password, confirm: body?.confirm })
  const [claim] = await central.query(
    'UPDATE user_token SET used_on = NOW(3) WHERE pkey = ? AND used_on IS NULL AND revoked_on IS NULL AND expires_on > NOW(3)',
    [reset.tokenId])
  if (claim.affectedRows !== 1) throw new AuthError(NOT_VALID)
  await central.query(
    `UPDATE users SET password = ?, last_pwd_changed_on = NOW(), pwd_reset_required = 0, account_non_locked = 1,
            invalid_attempts = 0, last_updated_by = 'reset link', version = version + 1
      WHERE pkey = ? AND deleted = 0`, [sandmanHash(password, reset.userName), reset.userPkey])
  return Object.freeze({ userPkey: reset.userPkey, userName: reset.userName, company: reset.company })
}
