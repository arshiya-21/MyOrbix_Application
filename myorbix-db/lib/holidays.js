// Holidays, as SandMan /customer/holidays: one weekly holiday per customer (customers.weekly_holiday in orbix_dev)
// and dated holidays in the customer's own database (no_production_day, whole plant: area_id NULL). A dated holiday
// is for every line (line_id NULL) or one line, for all shifts ("All") or some, and may be marked "Holiday but worked".
import { AuthError } from './auth.js'
import { ensurePlant } from './lines.js'

export const WEEKDAYS = Object.freeze(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'])
export const ALL_SHIFTS = 'All'
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const SHIFT_RE = /^[A-Za-z0-9 ._-]{1,40}$/
const MAX_TEXT = 200
const MAX_SHIFTS = 12

const clean = (v) => String(v ?? '').trim()

/** "2027-01-26" when it is a real calendar date, else null. */
export function realDate (v) {
  const m = DATE_RE.exec(clean(v))
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? m[0] : null
}

/** Weekly holiday: a weekday name, or '' for none. */
export function validateWeekday (v) {
  const day = clean(v).toLowerCase()
  if (day && !WEEKDAYS.includes(day)) throw new AuthError('Choose a day of the week.')
  return day
}

/** Clean, frozen holiday from the form, or AuthError. linePkey 0/null = all lines. */
export function validateHoliday (body) {
  const problems = []
  const date = realDate(body.date)
  if (!date) problems.push('Date is not valid.')
  const text = clean(body.holiday)
  if (!text) problems.push('Holiday is required (for example "Pongal").')
  if (text.length > MAX_TEXT) problems.push(`Holiday is longer than ${MAX_TEXT} characters.`)
  let shifts = Array.isArray(body.shifts) ? body.shifts.map(clean).filter(Boolean) : [clean(body.shifts) || ALL_SHIFTS]
  if (!shifts.length || shifts.includes(ALL_SHIFTS)) shifts = [ALL_SHIFTS]
  shifts = [...new Set(shifts)]
  if (shifts.length > MAX_SHIFTS || shifts.some((s) => !SHIFT_RE.test(s))) problems.push('Shift names are not valid.')
  const linePkey = body.linePkey == null || body.linePkey === '' || Number(body.linePkey) === 0 ? null : Number(body.linePkey)
  if (linePkey !== null && (!Number.isInteger(linePkey) || linePkey < 1)) problems.push('Foundry line is not valid.')
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ date, holiday: text, shifts: Object.freeze(shifts), linePkey, isWorked: Boolean(body.isWorked) })
}

const view = (r) => ({
  pkey: r.id, date: r.d, holiday: r.reason, shifts: String(r.shifts || ALL_SHIFTS).split(','),
  linePkey: r.line_id ?? null, isWorked: r.is_worked === 1
})

/** Holidays of one year: line 0 = every holiday; a line = that line's and the all-lines ones (as SandMan).
 *  Only whole-plant days (area_id NULL); stops for one maintenance area are not holidays. */
export async function listHolidays (pool, year, linePkey) {
  const y = Number(year)
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new AuthError('Year is not valid.')
  const params = [`${y}-01-01`, `${y + 1}-01-01`]
  let lineSql = ''
  if (linePkey) { lineSql = 'AND (line_id IS NULL OR line_id = ?)'; params.push(linePkey) }
  const [rows] = await pool.query(
    `SELECT id, DATE_FORMAT(day, '%Y-%m-%d') AS d, reason, shifts, line_id, is_worked
       FROM no_production_day WHERE area_id IS NULL AND day >= ? AND day < ? ${lineSql}
      ORDER BY day, id`, params)
  return rows.map(view)
}

/** Adds (pkey null) or changes a holiday. who = { userPkey, customerName } of the signed-in user. */
export async function saveHoliday (pool, pkey, h, who) {
  const vals = [h.date, h.holiday, h.shifts.join(','), h.linePkey, h.isWorked ? 1 : 0]
  if (!pkey) {
    const plantId = await ensurePlant(pool, who.customerName)
    const [res] = await pool.query(
      `INSERT INTO no_production_day (plant_id, day, reason, shifts, line_id, is_worked, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`, [plantId, ...vals, who.userPkey ?? null])
    return res.insertId
  }
  const [res] = await pool.query(
    'UPDATE no_production_day SET day = ?, reason = ?, shifts = ?, line_id = ?, is_worked = ? WHERE id = ? AND area_id IS NULL',
    [...vals, pkey])
  if (!res.affectedRows) throw new AuthError('That holiday no longer exists. Reload the page.')
  return pkey
}

export async function deleteHoliday (pool, pkey) {
  const [res] = await pool.query('DELETE FROM no_production_day WHERE id = ? AND area_id IS NULL', [pkey])
  if (!res.affectedRows) throw new AuthError('That holiday no longer exists. Reload the page.')
}

export async function getWeeklyHoliday (central, customerPkey) {
  const [[r]] = await central.query('SELECT weekly_holiday FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  return r?.weekly_holiday ?? ''
}

export async function setWeeklyHoliday (central, customerPkey, day, actor) {
  await central.query('UPDATE customers SET weekly_holiday = ?, last_updated_by = ? WHERE pkey = ? AND deleted = 0',
    [day || null, actor, customerPkey])
}
