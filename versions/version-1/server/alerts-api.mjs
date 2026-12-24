// Alerts of published loops, worked out on the server (no screen of its own: the Studio shows alerts as before).
// Every ALERT_CHECK_SECONDS (default 15) the server reads each published loop's linked readings, checks its tag
// limits, block rules and calculated field (ƒx) alerts (myorbix-db/lib/alert-engine.js), keeps each alert in the
// customer's loop_alert table and e-mails the teams the loop's Plant & Configuration names (Alerts setup:
// teams, who gets e-mails, routing rules, per-alert e-mail off, quiet time before the same alert e-mails again).
// Maintenance alerts are separate: they come from work orders and PM plans, not from here.
//
//   GET  /api/alerts/<line>[/<process>]?status=active|all&limit=100&before=<id>   the alerts               view right
//   POST /api/alerts/<line>/<process>/check      check this loop now (same as the timer) → what changed     view right
//   POST /api/alerts/<line>/<process>/trigger    raise an alert from another system                         edit right
//        { key, severity: 1-3, message, name?, tag?, equipment?, value?, email?: true }
//        the same key while it is active only updates it (a higher severity e-mails again)
//   POST /api/alerts/<line>/<process>/clear      { key } back to normal (alerts raised with /trigger)        edit right
// View / edit right = the same as for the loop itself (loops-api.mjs).
import { readJson, sendJson } from './http-util.mjs'
import { lineOf, listLines, validProcess } from '../../../myorbix-db/lib/loops.js'
import { createAlertRuntime } from '../../../myorbix-db/lib/alert-engine.js'
import {
  ensureAlertTable, publishedLoops, loopLayout, activeAlerts, lastMailed, openAlert, updateAlert, clearAlert, markMailed,
  queueAlertMail, listAlerts
} from '../../../myorbix-db/lib/alerts.js'

const LIST_RE = /^\/api\/alerts\/(\d{1,9})(?:\/([A-Za-z0-9_-]{1,40}))?$/
const ACT_RE = /^\/api\/alerts\/(\d{1,9})\/([A-Za-z0-9_-]{1,40})\/(check|trigger|clear)$/
const KEY_RE = /^[\w.:\-/ ]{1,180}$/
const MAX_RUNTIMES = 500

/**
 * @param {{ central, customerPools, loopsApi, liveSourcesApi, log, everySeconds?: number }} deps
 */
export function createAlertsApi ({ central, customerPools, loopsApi, liveSourcesApi, log, everySeconds = Number(process.env.ALERT_CHECK_SECONDS || 15) }) {
  const runtimes = new Map() // 'customer:loopId' → { versionId, rt }
  const said = new Map() // problem already logged, so the log is not filled every 15 s
  let timer = null
  let busy = false

  function note (key, msg) {
    if (said.get(key) === msg) return
    said.set(key, msg)
    if (msg) log(msg)
  }

  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
    if (!c || !c.db_properties) return null
    const pool = customerPools.get(customerPkey, c.db_properties)
    await ensureAlertTable(pool)
    return pool
  }

  async function runtimeOf (customerPkey, pool, loop) {
    const k = `${customerPkey}:${loop.id}`
    const hit = runtimes.get(k)
    if (hit && hit.versionId === loop.published_version_id) return hit
    const text = await loopLayout(pool, loop.published_version_id)
    let layout = null
    try { layout = text ? JSON.parse(text) : null } catch { /* a broken layout has nothing to check */ }
    const entry = { versionId: loop.published_version_id, rt: createAlertRuntime(layout || {}), text }
    runtimes.delete(k)
    runtimes.set(k, entry)
    while (runtimes.size > MAX_RUNTIMES) runtimes.delete(runtimes.keys().next().value)
    return entry
  }

  /** E-mails an alert row (if anyone is to be told) and counts it. */
  async function send (pool, rt, rowId, a, what) {
    const m = rt.mail(a, what)
    if (!m) return 0
    const n = await queueAlertMail(central, m)
    if (n && rowId) await markMailed(pool, rowId)
    return n
  }

  /**
   * Checks one published loop: new alerts start (and e-mail, unless the same alert e-mailed within its quiet time),
   * worse ones e-mail again, gone ones go back to normal. Readings that could not be read keep their alerts.
   */
  const locks = new Map() // 'customer:loop' → the check running now (the timer and the API never check one loop twice at once)
  function checkLoop (customerPkey, pool, loop) {
    const k = `${customerPkey}:${loop.id}`
    const run = (locks.get(k) || Promise.resolve()).catch(() => {}).then(() => checkLoopNow(customerPkey, pool, loop))
    locks.set(k, run)
    run.finally(() => { if (locks.get(k) === run) locks.delete(k) }).catch(() => {})
    return run
  }
  async function checkLoopNow (customerPkey, pool, loop) {
    const out = { process: loop.process_key, started: 0, worse: 0, cleared: 0, active: 0, emails: 0, readings: 0, skipped: null }
    const { rt, text } = await runtimeOf(customerPkey, pool, loop)
    const now = Date.now()
    const live = await liveSourcesApi.publishedValues(customerPkey, loop, text)
    out.readings = live.readings || 0
    if (live.stale) { out.skipped = 'The plant database did not answer; alerts are kept as they were.'; return out }
    rt.setValues(live.values || {}, live.errors || {}, now)
    const { alerts, unknown } = rt.check(now)
    const rows = await activeAlerts(pool, loop.id, 'engine')

    for (const a of alerts.values()) {
      const row = rows.get(a.key)
      if (!row) {
        const id = await openAlert(pool, loop, a, rt.placeOf(a))
        out.started++
        if (rt.emailWorthy(a)) {
          const last = await lastMailed(pool, loop.id, a.key)
          if (!last || now - last >= rt.repeatMin(a.key) * 60000) out.emails += await send(pool, rt, id, a, 'start')
        }
      } else if (a.sev !== row.severity || (a.msg && a.msg.slice(0, 500) !== row.message)) {
        await updateAlert(pool, row.id, a)
        if (a.sev > row.severity) { out.worse++; out.emails += await send(pool, rt, row.id, a, 'worse') }
      }
    }
    for (const [key, row] of rows) {
      if (alerts.has(key) || unknown.has(key)) continue
      if (await clearAlert(pool, row.id)) {
        out.cleared++
        if (row.mails_sent > 0) out.emails += await send(pool, rt, null, { key, sev: row.severity, kind: row.kind, tagId: row.tag_id, where: row.equipment, msg: row.message, name: row.name }, 'clear')
      }
    }
    out.active = alerts.size
    return out
  }

  /** Every published loop of every customer. Runs never overlap. */
  async function runAll () {
    if (busy) return
    busy = true
    try {
      const [customers] = await central.query('SELECT pkey FROM customers WHERE deleted = 0 AND db_properties IS NOT NULL')
      for (const c of customers) {
        try {
          const lines = await listLines(central, c.pkey)
          if (!lines.length) continue
          const pool = await poolOf(c.pkey)
          if (!pool) continue
          for (const loop of await publishedLoops(pool, lines.map((l) => l.pkey))) {
            try {
              const r = await checkLoop(c.pkey, pool, loop)
              if (r.started || r.cleared || r.worse) log(`alerts: customer ${c.pkey} line ${loop.line_id} ${loop.process_key}: ${r.started} new, ${r.worse} worse, ${r.cleared} back to normal, ${r.active} active, ${r.emails} e-mails queued`)
              note(`loop:${c.pkey}:${loop.id}`, r.skipped ? `alerts: customer ${c.pkey} line ${loop.line_id} ${loop.process_key}: ${r.skipped}` : '')
            } catch (err) {
              note(`loop:${c.pkey}:${loop.id}`, `alerts: customer ${c.pkey} line ${loop.line_id} ${loop.process_key} not checked - ${String(err.message || err).slice(0, 300)}`)
            }
          }
          note(`customer:${c.pkey}`, '')
        } catch (err) {
          note(`customer:${c.pkey}`, `alerts: customer ${c.pkey} not checked - ${String(err.message || err).slice(0, 300)}`)
        }
      }
    } catch (err) {
      note('all', `alerts: check failed - ${String(err.message || err).slice(0, 300)}`)
    } finally {
      busy = false
    }
  }

  function start () {
    if (timer || !(everySeconds > 0)) return
    timer = setInterval(runAll, Math.max(5, everySeconds) * 1000)
    timer.unref()
    setTimeout(runAll, 5000).unref()
    log(`alerts: published loops are checked every ${Math.max(5, everySeconds)} s (set ALERT_CHECK_SECONDS=0 to stop)`)
  }
  const stop = () => { if (timer) clearInterval(timer); timer = null }

  /* ---------- the API ---------- */
  async function loopOf (pool, linePkey, process) {
    const [[loop]] = await pool.query(
      'SELECT id, line_id, process_key, name, published_version_id FROM process_loop WHERE line_id = ? AND process_key = ?', [linePkey, process])
    return loop || null
  }

  async function list (req, res, user, m) {
    const r = await loopsApi.rights(user)
    if (!r.view) return sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' })
    const line = await lineOf(central, user.customerPkey, m[1])
    const process = m[2] ? validProcess(m[2]) : null
    const q = new URL(req.url, 'http://x').searchParams
    const pool = await poolOf(user.customerPkey)
    if (!pool) return sendJson(res, 200, { line, alerts: [] })
    const alerts = await listAlerts(pool, {
      lineId: line.pkey,
      process,
      status: q.get('status') === 'all' ? 'all' : 'active',
      limit: Number(q.get('limit')) || 100,
      before: Number(q.get('before')) || null
    })
    sendJson(res, 200, { line, process, alerts }, { 'Cache-Control': 'no-store' })
  }

  async function act (req, res, user, m) {
    const [, lineParam, processParam, action] = m
    const r = await loopsApi.rights(user)
    if (!r.view) return sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' })
    if (action !== 'check' && !r.edit) return sendJson(res, 403, { error: 'Only your company admin, or a role with "Manage master data", can raise or clear alerts.' })
    const body = await readJson(req) // JSON only: refuses a plain cross-site form post
    const line = await lineOf(central, user.customerPkey, lineParam)
    const process = validProcess(processParam)
    const pool = await poolOf(user.customerPkey)
    if (!pool) return sendJson(res, 409, { error: 'Your company has no database set up yet.' })
    const loop = await loopOf(pool, line.pkey, process)
    if (!loop || !loop.published_version_id) return sendJson(res, 409, { error: 'This loop is not published yet. Publish it in the Studio first.' })

    if (action === 'check') return sendJson(res, 200, await checkLoop(user.customerPkey, pool, loop))

    const key = String(body.key ?? '').trim()
    if (!KEY_RE.test(key)) return sendJson(res, 400, { error: 'key is required: 1-180 letters, digits and . : - / _ (the same key for the same alert).' })
    const alertKey = 'ext:' + key
    const rows = await activeAlerts(pool, loop.id, 'api')
    const row = rows.get(alertKey)

    if (action === 'clear') {
      if (!row) return sendJson(res, 404, { error: 'No active alert with this key.' })
      await clearAlert(pool, row.id, user.userName)
      const { rt } = await runtimeOf(user.customerPkey, pool, loop)
      const emails = row.mails_sent > 0 ? await send(pool, rt, null, { key: alertKey, sev: row.severity, kind: 'external', where: row.equipment, msg: row.message, name: row.name }, 'clear') : 0
      log(`alerts: ${user.userName} cleared ${alertKey} on line ${line.pkey} ${process}`)
      return sendJson(res, 200, { cleared: true, emails })
    }

    // trigger
    const sev = Number(body.severity)
    if (![1, 2, 3].includes(sev)) return sendJson(res, 400, { error: 'severity must be 1 (Advisory), 2 (Warning) or 3 (Critical).' })
    const message = String(body.message ?? '').trim()
    if (!message || message.length > 500) return sendJson(res, 400, { error: 'message is required (at most 500 characters).' })
    const value = body.value == null || body.value === '' ? null : Number(body.value)
    if (value != null && !Number.isFinite(value)) return sendJson(res, 400, { error: 'value must be a number.' })
    const a = {
      key: alertKey,
      sev,
      kind: 'external',
      msg: message,
      name: body.name ? String(body.name).slice(0, 200) : null,
      tagId: body.tag ? String(body.tag).slice(0, 200) : null,
      where: body.equipment ? String(body.equipment).slice(0, 200) : null,
      val: value
    }
    const { rt } = await runtimeOf(user.customerPkey, pool, loop)
    const place = rt.placeOf(a)
    const email = body.email !== false
    let id = row ? row.id : null
    let emails = 0
    if (!row) {
      id = await openAlert(pool, loop, a, { ...place, equipment: place.equipment || a.where, name: a.name || place.name }, { source: 'api', by: user.userName })
      if (email) {
        const last = await lastMailed(pool, loop.id, alertKey)
        if (!last || Date.now() - last >= rt.repeatMin(alertKey) * 60000) emails = await send(pool, rt, id, a, 'start')
      }
    } else {
      await updateAlert(pool, row.id, a)
      if (email && sev > row.severity) emails = await send(pool, rt, row.id, a, 'worse')
    }
    log(`alerts: ${user.userName} ${row ? 'updated' : 'raised'} ${alertKey} (${sev}) on line ${line.pkey} ${process}, ${emails} e-mails queued`)
    sendJson(res, row ? 200 : 201, { id, key, status: 'active', new: !row, emails })
  }

  /** Handles /api/alerts/...; returns true when handled. */
  async function handle (req, res, path, method, user) {
    const a = ACT_RE.exec(path)
    const l = a ? null : LIST_RE.exec(path)
    if (!a && !l) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (user.mustChangePassword) { sendJson(res, 403, { error: 'Change your password first.' }); return true }
    if (a) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      await act(req, res, user, a)
    } else {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      await list(req, res, user, l)
    }
    return true
  }

  return { handle, start, stop, runAll, checkLoop }
}
