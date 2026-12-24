#!/usr/bin/env node
// Copies the passwords, SSH private keys and passphrases of Digital Loop's connections into a MyOrbix customer's
// connections of the same name (Data Management → Data Connection), for connections brought over by
// import-digital-loop.js before it copied them. Each secret is opened with Digital Loop's key and sealed again with
// orbix.secret.key; none is printed.
//
//   node tools/copy-digital-loop-secrets.js --customer "MPM Infosoft" --dl-env "A:/Digital Loop/backend/.env"
//        [--source-db digital_loop] [--overwrite] [--dry-run]
//
// Only connections whose name, host and database match are touched. Without --overwrite a secret MyOrbix already
// has is kept. DL_SECRET_KEY in the environment works instead of --dl-env.
// Needs read access to the source database: GRANT SELECT ON digital_loop.* TO 'orbix'@'localhost';
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { loadConfig } from '../lib/config.js'
import { createCentralPool, createCustomerPools } from '../lib/db.js'
import { loadSecretKey } from '../lib/secret-box.js'
import { digitalLoopKey, digitalLoopKeyFromEnv, movedSecrets } from '../lib/digital-loop-secrets.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function args (argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true
  }
  return out
}

async function main () {
  const a = args(process.argv.slice(2))
  if (!a.customer) throw new Error('Give --customer "<name>".')
  const dlKey = a['dl-env'] ? digitalLoopKeyFromEnv(String(a['dl-env'])) : digitalLoopKey(process.env.DL_SECRET_KEY)
  const sourceDb = String(a['source-db'] || 'digital_loop')
  if (!/^\w{1,64}$/.test(sourceDb)) throw new Error('--source-db must be a plain database name.')
  const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
  if (!loadSecretKey(join(ROOT, 'config', 'orbix.properties'))) throw new Error('orbix.secret.key is not set in orbix.properties (node tools/make-secret-key.js).')

  const src = await mysql.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database: sourceDb })
  const central = createCentralPool(cfg)
  const pools = createCustomerPools()
  try {
    const [[customer]] = await central.query('SELECT pkey, name, db_properties FROM customers WHERE name = ? AND deleted = 0', [a.customer])
    if (!customer) throw new Error(`There is no customer "${a.customer}".`)
    const pool = pools.get(customer.pkey, customer.db_properties)
    const [dl] = await src.query('SELECT label, host, database_name, password, tunnel_private_key, tunnel_public_key, tunnel_passphrase FROM db_connection')
    const [mine] = await pool.query(
      'SELECT id, name, host, database_name, password_encrypted, ssh_private_key_encrypted, ssh_passphrase_encrypted FROM data_source')
    const report = []
    for (const ds of mine) {
      const from = dl.find((d) => d.label === ds.name && d.host === ds.host && d.database_name === ds.database_name)
      if (!from) { report.push({ connection: ds.name, result: 'no Digital Loop connection with this name, host and database' }); continue }
      const moved = movedSecrets(dlKey, from)
      if (!a.overwrite) {
        if (ds.password_encrypted) delete moved.password_encrypted
        if (ds.ssh_private_key_encrypted) { delete moved.ssh_private_key_encrypted; delete moved.ssh_public_key }
        if (ds.ssh_passphrase_encrypted) delete moved.ssh_passphrase_encrypted
      }
      const cols = Object.keys(moved)
      const what = [moved.password_encrypted && 'password', moved.ssh_private_key_encrypted && 'SSH key', moved.ssh_passphrase_encrypted && 'passphrase'].filter(Boolean).join(', ')
      if (!cols.length) { report.push({ connection: ds.name, result: 'nothing to copy (already set)' }); continue }
      if (!a['dry-run']) {
        await pool.query(
          `UPDATE data_source SET ${cols.map((c) => `${c} = ?`).join(', ')}, last_tested_at = NULL, last_test_ok = NULL, last_test_error = NULL WHERE id = ?`,
          [...cols.map((c) => moved[c]), ds.id])
      }
      report.push({ connection: ds.name, result: (a['dry-run'] ? 'would copy: ' : 'copied: ') + what })
    }
    console.table(report)
    if (!a['dry-run']) console.log('Next: Data Management → Data Connection → Test. Restart the MyOrbix server if it is running, so it reads the new values.')
  } finally {
    await src.end()
    await central.end()
    await pools.closeAll()
  }
}

main().catch((err) => { console.error(`Not copied: ${err.message}`); process.exitCode = 1 })
