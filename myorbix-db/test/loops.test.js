import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateLayout, validProcess, loopName, MAX_LAYOUT_BYTES } from '../lib/loops.js'

const loop = { DOC: { name: 'Line 2 sand loop', blocks: [{ id: 'b1', type: 'dl_sand_muller_pan' }] }, REG: { t1: { v: 1 } } }

test('layout: a Studio drawing is accepted and kept as DOC + REG only', () => {
  const text = validateLayout({ ...loop, extra: 'dropped' })
  assert.deepEqual(JSON.parse(text), loop)
})

test('layout: anything that is not a loop is refused', () => {
  for (const bad of [null, [], 'x', {}, { DOC: {}, REG: {} }, { DOC: { blocks: [] } }, { DOC: { blocks: {} }, REG: {} }, { DOC: { blocks: [] }, REG: [] }]) {
    assert.throws(() => validateLayout(bad), /not a loop drawing/)
  }
})

test('layout: over 12 MB is refused', () => {
  const big = { DOC: { name: 'big', blocks: [{ id: 'b', note: 'x'.repeat(MAX_LAYOUT_BYTES) }] }, REG: {} }
  assert.throws(() => validateLayout(big), /too large/)
})

test('process key: letters, digits, - and _ only, kept lower case', () => {
  assert.equal(validProcess('sand'), 'sand')
  assert.equal(validProcess('Melting'), 'melting')
  for (const bad of ['', 'a b', '../x', 'x'.repeat(41), undefined]) assert.throws(() => validProcess(bad), /Unknown loop/)
})

test('loop name: from the drawing, else a default per process', () => {
  assert.equal(loopName(JSON.stringify(loop), 'sand'), 'Line 2 sand loop')
  assert.equal(loopName(JSON.stringify({ DOC: { name: '  ', blocks: [] }, REG: {} }), 'sand'), 'Digital Sand Loop')
  assert.equal(loopName('{}', 'melting'), 'melting loop')
})
