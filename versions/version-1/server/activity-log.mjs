// The activity log, as SandMan master's login details and user track pages (myorbix-db/lib/activity.js).
// Writing it never breaks a sign-in, a sign-out or a change: a failed write is only noted in the server log.
//   POST /api/activity   {module, page}   the signed-in user opened a module from the side menu
import { readJson, sendJson, createRateLimit } from './http-util.mjs'
import { clientIp } from './client-ip.mjs'
import {
  startSession, endSession, endAllOpenSessions, recordLogin, recordPage, recordChange
} from '../../../myorbix-db/lib/activity.js'

const PAGE_LIMIT = { max: 120, windowMs: 60 * 1000 } // page beacons per user per minute
const ip = clientIp
const agent = (req) => req.headers['user-agent'] ?? null

/** @param {{ central, log, idleMs }} deps */
export function createActivityLog ({ central, log, idleMs }) {
  const safe = (what, p) => p.catch((err) => log(`activity log: ${what} not saved - ${err.message}`))
  const pageLimit = createRateLimit(PAGE_LIMIT)
  const SAVE_REPEAT_MS = 5 * 60 * 1000 // 24 Dec: see saved()
  const recent = new Map()

  return Object.freeze({
    /** For createSessionStore({ onEnd }). */
    onEnd (data, reason) { if (data?.activityId) safe('sign-out', endSession(central, data.activityId, reason)) },

    /** Close sessions left open by the last run (the server keeps sessions in memory). */
    startup () { return safe('startup', endAllOpenSessions(central)) },

    /** After a sign-in: the session row and the sign-in row; returns the session row id (or null). */
    async signedIn (req, sid, user) {
      try {
        const sessionId = await startSession(central, {
          sid, userPkey: user.userPkey, customerPkey: user.customerPkey, ip: ip(req), userAgent: agent(req), idleMs
        })
        await recordLogin(central, {
          userName: user.userName, user, result: 'success', sessionId, ip: ip(req), userAgent: agent(req)
        })
        return sessionId
      } catch (err) {
        log(`activity log: sign-in not saved - ${err.message}`)
        return null
      }
    },

    /** A refused sign-in (AuthError from signInUser, with .result and .user). */
    refused (req, userName, err) {
      safe('refused sign-in', (async () => {
        await recordLogin(central, { userName, user: err.user, result: err.result, ip: ip(req), userAgent: agent(req) })
        if (err.lockedNow && err.user) {
          await recordChange(central, {
            by: { type: 'customer_user', pkey: err.user.userPkey }, customerPkey: err.user.customerPkey, action: 'user.locked',
            entityType: 'user', entityId: err.user.userPkey, summary: 'Account locked after 5 wrong passwords', ip: ip(req)
          })
        }
      })())
    },

    /** A change by a customer admin (me) or MPM (admin): one line a person can read. */
    change (req, { by, customerPkey, action, userPkey = null, summary }) {
      if (req) req.activityNoted = true // 24 Dec: the catch-all in the server then adds no second row
      safe(action, (async () => {
        let who = ''
        if (userPkey) {
          const [[u]] = await central.query('SELECT first_name, last_name, user_name FROM users WHERE pkey = ?', [userPkey])
          who = (u && ([u.first_name, u.last_name].filter(Boolean).join(' ') || u.user_name)) || `user ${userPkey}`
        }
        await recordChange(central, {
          by, customerPkey, action, entityType: userPkey ? 'user' : null, entityId: userPkey,
          summary: who ? `${summary}: ${who}` : summary, ip: req ? ip(req) : null
        })
      })())
    },

    /** 24 Dec: any other save (store, loops, company, videos …). The same save by the same person within
     *  SAVE_REPEAT_MS is one row, so autosaves do not fill the table. */
    saved (req, { by, customerPkey, action, summary, repeatKey = '' }) {
      if (req) req.activityNoted = true
      const key = `${by.type}:${by.pkey}:${customerPkey}:${action}:${repeatKey || summary}`
      const now = Date.now(), last = recent.get(key)
      if (last && now - last < SAVE_REPEAT_MS) return
      recent.set(key, now)
      if (recent.size > 5000) for (const [k, t] of recent) if (now - t > SAVE_REPEAT_MS) recent.delete(k)
      safe(action, recordChange(central, { by, customerPkey, action, summary, ip: req ? ip(req) : null }))
    },

    /** POST /api/activity from the app's side menu. Returns true when handled. */
    async handlePage (req, res, path, method, user) {
      if (path !== '/api/activity' || method !== 'POST') return false
      if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
      const body = await readJson(req)
      if (pageLimit(`page:${user.userPkey}`)) {
        await safe('page', recordPage(central, {
          sessionId: user.activityId, userPkey: user.userPkey, customerPkey: user.customerPkey, module: body.module, page: body.page
        }))
      }
      res.writeHead(204); res.end()
      return true
    }
  })
}
