// Small HTTP helpers: cookies, JSON bodies, safe static paths, a login rate limit.
import { normalize, join, sep } from 'node:path'
import { brotliCompress, gzip, constants as Z } from 'node:zlib'
import { promisify } from 'node:util'

const brotli = promisify(brotliCompress)
const gzipAsync = promisify(gzip)
/** Text worth compressing: pages, scripts, styles, JSON, SVG. */
export const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml)|image\/svg\+xml)/i
export const MIN_COMPRESS_BYTES = 1024

/** 'br', 'gzip' or null, from the browser's Accept-Encoding. */
export function pickEncoding (req) {
  const a = String(req?.headers?.['accept-encoding'] ?? '')
  return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : null
}

/** Compresses off the main thread. `strong` for files kept in memory (compressed once), fast for answers made per request. */
export function compress (buf, encoding, strong = false) {
  return encoding === 'br'
    ? brotli(buf, { params: { [Z.BROTLI_PARAM_QUALITY]: strong ? 7 : 4, [Z.BROTLI_PARAM_SIZE_HINT]: buf.length } })
    : gzipAsync(buf, { level: strong ? 7 : 5 })
}

export const MAX_BODY = 16 * 1024

export const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml', '.wasm': 'application/wasm', '.map': 'application/json'
})

export function parseCookies (header) {
  const out = {}
  for (const part of String(header ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at < 1) continue
    const k = part.slice(0, at).trim()
    try { out[k] = decodeURIComponent(part.slice(at + 1).trim()) } catch { /* bad cookie: ignore */ }
  }
  return out
}

/** @param {{ path: string, sameSite: string, maxAgeSec?: number|null, clear?: boolean }} o */
export function cookie (name, value, { path, sameSite, maxAgeSec = null, clear = false }) {
  const parts = [`${name}=${clear ? '' : encodeURIComponent(value)}`, `Path=${path}`, 'HttpOnly', `SameSite=${sameSite}`]
  if (clear) parts.push('Max-Age=0')
  else if (maxAgeSec) parts.push(`Max-Age=${maxAgeSec}`)
  return parts.join('; ')
}

/** The file for a URL path inside root, or null if it would leave root. */
export function safeFilePath (root, urlPath) {
  let decoded
  try { decoded = decodeURIComponent(urlPath) } catch { return null }
  if (decoded.includes('\0')) return null
  const full = normalize(join(root, decoded))
  const base = normalize(root.endsWith(sep) ? root : root + sep)
  return full === normalize(root) || full.startsWith(base) ? full : null
}

/** Reads a JSON body (only application/json, at most `max` bytes; MAX_BODY unless a route needs more). */
export function readJson (req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
      reject(Object.assign(new Error('Send JSON.'), { status: 415 }))
      return
    }
    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (!tooLarge && size <= max) { chunks.push(c); return }
      // Too large: answer 413 (the rest is read and dropped so the browser gets the answer), unless it goes on far too long.
      if (!tooLarge) { tooLarge = true; chunks.length = 0; reject(Object.assign(new Error('Too large.'), { status: 413 })) }
      if (size > max * 4) req.destroy()
    })
    req.on('end', () => {
      if (tooLarge) return
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) } catch {
        reject(Object.assign(new Error('Not valid JSON.'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

/**
 * Reads a file sent as the raw request body (Content-Type image/* or application/octet-stream), at most `max` bytes.
 * Browsers cannot send these types cross-site without asking first, so a plain form on another site cannot post here.
 */
export function readFileBody (req, max, tooLargeMessage = 'The file is too large.') {
  return new Promise((resolve, reject) => {
    if (!/^(image\/[\w.+-]+|application\/octet-stream)\b/i.test(req.headers['content-type'] ?? '')) {
      reject(Object.assign(new Error('Send the file itself.'), { status: 415 }))
      return
    }
    if (Number(req.headers['content-length'] ?? 0) > max) {
      reject(Object.assign(new Error(tooLargeMessage), { status: 413 }))
      req.resume()
      return
    }
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > max) { reject(Object.assign(new Error(tooLargeMessage), { status: 413 })); req.destroy() } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/** Allows `max` attempts per key in `windowMs`. */
/** Like createRateLimit, but only failures count: blocked(key) checks, fail(key) records one. */
export function createFailureLimit ({ max, windowMs }) {
  const hits = new Map()
  const recent = (key, now) => (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  return {
    blocked (key) {
      const now = Date.now()
      const r = recent(key, now)
      if (r.length) hits.set(key, r); else hits.delete(key)
      return r.length >= max
    },
    fail (key) {
      const now = Date.now()
      if (hits.size > 10000) for (const k of [...hits.keys()]) if (!recent(k, now).length) hits.delete(k)
      hits.set(key, [...recent(key, now), now])
    }
  }
}

export function createRateLimit ({ max, windowMs }) {
  const hits = new Map()
  let swept = Date.now()
  return (key) => {
    const now = Date.now()
    if (now - swept > windowMs) { // forget addresses with no recent tries, so the map cannot grow without end
      swept = now
      for (const [k, times] of hits) if (!times.some((t) => now - t < windowMs)) hits.delete(k)
    }
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
    if (recent.length >= max) { hits.set(key, recent); return false }
    hits.set(key, [...recent, now])
    return true
  }
}

/** Sends an answer; text of MIN_COMPRESS_BYTES or more goes compressed when the browser accepts it. */
export function send (res, status, body, headers = {}) {
  // compressing takes a moment: a second answer started meanwhile (an error after the first) is dropped
  if (res.orbixAnswered || res.headersSent) return
  res.orbixAnswered = true
  const h = { 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...headers }
  const size = body == null ? 0 : typeof body === 'string' ? Buffer.byteLength(body) : body.length
  const encoding = size >= MIN_COMPRESS_BYTES && !h['Content-Encoding'] && COMPRESSIBLE.test(h['Content-Type'] ?? '') && pickEncoding(res.req)
  if (!encoding) {
    res.writeHead(status, h)
    res.end(body)
    return
  }
  compress(Buffer.from(body), encoding).then(
    (z) => {
      if (res.headersSent || res.destroyed) return
      res.writeHead(status, { ...h, 'Content-Encoding': encoding, Vary: 'Accept-Encoding', 'Content-Length': z.length })
      res.end(z)
    },
    () => {
      if (res.headersSent || res.destroyed) return
      res.writeHead(status, h)
      res.end(body)
    })
}

export const sendJson = (res, status, obj, headers = {}) =>
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', ...headers })
