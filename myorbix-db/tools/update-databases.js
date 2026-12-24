#!/usr/bin/env node
// Brings the central database and every customer database up to date from the schema files, the same check the
// server runs at every start. Useful to see what a change to a schema file will do before restarting.
//
//   npm run db:update               apply (same as a server restart)
//   npm run db:update -- --dry-run  only list what would change; changes nothing
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { loadConfig } from '../lib/config.js'
import { parseJdbcUrl, secureOptions } from '../lib/db.js'
import { updateAllDatabases, CENTRAL_SCHEMA_FILE } from '../lib/central-setup.js'
import { parseSchema, planSync } from '../lib/schema-sync.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
const centralSql = readFileSync(join(ROOT, CENTRAL_SCHEMA_FILE), 'utf8')
const customerSql = readFileSync(join(ROOT, cfg.schemaFile), 'utf8')
const log = (m) => console.log(m)

if (!process.argv.includes('--dry-run')) {
  await updateAllDatabases(cfg, { centralSql, customerSql, log, force: true })
  process.exit(0)
}

const connect = (database) => mysql.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database, ...secureOptions(cfg.host) })
async function show (database, sql) {
  const conn = await connect(database)
  try {
    const plan = await planSync(conn, parseSchema(sql))
    console.log(`${database}: ${plan.steps.length ? plan.steps.length + ' change(s)' : 'matches the schema file'}`)
    for (const s of plan.steps) console.log(`  - ${s.what}`)
    for (const n of plan.notes) console.log(`  note: ${n}`)
  } finally { await conn.end() }
}
console.log('Dry run: nothing is changed. (Named renames and removals in lib/schema-updates.js run first at a real start.)')
await show(cfg.centralDb, centralSql)
const central = await connect(cfg.centralDb)
const [customers] = await central.query('SELECT name, db_properties FROM customers WHERE db_properties IS NOT NULL ORDER BY pkey')
await central.end()
for (const c of customers) {
  try {
    const props = typeof c.db_properties === 'string' ? JSON.parse(c.db_properties) : c.db_properties
    await show(parseJdbcUrl(props?.url).database, customerSql)
  } catch (err) { console.log(`${c.name}: could not be checked - ${err.message}`) }
}
