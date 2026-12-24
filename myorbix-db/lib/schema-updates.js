// Database updates applied by the server itself at every start (24 Dec), to the central database and to every
// customer database, so nobody has to run migration commands by hand.
//
// Each update has a name, a check `needed(conn)` that looks at the database as it is, and `apply(conn, ctx)`.
// At start the server runs, in order, every update not yet recorded in that database's `schema_update` table:
//   - needed  -> applied, then recorded as 'applied'
//   - not needed (a new database built from the schema files already has it) -> recorded as 'already'
//   - failed  -> logged and NOT recorded, so the next start tries again; later updates of that database wait.
//
// To change the database from now on:
//   - adding, changing or removing tables, columns, indexes, keys or default rows: only change the schema file
//     (schema/central-extra.sql or schema/customer-schema.sql); lib/schema-sync.js does the rest at the next start,
//     after a full backup of each database;
//   - renaming a column or table: change the schema file AND add an update at the END of CENTRAL_UPDATES or
//     CUSTOMER_UPDATES below, so the data moves (the file alone would drop the old column and add an empty new one).
// Never rename or remove an update that has shipped: its name is what databases remember.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { indexVersion, layoutFacts, setMonitorTags } from './loops.js'
import { LIBRARY_TABLES_SQL } from './video-library.js'

// ---- the record of updates, one table per database (central naming / customer naming) ----
export const CENTRAL_LOG_SQL = `CREATE TABLE IF NOT EXISTS schema_update (
  pkey        INT          NOT NULL AUTO_INCREMENT,
  name        VARCHAR(120) NOT NULL  COMMENT 'the update''s name in lib/schema-updates.js',
  result      VARCHAR(10)  NOT NULL  COMMENT 'applied = changed by the server; already = the database had it',
  detail      VARCHAR(500) NULL,
  applied_on  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (pkey),
  UNIQUE KEY uq_schema_update_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Database updates the server has applied (lib/schema-updates.js)'`
export const CUSTOMER_LOG_SQL = `CREATE TABLE IF NOT EXISTS schema_update (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(120)    NOT NULL  COMMENT 'the update''s name in lib/schema-updates.js',
  result      VARCHAR(10)     NOT NULL  COMMENT 'applied = changed by the server; already = the database had it',
  detail      VARCHAR(500)    NULL,
  applied_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_schema_update_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Database updates the server has applied (lib/schema-updates.js)'`

// ---- small helpers on the connection's current database ----
const tablesOf = async (conn) => new Set((await conn.query(
  'SELECT LOWER(table_name) AS t FROM information_schema.tables WHERE table_schema = DATABASE()'))[0].map((r) => r.t))
const columnsOf = async (conn, table) => new Set((await conn.query(
  'SELECT LOWER(column_name) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?', [table]))[0].map((r) => r.c))
const hasIndex = async (conn, table, index) => Number((await conn.query(
  'SELECT COUNT(*) AS n FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?',
  [table, index]))[0][0].n) > 0
const columnType = async (conn, table, column) => ((await conn.query(
  'SELECT data_type AS t FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
  [table, column]))[0][0] || {}).t || null

// =================================================================================================================
// Central database
// =================================================================================================================

// central naming (key pkey, links <table>_pkey as INT like users / customers, times *_on): [table, [[old, new, definition]]]
const CENTRAL_RENAMES = [
  ['user_session', [
    ['id', 'pkey', 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT'],
    ['user_id', 'user_pkey', "INT NOT NULL COMMENT 'super_admin_user.pkey or users.pkey'"],
    ['customer_id', 'customer_pkey', 'INT NULL'],
    ['acting_super_admin_id', 'acting_super_admin_pkey', "INT NULL COMMENT 'set when a super admin opens a customer''s Orbix as this user'"],
    ['created_at', 'created_on', 'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)'],
    ['last_seen_at', 'last_seen_on', 'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)'],
    ['expires_at', 'expires_on', 'DATETIME(3) NOT NULL'],
    ['ended_at', 'ended_on', 'DATETIME(3) NULL']]],
  ['user_token', [
    ['id', 'pkey', 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT'],
    ['user_id', 'user_pkey', "INT NOT NULL COMMENT 'super_admin_user.pkey or users.pkey'"],
    ['created_by', 'created_by_pkey', "INT NULL COMMENT 'pkey of who sent it'"],
    ['created_at', 'created_on', 'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)'],
    ['expires_at', 'expires_on', 'DATETIME(3) NOT NULL'],
    ['used_at', 'used_on', 'DATETIME(3) NULL'],
    ['revoked_at', 'revoked_on', 'DATETIME(3) NULL']]],
  ['login_history', [
    ['id', 'pkey', 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT'],
    ['user_id', 'user_pkey', "INT NULL COMMENT 'NULL when the user name was not found'"],
    ['customer_id', 'customer_pkey', 'INT NULL'],
    ['session_id', 'session_pkey', "BIGINT UNSIGNED NULL COMMENT 'user_session.pkey when the sign-in succeeded'"],
    ['login_at', 'login_on', 'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)'],
    ['logout_at', 'logout_on', 'DATETIME(3) NULL']]],
  ['module_usage', [
    ['id', 'pkey', 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT'],
    ['session_id', 'session_pkey', "BIGINT UNSIGNED NOT NULL COMMENT 'user_session.pkey'"],
    ['customer_id', 'customer_pkey', 'INT NOT NULL'],
    ['user_id', 'user_pkey', 'INT NOT NULL'],
    ['plant_id', 'plant_pkey', "BIGINT UNSIGNED NULL COMMENT 'plant.id in the customer''s database'"],
    ['opened_at', 'opened_on', 'DATETIME(3) NOT NULL'],
    ['closed_at', 'closed_on', 'DATETIME(3) NULL']]],
  ['user_activity', [
    ['id', 'pkey', 'BIGINT UNSIGNED NOT NULL AUTO_INCREMENT'],
    ['user_id', 'user_pkey', "INT NOT NULL COMMENT 'super_admin_user.pkey or users.pkey'"],
    ['customer_id', 'customer_pkey', "INT NULL COMMENT 'the customer the action was about; NULL = platform-wide'"],
    ['session_id', 'session_pkey', "BIGINT UNSIGNED NULL COMMENT 'user_session.pkey'"],
    ['acting_super_admin_id', 'acting_super_admin_pkey', "INT NULL COMMENT 'set when a super admin did it while viewing as a customer user'"],
    ['entity_id', 'entity_pkey', "BIGINT UNSIGNED NULL COMMENT 'key of that entity (central pkey or customer-database id)'"],
    ['created_at', 'created_on', 'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)']]],
  ['equipment_symbol', [
    ['updated_on', 'last_updated_on', 'DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)'],
    ['updated_by', 'last_updated_by', 'VARCHAR(160) NULL']]]
]

/** What the central-naming update still has to do here: [{ what, sql }] (empty = done). */
export async function centralNamingSteps (conn) {
  const tables = await tablesOf(conn)
  const steps = []
  for (const [t, cols] of CENTRAL_RENAMES) {
    if (!tables.has(t)) continue
    const have = await columnsOf(conn, t)
    const todo = cols.filter(([from, to]) => have.has(from) && !have.has(to))
    if (todo.length) {
      steps.push({
        what: `${t}: ${todo.map(([f, n]) => f + ' → ' + n).join(', ')}`,
        sql: [`ALTER TABLE \`${t}\` ` + todo.map(([from, to, def]) => `CHANGE COLUMN \`${from}\` \`${to}\` ${def}`).join(', ')]
      })
    }
  }
  if (tables.has('login_history') && (await columnsOf(conn, 'login_history')).has('session_pkey') &&
      !(await hasIndex(conn, 'login_history', 'idx_login_history_session'))) {
    steps.push({ what: 'login_history: index on session_pkey', sql: ['ALTER TABLE login_history ADD KEY idx_login_history_session (session_pkey)'] })
  }
  if (tables.has('customer_process') && (await columnType(conn, 'customer_process', 'customer_pkey')) !== 'int') {
    steps.push({ what: 'customer_process.customer_pkey → INT', sql: ["ALTER TABLE customer_process MODIFY COLUMN customer_pkey INT NOT NULL COMMENT 'customers.pkey'"] })
  }
  if (tables.has('library_video') && (await columnsOf(conn, 'library_video')).has('id')) {
    const [[v]] = await conn.query('SELECT (SELECT COUNT(*) FROM library_video) + (SELECT COUNT(*) FROM library_section) AS n')
    if (v.n > 0) throw new Error('the video library holds videos in the old layout (id / section_id); move them by hand')
    steps.push({ what: 'video library tables rebuilt (pkey / section_pkey / created_on)', sql: ['DROP TABLE library_video', 'DROP TABLE library_section', ...LIBRARY_TABLES_SQL] })
  }
  return steps
}

// customer tables the old "demo account" start-up step copied into the central database
const SEEDED = new Set(['app_setting', 'maintenance_master', 'notification_recipient', 'notification_rule', 'work_order_type'])
const customerTableNames = (customerSql) => [...String(customerSql).matchAll(/^\s*CREATE TABLE (?:IF NOT EXISTS )?`?(\w+)`?/gim)]
  .map((m) => m[1].toLowerCase()).concat(['loop_alert'])

/** Customer tables found in the central database; throws when one holds more than its default rows. */
export async function strayCustomerTables (conn, customerSql) {
  const tables = await tablesOf(conn)
  const stray = customerTableNames(customerSql).filter((t) => tables.has(t) && t !== 'schema_update')
  const holding = []
  for (const t of stray) {
    const [[c]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${t}\``)
    if (c.n > 0 && !SEEDED.has(t)) holding.push(`${t} (${c.n} rows)`)
  }
  if (holding.length) throw new Error(`customer tables in the central database hold data, so they were left: ${holding.join(', ')}`)
  return stray
}

export const CENTRAL_UPDATES = Object.freeze([
  {
    name: '2026-12-24 central naming: pkey, <table>_pkey, *_on',
    needed: async (conn) => (await centralNamingSteps(conn)).length > 0,
    apply: async (conn) => {
      const steps = await centralNamingSteps(conn)
      for (const s of steps) for (const sql of s.sql) await conn.query(sql)
      return steps.map((s) => s.what).join('; ')
    }
  },
  {
    name: '2026-12-24 central: no customer tables',
    needed: async (conn, ctx) => (await strayCustomerTables(conn, ctx.customerSql)).length > 0,
    apply: async (conn, ctx) => {
      const stray = await strayCustomerTables(conn, ctx.customerSql)
      await conn.query('SET FOREIGN_KEY_CHECKS = 0')
      try { for (const t of stray) await conn.query(`DROP TABLE \`${t}\``) } finally { await conn.query('SET FOREIGN_KEY_CHECKS = 1') }
      return `dropped ${stray.length} customer tables`
    }
  },
  {
    name: '2026-12-24 central: drop unused asset, platform_setting',
    needed: async (conn) => { const t = await tablesOf(conn); return t.has('asset') || t.has('platform_setting') },
    apply: async (conn) => {
      const t = await tablesOf(conn)
      const gone = ['asset', 'platform_setting'].filter((n) => t.has(n))
      for (const n of gone) await conn.query(`DROP TABLE \`${n}\``)
      return `dropped ${gone.join(', ')}`
    }
  }
])

// =================================================================================================================
// Customer databases (<name>_orbix)
// =================================================================================================================

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

/** Fills the loop columns and tag indexes from the stored drawings (never changes a drawing). names(pkeys) -> Map. */
export async function indexLoopVersions (conn, names = async () => new Map()) {
  const [loops] = await conn.query('SELECT id, process_key, draft_layout, draft_saved_by, published_version_id FROM process_loop')
  const [versions] = await conn.query('SELECT id, loop_id, created_by, created_by_name, note, layout FROM process_loop_version')
  const who = await names(versions.map((v) => v.created_by).concat(loops.map((l) => l.draft_saved_by)).filter((p) => p != null))
  const processOf = new Map(loops.map((l) => [l.id, l.process_key]))
  let links = 0
  for (const v of versions) {
    links += (await indexVersion(conn, v.id, v.layout, processOf.get(v.loop_id))).bindings.length
    const imported = /^Digital Loop version \d+ \(.*, by (.+)\)$/.exec(v.note || '')
    const byName = v.created_by != null && who.has(Number(v.created_by)) ? who.get(Number(v.created_by)) : imported ? imported[1].slice(0, 160) : null
    if (byName && byName !== v.created_by_name) await conn.query('UPDATE process_loop_version SET created_by_name = ? WHERE id = ?', [byName, v.id])
  }
  for (const l of loops) {
    await conn.query('UPDATE process_loop SET draft_sha256 = ? WHERE id = ?', [l.draft_layout ? sha256(l.draft_layout) : null, l.id])
    if (l.draft_saved_by != null && who.has(Number(l.draft_saved_by))) {
      await conn.query('UPDATE process_loop SET draft_saved_by_name = ? WHERE id = ?', [who.get(Number(l.draft_saved_by)), l.id])
    }
    const pub = versions.find((v) => v.id === l.published_version_id)
    await setMonitorTags(conn, l.id, pub ? layoutFacts(pub.layout, l.process_key).monitor : [], null)
  }
  return { loops: loops.length, versions: versions.length, links }
}

export const CUSTOMER_UPDATES = Object.freeze([
  {
    name: '2026-12-24 loop versions: names, counts, fingerprints, tag index',
    needed: async (conn) => { const c = await columnsOf(conn, 'process_loop_version'); return c.size > 0 && !c.has('loop_name') },
    apply: async (conn, ctx) => {
      const loop = await columnsOf(conn, 'process_loop')
      if (!loop.has('draft_saved_by_name')) {
        await conn.query(`ALTER TABLE process_loop
          ADD COLUMN draft_saved_by_name VARCHAR(160) NULL COMMENT 'name of who saved the draft, as shown' AFTER draft_saved_by,
          ADD COLUMN draft_sha256 CHAR(64) NULL COMMENT 'SHA-256 of draft_layout' AFTER draft_saved_by_name`)
        await conn.query('UPDATE process_loop SET draft_saved_by_name = draft_saved_by, draft_saved_by = CAST(updated_by AS CHAR)')
        await conn.query("ALTER TABLE process_loop MODIFY COLUMN draft_saved_by BIGINT UNSIGNED NULL COMMENT 'users.pkey (orbix) of who saved the draft'")
      }
      await conn.query(`ALTER TABLE process_loop_version
        ADD COLUMN loop_name VARCHAR(200) NULL COMMENT 'the loop''s name in this version' AFTER version_no,
        ADD COLUMN equipment_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER layout,
        ADD COLUMN stream_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER equipment_count,
        ADD COLUMN tag_count INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'data tags defined in the loop' AFTER stream_count,
        ADD COLUMN layout_bytes INT UNSIGNED NOT NULL DEFAULT 0 AFTER tag_count,
        ADD COLUMN layout_sha256 CHAR(64) NULL COMMENT 'SHA-256 of layout' AFTER layout_bytes,
        ADD COLUMN created_by_name VARCHAR(160) NULL COMMENT 'name of who published it, as shown' AFTER created_by`)
      const r = await indexLoopVersions(conn, ctx.userNames)
      return `${r.loops} loop(s), ${r.versions} version(s), ${r.links} tag link(s) indexed`
    }
  }
])

// =================================================================================================================
// Running them
// =================================================================================================================

/**
 * Applies the updates not yet recorded in this database, in order. conn: a connection on that database.
 * Returns { applied: [names], already: [names], failed: { name, error } | null }.
 */
export async function runUpdates (conn, updates, { kind, ctx = {}, log = () => {} }) {
  await conn.query(kind === 'central' ? CENTRAL_LOG_SQL : CUSTOMER_LOG_SQL)
  const [rows] = await conn.query('SELECT name FROM schema_update')
  const done = new Set(rows.map((r) => r.name))
  const out = { applied: [], already: [], failed: null }
  for (const u of updates) {
    if (done.has(u.name)) continue
    try {
      if (await u.needed(conn, ctx)) {
        const detail = await u.apply(conn, ctx)
        await conn.query('INSERT INTO schema_update (name, result, detail) VALUES (?, ?, ?)', [u.name, 'applied', String(detail ?? '').slice(0, 500) || null])
        out.applied.push(u.name)
        log(`applied "${u.name}"${detail ? ': ' + detail : ''}`)
      } else {
        await conn.query('INSERT INTO schema_update (name, result) VALUES (?, ?)', [u.name, 'already'])
        out.already.push(u.name)
      }
    } catch (err) {
      out.failed = { name: u.name, error: err.message }
      log(`could not apply "${u.name}": ${err.message} (tried again at the next start)`)
      break // later updates may build on this one
    }
  }
  return out
}

/** The customer schema text, for the central update that recognises stray customer tables. */
export const readCustomerSql = (path) => readFileSync(path, 'utf8')
