// Secrets kept in a database (data source passwords): AES-256-GCM with the key from orbix.properties
// (orbix.secret.key = 32 random bytes, base64). The key never goes into a database, log or page.
// Stored form: "v1:<iv>:<tag>:<ciphertext>", each part base64.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseProperties } from './config.js'

export const SECRET_KEY_PROP = 'orbix.secret.key'
const KEY_BYTES = 32
const IV_BYTES = 12
const VERSION = 'v1'

/** The key as a Buffer, or null when the property is missing; throws when it is set but wrong. */
export function parseSecretKey (value) {
  if (!value) return null
  const key = Buffer.from(String(value).trim(), 'base64')
  if (key.length !== KEY_BYTES) throw new Error(`${SECRET_KEY_PROP} must be ${KEY_BYTES} bytes in base64 (node tools/make-secret-key.js makes one)`)
  return key
}

/** Reads orbix.secret.key from the properties file; null when it is not set. */
export function loadSecretKey (propsPath) {
  return parseSecretKey(parseProperties(readFileSync(propsPath, 'utf8'))[SECRET_KEY_PROP])
}

export function newSecretKey () {
  return randomBytes(KEY_BYTES).toString('base64')
}

export function encryptSecret (key, text) {
  if (!key) throw new Error('No encryption key: add orbix.secret.key to orbix.properties (node tools/make-secret-key.js).')
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
  return [VERSION, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':')
}

export function decryptSecret (key, stored) {
  if (!key) throw new Error('No encryption key: add orbix.secret.key to orbix.properties.')
  const [v, iv, tag, data] = String(stored ?? '').split(':')
  if (v !== VERSION || !iv || !tag || data === undefined) throw new Error('The stored secret is not in a known format.')
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'))
  decipher.setAuthTag(Buffer.from(tag, 'base64'))
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
}
