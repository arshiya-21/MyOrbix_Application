// Super admin console API (/mosa/api/...), as SandMan master's /smsa/admin pages.
// Every route here needs a signed-in super admin; the caller checks that first.
import { readJson, sendJson } from './http-util.mjs'
import {
  listCustomers, validateAdminRequest, createCustomerAdmin, validateNewPassword, resetAdminPassword,
  setAdminLocked, validateAdminDetails, updateAdminDetails
} from '../../../myorbix-db/lib/auth.js'
import {
  getCustomer, validateNewCustomer, createCustomer, addLine, updateLine, setLineActive, validateDbSettings, testDbSettings,
  saveDbSettings, setCustomerActive, validateCustomerDetails, updateCustomerDetails
} from '../../../myorbix-db/lib/customers.js'
import {
  listModules, setModuleLite, customerModules, setCustomerModule, validateSubscription, listSubscriptions,
  addSubscription, updateSubscription, setSubscriptionActive, listLineSubscriptions, validateLineDates, saveLineSubscription
} from '../../../myorbix-db/lib/plans.js'
import { dashboardData } from '../../../myorbix-db/lib/dashboard.js'
import { mosaTeamRoutes } from './mosa-team-api.mjs'

const CUSTOMER_RE = /^\/mosa\/api\/customers\/(\d{1,9})((?:\/(?:[a-z-]+|\d{1,9})){0,3})$/

/**
 * @param {{ cfg, central, customerPools, schemaSql, userSessions, access, logoApi, log, baseUrl }} deps
 * @returns {(req, res, path, method, admin) => Promise<boolean>} true when the route was handled
 */
export function createMosaApi (deps) {
  const { central, userSessions, access, logoApi, log } = deps
  const note = (req, pkey, admin, action, userPkey, summary) => deps.activity?.change(req, { by: { type: 'super_admin', pkey: admin.pkey }, customerPkey: pkey, action, userPkey, summary })
  const endSessionsOfCustomer = (pkey) => userSessions.destroyWhere((u) => u.customerPkey === pkey, 'disabled')
  const endSessionsOfUser = (userPkey) => userSessions.destroyWhere((u) => u.userPkey === userPkey)
  const ok = (res, body = { ok: true }) => sendJson(res, 200, body)

  // "METHOD sub-path" (numbers in the path as :id) -> handler(req, res, customerPkey, admin, ids)
  const customerRoutes = {
    ...logoApi.consoleRoutes,
    ...mosaTeamRoutes(deps),
    'GET ': async (req, res, pkey) => ok(res, { customer: await getCustomer(central, pkey) }),
    'POST /details': async (req, res, pkey, admin) => {
      await updateCustomerDetails(central, pkey, validateCustomerDetails(await readJson(req)), admin.userName)
      access.forget(pkey) // Lite/Full may have changed
      log(`customer ${pkey} details changed by ${admin.userName}`)
      ok(res)
    },
    'POST /active': async (req, res, pkey, admin) => {
      const active = Boolean((await readJson(req)).active)
      const users = await setCustomerActive(central, pkey, active, admin.userName)
      const ended = active ? 0 : endSessionsOfCustomer(pkey)
      log(`customer ${pkey} set ${active ? 'ACTIVE' : 'INACTIVE'} by ${admin.userName} (${users} users, ${ended} sessions ended)`)
      note(req, pkey, admin, 'customer.active', null, active ? 'Customer enabled' : 'Customer disabled')
      ok(res, { ok: true, users })
    },
    'POST /db/test': async (req, res, pkey) => ok(res, await testDbSettings(central, pkey, validateDbSettings(await readJson(req), { centralDb: deps.cfg.centralDb }))),
    'POST /db': async (req, res, pkey, admin) => {
      const s = validateDbSettings(await readJson(req), { centralDb: deps.cfg.centralDb })
      const result = await saveDbSettings(deps, pkey, s, admin.userName)
      log(`customer ${pkey} database set to ${s.dbName}@${s.host}:${s.port} by ${admin.userName}`)
      ok(res, result)
    },
    'POST /lines': async (req, res, pkey, admin) => {
      const linePkey = await addLine(deps, pkey, await readJson(req), admin.userName)
      log(`customer ${pkey} line ${linePkey} added by ${admin.userName}`)
      sendJson(res, 201, { linePkey })
    },
    'POST /lines/:id': async (req, res, pkey, admin, [lineId]) => {
      await updateLine(deps, pkey, lineId, await readJson(req), admin.userName)
      access.forget(pkey) // the app shows line names (line dropdown, licence ring)
      log(`customer ${pkey} line ${lineId} renamed / described by ${admin.userName}`)
      ok(res)
    },
    'POST /lines/:id/active': async (req, res, pkey, admin, [lineId]) => {
      const active = Boolean((await readJson(req)).active)
      await setLineActive(deps, pkey, lineId, active, admin.userName)
      log(`customer ${pkey} line ${lineId} set ${active ? 'active' : 'inactive'} by ${admin.userName}`)
      ok(res)
    },
    // module access and subscriptions (SandMan Lite modules, customer_subscription, subscription_detail)
    'GET /plan': async (req, res, pkey) => ok(res, {
      modules: await customerModules(central, pkey),
      subscriptions: await listSubscriptions(central, pkey),
      lines: await listLineSubscriptions(central, pkey)
    }),
    'POST /modules/:id': async (req, res, pkey, admin, [modulePkey]) => {
      const { mode } = await readJson(req)
      await setCustomerModule(central, pkey, modulePkey, mode, admin.userName)
      access.forget(pkey)
      log(`customer ${pkey} module ${modulePkey} set to ${mode} by ${admin.userName}`)
      ok(res)
    },
    'POST /subscriptions': async (req, res, pkey, admin) => {
      const subPkey = await addSubscription(central, pkey, validateSubscription(await readJson(req)), admin.userName)
      access.forget(pkey)
      log(`customer ${pkey} subscription ${subPkey} added by ${admin.userName}`)
      sendJson(res, 201, { pkey: subPkey })
    },
    'POST /subscriptions/:id': async (req, res, pkey, admin, [subPkey]) => {
      await updateSubscription(central, pkey, subPkey, validateSubscription(await readJson(req)), admin.userName)
      access.forget(pkey)
      log(`customer ${pkey} subscription ${subPkey} changed by ${admin.userName}`)
      ok(res)
    },
    'POST /subscriptions/:id/active': async (req, res, pkey, admin, [subPkey]) => {
      const active = Boolean((await readJson(req)).active)
      await setSubscriptionActive(central, pkey, subPkey, active, admin.userName)
      access.forget(pkey)
      log(`customer ${pkey} subscription ${subPkey} set ${active ? 'active' : 'not active'} by ${admin.userName}`)
      ok(res)
    },
    'POST /line-dates/:id': async (req, res, pkey, admin, [customerLinePkey]) => {
      const body = await readJson(req)
      await saveLineSubscription(central, pkey, customerLinePkey, body.clear ? null : validateLineDates(body), admin.userName)
      access.forget(pkey)
      log(`customer ${pkey} line ${customerLinePkey} dates ${body.clear ? 'cleared' : 'set'} by ${admin.userName}`)
      ok(res)
    },
    'POST /admin': async (req, res, pkey, admin) => {
      const r = validateAdminRequest(await readJson(req))
      const userPkey = await createCustomerAdmin(central, pkey, r, admin.userName)
      log(`customer admin ${r.userName} created for customer ${pkey} by ${admin.userName}`)
      note(req, pkey, admin, 'admin.create', userPkey, 'Customer admin created')
      sendJson(res, 201, { userPkey, userName: r.userName })
    },
    'POST /admin/details': async (req, res, pkey, admin) => {
      await updateAdminDetails(central, pkey, validateAdminDetails(await readJson(req)), admin.userName)
      log(`customer ${pkey} admin details changed by ${admin.userName}`)
      note(req, pkey, admin, 'admin.update', null, 'Customer admin details changed')
      ok(res)
    },
    'POST /admin/password': async (req, res, pkey, admin) => {
      const a = await resetAdminPassword(central, pkey, validateNewPassword(await readJson(req)), admin.userName)
      endSessionsOfUser(a.pkey)
      log(`customer ${pkey} admin ${a.user_name} password reset by ${admin.userName}`)
      note(req, pkey, admin, 'admin.password', null, `Customer admin password reset (${a.user_name})`)
      ok(res)
    },
    'POST /admin/lock': async (req, res, pkey, admin) => {
      const locked = Boolean((await readJson(req)).locked)
      const a = await setAdminLocked(central, pkey, locked, admin.userName)
      if (locked) endSessionsOfUser(a.pkey)
      log(`customer ${pkey} admin ${a.user_name} ${locked ? 'LOCKED' : 'unlocked'} by ${admin.userName}`)
      note(req, pkey, admin, 'admin.lock', null, `Customer admin ${locked ? 'locked' : 'unlocked'} (${a.user_name})`)
      ok(res)
    }
  }

  return async function handle (req, res, path, method, admin) {
    if (path === '/mosa/api/dashboard' && method === 'GET') {
      sendJson(res, 200, await dashboardData(central, deps.customerPools))
      return true
    }
    if (path === '/mosa/api/customers' && method === 'GET') {
      ok(res, { customers: await listCustomers(central) })
      return true
    }
    if (path === '/mosa/api/modules' && method === 'GET') {
      ok(res, { modules: await listModules(central) })
      return true
    }
    const lite = /^\/mosa\/api\/modules\/(\d{1,9})\/lite$/.exec(path)
    if (lite && method === 'POST') {
      const isLite = Boolean((await readJson(req)).lite)
      await setModuleLite(central, Number(lite[1]), isLite, admin.userName)
      access.forgetAll()
      log(`module ${lite[1]} ${isLite ? 'added to' : 'removed from'} Lite by ${admin.userName}`)
      ok(res)
      return true
    }
    if (path === '/mosa/api/customers' && method === 'POST') {
      const r = validateNewCustomer(await readJson(req))
      const pkey = await createCustomer(deps, r, admin.userName)
      log(`customer "${r.name}" (pkey ${pkey}) created with database ${r.dbName} by ${admin.userName}`)
      sendJson(res, 201, { pkey, dbName: r.dbName })
      return true
    }
    const m = CUSTOMER_RE.exec(path)
    if (!m) return false
    const pkey = Number(m[1])
    const ids = []
    const sub = (m[2] ?? '').replace(/\/(\d+)/g, (x, d) => { ids.push(Number(d)); return '/:id' })
    const handler = customerRoutes[`${method} ${sub}`]
    if (!handler) return false
    await handler(req, res, pkey, admin, ids)
    return true
  }
}
