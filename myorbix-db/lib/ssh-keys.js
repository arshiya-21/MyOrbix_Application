// SSH key pair for a connection's jump box, in OpenSSH format. Copied from Digital Loop's services/ssh-keys.js (22 Dec 2026).
import { generateKeyPairSync, createPublicKey, randomBytes } from 'node:crypto'


const field = buffer =>
  Buffer.concat([
    Buffer.from([buffer.length >>> 24, (buffer.length >>> 16) & 255, (buffer.length >>> 8) & 255, buffer.length & 255]),
    buffer,
  ])

export function opensshPublicKey(publicKey, comment = 'myorbix') {
  const der = createPublicKey(publicKey).export({ type: 'spki', format: 'der' })
  const raw = der.subarray(der.length - 32)
  const blob = Buffer.concat([field(Buffer.from('ssh-ed25519')), field(raw)])
  return `ssh-ed25519 ${blob.toString('base64')} ${comment}`
}

function opensshPrivateKey(privateKeyPem, publicKeyPem, comment) {
  const der = Buffer.from(
    privateKeyPem.replace(/-----[^-]+-----|\s/g, ''), 'base64'
  )
  // PKCS#8 Ed25519 is a fixed 48 bytes and the 32-byte seed is the tail.
  const seed = der.subarray(der.length - 32)
  const spki = createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' })
  const pub = spki.subarray(spki.length - 32)

  const keyBlob = Buffer.concat([field(Buffer.from('ssh-ed25519')), field(pub)])

  // Two matching check integers prove the section decrypted correctly. There
  // is nothing to decrypt here, but the format still carries them.
  const check = randomBytes(4)
  let secret = Buffer.concat([
    check, check,
    field(Buffer.from('ssh-ed25519')),
    field(pub),
    field(Buffer.concat([seed, pub])),
    field(Buffer.from(comment)),
  ])
  // Padded to the cipher block size with 1, 2, 3… even for cipher "none".
  for (let i = 1; secret.length % 8 !== 0; i += 1) {
    secret = Buffer.concat([secret, Buffer.from([i])])
  }

  const body = Buffer.concat([
    Buffer.from('openssh-key-v1\0', 'binary'),
    field(Buffer.from('none')),   // cipher
    field(Buffer.from('none')),   // kdf
    field(Buffer.alloc(0)),       // kdf options
    Buffer.from([0, 0, 0, 1]),    // one key
    field(keyBlob),
    field(secret),
  ])

  const base64 = body.toString('base64').match(/.{1,70}/g).join('\n')
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${base64}\n-----END OPENSSH PRIVATE KEY-----\n`
}

export function generateTunnelKeyPair(comment = 'myorbix') {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  return {
    privateKey: opensshPrivateKey(privateKey, publicKey, comment),
    publicKey: opensshPublicKey(publicKey, comment),
  }
}
