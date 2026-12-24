// Website requests (invite, demo, updates sign-up):
//   POST /api/requests                      public, from request.html / landing / about (JSON { type, data })
//   GET  /mosa/api/requests?type=&status=   super admin: the list
//   GET  /mosa/api/requests/counts          super admin: new requests per type, e-mails waiting
//   POST /mosa/api/requests/<pkey>/status   super admin: { status, note }
// An invite's e-mail to MPM carries SandMan's approve full / approve lite / reject links (server/invite-links.mjs);
// every request can also be handled by the signed-in super admin. E-mails are queued in mail_outbox and sent by lib/mailer.js.
// With reCAPTCHA keys set, every request must carry a passed "I'm not a robot" box (body.captcha), as SandMan.
import { readJson, createRateLimit, sendJson } from './http-util.mjs'
import { verifyCaptcha, CaptchaError } from './recaptcha.mjs'
import {
  validateRequest, saveRequest, listRequests, requestCounts, setRequestStatus, makeReference
} from '../../../myorbix-db/lib/requests.js'

const SEND_LIMIT = { max: 5, windowMs: 10 * 60 * 1000 } // per address: 5 requests in 10 minutes
const STATUS_RE = /^\/mosa\/api\/requests\/(\d{1,9})\/status$/
/** Pages whose forms send requests: the server tells them where (window.ORBIX_LEAD_URL). */
export const LEAD_PAGES = Object.freeze(['landing.html', 'about.html', 'request.html'])
/** Added to those pages: where to send, and the reCAPTCHA box when keys are set (site keys are public). */
export function leadScript (captcha) {
  const url = "<script>window.ORBIX_LEAD_URL='/api/requests'</script>"
  if (!captcha) return url
  return `<script>window.ORBIX_LEAD_URL='/api/requests';window.ORBIX_CAPTCHA_KEY=${JSON.stringify(captcha.siteKey)}</script>\n` +
    '<script src="/assets/captcha.js" defer></script>'
}

/** A browser sends Origin on POST; refuse one from another site (a plain cross-site form cannot send JSON anyway). */
function sameOrigin (req) {
  const origin = req.headers.origin
  if (!origin) return true
  try { return new URL(origin).host === req.headers.host } catch { return false }
}

/**
 * @param {{ central, log, baseUrl: string, captcha?: { secret: string } | null }} deps
 *   baseUrl: this site's address, for the invite e-mail links; captcha: reCAPTCHA keys, or null for no check
 */
export function createRequestsApi ({ central, log, baseUrl, captcha = null }) {
  const limit = createRateLimit(SEND_LIMIT)

  async function submit (req, res) {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Send the form from the MyOrbix website.' })
    const ip = req.socket.remoteAddress
    if (!limit(`req:${ip}`)) return sendJson(res, 429, { error: 'Too many requests from your network. Wait a few minutes and try again.' })
    const body = await readJson(req)
    const data = body?.data
    // the hidden field only bots fill in: answer as if saved, keep nothing
    if (data && typeof data === 'object' && String(data.hp_website ?? '').trim()) {
      log(`request dropped (spam trap) from ${ip}`)
      return sendJson(res, 201, { reference: makeReference(body.type === 'invite' || body.type === 'demo' ? body.type : 'updates') })
    }
    if (captcha) {
      try {
        await verifyCaptcha(captcha, body?.captcha, ip)
      } catch (err) {
        if (!(err instanceof CaptchaError)) throw err
        if (err.status === 503) log('request: reCAPTCHA check could not reach Google')
        return sendJson(res, err.status, { error: err.message })
      }
    }
    const r = validateRequest(body?.type, data)
    const { pkey, reference } = await saveRequest(central, r, { ip, baseUrl })
    log(`request ${reference} (${r.type}) saved as ${pkey}; e-mail to MPM queued`)
    return sendJson(res, 201, { reference })
  }

  /** Public route. Returns true when handled. */
  async function handlePublic (req, res, path, method) {
    if (path !== '/api/requests') return false
    if (method !== 'POST') { sendJson(res, 405, { error: 'Use POST.' }); return true }
    await submit(req, res)
    return true
  }

  /** Super admin routes (the caller has checked the super admin session). Returns true when handled. */
  async function handleConsole (req, res, path, method, url, admin) {
    if (path === '/mosa/api/requests' && method === 'GET') {
      const requests = await listRequests(central, { type: url.searchParams.get('type') ?? '', status: url.searchParams.get('status') ?? '' })
      sendJson(res, 200, { requests })
      return true
    }
    if (path === '/mosa/api/requests/counts' && method === 'GET') {
      sendJson(res, 200, await requestCounts(central))
      return true
    }
    const m = STATUS_RE.exec(path)
    if (m && method === 'POST') {
      const result = await setRequestStatus(central, Number(m[1]), await readJson(req), admin.userName)
      log(`request ${m[1]} set to ${result.status} by ${admin.userName}${result.mailedTo ? ' (meeting e-mail queued)' : ''}`)
      sendJson(res, 200, { ok: true, ...result })
      return true
    }
    return false
  }

  return { handlePublic, handleConsole }
}
