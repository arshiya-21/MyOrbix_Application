// Administration pages, as SandMan's Administration menu:
//   GET  /api/company                 Customer Information (users who may open Administration)
//   POST /api/company                 save it (company admin only, as the logo)
//   GET  /api/holidays?year=&line=    weekly holiday, lines and the year's holidays
//   POST /api/holidays                add {date, holiday, shifts, linePkey, isWorked}
//   POST /api/holidays/<id>           change one
//   POST /api/holidays/<id>/delete    delete one
//   POST /api/holidays/weekly         {weekday}
// Holidays may be changed by anyone who may open Administration (SandMan's HOLIDAYS right).
import { readJson, sendJson } from './http-util.mjs'
import { getCompany, validateCompany, updateCompany } from '../../../myorbix-db/lib/company.js'
import {
  listHolidays, validateHoliday, saveHoliday, deleteHoliday, getWeeklyHoliday, setWeeklyHoliday, validateWeekday, WEEKDAYS
} from '../../../myorbix-db/lib/holidays.js'
import { listLines, lineOf } from '../../../myorbix-db/lib/loops.js'

const HOLIDAY_RE = /^\/api\/holidays(?:\/(weekly|[1-9]\d{0,8})(?:\/(delete))?)?$/

/**
 * @param {{ central, customerPools, access, log }} deps
 */
export function createAdminApi ({ central, customerPools, access, log }) {
  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  /** May this user open Administration? (plan has the module and the user has the page) */
  async function mayOpen (user) {
    const [plan, me] = await Promise.all([access.get(user.customerPkey), access.user(user)])
    return plan.modules.includes('admin') && Boolean(me) && me.pages.includes('admin')
  }

  async function company (req, res, method, user) {
    if (method === 'GET') return sendJson(res, 200, await getCompany(central, user.customerPkey))
    if (method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' })
    if (!user.isAdmin) return sendJson(res, 403, { error: 'Only your company admin can change Customer Information.' })
    const d = validateCompany(await readJson(req))
    await updateCompany(central, user.customerPkey, d, user.userName)
    access.forget(user.customerPkey)
    log(`customer ${user.customerPkey} information changed by ${user.userName}`)
    sendJson(res, 200, await getCompany(central, user.customerPkey))
  }

  async function holidays (req, res, method, url, user, [, id, del]) {
    if (method === 'GET' && !id) {
      const year = Number(url.searchParams.get('year')) || new Date().getFullYear()
      const lineParam = Number(url.searchParams.get('line')) || 0
      const lines = await listLines(central, user.customerPkey)
      const line = lineParam ? (await lineOf(central, user.customerPkey, lineParam)).pkey : 0
      const [weekly, list] = await Promise.all([
        getWeeklyHoliday(central, user.customerPkey),
        listHolidays(await poolOf(user.customerPkey), user.customerPkey, year, line)
      ])
      return sendJson(res, 200, { year, line, weekdays: WEEKDAYS, weekly, lines, holidays: list })
    }
    if (method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' })
    const body = await readJson(req)
    const who = `customer ${user.customerPkey}`
    if (id === 'weekly') {
      const day = validateWeekday(body.weekday)
      await setWeeklyHoliday(central, user.customerPkey, day, user.userName)
      log(`${who} weekly holiday set to "${day || 'none'}" by ${user.userName}`)
      return sendJson(res, 200, { ok: true })
    }
    const pool = await poolOf(user.customerPkey)
    if (del) {
      await deleteHoliday(pool, user.customerPkey, Number(id), user.userName)
      log(`${who} holiday ${id} deleted by ${user.userName}`)
      return sendJson(res, 200, { ok: true })
    }
    const h = validateHoliday(body)
    if (h.linePkey) await lineOf(central, user.customerPkey, h.linePkey)
    const pkey = await saveHoliday(pool, user.customerPkey, id ? Number(id) : null, h, user.userName)
    log(`${who} holiday ${pkey} (${h.date}) ${id ? 'changed' : 'added'} by ${user.userName}`)
    sendJson(res, id ? 200 : 201, { pkey })
  }

  /** Handles /api/company and /api/holidays...; returns true when handled. */
  return async function handle (req, res, path, method, url, user) {
    const hm = HOLIDAY_RE.exec(path)
    if (path !== '/api/company' && !hm) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (!(await mayOpen(user))) { sendJson(res, 403, { error: 'Your role cannot open Administration. Ask your company admin.' }); return true }
    if (method !== 'GET' && user.mustChangePassword) { sendJson(res, 403, { error: 'Choose a new password first.' }); return true }
    if (hm) await holidays(req, res, method, url, user, hm)
    else await company(req, res, method, user)
    return true
  }
}
