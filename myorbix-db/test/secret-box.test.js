import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setSecretKey, seal, open, isSealed, SecretKeyError } from '../lib/secret-box.js'
import { openRow } from '../lib/connections.js'

const KEY_A = 'a'.repeat(64)
const KEY_B = 'b'.repeat(64)

test('seal hides the text and open gives it back; each seal is different', () => {
  setSecretKey(KEY_A)
  const s1 = seal('Plant#2026 pass')
  const s2 = seal('Plant#2026 pass')
  assert.ok(isSealed(s1))
  assert.ok(!s1.includes('Plant'))
  assert.notEqual(s1, s2) // fresh IV every time
  assert.equal(open(s1), 'Plant#2026 pass')
  assert.equal(open(seal('-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----')).split('\n')[1], 'abc')
})

test('nothing to hide stays as it is; a value stored before encryption still reads', () => {
  setSecretKey(KEY_A)
  assert.equal(seal(null), null)
  assert.equal(seal(''), '')
  assert.equal(open('old plain password'), 'old plain password')
  const once = seal('x')
  assert.equal(seal(once), once) // never sealed twice
})

test('a changed key or a tampered value is refused, never misread', () => {
  setSecretKey(KEY_A)
  const s = seal('secret')
  setSecretKey(KEY_B)
  assert.throws(() => open(s), SecretKeyError)
  setSecretKey(KEY_A)
  const parts = s.split(':')
  parts[4] = Buffer.from('tampered').toString('base64')
  assert.throws(() => open(parts.join(':')), SecretKeyError)
})

test('without a key nothing can be saved, and a bad key is refused', () => {
  setSecretKey(null)
  assert.throws(() => seal('x'), /orbix\.secret\.key/)
  assert.throws(() => setSecretKey('short'), /64 hex/)
})

test('openRow opens the three secret columns and says when one cannot be read', () => {
  setSecretKey(KEY_A)
  const row = openRow({ uid: 'u', password: seal('pw'), tunnel_private_key: seal('KEY'), tunnel_passphrase: null, host: 'h' })
  assert.deepEqual([row.password, row.tunnel_private_key, row.tunnel_passphrase, row.host, row.secret_error], ['pw', 'KEY', null, 'h', undefined])
  const sealed = seal('pw')
  setSecretKey(KEY_B)
  const bad = openRow({ uid: 'u', password: sealed })
  assert.equal(bad.password, null)
  assert.match(bad.secret_error, /cannot be read/)
  setSecretKey(null)
})
