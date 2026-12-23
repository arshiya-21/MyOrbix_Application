// Secrets kept in a database (data source passwords, SSH keys and passphrases): AES-256-GCM with the key from
// orbix.properties (orbix.secret.key). The key never goes into a database, log or page.
// Key: 32 random bytes, written as base64 (node tools/make-secret-key.js) or as 64 hex characters - both are read.
// Stored form: "v1:<iv>:<tag>:<ciphertext>", each part base64. Values stored by the 23 Dec Data Connection page as
// "enc:v1:..." are read too, and a value without either prefix is taken as typed (stored before encryption).
// Two ways to use it: with the key passed in (encryptSecret / decryptSecret), or with the key the server loaded
// once (loadSecretKey, then seal / open).
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseProperties } from './config.js'

export const SECRET_KEY_PROP = 'orbix.secret.key'
const KEY_BYTES = 32
const IV_BYTES = 12
const VERSION = 'v1'
const OLD_PREFIX = 'enc:'

/** A key that is missing, wrong, or does not open a stored value. */
export class SecretKeyError extends Error {}

/** The key as a Buffer, or null when the property is missing; throws when it is set but wrong. */
export function parseSecretKey (value) {
  if (!value) return null
  const s = String(value).trim()
  const key = /^[0-9a-fA-F]{64}$/.test(s) ? Buffer.from(s, 'hex') : Buffer.from(s, 'base64')
  if (key.length !== KEY_BYTES) throw new SecretKeyError(`${SECRET_KEY_PROP} must be ${KEY_BYTES} bytes, in base64 or hex (node tools/make-secret-key.js makes one)`)
  return key
}

let current = null

/** The key used by seal / open (a Buffer, hex or base64 text); null forgets it. */
export function setSecretKey (value) {
  current = value == null ? null : Buffer.isBuffer(value) ? value : parseSecretKey(value)
  if (current && current.length !== KEY_BYTES) { current = null; throw new SecretKeyError(`${SECRET_KEY_PROP} must be ${KEY_BYTES} bytes`) }
}
export const hasSecretKey = () => current !== null

/** Reads orbix.secret.key from the properties file and keeps it for seal / open; returns it (null when not set). */
export function loadSecretKey (propsPath) {
  const key = parseSecretKey(parseProperties(readFileSync(propsPath, 'utf8'))[SECRET_KEY_PROP])
  current = key
  return key
}

export function newSecretKey () {
  return randomBytes(KEY_BYTES).toString('base64')
}

export function encryptSecret (key, text) {
  if (!key) throw new SecretKeyError('No encryption key: add orbix.secret.key to orbix.properties (node tools/make-secret-key.js).')
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':')
}

export function decryptSecret (key, stored) {
  if (!key) throw new SecretKeyError('No encryption key: add orbix.secret.key to orbix.properties.')
  let text = String(stored ?? '')
  if (text.startsWith(OLD_PREFIX)) text = text.slice(OLD_PREFIX.length)
  const parts = text.split(':')
  const [v, iv, tag, data] = parts
  if (parts.length !== 4 || v !== VERSION || !iv || !tag || data === undefined) throw new SecretKeyError('The stored secret is not in a known format.')
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
    decipher.setAuthTag(Buffer.from(tag, 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
  } catch {
    throw new SecretKeyError('A saved password cannot be read with this orbix.secret.key: type it again.')
  }
}

/** True for a value stored encrypted (either form). */
export function isSealed (v) {
  return typeof v === 'string' && /^(enc:)?v1:[^:]*:[^:]*:/.test(v)
}

/** Encrypts with the loaded key; null / '' stay as they are, and an encrypted value is not encrypted twice. */
export function seal (text) {
  if (text == null || text === '' || isSealed(text)) return text
  if (!current) throw new SecretKeyError('orbix.secret.key is not set in orbix.properties, so passwords cannot be saved.')
  return encryptSecret(current, text)
}

/** Decrypts with the loaded key; a value stored before encryption is returned as it is. */
export function open (stored) {
  if (stored == null || stored === '' || !isSealed(stored)) return stored
  if (!current) throw new SecretKeyError('orbix.secret.key is not set in orbix.properties, so saved passwords cannot be read.')
  return decryptSecret(current, stored)
}
