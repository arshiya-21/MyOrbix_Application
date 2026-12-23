import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createSessionStore } from './sessions.mjs'

const seal = (s) => 'SEALED:' + Buffer.from(s).toString('base64')
const open = (s) => s.startsWith('SEALED:') ? Buffer.from(s.slice(7), 'base64').toString() : s

test('a sign-in survives a server restart; the file holds no session id and is sealed', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orbix-sessions-'))
  try {
    const file = join(dir, 'user-sessions.dat')
    const a = createSessionStore({ idleMs: 60000, file, seal, open })
    const sid = a.create({ userName: 'arshiya', customerPkey: 1 })
    a.flush()
    const raw = readFileSync(file, 'utf8')
    assert.ok(raw.startsWith('SEALED:'))
    assert.ok(!open(raw).includes(sid), 'the cookie value is never written')
    const b = createSessionStore({ idleMs: 60000, file, seal, open }) // "after the restart"
    assert.equal(b.get(sid).userName, 'arshiya')
    b.destroy(sid)
    b.flush()
    assert.equal(createSessionStore({ idleMs: 60000, file, seal, open }).get(sid), null)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('an expired or unreadable saved sign-in is not used', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orbix-sessions-'))
  try {
    const file = join(dir, 's.dat')
    const a = createSessionStore({ idleMs: 1, file })
    const sid = a.create({ userName: 'x' })
    a.flush()
    const later = Date.now() + 5
    while (Date.now() < later) { /* wait past the 1 ms idle time */ }
    assert.equal(createSessionStore({ idleMs: 1, file }).get(sid), null)
    const logs = []
    const c = createSessionStore({ idleMs: 60000, file, open: () => { throw new Error('bad key') }, log: (m) => logs.push(m) })
    assert.equal(c.size(), 0)
    assert.match(logs[0], /could not be read/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
