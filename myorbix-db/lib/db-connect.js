// Reaching a plant database that a company admin registered (Administration → Data Connection).
// Modelled on Digital Loop's services/db-connect.js, cut down to what this screen needs:
//   * test a connection (server version, number of tables, can the account change data?)
//   * list the tables
// Rules kept from Digital Loop:
//   * metadata only: every statement reads the server version, information_schema or the grants,
//     never a plant table;
//   * nothing stays open: one connection (and SSH tunnel) per question, closed in `finally`;
//   * short timeouts, so a wrong host says so in seconds.
// 23 Dec 2026: passwords, SSH keys and passphrases are stored encrypted (lib/secret-box.js, orbix.secret.key);
// connections are made with TLS unless the user turns it off for a plant server that has none.
import { createServer } from 'node:net'
import { once } from 'node:events'
import { lookup } from 'node:dns/promises'
import { isIP, BlockList } from 'node:net'
import mysql from 'mysql2/promise'
import mssql from 'mssql'
import pg from 'pg'
import ssh2 from 'ssh2'

const CONNECT_TIMEOUT_MS = 8000
const QUERY_TIMEOUT_MS = 15000
const SSH_READY_TIMEOUT_MS = 20000
export const MAX_TABLES = 5000

/** Engines a connection may name. `tls: 'required'` = refused without encryption. */
export const ENGINE_CATALOGUE = [
  { id: 'mysql', label: 'MySQL', port: 3306, tls: 'optional' },
  { id: 'mariadb', label: 'MariaDB', port: 3306, tls: 'optional' },
  { id: 'postgres', label: 'PostgreSQL', port: 5432, tls: 'optional' },
  { id: 'sqlserver', label: 'SQL Server', port: 1433, tls: 'optional' },
  { id: 'azuresql', label: 'Azure SQL', port: 1433, tls: 'required', hint: 'Host looks like <server>.database.windows.net. Encryption is always on.' }
]
export const ENGINES = ENGINE_CATALOGUE.map((e) => e.id)
export const DEFAULT_PORT = Object.fromEntries(ENGINE_CATALOGUE.map((e) => [e.id, e.port]))
export const REQUIRES_TLS = new Set(ENGINE_CATALOGUE.filter((e) => e.tls === 'required').map((e) => e.id))

/* ------------------------------------------------------------------ where it may go */

const OVERALL_TIMEOUT_MS = 30000

/** Cloud metadata services and other addresses a plant database never has. */
const NEVER = new BlockList()
NEVER.addSubnet('169.254.0.0', 16, 'ipv4')
NEVER.addSubnet('0.0.0.0', 8, 'ipv4')
NEVER.addSubnet('fe80::', 10, 'ipv6')
NEVER.addAddress('fd00:ec2::254', 'ipv6') // AWS metadata over IPv6
NEVER.addAddress('::', 'ipv6')
/** This server itself: refused unless allowLocal. */
const SELF = new BlockList()
SELF.addSubnet('127.0.0.0', 8, 'ipv4')
SELF.addAddress('::1', 'ipv6')

/** Canonical form; IPv4-mapped IPv6 (any spelling, e.g. ::ffff:a9fe:a9fe) becomes plain IPv4. */
export function canonicalIp (ip) {
  if (isIP(ip) !== 6) return ip
  const h = new URL(`http://[${ip}]`).hostname.slice(1, -1).toLowerCase()
  const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h)
  if (!m) return h
  const a = parseInt(m[1], 16); const b = parseInt(m[2], 16)
  return [a >> 8, a & 255, b >> 8, b & 255].join('.')
}

export function forbiddenAddress (ip, allowLocal) {
  const c = canonicalIp(ip)
  const type = isIP(c) === 6 ? 'ipv6' : 'ipv4'
  if (NEVER.check(c, type)) return 'a link-local or cloud metadata address'
  if (!allowLocal && SELF.check(c, type)) return 'this server itself'
  return null
}

/**
 * Refuses hosts that point back at the MyOrbix server (unless allowLocal) or at a cloud metadata address, and
 * returns the checked address so the connection goes to that address and not to a second DNS answer.
 * With an SSH tunnel the database host is reached by the jump box, so the jump box is what is checked.
 */
export async function checkTarget (row, { allowLocal = false } = {}) {
  if (row.secret_error) throw new Error(row.secret_error) // a stored password that could not be decrypted
  const host = row.tunnel_host || row.host
  let addresses
  try {
    addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  } catch {
    throw new Error(`The name "${host}" could not be found. Check the host name.`)
  }
  for (const a of addresses) {
    const why = forbiddenAddress(a.address, allowLocal)
    if (why) throw new Error(`"${host}" points to ${why}, which MyOrbix does not connect to.`)
  }
  return addresses[0].address
}

/* ------------------------------------------------------------------ SSH tunnel */

/** A local port that forwards to the database through the jump box (reached at `address`). Closed by `close()`. */
export async function openTunnel (row, address) {
  if (!row.tunnel_private_key) {
    throw new Error('This connection uses an SSH tunnel but has no private key. Paste the key, or generate one and install its public half on the jump box.')
  }
  const ssh = new ssh2.Client()
  let ready = false
  try {
    await new Promise((resolve, reject) => {
      ssh.on('error', (e) => { if (!ready) reject(new Error(`The jump box refused the connection: ${e.message}`)) }) // later errors must not crash the server
      ssh.once('ready', () => { ready = true; resolve() })
      ssh.connect({
        host: address,
        port: row.tunnel_port || 22,
        username: row.tunnel_user,
        privateKey: row.tunnel_private_key,
        passphrase: row.tunnel_passphrase || undefined, // ssh2 treats '' as "decrypt with nothing"
        readyTimeout: SSH_READY_TIMEOUT_MS
      })
    })
    ssh.setNoDelay(true)
    const server = createServer((socket) => {
      socket.on('error', () => {})
      try {
        ssh.forwardOut('127.0.0.1', 0, row.host, row.port, (err, stream) => {
          if (err) { socket.destroy(); return }
          stream.on('error', () => socket.destroy())
          socket.on('error', () => stream.destroy())
          socket.pipe(stream).pipe(socket)
        })
      } catch { socket.destroy() }
    })
    server.on('error', () => {})
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return {
      host: '127.0.0.1',
      port: server.address().port,
      close () { try { server.close() } catch { /* closed */ } ssh.end() }
    }
  } catch (err) {
    ssh.end()
    throw err
  }
}

/* ------------------------------------------------------------------ one question per connection */

async function askMysql (row, where, question) {
  const conn = await mysql.createConnection({
    host: where.host, port: where.port, user: row.username, password: row.password || '',
    database: row.database_name, connectTimeout: CONNECT_TIMEOUT_MS, dateStrings: true,
    multipleStatements: false, ...(row.use_tls ? { ssl: { rejectUnauthorized: false } } : {})
  })
  conn.on('error', () => {}) // a plant server dropping the socket must not crash the server
  try {
    return await question({ query: async (sql) => (await conn.query({ sql, timeout: QUERY_TIMEOUT_MS }))[0] })
  } finally {
    conn.destroy()
  }
}

async function askSqlServer (row, where, question) {
  // By name: SQL Server / Azure route and check the login by the server name.
  const pool = new mssql.ConnectionPool({
    server: where.name, port: where.port, user: row.username, password: row.password || '',
    database: row.database_name, connectionTimeout: CONNECT_TIMEOUT_MS, requestTimeout: QUERY_TIMEOUT_MS,
    pool: { max: 1, min: 0, idleTimeoutMillis: 1000 },
    // Plant servers on private networks usually have self-signed certificates.
    options: { encrypt: !!row.use_tls, trustServerCertificate: true }
  })
  pool.on('error', () => {})
  try {
    await pool.connect()
    return await question({ query: async (sql) => (await pool.request().query(sql)).recordset })
  } finally {
    await pool.close().catch(() => {})
  }
}

async function askPostgres (row, where, question) {
  const client = new pg.Client({
    host: where.host, port: where.port, user: row.username, password: row.password || '',
    database: row.database_name, connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS, statement_timeout: QUERY_TIMEOUT_MS,
    ...(row.use_tls ? { ssl: { rejectUnauthorized: false, servername: isIP(where.name) ? undefined : where.name } } : {})
  })
  client.on('error', () => {})
  try {
    await client.connect()
    return await question({ query: async (sql) => (await client.query(sql)).rows })
  } finally {
    await client.end().catch(() => {})
  }
}

const ASK = { mysql: askMysql, mariadb: askMysql, postgres: askPostgres, sqlserver: askSqlServer, azuresql: askSqlServer }

/**
 * Opens what the row describes (through the tunnel if it has one), asks one question, closes everything.
 * `address` is the one checkTarget approved. The whole question is given OVERALL_TIMEOUT_MS at most.
 */
async function ask (row, address, question) {
  const engine = ASK[row.engine]
  if (!engine) throw new Error(`"${row.engine}" is not a database type MyOrbix knows.`)
  let timer
  const limit = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer within ${OVERALL_TIMEOUT_MS / 1000} seconds. Check the host, port and firewall.`)), OVERALL_TIMEOUT_MS)
  })
  const work = (async () => {
    const tunnel = row.tunnel_host ? await openTunnel(row, address) : null
    try {
      const where = tunnel ? { host: tunnel.host, port: tunnel.port, name: tunnel.host } : { host: address, port: row.port, name: row.host }
      return await engine(row, where, question)
    } finally {
      tunnel?.close()
    }
  })()
  work.catch(() => {}) // if the time limit wins, a later failure is not an unhandled rejection
  try {
    return await Promise.race([work, limit])
  } finally {
    clearTimeout(timer)
  }
}

/* ------------------------------------------------------------------ the questions */

const VERSION_SQL = {
  mysql: 'SELECT VERSION() AS version',
  postgres: 'SELECT version() AS version',
  sqlserver: 'SELECT @@VERSION AS version'
}
const TABLES_SQL = {
  mysql: `SELECT TABLE_NAME AS t FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME LIMIT ${MAX_TABLES + 1}`,
  postgres: `SELECT CASE WHEN table_schema = 'public' THEN table_name ELSE table_schema || '.' || table_name END AS t
               FROM information_schema.tables
              WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1 LIMIT ${MAX_TABLES + 1}`,
  sqlserver: `SELECT TOP ${MAX_TABLES + 1} CASE WHEN TABLE_SCHEMA = 'dbo' THEN TABLE_NAME ELSE TABLE_SCHEMA + '.' + TABLE_NAME END AS t
                FROM INFORMATION_SCHEMA.TABLES ORDER BY 1`
}
export const dialect = (engine) => (engine === 'mariadb' ? 'mysql' : engine === 'azuresql' ? 'sqlserver' : engine)

const WRITE_PRIV = /\b(ALL PRIVILEGES|ALL|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE)\b/i
const GRANT_RE = /^GRANT\s+(.+?)\s+ON\s+(\S+)\s+TO\b/i

/** MySQL: does any grant on *.* or on this database include a write privilege? */
export function mysqlGrantsCanWrite (grantLines, database) {
  const db = String(database).toLowerCase()
  return grantLines.some((line) => {
    const m = GRANT_RE.exec(String(line))
    if (!m || !WRITE_PRIV.test(m[1])) return false
    const target = m[2].replace(/`/g, '').toLowerCase()
    const scope = target.split('.')[0]
    return scope === '*' || scope === db
  })
}

/** true = the account can change data, false = read-only, null = could not tell. */
async function canWrite (row, query) {
  try {
    const d = dialect(row.engine)
    if (d === 'mysql') {
      const rows = await query('SHOW GRANTS FOR CURRENT_USER()')
      return mysqlGrantsCanWrite(rows.map((r) => Object.values(r)[0]), row.database_name)
    }
    if (d === 'postgres') {
      const [r] = await query(`SELECT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS su,
        EXISTS (SELECT 1 FROM information_schema.table_privileges
                 WHERE grantee = current_user AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
                   AND table_schema NOT IN ('pg_catalog', 'information_schema')) AS w`)
      return Boolean(r?.su || r?.w)
    }
    const [r] = await query(`SELECT IS_ROLEMEMBER('db_owner') AS o, IS_ROLEMEMBER('db_datawriter') AS dw,
      HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'INSERT') AS i, HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'UPDATE') AS u,
      HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'DELETE') AS d`)
    return [r?.o, r?.dw, r?.i, r?.u, r?.d].some((v) => Number(v) === 1)
  } catch {
    return null
  }
}

/** The usual failures in plain words, with the database's own message after them. */
export function friendly (err, row) {
  const raw = String(err?.message || err || 'Could not connect.')
  const code = String(err?.code || '')
  const where = `${row.host} port ${row.port}`
  const rules = [
    [/ECONNREFUSED/.test(code + raw), `Nothing answered at ${where}. Check the host and port, and that the database server is running.`],
    [/ETIMEDOUT|ETIMEOUT|timeout|timed out/i.test(code + raw) && !/handshake/i.test(raw), `No answer from ${where} in time. Check the host, port and firewall.`],
    [/ENOTFOUND|EAI_AGAIN/.test(code + raw), `The name "${row.host}" could not be found. Check the host name.`],
    [/ER_ACCESS_DENIED|ELOGIN|28P01|password authentication failed|Login failed/i.test(code + raw), 'The user name or password was refused.'],
    [/caching_sha2_password|RSA public key/i.test(raw), 'The user name or password was refused, or this MySQL account needs encryption: tick "Use encryption (TLS)" and test again.', true],
    [/ER_BAD_DB_ERROR|3D000|Cannot open database|Unknown database/i.test(code + raw), `The database "${row.database_name}" was not found, or this user may not open it.`],
    [/ECONNRESET|EPIPE/.test(code + raw), `${where} closed the connection. Check the database type and port, and whether it needs encryption (TLS).`]
  ]
  const hit = rules.find(([match]) => match)
  if (!hit || /jump box|points to|could not be found/.test(raw)) return raw.slice(0, 500)
  return hit[2] ? hit[1] : `${hit[1]} (${raw.slice(0, 200)})` // hit[2]: the driver's own text adds nothing
}

/** Can it be reached? {ok, version, tableCount, canWrite} or {ok:false, error}. Never throws. */
export async function testConnection (row, opts = {}) {
  try {
    const address = await checkTarget(row, opts)
    return await ask(row, address, async ({ query }) => {
      const d = dialect(row.engine)
      const [v] = await query(VERSION_SQL[d])
      let tableCount = null
      try { tableCount = (await query(TABLES_SQL[d])).length } catch { /* reachable, tables not readable */ }
      return {
        ok: true,
        version: String(v?.version ?? '').split('\n')[0].trim().slice(0, 200),
        tableCount: tableCount === null ? null : Math.min(tableCount, MAX_TABLES),
        canWrite: await canWrite(row, query)
      }
    })
  } catch (err) {
    return { ok: false, error: friendly(err, row).slice(0, 500) }
  }
}

/** The table names (at most MAX_TABLES; `more` says when there were more). Throws with a readable message. */
export async function listTables (row, opts = {}) {
  const address = await checkTarget(row, opts)
  let rows
  try {
    rows = await ask(row, address, ({ query }) => query(TABLES_SQL[dialect(row.engine)]))
  } catch (err) {
    throw new Error(friendly(err, row))
  }
  const names = rows.map((r) => String(r.t))
  return { tables: names.slice(0, MAX_TABLES), more: names.length > MAX_TABLES }
}

/* ------------------------------------------------------------------ columns, for linking readings (Studio "Add reading") */

const MAX_COLUMNS = 200000
const COLUMNS_SQL = {
  mysql: `SELECT TABLE_NAME AS t, COLUMN_NAME AS n, DATA_TYPE AS dt, COLUMN_KEY AS k FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME, ORDINAL_POSITION LIMIT ${MAX_COLUMNS}`,
  postgres: `SELECT CASE WHEN table_schema = 'public' THEN table_name ELSE table_schema || '.' || table_name END AS t,
                    column_name AS n, data_type AS dt, '' AS k
               FROM information_schema.columns
              WHERE table_schema NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, ordinal_position LIMIT ${MAX_COLUMNS}`,
  sqlserver: `SELECT TOP ${MAX_COLUMNS} CASE WHEN TABLE_SCHEMA = 'dbo' THEN TABLE_NAME ELSE TABLE_SCHEMA + '.' + TABLE_NAME END AS t,
                     COLUMN_NAME AS n, DATA_TYPE AS dt, '' AS k
                FROM INFORMATION_SCHEMA.COLUMNS ORDER BY 1, ORDINAL_POSITION`
}

/** A column's kind as the Studio uses it: datetime, varchar or float. */
export function columnKind (dataType) {
  const t = String(dataType || '').toLowerCase()
  if (/date|time|year/.test(t)) return 'datetime'
  if (/char|text|enum|set|json|blob|binary|uuid|xml|bool|bit/.test(t)) return 'varchar'
  return 'float'
}

/** Column rows -> [{ name, key, cols: [{ n, t }] }] (at most MAX_TABLES tables). */
export function groupColumns (rows) {
  const tables = new Map()
  for (const r of rows) {
    const name = String(r.t)
    if (!tables.has(name)) {
      if (tables.size >= MAX_TABLES) continue
      tables.set(name, { name, key: '', cols: [] })
    }
    const tb = tables.get(name)
    tb.cols.push({ n: String(r.n), t: columnKind(r.dt) })
    if (r.k === 'PRI' && !tb.key) tb.key = String(r.n)
  }
  return [...tables.values()].map((tb) => ({ ...tb, key: tb.key || tb.cols[0]?.n || '' }))
}

/** The tables with their columns. Metadata only. Throws with a readable message. */
export async function listColumns (row, opts = {}) {
  const address = await checkTarget(row, opts)
  try {
    return groupColumns(await ask(row, address, ({ query }) => query(COLUMNS_SQL[dialect(row.engine)])))
  } catch (err) {
    throw new Error(friendly(err, row))
  }
}
