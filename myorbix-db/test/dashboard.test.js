import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freshness, attentionList, totals } from '../lib/dashboard.js'

const NOW = new Date('2026-12-22T12:00:00Z')
const line = (o = {}) => ({ name: 'Line 1', isActive: true, freshness: 'live', openTickets: 0, connectionsFailing: 0, ...o })
const cust = (o = {}) => ({ pkey: 1, name: 'Acme', isActive: true, admin: { userName: 'a' }, subscription: { daysLeft: 200 }, dbError: null, lines: [line()], ...o })

test('freshness: live within 15 minutes, today within a day, then stale', () => {
  assert.equal(freshness(null, NOW), 'none')
  assert.equal(freshness('2026-12-22T11:50:00Z', NOW), 'live')
  assert.equal(freshness('2026-12-22T02:00:00Z', NOW), 'today')
  assert.equal(freshness('2026-12-20T12:00:00Z', NOW), 'stale')
})

test('attention: problems first, inactive customers ignored', () => {
  const list = attentionList([
    cust({ subscription: { daysLeft: 10 }, lines: [line({ openTickets: 2 })] }),
    cust({ pkey: 2, name: 'Beta', dbError: 'login refused', admin: null, subscription: null }),
    cust({ pkey: 3, name: 'Gone', isActive: false, admin: null, dbError: 'x' }),
    cust({ pkey: 4, name: 'Late', subscription: { daysLeft: -5 }, lines: [line({ freshness: 'stale', connectionsFailing: 1 }), line({ isActive: false, freshness: 'stale' })] })
  ])
  const texts = list.map((a) => a.text)
  assert.deepEqual(list.slice(0, 4).map((a) => a.level), ['bad', 'bad', 'bad', 'warn'])
  assert.ok(texts.includes('Acme: subscription ends in 10 days.'))
  assert.ok(texts.includes('Acme · Line 1: 2 open alert ticket(s).'))
  assert.ok(texts.includes('Beta: its database cannot be reached (login refused).'))
  assert.ok(texts.includes('Beta: no customer admin yet.'))
  assert.ok(texts.includes('Beta: no active subscription.'))
  assert.ok(texts.includes('Late: subscription ended 5 days ago.'))
  assert.ok(texts.includes('Late · Line 1: 1 data connection(s) failed the last test.'))
  assert.equal(texts.filter((t) => t.startsWith('Late · Line 1: no new reading')).length, 1) // inactive line not counted
  assert.equal(texts.some((t) => t.startsWith('Gone')), false)
})

test('totals count active customers and their active lines only', () => {
  const t = totals([
    cust({ lines: [line(), line({ freshness: 'none' }), line({ isActive: false })] }),
    cust({ pkey: 2, subscription: { daysLeft: 3 }, lines: [line({ freshness: 'stale', openTickets: 4 })] }),
    cust({ pkey: 3, isActive: false, lines: [line()] })
  ])
  assert.deepEqual(t, { customers: 3, activeCustomers: 2, lines: 3, liveLines: 1, linesNoData: 2, endingSoon: 1, openTickets: 4 })
})
