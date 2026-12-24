// Loops (Digital Twin drawings) saved per customer and per foundry line, in the customer's own database.
// One loop per process (sand, melting, ...) per line (customer-schema.sql): the `process_loop` row keeps the
// draft that autosave overwrites; Publish writes a fixed `process_loop_version` and points the loop at it
// (as Digital Loop: saving never changes what other people see, publishing does).
// Lines come from orbix_dev.customer_line; its line_pkey is production_line.id in the customer's database.
import { createHash } from 'node:crypto'
import { AuthError } from './auth.js'

export const PROCESS_RE = /^[A-Za-z0-9_-]{1,40}$/
export const MAX_LAYOUT_BYTES = 12 * 1024 * 1024
const NAME_MAX = 200
const NOTE_MAX = 500
const WHO_MAX = 160
const TAG_MAX = 200
const NODE_MAX = 120
const MONITOR_TAG_MAX = 160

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
const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const whoName = (who) => String(who?.name || who?.userName || '').slice(0, WHO_MAX) || null

/**
 * What a drawing holds, for the columns and indexes kept next to it: name, counts, size, fingerprint,
 * which block or stream reads which data tag, and the tags on the monitor panel.
 */
export function layoutFacts (layoutText, process = 'sand') {
  const o = JSON.parse(layoutText)
  const doc = o.DOC || {}
  const blocks = Array.isArray(doc.blocks) ? doc.blocks : []
  const streams = Array.isArray(doc.streams) ? doc.streams : []
  const seen = new Set()
  const bindings = []
  const bind = (node, tag) => {
    const n = String(node ?? '').slice(0, NODE_MAX)
    const t = String(tag ?? '').trim()
    if (!n || !t || t.length > TAG_MAX || seen.has(n + '\u0000' + t)) return
    seen.add(n + '\u0000' + t)
    bindings.push({ node: n, tag: t })
  }
  for (const b of blocks) for (const t of (Array.isArray(b.tags) ? b.tags : [])) bind(b.id, typeof t === 'string' ? t : t?.id)
  for (const s of streams) if (s.tag) bind(s.id, typeof s.tag === 'string' ? s.tag : s.tag?.id)
  const monitor = [...new Set((Array.isArray(doc.mon?.tags) ? doc.mon.tags : []).map((t) => String(t ?? '').trim())
    .filter((t) => t && t.length <= MONITOR_TAG_MAX))]
  return {
    name: loopName(layoutText, process),
    equipment: blocks.length,
    streams: streams.length,
    tags: o.REG && typeof o.REG === 'object' ? Object.keys(o.REG).length : 0,
    bytes: Buffer.byteLength(layoutText, 'utf8'),
    sha256: sha256(layoutText),
    bindings,
    monitor
  }
}

/**
 * Fills what is kept next to one version: its columns (name, counts, size, fingerprint) and its tag index
 * (process_loop_tag). Safe to run again: the index is rebuilt. conn: a connection or pool of the customer database.
 */
export async function indexVersion (conn, versionId, layoutText, process) {
  const f = layoutFacts(layoutText, process)
  await conn.query(
    `UPDATE process_loop_version SET loop_name = ?, equipment_count = ?, stream_count = ?, tag_count = ?,
            layout_bytes = ?, layout_sha256 = ? WHERE id = ?`,
    [f.name, f.equipment, f.streams, f.tags, f.bytes, f.sha256, versionId])
  await conn.query('DELETE FROM process_loop_tag WHERE version_id = ?', [versionId])
  for (let i = 0; i < f.bindings.length; i += 500) {
    const rows = f.bindings.slice(i, i + 500).map((b) => [versionId, b.node, b.tag])
    await conn.query('INSERT INTO process_loop_tag (version_id, node_key, tag_name) VALUES ?', [rows])
  }
  return f
}

/** The monitor panel of the published version, as rows (process_loop_monitor_tag). */
export async function setMonitorTags (conn, loopId, tags, userPkey) {
  await conn.query('DELETE FROM process_loop_monitor_tag WHERE loop_id = ?', [loopId])
  if (!tags.length) return
  await conn.query('INSERT INTO process_loop_monitor_tag (loop_id, tag_key, sort_order, updated_by) VALUES ?',
    [tags.map((t, i) => [loopId, t, i, userPkey ?? null])])
}

/**
 * The line's loop for one process. `withDraft` only for people who may edit: everyone else
 * gets the published version alone. published.byUserPkey: who published (users.pkey in orbix_dev).
 */
export async function getLoop (pool, linePkey, process, { withDraft }) {
  const [[d]] = await pool.query(
    `SELECT d.id, d.name, d.status, d.draft_saved_at, d.draft_saved_by_name, ${withDraft ? 'd.draft_layout' : 'NULL AS draft_layout'},
            v.version_no, v.layout AS published_layout, v.created_at AS published_on, v.created_by AS published_by,
            v.created_by_name AS published_by_name, v.note, d.draft_sha256, v.layout_sha256 AS published_sha256,
            d.draft_layout IS NOT NULL AS has_draft
       FROM process_loop d LEFT JOIN process_loop_version v ON v.id = d.published_version_id
      WHERE d.line_id = ? AND d.process_key = ?`,
    [linePkey, process])
  if (!d) return { name: null, draft: null, published: null }
  return {
    name: d.name,
    draft: withDraft && d.draft_layout ? { layout: d.draft_layout, savedOn: iso(d.draft_saved_at), savedBy: d.draft_saved_by_name } : null,
    published: d.version_no
      ? { version: d.version_no, layout: d.published_layout, on: iso(d.published_on), byUserPkey: d.published_by, byName: d.published_by_name, note: d.note }
      : null,
    draftSavedOn: iso(d.draft_saved_at),
    draftChanged: Boolean(d.has_draft) && (!d.version_no || d.draft_sha256 !== d.published_sha256)
  }
}

/** Save: keeps one draft per process per line (creates the loop row the first time). who: { userPkey, name, userName }. */
export async function saveDraft (pool, linePkey, process, layoutText, who) {
  const name = loopName(layoutText, process)
  const by = who.userPkey ?? null
  await pool.query(
    `INSERT INTO process_loop (line_id, process_key, name, status, draft_layout, draft_saved_at, draft_saved_by, draft_saved_by_name,
                               draft_sha256, created_by, updated_by)
     VALUES (?, ?, ?, 'draft', ?, NOW(3), ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), draft_layout = VALUES(draft_layout), draft_saved_at = NOW(3),
                             draft_saved_by = VALUES(draft_saved_by), draft_saved_by_name = VALUES(draft_saved_by_name),
                             draft_sha256 = VALUES(draft_sha256), updated_by = VALUES(updated_by)`,
    [linePkey, process, name, layoutText, by, whoName(who), sha256(layoutText), by, by])
  const [[row]] = await pool.query(
    `SELECT d.draft_saved_at, d.draft_sha256, v.layout_sha256 AS published_sha256, v.version_no
       FROM process_loop d LEFT JOIN process_loop_version v ON v.id = d.published_version_id
      WHERE d.line_id = ? AND d.process_key = ?`, [linePkey, process])
  return { savedOn: iso(row.draft_saved_at), changed: !row.version_no || row.draft_sha256 !== row.published_sha256 }
}

/** How many published versions each loop keeps (as Grafana's dashboard versions); older ones are removed on publish. */
export const KEEP_VERSIONS = 10

/** Removes versions older than the newest KEEP_VERSIONS, never the live one. Their tag index goes with them. */
export async function pruneVersions (conn, loopId, keep = KEEP_VERSIONS) {
  const [res] = await conn.query(
    `DELETE v FROM process_loop_version v
       JOIN (SELECT version_no FROM process_loop_version WHERE loop_id = ? ORDER BY version_no DESC LIMIT 1 OFFSET ?) cut
         ON v.version_no <= cut.version_no
       JOIN process_loop d ON d.id = v.loop_id
      WHERE v.loop_id = ? AND (d.published_version_id IS NULL OR v.id <> d.published_version_id)`,
    [loopId, keep, loopId])
  return res.affectedRows
}

/** Writes `layoutText` as the next version and makes it the live one; then trims old versions. Inside a transaction. */
async function writeVersion (conn, loop, process, layoutText, note, who) {
  const [[m]] = await conn.query('SELECT COALESCE(MAX(version_no), 0) AS n FROM process_loop_version WHERE loop_id = ?', [loop.id])
  const versionNo = m.n + 1
  const [ins] = await conn.query(
    'INSERT INTO process_loop_version (loop_id, version_no, layout, note, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)',
    [loop.id, versionNo, layoutText, note, who.userPkey ?? null, whoName(who)])
  const facts = await indexVersion(conn, ins.insertId, layoutText, process)
  await setMonitorTags(conn, loop.id, facts.monitor, who.userPkey)
  await conn.query(
    "UPDATE process_loop SET status = 'published', published_version_id = ?, updated_by = ? WHERE id = ?",
    [ins.insertId, who.userPkey ?? null, loop.id])
  const removed = await pruneVersions(conn, loop.id)
  return { version: versionNo, equipment: facts.equipment, streams: facts.streams, tags: facts.tags, removed }
}

/** Runs fn(conn, loop) in a transaction with the line's loop row locked. */
async function withLoop (pool, linePkey, process, fn) {
  const conn = await pool.getConnection()
  try {
    await conn.beginTransaction()
    const [[loop]] = await conn.query(
      `SELECT d.id, d.draft_layout, d.draft_sha256, v.layout_sha256 AS published_sha256, v.version_no AS published_no
         FROM process_loop d LEFT JOIN process_loop_version v ON v.id = d.published_version_id
        WHERE d.line_id = ? AND d.process_key = ? FOR UPDATE`,
      [linePkey, process])
    const out = await fn(conn, loop)
    await conn.commit()
    return out
  } catch (e) {
    await conn.rollback()
    throw e
  } finally {
    conn.release()
  }
}

const cleanNote = (note) => String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) || null

/**
 * Publish: the current draft becomes the next fixed version, and everyone on the line now sees it.
 * In one transaction: the version with its columns, its tag index, the loop's monitor panel, and the trim to
 * KEEP_VERSIONS. note: what changed (optional, as Grafana's save message). who: { userPkey, name, userName }.
 */
export async function publishLoop (pool, linePkey, process, note, who) {
  return withLoop(pool, linePkey, process, async (conn, d) => {
    if (!d || !d.draft_layout) throw new AuthError('Nothing to publish yet: draw the loop first.')
    const draftSha = d.draft_sha256 || sha256(d.draft_layout)
    if (d.published_no && d.published_sha256 === draftSha) throw new AuthError(`No changes since version ${d.published_no}.`)
    return writeVersion(conn, d, process, d.draft_layout, cleanNote(note), who)
  })
}

/** The kept versions, newest first, without their drawings (the History list). */
export async function listVersions (pool, linePkey, process) {
  const [rows] = await pool.query(
    `SELECT v.version_no, v.loop_name, v.equipment_count, v.stream_count, v.tag_count, v.layout_bytes, v.note,
            v.created_by_name, v.created_at, v.id = d.published_version_id AS live
       FROM process_loop d JOIN process_loop_version v ON v.loop_id = d.id
      WHERE d.line_id = ? AND d.process_key = ? ORDER BY v.version_no DESC`,
    [linePkey, process])
  return rows.map((r) => ({
    version: r.version_no, name: r.loop_name, equipment: r.equipment_count, streams: r.stream_count, tags: r.tag_count,
    bytes: r.layout_bytes, note: r.note, by: r.created_by_name, on: iso(r.created_at), live: Boolean(r.live)
  }))
}

/** One kept version's drawing (text), or null. */
export async function versionLayout (pool, linePkey, process, versionNo) {
  const n = Number(versionNo)
  if (!Number.isInteger(n) || n < 1) return null
  const [[r]] = await pool.query(
    `SELECT v.layout FROM process_loop d JOIN process_loop_version v ON v.loop_id = d.id
      WHERE d.line_id = ? AND d.process_key = ? AND v.version_no = ?`, [linePkey, process, n])
  return r ? r.layout : null
}

/**
 * Restore (as Grafana): an older version is published again as a NEW version ("Restored from version N"), so no
 * version is lost; the working draft becomes that drawing too. who: { userPkey, name, userName }.
 */
export async function restoreVersion (pool, linePkey, process, versionNo, who) {
  const n = Number(versionNo)
  return withLoop(pool, linePkey, process, async (conn, d) => {
    if (!d) throw new AuthError('This loop has no versions yet.')
    const [[v]] = await conn.query('SELECT layout, layout_sha256 FROM process_loop_version WHERE loop_id = ? AND version_no = ?', [d.id, n])
    if (!v) throw new AuthError(`Version ${n} is no longer kept.`)
    const sha = v.layout_sha256 || sha256(v.layout)
    if (d.published_sha256 === sha) throw new AuthError(`Version ${n} is the same as the live version ${d.published_no}.`)
    await conn.query(
      `UPDATE process_loop SET draft_layout = ?, draft_sha256 = ?, draft_saved_at = NOW(3), draft_saved_by = ?, draft_saved_by_name = ?,
              name = ? WHERE id = ?`,
      [v.layout, sha, who.userPkey ?? null, whoName(who), loopName(v.layout, process), d.id])
    return writeVersion(conn, d, process, v.layout, `Restored from version ${n}`, who)
  })
}
