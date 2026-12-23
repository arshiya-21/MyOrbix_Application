// Invite e-mails, as SandMan's Mail-Tmpl/invite_requested.html, approve_invite.html and reject_invite.html:
//   to MPM:        "Dear Admin, <company> has requested for using MyOrbix application. Kindly click here to approve
//                   full version or click here to approve lite version or click here to reject."
//   to the person: approved (Full / Lite) or "cannot be activated".
// The links carry a one-time random code and work without signing in, as SandMan. Only its SHA-256 is stored
// (site_request.action_token), so a copy of the database cannot be used to approve anything.
// Unlike SandMan, Reject really rejects (SandMan's reject link approved the request as Lite).
// On approval the code is replaced by a new one that goes to the person as SandMan's register link
// (/register/<code>): they choose their user name and password there, and that creates the customer.
import { randomBytes, createHash } from 'node:crypto'
import { AuthError } from './auth.js'

export const INVITE_ACTIONS = Object.freeze({
  approve_full: Object.freeze({ status: 'approved', full: 1, label: 'approve full version' }),
  approve_lite: Object.freeze({ status: 'approved', full: 0, label: 'approve lite version' }),
  reject: Object.freeze({ status: 'rejected', full: null, label: 'reject' })
})
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/
export const LINK_BY = 'e-mail link'
export const INFO_MAIL = 'info@myorbix.ai'
const FOOT = 'The electronic communication and its contents are confidential, non-public and privileged information and are intended solely for the addressee.'

/** 43-character code for the links (32 random bytes). */
export const newToken = (rand = randomBytes(32)) => rand.toString('base64url')
/** What is stored for a code: its SHA-256, also 43 base64url characters. */
export const tokenHash = (token) => createHash('sha256').update(String(token)).digest('base64url')
/** One line in the plain-text mail (a typed company name cannot add lines that look like links). */
const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** The three links for one request. baseUrl like "https://app.myorbix.ai" (no trailing slash). */
export function inviteLinks (baseUrl, token) {
  const base = `${String(baseUrl).replace(/\/+$/, '')}/api/invite/${token}`
  return Object.freeze(Object.fromEntries(Object.keys(INVITE_ACTIONS).map((a) => [a, `${base}/${a}`])))
}

/** The person's register link (SandMan's register/<uuid>), sent with the approval. */
export function registerLink (baseUrl, token) {
  return `${String(baseUrl).replace(/\/+$/, '')}/register/${token}`
}

/** SandMan's mail layout: one narrow column, plain paragraphs, "Thank You. / MPM Infosoft." and the notice. */
export function mailPage (paragraphs) {
  return page(paragraphs)
}
function page (paragraphs) {
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>MyOrbix</title></head><body>' +
    '<div style="max-width:520px;color:#000;line-height:20px;font-size:14px;font-family:Helvetica,Arial,sans-serif;padding:20px 40px">' +
    paragraphs.map((p) => `<p style="margin:0 0 14px 0">${p}</p>`).join('') +
    '<h4 style="margin:15px 0 0;font-weight:bold;color:#666">Thank You.</h4><h4 style="margin:0;font-weight:bold;color:#666">MPM Infosoft.</h4>' +
    '<div style="margin-top:30px;border-top:2px solid #8BAB2A;height:1px"></div>' +
    `<p style="font-size:13px;color:#969191;margin:5px 0">${FOOT}</p></div></body></html>`
}

/** E-mail to MPM about a new invite request: SandMan's short text, the three links and the reference only. */
export function inviteRequestedMail ({ company, email }, reference, links) {
  const who = oneLine(company || email)
  const html = page([
    'Dear Admin,',
    `${esc(who)} has requested for using MyOrbix application.`,
    `<b>Kindly <a href="${esc(links.approve_full)}">click here</a> to approve full version or <a href="${esc(links.approve_lite)}">click here</a> ` +
      `to approve lite version or <a href="${esc(links.reject)}">click here</a> to reject.</b>`,
    `Reference: ${esc(reference)}`
  ])
  const text = `Dear Admin,\n\n${who} has requested for using MyOrbix application.\n\n` +
    `Approve full version: ${links.approve_full}\nApprove lite version: ${links.approve_lite}\nReject: ${links.reject}\n\n` +
    `Reference: ${oneLine(reference)}\n\nThank You.\nMPM Infosoft.`
  return Object.freeze({ subject: `MyOrbix - New Invite Received: ${who} (${reference})`.slice(0, 255), body: text, html })
}

/**
 * E-mail to the person who asked: approved (Full / Lite) or rejected.
 * registerUrl: the register link sent with an approval; without it the mail says MPM will set up the account.
 */
export function inviteAnsweredMail ({ fullName, company }, status, full, registerUrl = null) {
  const name = fullName || company || 'Sir / Madam'
  if (status === 'approved') {
    const version = full ? 'Full' : 'Lite'
    const approved = `Your request has been approved for the MyOrbix ${version} version.`
    const next = registerUrl
      ? 'To set up your company\'s account, open the link below and choose your user name and password. The link works once.'
      : 'Our team will set up your company\'s account and send you the sign-in details.'
    const html = page([
      `Dear ${esc(name)},`,
      'Thank you for signing up with MyOrbix.',
      `${approved} ${next}`,
      ...(registerUrl ? [`<b><a href="${esc(registerUrl)}">Set up my MyOrbix account</a></b>`] : []),
      `If there are any questions during this process, please send email to <a href="mailto:${INFO_MAIL}">${INFO_MAIL}</a>.`
    ])
    const text = `Dear ${name},\n\nThank you for signing up with MyOrbix.\n\n${approved} ${next}\n\n` +
      (registerUrl ? `${registerUrl}\n\n` : '') +
      `If there are any questions during this process, please send email to ${INFO_MAIL}.\n\nThank You.\nMPM Infosoft.`
    return Object.freeze({ subject: 'MyOrbix - Your request has been approved', body: text, html })
  }
  const html = page([
    `Dear ${esc(name)},`, 'Thank you for signing up with MyOrbix.', 'Your account cannot be activated.',
    `If there are any questions, please send email to <a href="mailto:${INFO_MAIL}">${INFO_MAIL}</a>.`
  ])
  const text = `Dear ${name},\n\nThank you for signing up with MyOrbix.\n\nYour account cannot be activated.\n\n` +
    `If there are any questions, please send email to ${INFO_MAIL}.\n\nThank You.\nMPM Infosoft.`
  return Object.freeze({ subject: 'MyOrbix - Your request', body: text, html })
}

/**
 * Does what an e-mail link says, once. Returns { status, full, company, name, mailQueued }.
 * Already approved or rejected -> AuthError, as SandMan's "request already handled".
 * baseUrl given: an approval puts a new code in action_token and mails the person the register link.
 */
export async function actOnInvite (central, token, action, baseUrl = null) {
  const act = INVITE_ACTIONS[action]
  if (!act || !TOKEN_RE.test(String(token ?? ''))) throw new AuthError('This link is not valid.')
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [[r]] = await conn.query(
      `SELECT pkey, status, full_name, email, company FROM site_request
        WHERE action_token = ? AND request_type = 'invite' AND deleted = 0 FOR UPDATE`, [tokenHash(token)])
    if (!r) throw new AuthError('This link is not valid, or the request was already handled.')
    if (r.status === 'approved' || r.status === 'rejected') {
      throw new AuthError(`This request has already been ${r.status}. It cannot be changed.`)
    }
    const registerToken = act.status === 'approved' && r.email && baseUrl ? newToken() : null
    await conn.query(
      `UPDATE site_request SET status = ?, approved_full = ?, handled_on = NOW(), handled_by = ?, last_updated_by = ?,
              action_token = ?, version = version + 1 WHERE pkey = ?`,
      [act.status, act.full, LINK_BY, LINK_BY, registerToken ? tokenHash(registerToken) : null, r.pkey])
    let mailQueued = false
    if (r.email) {
      const mail = inviteAnsweredMail({ fullName: r.full_name, company: r.company }, act.status, act.full,
        registerToken ? registerLink(baseUrl, registerToken) : null)
      await conn.query('INSERT INTO mail_outbox (to_email, subject, body, body_html, request_pkey) VALUES (?,?,?,?,?)',
        [r.email, mail.subject, mail.body, mail.html, r.pkey])
      mailQueued = true
    }
    await conn.commit()
    return Object.freeze({ pkey: r.pkey, status: act.status, full: act.full, company: r.company ?? '', name: r.full_name ?? '', mailQueued })
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

/**
 * For a request approved before register links existed (or whose link was lost): a new register link
 * by e-mail to the person. Only for an approved invite whose company is not a customer yet.
 */
export async function sendRegisterLink (central, reference, baseUrl) {
  if (!baseUrl) throw new AuthError('The site address is not known, so no link can be made.')
  const [[r]] = await central.query(
    `SELECT pkey, status, approved_full, full_name, email, company FROM site_request
      WHERE reference = ? AND request_type = 'invite' AND deleted = 0`, [String(reference ?? '').trim()])
  if (!r) throw new AuthError('No invite request has that reference.')
  if (r.status !== 'approved') throw new AuthError(`This request is ${r.status}, not approved.`)
  if (!r.email) throw new AuthError('This request has no e-mail address.')
  const [[taken]] = await central.query('SELECT pkey FROM customers WHERE name = ? AND deleted = 0', [r.company])
  if (taken) throw new AuthError(`"${r.company}" is already a customer.`)
  const token = newToken()
  const mail = inviteAnsweredMail({ fullName: r.full_name, company: r.company }, 'approved', r.approved_full, registerLink(baseUrl, token))
  await central.query('UPDATE site_request SET action_token = ?, version = version + 1 WHERE pkey = ?', [tokenHash(token), r.pkey])
  await central.query('INSERT INTO mail_outbox (to_email, subject, body, body_html, request_pkey) VALUES (?,?,?,?,?)',
    [r.email, mail.subject, mail.body, mail.html, r.pkey])
  return Object.freeze({ email: r.email, company: r.company })
}
