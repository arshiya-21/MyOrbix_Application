// /api/team: the customer's users and roles (SandMan /customer/admin users + access_control).
// Every signed-in user of the customer may read the list (names for technician, team and e-mail pickers);
// only the customer admin may change it. Changes sign the affected users out, as SandMan does.
import { readJson, sendJson } from './http-util.mjs'
import { validateNewPassword } from '../../../myorbix-db/lib/auth.js'
import {
  PAGES, ACTIONS, ADMIN_ROLE, listUsers, listRoles, validateUser, createUser, updateUser, setUserEnabled, setUserLocked,
  resetUserPassword, validateRole, createRole, updateRole, deleteRole, usersWithRole
} from '../../../myorbix-db/lib/team.js'
import { sendUserInvite, cancelUserInvite } from '../../../myorbix-db/lib/user-invite.js'
import { lastSignIns } from '../../../myorbix-db/lib/activity.js'

const ROUTE_RE = /^\/api\/team((?:\/(?:[a-z]+|\d{1,9})){0,3})$/

/** What a user who is not the admin may see of colleagues. */
const colleague = (u) => ({
  pkey: u.pkey, name: u.name, firstName: u.firstName, lastName: u.lastName, email: u.email, contactNo: u.contactNo,
  designation: u.designation, department: u.department, role: u.role, rolePkey: u.rolePkey, isAdmin: u.isAdmin, enabled: u.enabled
})

/** The last sign-in of each user, added for the admin. The list still opens when the activity log cannot be read. */
async function withLastSignIn (central, customerPkey, users) {
  try {
    const last = await lastSignIns(central, customerPkey)
    return { history: true, users: users.map((u) => ({ ...u, lastSignIn: last.get(u.pkey) ?? null })) }
  } catch { return { history: false, users } }
}

/** The team as one user may see it: everything for the admin, colleagues' contact details for others. */
export async function teamFor (central, access, me) {
  const [users, roles, mine] = await Promise.all([listUsers(central, me.customerPkey), listRoles(central, me.customerPkey), access.user(me)])
  const own = me.isAdmin ? await withLastSignIn(central, me.customerPkey, users) : null
  return {
    canManage: Boolean(me.isAdmin), history: Boolean(own?.history), me: mine, pages: PAGES, actions: ACTIONS, adminRole: ADMIN_ROLE,
    users: own ? own.users : users.filter((u) => u.enabled).map(colleague),
    roles: roles.map((r) => (me.isAdmin ? r : { pkey: r.pkey, name: r.name, pages: r.pages, actions: r.actions }))
  }
}

/**
 * @param {{ central, userSessions, access, log }} deps
 */
export function createTeamApi ({ central, userSessions, access, log, baseUrl, activity }) {
  /** One line in the activity log, by this customer admin. */
  const note = (req, me, action, userPkey, summary) => activity?.change(req, { by: { type: 'customer_user', pkey: me.userPkey }, customerPkey: me.customerPkey, action, userPkey, summary })
  const signOut = (userPkeys, reason = 'revoked') => {
    const set = new Set(userPkeys)
    userSessions.destroyWhere((u) => set.has(u.userPkey), reason)
    userPkeys.forEach((p) => access.forgetUser(p))
  }
  const ok = (res, body = { ok: true }) => sendJson(res, 200, body)
  /** The invite e-mail: the person chooses their own user name and password from it (24 hours, once). */
  const invite = (me, userPkey) => sendUserInvite(central, {
    userPkey, customerPkey: me.customerPkey, invitedBy: me.userPkey, inviterName: me.name || me.userName, baseUrl
  })

  const routes = {
    'POST /users': async (req, res, me) => {
      const u = validateUser(await readJson(req), { isNew: true })
      const pkey = await createUser(central, me.customerPkey, u, me.userName)
      await invite(me, pkey)
      log(`customer ${me.customerPkey} user ${pkey} invited by ${me.userName}`)
      note(req, me, 'user.invite', pkey, 'User added and invite sent')
      sendJson(res, 201, { pkey, invited: true })
    },
    'POST /users/:id/invite': async (req, res, me, [id]) => {
      await readJson(req)
      await invite(me, id)
      log(`customer ${me.customerPkey} user ${id} invite sent again by ${me.userName}`)
      note(req, me, 'user.invite', id, 'Invite sent again')
      ok(res)
    },
    'POST /users/:id/cancel': async (req, res, me, [id]) => {
      await readJson(req)
      await cancelUserInvite(central, me.customerPkey, id)
      log(`customer ${me.customerPkey} user ${id} invite cancelled by ${me.userName}`)
      note(req, me, 'user.cancel', id, 'Invite cancelled')
      ok(res)
    },
    'POST /users/:id': async (req, res, me, [id]) => {
      await updateUser(central, me.customerPkey, id, validateUser(await readJson(req), { isNew: false }), me.userName)
      signOut([id])
      log(`customer ${me.customerPkey} user ${id} changed by ${me.userName}`)
      note(req, me, 'user.update', id, 'User details or access changed')
      ok(res)
    },
    'POST /users/:id/active': async (req, res, me, [id]) => {
      const active = Boolean((await readJson(req)).active)
      await setUserEnabled(central, me.customerPkey, id, active, me.userName)
      if (!active) signOut([id], 'disabled')
      log(`customer ${me.customerPkey} user ${id} ${active ? 'enabled' : 'DISABLED'} by ${me.userName}`)
      note(req, me, 'user.active', id, active ? 'User enabled' : 'User disabled')
      ok(res)
    },
    'POST /users/:id/lock': async (req, res, me, [id]) => {
      const locked = Boolean((await readJson(req)).locked)
      await setUserLocked(central, me.customerPkey, id, locked, me.userName)
      if (locked) signOut([id])
      log(`customer ${me.customerPkey} user ${id} ${locked ? 'LOCKED' : 'unlocked'} by ${me.userName}`)
      note(req, me, 'user.lock', id, locked ? 'User locked' : 'User unlocked')
      ok(res)
    },
    'POST /users/:id/password': async (req, res, me, [id]) => {
      await resetUserPassword(central, me.customerPkey, id, validateNewPassword(await readJson(req)), me.userName)
      signOut([id])
      log(`customer ${me.customerPkey} user ${id} password reset by ${me.userName}`)
      note(req, me, 'user.password', id, 'Temporary password set')
      ok(res)
    },
    'POST /roles': async (req, res, me) => {
      const r = validateRole(await readJson(req))
      const pkey = await createRole(central, me.customerPkey, r, me.userName)
      log(`customer ${me.customerPkey} role "${r.name}" created by ${me.userName}`)
      note(req, me, 'role.create', null, `Role added: ${r.name}`)
      sendJson(res, 201, { pkey })
    },
    'POST /roles/:id': async (req, res, me, [id]) => {
      const r = validateRole(await readJson(req))
      await updateRole(central, me.customerPkey, id, r, me.userName)
      signOut(await usersWithRole(central, me.customerPkey, id))
      log(`customer ${me.customerPkey} role ${id} ("${r.name}") changed by ${me.userName}`)
      note(req, me, 'role.update', null, `Role changed: ${r.name}`)
      ok(res)
    },
    'POST /roles/:id/delete': async (req, res, me, [id]) => {
      await readJson(req)
      await deleteRole(central, me.customerPkey, id, me.userName)
      log(`customer ${me.customerPkey} role ${id} deleted by ${me.userName}`)
      note(req, me, 'role.delete', null, `Role ${id} deleted`)
      ok(res)
    }
  }

  /** Handles /api/team...; returns true when handled. */
  return async function handle (req, res, path, method, me) {
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (!me) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (m[1] === '' && method === 'GET') {
      ok(res, await teamFor(central, access, me))
      return true
    }
    const ids = []
    const sub = m[1].replace(/\/(\d+)/g, (x, d) => { ids.push(Number(d)); return '/:id' })
    const handler = routes[`${method} ${sub}`]
    if (!handler) { sendJson(res, 404, { error: 'Not found.' }); return true }
    if (!me.isAdmin) { sendJson(res, 403, { error: 'Only your company admin can change users and roles.' }); return true }
    if (me.mustChangePassword) { sendJson(res, 403, { error: 'Choose a new password first.' }); return true }
    await handler(req, res, me, ids)
    return true
  }
}
