#!/usr/bin/env node
// Create the one MyOrbix super admin (signs in at /mosa/home).
//
//   node tools/create-super-admin.js
//
// Asks for user name, e-mail, name and the password (twice, hidden).
// Refuses if a super admin already exists. The password is stored as SandMan
// does (SHA-256 of password{username}) and is never printed.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { loadConfig } from '../lib/config.js'
import { validateSuperAdmin, createSuperAdmin } from '../lib/super-admin.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Read one line without echoing it (shows * per character). */
function askHidden (question) {
  const { stdin, stdout } = process
  if (!stdin.isTTY) throw new Error('Run this in a terminal (PowerShell) so the password can be typed hidden.')
  stdout.write(question)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve, reject) => {
    let value = ''
    const done = (fn) => { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); stdout.write('\n'); fn() }
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(() => resolve(value))
        if (ch === '\u0003') return done(() => reject(new Error('Cancelled')))
        if (ch === '\u0008' || ch === '\u007f') {
          if (value) { value = value.slice(0, -1); stdout.write('\b \b') }
          continue
        }
        if (ch >= ' ') { value += ch; stdout.write('*') }
      }
    }
    stdin.on('data', onData)
  })
}

async function main () {
  const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const userName = await rl.question('Super admin user name: ')
  const email = await rl.question('E-mail: ')
  const name = await rl.question('Full name (optional): ')
  rl.close()
  const password = await askHidden(`Password (at least 10 characters): `)
  const confirm = await askHidden('Password again: ')
  const req = validateSuperAdmin({ userName, email, name, password, confirm })
  const pkey = await createSuperAdmin(cfg, req)
  console.log(`Super admin "${req.userName}" created (pkey ${pkey}) in ${cfg.centralDb}.`)
}

try {
  await main()
} catch (err) {
  console.error(`Not created: ${err.message}`)
  process.exitCode = 1
}
