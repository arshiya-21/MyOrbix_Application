// Sends the e-mails waiting in mail_outbox (central DB).
// Mail settings sit in config/orbix.properties (kept out of git), next to the DB password:
//   orbix.mail.host, orbix.mail.port, orbix.mail.user, orbix.mail.password, orbix.mail.from_name
// With no orbix.mail.user / password the e-mails just stay queued.
import { readFileSync } from 'node:fs'
import nodemailer from 'nodemailer'
import { parseProperties } from './config.js'

export const MAX_ATTEMPTS = 5
export const BATCH = 20
const SENDING = 'sending'
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/

/** Mail settings from a properties object, or null when no mail account is set. */
export function mailConfigFrom (props) {
  const user = (props['orbix.mail.user'] ?? '').trim()
  const password = (props['orbix.mail.password'] ?? '').replace(/\s+/g, '') // Gmail shows app passwords in groups of 4
  if (!user || !password) return null
  if (!EMAIL_RE.test(user)) throw new Error('orbix.mail.user must be an e-mail address')
  const port = Number(props['orbix.mail.port'] || 465)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('orbix.mail.port must be a port number')
  const fromName = (props['orbix.mail.from_name'] || 'MyOrbix').replace(/["<>\r\n]/g, '').trim() || 'MyOrbix'
  return Object.freeze({
    host: (props['orbix.mail.host'] || 'smtp.gmail.com').trim(),
    port,
    user,
    password,
    from: `"${fromName}" <${user}>`
  })
}

export function loadMailConfig (propsPath) {
  return mailConfigFrom(parseProperties(readFileSync(propsPath, 'utf8')))
}

export function createTransport (mc) {
  return nodemailer.createTransport({
    host: mc.host,
    port: mc.port,
    secure: mc.port === 465, // 465 = TLS from the start; 587 = STARTTLS
    requireTLS: true,
    auth: { user: mc.user, pass: mc.password }
  })
}

/** The error text kept in mail_outbox.last_error: short, and never the password. */
export function errorText (err, password = '') {
  let msg = String(err?.message ?? err ?? 'unknown error')
  if (password) msg = msg.split(password).join('***')
  return msg.replace(/\s+/g, ' ').slice(0, 500)
}

/** Mails that were being sent when the server stopped go back to the queue. */
export async function requeueStuck (central) {
  const [r] = await central.query("UPDATE mail_outbox SET status = 'queued' WHERE status = ?", [SENDING])
  return r.affectedRows
}

async function sendOne (central, transport, mc, row) {
  const [claim] = await central.query(
    "UPDATE mail_outbox SET status = ? WHERE pkey = ? AND status = 'queued'", [SENDING, row.pkey])
  if (claim.affectedRows !== 1) return 'skipped' // someone else has it
  try {
    await transport.sendMail({
      from: mc.from,
      to: row.to_email,
      subject: row.subject,
      text: row.body,
      ...(row.body_html ? { html: row.body_html } : {})
    })
    await central.query(
      "UPDATE mail_outbox SET status = 'sent', sent_on = NOW(), attempts = attempts + 1, last_error = NULL WHERE pkey = ?",
      [row.pkey])
    return 'sent'
  } catch (err) {
    const tries = Number(row.attempts) + 1
    await central.query(
      'UPDATE mail_outbox SET status = ?, attempts = ?, last_error = ? WHERE pkey = ?',
      [tries >= MAX_ATTEMPTS ? 'failed' : 'queued', tries, errorText(err, mc.password), row.pkey])
    return 'failed'
  }
}

/** Sends up to BATCH queued mails, oldest first. Returns { sent, failed }. */
export async function sendQueued (central, transport, mc) {
  const [rows] = await central.query(
    "SELECT pkey, to_email, subject, body, body_html, attempts FROM mail_outbox WHERE status = 'queued' AND attempts < ? ORDER BY created_on, pkey LIMIT ?",
    [MAX_ATTEMPTS, BATCH])
  const out = { sent: 0, failed: 0 }
  for (const row of rows) { // one at a time: Gmail limits parallel connections
    const res = await sendOne(central, transport, mc, row)
    if (res !== 'skipped') out[res] += 1
  }
  return out
}

/** Checks the outbox every `everyMs`; runs never overlap. Returns { stop, kick }. */
export function createMailWorker ({ central, transport, mc, log, everyMs = 30000 }) {
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      const r = await sendQueued(central, transport, mc)
      if (r.sent || r.failed) log(`mail: ${r.sent} sent, ${r.failed} failed`)
    } catch (err) {
      log(`mail: outbox check failed - ${errorText(err, mc.password)}`)
    } finally {
      busy = false
    }
  }
  const timer = setInterval(run, everyMs)
  timer.unref()
  return Object.freeze({ stop: () => clearInterval(timer), kick: run })
}
