// CORS: only the listed web addresses may call this server from a browser (as SandMan CleanCorsFilter).
//   orbix.properties:  orbix.cors.allowed_origins=https://myorbix.ai,http://192.168.1.11:8000
// A request with an Origin that is not listed gets 403. A request without Origin (typing the address,
// a normal page load or link) is not a cross-site call and goes on. The server's own addresses are always allowed.
const METHODS = 'GET, POST, HEAD, OPTIONS'
const HEADERS = 'Content-Type, X-Requested-With, Accept, Origin'
const MAX_AGE = '3600'

/** "a, b/ ,c" -> lower-case origins without a trailing slash. */
export function parseOrigins (text) {
  return String(text ?? '').split(',').map((o) => o.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean)
}

/** @param {{ allowed: string[] }} opts  Returns (req, res) => true when the request was answered here. */
export function createCors ({ allowed }) {
  const ok = new Set(allowed.map((o) => String(o).replace(/\/+$/, '').toLowerCase()))
  return function cors (req, res) {
    const origin = String(req.headers.origin ?? '').trim()
    if (!origin) return false
    const o = origin.replace(/\/+$/, '')
    if (!ok.has(o.toLowerCase())) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', Vary: 'Origin' })
      res.end('CORS origin not allowed')
      return true
    }
    res.setHeader('Access-Control-Allow-Origin', o)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Access-Control-Allow-Methods', METHODS)
    res.setHeader('Access-Control-Allow-Headers', HEADERS)
    res.setHeader('Access-Control-Max-Age', MAX_AGE)
    res.setHeader('Vary', 'Origin')
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return true }
    return false
  }
}
