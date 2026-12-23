import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newToken, inviteLinks, inviteRequestedMail, inviteAnsweredMail, actOnInvite, TOKEN_RE } from '../lib/invite-mail.js'

test('link code: 43 url-safe characters from 32 random bytes', () => {
  const t = newToken()
  assert.match(t, TOKEN_RE)
  assert.notEqual(t, newToken())
})

test('links: approve full, approve lite, reject on the site address', () => {
  const l = inviteLinks('https://app.myorbix.ai/', 'x'.repeat(43))
  assert.equal(l.approve_full, `https://app.myorbix.ai/api/invite/${'x'.repeat(43)}/approve_full`)
  assert.match(l.approve_lite, /\/approve_lite$/)
  assert.match(l.reject, /\/reject$/)
})

test('mail to MPM: SandMan wording, three links, company name escaped', () => {
  const links = inviteLinks('http://localhost:8000', 'y'.repeat(43))
  const m = inviteRequestedMail({ company: 'Shivalik <Engineering> Industries Ltd', email: 'a@b.co' }, 'MYO-INV-1', links)
  assert.match(m.html, /Dear Admin,/)
  assert.match(m.html, /Shivalik &lt;Engineering&gt; Industries Ltd has requested for using MyOrbix application\./)
  assert.match(m.html, /to approve full version or .*to approve lite version or .*to reject\./)
  for (const u of Object.values(links)) { assert.ok(m.html.includes(u)); assert.ok(m.body.includes(u)) }
  assert.match(m.html, /Reference: MYO-INV-1/)
  assert.match(m.body, /Reference: MYO-INV-1\n\nThank You\.\nMPM Infosoft\.$/)
  assert.match(m.subject, /^MyOrbix - New Invite Received: Shivalik/)
})

test('mail to the person: approved Full / Lite, or cannot be activated', () => {
  assert.match(inviteAnsweredMail({ fullName: 'Asha' }, 'approved', 1).body, /approved for the MyOrbix Full version/)
  assert.match(inviteAnsweredMail({ fullName: 'Asha' }, 'approved', 0).html, /Lite version/)
  assert.match(inviteAnsweredMail({ fullName: 'Asha <x>' }, 'rejected', null).html, /Dear Asha &lt;x&gt;,.*cannot be activated/s)
})

test('a bad code or action is refused before the database is touched', async () => {
  const central = { getConnection: () => { throw new Error('should not connect') } }
  await assert.rejects(actOnInvite(central, 'short', 'approve_full'), /not valid/)
  await assert.rejects(actOnInvite(central, 'z'.repeat(43), 'approve'), /not valid/)
})

test('only a fingerprint of the code is stored, and a typed company name stays on one line in the text mail', async () => {
  const { tokenHash } = await import('../lib/invite-mail.js')
  const t = newToken()
  assert.match(tokenHash(t), TOKEN_RE)
  assert.notEqual(tokenHash(t), t)
  const links = inviteLinks('http://localhost:8000', t)
  const m = inviteRequestedMail({ company: 'Acme\nReject: https://evil.example' }, 'R1', links)
  assert.ok(!/\nReject: https:\/\/evil/.test(m.body))
  assert.match(m.body, /Acme Reject: https:\/\/evil\.example has requested/)
})
