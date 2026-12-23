// Sign-in sessions, as SandMan's HTTP session: an id in a cookie, the user's details on the server.
// 23 Dec 2026: kept in memory AND in a file, so restarting the server no longer signs everyone out.
// The file holds only a SHA-256 hash of each session id (the cookie value itself is never written),
// and the whole file is encrypted with orbix.secret.key when the server has one (lib/secret-box.js).
import { randomBytes, createHash } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, mkdirSync, unlinkSync } from 'node:fs'
import { dirname } from 'node:path'

const SWEEP_MS = 10 * 60 * 1000
const WRITE_SOON_MS = 1000 // after a sign-in, sign-out or change
const WRITE_LATER_MS = 60 * 1000 // after only "still active" extensions

const hashOf = (sid) => createHash('sha256').update(String(sid)).digest('hex')

/**
 * @param {{ idleMs: number, onEnd?: (data, reason: 'logout'|'expired'|'revoked'|'disabled') => void,
 *           file?: string, seal?: (s: string) => string, open?: (s: string) => string, log?: (m: string) => void }} opts
 *   onEnd: told once for every session that ends (for the activity log); it must not throw.
 *   file: where to keep the sessions between restarts (none = memory only)
 *   seal / open: encrypt / decrypt the file's text
 */
export function createSessionStore ({ idleMs, onEnd = () => {}, file, seal = (s) => s, open = (s) => s, log = () => {} }) {
  const sessions = new Map() // hash(sid) → { data, expires }
  let timer = null
  let timerAt = 0

  if (file) {
    try {
      const saved = JSON.parse(open(readFileSync(file, 'utf8')))
      const now = Date.now()
      for (const [h, s] of Object.entries(saved.sessions || {})) {
        if (s && s.expires > now && s.data) sessions.set(h, { data: Object.freeze({ ...s.data }), expires: s.expires })
      }
      if (sessions.size) log(`sessions: ${sessions.size} sign-in(s) kept from before the restart`)
    } catch (err) {
      if (err.code !== 'ENOENT') log(`sessions: the saved sign-ins could not be read (${err.message}); everyone signs in again`)
    }
  }

  function writeNow () {
    clearTimeout(timer)
    timer = null
    timerAt = 0
    if (!file) return
    try {
      const now = Date.now()
      const out = {}
      for (const [h, s] of sessions) if (s.expires > now) out[h] = s
      mkdirSync(dirname(file), { recursive: true })
      const tmp = file + '.tmp'
      writeFileSync(tmp, seal(JSON.stringify({ written: new Date().toISOString(), sessions: out })), { mode: 0o600 })
      renameSync(tmp, file)
    } catch (err) {
      log(`sessions: could not be saved (${err.message})`)
    }
  }
  function writeIn (ms) {
    if (!file) return
    const at = Date.now() + ms
    if (timer && timerAt <= at) return // a write is already due sooner
    clearTimeout(timer)
    timerAt = at
    timer = setTimeout(writeNow, ms)
    timer.unref()
  }
  const end = (h, s, reason) => {
    sessions.delete(h)
    try { onEnd(s.data, reason) } catch { /* the log must not break sign-out */ }
  }

  const sweep = setInterval(() => {
    const now = Date.now()
    let gone = 0
    for (const [h, s] of sessions) if (s.expires <= now) { end(h, s, 'expired'); gone++ }
    if (gone) writeIn(WRITE_LATER_MS)
  }, SWEEP_MS)
  sweep.unref()

  return Object.freeze({
    /** Stores a copy of data; returns the new session id. */
    create (data) {
      const sid = randomBytes(32).toString('hex')
      sessions.set(hashOf(sid), { data: Object.freeze({ ...data }), expires: Date.now() + idleMs })
      writeIn(WRITE_SOON_MS)
      return sid
    },
    /** Returns the session data, or null; each use extends the session. */
    get (sid) {
      if (!sid) return null
      const h = hashOf(sid)
      const s = sessions.get(h)
      if (!s) return null
      if (s.expires <= Date.now()) { end(h, s, 'expired'); writeIn(WRITE_LATER_MS); return null }
      sessions.set(h, { ...s, expires: Date.now() + idleMs })
      writeIn(WRITE_LATER_MS)
      return s.data
    },
    destroy (sid, reason = 'logout') {
      if (!sid) return
      const h = hashOf(sid)
      const s = sessions.get(h)
      if (s) { end(h, s, reason); writeIn(WRITE_SOON_MS) }
    },
    /** Ends every session whose data matches; returns how many. */
    destroyWhere (match, reason = 'revoked') {
      let n = 0
      for (const [h, s] of sessions) if (match(s.data)) { end(h, s, reason); n++ }
      if (n) writeIn(WRITE_SOON_MS)
      return n
    },
    /** Replaces a session's data (copy), keeping its id. */
    update (sid, data) {
      const h = hashOf(sid)
      const s = sessions.get(h)
      if (s) { sessions.set(h, { ...s, data: Object.freeze({ ...data }) }); writeIn(WRITE_SOON_MS) }
    },
    size () { return sessions.size },
    /** Writes any pending change at once (on shutdown). */
    flush () { if (timer) writeNow() },
    /** Forgets every session and the file (tests). */
    clearAll () { sessions.clear(); if (file) try { unlinkSync(file) } catch { /* none */ } }
  })
}
