// Maintenance emails, sent by the server (central mail_outbox, sent by lib/mailer.js) — as Digital Loop does
// (Digital Loop backend/src/services/maint-mail.js and maint-stock.js).
//
// * The Maintenance page asks for an email (POST /api/maint-mail) when a work-order event happens. Who it goes to is
//   worked out here, from the company's saved alert setup (Administration › Alerts › Maintenance email alerts: the
//   roles and extra addresses of each alert) and its users — the page cannot choose the addresses.
// * Time-based alerts run on the server, whether or not anyone has the page open: "Work order overdue" and
//   "Initial notice" (the advance notice to production, N days before a work order's planned date; 7 when unset).
//   They are recorded in the company's 'orbix-matcheck' (over, notice), shared with the page, so each goes once.
//
// Initial notice and NPD announcement were ORBIX's Plant communication notices; as in Digital Loop they are
// Maintenance email alerts (Plant communication is not offered).

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (n) => String(n).padStart(2, '0')
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** The page's date in emails: 05-Dec-2026. */
export const fd = (s) => {
  if (!s) return '—'
  const p = String(s).slice(0, 10).split('-').map(Number)
  const d = new Date(p[0], (p[1] || 1) - 1, p[2] || 1)
  return pad(d.getDate()) + '-' + MON[d.getMonth()] + '-' + d.getFullYear()
}

/** The alerts and who they go to until the alert setup says otherwise (the page's evMail defaults). */
export const MAIL_DEFS = Object.freeze({
  ready: { name: 'All materials available', to: ['Maintenance Manager'] },
  short: { name: 'Material shortage', to: ['Store Manager', 'Maintenance Manager'] },
  reg: { name: 'New request registered', to: ['Maintenance Manager'] },
  asg: { name: 'Work order assigned', to: ['Technician (assigned)'] },
  val: { name: 'Work submitted for validation', to: ['Maintenance Manager'] },
  over: { name: 'Work order overdue', to: ['Maintenance Manager'] },
  resched: { name: 'Work order rescheduled', to: ['Maintenance Manager', 'Supervisor'] },
  d7: { name: 'Initial notice', to: ['Plant Manager', 'Production Manager'] },
  npd: { name: 'NPD announcement', to: ['Plant Manager', 'Production Manager', 'Maintenance Manager'] },
  npdplan: { name: 'NPD maintenance plan', to: ['Plant Manager', 'Production Manager', 'Maintenance Manager'] }
})
/** The Maintenance module's own role ids, and the names they have in the alert setup. */
const ALIAS = { planner: 'Maintenance Engineer', store: 'Store Manager', manager: 'Maintenance Manager', tech: 'Technician' }
const sameRole = (a, b) => !!a && !!b && (a === b || ALIAS[a] === b || ALIAS[b] === a)

/** "Name <a@b>" or a bare address -> the address; anything else is left out. */
export const addressOf = (entry) => {
  const s = String(entry ?? '')
  const a = (s.match(/<([^<>\s]+@[^<>\s]+)>\s*$/) || [])[1] || s.trim()
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(a) ? a.toLowerCase() : null
}

/** The alert `k` as set up (events, or for the NPD maintenance plan the older notice list), or its default. */
export function alertOf (inventory, k) {
  const inv = inventory || {}
  return (inv.events || []).find((e) => e && e.k === k) || (inv.comm || []).find((c) => c && c.k === k) || MAIL_DEFS[k] || null
}

/**
 * Who an email of alert `k` goes to: the active users whose role the alert names, its extra addresses and, for
 * "Work order assigned", the named people the page passes in `extra` — only when they are the company's users.
 * @returns {{ name: string, to: string[], log: string[] } | null} null when the alert is off or nobody is told
 */
export function recipients (inventory, k, extra = []) {
  const ev = alertOf(inventory, k)
  if (!ev || ev.on === false) return null
  const users = ((inventory && inventory.users) || []).filter((u) => u && u.active !== false && addressOf(u.email))
  const byAddress = new Map(users.map((u) => [addressOf(u.email), u]))
  const log = []
  const to = []
  const add = (addr, label) => { if (addr && !to.includes(addr) && to.length < 50) { to.push(addr); log.push(label) } }
  for (const u of users) if ((ev.to || []).some((r) => sameRole(u.role, r))) add(addressOf(u.email), `${u.name} <${addressOf(u.email)}>`)
  for (const m of ev.mails || []) { const a = addressOf(m); add(a, `${a} <${a}>`) }
  for (const x of Array.isArray(extra) ? extra : []) {
    const a = addressOf(x)
    const u = a && byAddress.get(a)
    if (u) add(a, `${u.name} <${a}>`)
  }
  if (!to.length) return null
  return { name: ev.name || (MAIL_DEFS[k] && MAIL_DEFS[k].name) || k, to, log }
}

/** One line of the company's Alert email log (kept in 'orbix-mnt-v2'.log, as the page keeps it). */
export function logLine (at, name, to, subject, body, wo) {
  return { t: isoDay(at) + ' ' + pad(at.getHours()) + ':' + pad(at.getMinutes()), ev: name, to, subj: String(subject || ''), body: String(body || ''), wo: wo || '', by: 'server' }
}

/* ---- work order emails, as the page writes them: a sentence, then "Label: value" lines */
const PRIO = ['Critical', 'High', 'Medium', 'Low']
const CRIT_PRIO = { A: 'High', B: 'Medium', C: 'Low' }
const KIND_L = { PM: 'Preventive maintenance (PM)', Corrective: 'Corrective maintenance', Breakdown: 'Breakdown repair' }
const STAGES = ['Planned', 'Material check', 'Approval', 'Assigned', 'In progress', 'Closure review', 'Closed']
const stageLabel = (w) => (w.stage < 0 ? 'Cancelled' : (w.stage === 1 && (w.spares || []).some((s) => s.st === 'Short')) ? 'Material check · Hold (shortage)' : STAGES[w.stage] || '')
function prioOf (state, w) {
  const p = w.planId && state.plans && state.plans[w.planId]
  if (p) return PRIO.includes(p.priority) ? p.priority : CRIT_PRIO[((state.eq && state.eq[p.eqId]) || {}).crit] || 'Medium'
  if (PRIO.includes(w.priority)) return w.priority
  return w.kind === 'Breakdown' ? 'Critical' : 'Medium'
}
function woText (state, w, e, lead, more = []) {
  const kl = KIND_L[w.kind] || w.kind || 'Maintenance'
  const type = w.type && w.type !== w.kind && w.type !== 'PM' && !kl.toLowerCase().includes(String(w.type).toLowerCase()) ? ' · ' + w.type : ''
  const L = [lead, '', 'Work order: ' + w.num, 'Maintenance type: ' + kl + type, 'Task: ' + w.task,
    'Equipment: ' + e.name + (e.tag && e.tag !== e.name ? ' (' + e.tag + ')' : ''), 'Priority: ' + prioOf(state, w)]
  if (w.planned) L.push('Planned date: ' + fd(w.planned))
  if (w.due) L.push('Due date: ' + fd(w.due))
  if (w.tech) L.push('Assigned to: ' + w.tech)
  if (w.shutdown || w.stop) L.push('Shutdown: Equipment shutdown needed')
  return L.concat(more).join('\n')
}
const woSubj = (w, what) => `Work order ${w.num} ${what}`
const eqOf = (state, id) => (state.eq && state.eq[id]) || { name: id, tag: id }

/** The Maintenance documents ('orbix-mpm-v1') as the page's collections: { wos, eq, plans }. */
export function maintState (mpm) {
  const docs = (mpm && mpm.docs) || {}
  const out = { wos: {}, eq: {}, plans: {} }
  for (const [p, d] of Object.entries(docs)) {
    const i = p.indexOf('/')
    const c = p.slice(0, i)
    const id = p.slice(i + 1)
    if (c === 'wos') out.wos[id] = { ...d, id }
    else if (c === 'equipment') out.eq[id] = { ...d, id }
    else if (c === 'plans') out.plans[id] = { ...d, id }
  }
  return out
}

/** "Work order overdue": once per open work order per due date (record: mat.over). */
export function overdue (state, mat, at = new Date()) {
  const today = isoDay(at)
  const before = (mat && mat.over) || {}
  const over = { ...before }
  const late = (w) => w && w.stage >= 0 && w.stage < 6 && w.due && String(w.due).slice(0, 10) < today
  const mails = []
  for (const w of Object.values(state.wos || {})) {
    if (!late(w) || over[w.id] === w.due) continue
    over[w.id] = w.due
    const e = eqOf(state, w.eqId)
    mails.push({ k: 'over', wo: w.num, subject: woSubj(w, 'overdue'),
      body: woText(state, w, e, `This work order was due on ${fd(w.due)} and is not finished yet.`, ['Current stage: ' + stageLabel(w)]) })
  }
  for (const id in over) if (!late(state.wos && state.wos[id])) delete over[id]
  return { over, mails, changed: JSON.stringify(over) !== JSON.stringify(before) }
}

/**
 * "Initial notice": once per open work order per planned date, the alert's number of days before that date (7 when
 * unset). A work order planned sooner than that is told at once, up to its planned date (record: mat.notice).
 */
export function initialNotices (state, mat, inventory, at = new Date()) {
  const today = isoDay(at)
  const before = (mat && mat.notice) || {}
  const notice = { ...before }
  const ev = alertOf(inventory, 'd7') || {}
  const off = ev.off !== undefined && ev.off !== null && ev.off !== '' && Number.isFinite(+ev.off) ? Math.max(0, +ev.off) : 7
  const plannedOf = (w) => String((w && w.planned) || '').slice(0, 10)
  const open = (w) => w && w.stage >= 0 && w.stage < 6 && /^\d{4}-\d{2}-\d{2}$/.test(plannedOf(w))
  const from = (d) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() - off); return isoDay(x) }
  const mails = []
  for (const w of Object.values(state.wos || {})) {
    if (!open(w)) continue
    const p = plannedOf(w)
    if (notice[w.id] === p || today < from(p) || today > p) continue
    notice[w.id] = p
    const e = eqOf(state, w.eqId)
    mails.push({ k: 'd7', wo: w.num, subject: woSubj(w, 'planned for ' + fd(p)),
      body: woText(state, w, e, `Advance notice: maintenance is planned on this equipment on ${fd(p)}${w.stop || w.shutdown ? ', and the machine will be stopped' : ''}. Please plan production around it.`, ['Current stage: ' + stageLabel(w)]) })
  }
  for (const id in notice) if (!open(state.wos && state.wos[id])) delete notice[id]
  return { notice, mails, changed: JSON.stringify(notice) !== JSON.stringify(before) }
}

/** Puts an email in the central outbox, one row per address (lib/mailer.js sends them). */
export async function queueMail (central, { to, subject, body }) {
  const subj = String(subject || 'MyOrbix Maintenance').slice(0, 200)
  const text = String(body || '').slice(0, 10000)
  const html = `<pre style="font:13px/1.5 Consolas,Menlo,monospace;white-space:pre-wrap">${text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</pre>`
  for (const a of to) await central.query('INSERT INTO mail_outbox (to_email, subject, body, body_html) VALUES (?, ?, ?, ?)', [a.slice(0, 255), subj, text, html])
  return to.length
}
