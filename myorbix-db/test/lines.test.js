import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextLineCode, ensurePlant, insertLine, updateLineActive } from '../lib/lines.js'

/** Tiny fake: answers queries from a list of [regex, result] pairs and records every call. */
function fakeDb (answers) {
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

test('nextLineCode starts at L1 and skips past the highest L code', () => {
  assert.equal(nextLineCode([]), 'L1')
  assert.equal(nextLineCode(['L1', 'L3', 'X9']), 'L4')
})

test('ensurePlant reuses the first plant', async () => {
  const db = fakeDb([[/FROM plant/, [{ id: 7 }]]])
  assert.equal(await ensurePlant(db, 'Acme'), 7)
  assert.equal(db.calls.length, 1)
})

test('ensurePlant creates P1 named after the customer when there is none', async () => {
  const db = fakeDb([[/INSERT INTO plant/, { insertId: 3 }]])
  assert.equal(await ensurePlant(db, 'Acme'), 3)
  assert.deepEqual(db.calls[1].params, ['P1', 'Acme Plant'])
})

test('insertLine adds the next code and does not add a name twice', async () => {
  const db = fakeDb([
    [/WHERE plant_id = \? AND name/, []],
    [/SELECT code/, [{ code: 'L1' }]],
    [/INSERT INTO production_line/, { insertId: 12 }]
  ])
  assert.deepEqual(await insertLine(db, 1, 'Line 2'), { id: 12, added: true })
  assert.deepEqual(db.calls[2].params, [1, 'L2', 'Line 2', 2])

  const again = fakeDb([[/WHERE plant_id = \? AND name/, [{ id: 12 }]]])
  assert.deepEqual(await insertLine(again, 1, 'Line 2'), { id: 12, added: false })
})

test('updateLineActive reports a missing line', async () => {
  assert.equal(await updateLineActive(fakeDb([[/UPDATE/, { affectedRows: 0 }]]), 99, true), false)
  assert.equal(await updateLineActive(fakeDb([[/UPDATE/, { affectedRows: 1 }]]), 1, false), true)
})
