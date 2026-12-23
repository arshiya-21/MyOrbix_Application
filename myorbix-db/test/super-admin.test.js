import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { sandmanHash, sandmanVerify } from '../lib/password.js'
import { validateSuperAdmin } from '../lib/super-admin.js'

const GOOD = { userName: 'mosa.admin', email: 'Admin@Example.com', name: ' MPM Admin ', password: 'longenough1', confirm: 'longenough1' }

test('hash is SHA-256 hex of password{username}, as SandMan', () => {
  const expected = createHash('sha256').update('longenough1{mosa.admin}').digest('hex')
  assert.equal(sandmanHash('longenough1', 'mosa.admin'), expected)
  assert.match(expected, /^[0-9a-f]{64}$/)
})

test('same password, different user name, different hash', () => {
  assert.notEqual(sandmanHash('pw', 'a'), sandmanHash('pw', 'b'))
})

test('verify accepts the right password only', () => {
  const h = sandmanHash('longenough1', 'mosa.admin')
  assert.equal(sandmanVerify('longenough1', 'mosa.admin', h), true)
  assert.equal(sandmanVerify('wrong', 'mosa.admin', h), false)
  assert.equal(sandmanVerify('longenough1', 'other', h), false)
  assert.equal(sandmanVerify('longenough1', 'mosa.admin', 'not-hex'), false)
})

test('valid request is cleaned: e-mail lower-case, name trimmed', () => {
  const r = validateSuperAdmin(GOOD)
  assert.equal(r.email, 'admin@example.com')
  assert.equal(r.name, 'MPM Admin')
  assert.ok(Object.isFrozen(r))
})

test('every problem is reported together', () => {
  assert.throws(() => validateSuperAdmin({ userName: 'a b', email: 'nope', password: 'short', confirm: 'other' }), (e) =>
    /user name/.test(e.message) && /e-mail/.test(e.message) &&
    /at least 10/.test(e.message) && /not the same/.test(e.message))
})

test('passwords that do not match are refused', () => {
  assert.throws(() => validateSuperAdmin({ ...GOOD, confirm: 'longenough2' }), /not the same/)
})
