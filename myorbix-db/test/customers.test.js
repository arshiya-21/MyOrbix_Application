import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  orbixDbName, validateNewCustomer, validateDbSettings, validateCustomerDetails
} from '../lib/customers.js'
import { AuthError, validateAdminDetails, validateNewPassword } from '../lib/auth.js'

test('database names always end in _orbix', () => {
  assert.equal(orbixDbName('Acme Castings'), 'acme_castings_orbix')
  assert.equal(orbixDbName('acme_orbix'), 'acme_orbix')
  assert.equal(orbixDbName(' ACME-2 '), 'acme_2_orbix')
  assert.equal(orbixDbName('  '), '')
  assert.equal(orbixDbName('x; DROP DATABASE y'), 'x_drop_database_y_orbix')
})

test('new customer: defaults the database from the name, reports every problem', () => {
  const r = validateNewCustomer({ name: ' Acme ', lineName: 'Line 1' })
  assert.equal(r.name, 'Acme')
  assert.equal(r.dbName, 'acme_orbix')
  assert.equal(r.fullVersion, false)
  assert.equal(r.website, null)
  assert.throws(() => validateNewCustomer({ name: '', lineName: '' }), (e) =>
    e instanceof AuthError && /Customer name/.test(e.message) && /line name/.test(e.message))
  assert.throws(() => validateNewCustomer({ name: 'x', lineName: 'L', dbName: 'a'.repeat(70) }), /Database name/)
})

test('db settings: defaults host and port, checks every field', () => {
  assert.equal(validateDbSettings({ dbName: 'orbix_dev', username: 'orbix_admin' }, { centralDb: 'orbix_dev' }).dbName, 'orbix_dev')
  assert.equal(validateDbSettings({ dbName: 'orbix_dev', username: 'orbix_admin' }).dbName, 'orbix_dev_orbix')
  const s = validateDbSettings({ dbName: 'acme', username: 'orbix_admin' })
  assert.deepEqual({ ...s }, { host: 'localhost', port: 3306, dbName: 'acme_orbix', username: 'orbix_admin', password: '' })
  assert.throws(() => validateDbSettings({ host: 'bad host!', port: '99999', dbName: '', username: '' }), (e) =>
    /Host/.test(e.message) && /Port/.test(e.message) && /Database name/.test(e.message) && /user name/.test(e.message))
})

test('customer details: cleans info, blank becomes null, bad e-mail refused', () => {
  const d = validateCustomerDetails({ name: 'Acme', info: { city: ' Chennai ', zip: '' } })
  assert.equal(d.info.city, 'Chennai')
  assert.equal(d.info.zip, null)
  assert.throws(() => validateCustomerDetails({ name: 'Acme', info: { email1: 'nope' } }), /not valid/)
  assert.throws(() => validateCustomerDetails({ name: '' }), /Customer name/)
})

test('admin details and new password', () => {
  const a = validateAdminDetails({ firstName: 'A', email: 'A@B.CO', contactNo: '+91 98400 00000' })
  assert.equal(a.email, 'a@b.co')
  assert.throws(() => validateAdminDetails({ firstName: '', email: 'x', contactNo: 'abc' }), (e) =>
    /First name/.test(e.message) && /E-mail/.test(e.message) && /Contact/.test(e.message))
  assert.equal(validateNewPassword({ password: 'longenough1', confirm: 'longenough1' }), 'longenough1')
  assert.throws(() => validateNewPassword({ password: 'short', confirm: 'other' }), (e) => /at least/.test(e.message) && /not the same/.test(e.message))
})

test('public-key sign-in is allowed only for this machine', async () => {
  const { secureOptions } = await import('../lib/db.js')
  assert.deepEqual(secureOptions('127.0.0.1'), { allowPublicKeyRetrieval: true })
  assert.deepEqual(secureOptions('LOCALHOST'), { allowPublicKeyRetrieval: true })
  assert.deepEqual(secureOptions('db.example.com'), {})
})
