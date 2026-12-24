// The customer's own page data that the screens used to keep only in the browser (localStorage / IndexedDB):
// Maintenance (equipment, plans, work orders, stock, settings), Master Data and Store stock, material checks, KPI
// documents, Trace settings and the Studio's templates, own equipment and gateways. Now saved in the customer's
// database so every user and every browser sees the same data.
//
//   app_store  one row per part of a stored value. A value is split so two people editing different things do not
//              overwrite each other: Maintenance documents by path (equipment/MX-1, wos/W12, ...), the other objects
//              by top-level field, anything else as one part ('').
//   app_file   files uploaded in Maintenance (pictures, manuals), kept in the database.
// Both tables are added to an existing customer database the first time they are needed (customer-schema.sql has
// them too).

export const STORE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS app_store (
  store_key        VARCHAR(60)     NOT NULL  COMMENT 'which data: orbix-mpm-v1 (Maintenance), orbix-mnt-v2, orbix.kpi.v1, ...',
  part             VARCHAR(190)    NOT NULL  COMMENT 'document path, top-level field, or empty for the whole value',
  value            LONGTEXT        NOT NULL  COMMENT 'JSON',
  updated_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  updated_by_pkey  BIGINT UNSIGNED NULL,
  updated_by_name  VARCHAR(160)    NULL,
  PRIMARY KEY (store_key, part),
  KEY idx_app_store_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
  COMMENT='Page data the screens keep: Maintenance documents, master data, KPI, Trace and Studio settings'`

export const FILE_TABLE_SQL = `CREATE TABLE IF NOT EXISTS app_file (
  id               VARCHAR(40)     NOT NULL,
  name             VARCHAR(255)    NULL,
  content_type     VARCHAR(120)    NOT NULL DEFAULT 'application/octet-stream',
  size_bytes       INT UNSIGNED    NOT NULL,
  data             LONGBLOB        NOT NULL,
  created_at       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_by_pkey  BIGINT UNSIGNED NULL,
  created_by_name  VARCHAR(160)    NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Files uploaded in Maintenance (pictures, manuals, reports)'`

/** How each stored value is split into parts. Anything not listed here is refused. */
export const STORES = Object.freeze({
  'orbix-mpm-v1': 'docs', // Maintenance: { v, docs: { '<collection>/<id>': {...} } }
  'orbix-mnt-v2': 'fields', // Master Data, Store stock (older Maintenance pages)
  'orbix-matcheck': 'fields', // material checks
  'orbix.kpi.v1': 'fields', // KPI documents
  oxTrace8: 'fields', // Trace settings and bookings
  'sandman-templates': 'whole', // Studio templates
  'sandman-equip-lib': 'whole', // Studio: own equipment
  'sandman-gw': 'whole' // Studio: gateways
})

export const MAX_FILE_BYTES = 25 * 1024 * 1024
const PART_RE = /^[^\u0000-\u001f]{0,190}$/
export const FILE_ID_RE = /^[A-Za-z0-9_-]{4,40}$/

const ready = new WeakSet()
/** Adds app_store and app_file to a customer database that does not have them yet (once per pool). */
export async function ensureStoreTables (pool) {
  if (ready.has(pool)) return
  await pool.query(STORE_TABLE_SQL)
  await pool.query(FILE_TABLE_SQL)
  ready.add(pool)
}

function bad (msg) { return Object.assign(new Error(msg), { status: 400 }) }

export function storeMode (key) {
  const mode = Object.prototype.hasOwnProperty.call(STORES, key) ? STORES[key] : null
  if (!mode) throw bad(`"${String(key).slice(0, 60)}" is not data the server keeps.`)
  return mode
}

/** Splits a value into { part: json } the way its store is kept. */
export function splitValue (key, value) {
  const mode = storeMode(key)
  const out = {}
  if (mode === 'docs') {
    const docs = value && typeof value === 'object' && value.docs && typeof value.docs === 'object' ? value.docs : {}
    for (const p of Object.keys(docs)) out['d:' + p] = JSON.stringify(docs[p])
    out['meta'] = JSON.stringify({ v: value && value.v != null ? value.v : 1 })
  } else if (mode === 'fields' && value && typeof value === 'object' && !Array.isArray(value)) {
    for (const f of Object.keys(value)) out['f:' + f] = JSON.stringify(value[f])
  } else {
    out[''] = JSON.stringify(value)
  }
  for (const p of Object.keys(out)) if (!PART_RE.test(p)) throw bad('A document name is too long.')
  return out
}

/** Puts the parts back together into the value the page keeps. */
export function joinParts (key, parts) {
  const mode = storeMode(key)
  if (mode === 'docs') {
    const docs = {}
    let v = 1
    for (const [p, j] of Object.entries(parts)) {
      if (p === 'meta') { try { v = JSON.parse(j).v ?? 1 } catch { /* keep 1 */ } } else if (p.startsWith('d:')) docs[p.slice(2)] = JSON.parse(j)
    }
    return { v, docs }
  }
  if (Object.prototype.hasOwnProperty.call(parts, '')) return JSON.parse(parts[''])
  const o = {}
  for (const [p, j] of Object.entries(parts)) if (p.startsWith('f:')) o[p.slice(2)] = JSON.parse(j)
  return o
}

/** Every stored value of the customer: { '<store key>': value }. */
export async function readAll (pool) {
  await ensureStoreTables(pool)
  const [rows] = await pool.query('SELECT store_key, part, value FROM app_store ORDER BY store_key, part')
  const byKey = {}
  for (const r of rows) {
    if (!Object.prototype.hasOwnProperty.call(STORES, r.store_key)) continue
    ;(byKey[r.store_key] ||= {})[r.part] = r.value
  }
  const out = {}
  for (const [k, parts] of Object.entries(byKey)) {
    try { out[k] = joinParts(k, parts) } catch { /* a broken row: leave that store out rather than fail every page */ }
  }
  return out
}

/**
 * Saves the parts that changed. `changes` is { part: json | null } (null removes the part), from diffParts on the
 * browser's last saved copy, so a change by someone else to another part is kept.
 * @returns {Promise<number>} the number of parts written or removed
 */
export async function savePart (pool, key, changes, by) {
  storeMode(key)
  const entries = Object.entries(changes || {})
  if (!entries.length) return 0
  if (entries.length > 20000) throw bad('Too many changes at once.')
  await ensureStoreTables(pool)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    let n = 0
    const put = []
    for (const [part, json] of entries) {
      if (!PART_RE.test(part)) throw bad('A document name is too long.')
      if (json == null) {
        const [r] = await conn.query('DELETE FROM app_store WHERE store_key = ? AND part = ?', [key, part])
        n += r.affectedRows
        continue
      }
      if (typeof json !== 'string') throw bad('Each part must be sent as JSON text.')
      JSON.parse(json) // refuse what is not JSON
      put.push([key, part, json, by?.userPkey ?? null, by?.name ? String(by.name).slice(0, 160) : null])
    }
    for (let i = 0; i < put.length; i += 500) {
      const chunk = put.slice(i, i + 500)
      await conn.query(
        `INSERT INTO app_store (store_key, part, value, updated_by_pkey, updated_by_name) VALUES ?
           ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by_pkey = VALUES(updated_by_pkey), updated_by_name = VALUES(updated_by_name)`,
        [chunk])
      n += chunk.length
    }
    await conn.commit()
    return n
  } catch (e) {
    await conn.rollback().catch(() => {})
    throw e
  } finally {
    conn.release()
  }
}

/** { part: json | null } of what differs between two copies of a value (null = removed). */
export function diffParts (key, before, after) {
  const a = before == null ? {} : splitValue(key, before)
  const b = after == null ? {} : splitValue(key, after)
  const out = {}
  for (const p of Object.keys(b)) if (a[p] !== b[p]) out[p] = b[p]
  for (const p of Object.keys(a)) if (!(p in b)) out[p] = null
  return out
}

export async function addFile (pool, { id, name, contentType, data }, by) {
  if (!FILE_ID_RE.test(String(id || ''))) throw bad('Bad file id.')
  if (!data || !data.length) throw bad('The file is empty.')
  if (data.length > MAX_FILE_BYTES) throw Object.assign(new Error('Files can be at most 25 MB.'), { status: 413 })
  await ensureStoreTables(pool)
  const type = /^[\w.+-]+\/[\w.+-]+$/.test(String(contentType || '')) ? String(contentType).slice(0, 120) : 'application/octet-stream'
  await pool.query(
    `INSERT INTO app_file (id, name, content_type, size_bytes, data, created_by_pkey, created_by_name) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE id = id`,
    [id, name ? String(name).slice(0, 255) : null, type, data.length, data, by?.userPkey ?? null, by?.name ? String(by.name).slice(0, 160) : null])
  return { id, contentType: type, size: data.length }
}

export async function getFile (pool, id) {
  if (!FILE_ID_RE.test(String(id || ''))) return null
  await ensureStoreTables(pool)
  const [[r]] = await pool.query('SELECT id, name, content_type, size_bytes, data FROM app_file WHERE id = ?', [id])
  return r || null
}

export async function fileIds (pool) {
  await ensureStoreTables(pool)
  const [rows] = await pool.query('SELECT id FROM app_file')
  return rows.map((r) => r.id)
}

/** Some stored values of the customer: { '<store key>': value } for the keys that have one. */
export async function readKeys (pool, keys) {
  const want = keys.filter((k) => Object.prototype.hasOwnProperty.call(STORES, k))
  if (!want.length) return {}
  await ensureStoreTables(pool)
  const [rows] = await pool.query('SELECT store_key, part, value FROM app_store WHERE store_key IN (?)', [want])
  const byKey = {}
  for (const r of rows) (byKey[r.store_key] ||= {})[r.part] = r.value
  const out = {}
  for (const [k, parts] of Object.entries(byKey)) {
    try { out[k] = joinParts(k, parts) } catch { /* a broken row: left out */ }
  }
  return out
}
