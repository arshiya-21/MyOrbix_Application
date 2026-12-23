// /api/sop-runs: signed-off guided SOP runs of the Studio's Process & SOP panel (sop_run in the customer's database).
//   GET  /api/sop-runs/<line>/<process>   the runs of the last 90 days, per process        (view right)
//   POST /api/sop-runs/<line>/<process>   one signed-off run, saved as the signed-in user    (view right)
// Running an SOP is operators' work, so the view right is enough (as check records in loops-api.mjs).
import { readJson, sendJson } from './http-util.mjs'
import { lineOf, validProcess } from '../../../myorbix-db/lib/loops.js'
import { addSopRun, listSopRuns } from '../../../myorbix-db/lib/sop-runs.js'

const ROUTE_RE = /^\/api\/sop-runs\/(\d{1,9})\/([A-Za-z0-9_-]{1,40})$/

/** @param {{ central, customerPools, loopsApi, log }} deps */
export function createSopRunsApi ({ central, customerPools, loopsApi, log }) {
  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  /** Handles /api/sop-runs/...; returns true when handled. */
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
      sendJson(res, 200, { runs: await listSopRuns(pool, line.pkey, process) }, { 'Cache-Control': 'no-store' })
      return true
    }
    const body = await readJson(req, 16 * 1024)
    const saved = await addSopRun(pool, line.pkey, process, body, { name: user.name || user.userName, userPkey: user.userPkey })
    if (saved) log(`customer ${user.customerPkey} line ${line.pkey} "${process}": SOP run saved by ${user.userName}`)
    sendJson(res, 200, { ok: true, saved })
    return true
  }

  return { handle }
}
