import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateSubscription, validateLineDates } from '../lib/plans.js'

const base = { plan: 'Annual', startDate: '2027-01-01', endDate: '2027-12-31' }

test('subscription: balance is total minus paid, currency upper-cased', () => {
  const s = validateSubscription({ ...base, paymentTotal: '1000.50', paidAmount: '400.25', currency: 'inr' })
  assert.equal(s.balanceAmount, 600.25)
  assert.equal(s.currency, 'INR')
  assert.ok(Object.isFrozen(s))
})

test('subscription: money fields are optional; no total means no balance', () => {
  const s = validateSubscription(base)
  assert.equal(s.paymentTotal, null)
  assert.equal(s.balanceAmount, null)
  assert.equal(s.currency, null)
})

test('subscription: refuses bad input', () => {
  const bad = [
    { ...base, plan: '' },
    { ...base, plan: 'x'.repeat(101) },
    { ...base, startDate: '01-01-2027' },
    { ...base, endDate: '' },
    { ...base, endDate: '2026-12-31' },
    { ...base, paymentTotal: '-1' },
    { ...base, paymentTotal: '10.123' },
    { ...base, paymentTotal: 'abc' },
    { ...base, paymentTotal: '100', paidAmount: '150' },
    { ...base, currency: 'RUPEE' },
    { ...base, paymentDetails: 'x'.repeat(1001) }
  ]
  for (const b of bad) assert.throws(() => validateSubscription(b), undefined, JSON.stringify(b).slice(0, 80))
})

test('line dates: need both dates, end on or after start', () => {
  assert.deepEqual({ ...validateLineDates({ startDate: '2027-01-01', endDate: '2027-01-01' }) },
    { startDate: '2027-01-01', endDate: '2027-01-01' })
  assert.throws(() => validateLineDates({ startDate: '2027-02-01', endDate: '2027-01-01' }))
  assert.throws(() => validateLineDates({ startDate: '', endDate: '2027-01-01' }))
})
