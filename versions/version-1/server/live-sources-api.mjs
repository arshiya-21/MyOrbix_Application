// Data sources for Process View (the Studio), from Data Management → Data Connection.
//   GET  /api/live-sources/<line>                  the line's connections (no secrets)            view right
//   GET  /api/live-sources/<line>/<id>/schema      tables and columns, for linking readings       edit right
//   POST /api/live-sources/<line>/<id>/test        test the connection (result kept)              edit right
//   GET  /api/live/<line>/<process>                newest value of every linked reading           view right
// View / edit right = the same as for the loop itself (loops-api.mjs).
// Live values: the readings come from the loop stored on the server, never from the request; answers are shared
// by every screen on the same loop for a few seconds, so ten open screens cost one read of the plant database.
import { readJson, sendJson } from './http-util.mjs'
import { lineOf, validProcess } from '../../../myorbix-db/lib/loops.js'
import { listConnections, getConnection, publicShape, recordTest, chosenTables, onlyChosen } from '../../../myorbix-db/lib/connections.js'
import { testConnection } from '../../../myorbix-db/lib/db-connect.js'
import { schemaOf, studioTables } from '../../../myorbix-db/lib/plant-reader.js'
import { createLiveCache, readAll, SOURCE_PREFIX } from '../../../myorbix-db/lib/live-readings.js'

const SOURCES_RE = /^\/api\/live-sources\/(\d{1,9})(?:\/(ds_\d{1,18})\/(schema|test))?$/
const LIVE_RE = /^\/api\/live\/(\d{1,9})\/([A-Za-z0-9_-]{1,40})$/
const ROWS_TTL_MS = 15000

const allowLocal = () => process.env.NODE_ENV !== 'production' && process.env.ORBIX_ALLOW_LOCAL_DB !== '0'

/**
 * @param {{ central, customerPools, loopsApi, connectionsApi, log }} deps
 */
export function createLiveSourcesApi ({ central, customerPools, loopsApi, connectionsApi, log }) {
  const live = createLiveCache()
  const rowsCache = new Map() // 'customer:line' → { at, rows: Map(uid → row) }

  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  /** The line's connection rows (with secrets, server only), kept a few seconds so a poll costs no query. */
  async function rowsOf (pool, customerPkey, linePkey) {
    const k = `${customerPkey}:${linePkey}`
    const hit = rowsCache.get(k)
    if (hit && Date.now() - hit.at < ROWS_TTL_MS) return hit.rows
    const rows = new Map((await listConnections(pool, customerPkey, linePkey)).map((r) => [r.uid, r]))
    rowsCache.set(k, { at: Date.now(), rows })
    return rows
  }
  /** Called when a connection is added, changed or deleted. */
  function forgetRows (customerPkey) {
    for (const k of [...rowsCache.keys()]) if (k.startsWith(`${customerPkey}:`)) rowsCache.delete(k)
  }

  const studioShape = (row) => {
    const p = publicShape(row)
    return { id: SOURCE_PREFIX + p.id, connection: p.id, label: p.label, engine: p.engine, host: p.host, port: p.port, database: p.database, username: p.username, tunnel: Boolean(p.tunnel), lastTest: p.lastTest }
  }

  async function sources (req, res, path, method, user, m) {
    const [, lineParam, id, action] = m
    const r = await loopsApi.rights(user)
    if (!r.view) { sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' }); return }
    const line = await lineOf(central, user.customerPkey, lineParam)
    const pool = await poolOf(user.customerPkey)

    if (!id) {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return }
      const rows = await rowsOf(pool, user.customerPkey, line.pkey)
      sendJson(res, 200, { line, canEdit: r.edit, canManage: Boolean(user.isAdmin), sources: [...rows.values()].map(studioShape) })
      return
    }
    if (!r.edit) { sendJson(res, 403, { error: 'Only your company admin, or a role with "Manage master data", can link readings.' }); return }
    const row = await getConnection(pool, user.customerPkey, line.pkey, id)

    if (action === 'schema') {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return }
      try {
        const schema = await schemaOf(row, { allowLocal: allowLocal() }, { fresh: new URL(req.url, 'http://x').searchParams.has('fresh') })
        // 24 Dec: only the tables the company admin ticked in Data Connection › Tables (none ticked = all)
        const chosen = await chosenTables(pool, row)
        sendJson(res, 200, { database: row.database_name, tables: onlyChosen(studioTables(schema), chosen), more: schema.more && !chosen.length, chosen: chosen.length })
      } catch (err) {
        sendJson(res, 422, { error: String(err.message || 'The tables could not be read.').slice(0, 400) })
      }
      return
    }
    // test
    if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return }
    await readJson(req) // JSON only: refuses a plain cross-site form post
    await connectionsApi.dialOut(user, res, async () => {
      const result = await testConnection(row, { allowLocal: allowLocal() })
      await recordTest(pool, row, result)
      forgetRows(user.customerPkey)
      const fresh = await getConnection(pool, user.customerPkey, line.pkey, id)
      sendJson(res, 200, { ...result, source: studioShape(fresh) })
    })
  }

  async function liveValues (req, res, method, user, m) {
    if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return }
    const [, lineParam, processParam] = m
    const r = await loopsApi.rights(user)
    if (!r.view) { sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' }); return }
    const line = await lineOf(central, user.customerPkey, lineParam)
    const process = validProcess(processParam)
    const pool = await poolOf(user.customerPkey)

    // Editors look at the draft (or the published version before the first draft), everyone else at the published one.
    const [[d]] = await pool.query(
      `SELECT d.id, d.draft_saved_at, d.published_version_id, d.draft_layout IS NOT NULL AS has_draft
         FROM process_loop d WHERE d.line_id = ? AND d.process_key = ?`,
      [line.pkey, process])
    if (!d) { sendJson(res, 200, { values: {}, errors: {}, sources: {}, readings: 0 }); return }
    const useDraft = r.edit && d.has_draft
    if (!useDraft && !d.published_version_id) { sendJson(res, 200, { values: {}, errors: {}, sources: {}, readings: 0 }); return }
    const loopKey = `${user.customerPkey}:${line.pkey}:${process}:${useDraft ? 'draft' : 'pub'}`
    const stamp = useDraft ? String(d.draft_saved_at?.getTime?.() ?? d.draft_saved_at) : `v${d.published_version_id}`
    const readings = await live.readingsFor(loopKey, stamp, async () => {
      const [[x]] = useDraft
        ? await pool.query('SELECT draft_layout AS layout FROM process_loop WHERE id = ?', [d.id])
        : await pool.query('SELECT layout FROM process_loop_version WHERE id = ?', [d.published_version_id])
      return x?.layout ?? null
    })
    const count = [...readings.values()].reduce((n, list) => n + list.length, 0)
    if (!count) { sendJson(res, 200, { values: {}, errors: {}, sources: {}, readings: 0 }); return }

    const rows = await rowsOf(pool, user.customerPkey, line.pkey)
    const signature = stamp + '|' + [...readings.keys()].map((uid) => uid + (rows.get(uid)?.last_updated_on?.getTime?.() ?? '')).join(',')
    const payload = await live.valuesFor(loopKey, signature, () => readAll(readings, rows, { allowLocal: allowLocal() }))
    sendJson(res, 200, { ...payload, readings: count }, { 'Cache-Control': 'no-store' })
  }

  /**
   * The published version's readings, for the server's alert check (alerts-api.mjs): the same shared read as
   * Process View, so screens and alerts together cost one read of the plant database.
   * loop: { line_id, process_key, published_version_id }; layoutText: that version's layout, when already loaded.
   */
  async function publishedValues (customerPkey, loop, layoutText = null) {
    const pool = await poolOf(customerPkey)
    const loopKey = `${customerPkey}:${loop.line_id}:${loop.process_key}:pub`
    const stamp = `v${loop.published_version_id}`
    const readings = await live.readingsFor(loopKey, stamp, async () => {
      if (layoutText != null) return layoutText
      const [[x]] = await pool.query('SELECT layout FROM process_loop_version WHERE id = ?', [loop.published_version_id])
      return x?.layout ?? null
    })
    const count = [...readings.values()].reduce((n, list) => n + list.length, 0)
    if (!count) return { values: {}, errors: {}, sources: {}, readings: 0 }
    const rows = await rowsOf(pool, customerPkey, loop.line_id)
    const signature = stamp + '|' + [...readings.keys()].map((uid) => uid + (rows.get(uid)?.last_updated_on?.getTime?.() ?? '')).join(',')
    return { ...(await live.valuesFor(loopKey, signature, () => readAll(readings, rows, { allowLocal: allowLocal() }))), readings: count }
  }

  /** Handles /api/live-sources/... and /api/live/...; returns true when handled. */
  async function handle (req, res, path, method, user) {
    const s = SOURCES_RE.exec(path)
    const l = s ? null : LIVE_RE.exec(path)
    if (!s && !l) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (user.mustChangePassword) { sendJson(res, 403, { error: 'Change your password first.' }); return true }
    if (s) await sources(req, res, path, method, user, s)
    else await liveValues(req, res, method, user, l)
    return true
  }

  return { handle, forgetRows, forgetLive: () => live.forget(), publishedValues, log }
}
