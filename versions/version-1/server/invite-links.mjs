// The approve / reject links in the invite e-mail to MPM, as SandMan's /api/su/invite/<uuid>/approve_full | approve | reject:
//   GET  /api/invite/<code>/<approve_full|approve_lite|reject>   opens a small page that sends the POST below at once
//   POST /api/invite/<code>/<action>                             does it (once) and shows the result
// No sign-in, as SandMan. The GET itself changes nothing, so a mail scanner that only fetches links cannot approve;
// a person clicking the link sees the result straight away. The one-time code is 43 random characters.
import { send, createRateLimit } from './http-util.mjs'
import { actOnInvite, INVITE_ACTIONS } from '../../../myorbix-db/lib/invite-mail.js'
import { AuthError } from '../../../myorbix-db/lib/auth.js'

const ROUTE_RE = /^\/api\/invite\/([A-Za-z0-9_-]{43})\/(approve_full|approve_lite|reject)$/
const LIMIT = { max: 30, windowMs: 10 * 60 * 1000 } // per address
// Referrer-Policy same-origin (24 Dec, was no-referrer): the token in the address still never goes to another site, and the
// form's POST carries this server's Origin; with no-referrer browsers send 'Origin: null' and CORS refused it (403).
export const HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow', 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; img-src 'self'"
})

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export function pageHtml (title, inner) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    `<meta name="robots" content="noindex"><title>${esc(title)} - MyOrbix</title><link rel="icon" href="/assets/ox-inf.svg" type="image/svg+xml">` +
    '<style>body{margin:0;background:#F6F7F3;color:#141414;font:15px/1.55 Frutiger,Inter,system-ui,"Segoe UI",sans-serif}' +
    '.c{max-width:520px;margin:12vh auto 0;background:#fff;border:1px solid #E2E2DC;border-radius:10px;padding:28px 30px}' +
    'img{width:44px;height:auto;display:block;margin:0 0 14px}h1{font-size:20px;margin:0 0 8px}p{margin:0 0 10px;color:#3A3F45}' +
    'button{min-height:40px;padding:0 20px;border-radius:6px;border:1px solid #56761A;background:#56761A;color:#fff;font:inherit;font-weight:600;cursor:pointer}' +
    '.bad h1{color:#8A1F23}a{color:#3F5A0E}</style></head>' +
    `<body><main class="c"><img src="/assets/ox-inf.svg" alt="MyOrbix">${inner}</main></body></html>`
}

/** The GET page: a form that posts itself (JS), with a button when scripts are off. */
function confirmPage (path, action) {
  const label = INVITE_ACTIONS[action].label
  return pageHtml('Invite request', `<form method="post" action="${esc(path)}" id="f"><h1>Invite request</h1>` +
    `<p>Working on it: ${esc(label)}…</p><noscript><p>Press the button to ${esc(label)}.</p>` +
    `<button type="submit">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</button></noscript></form>` +
    '<script>document.getElementById("f").submit()</script>')
}

function resultPage (r) {
  const who = r.company || r.name || 'The request'
  const mail = r.mailQueued
    ? `An e-mail to ${esc(r.name || 'the person')} is on its way to tell them${r.status === 'approved' ? ', with the link to set up their account' : ''}.`
    : 'The request has no e-mail address, so no e-mail was queued.'
  const head = r.status === 'approved'
    ? `Request has been approved (${r.full ? 'Full' : 'Lite'} version).`
    : 'Request has been rejected.'
  return pageHtml('Invite request', `<h1>${esc(head)}</h1><p>${esc(who)}.</p><p>${mail}</p>`)
}

/**
 * @param {{ central, log, baseUrl?: string }} deps  baseUrl: the site address, for the register link sent with an approval
 */
export function createInviteLinks ({ central, log, baseUrl = null }) {
  const limit = createRateLimit(LIMIT)

  /** Returns true when handled. */
  return async function handle (req, res, path, method) {
    if (!path.startsWith('/api/invite/')) return false
    const m = ROUTE_RE.exec(path)
    if (!m) { send(res, 404, pageHtml('Link not valid', '<div class="bad"><h1>This link is not valid.</h1></div>'), HEADERS); return true }
    const [, token, action] = m
    if (method === 'GET' || method === 'HEAD') { send(res, 200, confirmPage(path, action), HEADERS); return true }
    if (method !== 'POST') { send(res, 405, 'Method not allowed', { 'Content-Type': 'text/plain; charset=utf-8' }); return true }
    // only the click (POST) counts; opening the page does not. Behind a proxy, key this on the client address it passes on.
    if (!limit(`invite:${req.socket.remoteAddress}`)) {
      send(res, 429, pageHtml('Too many tries', '<div class="bad"><h1>Too many tries.</h1><p>Wait a few minutes and try again.</p></div>'), HEADERS)
      return true
    }
    req.resume() // the form sends no fields
    try {
      const r = await actOnInvite(central, token, action, baseUrl)
      log(`invite request ${r.pkey} ${r.status}${r.status === 'approved' ? (r.full ? ' (Full)' : ' (Lite)') : ''} through the e-mail link`)
      send(res, 200, resultPage(r), HEADERS)
    } catch (err) {
      if (!(err instanceof AuthError)) throw err
      send(res, 409, pageHtml('Invite request', `<div class="bad"><h1>${esc(err.message)}</h1></div>`), HEADERS)
    }
    return true
  }
}
