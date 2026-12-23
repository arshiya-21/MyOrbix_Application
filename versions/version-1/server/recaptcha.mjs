// Google reCAPTCHA v2 ("I'm not a robot" box), as SandMan's invite / request demo pages.
// Keys sit in myorbix-db/config/orbix.properties: orbix.recaptcha.site_key, orbix.recaptcha.secret.
// No keys = no box and no check (the honeypot and rate limit still apply).
import { readFileSync } from 'node:fs'
import { parseProperties } from '../../../myorbix-db/lib/config.js'

const VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify'
const KEY_RE = /^[A-Za-z0-9_-]{20,80}$/
const TOKEN_RE = /^[A-Za-z0-9_-]{20,4000}$/ // SandMan's sanity check, with a length cap
const TIMEOUT_MS = 8000

/** Google's public test keys: the box always passes. For localhost only; never on the live site. */
export const TEST_SITE_KEY = '6LeIxAcTAAAAAJcZVRqyHh71UMIEGNQ_MXjiZKhI'

export class CaptchaError extends Error {
  constructor (message, status = 400) { super(message); this.status = status }
}

/** { siteKey, secret, isTest } or null when not set. */
export function captchaConfigFrom (props) {
  const siteKey = (props['orbix.recaptcha.site_key'] ?? '').trim()
  const secret = (props['orbix.recaptcha.secret'] ?? '').trim()
  if (!siteKey || !secret) return null
  if (!KEY_RE.test(siteKey) || !KEY_RE.test(secret)) throw new Error('orbix.recaptcha.site_key / secret do not look like reCAPTCHA keys')
  return Object.freeze({ siteKey, secret, isTest: siteKey === TEST_SITE_KEY })
}

export function loadCaptchaConfig (propsPath) {
  return captchaConfigFrom(parseProperties(readFileSync(propsPath, 'utf8')))
}

/**
 * Checks the box's answer with Google. Resolves when it passed; throws CaptchaError otherwise.
 * @param {{ secret: string }} cc
 * @param {unknown} token what the browser's box gave (grecaptcha.getResponse)
 * @param {string} ip the visitor's address
 */
export async function verifyCaptcha (cc, token, ip, fetchImpl = fetch) {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    throw new CaptchaError('Tick "I\'m not a robot" and send again.')
  }
  let out
  try {
    const res = await fetchImpl(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: cc.secret, response: token, ...(ip ? { remoteip: ip } : {}) }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
    if (!res.ok) throw new Error(`Google answered ${res.status}`)
    out = await res.json()
  } catch {
    throw new CaptchaError('We could not check the "I\'m not a robot" box just now. Wait a minute and try again.', 503)
  }
  if (out?.success !== true) {
    throw new CaptchaError('The "I\'m not a robot" check did not pass or has expired. Tick it again and send.')
  }
}
