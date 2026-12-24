// /api/connections: plant database connections of a foundry line (Data Management → Data Connection).
// Company admin only, every route (reads too). No response ever carries a password, key or passphrase.
//   GET    /api/connections/engines                     database types the form offers
//   GET    /api/connections/<line>                      list
//   POST   /api/connections/<line>                      add
//   POST   /api/connections/<line>/test                 test the form before saving ({..., use: <id>} borrows a saved password)
//   POST   /api/connections/<line>/<id>                 change
//   DELETE /api/connections/<line>/<id>                 delete
//   POST   /api/connections/<line>/<id>/test            test a saved connection (result kept)
//   GET    /api/connections/<line>/<id>/tables          table names, and the ones ticked for use (chosen; [] = all)
//   POST   /api/connections/<line>/<id>/tables          save the ticked tables {chosen: [names]}; [] = use every table
//   POST   /api/connections/<line>/<id>/keypair         new SSH key pair; returns the public half
// Tests and table lists are limited per admin (TEST_LIMIT per TEST_WINDOW_MS, one at a time): each one dials out from the server.
// Every POST must carry JSON (readJson refuses anything else), so a plain cross-site form cannot trigger one.
// Hosts that point back at this server are refused when NODE_ENV=production or ORBIX_ALLOW_LOCAL_DB=0.
import { readJson, sendJson } from './http-util.mjs'
import { lineOf } from '../../../myorbix-db/lib/loops.js'
import { ENGINE_CATALOGUE, testConnection, listTables } from '../../../myorbix-db/lib/db-connect.js'
import {
  readBody, publicShape, listConnections, getConnection, createConnection, updateConnection,
  deleteConnection, recordTest, saveKeyPair, rowForTest, audit, chosenTables, saveChosenTables
} from '../../../myorbix-db/lib/connections.js'
import { generateTunnelKeyPair } from '../../../myorbix-db/lib/ssh-keys.js'

const ROUTE_RE = /^\/api\/connections\/(?:(engines)|(\d{1,9})(?:\/(test)|\/(ds_\d{1,18})(?:\/(test|tables|keypair))?)?)$/
const BODY_MAX = 64 * 1024
const TEST_LIMIT = 30
const TEST_WINDOW_MS = 5 * 60 * 1000

const allowLocal = () => process.env.NODE_ENV !== 'production' && process.env.ORBIX_ALLOW_LOCAL_DB !== '0'

/**
 * @param {{ central, customerPools, log, onChange? }} deps  onChange(customerPkey, uid) after an add, edit, delete, test or new key
 */
export function createConnectionsApi ({ central, customerPools, log, onChange = () => {} }) {
  const tests = new Map() // 'customer:user' -> timestamps of recent tests
  const running = new Set() // 'customer:user' with a test in progress

  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  /** false when this admin has dialled out too often lately. */
  function mayTest (user) {
    const now = Date.now()
    const key = `${user.customerPkey}:${user.userPkey}`
    const recent = (tests.get(key) ?? []).filter((t) => now - t < TEST_WINDOW_MS)
    if (recent.length >= TEST_LIMIT) { tests.set(key, recent); return false }
    tests.set(key, [...recent, now])
    return true
  }
  const tooMany = (res) => sendJson(res, 429, { error: 'Too many tests in a few minutes. Wait a little and try again.' })

  /** Runs one dial-out for this admin: refused (429) when over the limit or when another one is still running. */
  async function dialOut (user, res, work) {
    const key = `${user.customerPkey}:${user.userPkey}`
    if (running.has(key)) { sendJson(res, 429, { error: 'A test is still running. Wait for it to finish.' }); return }
    if (!mayTest(user)) { tooMany(res); return }
    running.add(key)
    try { await work() } finally { running.delete(key) }
  }

  /** Handles /api/connections/...; returns true when handled. */
  async function handle (req, res, path, method, user) {
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (!user.isAdmin) { sendJson(res, 403, { error: 'Only your company admin can manage data connections.' }); return true }
    if (user.mustChangePassword) { sendJson(res, 403, { error: 'Change your password first.' }); return true }
    const [, engines, lineParam, testForm, id, action] = m

    if (engines) {
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      sendJson(res, 200, { engines: ENGINE_CATALOGUE })
      return true
    }
    const line = await lineOf(central, user.customerPkey, lineParam)
    const pool = await poolOf(user.customerPkey)
    const by = user.userPkey // data_source.created_by / updated_by hold the user id
    const c = user.customerPkey
    const note = (act, entity, detail) => audit(central, c, user.userPkey, act, entity, detail).catch((e) => log(`activity log: ${e.message}`))

    if (!id && !testForm) {
      if (method === 'GET') {
        const rows = await listConnections(pool, c, line.pkey)
        sendJson(res, 200, { line, connections: rows.map(publicShape) })
        return true
      }
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const fields = readBody(await readJson(req, BODY_MAX), false)
      const row = await createConnection(pool, c, line.pkey, fields, by)
      onChange(c, row.uid)
      await note('connection.add', row.uid, { label: row.label, engine: row.engine, host: row.host })
      log(`customer ${c} line ${line.pkey}: plant connection "${row.label}" added by ${by}`)
      sendJson(res, 201, { connection: publicShape(row) })
      return true
    }

    if (testForm) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const body = await readJson(req, BODY_MAX)
      const fields = readBody({ ...body, label: body?.label || 'Untitled' }, false)
      const stored = body?.use ? await getConnection(pool, c, line.pkey, body.use) : null
      const row = rowForTest(fields, stored)
      await dialOut(user, res, async () => {
        const result = await testConnection(row, { allowLocal: allowLocal() })
        await note('connection.try', stored?.uid ?? null, { engine: fields.engine, host: fields.host, ok: result.ok })
        sendJson(res, 200, result)
      })
      return true
    }

    const existing = await getConnection(pool, c, line.pkey, id)

    if (!action) {
      if (method === 'DELETE') {
        await deleteConnection(pool, existing)
        onChange(c, existing.uid)
        await note('connection.delete', existing.uid, { label: existing.label })
        log(`customer ${c} line ${line.pkey}: plant connection "${existing.label}" deleted by ${by}`)
        sendJson(res, 200, { ok: true })
        return true
      }
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const fields = readBody(await readJson(req, BODY_MAX), true)
      const row = await updateConnection(pool, existing, fields, by)
      onChange(c, row.uid)
      // Which fields changed, never their values ("password" = a password was replaced).
      await note('connection.update', row.uid, { changed: Object.keys(fields) })
      sendJson(res, 200, { connection: publicShape(row) })
      return true
    }

    if (action === 'tables') {
      if (method === 'POST') { // 24 Dec: the tables ticked for use; saving needs no connection to the plant database
        const body = await readJson(req, 512 * 1024)
        const chosen = await saveChosenTables(pool, existing, body?.chosen)
        onChange(c, existing.uid)
        await note('connection.tables', existing.uid, { chosen: chosen.length })
        sendJson(res, 200, { chosen })
        return true
      }
      if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const chosen = await chosenTables(pool, existing)
      await dialOut(user, res, async () => {
        try {
          sendJson(res, 200, { ...(await listTables(existing, { allowLocal: allowLocal() })), chosen })
        } catch (err) {
          sendJson(res, 422, { error: String(err?.message || 'The tables could not be read.').slice(0, 400) })
        }
      })
      return true
    }
    if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    await readJson(req, BODY_MAX) // JSON only: refuses a plain cross-site form post

    if (action === 'test') {
      await dialOut(user, res, async () => {
        const result = await testConnection(existing, { allowLocal: allowLocal() })
        await recordTest(pool, existing, result)
        onChange(c, existing.uid)
        await note('connection.test', existing.uid, { ok: result.ok })
        const row = await getConnection(pool, c, line.pkey, existing.uid)
        sendJson(res, 200, { ...result, connection: publicShape(row) })
      })
      return true
    }

    // keypair
    if (!existing.tunnel_host) { sendJson(res, 400, { error: 'Turn on the SSH tunnel and save it first.' }); return true }
    const pair = generateTunnelKeyPair(`myorbix-${existing.label}`.replace(/\s+/g, '-').slice(0, 60))
    await saveKeyPair(pool, existing, pair.privateKey, pair.publicKey, by)
    onChange(c, existing.uid)
    await note('connection.keypair', existing.uid, { replaced: Boolean(existing.tunnel_public_key || existing.tunnel_private_key) })
    const row = await getConnection(pool, c, line.pkey, existing.uid)
    sendJson(res, 200, {
      publicKey: pair.publicKey,
      install: `Add this line to ~/.ssh/authorized_keys of ${existing.tunnel_user} on ${existing.tunnel_host}.`,
      connection: publicShape(row)
    })
    return true
  }

  return { handle, dialOut }
}
