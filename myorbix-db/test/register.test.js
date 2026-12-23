import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerLink, inviteAnsweredMail, newToken, sendRegisterLink } from '../lib/invite-mail.js'
import { findInviteForRegister, registerFromInvite } from '../lib/register.js'

const INVITE = { pkey: 2, reference: 'MYO-INV-1', first_name: 'Asha', last_name: 'Rao', full_name: 'Asha Rao',
  email: 'asha@example.com', company: 'Acme Castings', website: null, approved_full: 1 }

/** Fake pool: [regex, rows] answers, every call recorded. */
function fakeCentral (answers) {
  const calls = []
  return {
    calls,
    async query (sql, params) {
      calls.push({ sql, params })
      const hit = answers.find(([re]) => re.test(sql))
      return [hit ? hit[1] : []]
    }
  }
}

test('registerLink: /register/<code> on the site address', () => {
  assert.equal(registerLink('https://app.myorbix.ai/', 'abc'), 'https://app.myorbix.ai/register/abc')
})

test('approved mail with a register link asks the person to choose user name and password', () => {
  const m = inviteAnsweredMail({ fullName: 'Asha' }, 'approved', 1, 'http://x/register/T')
  assert.match(m.body, /choose your user name and password/)
  assert.match(m.body, /http:\/\/x\/register\/T/)
  assert.match(m.html, /href="http:\/\/x\/register\/T"/)
  assert.match(inviteAnsweredMail({ fullName: 'Asha' }, 'approved', 1).body, /Our team will set up/)
})

test('a bad or unknown register code is refused', async () => {
  await assert.rejects(findInviteForRegister(fakeCentral([]), 'short'), /not valid/)
  await assert.rejects(findInviteForRegister(fakeCentral([]), newToken()), /not valid/)
})

test('a good code finds the approved invite', async () => {
  const inv = await findInviteForRegister(fakeCentral([[/FROM site_request/, [INVITE]]]), newToken())
  assert.equal(inv.company, 'Acme Castings')
  assert.equal(inv.full, true)
})

test('register: weak password and a taken user name are refused before anything is created', async () => {
  const central = fakeCentral([[/FROM site_request/, [INVITE]]])
  await assert.rejects(registerFromInvite({ central }, newToken(), { userName: 'asha', password: 'short', confirm: 'short' }), /at least/)
  const taken = fakeCentral([[/FROM site_request/, [INVITE]], [/FROM users/, [{ pkey: 9 }]]])
  await assert.rejects(registerFromInvite({ central: taken }, newToken(),
    { userName: 'asha', password: 'long enough pw', confirm: 'long enough pw' }), /already taken/)
  assert.ok(!taken.calls.some((c) => /UPDATE|INSERT/.test(c.sql)))
})

test('register: a company that is already a customer is refused', async () => {
  const central = fakeCentral([[/FROM site_request/, [INVITE]], [/FROM customers/, [{ pkey: 1 }]]])
  await assert.rejects(registerFromInvite({ central }, newToken(),
    { userName: 'asha', password: 'long enough pw', confirm: 'long enough pw' }), /already has a MyOrbix account/)
})

test('sendRegisterLink: only for an approved request that is not a customer yet', async () => {
  await assert.rejects(sendRegisterLink(fakeCentral([]), 'X', null), /site address/)
  await assert.rejects(sendRegisterLink(fakeCentral([[/FROM site_request/, [{ ...INVITE, status: 'new' }]]]), 'X', 'http://x'), /not approved/)
  const central = fakeCentral([[/FROM site_request/, [{ ...INVITE, status: 'approved' }]]])
  const r = await sendRegisterLink(central, 'MYO-INV-1', 'http://x')
  assert.equal(r.email, 'asha@example.com')
  const mail = central.calls.find((c) => /INSERT INTO mail_outbox/.test(c.sql))
  assert.match(mail.params[2], /http:\/\/x\/register\/[A-Za-z0-9_-]{43}/)
})
