// Video library (as mpulse's Library page): sections of videos that customers watch in MyOrbix › Library › Videos.
// 24 Dec: the videos in the "Administration" section are for the company admin only; every other section is for
// the company admin and users. (The audience column is kept but no longer decides it.)
// Only the super admin adds, changes or removes them (Others › Video Library). A video is a YouTube link or a file
// uploaded to the MyOrbix server (kept on disk by the server; the table holds its name, type and size).
import { AuthError } from './auth.js'

const TITLE_MAX = 200
const CAPTION_MAX = 2000
export const VIDEO_TYPES = Object.freeze({ 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/ogg': '.ogv', 'video/quicktime': '.mov' })
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/

export const LIBRARY_TABLES_SQL = [
  `CREATE TABLE IF NOT EXISTS library_section (
  pkey            INT          NOT NULL AUTO_INCREMENT,
  title           VARCHAR(200) NOT NULL,
  sort_order      INT          NOT NULL DEFAULT 0,
  created_on      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      VARCHAR(160) NULL,
  last_updated_on DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (pkey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Video library sections (super admin)'`,
  `CREATE TABLE IF NOT EXISTS library_video (
  pkey            INT          NOT NULL AUTO_INCREMENT,
  section_pkey    INT          NULL,
  title           VARCHAR(200) NOT NULL,
  caption         TEXT         NULL,
  source          ENUM('youtube','file') NOT NULL,
  youtube_id      VARCHAR(11)  NULL COMMENT 'source = youtube: the YouTube video id',
  file_name       VARCHAR(80)  NULL COMMENT 'source = file: the stored file, in the server''s video folder',
  file_type       VARCHAR(40)  NULL,
  file_size       BIGINT       NULL,
  audience        ENUM('all','admin') NOT NULL DEFAULT 'all' COMMENT 'all = company admin and users; admin = company admin only',
  sort_order      INT          NOT NULL DEFAULT 0,
  created_on      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      VARCHAR(160) NULL,
  last_updated_on DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (pkey),
  KEY ix_library_video_section (section_pkey),
  CONSTRAINT fk_library_video_section FOREIGN KEY (section_pkey) REFERENCES library_section (pkey) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Video library videos (super admin)'`
]

/* 24 Dec: one section per MyOrbix module (the app's side menu), added once: on a new library, or when the library
   gets the audience column. A section the super admin deletes later does not come back. */
export const MODULE_SECTIONS = Object.freeze(['Digital Twin', 'Asset Performance', 'Data Management', 'Administration'])
export const AUDIENCES = Object.freeze(['all', 'admin'])

export async function ensureLibraryTables (pool) {
  const [[had]] = await pool.query(
    "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'library_video'")
  for (const sql of LIBRARY_TABLES_SQL) await pool.query(sql)
  const [cols] = await pool.query(
    "SELECT LOWER(column_name) AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'library_video'")
  const addAudience = !cols.some((r) => r.c === 'audience')
  if (addAudience) {
    await pool.query("ALTER TABLE library_video ADD COLUMN audience ENUM('all','admin') NOT NULL DEFAULT 'all' COMMENT 'all = company admin and users; admin = company admin only' AFTER file_size")
  }
  if (addAudience || !Number(had.n)) await addModuleSections(pool)
}

/** Adds a section for each module that has none yet (titles compared without case). Returns how many were added. */
export async function addModuleSections (pool, by = 'MyOrbix') {
  const [rows] = await pool.query('SELECT title, sort_order FROM library_section')
  const have = new Set(rows.map((r) => r.title.trim().toLowerCase()))
  let order = rows.reduce((m, r) => Math.max(m, r.sort_order), -1)
  let added = 0
  for (const t of MODULE_SECTIONS) {
    if (have.has(t.toLowerCase())) continue
    await pool.query('INSERT INTO library_section (title, sort_order, created_by) VALUES (?, ?, ?)', [t, ++order, by])
    added++
  }
  return added
}

/** The 11-character video id from a YouTube link (watch, youtu.be, shorts, embed, live) or a bare id; null otherwise. */
export function youtubeId (text) {
  const s = String(text ?? '').trim()
  if (YOUTUBE_ID_RE.test(s)) return s
  let u
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s) } catch { return null }
  const host = u.hostname.replace(/^(www|m|music)\./, '').toLowerCase()
  let id = null
  if (host === 'youtu.be') id = u.pathname.split('/')[1]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || (/^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(u.pathname) || [])[1]
  }
  return id && YOUTUBE_ID_RE.test(id) ? id : null
}

const int = (v, d = 0) => (Number.isInteger(Number(v)) ? Number(v) : d)

export function validateSection (body) {
  const title = String(body?.title ?? '').trim()
  if (!title || title.length > TITLE_MAX) throw new AuthError(`Section title is required (up to ${TITLE_MAX} characters).`)
  return Object.freeze({ title, sortOrder: int(body.sortOrder) })
}

/** A video's details from the form. YouTube videos need a link; file videos get their file by a separate upload. */
export function validateVideo (body, { isNew } = {}) {
  const title = String(body?.title ?? '').trim()
  if (!title || title.length > TITLE_MAX) throw new AuthError(`Title is required (up to ${TITLE_MAX} characters).`)
  const caption = String(body.caption ?? '').trim()
  if (caption.length > CAPTION_MAX) throw new AuthError(`Caption is longer than ${CAPTION_MAX} characters.`)
  const source = body.source === 'file' ? 'file' : 'youtube'
  let ytId = null
  if (source === 'youtube') {
    ytId = youtubeId(body.youtube)
    if (!ytId) throw new AuthError('Paste a YouTube link (youtube.com/watch?v=…, youtu.be/…) or the 11-character video id.')
  }
  const sectionId = body.sectionId === '' || body.sectionId == null ? null : int(body.sectionId, -1)
  if (sectionId !== null && sectionId < 1) throw new AuthError('Choose a section.')
  if (!isNew && body.source !== undefined && !['file', 'youtube'].includes(body.source)) throw new AuthError('Unknown video source.')
  const audience = 'all' // who sees it follows the section now (adminOnlySection), not a setting per video
  return Object.freeze({ title, caption, source, youtubeId: ytId, sectionId, sortOrder: int(body.sortOrder), audience })
}

/** The section whose videos only the company admin sees: the one called "Administration". */
export const adminOnlySection = (title) => String(title || '').trim().toLowerCase() === 'administration'

const videoOut = (r, adminIds) => ({
  id: r.id, sectionId: r.section_id, title: r.title, caption: r.caption || '', source: r.source,
  youtubeId: r.youtube_id, hasFile: Boolean(r.file_name), fileType: r.file_type, fileSize: r.file_size,
  audience: adminIds.has(r.section_id) ? 'admin' : 'all',
  sortOrder: r.sort_order, updatedAt: r.updated_at
})

/**
 * Sections (with their videos) and the videos in no section. `ready` = only videos a viewer can play.
 * `adminVideos` false = leave out the Administration section and its videos (a customer user who is not an admin).
 */
export async function listLibrary (pool, { ready = false, adminVideos = true } = {}) {
  const [sections] = await pool.query('SELECT pkey AS id, title, sort_order FROM library_section ORDER BY sort_order, title')
  const [videos] = await pool.query(
    `SELECT pkey AS id, section_pkey AS section_id, title, caption, source, youtube_id, file_name, file_type, file_size, audience, sort_order,
            last_updated_on AS updated_at
       FROM library_video ORDER BY sort_order, title`)
  const adminIds = new Set(sections.filter((s) => adminOnlySection(s.title)).map((s) => s.id))
  const playable = videos.filter((v) => (!ready || v.source === 'youtube' || v.file_name) && (adminVideos || !adminIds.has(v.section_id))).map((v) => videoOut(v, adminIds))
  return {
    sections: sections.filter((s) => adminVideos || !adminIds.has(s.id)).map((s) => ({ id: s.id, title: s.title, sortOrder: s.sort_order, videos: playable.filter((v) => v.sectionId === s.id) })),
    loose: playable.filter((v) => v.sectionId === null || !sections.some((s) => s.id === v.sectionId))
  }
}

export async function addSection (pool, s, by) {
  const [res] = await pool.query('INSERT INTO library_section (title, sort_order, created_by) VALUES (?, ?, ?)', [s.title, s.sortOrder, String(by).slice(0, 160)])
  return res.insertId
}
export async function updateSection (pool, id, s) {
  const [res] = await pool.query('UPDATE library_section SET title = ?, sort_order = ? WHERE pkey = ?', [s.title, s.sortOrder, id])
  return res.affectedRows > 0
}
/** Removes a section; its videos stay, in no section. */
export async function deleteSection (pool, id) {
  const [res] = await pool.query('DELETE FROM library_section WHERE pkey = ?', [id])
  return res.affectedRows > 0
}

export async function addVideo (pool, v, by) {
  const [res] = await pool.query(
    'INSERT INTO library_video (section_pkey, title, caption, source, youtube_id, audience, sort_order, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [v.sectionId, v.title, v.caption, v.source, v.youtubeId, v.audience, v.sortOrder, String(by).slice(0, 160)])
  return res.insertId
}

/** Changes a video. Switching a file video to YouTube returns the old file name so the caller can delete the file. */
export async function updateVideo (pool, id, v) {
  const [[old]] = await pool.query('SELECT source, file_name FROM library_video WHERE pkey = ?', [id])
  if (!old) return { found: false }
  const dropFile = v.source === 'youtube' && old.file_name ? old.file_name : null
  await pool.query(
    `UPDATE library_video SET section_pkey = ?, title = ?, caption = ?, source = ?, youtube_id = ?, audience = ?, sort_order = ?
       ${dropFile ? ', file_name = NULL, file_type = NULL, file_size = NULL' : ''} WHERE pkey = ?`,
    [v.sectionId, v.title, v.caption, v.source, v.youtubeId, v.audience, v.sortOrder, id])
  return { found: true, dropFile }
}

/** Removes a video; returns its stored file name (to delete) or null, and found. */
export async function deleteVideo (pool, id) {
  const [[old]] = await pool.query('SELECT file_name FROM library_video WHERE pkey = ?', [id])
  if (!old) return { found: false, dropFile: null }
  await pool.query('DELETE FROM library_video WHERE pkey = ?', [id])
  return { found: true, dropFile: old.file_name }
}

/** The stored file of a file video: { fileName, fileType, fileSize, audience } or null. */
export async function videoFile (pool, id) {
  const [[r]] = await pool.query(
    `SELECT v.file_name, v.file_type, v.file_size, s.title AS section_title
       FROM library_video v LEFT JOIN library_section s ON s.pkey = v.section_pkey
      WHERE v.pkey = ? AND v.source = 'file' AND v.file_name IS NOT NULL`, [id])
  return r ? { fileName: r.file_name, fileType: r.file_type, fileSize: Number(r.file_size), audience: adminOnlySection(r.section_title) ? 'admin' : 'all' } : null
}

/** Records an uploaded file on a file video; returns the file it replaced (to delete), or found: false. */
export async function setVideoFile (pool, id, file) {
  const [[old]] = await pool.query("SELECT file_name FROM library_video WHERE pkey = ? AND source = 'file'", [id])
  if (!old) return { found: false, dropFile: null }
  await pool.query('UPDATE library_video SET file_name = ?, file_type = ?, file_size = ? WHERE pkey = ?', [file.fileName, file.fileType, file.fileSize, id])
  return { found: true, dropFile: old.file_name && old.file_name !== file.fileName ? old.file_name : null }
}

/** True when the video exists and is a file video (so a file may be uploaded to it). */
export async function isFileVideo (pool, id) {
  const [[r]] = await pool.query("SELECT 1 AS ok FROM library_video WHERE pkey = ? AND source = 'file'", [id])
  return Boolean(r)
}
