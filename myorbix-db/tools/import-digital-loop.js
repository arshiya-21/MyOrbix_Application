#!/usr/bin/env node
// Copy a loop from Digital Loop (database digital_loop, same MySQL server) into a MyOrbix customer's line.
//
//   node tools/import-digital-loop.js                                   lists Digital Loop's loops
//   node tools/import-digital-loop.js --customer "MPM Infosoft" --line "DISA 230" --design dsg_...
//        [--process sand] [--replace] [--source-db digital_loop] [--dl-env "A:/Digital Loop/backend/.env"]
//
// What it copies, in one transaction on the customer's database:
//   * every version of the loop (version numbers, dates and authors kept); the one Digital Loop published is published
//     here, and the newest version is the working draft;
//   * the data connections the loop reads from. 24 Dec: with Digital Loop's key (--dl-env "<Digital Loop>/backend/.env"
//     or DL_SECRET_KEY) their passwords, SSH keys and passphrases come too, sealed again with orbix.secret.key
//     (lib/digital-loop-secrets.js); without it they are left empty and must be typed on Data Management → Data
//     Connection. A connection with the same name already on the customer is reused, not changed (fill its secrets
//     with tools/copy-digital-loop-secrets.js);
//   * every reading link is pointed at the new connection, so it reads live once the password is in.
// Needs read access to the source database: GRANT SELECT ON digital_loop.* TO 'orbix'@'localhost';
// Refuses to overwrite a loop already on that line and process unless --replace.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'
import { loadConfig } from '../lib/config.js'
import { createCentralPool, createCustomerPools } from '../lib/db.js'
import { createHash } from 'node:crypto'
import { listLines, validProcess, validateLayout, loopName, indexVersion, setMonitorTags, pruneVersions } from '../lib/loops.js'
import { ENGINES } from '../lib/db-connect.js'
import { loadSecretKey } from '../lib/secret-box.js'
import { digitalLoopKey, digitalLoopKeyFromEnv, movedSecrets } from '../lib/digital-loop-secrets.js'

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
    // Digital Loop's key, when given: the connections' passwords and SSH keys are copied too
    const dlKey = a['dl-env'] ? digitalLoopKeyFromEnv(String(a['dl-env'])) : globalThis.process.env.DL_SECRET_KEY ? digitalLoopKey(globalThis.process.env.DL_SECRET_KEY) : null
    if (dlKey && !loadSecretKey(join(ROOT, 'config', 'orbix.properties'))) throw new Error('orbix.secret.key is not set in orbix.properties, so the passwords cannot be stored.')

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
        ? await src.query(`SELECT id, label, engine, host, port, database_name, username, use_tls, tunnel_host, tunnel_port, tunnel_user,
                                   password, tunnel_private_key, tunnel_public_key, tunnel_passphrase
                              FROM db_connection WHERE id IN (${[...used].map(() => '?').join(', ')})`, [...used])
        : [[]]

      const conn = await pool.getConnection()
      const report = { connections: [], versions: 0 }
      try {
        await conn.beginTransaction()
        const [[existing]] = await conn.query(
          'SELECT id FROM process_loop WHERE line_id = ? AND process_key = ? FOR UPDATE', [line.pkey, process])
        if (existing && !a.replace) throw new Error(`${line.name} already has a "${process}" loop. Add --replace to overwrite it.`)
        if (existing) {
          await conn.query('UPDATE process_loop SET published_version_id = NULL WHERE id = ?', [existing.id])
          await conn.query('DELETE FROM process_loop_version WHERE loop_id = ?', [existing.id])
          await conn.query('DELETE FROM process_loop WHERE id = ?', [existing.id])
        }

        const map = new Map() // Digital Loop connection id → MyOrbix source id 'ds_<data_source.id>'
        for (const s of sources) {
          if (!ENGINES.includes(s.engine)) throw new Error(`Connection "${s.label}" uses "${s.engine}", which MyOrbix does not know.`)
          const [[same]] = await conn.query('SELECT id FROM data_source WHERE name = ?', [s.label])
          if (same) { map.set(s.id, 'ds_' + same.id); report.connections.push({ name: s.label, action: 'reused (unchanged)' }); continue }
          const sec = dlKey ? movedSecrets(dlKey, s) : {}
          const [ins] = await conn.query(
            `INSERT INTO data_source (name, engine, host, port, database_name, user_name, password_encrypted, use_tls, ssh_host, ssh_port, ssh_user,
                                      ssh_private_key_encrypted, ssh_public_key, ssh_passphrase_encrypted)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [s.label, s.engine, s.host, s.port, s.database_name, s.username, sec.password_encrypted ?? null, s.use_tls ? 1 : 0,
              s.tunnel_host || null, s.tunnel_host ? s.tunnel_port || 22 : null, s.tunnel_host ? s.tunnel_user : null,
              s.tunnel_host ? sec.ssh_private_key_encrypted ?? null : null, s.tunnel_host ? sec.ssh_public_key ?? null : null,
              s.tunnel_host ? sec.ssh_passphrase_encrypted ?? null : null])
          map.set(s.id, 'ds_' + ins.insertId)
          const need = [!sec.password_encrypted && 'password', s.tunnel_host && !sec.ssh_private_key_encrypted && 'SSH key'].filter(Boolean)
          report.connections.push({ name: s.label, action: need.length ? 'added, ' + need.join(' and ') + ' needed' : 'added with its password' + (s.tunnel_host ? ' and SSH key' : ''), host: s.host + (LOCAL.test(s.host) ? ' (this computer)' : '') })
        }
        const missing = [...used].filter((id) => !map.has(id))
        const remap = (text) => {
          let t = String(text)
          for (const [from, to] of map) t = t.split('conn_' + from).join(to) // the Studio's link.src: conn_<id> → ds_<id>
          return t
        }

        let loopId = null
        let publishedId = null
        let newest = null
        for (const v of versions) {
          const layoutText = validateLayout(JSON.parse(remap(v.layout))) // same checks as an autosave
          if (loopId === null) {
            const [ins] = await conn.query(
              `INSERT INTO process_loop (line_id, process_key, name, status) VALUES (?, ?, ?, 'draft')`,
              [line.pkey, process, loopName(layoutText, process)])
            loopId = ins.insertId
          }
          const [vi] = await conn.query(
            `INSERT INTO process_loop_version (loop_id, version_no, layout, note, created_by_name, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
            [loopId, v.version, layoutText, `Digital Loop version ${v.version} (${design.name}, by ${String(v.created_by || 'Digital Loop').slice(0, 80)})`,
              String(v.created_by || 'Digital Loop').slice(0, 160), new Date(v.created_at)])
          const facts = await indexVersion(conn, vi.insertId, layoutText, process)
          if (v.id === design.published_version_id) await setMonitorTags(conn, loopId, facts.monitor, null)
          if (v.id === design.published_version_id) publishedId = vi.insertId
          newest = { text: layoutText, version: v.version }
          report.versions++
        }
        await conn.query(
          `UPDATE process_loop SET name = ?, status = ?, published_version_id = ?, draft_layout = ?, draft_saved_at = NOW(3),
                                 draft_saved_by = NULL, draft_saved_by_name = ?, draft_sha256 = ?
            WHERE id = ?`,
          [loopName(newest.text, process), publishedId ? 'published' : 'draft', publishedId, newest.text, ACTOR,
            createHash('sha256').update(newest.text, 'utf8').digest('hex'), loopId])
        const trimmed = await pruneVersions(conn, loopId) // MyOrbix keeps the newest KEEP_VERSIONS (and the live one)
        if (trimmed) report.versions -= trimmed
        await conn.commit()

        const pub = versions.find((v) => v.id === design.published_version_id)
        console.log(`Copied "${design.name}" (${design.foundry_name} · ${design.line_name}) to ${customer.name} · ${line.name} · ${process}:`)
        console.log(`  ${report.versions} versions; published: ${pub ? 'version ' + pub.version : 'none'}; working draft: version ${newest.version}`)
        if (report.connections.length) console.table(report.connections)
        if (missing.length) console.log(`  Not found in ${sourceDb} (readings stay unlinked): ${missing.join(', ')}`)
        console.log(dlKey ? '  Next: Data Management → Data Connection → Test each connection.' : '  Next: Data Management → Data Connection → Edit each connection, type its password (and SSH key), then Test. Or run again with --dl-env "<Digital Loop>/backend/.env" to copy them.')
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
