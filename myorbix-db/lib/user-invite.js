// Inviting a user: the company admin enters the person's name, e-mail, phone, designation, department and role
// (lib/team.js createUser, no user name or password). MyOrbix e-mails them a link; with it they choose their own
// user name and password, and only then can they sign in. The link works once, for 24 hours, and only for that
// person of that customer. Only the SHA-256 of the link's code is stored (orbix_dev.user_token, purpose 'invite').
import { createHash, randomBytes } from 'node:crypto'
import { AuthError, validateNewPassword } from './auth.js'
import { USER_NAME_RE } from './super-admin.js'
import { sandmanHash } from './password.js'
import { TOKEN_RE, newToken, mailPage, INFO_MAIL } from './invite-mail.js'

export const INVITE_HOURS = 24
const NOT_VALID = 'This link is not valid any more: it was used, cancelled or is older than 24 hours. Ask your company admin to send a new one.'

const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** What is stored for a link code: SHA-256, hex (user_token.token_hash CHAR(64)). */
export const inviteTokenHash = (token) => createHash('sha256').update(String(token)).digest('hex')

/** The link in the e-mail. baseUrl like "https://app.myorbix.ai". */
export const joinLink = (baseUrl, token) => `${String(baseUrl).replace(/\/+$/, '')}/join/${token}`

/** The invite e-mail, in SandMan's mail layout. Only the person's name, the company and the link; no secrets. */
export function userInviteMail ({ firstName, lastName, company, inviter }, url) {
  const name = oneLine([firstName, lastName].filter(Boolean).join(' ')) || 'Sir / Madam'
  const co = oneLine(company)
  const by = oneLine(inviter)
  const lead = `${by ? `${by} has` : 'Your company admin has'} added you to ${co} on MyOrbix.`
  const next = `Open the link below to choose your user name and password. The link works once, for ${INVITE_HOURS} hours.`
  const html = mailPage([
    `Dear ${esc(name)},`,
    esc(lead),
    esc(next),
    `<b><a href="${esc(url)}">Set up my MyOrbix account</a></b>`,
    `If you did not expect this e-mail, you can ignore it. For help, write to <a href="mailto:${INFO_MAIL}">${INFO_MAIL}</a>.`
  ])
  const body = `Dear ${name},\n\n${lead}\n\n${next}\n\n${url}\n\n` +
    `If you did not expect this e-mail, you can ignore it. For help, write to ${INFO_MAIL}.\n\nThank You.\nMPM Infosoft.`
  return Object.freeze({ subject: `MyOrbix - You have been added to ${co}`.slice(0, 255), body, html })
}

async function revokeOpen (central, userPkey) {
  await central.query(
    `UPDATE user_token SET revoked_on = NOW(3)
      WHERE user_type = 'customer_user' AND user_pkey = ? AND purpose = 'invite' AND used_on IS NULL AND revoked_on IS NULL`, [userPkey])
}

/**
 * Makes a new link for a person of this customer who has not joined yet, cancels any earlier one, and queues the e-mail.
 * Returns { token } (the code is only in the e-mail and this return value).
 */
export async function sendUserInvite (central, { userPkey, customerPkey, invitedBy = null, byType = 'customer_user', inviterName = '', baseUrl, rand }) {
  const [[u]] = await central.query(
    `SELECT u.pkey, u.first_name, u.last_name, u.email_id, u.user_name, u.is_admin, c.name AS customer_name
       FROM users u JOIN customers c ON c.pkey = u.customer_pkey
      WHERE u.pkey = ? AND u.customer_pkey = ? AND u.deleted = 0`, [userPkey, customerPkey])
  if (!u) throw new AuthError('That user does not exist.')
  if (u.user_name !== null && u.user_name !== undefined) throw new AuthError(`${u.first_name} has already joined and signs in as "${u.user_name}".`)
  const token = newToken(rand ?? randomBytes(32))
  await revokeOpen(central, u.pkey)
  await central.query(
    `INSERT INTO user_token (purpose, user_type, user_pkey, token_hash, created_by_type, created_by_pkey, expires_on)
     VALUES ('invite', 'customer_user', ?, ?, ?, ?, DATE_ADD(NOW(3), INTERVAL ? HOUR))`,
    [u.pkey, inviteTokenHash(token), byType === 'super_admin' ? 'super_admin' : 'customer_user', invitedBy, INVITE_HOURS])
  const mail = userInviteMail({ firstName: u.first_name, lastName: u.last_name, company: u.customer_name, inviter: inviterName },
    joinLink(baseUrl, token))
  await central.query('INSERT INTO mail_outbox (to_email, subject, body, body_html) VALUES (?, ?, ?, ?)',
    [u.email_id, mail.subject, mail.body, mail.html])
  return Object.freeze({ token })
}

/** The person behind a link that still works, or AuthError. */
export async function findUserInvite (central, token) {
  if (!TOKEN_RE.test(String(token ?? ''))) throw new AuthError(NOT_VALID)
  const [[r]] = await central.query(
    `SELECT t.pkey AS token_id, u.pkey AS user_pkey, c.pkey AS customer_pkey, u.first_name, u.last_name, u.email_id,
            c.name AS customer_name
       FROM user_token t JOIN users u ON u.pkey = t.user_pkey JOIN customers c ON c.pkey = u.customer_pkey
      WHERE t.token_hash = ? AND t.purpose = 'invite' AND t.user_type = 'customer_user'
        AND t.used_on IS NULL AND t.revoked_on IS NULL AND t.expires_on > NOW(3)
        AND u.deleted = 0 AND u.user_name IS NULL AND c.deleted = 0 AND c.is_active = 1`, [inviteTokenHash(token)])
  if (!r) throw new AuthError(NOT_VALID)
  return Object.freeze({
    tokenId: r.token_id, userPkey: r.user_pkey, customerPkey: r.customer_pkey,
    firstName: r.first_name ?? '', lastName: r.last_name ?? '', email: r.email_id ?? '', company: r.customer_name ?? ''
  })
}

/** The person's choice of user name and password. Returns { userName, company }. */
export async function acceptUserInvite (central, token, body) {
  const invite = await findUserInvite(central, token)
  const userName = String(body?.userName ?? '').trim()
  if (!USER_NAME_RE.test(userName)) throw new AuthError('User name: 3-100 characters, letters, digits, . _ - only.')
  const password = validateNewPassword({ password: body?.password, confirm: body?.confirm })
  const [[taken]] = await central.query('SELECT pkey FROM users WHERE user_name = ? AND deleted = 0', [userName])
  if (taken) throw new AuthError('That user name is already taken. Choose another.')
  // take the link first, so two tabs cannot both use it
  const [claim] = await central.query(
    'UPDATE user_token SET used_on = NOW(3) WHERE pkey = ? AND used_on IS NULL AND revoked_on IS NULL AND expires_on > NOW(3)',
    [invite.tokenId])
  if (claim.affectedRows !== 1) throw new AuthError(NOT_VALID)
  const giveBack = () => central.query('UPDATE user_token SET used_on = NULL WHERE pkey = ?', [invite.tokenId])
  let res
  try {
    [res] = await central.query(
      `UPDATE users SET user_name = ?, password = ?, last_pwd_changed_on = NOW(), pwd_reset_required = 0,
              last_updated_by = 'invite link', version = version + 1
        WHERE pkey = ? AND user_name IS NULL AND deleted = 0`, [userName, sandmanHash(password, userName), invite.userPkey])
  } catch (err) {
    await giveBack()
    if (err.code === 'ER_DUP_ENTRY') throw new AuthError('That user name is already taken. Choose another.')
    throw err
  }
  if (res.affectedRows !== 1) throw new AuthError(NOT_VALID)
  return Object.freeze({ userName, company: invite.company })
}

/** Takes back an invite: removes the person (who never joined) and their link. Only within the admin's own customer. */
export async function cancelUserInvite (central, customerPkey, userPkey) {
  const [res] = await central.query(
    'DELETE FROM users WHERE pkey = ? AND customer_pkey = ? AND user_name IS NULL AND is_admin = 0 AND deleted = 0',
    [userPkey, customerPkey])
  if (res.affectedRows !== 1) throw new AuthError('That invite cannot be cancelled: the person has already joined, or is not in your company.')
  await revokeOpen(central, userPkey)
}
