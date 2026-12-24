// Subscription reminder e-mails, as SandMan ScheduledSubscriptionAlertImpl + AlertType.SUBSCRIPTION_ALERT:
// for every active customer, each active line with dates (line_subscription) and the customer's active plan
// (customer_subscription) are checked; a reminder goes to the customer's admin and the Customer Information
// e-mails, with a copy to MPM.
// SandMan mails every day from 30 days before the end; MyOrbix mails once per milestone instead:
// exactly 30, 15, 7, 3 and 1 days left, on the end day (0) and the day after it (-1). Any other day sends nothing,
// also after a restart: a day that was missed (server off) is not sent later.
// subscription_reminder remembers what was sent; a renewal changes end_date, so reminders start again.
import { mailPage } from './invite-mail.js'
import { dayText } from './demo-mail.js'

export const REMIND_DAYS = Object.freeze([30, 15, 7, 3, 1, 0])
export const ENDED = -1
const SEND_ON = Object.freeze([...REMIND_DAYS, ENDED])
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/**
 * The milestone a reminder belongs to, or null when no reminder is due.
 * @param {number} daysLeft whole days from today to the end date (negative after it)
 * @returns {number|null}
 */
export function milestoneFor (daysLeft) {
  // only on the exact days: 30 -> 30, 28 -> nothing, -1 -> -1, -2 -> nothing
  return SEND_ON.includes(daysLeft) ? daysLeft : null
}

/** "will expire on ..." / "ends today" / "has expired", in SandMan's <EXPIRE_MESSAGE> place. */
export function expireText (daysLeft, endDate) {
  const day = dayText(endDate)
  if (daysLeft < 0) return `has expired on ${day}.`
  if (daysLeft === 0) return `ends today, ${day}.`
  return `will expire on ${day} (${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left).`
}

/**
 * The reminder e-mail, in SandMan's SUBSCRIPTION_ALERT wording.
 * @param {{ to: string, customer: string, what: 'line'|'plan', name: string, endDate: string, daysLeft: number }} r
 */
export function subscriptionMail ({ to, customer, what, name, endDate, daysLeft }) {
  const label = what === 'line' ? 'Line' : 'Plan'
  const notice = `We would like to bring to your notice that your MyOrbix subscription ${expireText(daysLeft, endDate)}`
  const renew = 'Please renew your subscription to continue using the services. If you have already renewed, please ignore this email.'
  const subject = daysLeft < 0
    ? `MyOrbix - Subscription Expired: ${label} ${name}`
    : `MyOrbix - Subscription Alert: ${label} ${name} ${daysLeft === 0 ? 'ends today' : `ends in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`}`
  const body = `Foundry: ${customer}\n${label}: ${name}.\n${notice}\n${renew}\n\nThank You.\nMPM Infosoft.`
  const html = mailPage([
    `Foundry: <b>${esc(customer)}</b><br>${label}: <b>${esc(name)}</b>.`,
    esc(notice),
    esc(renew)
  ]) // mailPage adds the 'Thank You. / MPM Infosoft.' sign-off
  return Object.freeze({ to, subject, body, html })
}

/** The customer's admin and Customer Information e-mails, without repeats. */
async function recipientsOf (central, customerPkey) {
  const [[info]] = await central.query('SELECT short_name, email_1, email_2 FROM customer_info WHERE customer_pkey = ?', [customerPkey])
  const [admins] = await central.query(
    'SELECT email_id FROM users WHERE customer_pkey = ? AND is_admin = 1 AND enabled = 1 AND deleted = 0', [customerPkey])
  const all = [...admins.map((a) => a.email_id), info?.email_1, info?.email_2]
    .map((e) => String(e ?? '').trim()).filter((e) => EMAIL_RE.test(e))
  const seen = new Set()
  return { shortName: info?.short_name, emails: all.filter((e) => { const k = e.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true }) }
}

/** Active lines with dates and active plans, with days left, for active customers. */
async function dueSubscriptions (central) {
  const [lines] = await central.query(
    `SELECT c.pkey AS customer_pkey, c.name AS customer, 'line' AS what, s.pkey AS ref, l.name,
            DATE_FORMAT(s.end_date, '%Y-%m-%d') AS end_date, DATEDIFF(s.end_date, CURDATE()) AS days_left
       FROM line_subscription s
       JOIN customer_line l ON l.pkey = s.customer_line_pkey AND l.deleted = 0 AND l.is_active = 1
       JOIN customers c ON c.pkey = s.customer_pkey AND c.is_active = 1
      WHERE s.deleted = 0 AND DATEDIFF(s.end_date, CURDATE()) IN (?)`, [SEND_ON])
  const [plans] = await central.query(
    `SELECT c.pkey AS customer_pkey, c.name AS customer, 'plan' AS what, s.pkey AS ref, s.plan AS name,
            DATE_FORMAT(s.end_date, '%Y-%m-%d') AS end_date, DATEDIFF(s.end_date, CURDATE()) AS days_left
       FROM customer_subscription s
       JOIN customers c ON c.pkey = s.customer_pkey AND c.is_active = 1
      WHERE s.is_active = 1 AND s.deleted = 0 AND DATEDIFF(s.end_date, CURDATE()) IN (?)`, [SEND_ON])
  return [...lines, ...plans]
}

/**
 * Queues the reminders that are due and not yet sent. Safe to run as often as wanted.
 * @param {import('mysql2/promise').Pool} central
 * @param {{ mpmMail?: string }} [opts] MPM's address for the copy
 * @returns {Promise<{ queued: number, skipped: number }>}
 */
export async function runSubscriptionReminders (central, { mpmMail } = {}) {
  let queued = 0
  let skipped = 0
  for (const s of await dueSubscriptions(central)) {
    const milestone = milestoneFor(Number(s.days_left))
    if (milestone === null) continue
    const { shortName, emails } = await recipientsOf(central, s.customer_pkey)
    const to = EMAIL_RE.test(mpmMail ?? '') ? [...emails, mpmMail] : emails
    if (!emails.length) { skipped++; continue }
    const conn = await central.getConnection()
    try {
      await conn.beginTransaction()
      const [claim] = await conn.query(
        `INSERT IGNORE INTO subscription_reminder (customer_pkey, kind, ref_pkey, end_date, milestone, sent_to)
         VALUES (?, ?, ?, ?, ?, ?)`, [s.customer_pkey, s.what, s.ref, s.end_date, milestone, to.join(', ').slice(0, 1000)])
      if (claim.affectedRows === 1) {
        const customer = shortName || String(s.customer).split(' ')[0]
        for (const addr of to) {
          const m = subscriptionMail({ to: addr, customer, what: s.what, name: s.name, endDate: s.end_date, daysLeft: Number(s.days_left) })
          await conn.query('INSERT INTO mail_outbox (to_email, subject, body, body_html) VALUES (?,?,?,?)', [m.to, m.subject, m.body, m.html])
        }
        queued++
      }
      await conn.commit()
    } catch (err) {
      await conn.rollback()
      throw err
    } finally {
      conn.release()
    }
  }
  return { queued, skipped }
}
