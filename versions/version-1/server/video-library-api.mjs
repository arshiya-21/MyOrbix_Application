// Video library: the super admin publishes videos (Others › Video Library); customers watch them in Library › Videos,
// the company admin all of them, other users those not kept for the company admin only. A video is a YouTube link or a file kept in the server's video folder.
//
//   GET    /api/library                          sections and playable videos (customer user or super admin);
//                                                a user who is not the company admin gets no admin-only videos (24 Dec)
//   GET    /api/library/videos/<id>/file         the file, with Range support so the player can seek
//   GET    /mosa/api/library                     everything, for the console
//   POST   /mosa/api/library/sections            { title, sortOrder }
//   POST   /mosa/api/library/sections/<id>       change;  DELETE removes (its videos stay, in no section)
//   POST   /mosa/api/library/sections/modules    adds a section for each MyOrbix module that has none
//   POST   /mosa/api/library/videos              { title, caption, source: youtube|file, youtube, sectionId, sortOrder, audience: all|admin }
//   POST   /mosa/api/library/videos/<id>         change;  DELETE removes (and its file)
//   PUT    /mosa/api/library/videos/<id>/file    the file itself as the request body (Content-Type video/mp4, webm, ogg, quicktime)
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { readJson, sendJson } from './http-util.mjs'
import {
  VIDEO_TYPES, listLibrary, validateSection, addSection, updateSection, deleteSection, validateVideo, addVideo, updateVideo,
  deleteVideo, videoFile, setVideoFile, isFileVideo, addModuleSections
} from '../../../myorbix-db/lib/video-library.js'

const FILE_RE = /^\/api\/library\/videos\/(\d{1,18})\/file$/
const SECTION_RE = /^\/mosa\/api\/library\/sections(?:\/(\d{1,18}))?$/
const VIDEO_RE = /^\/mosa\/api\/library\/videos(?:\/(\d{1,18})(\/file)?)?$/
const STORED_NAME_RE = /^v\d{1,18}-[a-f0-9]{16}\.(mp4|webm|ogv|mov)$/

/** @param {{ central, dir, maxBytes, log }} deps  dir: the video folder; maxBytes: largest upload */
export function createVideoLibraryApi ({ central, dir, maxBytes, log }) {
  const ok = (res, body = { ok: true }) => sendJson(res, 200, body)
  const fileOf = (name) => (STORED_NAME_RE.test(String(name)) ? join(dir, name) : null)
  const drop = (name) => { const f = fileOf(name); if (f) unlink(f).catch(() => {}) }

  async function streamFile (req, res, id, adminVideos) {
    const v = await videoFile(central, id)
    if (v && v.audience === 'admin' && !adminVideos) { sendJson(res, 403, { error: 'This video is for your company admin only.' }); return }
    const file = v && fileOf(v.fileName)
    let size = 0
    try { size = file ? (await stat(file)).size : 0 } catch { size = 0 }
    if (!size) { sendJson(res, 404, { error: 'This video file is not on the server.' }); return }
    const base = { 'Content-Type': v.fileType || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' }
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''))
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); res.end(); return }
      res.writeHead(206, { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 })
      if (req.method === 'HEAD') { res.end(); return }
      createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
      return
    }
    res.writeHead(200, { ...base, 'Content-Length': size })
    if (req.method === 'HEAD') { res.end(); return }
    createReadStream(file).on('error', () => res.destroy()).pipe(res)
  }

  /** Writes the request body to the video folder; resolves to the stored file's details. Never buffers the video. */
  async function receiveFile (req, id) {
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()
    const ext = VIDEO_TYPES[type]
    if (!ext) throw Object.assign(new Error('Upload an MP4, WebM, OGG or MOV video.'), { status: 415 })
    const declared = Number(req.headers['content-length'] || 0)
    if (declared > maxBytes) throw Object.assign(new Error(`The video is larger than ${Math.round(maxBytes / 1048576)} MB.`), { status: 413 })
    await mkdir(dir, { recursive: true })
    const name = `v${id}-${randomBytes(8).toString('hex')}${ext}`
    const part = join(dir, name + '.part')
    let bytes = 0
    await new Promise((resolve, reject) => {
      const out = createWriteStream(part, { flags: 'wx' })
      const fail = (err) => { req.unpipe(out); out.destroy(); unlink(part).catch(() => {}); reject(err) }
      req.on('data', (chunk) => {
        bytes += chunk.length
        if (bytes > maxBytes) fail(Object.assign(new Error(`The video is larger than ${Math.round(maxBytes / 1048576)} MB.`), { status: 413 }))
      })
      req.on('aborted', () => fail(new Error('The upload stopped before the end.')))
      out.on('error', fail)
      out.on('finish', () => (bytes > 0 && bytes <= maxBytes ? resolve() : fail(Object.assign(new Error('The video file is empty.'), { status: 400 }))))
      req.pipe(out)
    })
    await rename(part, join(dir, name))
    return { fileName: name, fileType: type, fileSize: bytes }
  }

  async function forViewer (req, res, path, method, viewer) {
    if (path !== '/api/library' && !FILE_RE.test(path)) return false
    if (!viewer) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    if (method !== 'GET' && method !== 'HEAD') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    // the company admin and the super admin (no customer) see every video; other users only the ones for everyone
    const adminVideos = viewer.kind === 'super_admin' || viewer.isAdmin === true
    if (path === '/api/library') { ok(res, await listLibrary(central, { ready: true, adminVideos })); return true }
    await streamFile(req, res, Number(FILE_RE.exec(path)[1]), adminVideos)
    return true
  }

  async function forAdmin (req, res, path, method, admin) {
    if (!path.startsWith('/mosa/api/library')) return false
    const by = admin.userName
    if (path === '/mosa/api/library/sections/modules') {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      await readJson(req) // JSON only: refuses a plain cross-site form post
      const added = await addModuleSections(central, by)
      log(`library: ${added} module section(s) added by ${by}`)
      ok(res, { added })
      return true
    }
    if (path === '/mosa/api/library') {
      if (method !== 'GET') sendJson(res, 405, { error: 'Not allowed.' })
      else ok(res, { ...(await listLibrary(central)), maxMb: Math.round(maxBytes / 1048576) })
      return true
    }
    const s = SECTION_RE.exec(path)
    if (s) {
      const id = s[1] ? Number(s[1]) : null
      if (!id && method === 'POST') { const sec = validateSection(await readJson(req)); ok(res, { id: await addSection(central, sec, by) }); log(`library section "${sec.title}" added by ${by}`) } else if (id && method === 'POST') {
        if (!(await updateSection(central, id, validateSection(await readJson(req))))) sendJson(res, 404, { error: 'There is no such section.' }); else ok(res)
      } else if (id && method === 'DELETE') {
        if (!(await deleteSection(central, id))) sendJson(res, 404, { error: 'There is no such section.' }); else { log(`library section ${id} deleted by ${by}`); ok(res) }
      } else sendJson(res, 405, { error: 'Not allowed.' })
      return true
    }
    const v = VIDEO_RE.exec(path)
    if (v) {
      const id = v[1] ? Number(v[1]) : null
      if (id && v[2]) {
        if (method !== 'PUT') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
        if (!(await isFileVideo(central, id))) { sendJson(res, 404, { error: 'Choose "Uploaded file" for this video first, then upload.' }); return true }
        const file = await receiveFile(req, id)
        const r = await setVideoFile(central, id, file)
        if (!r.found) { drop(file.fileName); sendJson(res, 404, { error: 'There is no such file video.' }); return true }
        if (r.dropFile) drop(r.dropFile)
        log(`library video ${id}: file uploaded (${Math.round(file.fileSize / 1048576)} MB) by ${by}`)
        ok(res, { fileSize: file.fileSize })
        return true
      }
      if (!id && method === 'POST') {
        const video = validateVideo(await readJson(req), { isNew: true })
        const newId = await addVideo(central, video, by)
        log(`library video "${video.title}" added by ${by}`)
        ok(res, { id: newId })
      } else if (id && method === 'POST') {
        const r = await updateVideo(central, id, validateVideo(await readJson(req), { isNew: false }))
        if (!r.found) sendJson(res, 404, { error: 'There is no such video.' })
        else { if (r.dropFile) drop(r.dropFile); ok(res) }
      } else if (id && method === 'DELETE') {
        const r = await deleteVideo(central, id)
        if (!r.found) sendJson(res, 404, { error: 'There is no such video.' })
        else { if (r.dropFile) drop(r.dropFile); log(`library video ${id} deleted by ${by}`); ok(res) }
      } else sendJson(res, 405, { error: 'Not allowed.' })
      return true
    }
    return false
  }

  return { forViewer, forAdmin }
}
