// The register link from the approval e-mail, as SandMan's /register/<uuid>:
//   GET  /register/<code>   the form: company and contact from the invite, user name, password twice
//   POST /register/<code>   creates the customer, its database and its admin (myorbix-db/lib/register.js)
// No sign-in: the 43-character one-time code in the link is the key. It works once.
import { send, createRateLimit } from './http-util.mjs'
import { HEADERS, esc, pageHtml } from './invite-links.mjs'
import { AuthError } from '../../../myorbix-db/lib/auth.js'
import { findInviteForRegister, registerFromInvite } from '../../../myorbix-db/lib/register.js'
import { MIN_PASSWORD } from '../../../myorbix-db/lib/super-admin.js'

const ROUTE_RE = /^\/register\/([A-Za-z0-9_-]{43})$/
const LIMIT = { max: 20, windowMs: 10 * 60 * 1000 } // form posts per address
const MAX_FORM = 4 * 1024
export const FORM_CSS = '<style>label{display:block;font-weight:600;margin:14px 0 4px}' +
  'input{width:100%;box-sizing:border-box;min-height:40px;padding:0 10px;border:1px solid #C9CCC2;border-radius:6px;font:inherit}' +
  'input:focus{outline:2px solid #56761A;outline-offset:1px}.who{background:#F6F7F3;border-radius:6px;padding:10px 12px;margin:12px 0}' +
  '.err{color:#8A1F23;background:#FBEDEE;border-radius:6px;padding:8px 12px}small{color:#5B6067}button{margin-top:18px;width:100%}</style>'

/** Reads a small url-encoded form; anything else is refused. */
export function readForm (req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] ?? '')) {
      reject(new AuthError('Send the form from the page.'))
      req.resume()
      return
    }
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (c) => { body += c; if (body.length > MAX_FORM) { reject(new AuthError('The form is too large.')); req.destroy() } })
    req.on('end', () => resolve(Object.fromEntries(new URLSearchParams(body))))
    req.on('error', reject)
  })
}

function formPage (path, invite, { error = '', userName = '' } = {}) {
  return pageHtml('Set Up Your Account', FORM_CSS +
    `<h1>Set Up Your MyOrbix Account</h1><div class="who"><b>${esc(invite.company)}</b> - ${invite.full ? 'Full' : 'Lite'} version<br>` +
    `${esc(invite.fullName)}, ${esc(invite.email)}</div>` +
    (error ? `<p class="err" role="alert">${esc(error)}</p>` : '') +
    `<form method="post" action="${esc(path)}" autocomplete="off">` +
    `<label for="u">User Name</label><input id="u" name="userName" required minlength="3" maxlength="100" pattern="[A-Za-z0-9._\\-]+" value="${esc(userName)}" autocomplete="username">` +
    '<small>3-100 characters: letters, digits, . _ -</small>' +
    `<label for="p">Password</label><input id="p" name="password" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password">` +
    `<small>At least ${MIN_PASSWORD} characters.</small>` +
    `<label for="c">Confirm Password</label><input id="c" name="confirm" type="password" required minlength="${MIN_PASSWORD}" maxlength="200" autocomplete="new-password">` +
    '<button type="submit">Create My Account</button></form>')
}

const donePage = (r) => pageHtml('Account Ready',
  `<h1>Your MyOrbix Account Is Ready</h1><p>${esc(r.company)} is set up. Sign in with the user name <b>${esc(r.userName)}</b> and the password you chose.</p>` +
  '<p><a href="/home">Go to sign in</a></p>')

const badPage = (message) => pageHtml('Set Up Your Account', `<div class="bad"><h1>${esc(message)}</h1>` +
  '<p>If you need help, write to <a href="mailto:info@myorbix.ai">info@myorbix.ai</a>.</p></div>')

/** @param {{ cfg, central, customerPools, schemaSql, log }} deps */
export function createRegisterPage (deps) {
  const limit = createRateLimit(LIMIT)

  /** Returns true when handled. */
  return async function handle (req, res, path, method) {
    if (!path.startsWith('/register/')) return false
    const m = ROUTE_RE.exec(path)
    let invite
    try {
      if (!m) throw new AuthError('This link is not valid, or the account was already set up.')
      invite = await findInviteForRegister(deps.central, m[1])
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 404, badPage(err.message), HEADERS)
      return true
    }
    if (method === 'GET' || method === 'HEAD') { send(res, 200, formPage(path, invite), HEADERS); return true }
    if (method !== 'POST') { send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' }); return true }
    if (!limit(`register:${req.socket.remoteAddress}`)) { send(res, 429, badPage('Too many tries. Wait a few minutes and try again.'), HEADERS); return true }
    let form = {}
    try {
      form = await readForm(req)
      const r = await registerFromInvite(deps, m[1], form)
      deps.log(`customer "${r.company}" (pkey ${r.customerPkey}) registered from invite ${invite.reference}; admin ${r.userName}`)
      send(res, 200, donePage(r), HEADERS)
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 400, formPage(path, invite, { error: err.message, userName: form.userName ?? '' }), HEADERS)
    }
    return true
  }
}
