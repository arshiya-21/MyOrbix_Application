#!/usr/bin/env node
// Apply one migration file to EVERY customer database (<name>_orbix), as listed in orbix_dev.customers.
//
//   node tools/migrate-customer-dbs.js <migration.sql> <table.column>
//
// <table.column> is the column the migration adds: a database that already has it is skipped,
// so the command can be run again safely. Uses the orbix_admin login from config/orbix.properties
// (the password is never printed). New customers get the change from customer_orbix_schema.sql.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { loadConfig } from '../lib/config.js'
import { createCentralPool, parseJdbcUrl, secureOptions } from '../lib/db.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const [file, marker] = process.argv.slice(2)
if (!file || !/^[a-z_]+\.[a-z_]+$/.test(marker ?? '')) {
  console.error('Usage: node tools/migrate-customer-dbs.js <migration.sql> <table.column>')
  process.exit(2)
}
const [table, column] = marker.split('.')
const sql = readFileSync(resolve(file), 'utf8')
const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
const central = createCentralPool(cfg)

let failed = 0
try {
  const [customers] = await central.query('SELECT pkey, name, db_properties FROM customers ORDER BY pkey')
  for (const c of customers) {
    let database
    try {
      const props = typeof c.db_properties === 'string' ? JSON.parse(c.db_properties) : c.db_properties
      database = parseJdbcUrl(props?.url).database
    } catch {
      console.log(`- ${c.name}: no database set up, skipped`)
      continue
    }
    const conn = await mysql.createConnection({
      host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database,
      multipleStatements: true, ...secureOptions(cfg.host)
    })
    try {
      const [[has]] = await conn.query(
        'SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?',
        [database, table, column])
      if (has.n > 0) { console.log(`- ${c.name} (${database}): already has ${marker}, skipped`); continue }
      await conn.query(sql)
      console.log(`- ${c.name} (${database}): applied`)
    } catch (e) {
      failed++
      console.log(`- ${c.name} (${database}): FAILED ${e.message}`)
    } finally {
      await conn.end()
    }
  }
} finally {
  await central.end()
}
process.exit(failed ? 1 : 0)
