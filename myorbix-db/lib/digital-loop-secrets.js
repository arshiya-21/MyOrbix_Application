// Passwords and SSH keys of Digital Loop's database connections (digital_loop.db_connection), moved into MyOrbix.
// Digital Loop seals them with its own key (DL_SECRET_KEY in Digital Loop's backend/.env; AES-256-GCM,
// "v1:<iv>:<tag>:<data>" in base64url, as its backend/src/services/secrets.js). MyOrbix seals with orbix.secret.key
// (secret-box.js). Here a value is opened with Digital Loop's key and sealed again with MyOrbix's, on the server only:
// no secret is printed, logged or returned.
import { createDecipheriv, createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { seal } from './secret-box.js'

/** Digital Loop's key, as its secrets.js reads DL_SECRET_KEY: 64 hex characters, or any longer text hashed. */
export function digitalLoopKey (raw) {
  const s = String(raw ?? '').trim()
  if (!s) throw new Error('No Digital Loop key: give --dl-env "<Digital Loop>/backend/.env" or set DL_SECRET_KEY.')
  if (/^[0-9a-fA-F]{64}$/.test(s)) return Buffer.from(s, 'hex')
  if (s.length < 16) throw new Error('DL_SECRET_KEY is too short to be Digital Loop\'s key.')
  return createHash('sha256').update(s).digest()
}

/** DL_SECRET_KEY from Digital Loop's .env file (KEY=value lines; quotes allowed). */
export function digitalLoopKeyFromEnv (envPath) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*DL_SECRET_KEY\s*=\s*(.*)\s*$/.exec(line)
    if (m) return digitalLoopKey(m[1].replace(/^(['"])(.*)\1$/, '$2'))
  }
  throw new Error(`There is no DL_SECRET_KEY in ${envPath}.`)
}

/** Opens a value Digital Loop sealed; null stays null. Throws when the key is not the one it was sealed with. */
export function openDigitalLoop (key, sealed) {
  if (sealed == null || sealed === '') return null
  const [version, iv, tag, body] = String(sealed).split(':')
  if (version !== 'v1' || !iv || !tag || !body) throw new Error('A Digital Loop secret is not in a known format.')
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
  d.setAuthTag(Buffer.from(tag, 'base64url'))
  try {
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8')
  } catch {
    throw new Error('A Digital Loop secret does not open with this DL_SECRET_KEY (it is not the key Digital Loop uses).')
  }
}

/**
 * The data_source columns for one Digital Loop connection, sealed with MyOrbix's key (loadSecretKey first).
 * Only the secrets Digital Loop has are returned, so nothing already in MyOrbix is cleared.
 */
export function movedSecrets (key, dl) {
  const out = {}
  const pw = openDigitalLoop(key, dl.password)
  const pk = openDigitalLoop(key, dl.tunnel_private_key)
  const pp = openDigitalLoop(key, dl.tunnel_passphrase)
  if (pw) out.password_encrypted = seal(pw)
  if (pk) {
    out.ssh_private_key_encrypted = seal(pk)
    out.ssh_public_key = dl.tunnel_public_key || null
  }
  if (pp) out.ssh_passphrase_encrypted = seal(pp)
  return out
}
