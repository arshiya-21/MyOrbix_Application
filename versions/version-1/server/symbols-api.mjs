// GET /api/symbols/<type>.svg: an equipment drawing from the central database (orbix_dev.equipment_symbol).
// The drawings are the same generic library pictures for every customer, so no sign-in is needed (QR phone
// pages use them too). They are served as images only: a strict content-security policy blocks any script.
import { send } from './http-util.mjs'
import { getSymbol, getThumb } from '../../../myorbix-db/lib/equipment-symbols.js'

// <key>.still.svg (24 Dec): the same drawing standing still, for lists of small pictures (Equipment library). 29 of the
// 120 drawings move (CSS animations); a page of 100 moving thumbnails drew at about 4 frames a second, so pictures
// appeared slowly and the page stuttered. Same still look as the Studio's (SMLIB_STOP in studio.html).
const ROUTE_RE = /^\/api\/symbols\/([A-Za-z0-9_-]{1,80})(\.still)?\.svg$/
const STILL_CSS = '<style>*,*::before,*::after{animation:none!important;transition:none!important;filter:none!important}.eqa-fall,.eqa-pour,.eqa-steam,.eqa-dump{display:none}.eq .led{fill:#5d6873!important}.eq .halo,.eq .wave,.eq .pk,.eq .pkv{opacity:0!important}.eq .scan{display:none}</style>'
// 24 Dec (2): no filter effects (blur, glow, shadows) either: 111 drawings use them and the browser took ~2 s to draw a
// page of them; at thumbnail size they look the same without
const still = (svg) => svg.replace(/class="eqa(?=[\s"])/g, 'class="eqa stopped').replace(/(<svg[^>]*>)/, '$1' + STILL_CSS)
const MAX_AGE_S = 24 * 60 * 60
const SVG_HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
  'Cache-Control': `public, max-age=${MAX_AGE_S}`
}

/* <key>.thumb.png (24 Dec): the drawing's small list picture, made once in the super admin's browser (see getThumb). 404 while
   there is none for the drawing as it is now: the console then draws the SVG and sends a new one. */
const THUMB_ROUTE_RE = /^\/api\/symbols\/([A-Za-z0-9_-]{1,80})\.thumb\.png$/

/** @param {{ central, log }} deps */
export function createSymbolsApi ({ central, log }) {
  async function thumb (req, res, key, method) {
    if (method !== 'GET' && method !== 'HEAD') { send(res, 405, 'Method not allowed'); return true }
    try {
      const t = await getThumb(central, key)
      if (!t || !t.fresh) { send(res, 404, 'No list picture yet.', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); return true }
      const etag = `"${key}-${t.version}-thumb"`
      const headers = { 'Content-Type': 'image/png', 'Cache-Control': `public, max-age=${MAX_AGE_S}`, ETag: etag }
      if (req.headers['if-none-match'] === etag) { send(res, 304, '', headers); return true }
      send(res, 200, method === 'HEAD' ? '' : t.png, headers)
    } catch (err) {
      log(`equipment list picture ${key}: ${err.message}`)
      send(res, 500, 'The equipment picture could not be read.', { 'Content-Type': 'text/plain; charset=utf-8' })
    }
    return true
  }

  return async function symbolsApi (req, res, path, method) {
    const tm = THUMB_ROUTE_RE.exec(path)
    if (tm) return thumb(req, res, tm[1], method)
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (method !== 'GET' && method !== 'HEAD') { send(res, 405, 'Method not allowed'); return true }
    try {
      const sym = await getSymbol(central, m[1])
      if (!sym) { send(res, 404, 'No such equipment symbol.', { 'Content-Type': 'text/plain; charset=utf-8' }); return true }
      const etag = `"${m[1]}-${sym.updatedOn.getTime()}${m[2] ? '-still' : ''}"`
      if (req.headers['if-none-match'] === etag) { send(res, 304, '', { ...SVG_HEADERS, ETag: etag }); return true }
      send(res, 200, method === 'HEAD' ? '' : m[2] ? still(sym.svg) : sym.svg, { ...SVG_HEADERS, ETag: etag })
    } catch (err) {
      log(`equipment symbol ${m[1]}: ${err.message}`)
      send(res, 500, 'The equipment picture could not be read.', { 'Content-Type': 'text/plain; charset=utf-8' })
    }
    return true
  }
}
