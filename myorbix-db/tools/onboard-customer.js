#!/usr/bin/env node
// Onboard a customer from the command line.
//
//   node tools/onboard-customer.js --name "MPM Demo" --db demo_orbix --line "Line 1"
//
// --name   customer name (required)
// --db     database name; default <customername>_orbix
// --line   a line name; repeat for more lines (at least one)
// --full   full version (default lite)
// --dry-run  check the settings and show the plan; touches no database
//
// Settings: config/orbix-context.xml + config/orbix.properties (as SandMan's
// appContext.xml + sandman.properties). The password is never printed.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadConfig } from '../lib/config.js'
import { validateRequest, onboardCustomer } from '../lib/onboard.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function main () {
  const { values } = parseArgs({
    options: {
      name: { type: 'string' },
      db: { type: 'string' },
      line: { type: 'string', multiple: true },
      full: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false }
    }
  })
  const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
  const req = validateRequest(
    { name: values.name, dbName: values.db, lines: values.line, fullVersion: values.full }, cfg.dbSuffix)
  const schemaSql = readFileSync(join(ROOT, cfg.schemaFile), 'utf8')

  console.log(`Customer : ${req.name} (${req.fullVersion ? 'full' : 'lite'})`)
  console.log(`Database : ${req.dbName} on ${cfg.host}:${cfg.port}, login ${cfg.user}`)
  console.log(`Lines    : ${req.lines.join(', ')}`)
  console.log(`Central  : ${cfg.centralDb}`)
  if (values['dry-run']) {
    console.log('Dry run: nothing was changed.')
    return Promise.resolve()
  }
  return onboardCustomer(cfg, req, schemaSql, { log: (m) => console.log(`  - ${m}`) })
    .then((r) => console.log(`Done. Customer pkey ${r.customerPkey}, database ${r.dbName}.`))
}

try {
  await main()
} catch (err) {
  console.error(`Onboarding failed: ${err.message}`)
  process.exitCode = 1
}
