// Live values for Process View: which readings a loop links to a data connection, and their newest values.
// The browser names only the line and the process. Tables and columns come from the loop stored on the server
// (draft for people who may edit, published version for everyone else), so nobody can read a table that is not
// on a loop they may open.
import { latestValues } from './plant-reader.js'

/** The Studio's id for a connection from Administration → Data Connection. */
export const SOURCE_PREFIX = '' // the Studio's source id is the connection's own id, 'ds_<data_source.id>'
const SOURCE_RE = /^(ds_\d{1,18})$/
export const MAX_READINGS = 500
export const VALUES_TTL_MS = 4000
/** A slow plant database (long tunnel, many statements) is asked less often: three times the last read, at most this. */
export const VALUES_TTL_MAX_MS = 30000

/** Map(connectionUid → readings) for every reading in the layout linked to a data connection. */
export function linkedReadings (layout) {
  const reg = layout?.REG
  const out = new Map()
  if (!reg || typeof reg !== 'object') return out
  let n = 0
  for (const id of Object.keys(reg).sort()) {
    if (n >= MAX_READINGS) break
    const link = reg[id]?.link
    const m = link && SOURCE_RE.exec(String(link.src || ''))
    if (!m) continue
    const statement = typeof link.sql === 'string' ? link.sql.trim() : ''
    if (!statement && !link.table) continue
    let r
    if (statement) {
      // a statement of its own: it is the answer (first column = value, recorded_at = when)
      r = { id, sql: statement }
    } else if (link.tall) {
      r = { id, table: String(link.table) }
      // tag / value rows: the row whose key column holds the tag name, its value column
      r.column = String(link.col && link.col !== link.keyCol ? link.col : 'value')
      r.keyColumn = link.keyCol ? String(link.keyCol) : null
      r.keyValue = String(link.keyVal || id)
    } else {
      if (!link.col) continue
      r = { id, table: String(link.table), column: String(link.col) }
      if (link.keyCol) { r.keyColumn = String(link.keyCol); r.keyValue = String(link.keyVal ?? '') }
    }
    if (!statement) {
      if (link.keyOp) r.keyOp = String(link.keyOp)
      if (link.tcol && !/\+/.test(link.tcol)) r.timeColumn = String(link.tcol)
      if (link.tcol && link.tcol2) r.timeColumn2 = String(link.tcol2)
    }
    if (link.scale != null && Number(link.scale) !== 1) r.scale = Number(link.scale)
    if (link.offset != null && Number(link.offset) !== 0) r.offset = Number(link.offset)
    if (!out.has(m[1])) out.set(m[1], [])
    out.get(m[1]).push(r)
    n++
  }
  return out
}

/**
 * Keeps, per loop, the readings parsed from its layout (parsed again only when the loop is saved or published)
 * and the last values (shared by every screen on the same loop for VALUES_TTL_MS; the last good answer is kept
 * and marked stale when the plant database stops answering).
 */
export function createLiveCache ({ maxLoops = 300 } = {}) {
  const loops = new Map() // loopKey → { stamp, readings }
  const values = new Map() // loopKey → { at, payload, pending }

  function trim (map) { while (map.size > maxLoops) map.delete(map.keys().next().value) }

  /** readings for a loop; `load()` returns the layout text, called only when `stamp` changed. */
  async function readingsFor (loopKey, stamp, load) {
    const hit = loops.get(loopKey)
    if (hit && hit.stamp === stamp) return hit.readings
    const text = await load()
    let layout = null
    try { layout = text ? JSON.parse(text) : null } catch { /* broken layout: nothing to read */ }
    const readings = linkedReadings(layout)
    loops.set(loopKey, { stamp, readings })
    trim(loops)
    return readings
  }

  /** The values for a loop: fresh for VALUES_TTL_MS, one read at a time per loop. */
  async function valuesFor (loopKey, signature, read) {
    const now = Date.now()
    const hit = values.get(loopKey)
    if (hit && hit.signature === signature && hit.payload && now - hit.at < (hit.ttl || VALUES_TTL_MS)) return { ...hit.payload, cached: true }
    if (hit && hit.signature === signature && hit.pending) return hit.pending
    const entry = hit && hit.signature === signature ? hit : { signature, at: 0, payload: null, pending: null }
    entry.pending = (async () => {
      try {
        const started = Date.now()
        const payload = await read()
        entry.payload = payload
        entry.at = Date.now()
        entry.ttl = Math.min(VALUES_TTL_MAX_MS, Math.max(VALUES_TTL_MS, (entry.at - started) * 3))
        return { ...payload, cached: false }
      } catch (err) {
        if (!entry.payload) throw err
        return { ...entry.payload, cached: true, stale: true, error: String(err.message || err).slice(0, 300) }
      } finally {
        entry.pending = null
      }
    })()
    values.set(loopKey, entry)
    trim(values)
    return entry.pending
  }

  return { readingsFor, valuesFor, forget: () => { loops.clear(); values.clear() } }
}

/**
 * Reads every connection's readings (connections in parallel) and merges the answers.
 * rows: Map(uid → data_source row, as lib/connections.js reads it). A connection that is missing or fails gives an error per reading.
 */
export async function readAll (readingsByConnection, rows, opts) {
  const out = { values: {}, errors: {}, sources: {}, at: new Date().toISOString() }
  await Promise.all([...readingsByConnection].map(async ([uid, readings]) => {
    const row = rows.get(uid)
    const sourceId = SOURCE_PREFIX + uid
    if (!row) {
      for (const r of readings) out.errors[r.id] = 'This data connection was deleted. Link the reading again.'
      out.sources[sourceId] = { ok: false, error: 'Deleted' }
      return
    }
    const started = Date.now()
    try {
      const r = await latestValues(row, readings, opts)
      Object.assign(out.values, r.values)
      Object.assign(out.errors, r.errors)
      out.sources[sourceId] = { ok: true, ms: Date.now() - started, queries: r.queries }
    } catch (err) {
      const msg = String(err.message || err).slice(0, 300)
      for (const r of readings) out.errors[r.id] = msg
      out.sources[sourceId] = { ok: false, error: msg }
    }
  }))
  return out
}
