import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBody, publicShape, rowForTest } from '../lib/connections.js'
import { checkTarget, mysqlGrantsCanWrite, testConnection } from '../lib/db-connect.js'
import { generateTunnelKeyPair } from '../lib/ssh-keys.js'

const FORM = { label: 'Sand lab', engine: 'mysql', host: 'db.plant.local', database: 'lab', username: 'reader', password: 'pw1' }

test('readBody accepts a full form and maps it to columns', () => {
  const f = readBody(FORM, false)
  assert.deepEqual(f, { label: 'Sand lab', engine: 'mysql', host: 'db.plant.local', database_name: 'lab', username: 'reader', password: 'pw1' })
})

test('readBody refuses missing or bad fields with readable messages', () => {
  assert.throws(() => readBody({ ...FORM, label: '' }, false), /name/)
  assert.throws(() => readBody({ ...FORM, engine: 'oracle' }, false), /database type/)
  assert.throws(() => readBody({ ...FORM, host: 'a b;drop' }, false), /host may contain/)
  assert.throws(() => readBody({ ...FORM, port: 70000 }, false), /Port/)
  assert.throws(() => readBody({ ...FORM, tunnel: { host: 'jump' } }, false), /tunnel needs/)
  assert.throws(() => readBody({ ...FORM, tunnel: { host: 'jump', user: 'u', privateKey: 'hello' } }, false), /private key/)
})

test('readBody on edit changes only what was sent; empty password removes it', () => {
  assert.deepEqual(readBody({ label: 'New name' }, true), { label: 'New name' })
  assert.deepEqual(readBody({ password: '' }, true), { password: null })
  assert.equal(readBody({ engine: 'azuresql' }, true).use_tls, 1)
})

test('readBody: tunnel null clears every tunnel column', () => {
  const f = readBody({ tunnel: null }, true)
  assert.equal(f.tunnel_host, null)
  assert.equal(f.tunnel_private_key, null)
  assert.equal(f.tunnel_passphrase, null)
})

test('publicShape never carries a secret', () => {
  const row = {
    uid: 'cnx_0123456789abcdef0123', label: 'L', engine: 'mysql', host: 'h', port: 3306, database_name: 'd', username: 'u',
    password: 'SECRET-PW', use_tls: 0, tunnel_host: 'j', tunnel_port: 22, tunnel_user: 't',
    tunnel_private_key: '-----BEGIN OPENSSH PRIVATE KEY-----SECRET-KEY', tunnel_public_key: 'ssh-ed25519 AAA', tunnel_passphrase: 'SECRET-PP'
  }
  const out = JSON.stringify(publicShape(row))
  assert.ok(!out.includes('SECRET'))
  assert.equal(publicShape(row).hasPassword, true)
  assert.equal(publicShape(row).tunnel.hasKey, true)
  assert.equal(publicShape(row).tunnel.hasPassphrase, true)
})

test('rowForTest borrows the stored password only when the form leaves it out', () => {
  const stored = { engine: 'mysql', host: 'db.plant.local', port: 3306, username: 'reader', tunnel_host: null, tunnel_port: null, password: 'stored-pw', tunnel_private_key: 'k', tunnel_passphrase: 'p' }
  assert.equal(rowForTest(readBody({ ...FORM, password: undefined }, false), stored).password, 'stored-pw')
  assert.equal(rowForTest(readBody(FORM, false), stored).password, 'pw1')
  assert.equal(rowForTest(readBody(FORM, false)).port, 3306)
})

test('mysqlGrantsCanWrite reads write privileges on *.* or this database only', () => {
  assert.equal(mysqlGrantsCanWrite(['GRANT USAGE ON *.* TO `r`@`%`', 'GRANT SELECT ON `lab`.* TO `r`@`%`'], 'lab'), false)
  assert.equal(mysqlGrantsCanWrite(['GRANT SELECT, INSERT ON `lab`.* TO `r`@`%`'], 'lab'), true)
  assert.equal(mysqlGrantsCanWrite(['GRANT ALL PRIVILEGES ON *.* TO `root`@`localhost`'], 'lab'), true)
  assert.equal(mysqlGrantsCanWrite(['GRANT INSERT ON `other`.* TO `r`@`%`'], 'lab'), false)
})

test('checkTarget refuses the metadata address always, and this server unless allowed', async () => {
  await assert.rejects(checkTarget({ host: '169.254.169.254' }, { allowLocal: true }), /link-local/)
  await assert.rejects(checkTarget({ host: '127.0.0.1' }), /this server itself/)
  await checkTarget({ host: '127.0.0.1' }, { allowLocal: true })
  await checkTarget({ host: '10.1.2.3' })
  await assert.rejects(checkTarget({ host: 'x', tunnel_host: '169.254.1.1' }, { allowLocal: true }), /link-local/)
})

test('testConnection never throws: a closed port gives ok:false with a message', async () => {
  const r = await testConnection({ engine: 'mysql', host: '127.0.0.1', port: 1, database_name: 'x', username: 'x', password: 'x' }, { allowLocal: true })
  assert.equal(r.ok, false)
  assert.ok(r.error.length > 0)
})

test('generateTunnelKeyPair makes an OpenSSH ed25519 pair', () => {
  const k = generateTunnelKeyPair('t')
  assert.match(k.publicKey, /^ssh-ed25519 \S+ t$/)
  assert.match(k.privateKey, /^-----BEGIN OPENSSH PRIVATE KEY-----/)
})

test('friendly turns common failures into plain words, keeping the original', async () => {
  const { friendly } = await import('../lib/db-connect.js')
  const row = { host: 'db.plant.local', port: 3306, database_name: 'lab' }
  assert.match(friendly({ code: 'ECONNREFUSED', message: 'connect ECONNREFUSED 1.2.3.4:3306' }, row), /^Nothing answered at db\.plant\.local port 3306\..*\(connect ECONNREFUSED/)
  assert.match(friendly({ code: 'ER_ACCESS_DENIED_ERROR', message: "Access denied for user 'r'" }, row), /^The user name or password was refused\./)
  assert.match(friendly({ code: 'ER_BAD_DB_ERROR', message: "Unknown database 'lab'" }, row), /database "lab" was not found/)
  assert.equal(friendly(new Error('The jump box refused the connection: x'), row), 'The jump box refused the connection: x')
  assert.equal(friendly(new Error('something odd'), row), 'something odd')
})

test('a saved password is not reused once the host, port, user, type or jump box changes', async () => {
  const { movesTarget } = await import('../lib/connections.js')
  const stored = { engine: 'mysql', host: 'db1', port: 3306, username: 'r', tunnel_host: null, tunnel_port: null, password: 'pw' }
  assert.equal(movesTarget({ label: 'x', database_name: 'other' }, stored), false)
  assert.equal(movesTarget({ host: 'db1', port: 3306 }, stored), false)
  for (const f of [{ host: 'evil' }, { port: 3307 }, { username: 'root' }, { engine: 'postgres' }, { tunnel_host: 'jump', tunnel_port: 22 }]) {
    assert.equal(movesTarget(f, stored), true, JSON.stringify(f))
  }
  const form = readBody({ ...FORM, host: 'evil.example', password: undefined }, false)
  assert.throws(() => rowForTest(form, { ...stored, host: 'db.plant.local' }), /Type the password again/)
  assert.equal(rowForTest(readBody({ ...FORM, password: undefined }, false), { ...stored, host: 'db.plant.local', username: 'reader' }).password, 'pw')
})

test('names lose control characters; mapped IPv6 metadata and loopback are caught', async () => {
  const { canonicalIp, forbiddenAddress } = await import('../lib/db-connect.js')
  assert.equal(readBody({ ...FORM, label: 'Sand\nlab\r\n' }, false).label, 'Sand lab')
  assert.equal(canonicalIp('::ffff:a9fe:a9fe'), '169.254.169.254')
  assert.ok(forbiddenAddress('::ffff:a9fe:a9fe', true))
  assert.ok(forbiddenAddress('fd00:ec2::254', true))
  assert.ok(forbiddenAddress('0:0:0:0:0:ffff:7f00:1', false))
  assert.equal(forbiddenAddress('0:0:0:0:0:ffff:7f00:1', true), null)
  assert.equal(forbiddenAddress('10.1.2.3', false), null)
})
