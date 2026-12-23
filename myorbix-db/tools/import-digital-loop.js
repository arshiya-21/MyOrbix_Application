#!/usr/bin/env node
// Copy a loop from Digital Loop (database digital_loop, same MySQL server) into a MyOrbix customer's line.
//
//   node tools/import-digital-loop.js                                   lists Digital Loop's loops
//   node tools/import-digital-loop.js --customer "MPM Infosoft" --line "DISA 230" --design dsg_...
//        [--process sand] [--replace] [--source-db digital_loop]
//
// What it copies, in one transaction on the customer's database:
//   * every version of the loop (version numbers, dates and authors kept); the one Digital Loop published is published
//     here, and the newest version is the working draft;
//   * the data connections the loop reads from, WITHOUT passwords, SSH keys or passphrases (Digital Loop keeps them
//     encrypted with its own key). Type them again on Administration → Data Connection; until then those readings
//     show "No data". A connection with the same name already on the customer is reused, not changed;
//   * every reading link is pointed at the new connection, so it reads live once the password is in.
// Needs read access to the source database: GRANT SELECT ON digital_loop.* TO 'orbix'@'localhost';
// Refuses to overwrite a loop already on that line and process unless --replace.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import mysql from 'mysql2/promise'
import { loadConfig } from '../lib/config.js'
import { createCentralPool, createCustomerPools } from '../lib/db.js'
import { listLines, validProcess, validateLayout, loopName } from '../lib/loops.js'
import { ENGINES } from '../lib/db-connect.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ACTOR = 'import: Digital Loop'

function args (argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    const k = a.slice(2)
    out[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true
  }
  return out
}

const newUid = () => 'cnx_' + randomUUID().replace(/-/g, '').slice(0, 20)
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|::1)$/i

async function main () {
  const a = args(process.argv.slice(2))
  const cfg = loadConfig(join(ROOT, 'config', 'orbix-context.xml'), join(ROOT, 'config', 'orbix.properties'))
  const sourceDb = String(a['source-db'] || 'digital_loop')
  if (!/^\w{1,64}$/.test(sourceDb)) throw new Error('--source-db must be a plain database name.')
  const src = await mysql.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password, database: sourceDb, dateStrings: true })
  try {
    if (!a.design) {
      const [rows] = await src.query(
        `SELECT d.id, d.foundry_name, d.line_name, d.name, d.status, COUNT(v.id) AS versions, MAX(v.created_at) AS newest
           FROM design d LEFT JOIN design_version v ON v.design_id = d.id GROUP BY d.id ORDER BY newest DESC`)
      console.log(`Loops in ${sourceDb}:`)
      console.table(rows)
      console.log('Copy one with: --customer "<name>" --line "<line>" --design <id> [--process sand] [--replace]')
      return
    }
    if (!a.customer || !a.line) throw new Error('Give --customer and --line as well.')
    const process = validProcess(a.process || 'sand')

    const [[design]] = await src.query('SELECT * FROM design WHERE id = ?', [a.design])
    if (!design) throw new Error(`There is no loop ${a.design} in ${sourceDb}.`)
    const [versions] = await src.query('SELECT id, version, layout, created_at, created_by FROM design_version WHERE design_id = ? ORDER BY version', [design.id])
    if (!versions.length) throw new Error('That loop has no versions.')

    const central = createCentralPool(cfg)
    const pools = createCustomerPools()
    try {
      const [[customer]] = await central.query('SELECT pkey, name, db_properties FROM customers WHERE name = ? AND deleted = 0', [a.customer])
      if (!customer) throw new Error(`There is no customer "${a.customer}".`)
      const line = (await listLines(central, customer.pkey)).find((l) => l.name.toLowerCase() === String(a.line).toLowerCase())
      if (!line) throw new Error(`"${a.customer}" has no active line "${a.line}".`)
      const pool = await pools.get(customer.pkey, customer.db_properties)

      // the connections the loop reads from (in any version)
      const used = new Set()
      for (const v of versions) for (const m of String(v.layout).matchAll(/conn_(con_[A-Za-z0-9]{6,40})/g)) used.add(m[1])
      const [sources] = used.size
        ? await src.query(`SELECT id, label, engine, host, port, database_name, username, use_tls, tunnel_host, tunnel_port, tunnel_user
                              FROM db_connection WHERE id IN (${[...used].map(() => '?').join(', ')})`, [...used])
        : [[]]

      const conn = await pool.getConnection()
      const report = { connections: [], versions: 0 }
      try {
        await conn.beginTransaction()
        const [[existing]] = await conn.query(
          'SELECT pkey FROM design WHERE customer_pkey = ? AND foundry_line_pkey = ? AND live_process = ? FOR UPDATE', [customer.pkey, line.pkey, process])
        if (existing && !a.replace) throw new Error(`${line.name} already has a "${process}" loop. Add --replace to overwrite it.`)
        if (existing) {
          await conn.query('UPDATE design SET published_version_pkey = NULL WHERE pkey = ?', [existing.pkey])
          await conn.query('DELETE FROM design_version WHERE design_pkey = ?', [existing.pkey])
          await conn.query('DELETE FROM design WHERE pkey = ?', [existing.pkey])
        }

        const map = new Map() // Digital Loop connection id → MyOrbix uid
        for (const s of sources) {
          if (!ENGINES.includes(s.engine)) throw new Error(`Connection "${s.label}" uses "${s.engine}", which MyOrbix does not know.`)
          const [[same]] = await conn.query('SELECT uid, foundry_line_pkey FROM db_connection WHERE customer_pkey = ? AND label = ? AND deleted = 0', [customer.pkey, s.label])
          if (same && same.foundry_line_pkey !== line.pkey) throw new Error(`"${s.label}" already exists on another line. Rename one of them first.`)
          if (same) { map.set(s.id, same.uid); report.connections.push({ name: s.label, action: 'reused (unchanged)' }); continue }
          const uid = newUid()
          await conn.query(
            `INSERT INTO db_connection (uid, customer_pkey, foundry_line_pkey, label, engine, host, port, database_name, username, password, use_tls,
                                        tunnel_host, tunnel_port, tunnel_user, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
            [uid, customer.pkey, line.pkey, s.label, s.engine, s.host, s.port, s.database_name, s.username, s.use_tls ? 1 : 0,
              s.tunnel_host || null, s.tunnel_host ? s.tunnel_port || 22 : null, s.tunnel_host ? s.tunnel_user : null, ACTOR])
          map.set(s.id, uid)
          report.connections.push({ name: s.label, action: 'added, password' + (s.tunnel_host ? ' and SSH key' : '') + ' needed', host: s.host + (LOCAL.test(s.host) ? ' (this computer)' : '') })
        }
        const missing = [...used].filter((id) => !map.has(id))
        const remap = (text) => {
          let t = String(text)
          for (const [from, to] of map) t = t.split(from).join(to)
          return t
        }

        let designPkey = null
        let publishedPkey = null
        let newest = null
        for (const v of versions) {
          const layoutText = validateLayout(JSON.parse(remap(v.layout))) // same checks as an autosave
          if (designPkey === null) {
            const [ins] = await conn.query(
              `INSERT INTO design (uid, customer_pkey, foundry_line_pkey, process_key, name, status, created_by)
               VALUES (?, ?, ?, ?, ?, 'draft', ?)`, [randomUUID(), customer.pkey, line.pkey, process, loopName(layoutText, process), ACTOR])
            designPkey = ins.insertId
          }
          const [vi] = await conn.query(
            `INSERT INTO design_version (uid, customer_pkey, foundry_line_pkey, design_pkey, version_no, layout, note, created_on, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [randomUUID(), customer.pkey, line.pkey, designPkey, v.version, layoutText, `Digital Loop version ${v.version} (${design.name})`,
              new Date(v.created_at), String(v.created_by || 'Digital Loop').slice(0, 160)])
          if (v.id === design.published_version_id) publishedPkey = vi.insertId
          newest = { text: layoutText, version: v.version }
          report.versions++
        }
        await conn.query(
          `UPDATE design SET name = ?, status = ?, published_version_pkey = ?, draft_layout = ?, draft_saved_on = NOW(), draft_saved_by = ?, last_updated_by = ?
            WHERE pkey = ?`,
          [loopName(newest.text, process), publishedPkey ? 'published' : 'draft', publishedPkey, newest.text, ACTOR, ACTOR, designPkey])
        await conn.commit()

        const pub = versions.find((v) => v.id === design.published_version_id)
        console.log(`Copied "${design.name}" (${design.foundry_name} · ${design.line_name}) to ${customer.name} · ${line.name} · ${process}:`)
        console.log(`  ${report.versions} versions; published: ${pub ? 'version ' + pub.version : 'none'}; working draft: version ${newest.version}`)
        if (report.connections.length) console.table(report.connections)
        if (missing.length) console.log(`  Not found in ${sourceDb} (readings stay unlinked): ${missing.join(', ')}`)
        console.log('  Next: Administration → Data Connection → Edit each connection, type its password (and SSH key), then Test.')
      } catch (err) {
        await conn.rollback().catch(() => {})
        throw err
      } finally {
        conn.release()
      }
    } finally {
      await central.end()
      await pools.closeAll()
    }
  } finally {
    await src.end()
  }
}

main().catch((err) => { console.error(`Not imported: ${err.message}`); process.exitCode = 1 })
