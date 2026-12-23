import { test } from 'node:test'
import assert from 'node:assert/strict'
import { captchaConfigFrom, verifyCaptcha, CaptchaError, TEST_SITE_KEY } from './recaptcha.mjs'
import { leadScript } from './requests-api.mjs'

const CC = Object.freeze({ siteKey: 'k'.repeat(40), secret: 's'.repeat(40), isTest: false })
const TOKEN = 'a'.repeat(60)
const google = (body, ok = true) => async (url, opts) => { google.last = { url, opts }; return { ok, status: ok ? 200 : 500, json: async () => body } }

test('keys: none means no box; bad keys are refused; test keys are noticed', () => {
  assert.equal(captchaConfigFrom({}), null)
  assert.throws(() => captchaConfigFrom({ 'orbix.recaptcha.site_key': 'x y', 'orbix.recaptcha.secret': 's'.repeat(40) }))
  assert.equal(captchaConfigFrom({ 'orbix.recaptcha.site_key': TEST_SITE_KEY, 'orbix.recaptcha.secret': 's'.repeat(40) }).isTest, true)
})

test('a missing or odd answer is refused before asking Google', async () => {
  const never = async () => { throw new Error('should not call Google') }
  for (const t of [undefined, '', 'short', 'a'.repeat(30) + ' <x>', 'a'.repeat(5000)]) {
    await assert.rejects(verifyCaptcha(CC, t, '1.2.3.4', never), (e) => e instanceof CaptchaError && e.status === 400)
  }
})

test('Google says yes: passes, and the secret, answer and address are sent', async () => {
  const f = google({ success: true })
  await verifyCaptcha(CC, TOKEN, '1.2.3.4', f)
  const sent = new URLSearchParams(google.last.opts.body)
  assert.equal(google.last.url, 'https://www.google.com/recaptcha/api/siteverify')
  assert.equal(sent.get('secret'), CC.secret)
  assert.equal(sent.get('response'), TOKEN)
  assert.equal(sent.get('remoteip'), '1.2.3.4')
})

test('Google says no: 400; Google unreachable: 503', async () => {
  await assert.rejects(verifyCaptcha(CC, TOKEN, '', google({ success: false })), (e) => e.status === 400)
  await assert.rejects(verifyCaptcha(CC, TOKEN, '', google({}, false)), (e) => e.status === 503)
  await assert.rejects(verifyCaptcha(CC, TOKEN, '', async () => { throw new Error('offline') }), (e) => e.status === 503)
})

test('the pages get the box script only when keys are set', () => {
  assert.ok(!leadScript(null).includes('captcha'))
  const s = leadScript(CC)
  assert.ok(s.includes(`window.ORBIX_CAPTCHA_KEY="${CC.siteKey}"`))
  assert.ok(s.includes('/assets/captcha.js'))
  assert.ok(!s.includes(CC.secret))
})
