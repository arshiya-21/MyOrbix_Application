// Encryption of stored secrets (data connection passwords, SSH private keys, key passphrases): AES-256-GCM.
// The key is orbix.secret.key in orbix.properties (64 hex characters; that file is never committed). A stored value
// looks like  enc:v1:<iv>:<tag>:<ciphertext>  (base64), so the database alone never reveals a password.
// A value without the prefix (stored before encryption) is still read as it is, and is encrypted the next time it is saved.
// Losing the key makes the stored secrets unreadable: keep a copy of orbix.properties somewhere safe.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseProperties } from './config.js'

const PREFIX = 'enc:v1:'
const KEY_RE = /^[0-9a-f]{64}$/i
let KEY = null

export class SecretKeyError extends Error {}

/** Sets the key (64 hex characters). null turns encryption off (only for tests). */
export function setSecretKey (hex) {
  if (hex == null) { KEY = null; return }
  if (!KEY_RE.test(String(hex))) throw new SecretKeyError('orbix.secret.key must be 64 hex characters (make one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))").')
  KEY = Buffer.from(hex, 'hex')
}

/** Reads orbix.secret.key from orbix.properties; returns true when a key was set. */
export function loadSecretKey (propsPath) {
  const hex = parseProperties(readFileSync(propsPath, 'utf8'))['orbix.secret.key']
  if (!hex) { KEY = null; return false }
  setSecretKey(hex)
  return true
}

export const hasSecretKey = () => KEY !== null
export const isSealed = (v) => typeof v === 'string' && v.startsWith(PREFIX)

/** Encrypts text. null / '' stay as they are (nothing to hide). */
export function seal (text) {
  if (text == null || text === '' || isSealed(text)) return text
  if (!KEY) throw new SecretKeyError('Passwords cannot be saved yet: set orbix.secret.key in orbix.properties and restart the server.')
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', KEY, iv)
  const body = Buffer.concat([c.update(String(text), 'utf8'), c.final()])
  return PREFIX + [iv, c.getAuthTag(), body].map((b) => b.toString('base64')).join(':')
}

/** Decrypts a stored value; a value stored before encryption comes back unchanged. */
export function open (stored) {
  if (!isSealed(stored)) return stored
  if (!KEY) throw new SecretKeyError('A stored password cannot be read: orbix.secret.key is missing from orbix.properties.')
  const [iv, tag, body] = stored.slice(PREFIX.length).split(':').map((p) => Buffer.from(p, 'base64'))
  try {
    const d = createDecipheriv('aes-256-gcm', KEY, iv)
    d.setAuthTag(tag)
    return Buffer.concat([d.update(body), d.final()]).toString('utf8')
  } catch {
    throw new SecretKeyError('A stored password cannot be read with this orbix.secret.key (was the key changed?). Type the password again.')
  }
}
