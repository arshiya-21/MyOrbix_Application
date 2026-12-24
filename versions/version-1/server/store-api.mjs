// /api/store: the page data the screens used to keep only in the browser, now in the customer's database
// (myorbix-db/lib/app-store.js: app_store, app_file). The app's assets/orbix-db-store.js uses it.
//   GET  /api/store                  every stored value of the signed-in customer: { data: { '<key>': value } }
//   PUT  /api/store/<key>            { changes: { '<part>': '<json>' | null } } saves the parts that changed
//   GET  /api/store-files            ids of the files kept
//   POST /api/store-files/<id>       the file itself (application/octet-stream); X-File-Type, X-File-Name headers
//   GET  /api/store-files/<id>       the file
//   GET  /api/store/events           live changes (Server-Sent Events): every save of the company is pushed to all of
//                                    its open pages at once, so another user's change shows without reloading.
//                                    { t: 'store', key, changes, client } for the data above; { t: 'api', path } after
//                                    any other change saved through the API (check records, SOP runs, loops, ...).
// Every signed-in user of the customer may read; saving needs the password changed first. The screens themselves
// decide which buttons a role gets (as before, when the data was in the browser).
import { readJson, readFileBody, send, sendJson } from './http-util.mjs'
import { STORES, readAll, savePart, addFile, getFile, fileIds, MAX_FILE_BYTES, FILE_ID_RE } from '../../../myorbix-db/lib/app-store.js'

const KEY_RE = /^\/api\/store\/([A-Za-z0-9._-]{1,60})$/
const FILE_RE = /^\/api\/store-files\/([A-Za-z0-9_-]{4,40})$/
const BODY_MAX = 24 * 1024 * 1024 // a whole Maintenance store the first time it is saved
const BIG_EVENT = 512 * 1024 // larger changes are announced, and the pages read them with GET /api/store
const HEARTBEAT_MS = 25000
const STREAM_MAX_MS = 60 * 60 * 1000 // the browser reconnects (and is checked for its session again)

/** @param {{ central, customerPools, log }} deps */
// 24 Dec: names for the Activity log
const STORE_NAMES = Object.freeze({
  'orbix-mpm-v1': 'Maintenance', 'orbix-mnt-v2': 'Master data / store stock', 'orbix-matcheck': 'Material check',
  'orbix.kpi.v1': 'KPI', oxTrace8: 'Traceability', 'sandman-templates': 'Studio templates', 'sandman-equip-lib': 'Studio own equipment', 'sandman-gw': 'Studio gateways'
})

export function createStoreApi ({ central, customerPools, log, activity = null }) {
  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    if (!c?.db_properties) throw Object.assign(new Error('Your company has no database yet. Ask MyOrbix support.'), { status: 409 })
    return customerPools.get(customerPkey, c.db_properties)
  }
  const by = (user) => ({ userPkey: user.userPkey, name: user.name || user.userName })

  // ---- live changes: open event streams per company
  const streams = new Map() // customerPkey -> Set<res>
  let beat = null
  function broadcast (customerPkey, msg) {
    const set = streams.get(Number(customerPkey))
    if (!set || !set.size) return
    let data = JSON.stringify(msg)
    if (data.length > BIG_EVENT && msg.changes) data = JSON.stringify({ ...msg, changes: undefined, big: true })
    const frame = `data: ${data}\n\n`
    for (const res of set) { try { res.write(frame) } catch { /* closed: removed on 'close' */ } }
  }
  function openStream (req, res, user) {
    const c = Number(user.customerPkey)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', 'X-Content-Type-Options': 'nosniff'
    })
    res.orbixAnswered = true
    res.write('retry: 3000\n: connected\n\n')
    if (!streams.has(c)) streams.set(c, new Set())
    streams.get(c).add(res)
    const end = setTimeout(() => res.end(), STREAM_MAX_MS)
    req.on('close', () => { clearTimeout(end); const set = streams.get(c); if (set) { set.delete(res); if (!set.size) streams.delete(c) } })
    if (!beat) {
      beat = setInterval(() => { for (const set of streams.values()) for (const r of set) { try { r.write(': beat\n\n') } catch { /* ignore */ } } }, HEARTBEAT_MS)
      beat.unref?.()
    }
  }
  function stop () {
    clearInterval(beat); beat = null
    for (const set of streams.values()) for (const r of set) { try { r.end() } catch { /* ignore */ } }
    streams.clear()
  }

  /** Everything stored for the customer, for the page the server sends (the shell reads it before any screen). */
  async function dataFor (customerPkey) {
    return readAll(await poolOf(customerPkey))
  }

  /** Handles /api/store and /api/store-files; returns true when handled. */
  async function handle (req, res, path, method, user) {
    if (path !== '/api/store' && path !== '/api/store-files' && !path.startsWith('/api/store/') && !path.startsWith('/api/store-files/')) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    const writing = method !== 'GET' && method !== 'HEAD'
    if (writing && user.mustChangePassword) { sendJson(res, 403, { error: 'Change your password first.' }); return true }

    if (path === '/api/store/events') {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      openStream(req, res, user)
      return true
    }
    if (path === '/api/store') {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      sendJson(res, 200, { c: user.customerPkey, data: await dataFor(user.customerPkey), keys: Object.keys(STORES) }, { 'Cache-Control': 'no-store' })
      return true
    }
    const k = KEY_RE.exec(path)
    if (k) {
      if (method !== 'PUT') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      if (!Object.prototype.hasOwnProperty.call(STORES, k[1])) { sendJson(res, 404, { error: 'The server does not keep that data.' }); return true }
      const body = await readJson(req, BODY_MAX)
      const changes = body && typeof body.changes === 'object' && !Array.isArray(body.changes) ? body.changes : null
      if (!changes) { sendJson(res, 400, { error: 'Send { changes }.' }); return true }
      const n = await savePart(await poolOf(user.customerPkey), k[1], changes, by(user))
      if (n) broadcast(user.customerPkey, { t: 'store', key: k[1], changes, client: String(req.headers['x-orbix-client'] || '').slice(0, 40) || null, by: by(user).name })
      if (n) log(`customer ${user.customerPkey}: ${k[1]} saved (${n} part${n === 1 ? '' : 's'}) by ${user.userName}`)
      if (n) {
        const parts = Object.keys(changes).sort()
        const what = parts.slice(0, 6).join(', ') + (parts.length > 6 ? ` and ${parts.length - 6} more` : '')
        activity?.saved(req, { by: { type: 'customer_user', pkey: user.userPkey }, customerPkey: user.customerPkey, action: `store.${k[1]}`.slice(0, 60),
          summary: `${STORE_NAMES[k[1]] || k[1]} saved: ${what}`, repeatKey: parts.join('|') })
      }
      sendJson(res, 200, { ok: true, saved: n })
      return true
    }
    if (path === '/api/store-files') {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      sendJson(res, 200, { ids: await fileIds(await poolOf(user.customerPkey)) }, { 'Cache-Control': 'no-store' })
      return true
    }
    const f = FILE_RE.exec(path)
    if (!f || !FILE_ID_RE.test(f[1])) { sendJson(res, 404, { error: 'Not found.' }); return true }
    const pool = await poolOf(user.customerPkey)
    if (method === 'POST') {
      const data = await readFileBody(req, MAX_FILE_BYTES, 'Files can be at most 25 MB.')
      let name = null
      try { name = req.headers['x-file-name'] ? decodeURIComponent(String(req.headers['x-file-name'])) : null } catch { name = null }
      const saved = await addFile(pool, { id: f[1], name, contentType: req.headers['x-file-type'], data }, by(user))
      log(`customer ${user.customerPkey}: file ${f[1]} (${data.length} bytes) saved by ${user.userName}`)
      sendJson(res, 200, { ok: true, ...saved, url: '/api/store-files/' + f[1] })
      return true
    }
    if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    const file = await getFile(pool, f[1])
    if (!file) { sendJson(res, 404, { error: 'That file is not kept.' }); return true }
    const safeType = /^(image\/(png|jpe?g|gif|webp|bmp)|application\/pdf|text\/(plain|csv)|video\/[\w.+-]+|audio\/[\w.+-]+)$/i.test(file.content_type)
    const name = String(file.name || file.id).replace(/["\\\r\n]/g, '_')
    send(res, 200, file.data, {
      'Content-Type': safeType ? file.content_type : 'application/octet-stream',
      'Content-Length': file.size_bytes,
      'Content-Disposition': `${safeType ? 'inline' : 'attachment'}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(file.name || file.id)}`,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox"
    })
    return true
  }

  return { handle, dataFor, broadcast, stop }
}
