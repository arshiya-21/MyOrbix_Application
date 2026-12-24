// Module access and subscriptions, as SandMan master:
// - modules: Full customers get every module, Lite customers the modules marked is_lite_version
//   (SandMan sandman_modules); a per-customer switch (customer_module) can turn one on or off.
// - subscriptions: customer_subscription with payments and history (one active per customer),
//   and start/end dates per line (SandMan subscription_detail). Expiry only warns, as SandMan.
import { AuthError } from './auth.js'

export const WARN_DAYS = 30
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_MONEY = 1e12
const clean = (v) => String(v ?? '').trim()
const fail = (problems) => { if (problems.length) throw new AuthError(problems.join(' ')) }

// ---- modules ----------------------------------------------------------------------

export async function listModules (central) {
  const [rows] = await central.query(
    'SELECT pkey, code, name, description, is_lite_version FROM orbix_module WHERE deleted = 0 ORDER BY sort_order, pkey')
  return rows.map((m) => ({ pkey: m.pkey, code: m.code, name: m.name, description: m.description ?? '', isLite: m.is_lite_version === 1 }))
}

/** SandMan "Lite modules" page: whether Lite customers get this module. */
export async function setModuleLite (central, modulePkey, lite, actor) {
  const [res] = await central.query('UPDATE orbix_module SET is_lite_version = ?, last_updated_by = ? WHERE pkey = ? AND deleted = 0',
    [lite ? 1 : 0, actor, modulePkey])
  if (!res.affectedRows) throw new AuthError('That module does not exist.')
}

/** Every module for one customer: what the Lite/Full rule gives, the customer's own switch, and the result. */
export async function customerModules (central, customerPkey) {
  const [[c]] = await central.query('SELECT full_version FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!c) throw new AuthError('That customer does not exist.')
  const [rows] = await central.query(
    `SELECT m.pkey, m.code, m.name, m.is_lite_version, cm.is_enabled
       FROM orbix_module m
       LEFT JOIN customer_module cm ON cm.module_pkey = m.pkey AND cm.customer_pkey = ? AND cm.deleted = 0
      WHERE m.deleted = 0 ORDER BY m.sort_order, m.pkey`, [customerPkey])
  return rows.map((m) => {
    const byPlan = c.full_version === 1 || m.is_lite_version === 1
    const override = m.is_enabled == null ? null : m.is_enabled === 1
    return { pkey: m.pkey, code: m.code, name: m.name, isLite: m.is_lite_version === 1, byPlan, override, enabled: override ?? byPlan }
  })
}

/** mode: 'plan' (follow Lite/Full), 'on' or 'off' for this customer only. */
export async function setCustomerModule (central, customerPkey, modulePkey, mode, actor) {
  if (!['plan', 'on', 'off'].includes(mode)) throw new AuthError('Choose plan, on or off.')
  const [[m]] = await central.query('SELECT pkey FROM orbix_module WHERE pkey = ? AND deleted = 0', [modulePkey])
  const [[c]] = await central.query('SELECT pkey FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!m || !c) throw new AuthError('That customer or module does not exist.')
  if (mode === 'plan') {
    await central.query('UPDATE customer_module SET deleted = 1, last_updated_by = ? WHERE customer_pkey = ? AND module_pkey = ?',
      [actor, customerPkey, modulePkey])
    return
  }
  await central.query(
    `INSERT INTO customer_module (customer_pkey, module_pkey, is_enabled, created_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE is_enabled = VALUES(is_enabled), deleted = 0, last_updated_by = VALUES(created_by)`,
    [customerPkey, modulePkey, mode === 'on' ? 1 : 0, actor])
}

// ---- customer subscriptions (SandMan customer_subscription) --------------------------

function money (label, v, problems) {
  const s = clean(v)
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0 || n > MAX_MONEY || !/^\d+(\.\d{1,2})?$/.test(s)) {
    problems.push(`${label} must be a number of 0 or more with at most 2 decimals.`)
    return null
  }
  return n
}

/** Clean, frozen subscription; balance = total - paid, worked out here. */
export function validateSubscription (body) {
  const problems = []
  const plan = clean(body.plan)
  const start = clean(body.startDate)
  const end = clean(body.endDate)
  if (!plan || plan.length > 100) problems.push('Plan is required (up to 100 characters).')
  if (!DATE_RE.test(start) || Number.isNaN(Date.parse(start))) problems.push('Start date is required.')
  if (!DATE_RE.test(end) || Number.isNaN(Date.parse(end))) problems.push('End date is required.')
  if (DATE_RE.test(start) && DATE_RE.test(end) && end < start) problems.push('End date must be on or after the start date.')
  const payment = money('Payment', body.payment, problems)
  const total = money('Payment total', body.paymentTotal, problems)
  const paid = money('Paid amount', body.paidAmount, problems)
  if (total != null && paid != null && paid > total) problems.push('Paid amount is more than the payment total.')
  const currency = clean(body.currency).toUpperCase()
  if (currency && !/^[A-Z]{3}$/.test(currency)) problems.push('Currency must be a 3-letter code, e.g. INR.')
  const details = clean(body.paymentDetails)
  if (details.length > 1000) problems.push('Payment details are longer than 1000 characters.')
  fail(problems)
  const balance = total != null ? Math.round((total - (paid ?? 0)) * 100) / 100 : null
  return Object.freeze({ plan, startDate: start, endDate: end, payment, paymentTotal: total, paidAmount: paid, balanceAmount: balance,
    currency: currency || null, paymentDetails: details || null })
}

const SUB_COLS = `pkey, plan, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
  payment, payment_total, paid_amount, balance_amount, currency, payment_details, is_active,
  DATEDIFF(end_date, CURDATE()) AS days_left, created_on, created_by`
const num = (v) => (v == null ? null : Number(v))
const subView = (r) => ({
  pkey: r.pkey, plan: r.plan, startDate: r.start_date, endDate: r.end_date, payment: num(r.payment),
  paymentTotal: num(r.payment_total), paidAmount: num(r.paid_amount), balanceAmount: num(r.balance_amount),
  currency: r.currency ?? '', paymentDetails: r.payment_details ?? '', isActive: r.is_active === 1,
  daysLeft: r.days_left, createdOn: r.created_on, createdBy: r.created_by
})

/** History, newest first; the active one is flagged. */
export async function listSubscriptions (central, customerPkey) {
  const [rows] = await central.query(
    `SELECT ${SUB_COLS} FROM customer_subscription WHERE customer_pkey = ? AND deleted = 0 ORDER BY is_active DESC, start_date DESC, pkey DESC`,
    [customerPkey])
  return rows.map(subView)
}

const SUB_VALUES = (s) => [s.plan, s.startDate, s.endDate, s.payment, s.paymentTotal, s.paidAmount, s.balanceAmount, s.currency, s.paymentDetails]

/** Adds a subscription and makes it the active one (the previous active one stays in the history). */
export async function addSubscription (central, customerPkey, s, actor) {
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [[c]] = await conn.query('SELECT pkey FROM customers WHERE pkey = ? AND deleted = 0 FOR UPDATE', [customerPkey])
    if (!c) throw new AuthError('That customer does not exist.')
    await conn.query('UPDATE customer_subscription SET is_active = 0, last_updated_by = ? WHERE customer_pkey = ? AND is_active = 1',
      [actor, customerPkey])
    const [res] = await conn.query(
      `INSERT INTO customer_subscription (customer_pkey, plan, start_date, end_date, payment, payment_total, paid_amount,
         balance_amount, currency, payment_details, is_active, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [customerPkey, ...SUB_VALUES(s), actor])
    await conn.commit()
    return res.insertId
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

export async function updateSubscription (central, customerPkey, subPkey, s, actor) {
  const [res] = await central.query(
    `UPDATE customer_subscription SET plan = ?, start_date = ?, end_date = ?, payment = ?, payment_total = ?, paid_amount = ?,
       balance_amount = ?, currency = ?, payment_details = ?, last_updated_by = ?
     WHERE pkey = ? AND customer_pkey = ? AND deleted = 0`, [...SUB_VALUES(s), actor, subPkey, customerPkey])
  if (!res.affectedRows) throw new AuthError('That subscription does not exist.')
}

/** Makes one subscription the active one, or turns it off (no active subscription). */
export async function setSubscriptionActive (central, customerPkey, subPkey, active, actor) {
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [[s]] = await conn.query('SELECT pkey FROM customer_subscription WHERE pkey = ? AND customer_pkey = ? AND deleted = 0 FOR UPDATE',
      [subPkey, customerPkey])
    if (!s) throw new AuthError('That subscription does not exist.')
    if (active) {
      await conn.query('UPDATE customer_subscription SET is_active = 0, last_updated_by = ? WHERE customer_pkey = ? AND is_active = 1 AND pkey <> ?',
        [actor, customerPkey, subPkey])
    }
    await conn.query('UPDATE customer_subscription SET is_active = ?, last_updated_by = ? WHERE pkey = ?', [active ? 1 : 0, actor, subPkey])
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

// ---- line subscriptions (SandMan subscription_detail) ---------------------------------

export async function listLineSubscriptions (central, customerPkey) {
  const [rows] = await central.query(
    `SELECT l.pkey, l.line_pkey, l.name, l.is_active,
            DATE_FORMAT(s.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(s.end_date, '%Y-%m-%d') AS end_date,
            IF(s.pkey IS NULL, NULL, DATEDIFF(s.end_date, CURDATE())) AS days_left
       FROM customer_line l
       LEFT JOIN line_subscription s ON s.customer_line_pkey = l.pkey AND s.deleted = 0
      WHERE l.customer_pkey = ? AND l.deleted = 0 ORDER BY l.line_pkey`, [customerPkey])
  return rows.map((r) => ({ customerLinePkey: r.pkey, linePkey: r.line_pkey, name: r.name, isActive: r.is_active === 1,
    startDate: r.start_date, endDate: r.end_date, daysLeft: r.days_left }))
}

export function validateLineDates ({ startDate, endDate }) {
  const s = validateSubscription({ plan: 'line', startDate, endDate })
  return Object.freeze({ startDate: s.startDate, endDate: s.endDate })
}

/** Sets (or clears, when dates is null) the dates of one line. */
export async function saveLineSubscription (central, customerPkey, customerLinePkey, dates, actor) {
  const [[l]] = await central.query('SELECT pkey FROM customer_line WHERE pkey = ? AND customer_pkey = ? AND deleted = 0',
    [customerLinePkey, customerPkey])
  if (!l) throw new AuthError('That line does not exist for this customer.')
  if (!dates) {
    await central.query('UPDATE line_subscription SET deleted = 1, last_updated_by = ? WHERE customer_line_pkey = ?', [actor, customerLinePkey])
    return
  }
  await central.query(
    `INSERT INTO line_subscription (customer_pkey, customer_line_pkey, start_date, end_date, created_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE start_date = VALUES(start_date), end_date = VALUES(end_date), deleted = 0, last_updated_by = VALUES(created_by)`,
    [customerPkey, customerLinePkey, dates.startDate, dates.endDate, actor])
}

// ---- what the app needs for a signed-in customer -----------------------------------------

/** Module codes the customer has, and subscription warnings (ending within WARN_DAYS, or ended). */
export async function customerAccess (central, customerPkey) {
  const modules = (await customerModules(central, customerPkey)).filter((m) => m.enabled).map((m) => m.code)
  const [[sub]] = await central.query(
    `SELECT plan, DATE_FORMAT(start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date,
            DATEDIFF(end_date, CURDATE()) AS days_left
       FROM customer_subscription WHERE customer_pkey = ? AND is_active = 1 AND deleted = 0`, [customerPkey])
  const lines = (await listLineSubscriptions(central, customerPkey)).filter((l) => l.isActive && l.endDate)
  const warn = (d) => d != null && d <= WARN_DAYS
  return Object.freeze({
    modules,
    subscription: sub ? { plan: sub.plan, startDate: sub.start_date, endDate: sub.end_date, daysLeft: sub.days_left, warn: warn(sub.days_left) } : null,
    lines: lines.filter((l) => warn(l.daysLeft)).map((l) => ({ name: l.name, endDate: l.endDate, daysLeft: l.daysLeft })),
    // every active line with its own dates: the licence rings in the side panel (SandMan: one ring per line)
    lineLicences: lines.map((l) => ({ linePkey: l.linePkey, name: l.name, startDate: l.startDate, endDate: l.endDate, daysLeft: l.daysLeft }))
  })
}
