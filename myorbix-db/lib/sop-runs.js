// Signed-off guided SOP runs from the Studio's Process & SOP panel, kept in the customer's database (sop_run),
// so every user of the line sees them. Before 23 Dec they stayed in the browser (localStorage 'sandman-sop-runs').
// A run belongs to the SOP of one process of the line's loop (sop: loop_id + process_key); that row is made on the
// first run when the Studio's SOP (kept in the loop's layout) has none yet. As for check records (check-records.js),
// who ran it is the signed-in user; the name typed in the run form is kept beside it in step_results.
// Each run carries an id made by the browser (step_results.uid): sending the same run twice stores it once.
import { AuthError } from './auth.js'
import { ensureLoopId } from './check-records.js'

export const HISTORY_DAYS = 90
const MAX_RUNS = 5000
const UID_RE = /^[A-Za-z0-9_-]{8,40}$/
const KEY_RE = /^[A-Za-z0-9_:.-]{1,80}$/
const EARLIEST = Date.UTC(2020, 0, 1)

const text = (v, max) => {
  const s = String(v ?? '').trim()
  return s ? s.slice(0, max) : null
}
const time = (v, label) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n < EARLIEST || n > Date.now() + 10 * 60e3) throw new AuthError(`${label} is not a valid time.`)
  return new Date(Math.round(n))
}
const count = (v) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 && n <= 10000 ? n : 0
}

/** A run from the Studio {uid, process, sop, rev, by, start, end, done, total, skipped, note} → checked values. */
export function validateRun (r) {
  if (!r || typeof r !== 'object') throw new AuthError('The SOP run is empty.')
  if (!UID_RE.test(String(r.uid ?? ''))) throw new AuthError('The SOP run has no valid id.')
  if (!KEY_RE.test(String(r.process ?? ''))) throw new AuthError('The process is not valid.')
  const end = time(r.end, 'The SOP end')
  return {
    uid: String(r.uid),
    process: String(r.process),
    sopNo: text(r.sop, 80) || '',
    revision: text(r.rev, 20) || '1.0',
    typedBy: text(r.by, 160),
    start: r.start == null ? end : time(r.start, 'The SOP start'),
    end,
    done: count(r.done),
    total: count(r.total),
    skipped: count(r.skipped),
    note: text(r.note, 500)
  }
}

async function ensureSopId (pool, loopId, run, userPkey) {
  const [[row]] = await pool.query('SELECT id FROM sop WHERE loop_id = ? AND process_key = ?', [loopId, run.process])
  if (row) return row.id
  const [res] = await pool.query(
    `INSERT INTO sop (loop_id, process_key, sop_no, revision, created_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`, [loopId, run.process, run.sopNo, run.revision, userPkey])
  return res.insertId
}

/**
 * Stores one signed-off run under the signed-in user. who: { name, userPkey }.
 * @returns {Promise<boolean>} false when this run (its uid) was stored before
 */
export async function addSopRun (pool, linePkey, process, input, who) {
  const run = validateRun(input)
  const loopId = await ensureLoopId(pool, linePkey, process, who.userPkey)
  const sopId = await ensureSopId(pool, loopId, run, who.userPkey)
  const [[dup]] = await pool.query(
    "SELECT id FROM sop_run WHERE sop_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(step_results, '$.uid')) = ?", [sopId, run.uid])
  if (dup) return false
  const steps = { uid: run.uid, done: run.done, total: run.total, skipped: run.skipped, note: run.note, typedBy: run.typedBy }
  await pool.query(
    `INSERT INTO sop_run (sop_id, sop_no, revision, run_by_name, run_by, started_at, finished_at, result, step_results)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?)`,
    [sopId, run.sopNo, run.revision, String(who.name || '').slice(0, 160) || 'User', who.userPkey ?? null, run.start, run.end, JSON.stringify(steps)])
  return true
}

/** The line's runs of the last HISTORY_DAYS days, in the Studio's shape per process: { <process id>: [run, …] }, oldest first. */
export async function listSopRuns (pool, linePkey, process) {
  const [rows] = await pool.query(
    `SELECT s.process_key, r.sop_no, r.revision, r.run_by_name, r.started_at, r.finished_at, r.step_results
       FROM sop_run r JOIN sop s ON s.id = r.sop_id JOIN process_loop l ON l.id = s.loop_id
      WHERE l.line_id = ? AND l.process_key = ? AND r.result = 'completed' AND r.finished_at >= NOW(3) - INTERVAL ? DAY
      ORDER BY r.finished_at DESC LIMIT ${MAX_RUNS}`, [linePkey, process, HISTORY_DAYS])
  const runs = {}
  for (const r of rows.reverse()) {
    let steps = r.step_results
    if (typeof steps === 'string') try { steps = JSON.parse(steps) } catch { steps = {} }
    steps = steps || {}
    ;(runs[r.process_key] ||= []).push({
      uid: steps.uid, sop: r.sop_no, rev: r.revision, by: r.run_by_name,
      start: new Date(r.started_at).getTime(), end: new Date(r.finished_at).getTime(),
      done: steps.done ?? 0, total: steps.total ?? 0, skipped: steps.skipped ?? 0, note: steps.note || ''
    })
  }
  return runs
}
