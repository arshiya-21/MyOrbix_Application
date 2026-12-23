#!/usr/bin/env node
// Adds orbix.secret.key (the AES-256 key for data source passwords) to config/orbix.properties when it is
// missing. The key is written to the file only, never printed. Keep a safe copy of orbix.properties:
// without this key, saved data source passwords cannot be read and must be entered again.
//
//   node tools/make-secret-key.js
import { appendFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseProperties } from '../lib/config.js'
import { SECRET_KEY_PROP, newSecretKey } from '../lib/secret-box.js'

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'config', 'orbix.properties')
const text = readFileSync(file, 'utf8')
if (parseProperties(text)[SECRET_KEY_PROP]) {
  console.log(`${SECRET_KEY_PROP} is already set in config/orbix.properties - nothing changed.`)
} else {
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const sep = text.length && !text.endsWith('\n') ? eol : ''
  appendFileSync(file, `${sep}# AES-256 key for data source passwords - keep it secret and backed up${eol}${SECRET_KEY_PROP}=${newSecretKey()}${eol}`)
  console.log(`${SECRET_KEY_PROP} added to config/orbix.properties.`)
}
