// Keeps a database the same as its schema file, at every server start (24 Dec):
//   schema/central-extra.sql   -> the central database (super admin side)
//   schema/customer-schema.sql -> every customer database (<name>_orbix)
//
// FIRST a full backup of the database is taken (lib/db-backup.js); if it cannot be made, nothing is changed.
// Then, table by table, the database is made the same as the file:
//   - a table in the file but not in the database: created (with the file's default rows);
//   - a column missing: added in its place; a column whose type, NULL, default or comment differs: changed;
//   - an index or foreign key missing: added;
//   - a column or table no longer in the file: dropped (its data is in the backup).
// Rows of existing tables are never changed. A RENAME needs a named update in lib/schema-updates.js (they run
// first): from the file alone a rename looks like "drop the old column, add an empty new one".
//
// A database whose file has not changed since its last good check is skipped, so restarts stay quick.
import { createHash } from 'node:crypto'
import { CENTRAL_LOG_SQL, CUSTOMER_LOG_SQL, runUpdates } from './schema-updates.js'

const SYNC_VERSION = 2 // raise when this file's rules change, so every database is checked again
const MAX_TABLE_DROPS = 10 // more than this at once looks like a broken file: tables are then left and logged
const CHECK_NAME = 'schema file check'
const TMP = '__orbix_schema_check'

// ---- reading the file ----

/** The file's statements, comments removed, split on ; outside quotes. */
export function splitStatements (sql) {
  const out = []
  let cur = ''
  const s = String(sql)
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    const n = s[i + 1]
    if (c === '-' && n === '-' && /\s/.test(s[i + 2] ?? ' ')) { while (i < s.length && s[i] !== '\n') i++; cur += '\n'; continue }
    if (c === '#') { while (i < s.length && s[i] !== '\n') i++; cur += '\n'; continue }
    if (c === '/' && n === '*') { i = s.indexOf('*/', i + 2); if (i < 0) i = s.length; else i++; cur += ' '; continue }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1
      for (; j < s.length; j++) {
        if (s[j] === '\\' && c !== '`') { j++; continue }
        if (s[j] === c) { if (s[j + 1] === c) { j++; continue } break }
      }
      cur += s.slice(i, j + 1)
      i = j
      continue
    }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** Splits text on commas that are not inside brackets or quotes. */
function splitTopLevel (text) {
  const parts = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1
      for (; j < text.length; j++) {
        if (text[j] === '\\' && c !== '`') { j++; continue }
        if (text[j] === c) { if (text[j + 1] === c) { j++; continue } break }
      }
      cur += text.slice(i, j + 1)
      i = j
      continue
    }
    if (c === '(') depth++
    if (c === ')') depth--
    if (c === ',' && depth === 0) { parts.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  if (cur.trim()) parts.push(cur.trim())
  return parts
}

const unq = (name) => String(name).replace(/`/g, '').trim()
const colList = (text) => text.split(',').map((c) => unq(c).replace(/\(\d+\)$/, '').toLowerCase()).join(',')

/** One table body item: { kind: column|primary|index|fk|check, name, text, ... }. */
function parseItem (text) {
  const t = text.replace(/\s+/g, ' ').trim()
  if (/^PRIMARY KEY\b/i.test(t)) return { kind: 'primary', text }
  let m = /^(?:UNIQUE|FULLTEXT|SPATIAL)?\s*(?:KEY|INDEX)?\s*`?(\w+)?`?\s*\(/i.exec(t)
  if (/^(UNIQUE|KEY|INDEX|FULLTEXT|SPATIAL)\b/i.test(t)) return { kind: 'index', name: m && m[1] && !/^(KEY|INDEX)$/i.test(m[1]) ? m[1] : null, text }
  m = /^CONSTRAINT\s+`?(\w+)`?\s+(FOREIGN KEY|CHECK|UNIQUE)/i.exec(t)
  if (m) {
    if (/^UNIQUE/i.test(m[2])) return { kind: 'index', name: m[1], text }
    if (/^CHECK/i.test(m[2])) return { kind: 'check', name: m[1], text }
    const f = /FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+`?(\w+)`?/i.exec(t)
    return { kind: 'fk', name: m[1], cols: colList(f[1]), ref: f[2].toLowerCase(), text }
  }
  if (/^(CHECK|FOREIGN KEY)\b/i.test(t)) return { kind: 'check', name: null, text }
  m = /^`?(\w+)`?\s/.exec(t)
  return { kind: 'column', name: m[1], text }
}

/** The file as tables (in order), extra foreign keys from ALTER TABLE, default rows and session settings. */
export function parseSchema (sql) {
  const tables = []
  const alters = []
  const inserts = []
  const settings = []
  const other = []
  for (const st of splitStatements(sql)) {
    const head = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*\(/i.exec(st)
    if (head) {
      let depth = 0
      let end = -1
      for (let i = head[0].length - 1; i < st.length; i++) {
        if (st[i] === '(') depth++
        else if (st[i] === ')') { depth--; if (depth === 0) { end = i; break } }
        else if (st[i] === "'") { i = st.indexOf("'", i + 1); while (st[i + 1] === "'") i = st.indexOf("'", i + 2) }
      }
      const body = st.slice(head[0].length, end)
      tables.push({
        name: head[1].toLowerCase(),
        create: st.replace(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?/i, 'CREATE TABLE IF NOT EXISTS '),
        items: splitTopLevel(body).map(parseItem),
        options: st.slice(end + 1).trim()
      })
      continue
    }
    const alter = /^ALTER\s+TABLE\s+`?(\w+)`?\s+ADD\s+(CONSTRAINT[\s\S]+)$/i.exec(st)
    if (alter) { alters.push({ table: alter[1].toLowerCase(), item: parseItem(alter[2]) }); continue }
    const ins = /^INSERT\s+(IGNORE\s+)?INTO\s+`?(\w+)`?/i.exec(st)
    if (ins) { inserts.push({ table: ins[2].toLowerCase(), always: !!ins[1], sql: st }); continue }
    if (/^SET\s/i.test(st)) { settings.push(st); continue }
    if (/^(CREATE\s+DATABASE|USE)\s/i.test(st)) continue
    other.push(st.slice(0, 60))
  }
  return { tables, alters, inserts, settings, other }
}

// ---- comparing with the database ----

const showColumns = async (conn, table) => (await conn.query(`SHOW FULL COLUMNS FROM \`${table}\``))[0]
// a TEMPORARY table reports an empty Extra as the text NULL
const norm = (f, v) => f === 'Extra' ? (v == null || v === 'NULL' ? '' : String(v).toLowerCase().replace('default_generated', '').trim()) : String(v ?? '')
const COMPARED = ['Type', 'Null', 'Default', 'Extra', 'Comment']
const columnDiff = (want, real) => COMPARED.filter((f) => norm(f, want[f]) !== norm(f, real[f])).map((f) => f.toLowerCase())

async function existingFks (conn, table) {
  const [rows] = await conn.query(`SELECT constraint_name AS name, referenced_table_name AS ref,
      GROUP_CONCAT(LOWER(column_name) ORDER BY ordinal_position) AS cols
    FROM information_schema.key_column_usage
    WHERE table_schema = DATABASE() AND table_name = ? AND referenced_table_name IS NOT NULL
    GROUP BY constraint_name, referenced_table_name`, [table])
  return rows.map((r) => ({ name: String(r.name).toLowerCase(), ref: String(r.ref).toLowerCase(), cols: r.cols }))
}
const fkMissing = (fks, fk) => !fks.some((x) => x.name === fk.name.toLowerCase() || (x.cols === fk.cols && x.ref === fk.ref))

/**
 * What it takes to make the database match the file: { steps: [{ table, what, sql, created? }], notes: [] }.
 * Reads only (the comparison table it makes is TEMPORARY and dropped again).
 */
export async function planSync (conn, schema) {
  const [rows] = await conn.query('SELECT LOWER(table_name) AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = ?', ['BASE TABLE'])
  const have = new Set(rows.map((r) => r.t))
  const steps = []
  const notes = []
  for (const t of schema.tables) {
    if (!have.has(t.name)) { steps.push({ table: t.name, what: `create table ${t.name}`, sql: t.create, created: true }); continue }
    const real = await showColumns(conn, t.name)
    const realBy = new Map(real.map((c) => [c.Field.toLowerCase(), c]))
    // the file's version of the table, made as a temporary table, gives MySQL's own spelling of each column
    const tmpItems = t.items.filter((i) => i.kind === 'column' || i.kind === 'primary' || (i.kind === 'index' && !/^CONSTRAINT/i.test(i.text)))
    await conn.query(`DROP TEMPORARY TABLE IF EXISTS ${TMP}`)
    let want
    try {
      await conn.query(`CREATE TEMPORARY TABLE ${TMP} (${tmpItems.map((i) => i.text).join(',\n')}) ${t.options}`)
      want = await showColumns(conn, TMP)
    } catch (err) {
      notes.push(`${t.name}: could not compare (${err.message})`)
      continue
    } finally {
      await conn.query(`DROP TEMPORARY TABLE IF EXISTS ${TMP}`)
    }
    const fileCols = t.items.filter((i) => i.kind === 'column')
    let prev = null
    for (const col of fileCols) {
      const key = col.name.toLowerCase()
      const w = want.find((c) => c.Field.toLowerCase() === key)
      const r = realBy.get(key)
      if (!r) {
        steps.push({ table: t.name, what: `${t.name}: add column ${col.name}`, sql: `ALTER TABLE \`${t.name}\` ADD COLUMN ${col.text} ${prev ? 'AFTER `' + prev + '`' : 'FIRST'}` })
      } else if (w && columnDiff(w, r).length) {
        const diff = columnDiff(w, r)
        steps.push({ table: t.name, what: `${t.name}.${col.name}: change ${diff.join(', ')}`, sql: `ALTER TABLE \`${t.name}\` MODIFY COLUMN ${col.text}` })
      }
      prev = col.name
    }
    const fileNames = new Set(fileCols.map((c) => c.name.toLowerCase()))
    const gone = real.filter((c) => !fileNames.has(c.Field.toLowerCase())).map((c) => c.Field)
    if (gone.length) {
      // a foreign key on a column being dropped goes first (unless the file still has that key)
      const fileFks = new Set(t.items.filter((x) => x.kind === 'fk').map((x) => x.name.toLowerCase()))
      const goneSet = new Set(gone.map((c) => c.toLowerCase()))
      for (const fk of await existingFks(conn, t.name)) {
        if (!fileFks.has(fk.name) && fk.cols.split(',').some((c) => goneSet.has(c))) {
          steps.push({ table: t.name, what: `${t.name}: drop foreign key ${fk.name}`, sql: `ALTER TABLE \`${t.name}\` DROP FOREIGN KEY \`${fk.name}\``, drop: true })
        }
      }
      for (const c of gone) steps.push({ table: t.name, what: `${t.name}: drop column ${c}`, sql: `ALTER TABLE \`${t.name}\` DROP COLUMN \`${c}\``, drop: true })
    }
    const [idx] = await conn.query(`SHOW INDEX FROM \`${t.name}\``)
    const idxNames = new Set(idx.map((i) => String(i.Key_name).toLowerCase()))
    for (const i of t.items.filter((x) => x.kind === 'index' && x.name)) {
      if (!idxNames.has(i.name.toLowerCase())) steps.push({ table: t.name, what: `${t.name}: add index ${i.name}`, sql: `ALTER TABLE \`${t.name}\` ADD ${i.text}` })
    }
    const fks = await existingFks(conn, t.name)
    for (const fk of t.items.filter((x) => x.kind === 'fk')) {
      if (fkMissing(fks, fk)) steps.push({ table: t.name, what: `${t.name}: add foreign key ${fk.name}`, sql: `ALTER TABLE \`${t.name}\` ADD ${fk.text}` })
    }
  }
  // foreign keys the file adds with ALTER TABLE (two tables pointing at each other)
  for (const a of schema.alters) {
    if (a.item.kind !== 'fk') continue
    if (!have.has(a.table) || fkMissing(await existingFks(conn, a.table), a.item)) {
      steps.push({ table: a.table, what: `${a.table}: add foreign key ${a.item.name}`, sql: `ALTER TABLE \`${a.table}\` ADD ${a.item.text}`, late: true })
    }
  }
  const fileTables = new Set(schema.tables.map((t) => t.name))
  const extraTables = [...have].filter((t) => !fileTables.has(t)).sort()
  if (extraTables.length > MAX_TABLE_DROPS) {
    notes.push(`${extraTables.length} tables are not in the file; that many at once looks like a mistake, so none was dropped: ${extraTables.join(', ')}`)
  } else {
    for (const t of extraTables) steps.push({ table: t, what: `drop table ${t}`, sql: `DROP TABLE \`${t}\``, drop: true })
  }
  return { steps, notes }
}

/** Applies the plan. A step that fails is logged and the rest go on. Returns { done: [], failed: [], created: [] }. */
export async function applySync (conn, schema, plan, log = () => {}) {
  const out = { done: [], failed: [], created: [] }
  for (const s of schema.settings) await conn.query(s)
  await conn.query('SET FOREIGN_KEY_CHECKS = 0') // tables may point at tables made further down the file
  try {
    // adds and changes, then the keys between tables, then what the file no longer has
    const ordered = [...plan.steps.filter((s) => !s.late && !s.drop), ...plan.steps.filter((s) => s.late), ...plan.steps.filter((s) => s.drop)]
    for (const step of ordered) {
      try {
        await conn.query(step.sql)
        out.done.push(step.what)
        if (step.created) out.created.push(step.table)
      } catch (err) {
        out.failed.push(`${step.what}: ${err.message}`)
        log(`could not ${step.what}: ${err.message}`)
      }
    }
    // default rows: INSERT IGNORE every time (adds new defaults, keeps what is there); plain INSERT only into a table just made
    const created = new Set(out.created)
    for (const ins of schema.inserts) {
      if (!ins.always && !created.has(ins.table)) continue
      try {
        const [res] = await conn.query(ins.sql)
        if (res.affectedRows) out.done.push(`${ins.table}: ${res.affectedRows} default row(s)`)
      } catch (err) {
        out.failed.push(`${ins.table} default rows: ${err.message}`)
        log(`could not add default rows to ${ins.table}: ${err.message}`)
      }
    }
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1')
  }
  return out
}

// ---- the whole check for one database ----

const logTable = (kind) => kind === 'central' ? 'applied_on' : 'applied_at'

/** Updates not yet recorded in this database that still have work to do (reads only). */
async function pendingUpdates (conn, updates, ctx) {
  const [rows] = await conn.query('SELECT name FROM schema_update')
  const done = new Set(rows.map((r) => r.name))
  const out = []
  for (const u of updates) {
    if (done.has(u.name)) continue
    try { if (await u.needed(conn, ctx)) out.push(u.name) } catch { out.push(u.name) } // runUpdates reports the problem
  }
  return out
}

const tableCount = async (conn) => Number((await conn.query(
  "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' AND table_name <> 'schema_update'"))[0][0].n)

/**
 * Brings one database up to date. conn: a connection on that database.
 * Order: is anything to do? -> full backup (an existing database is NOT changed without one) -> named updates
 * (renames, removals) -> the schema file. backup(database) -> Promise<{ file, bytes }>, from lib/db-backup.js.
 * Returns { skipped, refused, backup, applied, created, changed, failed, notes }.
 */
export async function updateDatabase (conn, { kind, sql, updates, ctx = {}, log = () => {}, force = false, backup = null }) {
  const schema = parseSchema(sql)
  if (!schema.tables.length) throw new Error('the schema file has no tables; nothing was changed')
  await conn.query(kind === 'central' ? CENTRAL_LOG_SQL : CUSTOMER_LOG_SQL)
  const none = { skipped: false, refused: null, backup: null, applied: [], failedUpdate: null, created: [], changed: [], failed: [], notes: [] }
  const sha = createHash('sha256').update(`${SYNC_VERSION}\n${sql}`).digest('hex')
  const [[last]] = await conn.query('SELECT detail FROM schema_update WHERE name = ?', [CHECK_NAME])
  const pending = await pendingUpdates(conn, updates, ctx)
  if (!force && !pending.length && last && last.detail === sha && await tableCount(conn) >= schema.tables.length - 1) {
    return { ...none, skipped: true }
  }
  const plan = await planSync(conn, schema)
  const out = { ...none, notes: plan.notes }
  if (pending.length || plan.steps.length) {
    if (await tableCount(conn) > 0) { // a new, empty database has nothing to lose
      const [[{ db }]] = await conn.query('SELECT DATABASE() AS db')
      try {
        if (!backup) throw new Error('no backup was set up')
        out.backup = await backup(db)
        log(`database ${db}: backup saved to ${out.backup.file} (${Math.round(out.backup.bytes / 1024)} KB)`)
      } catch (err) {
        out.refused = `backup failed, so nothing was changed: ${err.message}`
        return out
      }
    }
  }
  const named = await runUpdates(conn, updates, { kind, ctx, log }) // also records the updates with nothing to do
  out.applied = named.applied
  out.failedUpdate = named.failed
  const res = await applySync(conn, schema, named.applied.length ? await planSync(conn, schema) : plan, log)
  if (!res.failed.length && !named.failed) {
    await conn.query(`INSERT INTO schema_update (name, result, detail) VALUES (?, 'synced', ?)
      ON DUPLICATE KEY UPDATE result = 'synced', detail = VALUES(detail), ${logTable(kind)} = CURRENT_TIMESTAMP(3)`, [CHECK_NAME, sha])
  }
  return { ...out, created: res.created, changed: res.done.filter((d) => !d.startsWith('create table')), failed: res.failed }
}

/** One log line for a database's result. */
export function describeResult (label, r) {
  if (r.skipped) return `${label}: up to date (schema file unchanged)`
  if (r.refused) return `${label}: NOT changed - ${r.refused} (tried again at the next start)`
  const bits = []
  if (r.applied.length) bits.push(`${r.applied.length} update(s) applied`)
  if (r.created.length) bits.push(`${r.created.length} table(s) created`)
  if (r.changed.length) bits.push(`${r.changed.length} change(s): ${r.changed.slice(0, 12).join('; ')}${r.changed.length > 12 ? ' …' : ''}`)
  if (r.failed.length) bits.push(`${r.failed.length} FAILED (tried again at the next start)`)
  if (r.failedUpdate) bits.push(`update "${r.failedUpdate.name}" FAILED: ${r.failedUpdate.error}`)
  return `${label}: ${bits.length ? bits.join(', ') : 'matches the schema file'}`
}
