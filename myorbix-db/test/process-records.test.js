import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateCheck, validateRun, saveRecords, MAX_BATCH } from '../lib/process-records.js'

const now = Date.now()

test('a check keeps its reading or OK / Not OK, who and the note', () => {
  const r = validateCheck({ uid: 'r0123456789abcdef', item: 'cpm_sand_0', t: now, v: '42.5', by: '  S. Rao ', note: 'after mixer' })
  assert.deepEqual([r.checkpoint_id, r.value, r.is_ok, r.checked_by, r.note], ['cpm_sand_0', 42.5, null, 'S. Rao', 'after mixer'])
  assert.equal(validateCheck({ uid: 'r0123456789abcdef', item: 'x', t: now, ok: false }).is_ok, 0)
  assert.equal(validateCheck({ uid: 'r0123456789abcdef', item: 'x', t: now, ok: true, by: '' }).checked_by, 'Operator')
})

test('a check without a reading or OK, with a bad id, time or number is refused', () => {
  const base = { uid: 'r0123456789abcdef', item: 'x', t: now, v: 1 }
  assert.throws(() => validateCheck({ ...base, v: null }), /neither/)
  assert.throws(() => validateCheck({ ...base, v: 'abc' }), /not a number/)
  assert.throws(() => validateCheck({ ...base, uid: 'short' }), /valid id/)
  assert.throws(() => validateCheck({ ...base, uid: "r0123'; DROP--" }), /valid id/)
  assert.throws(() => validateCheck({ ...base, item: 'a b' }), /check is not valid/)
  assert.throws(() => validateCheck({ ...base, t: now + 3600e3 }), /time/)
  assert.throws(() => validateCheck({ ...base, t: 'yesterday' }), /time/)
})

test('an SOP run keeps its counts and times', () => {
  const r = validateRun({ uid: 'r0123456789abcdef', process: 'cp_sand', sop: 'SOP-SND-01', rev: 3, by: 'A', start: now - 60000, end: now, done: 7, total: 9, skipped: 2, note: '' })
  assert.deepEqual([r.process_id, r.sop_no, r.sop_revision, r.steps_done, r.steps_total, r.steps_skipped, r.note], ['cp_sand', 'SOP-SND-01', '3', 7, 9, 2, null])
  assert.equal(validateRun({ uid: 'r0123456789abcdef', process: 'p', end: now, done: -4 }).steps_done, 0)
  assert.throws(() => validateRun({ uid: 'r0123456789abcdef', process: 'p' }), /end/)
})

test('too many records at once are refused before touching the database', async () => {
  const many = Array.from({ length: MAX_BATCH + 1 }, (_, i) => ({ uid: 'r' + String(i).padStart(12, '0'), item: 'x', t: now, v: i }))
  await assert.rejects(saveRecords(null, 1, 1, 'sand', { checks: many }, 'u'), /at most/)
})
