// Super admin: a customer's users (not the admin, who has the Customer Admin tab). The same rules as the customer
// admin's /api/team (lib/team.js), always inside the customer in the address. Passwords only by e-mail link.
//   GET  /mosa/api/customers/<c>/team                 users, roles, pages
//   POST /mosa/api/customers/<c>/users                add (invite e-mail)
//   POST /mosa/api/customers/<c>/users/<u>            details, role, pages
//   POST /mosa/api/customers/<c>/users/<u>/active | lock | invite | cancel | reset
//   GET  /mosa/api/customers/<c>/activity?from=YYYY-MM-DD&to=YYYY-MM-DD[&user=<u>][&nonAdmin=1]   sign-ins, pages, changes
import { readJson, sendJson } from './http-util.mjs'
import {
  PAGES, ACTIONS, ADMIN_ROLE, listUsers, listRoles, validateUser, createUser, updateUser, setUserEnabled, setUserLocked
} from '../../../myorbix-db/lib/team.js'
import { sendUserInvite, cancelUserInvite } from '../../../myorbix-db/lib/user-invite.js'
import { sendPasswordReset } from '../../../myorbix-db/lib/password-reset.js'
import { validateActivityFilter, listActivity } from '../../../myorbix-db/lib/activity.js'
import { showIp } from './client-ip.mjs'

/** Rows saved as ::1 / 127.0.0.1 before the log stored this computer's own address. */
const withIp = (rows) => rows.map((r) => (r.ip ? { ...r, ip: showIp(r.ip) } : r))

/** @param {{ central, userSessions, access, log, baseUrl }} deps  Returns routes for mosa-api's customerRoutes. */
export function mosaTeamRoutes ({ central, userSessions, access, log, baseUrl, activity }) {
  /** One line in the activity log, by MPM. */
  const note = (req, pkey, admin, action, userPkey, summary) => activity?.change(req, { by: { type: 'super_admin', pkey: admin.pkey }, customerPkey: pkey, action, userPkey, summary })
  const ok = (res, body = { ok: true }) => sendJson(res, 200, body)
  const signOut = (userPkey, reason = 'revoked') => { userSessions.destroyWhere((u) => u.userPkey === userPkey, reason); access.forgetUser(userPkey) }
  const invite = (pkey, admin, userPkey) => sendUserInvite(central, {
    userPkey, customerPkey: pkey, invitedBy: admin.pkey ?? null, byType: 'super_admin', inviterName: 'MPM', baseUrl
  })
  const flag = async (req, name) => Boolean((await readJson(req))[name])

  return {
    'GET /activity': async (req, res, pkey) => {
      const f = validateActivityFilter(Object.fromEntries(new URL(req.url, 'http://localhost').searchParams))
      const a = await listActivity(central, pkey, f)
      ok(res, { ...a, logins: withIp(a.logins), changes: withIp(a.changes) })
    },
    'GET /team': async (req, res, pkey) => {
      const [users, roles] = await Promise.all([listUsers(central, pkey), listRoles(central, pkey)])
      ok(res, { users, roles, pages: PAGES, actions: ACTIONS, adminRole: ADMIN_ROLE })
    },
    'POST /users': async (req, res, pkey, admin) => {
      const u = validateUser(await readJson(req), { isNew: true })
      const userPkey = await createUser(central, pkey, u, admin.userName)
      await invite(pkey, admin, userPkey)
      log(`customer ${pkey} user ${userPkey} invited by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.invite', userPkey, 'User added and invite sent')
      sendJson(res, 201, { pkey: userPkey, invited: true })
    },
    'POST /users/:id': async (req, res, pkey, admin, [id]) => {
      await updateUser(central, pkey, id, validateUser(await readJson(req), { isNew: false }), admin.userName)
      signOut(id)
      log(`customer ${pkey} user ${id} changed by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.update', id, 'User details or access changed')
      ok(res)
    },
    'POST /users/:id/active': async (req, res, pkey, admin, [id]) => {
      const active = await flag(req, 'active')
      await setUserEnabled(central, pkey, id, active, admin.userName)
      if (!active) signOut(id, 'disabled')
      log(`customer ${pkey} user ${id} ${active ? 'enabled' : 'DISABLED'} by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.active', id, active ? 'User enabled' : 'User disabled')
      ok(res)
    },
    'POST /users/:id/lock': async (req, res, pkey, admin, [id]) => {
      const locked = await flag(req, 'locked')
      await setUserLocked(central, pkey, id, locked, admin.userName)
      if (locked) signOut(id)
      log(`customer ${pkey} user ${id} ${locked ? 'LOCKED' : 'unlocked'} by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.lock', id, locked ? 'User locked' : 'User unlocked')
      ok(res)
    },
    'POST /users/:id/invite': async (req, res, pkey, admin, [id]) => {
      await readJson(req)
      await invite(pkey, admin, id)
      log(`customer ${pkey} user ${id} invite sent again by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.invite', id, 'Invite sent again')
      ok(res)
    },
    'POST /users/:id/cancel': async (req, res, pkey, admin, [id]) => {
      await readJson(req)
      await cancelUserInvite(central, pkey, id)
      log(`customer ${pkey} user ${id} invite cancelled by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.cancel', id, 'Invite cancelled')
      ok(res)
    },
    'POST /users/:id/reset': async (req, res, pkey, admin, [id]) => {
      await readJson(req)
      const r = await sendPasswordReset(central, { userPkey: id, customerPkey: pkey, sentBy: admin.pkey ?? null, baseUrl })
      log(`customer ${pkey} user ${id} password reset link sent by super admin ${admin.userName}`)
      note(req, pkey, admin, 'user.password', id, 'Password reset link sent')
      ok(res, { ok: true, email: r.email })
    }
  }
}
