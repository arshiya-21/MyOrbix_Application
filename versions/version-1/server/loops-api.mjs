// /api/loops: Digital Twin loops per customer and per line, kept in the customer's own database (process_loop).
//   GET  /api/loops/<line>/<process>          the loop (draft for people who may edit; published for everyone)
//   POST /api/loops/<line>/<process>/draft    autosave {layout}            (edit right)
//   POST /api/loops/<line>/<process>/publish  publish the draft {note?}   (edit right)
//   GET  /api/loops/<line>/<process>/versions             the kept versions, newest first (edit right)
//   GET  /api/loops/<line>/<process>/versions/<n>         one version's drawing, to compare (edit right)
//   POST /api/loops/<line>/<process>/versions/<n>/restore publish version n again as a new version (edit right)
//   GET  /api/loops/<line>/<process>/checks   Process & SOP check records (view right)
//   POST /api/loops/<line>/<process>/checks   record a check {key, value?, ok?, note?} as the signed-in user (view right)
// View = the user may open the Studio (plan modules + own pages). Edit = company admin, or a role with
// the "Manage master data" action. /api/studio-context.js hands the same answers to the Studio before it starts.
import { readJson, sendJson } from './http-util.mjs'
import { modulesForPage, userPagesForPage } from './access.mjs'
import { listLines, lineOf, validProcess, validateLayout, getLoop, saveDraft, publishLoop, listVersions, versionLayout, restoreVersion, KEEP_VERSIONS, MAX_LAYOUT_BYTES } from '../../../myorbix-db/lib/loops.js'
import { plantDatabase } from '../../../myorbix-db/lib/data-sources.js'
import { validateCheckInput, addCheckRecord, listCheckRecords } from '../../../myorbix-db/lib/check-records.js'

const ROUTE_RE = /^\/api\/loops\/(\d{1,9})\/([A-Za-z0-9_-]{1,40})(?:\/(draft|publish|checks|versions)(?:\/(\d{1,9})(\/restore)?)?)?$/
const STUDIO = '/studio.html'
const BODY_MAX = MAX_LAYOUT_BYTES + 64 * 1024

/** MPM Demo (as SandMan keeps its demo account in code). Since 22 Dec it starts empty like every customer; the flag is only passed on. */
export const DEMO_CUSTOMER_PKEY = 1

/**
 * @param {{ central, customerPools, access, log }} deps
 */
export function createLoopsApi ({ central, customerPools, access, log }) {
  async function poolOf (customerPkey) {
    const [[c]] = await central.query('SELECT db_properties FROM customers WHERE pkey = ?', [customerPkey])
    return customerPools.get(customerPkey, c?.db_properties)
  }

  const who = (user) => ({ userName: user.userName, userPkey: user.userPkey, name: user.name || user.userName })

  /** Published version with the publisher's user name (versions keep users.pkey; users live in orbix_dev). */
  async function withPublisherName (published) {
    if (!published) return null
    const { byUserPkey, byName, ...rest } = published
    if (byName) return { ...rest, by: byName }
    if (!byUserPkey) return { ...rest, by: null }
    const [[u]] = await central.query('SELECT user_name FROM users WHERE pkey = ?', [byUserPkey])
    return { ...rest, by: u?.user_name ?? null }
  }

  /** What this user may do with loops: {view, edit}. */
  async function rights (user) {
    const plan = await access.get(user.customerPkey)
    const me = await access.user(user)
    const needModules = modulesForPage(STUDIO) ?? []
    const needPages = userPagesForPage(STUDIO) ?? []
    const view = Boolean(me) && plan.modules.some((m) => needModules.includes(m)) && me.pages.some((p) => needPages.includes(p))
    const edit = view && !user.mustChangePassword && (Boolean(user.isAdmin) || (me.actions ?? []).includes('admin'))
    return { view, edit }
  }

  /** The customer's plant database for the Studio; null when none is set up or it cannot be read. */
  async function plantDbOf (customerPkey) {
    try {
      return await plantDatabase(await poolOf(customerPkey))
    } catch (err) {
      log(`studio context: plant database of customer ${customerPkey} not read (${err.message})`)
      return null
    }
  }

  /** The Studio's customer context (window.SANDMAN_CONTEXT): the signed-in customer and its plant database. */
  async function customerContext (user) {
    const plant = await plantDbOf(user.customerPkey)
    return {
      customer: { id: `c${user.customerPkey}`, name: user.customerName },
      user: { name: user.name || user.userName },
      via: 'your MyOrbix login',
      defaultDb: plant
        ? { name: plant.name, type: plant.type, host: plant.host, db: plant.db }
        : { name: 'Plant database', notSet: true }
    }
  }

  /** The script the Studio loads first: who is signed in, the lines, and the edit right. */
  async function studioContext (user) {
    if (!user) return 'window.ORBIX_STUDIO=null;'
    const [lines, r] = await Promise.all([listLines(central, user.customerPkey), rights(user)])
    const ctx = {
      customer: user.customerPkey, user: user.userPkey, demo: user.customerPkey === DEMO_CUSTOMER_PKEY,
      lines, canView: r.view, canEdit: r.edit
    }
    const json = JSON.stringify(ctx).replace(/</g, '\\u003c')
    const sandman = JSON.stringify(await customerContext(user)).replace(/</g, '\\u003c')
    // The line: ?line= when it is one of the customer's lines, else the one this user picked last, else the first.
    return `window.SANDMAN_CONTEXT=${sandman};window.ORBIX_STUDIO=${json};(function(c){try{var ok=function(v){v=Number(v);return c.lines.some(function(l){return l.pkey===v})?v:0};` +
      `c.line=ok(new URLSearchParams(location.search).get('line'))||ok(localStorage.getItem('orbix-line#c'+c.customer+'#u'+c.user))||(c.lines[0]?c.lines[0].pkey:0)}catch(e){c.line=c.lines[0]?c.lines[0].pkey:0}` +
      `window.ORBIX_VIEW_ONLY=!!c.line&&!c.canEdit})(window.ORBIX_STUDIO);`
  }

  /** Handles /api/loops/...; returns true when handled. */
  async function handle (req, res, path, method, user) {
    const m = ROUTE_RE.exec(path)
    if (!m) return false
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    const [, lineParam, processParam, action, versionParam, restore] = m
    if (versionParam && action !== 'versions') return false
    const r = await rights(user)
    if (!r.view) { sendJson(res, 403, { error: 'Your role cannot open the Digital Twin. Ask your company admin.' }); return true }
    const line = await lineOf(central, user.customerPkey, lineParam)
    const process = validProcess(processParam)
    const pool = await poolOf(user.customerPkey)

    if (!action && method === 'GET') {
      const loop = await getLoop(pool, line.pkey, process, { withDraft: r.edit })
      sendJson(res, 200, { line, process, canEdit: r.edit, ...loop, published: await withPublisherName(loop.published) })
      return true
    }
    // Process & SOP check records: everyone who may open the loop reads and records them; the name is the session's.
    if (action === 'checks') {
      if (method === 'GET') { sendJson(res, 200, { records: await listCheckRecords(pool, line.pkey, process) }); return true }
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const input = validateCheckInput(await readJson(req))
      const record = await addCheckRecord(pool, line.pkey, process, input, { name: user.name || user.userName, userPkey: user.userPkey })
      sendJson(res, 200, { ok: true, record })
      return true
    }
    // Version history (as Grafana's): list, read one to compare, restore. People who may edit the loop only.
    if (action === 'versions') {
      if (!r.edit) { sendJson(res, 403, { error: 'Only your company admin, or a role with "Manage master data", can see the version history.' }); return true }
      if (!versionParam) {
        if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
        sendJson(res, 200, { keep: KEEP_VERSIONS, versions: await listVersions(pool, line.pkey, process) })
        return true
      }
      if (!restore) {
        if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
        const layout = await versionLayout(pool, line.pkey, process, versionParam)
        if (!layout) sendJson(res, 404, { error: `Version ${versionParam} is no longer kept.` })
        else sendJson(res, 200, { version: Number(versionParam), layout })
        return true
      }
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const out = await restoreVersion(pool, line.pkey, process, versionParam, who(user))
      log(`customer ${user.customerPkey} line ${line.pkey} loop "${process}" version ${versionParam} restored as version ${out.version} by ${user.userName}`)
      sendJson(res, 200, { ok: true, ...out })
      return true
    }
    if (method !== 'POST' || !action) { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    if (!r.edit) { sendJson(res, 403, { error: 'Only your company admin, or a role with "Manage master data", can change loops.' }); return true }

    if (action === 'draft') {
      const body = await readJson(req, BODY_MAX)
      const saved = await saveDraft(pool, line.pkey, process, validateLayout(body.layout), who(user))
      sendJson(res, 200, { ok: true, ...saved })
      return true
    }
    const body = await readJson(req)
    const out = await publishLoop(pool, line.pkey, process, body.note, who(user))
    log(`customer ${user.customerPkey} line ${line.pkey} loop "${process}" published as version ${out.version} by ${user.userName}`)
    sendJson(res, 200, { ok: true, ...out })
    return true
  }

  return { handle, studioContext, rights }
}
