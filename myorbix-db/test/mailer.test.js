import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mailConfigFrom, errorText, sendQueued, requeueStuck, MAX_ATTEMPTS } from '../lib/mailer.js'

const MC = Object.freeze({ host: 'smtp.test', port: 465, user: 'a@b.com', password: 'secretpw', from: '"MyOrbix" <a@b.com>' })

/** A pretend central pool holding mail_outbox rows in memory. */
function fakeCentral (rows) {
  const db = rows.map((r) => ({ attempts: 0, status: 'queued', last_error: null, sent_on: null, body_html: null, ...r }))
  const query = async (sql, p = []) => {
    if (sql.startsWith('SELECT')) {
      return [db.filter((r) => r.status === 'queued' && r.attempts < p[0]).slice(0, p[1]).map((r) => ({ ...r }))]
    }
    if (sql.includes("SET status = ? WHERE pkey = ? AND status = 'queued'")) {
      const r = db.find((x) => x.pkey === p[1] && x.status === 'queued')
      if (r) r.status = p[0]
      return [{ affectedRows: r ? 1 : 0 }]
    }
    if (sql.includes("SET status = 'sent'")) {
      const r = db.find((x) => x.pkey === p[0])
      Object.assign(r, { status: 'sent', sent_on: 'now', attempts: r.attempts + 1, last_error: null })
      return [{ affectedRows: 1 }]
    }
    if (sql.includes('SET status = ?, attempts = ?, last_error = ?')) {
      const r = db.find((x) => x.pkey === p[3])
      Object.assign(r, { status: p[0], attempts: p[1], last_error: p[2] })
      return [{ affectedRows: 1 }]
    }
    if (sql.includes("SET status = 'queued' WHERE status = ?")) {
      const hit = db.filter((x) => x.status === p[0])
      hit.forEach((x) => { x.status = 'queued' })
      return [{ affectedRows: hit.length }]
    }
    throw new Error('unexpected SQL ' + sql)
  }
  return { db, query }
}

test('mail settings: none means mail stays queued; Gmail app password spaces are removed', () => {
  assert.equal(mailConfigFrom({}), null)
  assert.equal(mailConfigFrom({ 'orbix.mail.user': 'a@b.com' }), null)
  const mc = mailConfigFrom({ 'orbix.mail.user': 'a@b.com', 'orbix.mail.password': 'abcd efgh ijkl mnop' })
  assert.equal(mc.password, 'abcdefghijklmnop')
  assert.equal(mc.host, 'smtp.gmail.com')
  assert.equal(mc.port, 465)
  assert.equal(mc.from, '"MyOrbix" <a@b.com>')
  assert.throws(() => mailConfigFrom({ 'orbix.mail.user': 'nope', 'orbix.mail.password': 'x' }))
  assert.throws(() => mailConfigFrom({ 'orbix.mail.user': 'a@b.com', 'orbix.mail.password': 'x', 'orbix.mail.port': '99999' }))
})

test('error text never keeps the password and is cut to 500 characters', () => {
  assert.equal(errorText(new Error('auth secretpw failed'), 'secretpw'), 'auth *** failed')
  assert.equal(errorText(new Error('x'.repeat(900))).length, 500)
})

test('queued mails are sent with text and HTML, then marked sent', async () => {
  const c = fakeCentral([{ pkey: 1, to_email: 'x@y.com', subject: 'S', body: 'T', body_html: '<p>H</p>' }])
  const sent = []
  const r = await sendQueued(c, { sendMail: async (m) => { sent.push(m) } }, MC)
  assert.deepEqual(r, { sent: 1, failed: 0 })
  assert.deepEqual(sent[0], { from: MC.from, to: 'x@y.com', subject: 'S', text: 'T', html: '<p>H</p>' })
  assert.equal(c.db[0].status, 'sent')
  assert.equal(c.db[0].attempts, 1)
})

test('a failed send goes back to the queue, and is marked failed after the last try', async () => {
  const c = fakeCentral([{ pkey: 1, to_email: 'x@y.com', subject: 'S', body: 'T' }])
  const bad = { sendMail: async () => { throw new Error('535 login secretpw refused') } }
  const r = await sendQueued(c, bad, MC)
  assert.deepEqual(r, { sent: 0, failed: 1 })
  assert.equal(c.db[0].status, 'queued')
  assert.equal(c.db[0].last_error, '535 login *** refused')
  c.db[0].attempts = MAX_ATTEMPTS - 1
  await sendQueued(c, bad, MC)
  assert.equal(c.db[0].status, 'failed')
  assert.equal(c.db[0].attempts, MAX_ATTEMPTS)
})

test('mails stuck as "sending" after a stop go back to the queue', async () => {
  const c = fakeCentral([{ pkey: 1, to_email: 'x@y.com', subject: 'S', body: 'T', status: 'sending' }])
  assert.equal(await requeueStuck(c), 1)
  assert.equal(c.db[0].status, 'queued')
})
