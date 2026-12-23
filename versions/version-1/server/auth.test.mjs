// Run from versions/version-1:  node --test server/auth.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createSessionStore } from './sessions.mjs'
import { parseCookies, cookie, safeFilePath, createRateLimit } from './http-util.mjs'
import { parseJdbcUrl } from '../../../myorbix-db/lib/db.js'
import { validateAdminRequest, AuthError } from '../../../myorbix-db/lib/auth.js'

const ROOT = join('C:', 'app')

test('sessions: create, read, destroy; ids are long and random', () => {
  const s = createSessionStore({ idleMs: 60000 })
  const a = s.create({ userName: 'x' })
  const b = s.create({ userName: 'y' })
  assert.match(a, /^[0-9a-f]{64}$/)
  assert.notEqual(a, b)
  assert.equal(s.get(a).userName, 'x')
  assert.ok(Object.isFrozen(s.get(a)))
  s.destroy(a)
  assert.equal(s.get(a), null)
  assert.equal(s.get(undefined), null)
})

test('sessions: an expired session is gone', async () => {
  const s = createSessionStore({ idleMs: 5 })
  const a = s.create({ userName: 'x' })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(s.get(a), null)
})

test('cookies: parsed, and set HttpOnly with SameSite', () => {
  assert.deepEqual(parseCookies('a=1; orbix_sid=abc%20d; bad'), { a: '1', orbix_sid: 'abc d' })
  const c = cookie('orbix_sid', 'v', { path: '/', sameSite: 'Lax', maxAgeSec: 60 })
  assert.match(c, /HttpOnly/)
  assert.match(c, /SameSite=Lax/)
  assert.match(c, /Max-Age=60/)
  assert.match(cookie('x', 'v', { path: '/mosa', sameSite: 'Strict', clear: true }), /Max-Age=0/)
})

test('static paths cannot leave the app folder', () => {
  assert.equal(safeFilePath(ROOT, '/assets/a.css'), join(ROOT, 'assets', 'a.css'))
  assert.equal(safeFilePath(ROOT, '/../secret.txt'), null)
  assert.equal(safeFilePath(ROOT, '/%2e%2e/%2e%2e/x'), null)
  assert.equal(safeFilePath(ROOT, '/a%00b'), null)
  assert.equal(safeFilePath(ROOT, '/%E0%A4%A'), null)
})

test('rate limit: blocks after max attempts', () => {
  const allow = createRateLimit({ max: 2, windowMs: 60000 })
  assert.equal(allow('k'), true)
  assert.equal(allow('k'), true)
  assert.equal(allow('k'), false)
  assert.equal(allow('other'), true)
})

test('jdbc url of db_properties is read; anything else refused', () => {
  assert.deepEqual({ ...parseJdbcUrl('jdbc:mysql://127.0.0.1:3306/demo_orbix') }, { host: '127.0.0.1', port: 3306, database: 'demo_orbix' })
  assert.equal(parseJdbcUrl('jdbc:mysql://db.local/acme_orbix').port, 3306)
  assert.throws(() => parseJdbcUrl('jdbc:mysql://h:1/bad-name;drop'), /not valid/)
  assert.throws(() => parseJdbcUrl(undefined), /not valid/)
})

test('customer admin request: cleaned, and all problems reported', () => {
  const r = validateAdminRequest({ userName: 'demo.admin', firstName: ' Demo ', email: 'A@B.co', password: 'longenough1', confirm: 'longenough1' })
  assert.equal(r.firstName, 'Demo')
  assert.equal(r.email, 'a@b.co')
  assert.equal(r.lastName, null)
  assert.throws(() => validateAdminRequest({ userName: 'x', email: 'no', password: 'a', confirm: 'b' }), (e) =>
    e instanceof AuthError && /User name/.test(e.message) && /First name/.test(e.message) &&
    /E-mail/.test(e.message) && /at least 10/.test(e.message) && /not the same/.test(e.message))
})

test('sessions: destroyWhere ends matching sessions, update keeps the id', () => {
  const s = createSessionStore({ idleMs: 60000 })
  const a = s.create({ userPkey: 1, customerPkey: 7 })
  const b = s.create({ userPkey: 2, customerPkey: 7 })
  const c = s.create({ userPkey: 3, customerPkey: 8 })
  s.update(c, { userPkey: 3, customerPkey: 8, mustChangePassword: false })
  assert.equal(s.get(c).mustChangePassword, false)
  assert.equal(s.destroyWhere((u) => u.customerPkey === 7), 2)
  assert.equal(s.get(a), null)
  assert.equal(s.get(b), null)
  assert.equal(s.get(c).userPkey, 3)
})
