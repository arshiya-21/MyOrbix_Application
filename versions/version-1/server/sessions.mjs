// Sessions kept in server memory, as SandMan (Spring's in-memory HTTP session).
// Restarting the server signs everyone out.
import { randomBytes } from 'node:crypto'

const SWEEP_MS = 10 * 60 * 1000

/** @param {{ idleMs: number }} opts */
export function createSessionStore ({ idleMs }) {
  const sessions = new Map()
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [sid, s] of sessions) if (s.expires <= now) sessions.delete(sid)
  }, SWEEP_MS)
  sweep.unref()

  return Object.freeze({
    /** Stores a copy of data; returns the new session id. */
    create (data) {
      const sid = randomBytes(32).toString('hex')
      sessions.set(sid, { data: Object.freeze({ ...data }), expires: Date.now() + idleMs })
      return sid
    },
    /** Returns the session data, or null; each use extends the session. */
    get (sid) {
      if (!sid) return null
      const s = sessions.get(sid)
      if (!s) return null
      if (s.expires <= Date.now()) { sessions.delete(sid); return null }
      sessions.set(sid, { ...s, expires: Date.now() + idleMs })
      return s.data
    },
    destroy (sid) { if (sid) sessions.delete(sid) },
    /** Ends every session whose data matches; returns how many. */
    destroyWhere (match) {
      let n = 0
      for (const [sid, s] of sessions) if (match(s.data)) { sessions.delete(sid); n++ }
      return n
    },
    /** Replaces a session's data (copy), keeping its id. */
    update (sid, data) {
      const s = sessions.get(sid)
      if (s) sessions.set(sid, { ...s, data: Object.freeze({ ...data }) })
    },
    size () { return sessions.size }
  })
}
