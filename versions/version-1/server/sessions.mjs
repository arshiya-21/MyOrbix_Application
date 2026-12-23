// Sessions kept in server memory, as SandMan (Spring's in-memory HTTP session).
// Restarting the server signs everyone out.
import { randomBytes } from 'node:crypto'

const SWEEP_MS = 10 * 60 * 1000

/**
 * @param {{ idleMs: number, onEnd?: (data, reason: 'logout'|'expired'|'revoked'|'disabled') => void }} opts
 *   onEnd is told once for every session that ends (for the activity log); it must not throw.
 */
export function createSessionStore ({ idleMs, onEnd = () => {} }) {
  const sessions = new Map()
  const end = (sid, s, reason) => { sessions.delete(sid); try { onEnd(s.data, reason) } catch { /* the log must not break sign-out */ } }
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [sid, s] of sessions) if (s.expires <= now) end(sid, s, 'expired')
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
      if (s.expires <= Date.now()) { end(sid, s, 'expired'); return null }
      sessions.set(sid, { ...s, expires: Date.now() + idleMs })
      return s.data
    },
    destroy (sid, reason = 'logout') { const s = sid && sessions.get(sid); if (s) end(sid, s, reason) },
    /** Ends every session whose data matches; returns how many. */
    destroyWhere (match, reason = 'revoked') {
      let n = 0
      for (const [sid, s] of sessions) if (match(s.data)) { end(sid, s, reason); n++ }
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
