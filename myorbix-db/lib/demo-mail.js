// Demo e-mails, in SandMan's request_demo.html / request_demo_mpm_alert.html wording and layout (mailPage):
//   demoRegisteredMail  to the person, at once when the "Book a demo" form is submitted (SandMan request_demo.html)
//   demoAlertMail       to MPM, at the same time (SandMan request_demo_mpm_alert.html, plus MyOrbix's demo answers)
//   demoScheduledMail   to the person, when the super admin sets the request to Scheduled (no SandMan page: same style)
// Meeting times are India time (IST), as typed in the console.
import { AuthError } from './auth.js'
import { mailPage, INFO_MAIL } from './invite-mail.js'

export const SITE_URL = 'https://myorbix.ai'
export const MEETING_TZ = 'IST (India time)'
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const isLink = (v) => /^https:\/\/[^\s<>"']+$/i.test(v)
const site = (baseUrl) => (/^https?:\/\//.test(baseUrl ?? '') ? String(baseUrl).replace(/\/+$/, '') : SITE_URL)
const appLink = (baseUrl) => `<a href="${esc(site(baseUrl))}">MyOrbix</a>`
const QUESTIONS = { html: `If there are any questions, please send email to <a href="mailto:${INFO_MAIL}">${INFO_MAIL}</a>.`, text: `If there are any questions, please send email to ${INFO_MAIL}.` }
const SIGN = '\n\nThank You.\nMPM Infosoft.'

/** "2026-12-29" -> "Monday, 29-Dec-2026" (a calendar date: no time zone shift). */
export function dayText (ymd) {
  const [y, m, d] = ymd.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${DAYS[day]}, ${String(d).padStart(2, '0')}-${MONTHS[m - 1]}-${y}`
}
/** "14:30" -> "2:30 PM" */
export function timeText (hm) {
  const [h, m] = hm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** How the demo is held. Online kinds need a link of that service; "place" needs the address. */
export const MEETING_KINDS = Object.freeze({
  google_meet: { name: 'Google Meet', join: 'Join Google Meet', host: /^https:\/\/meet\.google\.com\/[a-z]{3,4}-[a-z]{4}-[a-z]{3,4}(\?[^\s]*)?$/i },
  teams: { name: 'Microsoft Teams', join: 'Join Microsoft Teams meeting', host: /^https:\/\/(teams\.microsoft\.com|teams\.live\.com)\/[^\s]+$/i },
  zoom: { name: 'Zoom', join: 'Join Zoom meeting', host: /^https:\/\/([\w-]+\.)?zoom\.us\/[^\s]+$/i },
  link: { name: 'Other online link', join: 'Join the meeting', host: /^https:\/\/[^\s<>"']+$/i },
  place: { name: 'In person', join: null, host: null }
})
export const MEETING_MINUTES = Object.freeze([30, 45, 60, 90, 120, 180])
const URL_IN_TEXT = /https:\/\/[^\s<>"')\]]+/gi

/** The service a link belongs to (google_meet, teams, zoom or link). */
export function kindOf (url) {
  return ['google_meet', 'teams', 'zoom'].find((k) => MEETING_KINDS[k].host.test(url)) ?? 'link'
}

/** The code to type after dialling: PIN or conference id; else meeting id and passcode (Zoom). */
function dialCodes (t) {
  const get = (re) => { const m = re.exec(t); return m ? oneLine(m[1]) : '' }
  const pin = get(/\bPIN\s*:?\s*([\d ]{3,24}#?)/i)
  if (pin) return [`PIN: ${pin}`]
  const conf = get(/conference id\s*:?\s*([\d ]{3,24}#?)/i)
  if (conf) return [`Conference ID: ${conf}`]
  const id = get(/meeting id\s*:?\s*([\d ]{3,24})/i)
  const pass = get(/passcode\s*:?\s*(\w{3,24})/i)
  return [id && `Meeting ID: ${id}`, pass && `Passcode: ${pass}`].filter(Boolean)
}

/**
 * Picks the meeting out of a pasted invite (Google Calendar, Teams, Zoom) or a bare link:
 * { link, kind, dial } - link null when there is none; dial e.g. "(US) +1 505-585-4076, PIN: 678 386 613#".
 */
export function parseInvite (text) {
  const t = String(text ?? '')
  const urls = (t.match(URL_IN_TEXT) ?? []).map((u) => u.replace(/[.,;]+$/, ''))
    .filter((u) => !/tel\.meet|support\.google|aka\.ms|go\.microsoft|zoom\.us\/(u|download|support)/i.test(u))
  const link = urls.find((u) => kindOf(u) !== 'link') ?? urls[0] ?? null
  const phone = /(?:or dial|dial[- ]in(?: by phone)?|dial by your location|join by phone)\s*:?\s*((?:\([A-Z]{2}\)\s*)?\+?\d[\d ().-]{6,}\d)/i.exec(t)
  const dial = phone ? [oneLine(phone[1]), ...dialCodes(t)].join(', ') : ''
  return Object.freeze({ link, kind: link ? kindOf(link) : null, dial: dial.slice(0, 200) })
}

/** "14:30" + 60 -> "15:30" (wraps past midnight). */
export function addMinutes (hm, minutes) {
  const [h, m] = hm.split(':').map(Number)
  const t = (h * 60 + m + minutes) % 1440
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/**
 * Checks the meeting typed in the console: date, 24-hour time, duration, how it is held, and the link or place.
 * A pasted invite in the link box is reduced to its link (and its dial-in, unless one was typed).
 */
export function validateMeeting (body) {
  const date = oneLine(body?.meetingDate)
  const time = oneLine(body?.meetingTime)
  const minutes = Number(body?.meetingMinutes ?? 60)
  const kind = oneLine(body?.meetingKind) || 'link'
  const raw = String(body?.meetingWhere ?? '')
  const problems = []
  const [y, m, d] = date.split('-').map(Number)
  const isRealDate = DATE_RE.test(date) && new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d
  if (!isRealDate) problems.push('Enter the meeting date.')
  if (!TIME_RE.test(time)) problems.push('Enter the meeting time.')
  if (!MEETING_MINUTES.includes(minutes)) problems.push('Choose how long the meeting is.')
  if (!MEETING_KINDS[kind]) problems.push('Choose how the demo is held.')
  let where = ''
  let dial = oneLine(body?.meetingDial).slice(0, 200)
  if (kind === 'place') {
    where = oneLine(raw).slice(0, 500)
    if (!where) problems.push('Enter the place of the meeting.')
    dial = ''
  } else if (MEETING_KINDS[kind]) {
    const found = parseInvite(raw)
    where = found.link ?? ''
    if (!dial) dial = found.dial
    if (!where) problems.push('Paste the meeting link (https://…).')
    else if (!MEETING_KINDS[kind].host.test(where)) problems.push(`That is not a ${MEETING_KINDS[kind].name} link.`)
    else if (where.length > 500) problems.push('The meeting link is too long.')
  }
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze({ date, time, minutes, kind, where, dial: dial || null, at: `${date} ${time}:00` })
}

/** To the person, as SandMan request_demo.html. */
export function demoRegisteredMail (r, baseUrl = null) {
  const name = oneLine(r.fullName)
  const html = mailPage([
    `Dear ${esc(name)},`,
    `Thank you for your interest in ${appLink(baseUrl)}.`,
    '<b>One of our personnel will get in touch with you shortly.</b>',
    QUESTIONS.html
  ])
  const text = `Dear ${name},\n\nThank you for your interest in MyOrbix.\n\nOne of our personnel will get in touch with you shortly.\n\n${QUESTIONS.text}${SIGN}`
  return Object.freeze({ to: r.email, subject: 'MyOrbix - Your request for Demo has been registered', body: text, html })
}

/** To MPM, as SandMan request_demo_mpm_alert.html; MyOrbix's own demo answers and the reference follow in the same style. */
export function demoAlertMail (r, reference, to, baseUrl = null) {
  const d = r.details ?? {}
  const when = [d.preferredDate ? dayText(d.preferredDate) : '', d.preferredTime ?? ''].filter(Boolean).join(', ')
  const lines = [
    ['Their email address', r.email], ['Their contact number', r.phone], ['Their industry type', r.industry],
    ['Their job title', r.jobTitle], ['Their location', [r.city, r.country].filter(Boolean).join(', ')],
    ['Demo format', d.format], ['Preferred date and time', when], ['People joining', d.attendees],
    ['Areas of interest', Array.isArray(d.interests) ? d.interests.join(', ') : d.interests]
  ].filter(([, v]) => v)
  const said = d.requirements || '-'
  const who = `Mr./Ms. ${oneLine(r.fullName)}, from ${oneLine(r.company)} has requested for a demo of`
  const html = mailPage([
    `${esc(who)} ${appLink(baseUrl)}`,
    ...lines.map(([k, v]) => `${esc(k)} ${esc(v)}`),
    'This is what they had to say :',
    esc(said).replace(/\n/g, '<br>'),
    `Reference: ${esc(reference)}`
  ])
  const text = `${who} MyOrbix\n\n${lines.map(([k, v]) => `${k} ${v}`).join('\n')}\n\nThis is what they had to say :\n${said}\n\nReference: ${reference}${SIGN}`
  return Object.freeze({ to, subject: `MyOrbix - New Demo Request (${reference})`, body: text, html })
}

/** To the person, when the demo is scheduled (or its time, link or place changed). */
export function demoScheduledMail ({ fullName, email, format }, reference, meeting, isChange = false, baseUrl = null) {
  const name = oneLine(fullName)
  const minutes = meeting.minutes ?? 60
  const end = addMinutes(meeting.time, minutes)
  const when = `${dayText(meeting.date)}, ${timeText(meeting.time)} - ${timeText(end)} ${MEETING_TZ}`
  const short = `${dayText(meeting.date)} at ${timeText(meeting.time)} IST`
  const kind = MEETING_KINDS[meeting.kind] ?? MEETING_KINDS[isLink(meeting.where) ? 'link' : 'place']
  const isOnline = Boolean(kind.join)
  const opening = isChange ? 'The time or place of your demo of' : 'Your demo of'
  const tail = isChange ? 'has changed. The new details are:' : 'has been scheduled.'
  const rows = [
    ['Date and time', when, null],
    ['Duration', `${minutes} minutes`, null],
    ...(format ? [['Format', format, null]] : []),
    ...(isOnline ? [[kind.join, meeting.where, meeting.where]] : [['Place', meeting.where, null]]),
    ...(isOnline && meeting.dial ? [['Or dial', meeting.dial, null]] : [])
  ]
  const rowHtml = ([k, v, href]) => `<b>${esc(k)}:</b> ${href ? `<a href="${esc(href)}">${esc(v)}</a>` : esc(v)}`
  const html = mailPage([
    `Dear ${esc(name)},`,
    `${opening} ${appLink(baseUrl)} ${tail}`,
    rows.map(rowHtml).join('<br>'),
    'If this time does not suit you, please reply to this email and we will find another time.',
    QUESTIONS.html,
    `Reference: ${esc(reference)}`
  ])
  const text = `Dear ${name},\n\n${opening} MyOrbix ${tail}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n` +
    `If this time does not suit you, please reply to this email and we will find another time.\n\n${QUESTIONS.text}\n\nReference: ${reference}${SIGN}`
  const subject = isChange ? `MyOrbix - Your Demo has been changed: ${short}` : `MyOrbix - Your Demo has been scheduled: ${short}`
  return Object.freeze({ to: email, subject: subject.slice(0, 255), body: text, html })
}
