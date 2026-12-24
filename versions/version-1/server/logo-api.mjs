// Customer logo: upload, show and remove. Used by the super admin console (/mosa/api/customers/<pkey>/logo)
// and by the signed-in customer (/api/logo: everyone may see it; only the super admin may change it).
import { readFileBody, readJson, send, sendJson } from './http-util.mjs'
import { MAX_LOGO_BYTES, saveLogo, removeLogo, getLogo } from '../../../myorbix-db/lib/logo.js'

const TOO_LARGE = 'The logo is larger than 1 MB.'

/** Sends the stored image; SVG is locked down so it can never run anything even if opened directly. */
export function sendLogoImage (res, logo) {
  if (!logo) return send(res, 404, 'No logo', { 'Content-Type': 'text/plain; charset=utf-8' })
  send(res, 200, logo.data, {
    'Content-Type': logo.contentType,
    'Content-Length': logo.data.length,
    'Cache-Control': 'private, max-age=86400', // the URL carries ?v=<version>, so a new logo is a new URL
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'Content-Disposition': 'inline; filename="logo"',
    'Cross-Origin-Resource-Policy': 'same-origin'
  })
}

/**
 * @param {{ central, access, log }} deps
 */
export function createLogoApi ({ central, access, log }) {
  async function upload (req, customerPkey, actor) {
    const buf = await readFileBody(req, MAX_LOGO_BYTES, TOO_LARGE)
    const type = await saveLogo(central, customerPkey, buf, req.headers['x-file-name'], actor)
    access.forget(customerPkey)
    log(`customer ${customerPkey} logo uploaded (${type}, ${buf.length} bytes) by ${actor}`)
  }
  async function remove (req, customerPkey, actor) {
    await readJson(req) // JSON only, so a form on another site cannot remove it
    await removeLogo(central, customerPkey, actor)
    access.forget(customerPkey)
    log(`customer ${customerPkey} logo removed by ${actor}`)
  }

  /** /mosa/api/customers/<pkey>/logo... routes, in mosa-api's "METHOD /sub" form. */
  const consoleRoutes = {
    'GET /logo': async (req, res, pkey) => sendLogoImage(res, await getLogo(central, pkey)),
    'POST /logo': async (req, res, pkey, admin) => { await upload(req, pkey, admin.userName); sendJson(res, 200, { ok: true }) },
    'POST /logo/remove': async (req, res, pkey, admin) => { await remove(req, pkey, admin.userName); sendJson(res, 200, { ok: true }) }
  }

  /** /api/logo for a signed-in customer user: GET shows the logo; changing it is refused (super admin only). Returns true when handled. */
  async function forUser (req, res, path, method, user) {
    if (path !== '/api/logo' && path !== '/api/logo/remove') return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (path === '/api/logo' && (method === 'GET' || method === 'HEAD')) {
      sendLogoImage(res, await getLogo(central, user.customerPkey))
      return true
    }
    // 24 Dec: only MPM changes the logo, in the super admin console (POST /mosa/api/customers/:id/logo); users only see it
    if (method !== 'POST') { sendJson(res, 405, { error: 'Method not allowed.' }); return true }
    sendJson(res, 403, { error: 'The company logo is set by MPM. Contact MPM to change it.' })
    return true
  }

  return Object.freeze({ consoleRoutes, forUser })
}
