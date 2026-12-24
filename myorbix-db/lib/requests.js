// Requests from the public website: invite, demo (request.html) and updates (footer e-mail sign-up).
// As SandMan's invite_requests / request_demo, but every request is stored (SandMan only e-mails demo
// requests) and it is handled only from the signed-in super admin console (SandMan approves through
// open e-mail links). The e-mail to MPM goes into mail_outbox; nothing sends it until a mail account is set up.
import { randomBytes } from 'node:crypto'
import { AuthError } from './auth.js'
import { newToken, tokenHash, inviteLinks, inviteRequestedMail } from './invite-mail.js'
import { demoRegisteredMail, demoAlertMail, demoScheduledMail, validateMeeting } from './demo-mail.js'

export const REQUEST_TYPES = Object.freeze(['invite', 'demo', 'updates'])
/** The statuses each type can have, in the order they are used. */
export const STATUSES = Object.freeze({
  invite: Object.freeze(['new', 'contacted', 'approved', 'rejected']),
  demo: Object.freeze(['new', 'contacted', 'scheduled', 'done', 'closed']),
  updates: Object.freeze(['new', 'done'])
})
/** Statuses that end a request: it cannot be changed after that (SandMan: "request already handled"). */
export const FINAL = Object.freeze(['approved', 'rejected'])
/** Super admin inbox for new requests. Set MYORBIX_ADMIN_MAIL to send them elsewhere. */
export const NOTIFY_TO = (process.env.MYORBIX_ADMIN_MAIL || 'info@myorbix.ai').trim()

/** Same list as request.html. */
export const INDUSTRIES = Object.freeze(['Automotive & components', 'Cement & building materials', 'Chemicals & petrochemicals',
  'Fertilisers', 'Food & beverage', 'Foundry & casting', 'Glass & ceramics', 'Mining & minerals', 'Oil & gas', 'Paper & pulp',
  'Pharmaceuticals', 'Plastics & rubber', 'Power & utilities', 'Steel & metals', 'Sugar & distilleries', 'Textiles',
  'Water & wastewater', 'Other process industry'])

/** "How did you hear about us?", as SandMan's SourceOfInfo. */
export const SOURCES = Object.freeze(['INTERNET', 'EMAIL', 'SALES_REPRESENTATIVE', 'OTHER'])

// Demo answers kept in `details`: key -> max length (lists: max length of each item).
// Invite answers have their own columns (SandMan's invite_requests columns plus MyOrbix's questions).
const DETAIL_TEXT = Object.freeze({
  demo: { requirements: 2000, format: 40, attendees: 20, preferredDate: 10, preferredTime: 40 },
  updates: {}
})
const DETAIL_LISTS = Object.freeze({ demo: ['interests'], updates: [] })

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/
const URL_RE = /^https?:\/\/[^\s/$.?#][^\s]*$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ZIP_RE = /^[A-Za-z0-9 -]{3,12}$/

/** Invite-only fields, empty for demo and updates. */
const NO_INVITE = Object.freeze({
  firstName: null, lastName: null, department: null, sourceOfInfo: null, companyPhone: null, address1: null, address2: null,
  state: null, zip: null, companySize: null, plants: null, processType: null, currentSystems: null, additionalInfo: null, timeline: null
})

/** Trimmed text on one line (control characters removed), cut to max. */
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
/** Trimmed text that may keep line breaks. */
const para = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max)

function textList (v, problems, label) {
  if (v == null || v === '') return []
  if (!Array.isArray(v)) { problems.push(`${label} must be a list.`); return [] }
  return [...new Set(v.map((x) => line(x, 60)).filter(Boolean))].slice(0, 12)
}

/**
 * Checks a request from the website. Returns a frozen, cleaned request or throws AuthError with every problem.
 * @param {string} type invite | demo | updates
 * @param {object} data the form fields (as request.html / the footer sends them)
 */
export function validateRequest (type, data) {
  if (!REQUEST_TYPES.includes(type)) throw new AuthError('Unknown request type.')
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new AuthError('Send the form fields.')
  const problems = []
  const email = line(data.email, 255).toLowerCase()
  if (!EMAIL_RE.test(email)) problems.push('Enter a valid e-mail address.')
  const page = line(data.page, 255) || null
  if (type === 'updates') {
    if (problems.length) throw new AuthError(problems.join(' '))
    return Object.freeze({ type, email, fullName: null, jobTitle: null, phone: null, company: null, website: null, industry: null,
      country: null, city: null, ...NO_INVITE, details: Object.freeze({}), page })
  }
  const common = commonFields(data, problems)
  const own = type === 'invite' ? inviteFields(data, problems) : demoFields(data, problems)
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ type, email, ...common, ...own, page })
}

/** Company, industry, website and consent: asked on both the invite and the demo form. */
function commonFields (data, problems) {
  const company = line(data.company, 160)
  if (company.length < 2) problems.push('Enter your company name.')
  const industry = line(data.industry, 80)
  if (!INDUSTRIES.includes(industry)) problems.push('Choose your industry.')
  const website = line(data.website, 255)
  if (website && !URL_RE.test(website)) problems.push('Enter the website as a full address starting with https://')
  if (data.consent !== true) problems.push('Agree that MPM Infosoft may contact you about this request.')
  return { company, industry, website: website || null }
}

/** The invite form: SandMan's invite_requests fields (invite.jsp) plus MyOrbix's own questions. */
function inviteFields (data, problems) {
  const need = (key, max, min, message) => { const v = line(data[key], max); if (v.length < min) problems.push(message); return v }
  const firstName = need('firstName', 100, 1, 'Enter your first name.')
  const lastName = need('lastName', 100, 1, 'Enter your last name.')
  const jobTitle = need('jobTitle', 120, 2, 'Enter your designation.')
  const department = need('department', 120, 2, 'Enter your department.')
  const companyPhone = line(data.companyPhone, 40)
  if (!PHONE_RE.test(companyPhone)) problems.push('Enter a valid company phone number.')
  const address1 = need('address1', 255, 3, 'Enter the company address.')
  const city = need('city', 80, 2, 'Enter the city.')
  const country = need('country', 80, 2, 'Enter the country.')
  const phone = line(data.phone, 40)
  if (phone && !PHONE_RE.test(phone)) problems.push('Enter a valid phone number, or leave it empty.')
  const zip = line(data.zip, 12)
  if (zip && !ZIP_RE.test(zip)) problems.push('Enter a valid PIN / ZIP code, or leave it empty.')
  const sourceOfInfo = line(data.sourceOfInfo, 24)
  if (sourceOfInfo && !SOURCES.includes(sourceOfInfo)) problems.push('Choose how you heard about MyOrbix from the list.')
  const currentSystems = textList(data.currentSystems, problems, 'Systems you use today')
  return {
    firstName, lastName, fullName: `${firstName} ${lastName}`.slice(0, 120), jobTitle, department, sourceOfInfo: sourceOfInfo || null,
    phone: phone || null, companyPhone, address1, address2: line(data.address2, 255) || null, city, state: line(data.state, 80) || null,
    zip: zip || null, country, companySize: line(data.companySize, 40) || null, plants: line(data.plants, 20) || null,
    processType: line(data.processType, 20) || null, currentSystems: currentSystems.length ? Object.freeze(currentSystems) : null,
    additionalInfo: para(data.goals, 2000) || null, timeline: line(data.timeline, 40) || null, details: Object.freeze({})
  }
}

/** The demo form: name, phone and the demo answers (kept in `details`). */
function demoFields (data, problems) {
  const fullName = line(data.name, 120)
  if (fullName.length < 2) problems.push('Enter your full name.')
  const phone = line(data.phone, 40)
  if (!PHONE_RE.test(phone)) problems.push('Enter a valid phone number.')
  const details = {}
  for (const [k, max] of Object.entries(DETAIL_TEXT.demo)) {
    const v = k === 'requirements' ? para(data[k], max) : line(data[k], max)
    if (v) details[k] = v
  }
  for (const k of DETAIL_LISTS.demo) {
    const list = textList(data[k], problems, k)
    if (list.length) details[k] = list
  }
  if (!details.interests) problems.push('Choose at least one area of interest.')
  if (!details.format) problems.push('Choose the demo format.')
  if (details.preferredDate && !DATE_RE.test(details.preferredDate)) problems.push('Preferred date is not valid.')
  return {
    ...NO_INVITE, fullName, phone, jobTitle: line(data.jobTitle, 120) || null,
    country: line(data.country, 80) || null, city: line(data.city, 80) || null, details: Object.freeze(details)
  }
}

/** Reference shown to the visitor: MYO-INV|DEMO|UPD-yymmdd-XXXXXX (random part from crypto). */
export function makeReference (type, now = new Date(), rand = randomBytes(6)) {
  const tag = { invite: 'INV', demo: 'DEMO', updates: 'UPD' }[type]
  const ymd = String(now.getUTCFullYear()).slice(2) + String(now.getUTCMonth() + 1).padStart(2, '0') + String(now.getUTCDate()).padStart(2, '0')
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O, 1/I
  const code = [...rand].map((b) => abc[b % abc.length]).join('')
  return `MYO-${tag}-${ymd}-${code}`
}

const SOURCE_NAMES = Object.freeze({ INTERNET: 'Internet', EMAIL: 'E-mail', SALES_REPRESENTATIVE: 'Sales representative', OTHER: 'Other' })
const LABELS = Object.freeze({
  requirements: 'Requirements', format: 'Demo format',
  attendees: 'People joining', preferredDate: 'Preferred date', preferredTime: 'Preferred time', interests: 'Areas of interest'
})

/** The plain-text e-mail to MPM about a new request. */
/** The request's answers as [label, value] rows (empty ones dropped). */
export function requestRows (r, reference) {
  return [
    ['Reference', reference], ['Name', r.fullName], ['Job title', r.jobTitle], ['Department', r.department], ['E-mail', r.email],
    ['Phone', r.phone], ['Company', r.company], ['Company phone', r.companyPhone], ['Website', r.website], ['Industry', r.industry],
    ['Address', [r.address1, r.address2].filter(Boolean).join(', ')], ['City', r.city], ['State', r.state], ['PIN / ZIP', r.zip],
    ['Country', r.country], ['Heard about us', SOURCE_NAMES[r.sourceOfInfo]], ['Company size', r.companySize],
    ['Number of plants', r.plants], ['Type of process', r.processType], ['Systems used today', r.currentSystems?.join(', ')],
    ['What they want help with', r.additionalInfo], ['When they want to start', r.timeline],
    ...Object.entries(r.details ?? {}).map(([k, v]) => [LABELS[k] ?? k, Array.isArray(v) ? v.join(', ') : v])
  ].filter(([, v]) => v)
}

export function notificationFor (r, reference) {
  const title = { invite: 'Invite request', demo: 'Demo request', updates: 'Updates sign-up' }[r.type]
  const rows = requestRows(r, reference)
  const body = `${title} from the MyOrbix website.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}`
  const who = r.company || r.email
  return Object.freeze({ to: NOTIFY_TO, subject: `MyOrbix ${title.toLowerCase()}: ${who} (${reference})`.slice(0, 255), body })
}

/**
 * Saves a checked request and queues the e-mail to MPM, in one transaction.
 * @returns {Promise<{ pkey: number, reference: string }>}
 */
export async function saveRequest (central, r, { ip = null, baseUrl = null } = {}) {
  // invite + a known site address: SandMan's e-mail with approve full / approve lite / reject links
  const token = r.type === 'invite' && baseUrl ? newToken() : null
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    let reference = makeReference(r.type)
    let pkey
    for (let tries = 0; ; tries++) {
      try {
        const [res] = await conn.query(
          `INSERT INTO site_request (reference, request_type, action_token, first_name, last_name, full_name, job_title, department,
             source_of_info, email, phone, company, company_phone, website, industry, address_1, address_2, country, city, state, zip,
             company_size, plants, process_type, current_systems, additional_info, timeline, details, source_page, source_ip, consent_on, created_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'website')`,
          [reference, r.type, token ? tokenHash(token) : null, r.firstName, r.lastName, r.fullName, r.jobTitle, r.department,
            r.sourceOfInfo, r.email, r.phone, r.company, r.companyPhone, r.website, r.industry, r.address1, r.address2, r.country, r.city,
            r.state, r.zip, r.companySize, r.plants, r.processType, r.currentSystems ? JSON.stringify(r.currentSystems) : null,
            r.additionalInfo, r.timeline, r.type === 'invite' ? null : JSON.stringify(r.details), r.page,
            ip ? String(ip).slice(0, 64) : null, r.type === 'updates' ? null : new Date()])
        pkey = res.insertId
        break
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY' && /uq_sreq_invite_email/.test(err.message)) {
          throw new AuthError('A request from this e-mail address is already with us. We will reply to it by e-mail.')
        }
        if (err.code !== 'ER_DUP_ENTRY' || tries >= 2) throw err
        reference = makeReference(r.type) // same reference drawn twice: draw again
      }
    }
    const mail = token
      ? { to: NOTIFY_TO, ...inviteRequestedMail(r, reference, inviteLinks(baseUrl, token)) }
      : r.type === 'demo' ? demoAlertMail(r, reference, NOTIFY_TO, baseUrl) : notificationFor(r, reference)
    await queueMail(conn, mail, pkey)
    // as SandMan's request_demo: the person who booked gets a "request registered" e-mail at once
    if (r.type === 'demo') await queueMail(conn, demoRegisteredMail(r), pkey) // links to the public site, never a local address
    await conn.commit()
    return { pkey, reference }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}

const queueMail = (conn, mail, requestPkey) => conn.query(
  'INSERT INTO mail_outbox (to_email, subject, body, body_html, request_pkey) VALUES (?,?,?,?,?)',
  [mail.to, mail.subject, mail.body, mail.html ?? null, requestPkey])

const parseList = (v) => { if (v == null) return null; if (Array.isArray(v)) return v; try { const a = JSON.parse(v); return Array.isArray(a) ? a : null } catch { return null } }
const parseDetails = (v) => { if (v == null) return {}; if (typeof v === 'object') return v; try { return JSON.parse(v) } catch { return {} } }

/** Requests for the console, newest first. filter: { type?, status? } (unknown values are refused). */
export async function listRequests (central, { type = '', status = '' } = {}) {
  if (type && !REQUEST_TYPES.includes(type)) throw new AuthError('Unknown request type.')
  if (status && !Object.values(STATUSES).some((s) => s.includes(status))) throw new AuthError('Unknown status.')
  const where = ['r.deleted = 0']
  const args = []
  if (type) { where.push('r.request_type = ?'); args.push(type) }
  if (status) { where.push('r.status = ?'); args.push(status) }
  const [rows] = await central.query(
    `SELECT r.pkey, r.reference, r.request_type, r.status, r.approved_full, r.first_name, r.last_name, r.full_name, r.job_title,
            r.department, r.source_of_info, r.email, r.phone, r.company, r.company_phone, r.website, r.industry, r.address_1, r.address_2,
            r.country, r.city, r.state, r.zip, r.company_size, r.plants, r.process_type, r.current_systems, r.additional_info, r.timeline,
            r.personal_invite, r.details, r.source_page, r.admin_note, r.handled_on, r.handled_by, r.created_on,
            DATE_FORMAT(r.meeting_at, '%Y-%m-%d') AS meeting_date, DATE_FORMAT(r.meeting_at, '%H:%i') AS meeting_time, r.meeting_where,
            r.meeting_minutes, r.meeting_kind, r.meeting_dial,
            (SELECT o.status FROM mail_outbox o WHERE o.request_pkey = r.pkey ORDER BY o.pkey DESC LIMIT 1) AS mail_status
       FROM site_request r WHERE ${where.join(' AND ')} ORDER BY r.created_on DESC, r.pkey DESC LIMIT 500`, args)
  return rows.map((r) => ({
    pkey: r.pkey, reference: r.reference, type: r.request_type, status: r.status, firstName: r.first_name, lastName: r.last_name,
    fullName: r.full_name, jobTitle: r.job_title, department: r.department, sourceOfInfo: r.source_of_info, email: r.email,
    phone: r.phone, company: r.company, companyPhone: r.company_phone, website: r.website, industry: r.industry,
    address1: r.address_1, address2: r.address_2, country: r.country, city: r.city, state: r.state, zip: r.zip,
    companySize: r.company_size, plants: r.plants, processType: r.process_type, currentSystems: parseList(r.current_systems),
    additionalInfo: r.additional_info, timeline: r.timeline, personalInvite: r.personal_invite === 1, details: parseDetails(r.details), page: r.source_page, note: r.admin_note, handledOn: r.handled_on, handledBy: r.handled_by,
    createdOn: r.created_on, mailStatus: r.mail_status, approvedFull: r.approved_full == null ? null : r.approved_full === 1,
    meeting: r.meeting_date
      ? { date: r.meeting_date, time: r.meeting_time, where: r.meeting_where, minutes: r.meeting_minutes, kind: r.meeting_kind, dial: r.meeting_dial }
      : null
  }))
}

/** Counts for the console: new requests per type and e-mails still waiting. */
export async function requestCounts (central) {
  const [rows] = await central.query(
    "SELECT request_type, COUNT(*) AS n FROM site_request WHERE deleted = 0 AND status = 'new' GROUP BY request_type")
  const [[mail]] = await central.query("SELECT COUNT(*) AS n FROM mail_outbox WHERE status = 'queued'")
  const fresh = Object.fromEntries(REQUEST_TYPES.map((t) => [t, 0]))
  rows.forEach((r) => { fresh[r.request_type] = Number(r.n) })
  return { new: fresh, mailQueued: Number(mail.n) }
}

/** Checks a status change from the console. */
export function validateStatusChange (type, body) {
  const status = line(body?.status, 12)
  const note = para(body?.note, 1000)
  if (!STATUSES[type]?.includes(status)) throw new AuthError(`Status must be one of: ${(STATUSES[type] ?? []).join(', ')}.`)
  return Object.freeze({ status, note: note || null })
}

/**
 * Changes a request's status and note. Approved / rejected invites cannot be changed again.
 * A demo set to Scheduled needs the meeting (date, time, link or place); the person is e-mailed the details,
 * and e-mailed again only when the meeting changes. Returns { status, mailedTo } (mailedTo null: no e-mail).
 */
export async function setRequestStatus (central, pkey, body, byUser) {
  const [[row]] = await central.query(
    `SELECT request_type, status, reference, email, full_name, details, meeting_where, meeting_minutes, meeting_kind, meeting_dial,
            DATE_FORMAT(meeting_at, '%Y-%m-%d %H:%i:00') AS meeting_at
       FROM site_request WHERE pkey = ? AND deleted = 0`, [pkey])
  if (!row) throw Object.assign(new AuthError('Request not found.'), { status: 404 })
  const { status, note } = validateStatusChange(row.request_type, body)
  if (FINAL.includes(row.status) && status !== row.status) {
    throw new AuthError(`This request was already ${row.status}. It cannot be changed.`)
  }
  const meeting = row.request_type === 'demo' && status === 'scheduled' ? validateMeeting(body) : null
  const isSameMeeting = Boolean(meeting && row.status === 'scheduled' && row.meeting_at === meeting.at && row.meeting_where === meeting.where &&
    row.meeting_minutes === meeting.minutes && row.meeting_kind === meeting.kind && (row.meeting_dial ?? null) === meeting.dial)
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [res] = await conn.query(
      `UPDATE site_request SET status = ?, admin_note = ?, ${meeting ? 'meeting_at = ?, meeting_where = ?, meeting_minutes = ?, meeting_kind = ?, meeting_dial = ?, ' : ''}handled_on = NOW(),
              handled_by = ?, last_updated_by = ?, version = version + 1
        WHERE pkey = ? AND deleted = 0 AND status = ?`,
      [status, note, ...(meeting ? [meeting.at, meeting.where, meeting.minutes, meeting.kind, meeting.dial] : []), byUser, byUser, pkey, row.status])
    if (!res.affectedRows) throw new AuthError('Someone changed this request at the same time. Reload and try again.')
    const mailedTo = meeting && !isSameMeeting ? row.email : null
    if (mailedTo) {
      const format = parseDetails(row.details).format
      const isChange = row.status === 'scheduled' && row.meeting_at != null
      await queueMail(conn, demoScheduledMail({ fullName: row.full_name, email: row.email, format }, row.reference, meeting, isChange), pkey)
    }
    await conn.commit()
    return { status, mailedTo }
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}
