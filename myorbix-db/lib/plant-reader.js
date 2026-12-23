// Reading plant data for Process View, from the databases on Administration → Data Connection (db_connection).
//
// Speed:
//   * one kept-open pool per connection (and one SSH tunnel under it), so a reading costs the query only, not a
//     new login. Pools close after IDLE_MS without use, and at once when the connection is edited or deleted;
//   * the table/column list is read once and kept for SCHEMA_TTL_MS;
//   * readings from the same table and row filter are read together: one query per group, never one per reading;
//   * at most GROUP_CONCURRENCY queries at a time per connection.
// Safety:
//   * which tables and columns are read comes from the loop stored on the server (see live-readings.js), never from
//     the browser, and every table and column is checked against the database's own column list before use;
//   * names are quoted for the engine, the row-filter value is a bound parameter, and every query returns one row.
import mysql from 'mysql2/promise'
import mssql from 'mssql'
import pg from 'pg'
import { checkTarget, openTunnel, dialect, friendly } from './db-connect.js'

const CONNECT_TIMEOUT_MS = 8000
const QUERY_TIMEOUT_MS = 10000
const IDLE_MS = 5 * 60 * 1000
const SCHEMA_TTL_MS = 5 * 60 * 1000
const SCHEMA_RECHECK_MS = 60 * 1000 // a reading naming an unknown table or column re-reads the list at most this often
const GROUP_CONCURRENCY = 6
const POOL_SIZE = 6
export const MAX_COLUMNS = 200000

/* ------------------------------------------------------------------ dialects */

const QUOTE = {
  mysql: (n) => '`' + String(n).replace(/`/g, '``') + '`',
  postgres: (n) => '"' + String(n).replace(/"/g, '""') + '"',
  sqlserver: (n) => '[' + String(n).replace(/]/g, ']]') + ']'
}
const PARAM = { mysql: () => '?', postgres: (i) => `$${i}`, sqlserver: (i) => `@p${i}` }

const COLUMNS_SQL = {
  mysql: `SELECT TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS d, COLUMN_KEY AS k
            FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
           ORDER BY TABLE_NAME, ORDINAL_POSITION LIMIT ${MAX_COLUMNS + 1}`,
  postgres: `SELECT table_schema AS s, table_name AS t, column_name AS c, data_type AS d, '' AS k
               FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
              ORDER BY table_schema, table_name, ordinal_position LIMIT ${MAX_COLUMNS + 1}`,
  sqlserver: `SELECT TOP ${MAX_COLUMNS + 1} TABLE_SCHEMA AS s, TABLE_NAME AS t, COLUMN_NAME AS c, DATA_TYPE AS d, '' AS k
                FROM INFORMATION_SCHEMA.COLUMNS ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION`
}
const DEFAULT_SCHEMA = { postgres: 'public', sqlserver: 'dbo' }

/** 'num' | 'text' | 'time' | 'other' for a database type name. */
export function kindOf (type) {
  const t = String(type || '').toLowerCase()
  if (/^(tinyint|smallint|mediumint|int|integer|bigint|decimal|numeric|float|double|real|money|smallmoney|bit|boolean|bool|serial|bigserial|double precision)/.test(t)) return 'num'
  if (/^(date|datetime|datetime2|smalldatetime|datetimeoffset|timestamp|time)/.test(t)) return 'time'
  if (/(char|text|uuid|uniqueidentifier|enum|set|json)/.test(t)) return 'text'
  return 'other'
}

/* ------------------------------------------------------------------ kept-open sessions */

/** connection key → { key, uid, engine, pool, tunnel, used, ready } */
const sessions = new Map()

/** Everything that decides where and as whom it connects: an edit gives a new key, so a new pool. */
const sessionKey = (row) => [
  row.uid, row.engine, row.host, row.port, row.database_name, row.username, row.password || '', row.use_tls ? 1 : 0,
  row.tunnel_host || '', row.tunnel_port || '', row.tunnel_user || '', row.tunnel_private_key ? row.tunnel_private_key.length : 0,
  row.last_updated_on ? new Date(row.last_updated_on).getTime() : 0
].join('\u0000')

async function closeSession (s) {
  sessions.delete(s.key)
  try {
    const ready = await s.ready
    await ready.pool.end?.()
    await ready.pool.close?.()
  } catch { /* already closed or never opened */ }
  try { (await s.ready).tunnel?.close() } catch { /* never opened */ }
}

/** Closes the pools of one connection (after an edit or delete), or of all. */
export async function forgetConnection (uid = null) {
  await Promise.all([...sessions.values()].filter((s) => !uid || s.uid === uid).map(closeSession))
  for (const k of [...schemas.keys()]) if (!uid || k.startsWith(uid + '\u0000')) schemas.delete(k)
}
export const closeAll = () => forgetConnection(null)

const reaper = setInterval(() => {
  const now = Date.now()
  for (const s of [...sessions.values()]) if (s.busy === 0 && now - s.used > IDLE_MS) closeSession(s)
}, 60 * 1000)
reaper.unref()

async function openPool (row, where) {
  const d = dialect(row.engine)
  if (d === 'mysql') {
    const pool = mysql.createPool({
      host: where.host, port: where.port, user: row.username, password: row.password || '', database: row.database_name,
      connectTimeout: CONNECT_TIMEOUT_MS, dateStrings: true, multipleStatements: false, supportBigNumbers: true,
      connectionLimit: POOL_SIZE, maxIdle: 2, idleTimeout: 60000, waitForConnections: true, queueLimit: 50,
      enableKeepAlive: true, keepAliveInitialDelay: 10000,
      ...(row.use_tls ? { ssl: { rejectUnauthorized: false } } : {})
    })
    pool.on('error', () => {})
    // every connection of a plant pool is read-only: a statement that tries to write is refused by MySQL itself
    pool.pool.on('connection', (c) => c.query('SET SESSION TRANSACTION READ ONLY', () => {}))
    return {
      query: async (sql, params) => (await pool.query({ sql, values: params, timeout: QUERY_TIMEOUT_MS }))[0],
      end: () => pool.end()
    }
  }
  if (d === 'postgres') {
    const pool = new pg.Pool({
      host: where.host, port: where.port, user: row.username, password: row.password || '', database: row.database_name,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS, query_timeout: QUERY_TIMEOUT_MS, statement_timeout: QUERY_TIMEOUT_MS,
      max: POOL_SIZE, idleTimeoutMillis: 60000, options: '-c default_transaction_read_only=on', // read-only sessions
      ...(row.use_tls ? { ssl: { rejectUnauthorized: false } } : {})
    })
    pool.on('error', () => {})
    return { query: async (sql, params) => (await pool.query(sql, params)).rows, end: () => pool.end() }
  }
  if (d === 'sqlserver') {
    const pool = new mssql.ConnectionPool({
      server: where.name, port: where.port, user: row.username, password: row.password || '', database: row.database_name,
      connectionTimeout: CONNECT_TIMEOUT_MS, requestTimeout: QUERY_TIMEOUT_MS,
      pool: { max: POOL_SIZE, min: 0, idleTimeoutMillis: 60000 },
      options: { encrypt: !!row.use_tls, trustServerCertificate: true }
    })
    pool.on('error', () => {})
    await pool.connect()
    return {
      query: async (sql, params = []) => {
        const r = pool.request()
        params.forEach((v, i) => r.input(`p${i + 1}`, v))
        return (await r.query(sql)).recordset
      },
      close: () => pool.close()
    }
  }
  throw new Error(`"${row.engine}" is not a database type MyOrbix knows.`)
}

/** The kept-open session for this row: opened once, shared by everyone asking at the same time. */
function sessionFor (row, opts) {
  const key = sessionKey(row)
  let s = sessions.get(key)
  if (!s) {
    // a re-pointed connection leaves its old pool behind
    for (const old of [...sessions.values()]) if (old.uid === row.uid) closeSession(old)
    s = { key, uid: row.uid, engine: row.engine, used: Date.now(), busy: 0 }
    s.ready = (async () => {
      const address = await checkTarget(row, opts)
      const tunnel = row.tunnel_host ? await openTunnel(row, address) : null
      try {
        const where = tunnel ? { host: tunnel.host, port: tunnel.port, name: tunnel.host } : { host: address, port: row.port, name: row.host }
        return { pool: await openPool(row, where), tunnel }
      } catch (err) {
        tunnel?.close()
        throw err
      }
    })()
    s.ready.catch(() => sessions.delete(key)) // a failed open is not kept: the next poll tries again
    sessions.set(key, s)
  }
  return s
}

/** True when the database itself answered with an error (bad column, syntax): the connection is still fine. */
function answeredByServer (err) {
  if (!err) return false
  if (err.sqlState || err.sqlMessage) return true
  if (err.severity && /^[0-9A-Z]{5}$/.test(String(err.code))) return true
  if (typeof err.number === 'number' && err.number > 0) return true
  return false
}

/** Runs fn(query) on the kept-open session. A broken connection is dropped so the next call opens a fresh one. */
async function withSession (row, opts, fn) {
  const s = sessionFor(row, opts)
  s.busy++
  s.used = Date.now()
  try {
    const { pool } = await s.ready
    return await fn(pool.query)
  } catch (err) {
    if (!answeredByServer(err)) closeSession(s)
    throw err
  } finally {
    s.busy--
    s.used = Date.now()
  }
}

/* ------------------------------------------------------------------ tables and columns */

/** connection uid + key → { at, promise } */
const schemas = new Map()

/**
 * The tables and their columns: Map(tableName → { schema, name, columns: Map(column → kind), key }).
 * Table names outside the default schema are "schema.table". Kept SCHEMA_TTL_MS; `fresh` reads again.
 */
export async function schemaOf (row, opts = {}, { fresh = false } = {}) {
  const k = row.uid + '\u0000' + sessionKey(row)
  const hit = schemas.get(k)
  if (hit && !fresh && Date.now() - hit.at < SCHEMA_TTL_MS) return hit.promise
  const promise = (async () => {
    const d = dialect(row.engine)
    let rows
    try {
      rows = await withSession(row, opts, (query) => query(COLUMNS_SQL[d], []))
    } catch (err) {
      throw new Error(friendly(err, row))
    }
    const tables = new Map()
    for (const r of rows.slice(0, MAX_COLUMNS)) {
      const schema = r.s && r.s !== DEFAULT_SCHEMA[d] ? String(r.s) : null
      const name = schema ? `${schema}.${r.t}` : String(r.t)
      let t = tables.get(name)
      if (!t) { t = { schema: r.s ? String(r.s) : null, table: String(r.t), name, columns: new Map(), primary: [] }; tables.set(name, t) }
      t.columns.set(String(r.c), kindOf(r.d))
      if (r.k === 'PRI') t.primary.push(String(r.c))
    }
    return { tables, more: rows.length > MAX_COLUMNS }
  })()
  schemas.set(k, { at: Date.now(), promise })
  promise.catch(() => schemas.delete(k))
  return promise
}

// Best first: when the reading was taken, then when the row was written, then a bare date.
const TIME_NAMES = [/^(ts|timestamp|time_?stamp)$/i, /^(date_?time|reading_?(time|at)|recorded_?(at|on)|measured_?(at|on)|event_?time|log_?time|sample_?time)$/i,
  /^(created_?(at|on)|inserted_?(at|on)|updated_?(at|on))$/i, /^(time|date)$/i]
const KEY_NAME = /(^|_)(id|code|name|no|tag)$|^(machine|equipment|unit|line|furnace|mixer|tag)(_|$)/i

/** The column that says how new a row is: the one asked for when it is a date/time, else the best guess. */
export function timeColumnOf (table, asked) {
  if (asked && table.columns.get(asked) === 'time') return asked
  const times = [...table.columns].filter(([, k]) => k === 'time').map(([c]) => c)
  for (const re of TIME_NAMES) { const hit = times.find((c) => re.test(c)); if (hit) return hit }
  return times[0] || null
}

/** For the Studio's table browser: [{ name, key, cols: [{ n, t }] }] with the Studio's type words. */
export function studioTables (schema) {
  const T = { num: 'float', text: 'varchar', time: 'datetime', other: 'varchar' }
  return [...schema.tables.values()].map((t) => {
    const cols = [...t.columns].map(([n, k]) => ({ n, t: T[k] }))
    const key = [...t.columns].find(([c, k]) => k === 'text' && KEY_NAME.test(c))?.[0] || ''
    return { name: t.name, key, time: timeColumnOf(t, null) || '', cols }
  })
}

/* ------------------------------------------------------------------ the newest values */

const OPERATORS = { '=': '=', '!=': '<>', '<>': '<>', '>': '>', '<': '<', '>=': '>=', '<=': '<=' }

/** Numbers as numbers (DECIMAL and BIGINT come back as text), text as text. */
export function readable (v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' || typeof v === 'boolean') return typeof v === 'boolean' ? Number(v) : v
  if (typeof v === 'bigint') return Number(v)
  if (v instanceof Date) return v.toISOString()
  if (Buffer.isBuffer(v)) return v.length === 1 ? v[0] : v.toString('hex')
  const s = String(v)
  return /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s.trim()) ? Number(s) : s
}
const stamp = (v) => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v))
const scaled = (v, r) => (typeof v === 'number' && (r.scale != null || r.offset != null) ? v * (Number(r.scale ?? 1) || 1) + (Number(r.offset) || 0) : v)

/** One SELECT for a group of readings that share table, row filter and time column(s). */
export function groupStatement (engine, table, columns, filter, timeColumn, timeColumn2 = null) {
  const d = dialect(engine)
  const q = QUOTE[d]
  const from = table.schema && (d !== 'mysql') ? `${q(table.schema)}.${q(table.table)}` : q(table.table)
  const times = [timeColumn, timeColumn2].filter(Boolean)
  const pick = [...new Set([...columns, ...times])].map(q).join(', ')
  const where = filter ? ` WHERE ${q(filter.column)} ${OPERATORS[filter.op] || '='} ${PARAM[d](1)}` : ''
  const order = times.length ? ` ORDER BY ${times.map((c) => q(c) + ' DESC').join(', ')}` : table.primary?.length ? ` ORDER BY ${table.primary.map((c) => q(c) + ' DESC').join(', ')}` : ''
  const sql = d === 'sqlserver' ? `SELECT TOP 1 ${pick} FROM ${from}${where}${order}` : `SELECT ${pick} FROM ${from}${where}${order} LIMIT 1`
  return { sql, params: filter ? [filter.value] : [] }
}

/* ---- readings with a statement of their own ---- */

export const MAX_STATEMENT = 4000
const FORBIDDEN = /\b(into\s+(out|dump)file|for\s+update|lock\s+in\s+share|load_file|sleep|benchmark|get_lock|pg_sleep|waitfor|xp_\w+|sp_\w+|pg_read_file|lo_import|copy\s)\b/i

/**
 * The statement, cleaned, or throws with the reason it may not run. One SELECT (or WITH ... SELECT), nothing that
 * writes, waits or reads files. Plant connections also run read-only (see openPool), and the account should be
 * read-only too: this check is the first of three locks, not the only one.
 */
export function safeStatement (sql) {
  const s = String(sql ?? '').trim().replace(/;\s*$/, '').trim()
  if (!s) throw new Error('The reading has an empty statement.')
  if (s.length > MAX_STATEMENT) throw new Error('The statement is too long.')
  if (s.includes(';')) throw new Error('One statement only: take out the semicolon.')
  if (!/^(select|with)\b/i.test(s)) throw new Error('Only SELECT statements can be used for a reading.')
  if (FORBIDDEN.test(s)) throw new Error('This statement uses something a reading may not (writing, waiting or reading files).')
  return s
}

// SELECT <expression> AS value, <column> AS recorded_at FROM [db.]table WHERE <column> = '<text>' ORDER BY <column> DESC LIMIT 1
const NEWEST_RE = /^select\s+([\s\S]+?)\s+as\s+value\s*,\s*(\w+)\s+as\s+recorded_at\s+from\s+((?:\w+\.)?\w+)\s+where\s+(\w+)\s*=\s*'([^'\\]*)'\s+order\s+by\s+(\w+)\s+desc\s+limit\s+1$/i

/** The "newest row for one key" shape, which many readings share and which can be asked for all keys at once. */
export function newestShape (sql) {
  const m = NEWEST_RE.exec(String(sql).trim())
  if (!m) return null
  const [, expr, time, table, keyColumn, keyValue, orderColumn] = m
  // the expression is copied into the combined query: it must be about this row only
  if (/\b(select|from|where|union)\b|--|\/\*|#/i.test(expr)) return null
  return { expr, time, table, keyColumn, keyValue, orderColumn }
}

/** One query for many "newest row for one key" readings on the same table: the newest row of every key, every expression. */
export function newestOfKeysStatement (engine, shape, keys, exprs) {
  const d = dialect(engine)
  const p = (i) => PARAM[d](i)
  const { table, keyColumn: k, orderColumn: o, time } = shape
  const cols = exprs.map((e, i) => `(${e}) AS __e${i}`).join(', ')
  const sql = `SELECT s.${k} AS __k, ${cols}, s.${time} AS __t FROM ${table} s ` +
    `JOIN (SELECT ${k} AS __gk, MAX(${o}) AS __gm FROM ${table} WHERE ${k} IN (${keys.map((_, i) => p(i + 1)).join(', ')}) GROUP BY ${k}) g ` +
    `ON s.${k} = g.__gk AND s.${o} = g.__gm`
  return { sql, params: keys }
}

/** value = the column named "value" (else the first), time = "recorded_at" (else the last when there are two or more). */
function fromRecord (rec) {
  if (!rec) return null
  const keys = Object.keys(rec)
  const vk = keys.includes('value') ? 'value' : keys[0]
  const tk = keys.includes('recorded_at') ? 'recorded_at' : keys.length > 1 ? keys[keys.length - 1] : null
  return { v: readable(rec[vk]), at: tk ? stamp(rec[tk]) : null }
}

async function inBatches (items, size, fn) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await fn(items[next++])
  }))
}

/** Statement readings: identical statements run once; "newest row per key" statements on one table run as one query. */
async function statementValues (row, readings, opts, out) {
  const d = dialect(row.engine)
  const byText = new Map() // statement → readings
  for (const r of readings) {
    let s
    try { s = safeStatement(r.sql) } catch (err) { out.errors[r.id] = err.message; continue }
    if (!byText.has(s)) byText.set(s, [])
    byText.get(s).push(r)
  }
  const folded = new Map() // table|key|order|time → { shape, keys: Map(keyValue → [{expr, statement}]), statements: [] }
  const single = []
  for (const s of byText.keys()) {
    const shape = d === 'sqlserver' ? null : newestShape(s)
    if (!shape) { single.push(s); continue }
    const gk = [shape.table, shape.keyColumn, shape.orderColumn, shape.time].join('|').toLowerCase()
    if (!folded.has(gk)) folded.set(gk, { shape, statements: [] })
    folded.get(gk).statements.push({ text: s, shape })
  }
  // a group of one gains nothing from folding
  for (const [gk, g] of folded) if (g.statements.length < 2) { single.push(g.statements[0].text); folded.delete(gk) }

  const setAll = (text, res) => {
    for (const r of byText.get(text)) {
      if (res.error) { out.errors[r.id] = res.error; continue }
      if (!res.value) { out.errors[r.id] = 'The statement returned no row yet.'; continue }
      out.values[r.id] = { v: scaled(res.value.v, r), at: res.value.at }
    }
  }
  const runOne = async (text) => {
    try {
      out.queries++
      const rows = await withSession(row, opts, (query) => query(text, []))
      setAll(text, { value: fromRecord(rows?.[0]) })
    } catch (err) {
      setAll(text, { error: friendly(err, row).slice(0, 300) })
    }
  }

  const jobs = [...single.map((text) => () => runOne(text)), ...[...folded.values()].map((g) => async () => {
    const keys = [...new Set(g.statements.map((x) => x.shape.keyValue))]
    const exprs = [...new Set(g.statements.map((x) => x.shape.expr))]
    const { sql, params } = newestOfKeysStatement(row.engine, g.shape, keys, exprs)
    let rows
    try {
      out.queries++
      rows = await withSession(row, opts, (query) => query(sql, params))
    } catch {
      // the combined query did not work on this database: ask one by one, as written
      await inBatches(g.statements, GROUP_CONCURRENCY, (x) => runOne(x.text))
      return
    }
    const byKey = new Map(rows.map((rec) => [String(rec.__k), rec]))
    for (const x of g.statements) {
      const rec = byKey.get(x.shape.keyValue)
      setAll(x.text, { value: rec ? { v: readable(rec[`__e${exprs.indexOf(x.shape.expr)}`]), at: stamp(rec.__t) } : null })
    }
  })]
  await inBatches(jobs, GROUP_CONCURRENCY, (job) => job())
}

/**
 * The newest value of each reading on one connection.
 * readings: [{ id, sql } | { id, table, column, keyColumn?, keyValue?, keyOp?, timeColumn?, timeColumn2?, scale?, offset? }]
 * → { values: { id: { v, at } }, errors: { id: message }, queries }
 */
export async function latestValues (row, readings, opts = {}) {
  const out = { values: {}, errors: {}, queries: 0 }
  if (!readings.length) return out
  const statements = readings.filter((r) => r.sql)
  const columns = readings.filter((r) => !r.sql)
  const work = []
  if (statements.length) work.push(statementValues(row, statements, opts, out))
  if (columns.length) work.push(columnValues(row, columns, opts, out))
  await Promise.all(work)
  return out
}

async function columnValues (row, readings, opts, out) {
  let schema = await schemaOf(row, opts)
  // a table or column added since the list was read: read the list again, at most once a minute per connection
  const k = row.uid + '\u0000' + sessionKey(row)
  if (readings.some((r) => !schema.tables.get(r.table)?.columns.has(r.column)) && Date.now() - (schemas.get(k)?.at ?? 0) > SCHEMA_RECHECK_MS) {
    schema = await schemaOf(row, opts, { fresh: true })
  }

  const groups = new Map()
  for (const r of readings) {
    const t = schema.tables.get(r.table)
    if (!t) { out.errors[r.id] = `There is no table "${r.table}".`; continue }
    if (!t.columns.has(r.column)) { out.errors[r.id] = `There is no column "${r.column}" in "${r.table}".`; continue }
    let filter = null
    if (r.keyColumn) {
      if (!t.columns.has(r.keyColumn)) { out.errors[r.id] = `There is no column "${r.keyColumn}" in "${r.table}".`; continue }
      filter = { column: r.keyColumn, op: OPERATORS[r.keyOp] ? r.keyOp : '=', value: String(r.keyValue ?? '') }
    }
    const time = timeColumnOf(t, r.timeColumn)
    // date and time of day in two columns: newest by both
    const time2 = time && r.timeColumn2 && r.timeColumn2 !== time && t.columns.has(r.timeColumn2) ? r.timeColumn2 : null
    const gk = [r.table, filter?.column, filter?.op, filter?.value, time, time2].join('\u0000')
    if (!groups.has(gk)) groups.set(gk, { table: t, filter, time, time2, readings: [] })
    groups.get(gk).readings.push(r)
  }

  await inBatches([...groups.values()], GROUP_CONCURRENCY, async (g) => {
    const { sql, params } = groupStatement(row.engine, g.table, g.readings.map((r) => r.column), g.filter, g.time, g.time2)
    try {
      out.queries++
      const [rec] = await withSession(row, opts, (query) => query(sql, params))
      const at = rec && g.time ? [stamp(rec[g.time]), g.time2 ? stamp(rec[g.time2]) : null].filter(Boolean).join(' ') : null
      for (const r of g.readings) {
        if (!rec) { out.errors[r.id] = 'No rows match this reading yet.'; continue }
        out.values[r.id] = { v: scaled(readable(rec[r.column]), r), at }
      }
    } catch (err) {
      const msg = friendly(err, row).slice(0, 300)
      for (const r of g.readings) out.errors[r.id] = msg
    }
  })
}
