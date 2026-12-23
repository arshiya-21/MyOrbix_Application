// Equipment symbols: one drawing (SVG) per equipment type of the Digital Twin library, kept in the central
// database (orbix_dev.equipment_symbol) and used by every customer: Maintenance pictures, QR cards, reports.
// The table is created and filled at server start from schema/equipment-symbols.json (exported from the
// Studio library). Only missing types are added, so a drawing changed in the database is never overwritten.

export const SYMBOL_KEY_RE = /^[A-Za-z0-9_-]{1,80}$/
const NAME_MAX = 160
const CATEGORY_MAX = 80
const UNSAFE_SVG_RE = /<script|<foreignObject|\son[a-z]+\s*=|javascript:/i

export const SYMBOL_TABLE_SQL = `CREATE TABLE IF NOT EXISTS equipment_symbol (
  symbol_key  VARCHAR(80)  NOT NULL COMMENT 'Digital Twin equipment type, e.g. dl_sand_muller_pan',
  name        VARCHAR(160) NOT NULL,
  category    VARCHAR(80)  NOT NULL DEFAULT '',
  svg         MEDIUMTEXT   NOT NULL COMMENT 'standalone SVG, no scripts',
  created_on  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_on  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (symbol_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Equipment drawings shared by all customers'`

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

/**
 * Creates the table when missing and adds the symbols it does not have yet.
 * @returns {Promise<{ added: number, total: number }>}
 */
export async function ensureEquipmentSymbols (pool, symbols) {
  const checked = symbols.map(validateSymbol)
  await pool.query(SYMBOL_TABLE_SQL)
  const [rows] = await pool.query('SELECT symbol_key FROM equipment_symbol')
  const have = new Set(rows.map((r) => r.symbol_key))
  const missing = checked.filter((s) => !have.has(s.key))
  for (const s of missing) {
    await pool.query(
      'INSERT IGNORE INTO equipment_symbol (symbol_key, name, category, svg) VALUES (?, ?, ?, ?)',
      [s.key, s.name, s.category, s.svg])
  }
  return { added: missing.length, total: have.size + missing.length }
}

/** One symbol's drawing, or null when the key is unknown. */
export async function getSymbol (pool, key) {
  if (!SYMBOL_KEY_RE.test(String(key))) return null
  const [rows] = await pool.query('SELECT svg, updated_on FROM equipment_symbol WHERE symbol_key = ?', [key])
  if (!rows[0]) return null
  return { svg: rows[0].svg, updatedOn: new Date(rows[0].updated_on) }
}
