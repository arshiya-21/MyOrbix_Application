import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateCompany } from '../lib/company.js'
import { realDate, validateHoliday, validateWeekday, ALL_SHIFTS } from '../lib/holidays.js'

const company = { shortName: ' Sandman ', address1: 'No 1, Main Road', phone1: '+91 44 1234', city: 'Chennai' }

test('company: required fields, as SandMan (short name, address1, contact no.1, city)', () => {
  const d = validateCompany(company)
  assert.equal(d.shortName, 'Sandman')
  assert.equal(d.website, '')
  assert.throws(() => validateCompany({ ...company, city: ' ' }), /City is required/)
  assert.throws(() => validateCompany({}), /Company Short Name is required.*Address1 is required.*Contact No.1 is required.*City is required/)
})

test('company: e-mails, links, country, currency and time zone are checked', () => {
  assert.throws(() => validateCompany({ ...company, email1: 'not-mail' }), /not valid/)
  assert.throws(() => validateCompany({ ...company, website: 'javascript:alert(1)' }), /http/)
  assert.throws(() => validateCompany({ ...company, country: 'India' }), /country/)
  assert.throws(() => validateCompany({ ...company, currency: 'RUPEE' }), /currency/)
  assert.throws(() => validateCompany({ ...company, timezone: 'Asia/Kolkata; DROP' }), /time zone/)
  const d = validateCompany({ ...company, country: 'in', currency: 'inr', timezone: 'Asia/\u00ADKolkata', linkedin: 'https://linkedin.com/x' })
  assert.deepEqual([d.country, d.currency, d.timezone], ['IN', 'INR', 'Asia/Kolkata'])
  assert.ok(Object.isFrozen(d))
})

test('holiday dates: only real calendar dates', () => {
  assert.equal(realDate('2027-01-26'), '2027-01-26')
  assert.equal(realDate('2027-02-30'), null)
  assert.equal(realDate('26-01-2027'), null)
})

test('holiday: All shifts wins, line 0 = every line, text required', () => {
  const h = validateHoliday({ date: '2027-01-15', holiday: ' Pongal ', shifts: ['Shift A', 'All'], linePkey: 0 })
  assert.deepEqual({ ...h, shifts: [...h.shifts] }, { date: '2027-01-15', holiday: 'Pongal', shifts: [ALL_SHIFTS], linePkey: null, isWorked: false })
  const s = validateHoliday({ date: '2027-01-15', holiday: 'Pongal', shifts: ['Shift A', 'Shift B', 'Shift A'], linePkey: '2', isWorked: true })
  assert.deepEqual([...s.shifts], ['Shift A', 'Shift B'])
  assert.equal(s.linePkey, 2)
  assert.equal(s.isWorked, true)
  assert.throws(() => validateHoliday({ date: '2027-01-15', holiday: '' }), /Holiday is required/)
  assert.throws(() => validateHoliday({ date: 'x', holiday: 'A' }), /Date/)
  assert.throws(() => validateHoliday({ date: '2027-01-15', holiday: 'A', shifts: ['<b>'] }), /Shift/)
  assert.throws(() => validateHoliday({ date: '2027-01-15', holiday: 'A', linePkey: -1 }), /line/)
})

test('weekly holiday: a weekday or none', () => {
  assert.equal(validateWeekday('Sunday'), 'sunday')
  assert.equal(validateWeekday(''), '')
  assert.throws(() => validateWeekday('funday'), /day of the week/)
})
