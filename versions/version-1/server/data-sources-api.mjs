// /api/data-sources: the customer's plant databases (data_source in the customer's own database).
//   GET    /api/data-sources                    list (no passwords)                    view right
//   POST   /api/data-sources                    add {name, engine, host, port, database, user, password}   edit right
//   PUT    /api/data-sources/<id>               change (no password = keep the saved one)                  edit right
//   DELETE /api/data-sources/<id>               remove                                                     edit right
//   POST   /api/data-sources/test               test a form before saving {id?, ...fields}                 edit right
//   POST   /api/data-sources/<id>/test          test a saved source, result kept on the row                view right
//   GET    /api/data-sources/<id>/catalog       its real tables and columns                                view right
// Rights are the Digital Twin's (loops-api rights()). Passwords are encrypted with orbix.secret.key.
// Connecting is db-connect.js: metadata only (version, tables, columns, grants), one connection per question.
import { readJson, sendJson, createRateLimit } from './http-util.mjs'
import {
  listSources, validateSourceInput, createSource, updateSource, deleteSource,
  connectionOf, testSource, recordTest, readCatalog
} from '../../../myorbix-db/lib/data-sources.js'

const ROUTE_RE = /^\/api\/data-sources(?:\/(test)|\/(\d{1,9})(?:\/(test|catalog))?)?$/
const CONNECT_LIMIT = { max: 30, windowMs: 5 * 60 * 1000 }
/** A database on this machine (localhost) is allowed outside production, as on the Plant connections page. */
const connectOpts = () => ({ allowLocal: process.env.NODE_ENV !== 'production' && process.env.ORBIX_ALLOW_LOCAL_DB !== '0' })

/** @param {{ central, customerPools, rights, secretKey, log }} deps */
export function createDataSourcesApi ({ central, customerPools, rights, secretKey, log }) {
  const connectLimit = createRateLimit(CONNECT_LIMIT)

  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  const ensureKey = (res) => {
    if (secretKey) return true
    sendJson(res, 503, { error: 'Data source passwords cannot be saved yet: the server has no encryption key (orbix.secret.key). Ask MPM.' })
    return false
  }

  /** Each test or table listing opens a connection to a plant server: limited per user. */
  const mayConnect = (res, user) => {
    if (connectLimit(`ds:${user.customerPkey}:${user.userPkey}`)) return true
    sendJson(res, 429, { error: 'Too many connection tests. Wait a few minutes and try again.' })
    return false
  }

  /** Handles /api/data-sources...; returns true when handled. */
  return async function handle (req, res, path, method, user) {
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    const [, formTest, idParam, action] = m
    const r = await rights(user)
    if (!r.view) { sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' }); return true }
    const needEdit = () => {
      if (r.edit) return true
      sendJson(res, 403, { error: 'Only your company admin, or a role with "Manage master data", can change data sources.' })
      return false
    }
    const pool = await poolOf(user.customerPkey)
    const by = `${user.userName} (customer ${user.customerPkey})`

    if (!formTest && !idParam) {
      if (method === 'GET') { sendJson(res, 200, { sources: await listSources(pool), canEdit: r.edit }); return true }
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      if (!needEdit() || !ensureKey(res)) return true
      const input = validateSourceInput(await readJson(req))
      const id = await createSource(pool, input, { customerName: user.customerName, userPkey: user.userPkey, key: secretKey })
      log(`data source ${id} "${input.name}" added by ${by}`)
      sendJson(res, 200, { ok: true, id })
      return true
    }

    if (formTest) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      if (!needEdit() || !ensureKey(res) || !mayConnect(res, user)) return true
      const body = await readJson(req)
      const input = validateSourceInput({ name: 'test', ...body })
      const conn = await connectionOf(pool, body.id ? Number(body.id) : null, secretKey, input)
      sendJson(res, 200, await testSource(conn, connectOpts()))
      return true
    }

    const id = Number(idParam)
    if (action === 'test') {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      if (!ensureKey(res) || !mayConnect(res, user)) return true
      const result = await testSource(await connectionOf(pool, id, secretKey), connectOpts())
      await recordTest(pool, id, result)
      sendJson(res, 200, result)
      return true
    }
    if (action === 'catalog') {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      if (!ensureKey(res) || !mayConnect(res, user)) return true
      const conn = await connectionOf(pool, id, secretKey)
      try {
        sendJson(res, 200, { database: conn.database_name, tables: await readCatalog(conn, connectOpts()) })
      } catch (err) {
        sendJson(res, 502, { error: String(err.message).slice(0, 500) })
      }
      return true
    }
    if (method === 'PUT') {
      if (!needEdit() || !ensureKey(res)) return true
      const input = validateSourceInput(await readJson(req))
      await updateSource(pool, id, input, { userPkey: user.userPkey, key: secretKey })
      log(`data source ${id} "${input.name}" changed by ${by}`)
      sendJson(res, 200, { ok: true, id })
      return true
    }
    if (method === 'DELETE') {
      if (!needEdit()) return true
      await deleteSource(pool, id)
      log(`data source ${id} removed by ${by}`)
      sendJson(res, 200, { ok: true })
      return true
    }
    sendJson(res, 405, { error: 'Not allowed.' })
    return true
  }
}
