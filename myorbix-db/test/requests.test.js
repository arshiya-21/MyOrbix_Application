import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  validateRequest, makeReference, notificationFor, validateStatusChange, NOTIFY_TO, STATUSES
} from '../lib/requests.js'

const invite = {
  firstName: '  Asha ', lastName: ' Kumar  ', jobTitle: 'Plant Head', department: 'Production', email: 'Asha@Example.COM',
  phone: '+91 98765 43210', sourceOfInfo: 'INTERNET', company: 'Acme Castings', companyPhone: '044 4959 7202',
  website: 'https://acme.example', industry: 'Foundry & casting', address1: '12 Industrial Estate', address2: 'Guindy',
  city: 'Chennai', state: 'Tamil Nadu', zip: '600032', country: 'India', companySize: 'Up to 100 employees',
  plants: '1', processType: 'Batch', currentSystems: ['PLC / SCADA', 'PLC / SCADA', 'MES'], goals: 'Fewer stops\r\nOne live view',
  timeline: 'Within 1 month', consent: true, page: 'http://localhost:8000/request.html', submittedAt: '2026-12-22T10:00:00Z',
  hp_website: 'ignored', unknownField: 'dropped'
}
const demo = {
  name: 'Ravi S', email: 'ravi@example.com', phone: '044 4959 7202', company: 'Steel Co', industry: 'Steel & metals',
  interests: ['Digital Twin'], format: 'Online video call', preferredDate: '2026-12-30', consent: true
}

test('invite: SandMan columns cleaned, unknown fields dropped, lists de-duplicated', () => {
  const r = validateRequest('invite', invite)
  assert.equal(r.firstName, 'Asha')
  assert.equal(r.lastName, 'Kumar')
  assert.equal(r.fullName, 'Asha Kumar')
  assert.equal(r.email, 'asha@example.com')
  assert.equal(r.department, 'Production')
  assert.equal(r.sourceOfInfo, 'INTERNET')
  assert.equal(r.companyPhone, '044 4959 7202')
  assert.deepEqual([r.address1, r.address2, r.city, r.state, r.zip, r.country], ['12 Industrial Estate', 'Guindy', 'Chennai', 'Tamil Nadu', '600032', 'India'])
  assert.deepEqual([...r.currentSystems], ['PLC / SCADA', 'MES'])
  assert.equal(r.additionalInfo, 'Fewer stops\nOne live view')
  assert.deepEqual({ ...r.details }, {})
  assert.equal('unknownField' in r, false)
  assert.equal('hp_website' in r, false)
  assert.ok(Object.isFrozen(r))
})

test('invite: SandMan\'s required fields, every problem reported together', () => {
  const bad = { ...invite, email: 'nope', firstName: '', lastName: ' ', jobTitle: '', department: '', companyPhone: 'abc',
    address1: '', city: '', country: '', industry: 'Space', consent: false }
  assert.throws(() => validateRequest('invite', bad), (e) => ['e-mail', 'first name', 'last name', 'designation', 'department',
    'company phone', 'company address', 'city', 'country', 'industry', 'Agree'].every((w) => e.message.includes(w)))
  assert.throws(() => validateRequest('invite', { ...invite, website: 'javascript:alert(1)' }), /https/)
  assert.throws(() => validateRequest('invite', { ...invite, currentSystems: 'MES' }), /must be a list/)
  assert.throws(() => validateRequest('invite', { ...invite, sourceOfInfo: 'TV' }), /heard about/)
  assert.throws(() => validateRequest('invite', { ...invite, zip: '<x>' }), /PIN/)
})

test('invite: personal phone, address 2, state, zip and source are optional (as SandMan)', () => {
  const r = validateRequest('invite', { ...invite, phone: '', address2: '', state: '', zip: '', sourceOfInfo: '', currentSystems: [], goals: '' })
  assert.deepEqual([r.phone, r.address2, r.state, r.zip, r.sourceOfInfo, r.currentSystems, r.additionalInfo], [null, null, null, null, null, null, null])
  assert.throws(() => validateRequest('invite', { ...invite, phone: 'abc' }), /valid phone number, or leave it empty/)
})

test('demo: needs an area of interest and a format; date checked', () => {
  const r = validateRequest('demo', demo)
  assert.deepEqual(r.details, { format: 'Online video call', preferredDate: '2026-12-30', interests: ['Digital Twin'] })
  assert.equal(r.jobTitle, null)
  assert.throws(() => validateRequest('demo', { ...demo, interests: [] }), /area of interest/)
  assert.throws(() => validateRequest('demo', { ...demo, format: '' }), /demo format/)
  assert.throws(() => validateRequest('demo', { ...demo, preferredDate: '30/12/2026' }), /date/)
})

test('updates: only an e-mail', () => {
  const r = validateRequest('updates', { email: ' News@Example.com ', page: 'http://x/home' })
  assert.equal(r.email, 'news@example.com')
  assert.equal(r.company, null)
  assert.throws(() => validateRequest('updates', { email: 'x' }), /e-mail/)
})

test('unknown type and bad bodies refused', () => {
  assert.throws(() => validateRequest('admin', demo), /Unknown request type/)
  assert.throws(() => validateRequest('demo', null), /Send the form fields/)
  assert.throws(() => validateRequest('demo', [1]), /Send the form fields/)
})

test('control characters and long text are cut', () => {
  const r = validateRequest('demo', { ...demo, name: 'Ravi\u0000\u001b S', requirements: 'x'.repeat(5000) })
  assert.equal(r.fullName, 'Ravi S')
  assert.equal(r.details.requirements.length, 2000)
})

test('reference: type, date and an easy-to-read random code', () => {
  const ref = makeReference('demo', new Date('2026-12-22T08:00:00Z'), Buffer.from([0, 1, 2, 3, 4, 31]))
  assert.equal(ref, 'MYO-DEMO-261222-ABCDE9')
  assert.match(makeReference('invite'), /^MYO-INV-\d{6}-[A-HJ-NP-Z2-9]{6}$/)
  assert.match(makeReference('updates'), /^MYO-UPD-/)
})

test('e-mail to MPM: to the admin inbox, with the answers and the reference', () => {
  const r = validateRequest('invite', invite)
  const m = notificationFor(r, 'MYO-INV-261222-AAAAAA')
  assert.equal(m.to, NOTIFY_TO)
  assert.equal(NOTIFY_TO, process.env.MYORBIX_ADMIN_MAIL || 'info@myorbix.ai')
  assert.match(m.subject, /invite request: Acme Castings \(MYO-INV-261222-AAAAAA\)/)
  assert.match(m.body, /Systems used today: PLC \/ SCADA, MES/)
  assert.match(m.body, /Phone: \+91 98765 43210/)
  assert.match(m.body, /Company phone: 044 4959 7202/)
  assert.match(m.body, /Heard about us: Internet/)
  assert.match(m.body, /Address: 12 Industrial Estate, Guindy/)
  assert.doesNotMatch(m.body, /Website: null/)
})

test('status change: only the statuses of that type', () => {
  assert.deepEqual({ ...validateStatusChange('invite', { status: 'approved', note: '  ok ' }) }, { status: 'approved', note: 'ok' })
  assert.throws(() => validateStatusChange('demo', { status: 'approved' }), /new, contacted, scheduled, done, closed/)
  assert.throws(() => validateStatusChange('invite', { status: 'scheduled' }), /Status must be/)
  assert.deepEqual([...STATUSES.updates], ['new', 'done'])
})
