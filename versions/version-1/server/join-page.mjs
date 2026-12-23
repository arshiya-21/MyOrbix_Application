// The link in a new user's invite e-mail:
//   GET  /join/<code>   the form: company, name and e-mail set by the admin; the person picks a user name and password
//   POST /join/<code>   saves them (myorbix-db/lib/user-invite.js); the link then stops working
// No sign-in: the 43-character one-time code is the key. It works once, for 24 hours.
import { send, createRateLimit } from './http-util.mjs'
import { HEADERS, esc, pageHtml } from './invite-links.mjs'
import { readForm, FORM_CSS } from './register-page.mjs'
import { AuthError } from '../../../myorbix-db/lib/auth.js'
import { findUserInvite, acceptUserInvite } from '../../../myorbix-db/lib/user-invite.js'
import { MIN_PASSWORD } from '../../../myorbix-db/lib/super-admin.js'

const ROUTE_RE = /^\/join\/([A-Za-z0-9_-]{43})$/
const LIMIT = { max: 20, windowMs: 10 * 60 * 1000 } // form posts per address

function formPage (path, invite, { error = '', userName = '' } = {}) {
  const name = `${invite.firstName} ${invite.lastName}`.trim()
  return pageHtml('Join MyOrbix', FORM_CSS +
    '<h1>Set Up Your MyOrbix Login</h1>' +
    `<div class="who"><b>${esc(invite.company)}</b><br>${esc(name)}, ${esc(invite.email)}</div>` +
    (error ? `<p class="err" role="alert">${esc(error)}</p>` : '') +
    `<form method="post" action="${esc(path)}" autocomplete="off">` +
    `<label for="u">User Name</label><input id="u" name="userName" required minlength="3" maxlength="100" pattern="[A-Za-z0-9._\\-]+" value="${esc(userName)}" autocomplete="username">` +
    '<small>3-100 characters: letters, digits, . _ -</small>' +
    `<label for="p">Password</label><input id="p" name="password" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password">` +
    `<small>At least ${MIN_PASSWORD} characters.</small>` +
    `<label for="c">Confirm Password</label><input id="c" name="confirm" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password">` +
    '<button type="submit">Save And Continue</button></form>')
}

const donePage = (r) => pageHtml('You Are All Set',
  `<h1>You Are All Set</h1><p>Your login for ${esc(r.company)} is ready. Sign in with the user name <b>${esc(r.userName)}</b> and the password you chose.</p>` +
  '<p><a href="/home">Go to sign in</a></p>')

const badPage = (message) => pageHtml('Join MyOrbix', `<div class="bad"><h1>${esc(message)}</h1>` +
  '<p>Ask your company admin to send the invite again.</p></div>')

/** @param {{ central, log }} deps */
export function createJoinPage ({ central, log, activity }) {
  const limit = createRateLimit(LIMIT)

  /** Returns true when handled. */
  return async function handle (req, res, path, method) {
    if (!path.startsWith('/join/')) return false
    const m = ROUTE_RE.exec(path)
    let invite
    try {
      if (!m) throw new AuthError('This link is not valid, has expired, or was already used.')
      invite = await findUserInvite(central, m[1])
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 404, badPage(err.message), HEADERS)
      return true
    }
    if (method === 'GET' || method === 'HEAD') { send(res, 200, formPage(path, invite), HEADERS); return true }
    if (method !== 'POST') { send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' }); return true }
    if (!limit(`join:${req.socket.remoteAddress}`)) { send(res, 429, badPage('Too many tries. Wait a few minutes and try again.'), HEADERS); return true }
    let form = {}
    try {
      form = await readForm(req)
      const r = await acceptUserInvite(central, m[1], form)
      log(`customer ${invite.customerPkey} user ${invite.userPkey} joined as ${r.userName}`)
      activity?.change(req, { by: { type: 'customer_user', pkey: invite.userPkey }, customerPkey: invite.customerPkey, action: 'user.join', userPkey: invite.userPkey, summary: `Joined from the invite as ${r.userName}` })
      send(res, 200, donePage(r), HEADERS)
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 400, formPage(path, invite, { error: err.message, userName: form.userName ?? '' }), HEADERS)
    }
    return true
  }
}
