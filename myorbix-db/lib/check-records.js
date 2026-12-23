// Process & SOP check records (control plan checks entered with "Record"), kept in the customer's database
// (process_check_record) per loop = line + process, so every user sees the same history. Who checked is
// always the signed-in user: the name and user id come from the session, never from what the browser sends.
import { AuthError } from './auth.js'

export const CHECK_KEY_RE = /^[A-Za-z0-9_:.-]{1,120}$/
const NOTE_MAX = 500
const NAME_MAX = 160
const HISTORY_DAYS = 60
const HISTORY_MAX = 10000

/** What the user entered for one check: { key, value, ok, note }. */
export function validateCheckInput (body) {
  const b = body && typeof body === 'object' ? body : {}
  const key = String(b.key ?? '')
  if (!CHECK_KEY_RE.test(key)) throw new AuthError('Unknown check.')
  let value = null
  if (b.value !== undefined && b.value !== null && b.value !== '') {
    value = Number(b.value)
    if (!Number.isFinite(value)) throw new AuthError('Enter a number for the reading.')
  }
  let ok = null
  if (b.ok === true || b.ok === false) ok = b.ok
  if (value === null && ok === null) throw new AuthError('Enter the reading, or choose OK or Not OK.')
  const note = String(b.note ?? '').trim()
  if (note.length > NOTE_MAX) throw new AuthError(`The note can have up to ${NOTE_MAX} characters.`)
  return { key, value, ok, note: note || null }
}

/** The loop row of this line and process; made (as an empty draft) when the line has none yet. */
export async function ensureLoopId (pool, linePkey, process, userPkey = null) {
  const [[row]] = await pool.query('SELECT id FROM process_loop WHERE line_id = ? AND process_key = ?', [linePkey, process])
  if (row) return row.id
  const [res] = await pool.query(
    `INSERT INTO process_loop (line_id, process_key, name, created_by) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`, [linePkey, process, process, userPkey])
  return res.insertId
}

const toRecord = (r) => ({
  id: r.id,
  key: r.check_item_key,
  t: new Date(r.checked_at).getTime(),
  v: r.number_value,
  ok: r.is_ok === null || r.is_ok === undefined ? undefined : Boolean(r.is_ok),
  by: r.checked_by_name,
  byUserPkey: r.checked_by,
  note: r.note || ''
})

/**
 * Saves one check, by the signed-in user. who: { name, userPkey }.
 * @returns {Promise<object>} the record as listCheckRecords gives it
 */
export async function addCheckRecord (pool, linePkey, process, input, who) {
  const loopId = await ensureLoopId(pool, linePkey, process, who.userPkey)
  const name = String(who.name || '').slice(0, NAME_MAX) || 'User'
  const [res] = await pool.query(
    `INSERT INTO process_check_record (loop_id, check_item_key, number_value, is_ok, checked_by_name, checked_by, note, checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW(3))`,
    [loopId, input.key, input.value, input.ok === null ? null : input.ok ? 1 : 0, name, who.userPkey ?? null, input.note])
  const [[row]] = await pool.query('SELECT * FROM process_check_record WHERE id = ?', [res.insertId])
  return toRecord(row)
}

/** The last HISTORY_DAYS days of records of this line and process, oldest first. */
export async function listCheckRecords (pool, linePkey, process) {
  const [rows] = await pool.query(
    `SELECT r.* FROM process_check_record r JOIN process_loop l ON l.id = r.loop_id
      WHERE l.line_id = ? AND l.process_key = ? AND r.checked_at >= NOW(3) - INTERVAL ? DAY
      ORDER BY r.checked_at DESC, r.id DESC LIMIT ?`, [linePkey, process, HISTORY_DAYS, HISTORY_MAX])
  return rows.reverse().map(toRecord)
}
