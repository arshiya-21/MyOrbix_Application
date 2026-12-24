// What a signed-in customer may open: its modules (Lite/Full + per-customer switch), subscription
// warnings, and each user's own pages (role + extra - removed). Cached briefly; cleared on every change.
import { customerAccess } from '../../../myorbix-db/lib/plans.js'
import { logoVersion } from '../../../myorbix-db/lib/logo.js'
import { userAccess } from '../../../myorbix-db/lib/team.js'

const TTL_MS = 30 * 1000

/** Pages that belong to modules. A page opens when the customer has ANY of the listed modules. */
export const PAGE_MODULES = Object.freeze([
  [/^\/studio\.html$/, ['twin', 'data', 'admin']], // Data Management and Administration cards open Studio screens
  [/^\/plant\.html$/, ['twin']],
  [/^\/trace\.html$/, ['trace']],
  [/^\/admin\.html$/, ['admin']], // Administration pages (users, access rules, customer information, holidays)
  [/^\/mnt(\/|$)/, ['maint', 'data', 'admin']] // maintenance, stock/master data, and the Users & Roles screens
])

/** The user's pages (role pages) a file needs: ANY of them opens it. */
export const PAGE_USER_PAGES = Object.freeze([
  [/^\/studio\.html$/, ['twin', 'io', 'masters', 'admin']],
  [/^\/plant\.html$/, ['twin']],
  [/^\/trace\.html$/, ['twin', 'admin']],
  [/^\/admin\.html$/, ['admin']],
  [/^\/mnt(\/|$)/, ['dash', 'eq', 'wos', 'plans', 'stock', 'io', 'masters', 'admin']]
])

const lookup = (table, path) => { const hit = table.find(([re]) => re.test(path)); return hit ? hit[1] : null }

/** Module list the page needs, or null when the page is not tied to a module. */
export const modulesForPage = (path) => lookup(PAGE_MODULES, path)
/** Role pages the file needs, or null. */
export const userPagesForPage = (path) => lookup(PAGE_USER_PAGES, path)

export function createAccessCache (central) {
  const cache = new Map()
  const users = new Map() // userPkey -> { customerPkey, data, until }
  async function get (customerPkey) {
    const hit = cache.get(customerPkey)
    if (hit && hit.until > Date.now()) return hit.data
    const [acc, logo] = await Promise.all([customerAccess(central, customerPkey), logoVersion(central, customerPkey)])
    const data = Object.freeze({ ...acc, logoVersion: logo })
    cache.set(customerPkey, { data, until: Date.now() + TTL_MS })
    return data
  }
  return Object.freeze({
    get,
    /** { pages, actions, role, isAdmin, ... } of a signed-in user, inside the customer's plan; null if gone. */
    async user (sessionUser) {
      const hit = users.get(sessionUser.userPkey)
      if (hit && hit.until > Date.now()) return hit.data
      const plan = await get(sessionUser.customerPkey)
      const data = await userAccess(central, sessionUser.userPkey, plan.modules)
      users.set(sessionUser.userPkey, { customerPkey: sessionUser.customerPkey, data, until: Date.now() + TTL_MS })
      return data
    },
    forget (customerPkey) {
      cache.delete(customerPkey)
      for (const [k, v] of users) if (v.customerPkey === customerPkey) users.delete(k)
    },
    forgetUser (userPkey) { users.delete(userPkey) },
    forgetAll () { cache.clear(); users.clear() }
  })
}

/** <script> that hands the customer's access to the app shell before its own scripts run. */
export function accessScript (access, user, team, foundryLines = [], supportMail = 'support@myorbix.ai') {
  const data = {
    modules: access.modules, subscription: access.subscription, lines: access.lines, lineLicences: access.lineLicences || [], customer: user.customerName,
    logoVersion: access.logoVersion, isAdmin: Boolean(user.isAdmin), me: team.me, team,
    customerPkey: user.customerPkey, userPkey: user.userPkey, foundryLines, supportMail
  }
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  return `<script>window.ORBIX_CUSTOMER=${json};</script>\n<script src="/assets/team-map.js"></script>\n<script src="/assets/customer-plan.js?v=4" defer></script>
<script src="/assets/line-switch.js?v=6" defer></script>
<script src="/assets/plant-connections.js" defer></script>
<script src="/assets/video-library.js" defer></script>
<script src="/assets/rail-account.js?v=4" defer></script>`
}
