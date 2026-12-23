// GET /api/symbols/<type>.svg: an equipment drawing from the central database (orbix_dev.equipment_symbol).
// The drawings are the same generic library pictures for every customer, so no sign-in is needed (QR phone
// pages use them too). They are served as images only: a strict content-security policy blocks any script.
import { send } from './http-util.mjs'
import { getSymbol } from '../../../myorbix-db/lib/equipment-symbols.js'

const ROUTE_RE = /^\/api\/symbols\/([A-Za-z0-9_-]{1,80})\.svg$/
const MAX_AGE_S = 24 * 60 * 60
const SVG_HEADERS = {
  'Content-Type': 'image/svg+xml; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
  'Cache-Control': `public, max-age=${MAX_AGE_S}`
}

/** @param {{ central, log }} deps */
export function createSymbolsApi ({ central, log }) {
  return async function symbolsApi (req, res, path, method) {
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (method !== 'GET' && method !== 'HEAD') { send(res, 405, 'Method not allowed'); return true }
    try {
      const sym = await getSymbol(central, m[1])
      if (!sym) { send(res, 404, 'No such equipment symbol.', { 'Content-Type': 'text/plain; charset=utf-8' }); return true }
      const etag = `"${m[1]}-${sym.updatedOn.getTime()}"`
      if (req.headers['if-none-match'] === etag) { send(res, 304, '', { ...SVG_HEADERS, ETag: etag }); return true }
      send(res, 200, method === 'HEAD' ? '' : sym.svg, { ...SVG_HEADERS, ETag: etag })
    } catch (err) {
      log(`equipment symbol ${m[1]}: ${err.message}`)
      send(res, 500, 'The equipment picture could not be read.', { 'Content-Type': 'text/plain; charset=utf-8' })
    }
    return true
  }
}
