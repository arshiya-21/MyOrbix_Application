// Run: node server/stock-allocation.test.js
'use strict';
const assert = require('assert');
const { allocate } = require('./stock-allocation');

const BUCKET = '10004580';
const plans = { P1: { priority: 'High', eqId: 'MX-1' }, P2: { priority: 'Medium', eqId: 'MX-1' } };
const wo = (id, planId, q, due, stage = 1, st = '') => ({ id, num: id, kind: 'PM', planId, eqId: 'MX-1', due, stage, spares: [{ n: 'Elevator bucket', sap: BUCKET, q, st }] });
const byId = (r, id) => r.workOrders.find(w => w.id === id);

// 1. The example: PM Plan 1 needs 10, PM Plan 2 needs 8, 12 in stock.
{
  const r = allocate({ workOrders: [wo('WO-B', 'P2', 8, '2026-12-20'), wo('WO-A', 'P1', 10, '2026-12-30')], stock: { [BUCKET]: 12 }, plans });
  assert.strictEqual(byId(r, 'WO-A').stage, 2, 'High priority gets its 10 and moves to Approval');
  assert.strictEqual(byId(r, 'WO-B').stage, 1, 'Medium priority stays in Material check');
  assert.strictEqual(byId(r, 'WO-B').spares[0].st, 'Short');
  assert.strictEqual(byId(r, 'WO-B').spares[0].avail, 2, '2 units left');
  assert.deepStrictEqual(byId(r, 'WO-B').spares[0].by, ['WO-A']);
  assert.strictEqual(r.reservedByMaterial[BUCKET], 10, 'never more reserved than in stock');
  assert.deepStrictEqual(r.released, ['WO-A']);
}

// 2. Same priority: the earlier date goes first.
{
  const r = allocate({ workOrders: [wo('WO-late', 'P2', 8, '2026-12-28'), wo('WO-early', 'P2', 8, '2026-12-18')], stock: { [BUCKET]: 12 }, plans });
  assert.strictEqual(byId(r, 'WO-early').stage, 2);
  assert.strictEqual(byId(r, 'WO-late').spares[0].st, 'Short');
}

// 3. Store receives stock: the waiting work order is released.
{
  const first = allocate({ workOrders: [wo('WO-A', 'P1', 10, '2026-12-30'), wo('WO-B', 'P2', 8, '2026-12-20')], stock: { [BUCKET]: 12 }, plans });
  const r = allocate({ workOrders: first.workOrders, stock: { [BUCKET]: 20 }, plans });
  assert.strictEqual(byId(r, 'WO-B').stage, 2);
  assert.deepStrictEqual(r.released, ['WO-B']);
  assert.strictEqual(r.reservedByMaterial[BUCKET], 18);
}

// 4. A higher priority job arriving later does not take parts from a job already in Approval.
{
  const r = allocate({ workOrders: [wo('WO-B', 'P2', 8, '2026-12-20', 2, 'Reserved'), wo('WO-A', 'P1', 10, '2026-12-30')], stock: { [BUCKET]: 12 }, plans });
  assert.strictEqual(byId(r, 'WO-B').stage, 2, 'committed reservation is kept');
  assert.strictEqual(byId(r, 'WO-A').spares[0].st, 'Short');
  assert.strictEqual(byId(r, 'WO-A').spares[0].avail, 4);
}

// 5. Store count lowers stock below what is reserved: lowest priority, not started, goes back.
{
  const r = allocate({ workOrders: [wo('WO-A', 'P1', 10, '2026-12-30', 3, 'Reserved'), wo('WO-B', 'P2', 8, '2026-12-20', 2, 'Reserved')], stock: { [BUCKET]: 15 }, plans });
  assert.strictEqual(byId(r, 'WO-A').stage, 3);
  assert.strictEqual(byId(r, 'WO-B').stage, 1);
  assert.deepStrictEqual(r.sentBack, ['WO-B']);
  assert.strictEqual(byId(r, 'WO-B').spares[0].avail, 5);
}

// 6. A started job keeps its parts even when the count is short.
{
  const r = allocate({ workOrders: [wo('WO-B', 'P2', 8, '2026-12-20', 4, 'Reserved'), wo('WO-A', 'P1', 10, '2026-12-30', 2, 'Reserved')], stock: { [BUCKET]: 12 }, plans });
  assert.strictEqual(byId(r, 'WO-B').stage, 4);
  assert.strictEqual(byId(r, 'WO-A').stage, 1, 'Approval job gives way to the started job');
}

// 7. Part not in store stock at all.
{
  const r = allocate({ workOrders: [{ ...wo('WO-X', 'P1', 1, '2026-12-20'), spares: [{ n: 'Unknown part', sap: '999', q: 1, st: '' }] }], stock: {}, plans });
  assert.strictEqual(byId(r, 'WO-X').spares[0].st, 'Short');
  assert.strictEqual(byId(r, 'WO-X').spares[0].avail, 0);
}

// 8. Priority from equipment criticality when the plan has none; Breakdown = Critical.
{
  const eq = { 'CD-1': { crit: 'A' }, 'SO-1': { crit: 'C' } };
  const pl = { PA: { eqId: 'CD-1' }, PC: { eqId: 'SO-1' } };
  const r = allocate({ workOrders: [
    { ...wo('WO-C', 'PC', 6, '2026-12-17'), eqId: 'SO-1' },
    { ...wo('WO-A', 'PA', 6, '2026-12-29'), eqId: 'CD-1' },
    { id: 'WO-BD', num: 'WO-BD', kind: 'Breakdown', planId: '', due: '2026-12-31', stage: 1, spares: [{ n: 'Elevator bucket', sap: BUCKET, q: 6, st: '' }] },
  ], stock: { [BUCKET]: 12 }, plans: pl, equipment: eq });
  assert.strictEqual(byId(r, 'WO-BD').stage, 2, 'Breakdown first');
  assert.strictEqual(byId(r, 'WO-A').stage, 2, 'criticality A (High) next');
  assert.strictEqual(byId(r, 'WO-C').spares[0].st, 'Short', 'criticality C (Low) waits');
}

// 9. A part the store resolved outside the store ('Direct' / 'NotNeeded') takes no stock and no longer holds the job.
{
  const r = allocate({ workOrders: [
    { id: 'WO-X', num: 'WO-X', kind: 'PM', planId: 'P1', due: '2026-12-20', stage: 1,
      spares: [{ n: 'Elevator bucket', sap: BUCKET, q: 4, st: 'Short' }, { n: 'Local filter', sap: '99999999', q: 1, st: 'Direct' }] },
    { id: 'WO-Y', num: 'WO-Y', kind: 'PM', planId: 'P2', due: '2026-12-21', stage: 1,
      spares: [{ n: 'Elevator bucket', sap: BUCKET, q: 4, st: 'NotNeeded' }] },
  ], stock: { [BUCKET]: 4 }, plans: { P1: { priority: 'High' }, P2: { priority: 'Critical' } } });
  assert.strictEqual(byId(r, 'WO-X').stage, 2, 'reserved line + resolved line = released');
  assert.strictEqual(byId(r, 'WO-X').spares[1].st, 'Direct', 'resolved line left as the store set it');
  assert.strictEqual(byId(r, 'WO-Y').stage, 2, 'only a not-needed line = released, takes no stock');
  assert.strictEqual(r.reservedByMaterial[BUCKET], 4, 'only the real reservation counts');
}

console.log('All 9 stock allocation tests passed.');
