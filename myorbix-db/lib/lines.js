// Lines in a customer's own database (customer-schema.sql): every line sits in a plant.
// A new customer gets one plant, code P1, named after the customer. Line codes are L1, L2, ...
// orbix_dev.customer_line keeps the central copy (line_pkey = production_line.id), the SandMan way.

export const FIRST_PLANT_CODE = 'P1'
const LINE_CODE_RE = /^L(\d+)$/

/** Next free line code after the given codes: ['L1','L3','X'] -> 'L4'. */
export function nextLineCode (codes) {
  const max = codes.reduce((m, c) => {
    const hit = LINE_CODE_RE.exec(String(c))
    return hit ? Math.max(m, Number(hit[1])) : m
  }, 0)
  return `L${max + 1}`
}

/** The customer's first plant; created (P1, "<customer> Plant") when there is none. Returns its id. */
export async function ensurePlant (db, customerName) {
  const [[found]] = await db.query('SELECT id FROM plant ORDER BY id LIMIT 1')
  if (found) return found.id
  const [res] = await db.query('INSERT INTO plant (code, name) VALUES (?, ?)',
    [FIRST_PLANT_CODE, `${customerName} Plant`.slice(0, 160)])
  return res.insertId
}

/** Adds a line to the plant. Returns { id, added }; added is false when the name is already there. */
export async function insertLine (db, plantId, name) {
  const [[same]] = await db.query('SELECT id FROM production_line WHERE plant_id = ? AND name = ?', [plantId, name])
  if (same) return { id: same.id, added: false }
  const [rows] = await db.query('SELECT code FROM production_line WHERE plant_id = ?', [plantId])
  const [res] = await db.query(
    'INSERT INTO production_line (plant_id, code, name, sort_order) VALUES (?, ?, ?, ?)',
    [plantId, nextLineCode(rows.map((r) => r.code)), name, rows.length + 1])
  return { id: res.insertId, added: true }
}

/** Renames a line. Returns 'ok', 'missing' (no such line) or 'taken' (another line of its plant has that name). */
export async function renameLine (db, lineId, name) {
  const [[line]] = await db.query('SELECT plant_id FROM production_line WHERE id = ?', [lineId])
  if (!line) return 'missing'
  const [[same]] = await db.query('SELECT id FROM production_line WHERE plant_id = ? AND name = ? AND id <> ?', [line.plant_id, name, lineId])
  if (same) return 'taken'
  await db.query('UPDATE production_line SET name = ? WHERE id = ?', [name, lineId])
  return 'ok'
}

/** All lines of the customer database, for the central copy. */
export async function listLines (db) {
  const [rows] = await db.query('SELECT id, name, is_active FROM production_line ORDER BY sort_order, id')
  return rows
}

/** Turns a line on or off. Returns true when the line exists. */
export async function updateLineActive (db, lineId, active) {
  const [res] = await db.query('UPDATE production_line SET is_active = ? WHERE id = ?', [active ? 1 : 0, lineId])
  return res.affectedRows > 0
}
