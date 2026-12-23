#!/usr/bin/env node
// E-mails a new register link for an approved invite (one approved before register links, or whose link was lost).
//
//   node tools/send-register-link.js MYO-INV-261223-XXXXXX
//
// The link uses MYORBIX_PUBLIC_URL (default http://localhost:8000). The e-mail is queued in mail_outbox;
// the running server sends it. The old link stops working.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../lib/config.js'
import { createCentralPool } from '../lib/db.js'
import { sendRegisterLink } from '../lib/invite-mail.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const reference = process.argv[2]
if (!reference) {
  process.stderr.write('Usage: node tools/send-register-link.js <invite reference>\n')
  process.exit(2)
}
const baseUrl = (process.env.MYORBIX_PUBLIC_URL || 'http://localhost:8000').replace(/\/+$/, '')
const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
const central = createCentralPool(cfg)
try {
  const r = await sendRegisterLink(central, reference, baseUrl)
  process.stdout.write(`Register link for ${r.company} queued to ${r.email}.\n`)
} catch (err) {
  process.stderr.write(`Not sent: ${err.message}\n`)
  process.exitCode = 1
} finally {
  await central.end()
}
