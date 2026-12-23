// Password hashing as SandMan master: Spring ShaPasswordEncoder(256) with the
// user name as salt (ReflectionSaltSource "username"). Spring merges the two as
// "password{salt}" and stores the SHA-256 as lower-case hex.
import { createHash, timingSafeEqual } from 'node:crypto'

/** @param {string} password @param {string} userName @returns {string} 64 hex characters */
export function sandmanHash (password, userName) {
  const merged = userName ? `${password}{${userName}}` : password
  return createHash('sha256').update(merged, 'utf8').digest('hex')
}

/** Constant-time check of a password against a stored SandMan hash. */
export function sandmanVerify (password, userName, storedHash) {
  const a = Buffer.from(sandmanHash(password, userName), 'hex')
  const b = Buffer.from(String(storedHash ?? ''), 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
