// Loops (Digital Twin drawings) saved per customer and per foundry line, in the customer's own database.
// One loop per process (sand, melting, ...) per line (customer-schema.sql): the `process_loop` row keeps the
// draft that autosave overwrites; Publish writes a fixed `process_loop_version` and points the loop at it
// (as Digital Loop: saving never changes what other people see, publishing does).
// Lines come from orbix_dev.customer_line; its line_pkey is production_line.id in the customer's database.
import { AuthError } from './auth.js'

export const PROCESS_RE = /^[A-Za-z0-9_-]{1,40}$/
export const MAX_LAYOUT_BYTES = 12 * 1024 * 1024
const NAME_MAX = 200
const NOTE_MAX = 500

/** The customer's active lines, as the app's Line dropdown shows them. */
export async function listLines (central, customerPkey) {
  const [rows] = await central.query(
    `SELECT line_pkey, name FROM customer_line
      WHERE customer_pkey = ? AND deleted = 0 AND is_active = 1 ORDER BY line_pkey`, [customerPkey])
  return rows.map((r) => ({ pkey: r.line_pkey, name: r.name }))
}

/** The line, if it is an active line of this customer; otherwise an error the user can read. */
export async function lineOf (central, customerPkey, linePkey) {
  const n = Number(linePkey)
  if (!Number.isInteger(n) || n < 1) throw new AuthError('Choose a line.')
  const line = (await listLines(central, customerPkey)).find((l) => l.pkey === n)
  if (!line) throw new AuthError('That line is not one of your active lines.')
  return line
}

export function validProcess (process) {
  const p = String(process ?? '')
  if (!PROCESS_RE.test(p)) throw new AuthError('Unknown loop.')
  return p.toLowerCase()
}

/**
 * Checks a drawing as the Studio sends it ({DOC: {name, blocks: [...]}, REG: {...}}) and returns it as text.
 * The Studio checks the equipment itself when it opens a loop; the server only refuses what is not a loop.
 */
export function validateLayout (layout) {
  const ok = layout && typeof layout === 'object' && !Array.isArray(layout) &&
    layout.DOC && typeof layout.DOC === 'object' && Array.isArray(layout.DOC.blocks) &&
    layout.REG && typeof layout.REG === 'object' && !Array.isArray(layout.REG)
  if (!ok) throw new AuthError('That is not a loop drawing.')
  const text = JSON.stringify({ DOC: layout.DOC, REG: layout.REG })
  if (Buffer.byteLength(text, 'utf8') > MAX_LAYOUT_BYTES) throw new AuthError('The loop is too large to save (12 MB at most).')
  return text
}

export function loopName (layoutText, process) {
  let name = ''
  try { name = String(JSON.parse(layoutText).DOC.name ?? '') } catch { /* fall back below */ }
  name = name.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
  return name || (process === 'sand' ? 'Digital Sand Loop' : `${process} loop`)
}

const iso = (d) => (d ? new Date(d).toISOString() : null)

/**
 * The line's loop for one process. `withDraft` only for people who may edit: everyone else
 * gets the published version alone. published.byUserPkey: who published (users.pkey in orbix_dev).
 */
export async function getLoop (pool, linePkey, process, { withDraft }) {
  const [[d]] = await pool.query(
    `SELECT d.id, d.name, d.status, d.draft_saved_at, d.draft_saved_by, ${withDraft ? 'd.draft_layout' : 'NULL AS draft_layout'},
            v.version_no, v.layout AS published_layout, v.created_at AS published_on, v.created_by AS published_by, v.note
       FROM process_loop d LEFT JOIN process_loop_version v ON v.id = d.published_version_id
      WHERE d.line_id = ? AND d.process_key = ?`,
    [linePkey, process])
  if (!d) return { name: null, draft: null, published: null }
  return {
    name: d.name,
    draft: withDraft && d.draft_layout ? { layout: d.draft_layout, savedOn: iso(d.draft_saved_at), savedBy: d.draft_saved_by } : null,
    published: d.version_no
      ? { version: d.version_no, layout: d.published_layout, on: iso(d.published_on), byUserPkey: d.published_by, note: d.note }
      : null,
    draftSavedOn: iso(d.draft_saved_at)
  }
}

/** Autosave: keeps one draft per process per line (creates the loop row the first time). who: { userName, userPkey }. */
export async function saveDraft (pool, linePkey, process, layoutText, who) {
  const name = loopName(layoutText, process)
  await pool.query(
    `INSERT INTO process_loop (line_id, process_key, name, status, draft_layout, draft_saved_at, draft_saved_by, created_by)
     VALUES (?, ?, ?, 'draft', ?, NOW(3), ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), draft_layout = VALUES(draft_layout), draft_saved_at = NOW(3),
                             draft_saved_by = VALUES(draft_saved_by), updated_by = ?`,
    [linePkey, process, name, layoutText, who.userName, who.userPkey ?? null, who.userPkey ?? null])
  const [[row]] = await pool.query('SELECT draft_saved_at FROM process_loop WHERE line_id = ? AND process_key = ?', [linePkey, process])
  return { savedOn: iso(row.draft_saved_at) }
}

/** Publish: the current draft becomes the next fixed version, and everyone on the line now sees it. who: { userPkey }. */
export async function publishLoop (pool, linePkey, process, note, who) {
  const text = String(note ?? '').trim().slice(0, NOTE_MAX) || null
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[d]] = await conn.query(
      `SELECT d.id, d.draft_layout, v.layout AS published_layout, v.version_no AS published_no
         FROM process_loop d LEFT JOIN process_loop_version v ON v.id = d.published_version_id
        WHERE d.line_id = ? AND d.process_key = ? FOR UPDATE`,
      [linePkey, process])
    if (!d || !d.draft_layout) throw new AuthError('Nothing to publish yet: draw the loop first.')
    if (d.published_layout === d.draft_layout) throw new AuthError(`No changes since version ${d.published_no}.`)
    const [[m]] = await conn.query('SELECT COALESCE(MAX(version_no), 0) AS n FROM process_loop_version WHERE loop_id = ?', [d.id])
    const versionNo = m.n + 1
    const [ins] = await conn.query(
      'INSERT INTO process_loop_version (loop_id, version_no, layout, note, created_by) VALUES (?, ?, ?, ?, ?)',
      [d.id, versionNo, d.draft_layout, text, who.userPkey ?? null])
    await conn.query(
      "UPDATE process_loop SET status = 'published', published_version_id = ?, updated_by = ? WHERE id = ?",
      [ins.insertId, who.userPkey ?? null, d.id])
    await conn.commit()
    return { version: versionNo }
  } catch (e) {
    await conn.rollback()
    throw e
  } finally {
    conn.release()
  }
}
