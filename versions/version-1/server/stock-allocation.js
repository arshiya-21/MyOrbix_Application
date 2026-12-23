/**
 * ORBIX — stock allocation for Material check work orders (reference implementation)
 *
 * Pure function: no database, no clock, no email. The same rules as autoMaterial() in
 * mnt/index.html, written so the back end can run it as a scheduled job (every 15 / 30 min)
 * and after every stock or work-order change.
 *
 * allocate({ workOrders, stock, plans, equipment }) -> { workOrders, released, shortNew, sentBack, reservedByMaterial }
 *
 *   workOrders : [{ id, num, kind, priority, planId, eqId, due, planned, stage,
 *                   spares: [{ n, sap, q, st }] }]          st: '' | 'Checking' | 'Reserved' | 'Short' | 'Direct' | 'NotNeeded'
 *                                                            Direct = issued outside the store, NotNeeded = not needed: both take no stock
 *   stock      : { [sapCode]: onHand }                       on-hand quantity (SAP stock minus blocked)
 *   plans      : { [planId]: { priority, eqId } }            priority: Critical | High | Medium | Low
 *   equipment  : { [eqId]: { crit } }                        crit: A | B | C
 *
 * Stages: 0 Planned · 1 Material check · 2 Approval · 3 Assigned · 4 In progress · 5 Closure review · 6 Closed · <0 Cancelled
 */
'use strict';

const PRIO = ['Critical', 'High', 'Medium', 'Low'];
const RESOLVED = { Direct: 1, NotNeeded: 1 };              // set by the store; the line takes no stock and counts as done
const CRIT_PRIO = { A: 'High', B: 'Medium', C: 'Low' };

function planPriority(plan, equipment) {
  if (plan && PRIO.includes(plan.priority)) return plan.priority;
  const eq = plan && equipment[plan.eqId];
  return CRIT_PRIO[eq && eq.crit] || 'Medium';
}

function woPriority(wo, plans, equipment) {
  if (wo.planId && plans[wo.planId]) return planPriority(plans[wo.planId], equipment);
  if (PRIO.includes(wo.priority)) return wo.priority;
  return wo.kind === 'Breakdown' ? 'Critical' : 'Medium';
}

/** Queue order: priority, then planned / due date, then work order number. */
function makeSeq(plans, equipment) {
  const rank = w => PRIO.indexOf(woPriority(w, plans, equipment));
  const date = w => String(w.planned || w.due || '9999');
  return (a, b) => rank(a) - rank(b) || date(a).localeCompare(date(b)) || String(a.num || '').localeCompare(String(b.num || ''));
}

function allocate({ workOrders, stock, plans = {}, equipment = {} }) {
  const seq = makeSeq(plans, equipment);
  const W = workOrders.map(w => JSON.parse(JSON.stringify(w)));
  const open = W.filter(w => w.stage >= 1 && w.stage < 6);
  const pool = {};
  const got = {};
  const P = k => (k in pool ? pool[k] : (pool[k] = k in stock ? Math.max(0, +stock[k] || 0) : null));
  const qty = sp => +sp.q || 1;
  const sentBack = [], released = [], shortNew = [];

  // 1. Work orders past Material check keep their parts while the store still holds them.
  //    Started jobs (In progress and later) always keep them; the rest in queue order.
  const committed = open.filter(w => w.stage >= 2).sort((a, b) => (b.stage >= 4) - (a.stage >= 4) || seq(a, b));
  for (const w of committed) {
    const need = {};
    for (const sp of w.spares || []) {
      if (sp.st !== 'Reserved' || P(String(sp.sap)) === null) continue;
      need[sp.sap] = (need[sp.sap] || 0) + qty(sp);
    }
    if (w.stage >= 4 || Object.keys(need).every(k => pool[k] >= need[k])) {
      for (const k in need) { pool[k] -= need[k]; (got[k] = got[k] || []).push(w.num); }
      continue;
    }
    // On-hand stock fell below what was reserved: give it back, return to Material check.
    w.stage = 1;
    w.spares.forEach(sp => { if (sp.st === 'Reserved') sp.st = 'Checking'; });
    sentBack.push(w.id);
  }

  // 2. Material check queue takes what is left. A line is reserved only if its full quantity is free.
  const queue = open.filter(w => w.stage === 1).sort(seq);
  for (const w of queue) {
    const fresh = [];
    for (const sp of w.spares || []) {
      if (RESOLVED[sp.st]) continue;
      const k = String(sp.sap), q = qty(sp), p = P(k), prev = sp.st;
      if (p !== null && p >= q) {
        pool[k] = p - q; (got[k] = got[k] || []).push(w.num);
        sp.st = 'Reserved'; sp.avail = p; sp.by = [];
      } else {
        if (prev !== 'Short') fresh.push(sp.n);
        sp.st = 'Short'; sp.avail = Math.max(0, p || 0); sp.by = (got[k] || []).slice();
      }
    }
    if (w.spares.length && w.spares.every(s => s.st === 'Reserved' || RESOLVED[s.st])) { w.stage = 2; released.push(w.id); }
    else if (fresh.length) shortNew.push(w.id);
  }

  // 3. Reserved quantity per material (what the Store stock page shows as "Reserved").
  const reservedByMaterial = {};
  W.filter(w => w.stage >= 1 && w.stage < 6).forEach(w => (w.spares || []).forEach(sp => {
    if (sp.st === 'Reserved') reservedByMaterial[sp.sap] = (reservedByMaterial[sp.sap] || 0) + qty(sp);
  }));

  return { workOrders: W, released, shortNew, sentBack, reservedByMaterial };
}

module.exports = { allocate, woPriority, planPriority, PRIO };
