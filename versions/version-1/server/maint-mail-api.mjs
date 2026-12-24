// Maintenance emails (myorbix-db/lib/maint-mail.js), sent through the central mail_outbox as Digital Loop sends them.
//   POST /api/maint-mail   { event, subject, body, wo?, extra? }   one email of a Maintenance email alert. The page
//                          has already written it in the Alert email log; the addresses are worked out here from the
//                          company's alert setup and users (Administration › Alerts › Maintenance email alerts).
// And on a timer (MAINT_MAIL_SECONDS, 60 s; 0 stops it): every 10 minutes per company with open work orders, the
// "Work order overdue" and "Initial notice" emails that are due — written in the Alert email log and in the shared
// 'orbix-matcheck' record, and announced to open pages (live updates), so the page does not send them again.
import { readJson, sendJson } from './http-util.mjs'
import { readKeys, savePart, diffParts } from '../../../myorbix-db/lib/app-store.js'
import { recipients, queueMail, maintState, overdue, initialNotices, logLine } from '../../../myorbix-db/lib/maint-mail.js'

const MAIL_PER_HOUR = 120 // per company: a safety net
const SAME_MAIL_MS = 30 * 60 * 1000 // the same email for the same work order again within this time is dropped
const RUN_EVERY_MS = 10 * 60 * 1000
const EVENT_RE = /^[a-z0-9_-]{1,20}$/i

/** @param {{ central, customerPools, storeApi, log, everySeconds? }} deps */
export function createMaintMailApi ({ central, customerPools, storeApi, log, everySeconds = Number(process.env.MAINT_MAIL_SECONDS ?? 60) }) {
  const perHour = new Map() // customer -> { hour, count }
  const recent = new Map() // customer|event|wo|subject -> time
  const lastRun = new Map()
  let timer = null
  let busy = false

  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
    if (!c?.db_properties) throw Object.assign(new Error('Your company has no database yet.'), { status: 409 })
    return customerPools.get(customerPkey, c.db_properties)
  }

  /** Sends one email of alert `event` for a company; { sent, to } or { skipped } */
  async function send (customerPkey, inventory, { event, subject, body, wo, extra }) {
    const r = recipients(inventory, event, extra)
    if (!r) return { sent: 0, skipped: 'off or nobody to tell' }
    const now = Date.now()
    for (const [k, t] of recent) if (now - t > SAME_MAIL_MS) recent.delete(k)
    const same = `${customerPkey}|${event}|${wo || ''}|${String(subject || '').slice(0, 200)}`
    if (wo && recent.has(same)) return { sent: 0, skipped: 'sent already' }
    const hour = Math.floor(now / 3600000)
    const seen = perHour.get(customerPkey)
    const count = seen && seen.hour === hour ? seen.count : 0
    if (count >= MAIL_PER_HOUR) throw Object.assign(new Error('Too many maintenance emails this hour.'), { status: 429 })
    recent.set(same, now)
    perHour.set(customerPkey, { hour, count: count + 1 })
    const n = await queueMail(central, { to: r.to, subject, body })
    return { sent: n, to: r.log, name: r.name }
  }

  /** Handles POST /api/maint-mail; returns true when handled. */
  async function handle (req, res, path, method, user) {
    if (path !== '/api/maint-mail') return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    if (user.mustChangePassword) { sendJson(res, 403, { error: 'Change your password first.' }); return true }
    const b = await readJson(req, 64 * 1024)
    const event = String(b?.event || '')
    if (!EVENT_RE.test(event)) { sendJson(res, 400, { error: 'Say which alert this email is for.' }); return true }
    if (!String(b?.subject || '').trim()) { sendJson(res, 400, { error: 'The email has no subject.' }); return true }
    const pool = await poolOf(user.customerPkey)
    const { 'orbix-mnt-v2': inventory } = await readKeys(pool, ['orbix-mnt-v2'])
    const r = await send(user.customerPkey, inventory || {}, {
      event, subject: String(b.subject), body: String(b.body || ''), wo: b.wo ? String(b.wo).slice(0, 60) : '', extra: Array.isArray(b.extra) ? b.extra.slice(0, 50) : []
    })
    if (r.sent) log(`customer ${user.customerPkey}: maintenance email "${event}" queued for ${r.sent} address${r.sent === 1 ? '' : 'es'} (by ${user.userName})`)
    sendJson(res, 200, { ok: true, sent: r.sent, skipped: r.skipped || null })
    return true
  }

  /** The overdue and initial-notice emails of one company that are due now. Returns how many were queued. */
  async function runCompany (customerPkey, pool, at = new Date()) {
    const got = await readKeys(pool, ['orbix-mpm-v1', 'orbix-matcheck', 'orbix-mnt-v2'])
    const state = maintState(got['orbix-mpm-v1'])
    if (!Object.keys(state.wos).length) return 0
    const mat = got['orbix-matcheck'] || {}
    const inventory = got['orbix-mnt-v2'] || null
    const due = overdue(state, mat, at)
    const tell = initialNotices(state, mat, inventory, at)
    if (!due.changed && !tell.changed) return 0
    let queued = 0
    const lines = []
    for (const m of [...due.mails, ...tell.mails]) {
      try {
        const r = await send(customerPkey, inventory || {}, { event: m.k, subject: m.subject, body: m.body, wo: m.wo })
        if (r.sent) { queued += r.sent; lines.push(logLine(at, r.name, r.to, m.subject, m.body, m.wo)) }
      } catch (e) { log(`maintenance email not queued: ${e.message}`) }
    }
    // the record (so neither the server nor a page sends them again) and the Alert email log, saved and announced
    const nextMat = { ...mat, over: due.over, notice: tell.notice }
    const chMat = diffParts('orbix-matcheck', mat, nextMat)
    const by = { userPkey: null, name: 'MyOrbix server' }
    if (Object.keys(chMat).length) {
      await savePart(pool, 'orbix-matcheck', chMat, by)
      storeApi.broadcast(customerPkey, { t: 'store', key: 'orbix-matcheck', changes: chMat, client: 'server', by: by.name })
    }
    if (lines.length && inventory) {
      const chLog = { 'f:log': JSON.stringify([...lines, ...(inventory.log || [])].slice(0, 400)) }
      await savePart(pool, 'orbix-mnt-v2', chLog, by)
      storeApi.broadcast(customerPkey, { t: 'store', key: 'orbix-mnt-v2', changes: chLog, client: 'server', by: by.name })
    }
    return queued
  }

  async function runAll () {
    if (busy) return
    busy = true
    try {
      const [customers] = await central.query('SELECT pkey, db_properties FROM customers WHERE deleted = 0 AND db_properties IS NOT NULL')
      for (const c of customers) {
        if (Date.now() - (lastRun.get(c.pkey) || 0) < RUN_EVERY_MS) continue
        lastRun.set(c.pkey, Date.now())
        try {
          const n = await runCompany(c.pkey, await customerPools.get(c.pkey, c.db_properties))
          if (n) log(`maintenance: customer ${c.pkey}: ${n} overdue / initial-notice email${n === 1 ? '' : 's'} queued`)
        } catch (e) {
          log(`maintenance: customer ${c.pkey} not checked - ${String(e.message || e).slice(0, 300)}`)
        }
      }
    } finally {
      busy = false
    }
  }

  function start () {
    if (timer || !(everySeconds > 0)) return
    timer = setInterval(runAll, Math.max(10, everySeconds) * 1000)
    timer.unref()
    setTimeout(runAll, 8000).unref()
    log('maintenance: overdue and initial-notice emails are checked every 10 min (set MAINT_MAIL_SECONDS=0 to stop)')
  }
  const stop = () => { if (timer) clearInterval(timer); timer = null }

  return { handle, start, stop, runCompany }
}
