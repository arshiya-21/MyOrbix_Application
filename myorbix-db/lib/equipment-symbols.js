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
  if (cats.length) CATEGORIES = cats.map((r) => ({ key: r.category_key, name: r.name, process: r.process_key }))
  return processList()
}

/** The tables, Foundry Process and its eight categories (only missing rows are added, so renames stay), then a read. */
export async function ensureProcesses (pool) {
  await pool.query(FOUNDRY_PROCESS_TABLE_SQL)
  await pool.query(PROCESS_CATEGORY_TABLE_SQL)
  for (const [i, p] of FOUNDRY_PROCESSES.entries()) {
    await pool.query('INSERT IGNORE INTO foundry_process (process_key, name, sort_order, is_builtin, created_by) VALUES (?, ?, ?, 1, ?)',
      [p.key, p.name, (i + 1) * 10, 'system'])
  }
  for (const [i, c] of FIRST_CATEGORIES.entries()) {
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
  ['customers', "VARCHAR(2000) NOT NULL DEFAULT '*' COMMENT 'customers.pkey list, comma separated, who are offered it; * = every customer' AFTER definition"]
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
       FROM equipment_symbol ORDER BY category, name`)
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

/** One item made by the super admin, with its definition (for the designer); null when not found or built in. */
export async function getCustomEquipment (pool, key) {
  if (!SYMBOL_KEY_RE.test(String(key))) return null
  const [[r]] = await pool.query('SELECT definition FROM equipment_symbol WHERE symbol_key = ? AND definition IS NOT NULL', [key])
  return r ? JSON.parse(r.definition) : null
}

/** Every item made by the super admin, as the Studio's import / export file ({ format, version, items }). */
export async function exportCustomEquipment (pool) {
  const [rows] = await pool.query('SELECT definition FROM equipment_symbol WHERE definition IS NOT NULL ORDER BY name')
  return { format: 'sandman-equipment', version: 1, items: rows.map((r) => JSON.parse(r.definition)) }
}

/** Removes equipment made by the super admin (built-in items can only be hidden). Returns false when not removable. */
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
  const key = String(processKey || '').toLowerCase()
  if (!isCategory(key)) throw new AuthError('Unknown process.')
  const [list] = await pool.query('SELECT pkey, name FROM customers WHERE deleted = 0')
  const want = customers === ALL_CUSTOMERS || (Array.isArray(customers) && customers.includes(ALL_CUSTOMERS))
    ? new Set(list.map((c) => c.pkey))
    : new Set((Array.isArray(customers) ? customers : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))
  const runsOf = await allCustomerProcesses(pool)
  const every = categoryKeys()
  const plan = []
  for (const c of list) {
    const runs = runsOf.get(c.pkey) || []
    const has = !runs.length || runs.includes(key)
    const gets = want.has(c.pkey)
    if (has === gets) continue
    let next = gets ? [...runs, key] : (runs.length ? runs : every).filter((k) => k !== key)
    if (!next.length) throw new AuthError(`${c.name} would be left with no foundry process. Give it another process first.`)
    if (next.length === every.length) next = [] // every process
    plan.push([c.pkey, next])
  }
  for (const [pkey, next] of plan) await setCustomerProcesses(pool, pkey, next.length ? next : ALL_PROCESSES, by)
  return { changed: plan.length }
}
