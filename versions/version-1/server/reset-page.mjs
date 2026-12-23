// The link in a password reset e-mail (sent by MPM from the super admin console):
//   GET  /reset/<code>   the form: new password twice
//   POST /reset/<code>   saves it (myorbix-db/lib/password-reset.js), unlocks the account, ends the person's sessions
// No sign-in: the 43-character one-time code is the key. It works once, for 24 hours.
import { send, createRateLimit } from './http-util.mjs'
import { HEADERS, esc, pageHtml } from './invite-links.mjs'
import { readForm, FORM_CSS } from './register-page.mjs'
import { AuthError } from '../../../myorbix-db/lib/auth.js'
import { findPasswordReset, acceptPasswordReset } from '../../../myorbix-db/lib/password-reset.js'
import { MIN_PASSWORD } from '../../../myorbix-db/lib/super-admin.js'

const ROUTE_RE = /^\/reset\/([A-Za-z0-9_-]{43})$/
const LIMIT = { max: 20, windowMs: 10 * 60 * 1000 } // form posts per address

function formPage (path, r, error = '') {
  return pageHtml('Choose A New Password', FORM_CSS +
    '<h1>Choose A New Password</h1>' +
    `<div class="who"><b>${esc(r.company)}</b><br>${esc(r.name)} - user name <b>${esc(r.userName)}</b></div>` +
    (error ? `<p class="err" role="alert">${esc(error)}</p>` : '') +
    `<form method="post" action="${esc(path)}" autocomplete="off">` +
    `<input type="text" name="u" value="${esc(r.userName)}" autocomplete="username" hidden>` +
    `<label for="p">New Password</label><input id="p" name="password" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password">` +
    `<small>At least ${MIN_PASSWORD} characters.</small>` +
    `<label for="c">Confirm Password</label><input id="c" name="confirm" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password">` +
    '<button type="submit">Save New Password</button></form>')
}

const donePage = (r) => pageHtml('Password Changed',
  `<h1>Your Password Is Changed</h1><p>Sign in to ${esc(r.company)} with the user name <b>${esc(r.userName)}</b> and your new password.</p>` +
  '<p><a href="/home">Go to sign in</a></p>')

const badPage = (message) => pageHtml('Choose A New Password', `<div class="bad"><h1>${esc(message)}</h1>` +
  '<p>Ask your company admin or MPM for a new link.</p></div>')

/** @param {{ central, userSessions, access, log }} deps */
export function createResetPage ({ central, userSessions, access, log, activity }) {
  const limit = createRateLimit(LIMIT)

  /** Returns true when handled. */
  return async function handle (req, res, path, method) {
    if (!path.startsWith('/reset/')) return false
    const m = ROUTE_RE.exec(path)
    let r
    try {
      if (!m) throw new AuthError('This link is not valid, has expired, or was already used.')
      r = await findPasswordReset(central, m[1])
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 404, badPage(err.message), HEADERS)
      return true
    }
    if (method === 'GET' || method === 'HEAD') { send(res, 200, formPage(path, r), HEADERS); return true }
    if (method !== 'POST') { send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' }); return true }
    if (!limit(`reset:${req.socket.remoteAddress}`)) { send(res, 429, badPage('Too many tries. Wait a few minutes and try again.'), HEADERS); return true }
    try {
      const done = await acceptPasswordReset(central, m[1], await readForm(req))
      userSessions.destroyWhere((u) => u.userPkey === done.userPkey, 'revoked')
      activity?.change(req, { by: { type: 'customer_user', pkey: done.userPkey }, customerPkey: r.customerPkey, action: 'user.password', userPkey: done.userPkey, summary: 'New password chosen from a reset link' })
      access.forgetUser(done.userPkey)
      log(`customer ${r.customerPkey} user ${done.userPkey} chose a new password from a reset link`)
      send(res, 200, donePage(done), HEADERS)
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 400, formPage(path, r, err.message), HEADERS)
    }
    return true
  }
}
