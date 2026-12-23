// Process & checks records, kept in the customer's own database (23 Dec 2026).
// Before this, the Studio kept them only in the browser (localStorage 'sandman-cp-log' and 'sandman-sop-runs'),
// so a record was lost with the browser's storage and nobody else saw it.
//   process_check_record  one manual check: a reading (value) or an OK / Not OK, who checked, a note
//   sop_run               one guided SOP run that was signed off: steps done / total, who, when
// Both belong to a foundry line and a loop (process_key, e.g. 'sand'); checkpoint_id / process_id are the ids of
// the check and the process in the loop's layout (DOC.cps), so records survive a re-import or a new version.
// Each record carries a uid made by the browser: sending the same record twice stores it once.
import { AuthError } from './auth.js'

export const MAX_BATCH = 200
export const DEFAULT_DAYS = 90
export const MAX_DAYS = 400
const MAX_ROWS = 20000
const UID_RE = /^[A-Za-z0-9_-]{8,40}$/
const ITEM_RE = /^[A-Za-z0-9_.:-]{1,120}$/
const TEXT = 500
const NAME = 160
const EARLIEST = Date.UTC(2020, 0, 1)

export const RECORD_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS process_check_record (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- made by the browser; one record is stored once
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  process_key        VARCHAR(40)   NOT NULL,  -- the loop, e.g. sand
  checkpoint_id      VARCHAR(120)  NOT NULL,  -- the check's id in the loop layout (DOC.cps[].items[].id)
  recorded_at        DATETIME(3)   NOT NULL,
  value              DOUBLE        NULL,      -- the reading, for a numeric check
  is_ok              TINYINT(1)    NULL,      -- OK (1) / Not OK (0), for a yes/no check
  checked_by         VARCHAR(160)  NOT NULL,  -- the name typed in "Checked by"
  note               VARCHAR(500)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,      -- the signed-in user who saved it
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY process_check_record_uid (uid),
  KEY check_by_line_time (customer_pkey, foundry_line_pkey, process_key, recorded_at),
  KEY check_by_checkpoint (customer_pkey, foundry_line_pkey, process_key, checkpoint_id, recorded_at),
  CONSTRAINT fk_process_check_record_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS sop_run (
  pkey               INT           NOT NULL AUTO_INCREMENT,
  uid                VARCHAR(40)   NOT NULL,  -- made by the browser; one run is stored once
  customer_pkey      INT           NOT NULL,  -- orbix_dev.customers.pkey
  foundry_line_pkey  INT           NOT NULL,  -- foundry_line.pkey
  process_key        VARCHAR(40)   NOT NULL,  -- the loop, e.g. sand
  process_id         VARCHAR(120)  NOT NULL,  -- the process's id in the loop layout (DOC.cps[].id)
  sop_no             VARCHAR(60)   NULL,
  sop_revision       VARCHAR(40)   NULL,
  run_by             VARCHAR(160)  NOT NULL,
  started_at         DATETIME(3)   NULL,
  ended_at           DATETIME(3)   NOT NULL,
  steps_done         INT           NOT NULL DEFAULT 0,
  steps_total        INT           NOT NULL DEFAULT 0,
  steps_skipped      INT           NOT NULL DEFAULT 0,
  note               VARCHAR(500)  NULL,
  created_on         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by         VARCHAR(160)  NULL,      -- the signed-in user who saved it
  last_updated_on    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
  last_updated_by    VARCHAR(160)  NULL,
  version            INT           NOT NULL DEFAULT 0,
  deleted            TINYINT(1)    NOT NULL DEFAULT 0,
  PRIMARY KEY (pkey),
  UNIQUE KEY sop_run_uid (uid),
  KEY sop_run_by_line_time (customer_pkey, foundry_line_pkey, process_key, ended_at),
  CONSTRAINT fk_sop_run_line FOREIGN KEY (foundry_line_pkey) REFERENCES foundry_line (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
]

/* Customer databases made before 23 Dec 2026 lack these tables: create them once per database, on first use. */
const ready = new WeakMap()
export function ensureRecordTables (pool) {
  let p = ready.get(pool)
  if (!p) {
    p = (async () => { for (const sql of RECORD_TABLES_SQL) await pool.query(sql) })()
    p.catch(() => ready.delete(pool))
    ready.set(pool, p)
  }
  return p
}

const text = (v, max) => {
  const s = String(v ?? '').trim()
  return s ? s.slice(0, max) : null
}
const time = (v, label) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n < EARLIEST || n > Date.now() + 10 * 60e3) throw new AuthError(`${label} is not a valid time.`)
  return new Date(Math.round(n))
}
const uidOf = (v) => {
  const s = String(v ?? '')
  if (!UID_RE.test(s)) throw new AuthError('A record has no valid id.')
  return s
}
const itemOf = (v, label) => {
  const s = String(v ?? '')
  if (!ITEM_RE.test(s)) throw new AuthError(`${label} is not valid.`)
  return s
}
const count = (v) => {
  const n = Number(v)
  return Number.isInteger(n) && n >= 0 && n <= 10000 ? n : 0
}

/** A check from the Studio {uid, item, t, v, ok, by, note} → a row, or an AuthError. */
export function validateCheck (c) {
  if (!c || typeof c !== 'object') throw new AuthError('A check record is empty.')
  const value = c.v == null || c.v === '' ? null : Number(c.v)
  if (value != null && !Number.isFinite(value)) throw new AuthError('A check reading is not a number.')
  const ok = c.ok === true || c.ok === 1 ? 1 : c.ok === false || c.ok === 0 ? 0 : null
  if (value == null && ok == null) throw new AuthError('A check has neither a reading nor OK / Not OK.')
  return {
    uid: uidOf(c.uid),
    checkpoint_id: itemOf(c.item, 'The check'),
    recorded_at: time(c.t, 'The check time'),
    value,
    is_ok: ok,
    checked_by: text(c.by, NAME) || 'Operator',
    note: text(c.note, TEXT)
  }
}

/** A signed-off SOP run from the Studio {uid, process, sop, rev, by, start, end, done, total, skipped, note} → a row. */
export function validateRun (r) {
  if (!r || typeof r !== 'object') throw new AuthError('An SOP run is empty.')
  return {
    uid: uidOf(r.uid),
    process_id: itemOf(r.process, 'The process'),
    sop_no: text(r.sop, 60),
    sop_revision: text(r.rev, 40),
    run_by: text(r.by, NAME) || 'Operator',
    started_at: r.start == null ? null : time(r.start, 'The SOP start'),
    ended_at: time(r.end, 'The SOP end'),
    steps_done: count(r.done),
    steps_total: count(r.total),
    steps_skipped: count(r.skipped),
    note: text(r.note, TEXT)
  }
}

/**
 * Stores checks and SOP runs; a uid already stored is skipped. One transaction.
 * @returns {{ checks: number, runs: number }} how many were new
 */
export async function saveRecords (pool, customerPkey, linePkey, processKey, { checks = [], runs = [] }, userName) {
  if (!Array.isArray(checks) || !Array.isArray(runs)) throw new AuthError('Records must be lists.')
  if (checks.length + runs.length > MAX_BATCH) throw new AuthError(`Send at most ${MAX_BATCH} records at a time.`)
  const cs = checks.map(validateCheck)
  const rs = runs.map(validateRun)
  await ensureRecordTables(pool)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    let nc = 0
    let nr = 0
    if (cs.length) {
      const [r] = await conn.query(
        `INSERT IGNORE INTO process_check_record (uid, customer_pkey, foundry_line_pkey, process_key, checkpoint_id, recorded_at, value, is_ok, checked_by, note, created_by) VALUES ?`,
        [cs.map((c) => [c.uid, customerPkey, linePkey, processKey, c.checkpoint_id, c.recorded_at, c.value, c.is_ok, c.checked_by, c.note, userName])])
      nc = r.affectedRows
    }
    if (rs.length) {
      const [r] = await conn.query(
        `INSERT IGNORE INTO sop_run (uid, customer_pkey, foundry_line_pkey, process_key, process_id, sop_no, sop_revision, run_by, started_at, ended_at, steps_done, steps_total, steps_skipped, note, created_by) VALUES ?`,
        [rs.map((r) => [r.uid, customerPkey, linePkey, processKey, r.process_id, r.sop_no, r.sop_revision, r.run_by, r.started_at, r.ended_at, r.steps_done, r.steps_total, r.steps_skipped, r.note, userName])])
      nr = r.affectedRows
    }
    await conn.commit()
    return { checks: nc, runs: nr }
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
}

/**
 * The line's records of the last `days` days, in the Studio's own shapes, oldest first:
 * { checks: { <checkpoint_id>: [{uid, t, v, ok, by, note}] }, runs: { <process_id>: [{uid, sop, rev, by, start, end, done, total, skipped, note}] } }
 */
export async function listRecords (pool, customerPkey, linePkey, processKey, days = DEFAULT_DAYS) {
  const d = Math.min(MAX_DAYS, Math.max(1, Math.round(Number(days)) || DEFAULT_DAYS))
  const since = new Date(Date.now() - d * 86400e3)
  await ensureRecordTables(pool)
  const [[checkRows], [runRows]] = await Promise.all([
    pool.query(
      `SELECT uid, checkpoint_id, recorded_at, value, is_ok, checked_by, note FROM process_check_record
        WHERE customer_pkey = ? AND foundry_line_pkey = ? AND process_key = ? AND recorded_at >= ? AND deleted = 0
        ORDER BY recorded_at DESC LIMIT ${MAX_ROWS}`, [customerPkey, linePkey, processKey, since]),
    pool.query(
      `SELECT uid, process_id, sop_no, sop_revision, run_by, started_at, ended_at, steps_done, steps_total, steps_skipped, note FROM sop_run
        WHERE customer_pkey = ? AND foundry_line_pkey = ? AND process_key = ? AND ended_at >= ? AND deleted = 0
        ORDER BY ended_at DESC LIMIT ${MAX_ROWS}`, [customerPkey, linePkey, processKey, since])
  ])
  const checks = {}
  for (const r of checkRows.reverse()) {
    const rec = { uid: r.uid, t: new Date(r.recorded_at).getTime(), v: r.value, by: r.checked_by, note: r.note || '' }
    if (r.is_ok != null) rec.ok = r.is_ok === 1
    ;(checks[r.checkpoint_id] ||= []).push(rec)
  }
  const runs = {}
  for (const r of runRows.reverse()) {
    (runs[r.process_id] ||= []).push({
      uid: r.uid, sop: r.sop_no, rev: r.sop_revision, by: r.run_by,
      start: r.started_at ? new Date(r.started_at).getTime() : null, end: new Date(r.ended_at).getTime(),
      done: r.steps_done, total: r.steps_total, skipped: r.steps_skipped, note: r.note || ''
    })
  }
  return { days: d, checks, runs }
}
