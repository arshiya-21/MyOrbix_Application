// Equipment symbols: one drawing (SVG) per equipment type of the Digital Twin library, kept in the central
// database (orbix.equipment_symbol) and used by every customer: the Studio library, Maintenance pictures, QR cards.
// The table is created and filled at server start from schema/equipment-symbols.json (exported from the
// Studio library). Only missing types are added, so a drawing changed in the database is never overwritten.
//
// The super admin manages the library (Others > Equipment): which foundry processes each item belongs to, whether it
// is shown at all, and new equipment built with the Studio's equipment designer (kept here as its definition).
// A customer's Studio shows an item when it is active and belongs to the loop's process (or to all processes), and the
// customer runs that process (customer_process; a customer with none set runs every process).
import { AuthError } from './auth.js'

export const SYMBOL_KEY_RE = /^[A-Za-z0-9_-]{1,80}$/
const NAME_MAX = 160
const CATEGORY_MAX = 80
const DEFINITION_MAX = 4 * 1024 * 1024
const UNSAFE_SVG_RE = /<script|<foreignObject|\son[a-z]+\s*=|javascript:/i

/** The foundry processes, as Factory View shows them; the key is the Process View loop (studio.html?process=). */
/* 24 Dec: processes and their categories. One process for now, "Foundry Process"; its categories are the eight
   foundry areas (Material Handling … Dispatch). The super admin can add processes and categories (Others › Equipment).
   An item's tags (equipment_symbol.processes) and a customer's list (customer_process) hold CATEGORY keys, the same
   keys as before, so nothing saved changes. */
export const FOUNDRY_PROCESSES = Object.freeze([
  { key: 'foundry', name: 'Foundry Process' }
].map(Object.freeze))
export const FIRST_CATEGORIES = Object.freeze([
  { key: 'mh', name: 'Material Handling' },
  { key: 'core', name: 'Core Making' },
  { key: 'melting', name: 'Melting' },
  { key: 'sand', name: 'Digital Sand Loop' },
  { key: 'fet', name: 'Shot Blast & Fettling' },
  { key: 'mach', name: 'Machining' },
  { key: 'insp', name: 'Inspection' },
  { key: 'disp', name: 'Dispatch' }
].map(Object.freeze))
export const ALL_PROCESSES = '*' // an item in every category

// kept in memory too, so the checks below stay quick; loadProcesses() refreshes both lists from the database
let PROCESSES = FOUNDRY_PROCESSES.map((p) => ({ key: p.key, name: p.name }))
let CATEGORIES = FIRST_CATEGORIES.map((c) => ({ key: c.key, name: c.name, process: 'foundry' }))
/** The processes, in order: [{ key, name }]. */
export const processList = () => PROCESSES.map((p) => ({ key: p.key, name: p.name }))
/** The categories of every process, in order: [{ key, name, process }]. */
export const categoryList = () => CATEGORIES.map((c) => ({ key: c.key, name: c.name, process: c.process }))
const categoryKeys = () => CATEGORIES.map((c) => c.key)
const isCategory = (k) => CATEGORIES.some((c) => c.key === k)
export const PROCESS_KEY_RE = /^[a-z]{1,20}$/
const NAME_LIMIT = 60

export const FOUNDRY_PROCESS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS foundry_process (
  process_key   VARCHAR(20)  NOT NULL COMMENT 'short key, a-z',
  name          VARCHAR(80)  NOT NULL,
  sort_order    INT          NOT NULL DEFAULT 0,
  is_builtin    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = put in by the server (Foundry Process)',
  created_by    VARCHAR(160) NULL,
  created_on    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (process_key),
  UNIQUE KEY uq_foundry_process_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The processes equipment is grouped by (Foundry Process)'`

export const PROCESS_CATEGORY_TABLE_SQL = `CREATE TABLE IF NOT EXISTS process_category (
  category_key  VARCHAR(20)  NOT NULL COMMENT 'short key, a-z; used in equipment_symbol.processes and customer_process',
  process_key   VARCHAR(20)  NOT NULL COMMENT 'foundry_process.process_key',
  name          VARCHAR(80)  NOT NULL,
  sort_order    INT          NOT NULL DEFAULT 0,
  is_builtin    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = one of the eight first categories',
  created_by    VARCHAR(160) NULL,
  created_on    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (category_key),
  UNIQUE KEY uq_process_category_name (process_key, name),
  KEY ix_process_category_process (process_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The categories of each process (Material Handling, Core Making, …)'`

/** Reads processes and categories from the database into memory; returns the processes. */
export async function loadProcesses (pool) {
  const [rows] = await pool.query('SELECT process_key, name FROM foundry_process ORDER BY sort_order, created_on, process_key')
  if (rows.length) PROCESSES = rows.map((r) => ({ key: r.process_key, name: r.name }))
  const [cats] = await pool.query('SELECT category_key, process_key, name FROM process_category ORDER BY sort_order, created_on, category_key')
  CATEGORIES = cats.map((r) => ({ key: r.category_key, name: r.name, process: r.process_key }))
  return processList()
}

/** The tables, Foundry Process and its eight categories (only missing rows are added, so renames stay), then a read. */
export async function ensureProcesses (pool) {
  await pool.query(FOUNDRY_PROCESS_TABLE_SQL)
  await pool.query(PROCESS_CATEGORY_TABLE_SQL)
  // 24 Dec: put in only when there are none yet (first start), so a process or category the super admin deleted stays deleted
  const [[{ np }]] = await pool.query('SELECT COUNT(*) AS np FROM foundry_process')
  const [[{ nc }]] = await pool.query('SELECT COUNT(*) AS nc FROM process_category')
  for (const [i, p] of np ? [] : FOUNDRY_PROCESSES.entries()) {
    await pool.query('INSERT IGNORE INTO foundry_process (process_key, name, sort_order, is_builtin, created_by) VALUES (?, ?, ?, 1, ?)',
      [p.key, p.name, (i + 1) * 10, 'system'])
  }
  for (const [i, c] of nc ? [] : FIRST_CATEGORIES.entries()) {
    await pool.query('INSERT IGNORE INTO process_category (category_key, process_key, name, sort_order, is_builtin, created_by) VALUES (?, ?, ?, ?, 1, ?)',
      [c.key, FOUNDRY_PROCESSES[0].key, c.name, (i + 1) * 10, 'system'])
  }
  // the eight were first put in as processes (24 Dec, morning): those built-in process rows go; they are categories now
  await pool.query('DELETE FROM foundry_process WHERE is_builtin = 1 AND process_key IN (?)', [FIRST_CATEGORIES.map((c) => c.key)])
  return loadProcesses(pool)
}

function cleanName (name, what) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim()
  if (n.length < 2) throw new AuthError(`Give the ${what} a name.`)
  if (n.length > NAME_LIMIT) throw new AuthError(`Keep the name under ${NAME_LIMIT} characters.`)
  if (/[<>]/.test(n)) throw new AuthError('The name cannot contain < or >.')
  return n
}
// a key made from the name (letters only), not used by any process or category
function newKey (n, fallback) {
  const taken = new Set([...PROCESSES.map((p) => p.key), ...CATEGORIES.map((c) => c.key), 'all'])
  const base = (n.toLowerCase().replace(/[^a-z]/g, '') || fallback).slice(0, 16)
  let key = base
  for (let i = 0; taken.has(key); i++) {
    if (i >= 26 * 26) throw new AuthError('Could not make a key for this name.')
    key = base + String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26))
  }
  return key
}

/**
 * 24 Dec: a new process (Others › Equipment, "+ New process"). It has no categories until some are added.
 * @returns {Promise<{ key: string, name: string }>}
 */
export async function addProcess (pool, name, by) {
  const n = cleanName(name, 'process')
  await loadProcesses(pool)
  if (PROCESSES.some((p) => p.name.toLowerCase() === n.toLowerCase())) throw new AuthError(`There is already a process called "${n}".`)
  const key = newKey(n, 'process')
  const [[m]] = await pool.query('SELECT COALESCE(MAX(sort_order), 0) AS m FROM foundry_process')
  try {
    await pool.query('INSERT INTO foundry_process (process_key, name, sort_order, created_by) VALUES (?, ?, ?, ?)',
      [key, n, Number(m.m) + 10, String(by || '').slice(0, 160)])
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') throw new AuthError(`There is already a process called "${n}".`)
    throw err
  }
  await loadProcesses(pool)
  return { key, name: n }
}

/**
 * 24 Dec: a new category of a process (its categories page, "+ New category"). Customers that get every category get
 * it straight away; items tagged "every category" are in it.
 * @returns {Promise<{ key: string, name: string, process: string }>}
 */
export async function addCategory (pool, processKey, name, by) {
  await loadProcesses(pool)
  const pk = String(processKey || '')
  if (!PROCESSES.some((p) => p.key === pk)) throw new AuthError('Unknown process.')
  const n = cleanName(name, 'category')
  if (CATEGORIES.some((c) => c.process === pk && c.name.toLowerCase() === n.toLowerCase())) throw new AuthError(`This process already has a category called "${n}".`)
  const key = newKey(n, 'category')
  const [[m]] = await pool.query('SELECT COALESCE(MAX(sort_order), 0) AS m FROM process_category')
  try {
    await pool.query('INSERT INTO process_category (category_key, process_key, name, sort_order, created_by) VALUES (?, ?, ?, ?, ?)',
      [key, pk, n, Number(m.m) + 10, String(by || '').slice(0, 160)])
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') throw new AuthError(`This process already has a category called "${n}".`)
    throw err
  }
  await loadProcesses(pool)
  return { key, name: n, process: pk }
}

/** First processes of a library item, from its Studio category (the super admin can change them afterwards). */
const PROCESSES_BY_CATEGORY = {
  'Storage & Dosing': 'sand,mh,core',
  'Sand Preparation': 'sand,core',
  Conveying: 'mh,sand,core,fet,disp',
  Molding: 'sand',
  'Melting & Pouring': 'melting,sand',
  'Cooling & Shakeout': 'sand',
  Finishing: 'fet,mach,insp',
  'Digital Loop · Bins, silos & hoppers': 'sand,mh,core',
  'Digital Loop · Testing & dust': 'sand',
  'Digital Loop · Conveying': 'mh,sand,core,fet,disp',
  'Digital Loop · Castings & delivery': 'fet,mach,insp,disp',
  'Digital Loop · Cooling & screening': 'sand',
  'Digital Loop · Sand mixers': 'sand,core',
  'Digital Loop · Moulding & shakeout': 'sand',
  'Digital Loop · Melting & pouring': 'melting,sand'
}
export const defaultProcesses = (category) => PROCESSES_BY_CATEGORY[category] || ALL_PROCESSES

export const SYMBOL_TABLE_SQL = `CREATE TABLE IF NOT EXISTS equipment_symbol (
  symbol_key  VARCHAR(80)  NOT NULL COMMENT 'Digital Twin equipment type, e.g. dl_sand_muller_pan',
  name        VARCHAR(160) NOT NULL,
  category    VARCHAR(80)  NOT NULL DEFAULT '',
  svg         MEDIUMTEXT   NOT NULL COMMENT 'standalone SVG, no scripts',
  processes   VARCHAR(255) NOT NULL DEFAULT '*' COMMENT 'foundry process keys, comma separated; * = every process',
  is_active   TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '0 = hidden from every customer''s Studio library',
  definition  MEDIUMTEXT   NULL COMMENT 'equipment made by the super admin: the Studio designer''s definition (JSON)',
  customers   VARCHAR(2000) NOT NULL DEFAULT '*' COMMENT 'customers.pkey list, comma separated, who are offered it; * = every customer',
  is_deleted  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '1 = deleted by the super admin (a built-in one keeps its row, so it is not put back at start)',
  created_on  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_updated_on DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  last_updated_by VARCHAR(160) NULL,
  PRIMARY KEY (symbol_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Equipment drawings shared by all customers'`

export const CUSTOMER_PROCESS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS customer_process (
  customer_pkey INT         NOT NULL COMMENT 'customers.pkey',
  process_key   VARCHAR(40) NOT NULL COMMENT 'a FOUNDRY_PROCESSES key',
  created_by    VARCHAR(160) NULL,
  created_on    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (customer_pkey, process_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='The foundry processes a customer runs; none = every process'`

// columns added after the first version of the table (existing central databases get them at server start)
const LATER_COLUMNS = [
  ['processes', "VARCHAR(255) NOT NULL DEFAULT '*' COMMENT 'foundry process keys, comma separated; * = every process' AFTER svg"],
  ['is_active', "TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = hidden from every customer''s Studio library' AFTER processes"],
  ['definition', "MEDIUMTEXT NULL COMMENT 'equipment made by the super admin: the Studio designer''s definition (JSON)' AFTER is_active"],
  ['last_updated_by', 'VARCHAR(160) NULL'],
  // 24 Dec: which customers are offered an item; every existing item starts as '*' (every customer), so nothing disappears
  ['customers', "VARCHAR(2000) NOT NULL DEFAULT '*' COMMENT 'customers.pkey list, comma separated, who are offered it; * = every customer' AFTER definition"],
  // 24 Dec: Delete in Others › Equipment; a deleted built-in item keeps its row (else it would be put back at start)
  ['is_deleted', "TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = deleted by the super admin (a built-in one keeps its row, so it is not put back at start)' AFTER customers"]
]
// columns renamed to the central naming (24 Dec): old name -> new name
const RENAMED_COLUMNS = [['updated_on', 'last_updated_on'], ['updated_by', 'last_updated_by']]

/** A symbol from the seed file, checked; throws on anything that is not a plain, script-free SVG. */
export function validateSymbol (s) {
  const key = String(s?.key ?? '')
  if (!SYMBOL_KEY_RE.test(key)) throw new Error(`equipment symbol: bad key "${key.slice(0, 40)}"`)
  const svg = String(s.svg ?? '')
  if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(svg)) throw new Error(`equipment symbol ${key}: not an SVG`)
  if (UNSAFE_SVG_RE.test(svg)) throw new Error(`equipment symbol ${key}: contains script`)
  return {
    key,
    name: String(s.name || key).slice(0, NAME_MAX),
    category: String(s.category || '').slice(0, CATEGORY_MAX),
    svg
  }
}

/** '*' or the known process keys, comma separated, in the processes' order. Throws on an unknown key. */
export function validateProcesses (value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',')
  const keys = list.map((k) => String(k).trim().toLowerCase()).filter(Boolean)
  if (!keys.length || keys.includes(ALL_PROCESSES)) return ALL_PROCESSES
  const bad = keys.filter((k) => !isCategory(k))
  if (bad.length) throw new AuthError(`Unknown process: ${bad.join(', ')}.`)
  return categoryKeys().filter((k) => keys.includes(k)).join(',')
}

/* 24 Dec: the super admin ticks the customers an item is offered to (Others › Equipment), instead of processes.
   The process tags stay as they were and still apply inside a customer's loops. */
export const ALL_CUSTOMERS = '*'
const CUSTOMERS_MAX = 2000
/** '*' or customer pkeys, comma separated, ascending. [] or anything with '*' = every customer. */
export function validateCustomers (value) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(',')
  const raw = list.map((k) => String(k).trim()).filter(Boolean)
  if (!raw.length || raw.includes(ALL_CUSTOMERS)) return ALL_CUSTOMERS
  const bad = raw.filter((k) => !/^\d{1,9}$/.test(k))
  if (bad.length) throw new AuthError(`Unknown customer: ${bad.slice(0, 3).join(', ')}.`)
  const out = [...new Set(raw.map(Number))].sort((a, b) => a - b).join(',')
  if (out.length > CUSTOMERS_MAX) throw new AuthError('Too many customers ticked: use "All customers" instead.')
  return out
}
const splitCustomers = (c) => (!c || c === ALL_CUSTOMERS ? [] : String(c).split(',').filter(Boolean).map(Number))
/** True when an item with this customers value is offered to the customer. */
export const offeredTo = (customers, customerPkey) => !customers || customers === ALL_CUSTOMERS || splitCustomers(customers).includes(Number(customerPkey))

/**
 * Creates the tables when missing, adds later columns to an older table, and adds the symbols it does not have yet.
 * @returns {Promise<{ added: number, total: number }>}
 */
export async function ensureEquipmentSymbols (pool, symbols) {
  const checked = symbols.map(validateSymbol)
  await pool.query(SYMBOL_TABLE_SQL)
  await pool.query(CUSTOMER_PROCESS_TABLE_SQL)
  await pool.query(THUMB_TABLE_SQL)
  await ensureProcesses(pool)
  const [cols] = await pool.query(
    "SELECT LOWER(column_name) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'equipment_symbol'")
  const have = new Set(cols.map((r) => r.c))
  const addedProcesses = !have.has('processes')
  for (const [from, to] of RENAMED_COLUMNS) {
    if (have.has(from) && !have.has(to)) { await pool.query(`ALTER TABLE equipment_symbol RENAME COLUMN ${from} TO ${to}`); have.delete(from); have.add(to) }
  }
  for (const [name, spec] of LATER_COLUMNS) {
    if (!have.has(name)) await pool.query(`ALTER TABLE equipment_symbol ADD COLUMN ${name} ${spec}`)
  }
  if (addedProcesses) { // first start with process columns: each existing item gets the processes of its category
    for (const [category, processes] of Object.entries(PROCESSES_BY_CATEGORY)) {
      await pool.query('UPDATE equipment_symbol SET processes = ? WHERE category = ?', [processes, category])
    }
  }
  const [rows] = await pool.query('SELECT symbol_key FROM equipment_symbol')
  const keys = new Set(rows.map((r) => r.symbol_key))
  const missing = checked.filter((s) => !keys.has(s.key))
  for (const s of missing) {
    await pool.query(
      'INSERT IGNORE INTO equipment_symbol (symbol_key, name, category, svg, processes) VALUES (?, ?, ?, ?, ?)',
      [s.key, s.name, s.category, s.svg, defaultProcesses(s.category)])
  }
  return { added: missing.length, total: keys.size + missing.length }
}

/* 24 Dec: list pictures. Many drawings take the browser 0.1–0.6 s each to draw (hundreds of see-through parts,
   patterns, clip paths), so a page of 90 small pictures froze for ~2 s. Each drawing gets a small PNG instead, made once
   in the super admin's browser and kept here; it belongs to one version of its drawing (last_updated_on), so an edited
   drawing gets a new one. */
export const THUMB_TABLE_SQL = `CREATE TABLE IF NOT EXISTS equipment_thumb (
  symbol_key     VARCHAR(80)  NOT NULL COMMENT 'equipment_symbol.symbol_key',
  symbol_version VARCHAR(20)  NOT NULL COMMENT 'equipment_symbol.last_updated_on (ms) of the drawing it was made from',
  png            MEDIUMBLOB   NOT NULL COMMENT 'small still picture (PNG) for lists',
  created_on     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (symbol_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='List pictures of the equipment drawings, made once in the super admin''s browser'`
export const MAX_THUMB_BYTES = 300 * 1024
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const versionOf = (d) => String(new Date(d).getTime())

/** The stored list picture of a drawing: { png, fresh, version } (png null when there is none), or null when there is no
 *  such drawing. fresh = made from the drawing as it is now. */
export async function getThumb (pool, key) {
  if (!SYMBOL_KEY_RE.test(String(key))) return null
  const [rows] = await pool.query(
    `SELECT s.last_updated_on, t.symbol_version, t.png FROM equipment_symbol s
       LEFT JOIN equipment_thumb t ON t.symbol_key = s.symbol_key WHERE s.symbol_key = ?`, [key])
  if (!rows[0]) return null
  const version = versionOf(rows[0].last_updated_on)
  return { png: rows[0].png || null, fresh: !!rows[0].png && rows[0].symbol_version === version, version }
}

/** Keeps a list picture made from version `version` of drawing `key`. Refused when it is not a PNG, too big, or made from
 *  another version of the drawing (it was edited meanwhile). */
export async function saveThumb (pool, key, version, png) {
  if (!SYMBOL_KEY_RE.test(String(key))) throw new AuthError('Unknown equipment.')
  if (!Buffer.isBuffer(png) || png.length < 60 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new AuthError('The picture is not a PNG.')
  if (png.length > MAX_THUMB_BYTES) throw new AuthError('The picture is too big.')
  const [rows] = await pool.query('SELECT last_updated_on FROM equipment_symbol WHERE symbol_key = ?', [key])
  if (!rows[0]) throw new AuthError('Unknown equipment.')
  if (versionOf(rows[0].last_updated_on) !== String(version)) throw new AuthError('The drawing changed meanwhile.')
  await pool.query(
    `INSERT INTO equipment_thumb (symbol_key, symbol_version, png) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE symbol_version = VALUES(symbol_version), png = VALUES(png)`, [key, String(version), png])
}

/** One symbol's drawing, or null when the key is unknown. */
export async function getSymbol (pool, key) {
  if (!SYMBOL_KEY_RE.test(String(key))) return null
  const [rows] = await pool.query('SELECT svg, last_updated_on FROM equipment_symbol WHERE symbol_key = ?', [key])
  if (!rows[0]) return null
  return { svg: rows[0].svg, updatedOn: new Date(rows[0].last_updated_on) }
}

/* An item's processes as they count now: keys that are no longer processes (the eight first ones) are dropped, and an
   item left with none is in every process, so nothing disappears when processes change. */
const splitProcesses = (p) => {
  if (p === ALL_PROCESSES) return [ALL_PROCESSES]
  const list = String(p || '').split(',').filter(Boolean)
  if (list.includes(ALL_PROCESSES)) return [ALL_PROCESSES]
  const known = list.filter(isCategory)
  return known.length ? known : [ALL_PROCESSES]
}

/** Every library item for the super admin's list (no drawings: the list shows them from /api/symbols/<key>.svg). */
export async function listSymbols (pool) {
  const [rows] = await pool.query(
    `SELECT symbol_key, name, category, processes, customers, is_active, definition IS NOT NULL AS custom, last_updated_by, last_updated_on
       FROM equipment_symbol WHERE is_deleted = 0 ORDER BY category, name`)
  return rows.map((r) => ({
    key: r.symbol_key, name: r.name, category: r.category, processes: splitProcesses(r.processes),
    allCustomers: !r.customers || r.customers === ALL_CUSTOMERS, customers: splitCustomers(r.customers),
    active: Boolean(r.is_active), custom: Boolean(r.custom), updatedBy: r.last_updated_by, updatedOn: r.last_updated_on
  }))
}

/** Name, category, processes and shown / hidden of one item, as the super admin's form sends them. */
export function validateSymbolChange (body) {
  const name = String(body?.name ?? '').trim()
  const category = String(body?.category ?? '').trim()
  if (!name || name.length > NAME_MAX) throw new AuthError(`Name is required (up to ${NAME_MAX} characters).`)
  if (category.length > CATEGORY_MAX) throw new AuthError(`Category is longer than ${CATEGORY_MAX} characters.`)
  // processes / customers left out = keep what is saved (24 Dec: the list page sends customers, not processes)
  return Object.freeze({
    name, category, active: body.active !== false,
    processes: body.processes === undefined ? null : validateProcesses(body.processes),
    customers: body.customers === undefined ? null : validateCustomers(body.customers)
  })
}

/** Saves a validateSymbolChange() result; returns false when there is no such item. */
export async function updateSymbol (pool, key, change, by) {
  if (!SYMBOL_KEY_RE.test(String(key))) return false
  const [res] = await pool.query(
    `UPDATE equipment_symbol SET name = ?, category = ?, processes = COALESCE(?, processes), customers = COALESCE(?, customers),
       is_active = ?, last_updated_by = ? WHERE symbol_key = ?`,
    [change.name, change.category, change.processes, change.customers, change.active ? 1 : 0, String(by).slice(0, 160), key])
  return res.affectedRows > 0
}

const PLACEHOLDER_SVG = (name) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="10" width="52" height="44" rx="6" ' +
  'fill="#EEF2F6" stroke="#667085" stroke-width="2"/><text x="32" y="38" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#344054">' +
  String(name).replace(/[<>&"']/g, '').slice(0, 8) + '</text></svg>'

/**
 * Equipment made with the Studio designer, checked: { key, name, category, svg, definition (JSON text) }.
 * The svg is the library picture the designer drew; without one (an imported file) a plain placeholder is kept.
 */
export function validateCustomEquipment (body) {
  const def = body?.definition
  if (!def || typeof def !== 'object' || Array.isArray(def)) throw new AuthError('The equipment definition is missing.')
  const key = String(def.id ?? '')
  if (!SYMBOL_KEY_RE.test(key)) throw new AuthError('The equipment id may use letters, digits, - and _ only (up to 80).')
  const name = String(def.name ?? def.n ?? '').trim() || key
  const definition = JSON.stringify({ ...def, builtin: 0 })
  if (definition.length > DEFINITION_MAX) throw new AuthError('The equipment definition is larger than 4 MB.')
  let svg = String(body.svg ?? '').trim()
  if (svg && !/^<svg[\s>]/.test(svg)) svg = ''
  if (svg && !/\sxmlns=/.test(svg.slice(0, 200))) svg = svg.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"')
  if (svg && UNSAFE_SVG_RE.test(svg)) throw new AuthError('The equipment picture contains script.')
  const category = String(def.cat ?? def.category ?? body.category ?? 'Custom equipment').slice(0, CATEGORY_MAX)
  return Object.freeze({ key, name: name.slice(0, NAME_MAX), category, svg: svg || PLACEHOLDER_SVG(name), definition })
}

/**
 * Adds or replaces equipment made by the super admin. A built-in item (no definition) is never replaced.
 * New items get the processes given (default: every process); a changed item keeps its processes and shown / hidden.
 */
export async function saveCustomEquipment (pool, item, processes, by) {
  const [[same]] = await pool.query('SELECT definition IS NOT NULL AS custom FROM equipment_symbol WHERE symbol_key = ?', [item.key])
  if (same && !same.custom) throw new AuthError(`"${item.key}" is a built-in library item. Save the new equipment under another id.`)
  const who = String(by).slice(0, 160)
  if (same) {
    await pool.query('UPDATE equipment_symbol SET name = ?, category = ?, svg = ?, definition = ?, last_updated_by = ? WHERE symbol_key = ?',
      [item.name, item.category, item.svg, item.definition, who, item.key])
    return { key: item.key, added: false }
  }
  await pool.query(
    'INSERT INTO equipment_symbol (symbol_key, name, category, svg, processes, definition, last_updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [item.key, item.name, item.category, item.svg, validateProcesses(processes), item.definition, who])
  return { key: item.key, added: true }
}

/**
 * 24 Dec: "Edit" of a built-in item. A built-in drawing cannot be changed in place (the Studio draws edited equipment on
 * top of the built-in one), so the edited drawing is saved as a new item that takes the built-in one's place in the
 * library: same name category, categories, customers and shown / hidden; the built-in one is hidden. Drawings that
 * already use the built-in one keep it.
 * @returns {Promise<{ key: string, added: boolean, replaced: string }>}
 */
export async function replaceBuiltinEquipment (pool, item, builtinKey, by) {
  if (!SYMBOL_KEY_RE.test(String(builtinKey))) throw new AuthError('Unknown equipment.')
  const [[old]] = await pool.query('SELECT category, processes, customers, is_active, definition IS NOT NULL AS custom FROM equipment_symbol WHERE symbol_key = ?', [builtinKey])
  if (!old) throw new AuthError('That equipment is no longer in the library.')
  if (old.custom) throw new AuthError('That equipment is edited directly, not replaced.')
  if (item.key === builtinKey) throw new AuthError('Save the edited equipment under a new id.')
  const def = JSON.parse(item.definition)
  def.cat = old.category || def.cat // the Studio shows it under the built-in one's category
  const definition = JSON.stringify(def)
  const who = String(by).slice(0, 160)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[same]] = await conn.query('SELECT definition IS NOT NULL AS custom FROM equipment_symbol WHERE symbol_key = ?', [item.key])
    if (same && !same.custom) throw new AuthError(`"${item.key}" is a built-in library item. Save the new equipment under another id.`)
    if (same) {
      await conn.query('UPDATE equipment_symbol SET name = ?, category = ?, svg = ?, definition = ?, processes = ?, customers = ?, is_active = ?, last_updated_by = ? WHERE symbol_key = ?',
        [item.name, old.category, item.svg, definition, old.processes, old.customers, old.is_active, who, item.key])
    } else {
      await conn.query(
        'INSERT INTO equipment_symbol (symbol_key, name, category, svg, processes, customers, is_active, definition, last_updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [item.key, item.name, old.category, item.svg, old.processes, old.customers, old.is_active, definition, who])
    }
    await conn.query('UPDATE equipment_symbol SET is_active = 0, last_updated_by = ? WHERE symbol_key = ?', [who, builtinKey])
    await conn.commit()
    return { key: item.key, added: !same, replaced: builtinKey }
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
}

/** 24 Dec: renames a category of a process (its categories page, Edit). */
/** The category and its new name, checked (nothing is written); throws AuthError. */
export async function checkCategoryName (pool, categoryKey, name) {
  await loadProcesses(pool)
  const c = CATEGORIES.find((x) => x.key === String(categoryKey || ''))
  if (!c) throw new AuthError('Unknown category.')
  const n = cleanName(name, 'category')
  if (CATEGORIES.some((x) => x.key !== c.key && x.process === c.process && x.name.toLowerCase() === n.toLowerCase())) throw new AuthError(`This process already has a category called "${n}".`)
  return { c, n }
}

export async function renameCategory (pool, categoryKey, name, by) {
  const { c, n } = await checkCategoryName(pool, categoryKey, name)
  try {
    await pool.query('UPDATE process_category SET name = ? WHERE category_key = ?', [n, c.key])
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') throw new AuthError(`This process already has a category called "${n}".`)
    throw err
  }
  await loadProcesses(pool)
  return { key: c.key, name: n, process: c.process }
}

/**
 * 24 Dec: the equipment of one category (its Edit): `add` items get the category, `remove` items lose it. An item in
 * every category ('*') that is taken out keeps every other category. An item is never left in no category.
 * @returns {Promise<{ added: number, removed: number }>}
 */
export async function setCategoryItems (pool, categoryKey, add, remove, by) {
  await loadProcesses(pool)
  const key = String(categoryKey || '')
  if (!isCategory(key)) throw new AuthError('Unknown category.')
  const keys = [...new Set([...(Array.isArray(add) ? add : []), ...(Array.isArray(remove) ? remove : [])].map(String))]
  if (keys.some((k) => !SYMBOL_KEY_RE.test(k))) throw new AuthError('Unknown equipment.')
  if (keys.length > 5000) throw new AuthError('Too many items at once.')
  if (!keys.length) return { added: 0, removed: 0 }
  const adding = new Set((add || []).map(String))
  const [rows] = await pool.query('SELECT symbol_key, name, processes FROM equipment_symbol WHERE symbol_key IN (?)', [keys])
  if (rows.length !== keys.length) throw new AuthError('Some of that equipment is no longer in the library. Reload the page.')
  const every = categoryKeys()
  const plan = []
  for (const r of rows) {
    const now = splitProcesses(r.processes)
    const all = now.includes(ALL_PROCESSES)
    let next
    if (adding.has(r.symbol_key)) {
      if (all || now.includes(key)) continue
      next = [...now, key]
    } else {
      if (!all && !now.includes(key)) continue
      next = (all ? every : now).filter((k) => k !== key)
      if (!next.length) throw new AuthError(`"${r.name}" would be in no category. Give it another category first.`)
    }
    plan.push([r.symbol_key, every.every((k) => next.includes(k)) ? ALL_PROCESSES : validateProcesses(next)])
  }
  const who = String(by).slice(0, 160)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    for (const [k, p] of plan) await conn.query('UPDATE equipment_symbol SET processes = ?, last_updated_by = ? WHERE symbol_key = ?', [p, who, k])
    await conn.commit()
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
  return { added: plan.filter(([k]) => adding.has(k)).length, removed: plan.filter(([k]) => !adding.has(k)).length }
}

/** One item made by the super admin, with its definition (for the designer); null when not found or built in. */
export async function getCustomEquipment (pool, key) {
  if (!SYMBOL_KEY_RE.test(String(key))) return null
  const [[r]] = await pool.query('SELECT definition FROM equipment_symbol WHERE symbol_key = ? AND definition IS NOT NULL', [key])
  return r ? JSON.parse(r.definition) : null
}

/**
 * Items made by the super admin, as the Studio's import / export file ({ format, version, items }). The full definition
 * (drawing, parts, animation) goes as saved. 24 Dec: `pictures` ({ id: svg }) carries each item's library picture, so an
 * upload keeps it instead of a placeholder; `category` (a category key) = only that category's items. Built-in items
 * have no definition (they come with the Studio), so they are not in the file; `builtin` counts them.
 */
export async function exportCustomEquipment (pool, category = '') {
  const [rows] = await pool.query('SELECT symbol_key, svg, processes, definition FROM equipment_symbol ORDER BY name')
  const inCat = (r) => !category || splitProcesses(r.processes).includes(category)
  const mine = rows.filter((r) => r.definition != null && inCat(r))
  const pictures = {}
  mine.forEach((r) => { if (r.svg) pictures[r.symbol_key] = r.svg })
  const out = { format: 'sandman-equipment', version: 1, items: mine.map((r) => JSON.parse(r.definition)), pictures }
  if (category) { out.category = category; out.builtin = rows.filter((r) => r.definition == null && inCat(r) && !splitProcesses(r.processes).includes(ALL_PROCESSES)).length }
  return out
}

/** Removes equipment made by the super admin (built-in items can only be hidden). Returns false when not removable. */
/** 24 Dec: Delete in Others › Equipment. An item made here goes (with its list picture); a built-in one is marked deleted
 *  and hidden, as its drawing comes with the Studio and would otherwise be put back at start. Drawings that already use
 *  it keep working. Returns false when there is no such item. */
export async function deleteEquipment (pool, key, by) {
  if (!SYMBOL_KEY_RE.test(String(key))) return false
  const [[r]] = await pool.query('SELECT definition IS NOT NULL AS custom FROM equipment_symbol WHERE symbol_key = ? AND is_deleted = 0', [key])
  if (!r) return false
  if (r.custom) await pool.query('DELETE FROM equipment_symbol WHERE symbol_key = ?', [key])
  else await pool.query('UPDATE equipment_symbol SET is_deleted = 1, is_active = 0, last_updated_by = ? WHERE symbol_key = ?', [by || null, key])
  await pool.query('DELETE FROM equipment_thumb WHERE symbol_key = ?', [key])
  return true
}

/** 24 Dec: deletes a category. Its equipment that is also in other categories just leaves it; equipment that is only in
 *  this one must be moved or deleted first (it would otherwise land in every category). Customers who get only this
 *  category must be given another first (none left would mean every category). */
/* 24 Dec: { withEquipment: true } also deletes the equipment that is only in this category (as Delete of an item does:
   an item made here goes, a built-in one is marked deleted and hidden), instead of refusing. */
export async function deleteCategory (pool, key, by, { withEquipment = false, customersChecked = false } = {}) {
  await loadProcesses(pool)
  const c = CATEGORIES.find((x) => x.key === key)
  if (!c) throw new AuthError('Unknown category.')
  const [rows] = await pool.query('SELECT symbol_key, name, processes FROM equipment_symbol WHERE is_deleted = 0')
  const tagged = rows.filter((r) => String(r.processes || '').split(',').includes(key))
  const only = tagged.filter((r) => String(r.processes).split(',').filter((k) => k !== key && isCategory(k)).length === 0)
  if (only.length && !withEquipment) {
    throw new AuthError(`"${c.name}" still has ${only.length} equipment that is in no other category (${only.slice(0, 3).map((r) => r.name).join(', ')}${only.length > 3 ? ', …' : ''}). Take them out with Edit, or delete them, first.`)
  }
  const [cust] = await pool.query('SELECT customer_pkey, process_key FROM customer_process')
  const by_ = new Map()
  for (const r of cust) { if (!by_.has(r.customer_pkey)) by_.set(r.customer_pkey, []); by_.get(r.customer_pkey).push(r.process_key) }
  const alone = customersChecked ? [] : [...by_.entries()].filter(([, ks]) => ks.includes(key) && ks.filter((k) => k !== key && isCategory(k)).length === 0).map(([p]) => p)
  if (alone.length) {
    const [names] = await pool.query('SELECT name FROM customers WHERE pkey IN (?)', [alone])
    throw new AuthError(`${names.map((n) => n.name).join(', ') || 'A customer'} get${alone.length === 1 ? 's' : ''} only "${c.name}". Give ${alone.length === 1 ? 'that customer' : 'them'} another category first (Customers › Modules).`)
  }
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const gone = new Set(withEquipment ? only.map((r) => r.symbol_key) : [])
    for (const r of tagged) {
      if (gone.has(r.symbol_key)) {
        const [[d]] = await conn.query('SELECT definition IS NOT NULL AS custom FROM equipment_symbol WHERE symbol_key = ?', [r.symbol_key])
        if (d && d.custom) await conn.query('DELETE FROM equipment_symbol WHERE symbol_key = ?', [r.symbol_key])
        else await conn.query('UPDATE equipment_symbol SET is_deleted = 1, is_active = 0, last_updated_by = ? WHERE symbol_key = ?', [by || null, r.symbol_key])
        await conn.query('DELETE FROM equipment_thumb WHERE symbol_key = ?', [r.symbol_key])
        continue
      }
      const next = String(r.processes).split(',').filter((k) => k !== key)
      await conn.query('UPDATE equipment_symbol SET processes = ?, last_updated_by = ? WHERE symbol_key = ?', [next.join(',') || ALL_PROCESSES, by || null, r.symbol_key])
    }
    await conn.query('DELETE FROM customer_process WHERE process_key = ?', [key])
    await conn.query('DELETE FROM process_category WHERE category_key = ?', [key])
    await conn.commit()
  } catch (e) { await conn.rollback(); throw e } finally { conn.release() }
  await loadProcesses(pool)
  return { key, name: c.name, equipment: tagged.length - (withEquipment ? only.length : 0), deletedEquipment: withEquipment ? only.length : 0 }
}

/** 24 Dec: deletes a process that has no categories left (delete them first); the last process stays.
 *  { withCategories: true } deletes its categories first, with the equipment that is only in them. */
export async function deleteProcess (pool, key, { withCategories = false, by = null } = {}) {
  await loadProcesses(pool)
  const p = PROCESSES.find((x) => x.key === key)
  if (!p) throw new AuthError('Unknown process.')
  if (PROCESSES.length < 2) throw new AuthError('The last process cannot be deleted.')
  const mine = CATEGORIES.filter((c) => c.process === key).map((c) => c.key)
  let deletedCategories = 0, deletedEquipment = 0
  if (withCategories && mine.length) {
    // a customer who gets only this process's categories would be left with none, which means every category
    const [cust] = await pool.query('SELECT customer_pkey, process_key FROM customer_process')
    const per = new Map()
    for (const r of cust) { if (!per.has(r.customer_pkey)) per.set(r.customer_pkey, []); per.get(r.customer_pkey).push(r.process_key) }
    const alone = [...per.entries()].filter(([, ks]) => ks.some((k) => mine.includes(k)) && ks.filter((k) => !mine.includes(k) && isCategory(k)).length === 0).map(([c]) => c)
    if (alone.length) {
      const [names] = await pool.query('SELECT name FROM customers WHERE pkey IN (?)', [alone])
      throw new AuthError(`${names.map((x) => x.name).join(', ') || 'A customer'} get${alone.length === 1 ? 's' : ''} only "${p.name}". Give ${alone.length === 1 ? 'that customer' : 'them'} another process first (Customers › Modules).`)
    }
    for (const c of mine) {
      const d = await deleteCategory(pool, c, by, { withEquipment: true, customersChecked: true })
      deletedCategories++; deletedEquipment += d.deletedEquipment
    }
    await loadProcesses(pool)
  }
  const n = CATEGORIES.filter((c) => c.process === key).length
  if (n) throw new AuthError(`"${p.name}" still has ${n} ${n === 1 ? 'category' : 'categories'}. Delete ${n === 1 ? 'it' : 'them'} first.`)
  await pool.query('DELETE FROM foundry_process WHERE process_key = ?', [key])
  await loadProcesses(pool)
  return { key, name: p.name, deletedCategories, deletedEquipment }
}

export async function deleteCustomEquipment (pool, key) {
  if (!SYMBOL_KEY_RE.test(String(key))) return false
  const [res] = await pool.query('DELETE FROM equipment_symbol WHERE symbol_key = ? AND definition IS NOT NULL', [key])
  return res.affectedRows > 0
}

/** The processes a customer runs: [] = every process. */
export async function customerProcesses (pool, customerPkey) {
  const [rows] = await pool.query('SELECT process_key FROM customer_process WHERE customer_pkey = ?', [customerPkey])
  const have = new Set(rows.map((r) => r.process_key))
  return categoryKeys().filter((k) => have.has(k))
}

/** Replaces a customer's processes; an empty list means every process. */
export async function setCustomerProcesses (pool, customerPkey, list, by) {
  const keys = validateProcesses(list)
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    await conn.query('DELETE FROM customer_process WHERE customer_pkey = ?', [customerPkey])
    if (keys !== ALL_PROCESSES) {
      for (const k of keys.split(',')) {
        await conn.query('INSERT INTO customer_process (customer_pkey, process_key, created_by) VALUES (?, ?, ?)',
          [customerPkey, k, String(by).slice(0, 160)])
      }
    }
    await conn.commit()
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    conn.release()
  }
  return keys === ALL_PROCESSES ? [] : keys.split(',')
}

/** True when an item with these processes belongs in a loop of this process, for a customer running `runs` ([] = all). */
export function shownIn (itemProcesses, loopProcess, runs) {
  const list = Array.isArray(itemProcesses) ? splitProcesses(itemProcesses.join(',')) : splitProcesses(itemProcesses)
  const p = String(loopProcess || '').toLowerCase()
  if (isCategory(p)) { // a loop of the Digital Sand Loop (sand), Melting …: as before
    if (list.includes(ALL_PROCESSES)) return true
    if (runs.length && !runs.includes(p)) return false
    return list.includes(p)
  }
  // a loop whose process is not a category: offered when the customer gets one of the item's categories
  if (list.includes(ALL_PROCESSES)) return true
  return !runs.length || list.some((k) => runs.includes(k))
}

/**
 * What a customer's Studio shows in its library for a loop: the keys to hide, and the super admin's own equipment
 * (definitions) to add. Items not in the table (new built-in types) stay visible.
 */
export async function libraryFor (pool, customerPkey, loopProcess) {
  const runs = await customerProcesses(pool, customerPkey)
  const [rows] = await pool.query('SELECT symbol_key, processes, customers, is_active, definition FROM equipment_symbol')
  const hidden = []
  const custom = []
  for (const r of rows) {
    // 24 Dec: offered to this customer (Others › Equipment ticks), then the process tags as before
    const shown = Boolean(r.is_active) && offeredTo(r.customers, customerPkey) && shownIn(r.processes, loopProcess, runs)
    if (r.definition) { if (shown) custom.push(JSON.parse(r.definition)) } else if (!shown) hidden.push(r.symbol_key)
  }
  return { process: String(loopProcess || '').toLowerCase(), runs, hidden, custom }
}

/** Every customer's processes in one read: Map customerPkey -> [keys] ([] = every process). */
export async function allCustomerProcesses (pool) {
  const [rows] = await pool.query('SELECT customer_pkey, process_key FROM customer_process')
  const out = new Map()
  for (const r of rows) {
    if (!out.has(r.customer_pkey)) out.set(r.customer_pkey, new Set())
    out.get(r.customer_pkey).add(r.process_key)
  }
  return new Map([...out].map(([k, set]) => [k, categoryKeys().filter((x) => set.has(x))]))
}

/**
 * 24 Dec: which customers get one foundry process (Others › Equipment, the process list). Each customer's own list
 * (customer_process, also set on its Modules page) gets the process added or taken out; a customer that ran every
 * process ([]) and loses this one runs all the others. A customer cannot be left with no process at all.
 * @param {number[]|'*'} customers the customers that get it ('*' = every customer)
 * @returns {Promise<{ changed: number }>}
 */
export async function setProcessCustomers (pool, processKey, customers, by) {
  const pk = String(processKey || '').toLowerCase()
  if (!PROCESSES.some((p) => p.key === pk)) throw new AuthError('Unknown process.')
  const keys = CATEGORIES.filter((c) => c.process === pk).map((c) => c.key)
  if (!keys.length) throw new AuthError('Add a category to this process first.')
  return setCustomersFor(pool, keys, customers, by)
}

/** 24 Dec: which customers get one category (a process's categories page). */
export async function setCategoryCustomers (pool, categoryKey, customers, by) {
  const key = String(categoryKey || '').toLowerCase()
  if (!isCategory(key)) throw new AuthError('Unknown category.')
  return setCustomersFor(pool, [key], customers, by)
}

// gives these categories to the customers wanted and takes them from the others (each customer's customer_process list)
async function setCustomersFor (pool, keys, customers, by) {
  const [list] = await pool.query('SELECT pkey, name FROM customers WHERE deleted = 0')
  const want = customers === ALL_CUSTOMERS || (Array.isArray(customers) && customers.includes(ALL_CUSTOMERS))
    ? new Set(list.map((c) => c.pkey))
    : new Set((Array.isArray(customers) ? customers : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  const runsOf = await allCustomerProcesses(pool)
  const every = categoryKeys()
  const plan = []
  for (const c of list) {
    const runs = runsOf.get(c.pkey) || []
    const now = runs.length ? runs : every
    const has = keys.every((k) => now.includes(k))
    const gets = want.has(c.pkey)
    if (gets && has) continue
    if (!gets && !keys.some((k) => now.includes(k))) continue
    let next = gets ? [...new Set([...now, ...keys])] : now.filter((k) => !keys.includes(k))
    if (!next.length) throw new AuthError(`${c.name} would be left with no category at all. Give it another category first.`)
    if (every.every((k) => next.includes(k))) next = [] // every category
    plan.push([c.pkey, next])
  }
  for (const [pkey, next] of plan) await setCustomerProcesses(pool, pkey, next.length ? next : ALL_PROCESSES, by)
  return { changed: plan.length }
}
