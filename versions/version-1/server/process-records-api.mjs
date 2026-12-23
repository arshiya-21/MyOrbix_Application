// /api/process-records: the Studio's Process & checks records, kept in the customer's own database.
//   GET  /api/process-records/<line>/<process>[?days=90]   checks and SOP runs of the last days   (view right)
//   POST /api/process-records/<line>/<process>             {checks:[...], runs:[...]}           (view right)
// Recording a check is operators' work, so the view right is enough: anyone who may open the line's
// Digital Twin may record. The name typed in "Checked by" is kept, and so is the signed-in user.
import { readJson, sendJson } from './http-util.mjs'
import { lineOf, validProcess } from '../../../myorbix-db/lib/loops.js'
import { saveRecords, listRecords, MAX_BATCH } from '../../../myorbix-db/lib/process-records.js'

const ROUTE_RE = /^\/api\/process-records\/(\d{1,9})\/([A-Za-z0-9_-]{1,40})$/
const BODY_MAX = MAX_BATCH * 2048 + 4096

/**
 * @param {{ central, customerPools, loopsApi, log }} deps
 */
export function createProcessRecordsApi ({ central, customerPools, loopsApi, log }) {
  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  /** Handles /api/process-records/...; returns true when handled. */
  async function handle (req, res, path, method, user) {
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (method !== 'GET' && method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    const r = await loopsApi.rights(user)
    if (!r.view) { sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' }); return true }
    if (method === 'POST' && user.mustChangePassword) { sendJson(res, 403, { error: 'Change your password first.' }); return true }
    const line = await lineOf(central, user.customerPkey, m[1])
    const process = validProcess(m[2])
    const pool = await poolOf(user.customerPkey)

    if (method === 'GET') {
      const days = new URL(req.url, 'http://x').searchParams.get('days')
      sendJson(res, 200, await listRecords(pool, user.customerPkey, line.pkey, process, days ?? undefined))
      return true
    }
    const body = await readJson(req, BODY_MAX)
    const saved = await saveRecords(pool, user.customerPkey, line.pkey, process, { checks: body.checks ?? [], runs: body.runs ?? [] }, user.userName)
    if (saved.checks || saved.runs) log(`customer ${user.customerPkey} line ${line.pkey} "${process}": ${saved.checks} check(s), ${saved.runs} SOP run(s) saved by ${user.userName}`)
    sendJson(res, 200, { ok: true, saved })
    return true
  }

  return { handle }
}
