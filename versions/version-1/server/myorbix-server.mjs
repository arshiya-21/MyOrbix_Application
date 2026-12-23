// MyOrbix local server: serves the app/ folder (as tools/serve.py did) and does the
// real sign-in against orbix_dev, the way SandMan does:
//   /            the landing page (public)
//   /home        customer users sign in, as SandMan /home (user name + password) -> cookie orbix_sid (Path=/)
//                /login and /login.html -> /home; /landing.html and /home.html -> /
//   /mosa/home   the one super admin signs in                     -> cookie JSESSIONID (Path=/mosa, 59 min idle)
//   /mosa/admin/<page>  the console screens, each its own address (as SandMan /smsa/admin/...);
//                without a super admin session -> /mosa/home
//   /change-password  a user whose password was reset by the super admin must change it first
//   /user/dashboard  the app shell (index.html) after sign-in, as SandMan; /index.html -> /user/dashboard
// App pages (/user/dashboard, studio, plant, trace, mnt/) need a user session.
// Super admin console API: server/mosa-api.mjs.
//
// Run from versions/version-1:   node server/myorbix-server.mjs [port]
// Database settings: myorbix-db/config/orbix-context.xml + orbix.properties.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { dirname, join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../../../myorbix-db/lib/config.js'
import { createCentralPool, createCustomerPools } from '../../../myorbix-db/lib/db.js'
import {
  AuthError, signInUser, signInSuperAdmin, validateNewPassword, changeOwnPassword
} from '../../../myorbix-db/lib/auth.js'
import { createSessionStore } from './sessions.mjs'
import { createMosaApi } from './mosa-api.mjs'
import { createAccessCache, modulesForPage, userPagesForPage, accessScript } from './access.mjs'
import { createTeamApi, teamFor } from './team-api.mjs'
import { createLoopsApi } from './loops-api.mjs'
import { createConnectionsApi } from './connections-api.mjs'
import { createDataSourcesApi } from './data-sources-api.mjs'
import { createProcessRecordsApi } from './process-records-api.mjs'
import { forgetConnection, closeAll as closePlantPools } from '../../../myorbix-db/lib/plant-reader.js'
import { loadSecretKey, seal as sealSecret, open as openSecret } from '../../../myorbix-db/lib/secret-box.js'
import { createAdminApi } from './admin-api.mjs'
import { listLines } from '../../../myorbix-db/lib/loops.js'
import { createLogoApi } from './logo-api.mjs'
import { createRequestsApi, LEAD_PAGES, leadScript } from './requests-api.mjs'
import { loadCaptchaConfig } from './recaptcha.mjs'
import { createInviteLinks } from './invite-links.mjs'
import { loadMailConfig, createTransport, createMailWorker, requeueStuck } from '../../../myorbix-db/lib/mailer.js'
import { MIME, parseCookies, cookie, safeFilePath, readJson, createRateLimit, send, sendJson as json, COMPRESSIBLE, MIN_COMPRESS_BYTES, pickEncoding, compress } from './http-util.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = join(HERE, '..', 'app')
const DB_ROOT = join(HERE, '..', '..', '..', 'myorbix-db')
const DB_DIR = join(DB_ROOT, 'config')
const PORT = Number(process.argv[2] ?? 8000)
// The site's public address, used in e-mail links (invite approve / reject). Set MYORBIX_PUBLIC_URL on the live server.
const PUBLIC_URL = (process.env.MYORBIX_PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/+$/, '')

const USER_COOKIE = 'orbix_sid'
const SA_COOKIE = 'JSESSIONID' // as SandMan's servlet session cookie
const SA_IDLE_MS = 59 * 60 * 1000 // SandMan web.xml session-timeout 59
const MOSA_START = '/mosa/admin/dashboard'
const MOSA_PAGE_RE = /^\/mosa\/admin\/(?:dashboard|customers|customers\/\d{1,9}|requests|lite_modules)$/
const IDLE_MS = 8 * 60 * 60 * 1000 // 8 hours without use
const REMEMBER_SEC = 30 * 24 * 60 * 60 // "Keep me signed in": cookie kept 30 days (kept across server restarts since 23 Dec)
const USER_HOME = '/user/dashboard' // as SandMan: after sign-in users land on /user/dashboard
const PROTECTED = [/^\/user\/dashboard$/, /^\/admin\.html$/, /^\/index\.html$/, /^\/studio\.html$/, /^\/plant\.html$/, /^\/trace\.html$/, /^\/mnt(\/|$)/]
const AUTH_SCRIPT = '<script src="/assets/auth-client.js"></script>'

const cfg = loadConfig(join(DB_DIR, 'orbix-context.xml'), join(DB_DIR, 'orbix.properties'))
// the key that encrypts data connection passwords and SSH keys (orbix.secret.key); without it they cannot be saved
const SECRET_KEY_SET = loadSecretKey(join(DB_DIR, 'orbix.properties'))
const central = createCentralPool(cfg)
const customerPools = createCustomerPools()
// 23 Dec: sign-ins are kept in versions/version-1/.runtime (git-ignored), so a server restart keeps everyone signed in.
const RUNTIME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.runtime')
const sessionFile = (name) => ({ file: join(RUNTIME_DIR, name), seal: SECRET_KEY_SET ? sealSecret : undefined, open: openSecret, log: (m) => process.stdout.write(`${new Date().toISOString()} ${m}\n`) })
const userSessions = createSessionStore({ idleMs: IDLE_MS, ...sessionFile('user-sessions.dat') })
const saSessions = createSessionStore({ idleMs: SA_IDLE_MS, ...sessionFile('super-admin-sessions.dat') })
const loginLimit = createRateLimit({ max: 10, windowMs: 5 * 60 * 1000 })
const schemaSql = await readFile(join(DB_ROOT, cfg.schemaFile), 'utf8')

const log = (msg) => process.stdout.write(`${new Date().toISOString()} ${msg}\n`)
const access = createAccessCache(central)
const logoApi = createLogoApi({ central, access, log })
const teamApi = createTeamApi({ central, userSessions, access, log })
const loopsApi = createLoopsApi({ central, customerPools, access, log })
// A connection added, changed or deleted on Data Connection: Process View sees it at once, and its kept-open pool closes.
const connectionsApi = createConnectionsApi({
  central, customerPools, log,
  onChange: (customerPkey, uid) => { dataSourcesApi.forgetRows(customerPkey); forgetConnection(uid).catch(() => {}) }
})
const dataSourcesApi = createDataSourcesApi({ central, customerPools, loopsApi, connectionsApi, log })
const processRecordsApi = createProcessRecordsApi({ central, customerPools, loopsApi, log })
const adminApi = createAdminApi({ central, customerPools, access, log })
const captcha = loadCaptchaConfig(join(DB_DIR, 'orbix.properties'))
const LEAD_SCRIPT = leadScript(captcha)
const requestsApi = createRequestsApi({ central, log, baseUrl: PUBLIC_URL, captcha })
const inviteLinks = createInviteLinks({ central, log })
const mosaApi = createMosaApi({ cfg, central, customerPools, schemaSql, userSessions, access, logoApi, log })

const redirect = (res, to) => send(res, 302, '', { Location: to })

function userOf (req) {
  const sid = parseCookies(req.headers.cookie)[USER_COOKIE]
  return { sid, user: userSessions.get(sid) }
}
function adminOf (req) {
  const sid = parseCookies(req.headers.cookie)[SA_COOKIE]
  return { sid, admin: saSessions.get(sid) }
}

// Compressed copies of text files, made once per file version and kept in memory (studio.html: 14.6 MB → about 2 MB).
const zipped = new Map() // 'br|gzip \0 file' → { etag, size, promise }
const ZIP_CACHE_MAX_BYTES = 160 * 1024 * 1024
let zippedBytes = 0
function zippedCopy (file, etag, encoding) {
  const key = `${encoding}\0${file}`
  let z = zipped.get(key)
  if (z && z.etag === etag) return z.promise
  if (z) { zipped.delete(key); zippedBytes -= z.size }
  z = { etag, size: 0 }
  z.promise = readFile(file).then((buf) => compress(buf, encoding, true)).then((buf) => {
    z.size = buf.length
    zippedBytes += buf.length
    for (const [k, old] of zipped) { // the oldest copies go first when the cache is full
      if (zippedBytes <= ZIP_CACHE_MAX_BYTES || old === z) break
      zipped.delete(k); zippedBytes -= old.size
    }
    return buf
  })
  z.promise.catch(() => { if (zipped.get(key) === z) zipped.delete(key) })
  zipped.set(key, z)
  return z.promise
}
const etagOf = (info) => `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`

/** A static file: 304 when the browser's copy is current, compressed when it is text, streamed otherwise. */
async function sendFile (res, file, extraHeaders = {}) {
  let info
  try { info = await stat(file) } catch { return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' }) }
  if (info.isDirectory()) return sendFile(res, join(file, 'index.html'), extraHeaders)
  if (res.orbixAnswered) return
  res.orbixAnswered = true
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
  const etag = etagOf(info)
  const textual = COMPRESSIBLE.test(type)
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff', ...(textual ? { Vary: 'Accept-Encoding' } : {}), ...extraHeaders }
  const head = res.req.method === 'HEAD'
  if (res.req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return }
  const encoding = textual && info.size >= MIN_COMPRESS_BYTES && pickEncoding(res.req)
  if (encoding) {
    try {
      const buf = await zippedCopy(file, etag, encoding)
      res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': buf.length })
      res.end(head ? undefined : buf)
      return
    } catch { /* could not compress: send it as it is */ }
  }
  res.writeHead(200, { ...headers, 'Content-Length': info.size })
  if (head) { res.end(); return }
  createReadStream(file).on('error', () => res.destroy()).pipe(res)
}

/** /home = the sign-in page, with the real sign-in script added (login.html itself is unchanged for the website copy). */
async function sendLogin (res) {
  const html = await readFile(join(APP, 'login.html'), 'utf8')
  // no-store: Back to /home after sign-in asks the server again, which sends a signed-in user to the dashboard
  send(res, 200, html.replace('</head>', `${AUTH_SCRIPT}\n</head>`), {
    'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store'
  })
}

/** Landing, about and request pages, told where their forms send requests (window.ORBIX_LEAD_URL). */
async function sendLeadPage (res, name) {
  const html = await readFile(join(APP, name), 'utf8')
  send(res, 200, html.replace('</head>', `${LEAD_SCRIPT}\n</head>`), {
    'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN'
  })
}

// ---- customer users (/home) -------------------------------------------------
async function userLogin (req, res) {
  if (!loginLimit(`user:${req.socket.remoteAddress}`)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes and try again.' })
  const body = await readJson(req)
  const user = await signInUser(central, customerPools, body.userName, body.password)
  const old = parseCookies(req.headers.cookie)[USER_COOKIE]
  userSessions.destroy(old)
  const sid = userSessions.create(user)
  log(`sign-in ${user.userName} (${user.customerName})`)
  json(res, 200, { user: publicUser(user) }, {
    'Set-Cookie': cookie(USER_COOKIE, sid, { path: '/', sameSite: 'Lax', maxAgeSec: body.remember ? REMEMBER_SEC : null })
  })
}
const publicUser = (u) => ({
  userName: u.userName, name: u.name, email: u.email, isAdmin: u.isAdmin, customerName: u.customerName,
  mustChangePassword: u.mustChangePassword
})

/** The app shell, with the customer's modules and subscription warnings handed to it. */
async function sendApp (res, user) {
  const [html, acc, team, lines] = await Promise.all([
    readFile(join(APP, 'index.html'), 'utf8'), access.get(user.customerPkey), teamFor(central, access, user), listLines(central, user.customerPkey)
  ])
  // <base href="/">: the shell's relative links (assets/, studio.html, mnt/...) keep working at /user/dashboard
  const page = html.replace('<head>', '<head>\n<base href="/">').replace('</head>', `${accessScript(acc, user, team, lines)}\n</head>`)
  send(res, 200, page, {
    'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'SAMEORIGIN', 'Cache-Control': 'no-store'
  })
}

async function changePassword (req, res) {
  const { sid, user } = userOf(req)
  if (!user) return json(res, 401, { error: 'Sign in first.' })
  const body = await readJson(req)
  await changeOwnPassword(central, user.userPkey, body.current, validateNewPassword(body))
  userSessions.update(sid, { ...user, mustChangePassword: false })
  log(`password changed by ${user.userName}`)
  json(res, 200, { ok: true })
}

// ---- the super admin (/mosa) -------------------------------------------------
async function adminLogin (req, res) {
  if (!loginLimit(`sa:${req.socket.remoteAddress}`)) return json(res, 429, { error: 'Too many attempts. Wait a few minutes and try again.' })
  const body = await readJson(req)
  const admin = await signInSuperAdmin(central, body.userName, body.password)
  saSessions.destroy(parseCookies(req.headers.cookie)[SA_COOKIE])
  const sid = saSessions.create(admin)
  log(`super admin sign-in ${admin.userName}`)
  json(res, 200, { admin: { userName: admin.userName, name: admin.name } }, {
    'Set-Cookie': cookie(SA_COOKIE, sid, { path: '/mosa', sameSite: 'Strict' })
  })
}

/** The console page: the same file for /mosa/home and every /mosa/admin/<page>; the page picks the screen from the address. */
function sendConsole (res) {
  return sendFile(res, join(APP, 'mosa', 'home.html'), { 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' })
}

// ---- routing -------------------------------------------------------------------
async function route (req, res) {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  const method = req.method

  if (path === '/' && method === 'GET') return sendLeadPage(res, 'landing.html')
  if (method === 'GET' && LEAD_PAGES.includes(path.slice(1)) && path !== '/landing.html') return sendLeadPage(res, path.slice(1))
  if (await requestsApi.handlePublic(req, res, path, method)) return
  if (await inviteLinks(req, res, path, method)) return
  if (path === '/home' && method === 'GET') {
    // as SandMan: /home is the sign-in page; already signed in -> the dashboard
    const { user } = userOf(req)
    return user && !user.mustChangePassword && !url.searchParams.has('out') ? redirect(res, USER_HOME) : sendLogin(res)
  }
  if (path === '/login' || path === '/login.html') return redirect(res, `/home${url.search}`)
  if (path === '/home.html' || path === '/landing.html') return redirect(res, `/${url.search}`)
  if (path === '/api/login' && method === 'POST') return userLogin(req, res)
  if (path === '/api/logout' && method === 'POST') {
    userSessions.destroy(userOf(req).sid)
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookie(USER_COOKIE, '', { path: '/', sameSite: 'Lax', clear: true }) })
  }
  if (path === '/api/change-password' && method === 'POST') return changePassword(req, res)
  if (path === '/change-password' && method === 'GET') {
    return userOf(req).user ? sendFile(res, join(APP, 'change-password.html'), { 'X-Frame-Options': 'DENY' }) : redirect(res, '/home')
  }
  if (path === '/api/me' && method === 'GET') {
    const { user } = userOf(req)
    return user ? json(res, 200, { user: publicUser(user), access: await access.get(user.customerPkey), me: await access.user(user) }) : json(res, 401, { error: 'Not signed in.' })
  }

  if (path === '/api/studio-context.js' && method === 'GET') {
    // read by studio.html before its own scripts: customer, MPM Demo or not, lines, chosen line, edit right
    return send(res, 200, await loopsApi.studioContext(userOf(req).user), { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
  }

  if (path === '/mosa' || path === '/mosa/') return redirect(res, '/mosa/home')
  if (path === '/mosa/home' && method === 'GET') return adminOf(req).admin ? redirect(res, MOSA_START) : sendConsole(res)
  if (path === '/mosa/admin' || path === '/mosa/admin/') return redirect(res, adminOf(req).admin ? MOSA_START : '/mosa/home')
  if (method === 'GET' && MOSA_PAGE_RE.test(path)) return adminOf(req).admin ? sendConsole(res) : redirect(res, '/mosa/home')
  if (path === '/mosa/api/login' && method === 'POST') return adminLogin(req, res)
  if (path.startsWith('/mosa/api/')) {
    const { sid, admin } = adminOf(req)
    if (path === '/mosa/api/logout' && method === 'POST') {
      saSessions.destroy(sid)
      return json(res, 200, { ok: true }, { 'Set-Cookie': cookie(SA_COOKIE, '', { path: '/mosa', sameSite: 'Strict', clear: true }) })
    }
    if (!admin) return json(res, 401, { error: 'Sign in as the super admin first.' })
    if (path === '/mosa/api/me' && method === 'GET') return json(res, 200, { admin: { userName: admin.userName, name: admin.name } })
    if (await requestsApi.handleConsole(req, res, path, method, url, admin)) return
    if (await mosaApi(req, res, path, method, admin)) return
    return json(res, 404, { error: 'Not found.' })
  }

  if (await logoApi.forUser(req, res, path, method, userOf(req).user)) return
  if (await teamApi(req, res, path, method, userOf(req).user)) return
  if (await loopsApi.handle(req, res, path, method, userOf(req).user)) return
  if (await connectionsApi.handle(req, res, path, method, userOf(req).user)) return
  if (await dataSourcesApi.handle(req, res, path, method, userOf(req).user)) return
  if (await processRecordsApi.handle(req, res, path, method, userOf(req).user)) return
  if (await adminApi(req, res, path, method, url, userOf(req).user)) return
  if (method !== 'GET' && method !== 'HEAD') return send(res, 405, 'Method not allowed')
  if (PROTECTED.some((re) => re.test(path))) {
    const { user } = userOf(req)
    const next = encodeURIComponent(path.replace(/^\//, ''))
    if (!user) return redirect(res, `/home?next=${next}`)
    if (user.mustChangePassword) return redirect(res, `/change-password?next=${next}`)
    const need = modulesForPage(path)
    if (need && !(await access.get(user.customerPkey)).modules.some((m) => need.includes(m))) {
      return send(res, 403, 'This module is not part of your MyOrbix plan. Contact MPM.', { 'Content-Type': 'text/plain; charset=utf-8' })
    }
    const needPages = userPagesForPage(path)
    if (needPages) {
      const me = await access.user(user)
      if (!me || !me.pages.some((p) => needPages.includes(p))) {
        return send(res, 403, 'Your role cannot open this page. Ask your company admin.', { 'Content-Type': 'text/plain; charset=utf-8' })
      }
    }
    if (path === '/index.html') return redirect(res, USER_HOME + url.search)
    if (path === USER_HOME) return sendApp(res, user)
  }
  const file = safeFilePath(APP, path)
  if (!file) return send(res, 400, 'Bad path')
  return sendFile(res, file)
}

const server = createServer((req, res) => {
  route(req, res).catch((err) => {
    if (err instanceof AuthError) return json(res, 400, { error: err.message })
    if (err.status) return json(res, err.status, { error: err.message })
    // invite link codes never go into the log
    log(`error ${req.method} ${String(req.url).replace(/\/api\/invite\/[\w-]+/, '/api/invite/<code>')}: ${err.stack ?? err.message}`)
    if (!res.headersSent && !res.orbixAnswered) json(res, 500, { error: 'Something went wrong on the server. Try again.' })
  })
})

server.listen(PORT, '::', () => {
  // Compress the big pages now, in the background, so the first person to open them does not wait.
  for (const f of ['studio.html', 'index.html', 'plant.html', 'trace.html', 'mnt/index.html', 'mnt/legacy.html']) {
    const file = join(APP, f)
    stat(file).then((info) => Promise.all(['br', 'gzip'].map((e) => zippedCopy(file, etagOf(info), e)))).catch(() => {})
  }
  log(`MyOrbix on http://localhost:${PORT}  (app: ${APP}, central DB: ${cfg.centralDb})`)
  log(captcha ? `reCAPTCHA on for the request forms${captcha.isTest ? ' (Google TEST keys - always pass; put real keys in orbix.properties before go-live)' : ''}` : 'reCAPTCHA off: no keys in orbix.properties')
  log(SECRET_KEY_SET ? 'data connection passwords: stored encrypted (orbix.secret.key)' : 'WARNING: orbix.secret.key is not set in orbix.properties - data connection passwords cannot be saved until it is')
  if (!process.env.MYORBIX_PUBLIC_URL) log(`note: MYORBIX_PUBLIC_URL is not set; invite e-mail links use ${PUBLIC_URL}. Set it to the live https address on the real server.`)
})

// Sends the e-mails queued in mail_outbox, when a mail account is set in orbix.properties.
let mailWorker = null
async function startMail () {
  const mc = loadMailConfig(join(DB_DIR, 'orbix.properties'))
  if (!mc) { log('mail: no mail account in orbix.properties - e-mails stay queued'); return }
  const transport = createTransport(mc)
  try {
    await transport.verify()
    log(`mail: signed in to ${mc.host} as ${mc.user}`)
  } catch (err) {
    log(`mail: cannot sign in to ${mc.host} as ${mc.user} - e-mails stay queued and are retried (${String(err.message).split(mc.password).join('***').slice(0, 200)})`)
  }
  await requeueStuck(central)
  mailWorker = createMailWorker({ central, transport, mc, log })
  mailWorker.kick()
}
startMail().catch((err) => log(`mail: not started - ${err.message}`))

const shutdown = () => { userSessions.flush(); saSessions.flush(); closeServer() }
const closeServer = () => server.close(async () => { mailWorker?.stop(); await closePlantPools(); await central.end(); await customerPools.closeAll(); process.exit(0) })
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
