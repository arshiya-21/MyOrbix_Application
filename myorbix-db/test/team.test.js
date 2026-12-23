import { test } from 'node:test'
import assert from 'node:assert/strict'
import { effectivePages, validateRole, validateUser, PAGES } from '../lib/team.js'

const ALL_MODULES = ['twin', 'maint', 'data', 'admin', 'trace']

test('admin gets every page of the plan', () => {
  assert.deepEqual(effectivePages({ isAdmin: true }, ALL_MODULES), [...PAGES])
  assert.deepEqual(effectivePages({ isAdmin: true }, ['twin', 'admin']), ['twin', 'admin'])
})

test('user pages = role + extra - removed, within the plan', () => {
  const u = { isAdmin: false, rolePages: ['dash', 'wos', 'eq'], extraPages: ['twin', 'io'], removedPages: ['eq'] }
  assert.deepEqual(effectivePages(u, ALL_MODULES), ['twin', 'dash', 'wos', 'io'])
  assert.deepEqual(effectivePages(u, ['maint']), ['dash', 'wos'])
  assert.deepEqual(effectivePages({ isAdmin: false }, ALL_MODULES), [])
})

test('role: cleaned, Admin name reserved, unknown keys refused', () => {
  const r = validateRole({ name: '  Shift   Supervisor ', pages: ['wos', 'dash', 'wos'], actions: ['work'] })
  assert.deepEqual({ ...r }, { name: 'Shift Supervisor', pages: ['dash', 'wos'], actions: ['work'] })
  assert.throws(() => validateRole({ name: 'admin', pages: [] }), /kept for the company admin/)
  assert.throws(() => validateRole({ name: 'X', pages: [] }), /2-80/)
  assert.throws(() => validateRole({ name: 'Ops', pages: ['nuke'] }), /unknown nuke/)
  assert.throws(() => validateRole({ name: 'Ops', pages: 'dash' }), /must be a list/)
})

const good = { firstName: 'Asha', lastName: 'K', email: 'Asha.K@Example.com', rolePkey: 3, userName: 'asha.k', password: 'Temp-12345', confirm: 'Temp-12345' }

test('new user: needs user name and matching temporary password', () => {
  const u = validateUser(good, { isNew: true })
  assert.equal(u.email, 'asha.k@example.com')
  assert.equal(u.userName, 'asha.k')
  assert.equal(u.enabled, true)
  assert.throws(() => validateUser({ ...good, confirm: 'x' }, { isNew: true }), /not the same/)
  assert.throws(() => validateUser({ ...good, password: 'short', confirm: 'short' }, { isNew: true }), /at least/)
  assert.throws(() => validateUser({ ...good, userName: 'a b' }, { isNew: true }), /User name/)
})

test('user edit: no user name or password needed; checks role, e-mail and pages', () => {
  const u = validateUser({ ...good, userName: undefined, password: undefined, enabled: false, extraPages: ['io'] }, { isNew: false })
  assert.equal(u.userName, null)
  assert.equal(u.enabled, false)
  assert.deepEqual(u.extraPages, ['io'])
  assert.throws(() => validateUser({ ...good, rolePkey: '' }, { isNew: false }), /Choose a role/)
  assert.throws(() => validateUser({ ...good, email: 'nope' }, { isNew: false }), /E-mail/)
  assert.throws(() => validateUser({ ...good, extraPages: ['io'], removedPages: ['io'] }, { isNew: false }), /both added and removed/)
})
