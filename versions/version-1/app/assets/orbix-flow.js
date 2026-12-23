/* MyOrbix Flow Engine — v0.2
 * A general material-traceability engine: what is inside every piece of equipment, step by step,
 * for any process drawn as a loop (foundry sand, bulk materials, batching, recycling, ...).
 * Nothing here knows about sand, moulds or castings: those are a configuration (see presets/foundry-sand.js).
 * One module, no screen code: browser (window.OrbixFlow) and Node (module.exports).
 *
 * Words used:
 *   quantity  - the tracked amount (kg, t, litres...; the config names the unit)
 *   lot       - what a quantity came from (a component, product, batch, supplier...) -> the mix
 *   attribute - any extra additive quantity carried along (e.g. metal kg, heat, poured kg)
 *   unit      - one discrete item a source emits (a mould, a bag, a batch)
 */
(function (root) {
  'use strict';
  var EPS = 1e-6;

  /* ---------- parcels: {q, mix:{lot:q}, attr:{name:value}} ---------- */
  function empty() { return { q: 0, mix: {}, attr: {} }; }
  function parcel(q, lot, attr) { var m = {}; m[lot] = q; var a = {}; for (var k in (attr || {})) a[k] = attr[k]; return { q: q, mix: m, attr: a }; }
  function addInto(a, b) {
    if (!b || b.q <= 0) return a;
    a.q += b.q; for (var k in b.mix) a.mix[k] = (a.mix[k] || 0) + b.mix[k]; for (var n in b.attr) a.attr[n] = (a.attr[n] || 0) + b.attr[n];
    return a;
  }
  function sum(list) { var o = empty(); for (var i = 0; i < list.length; i++) addInto(o, list[i]); return o; }
  function take(t, q) { // remove q from a well-mixed store at its current mix
    q = Math.min(q, t.q); if (q <= EPS) return empty();
    var f = q / t.q, o = { q: q, mix: {}, attr: {} }, k;
    for (k in t.mix) { var v = t.mix[k] * f; o.mix[k] = v; t.mix[k] -= v; if (t.mix[k] < EPS) delete t.mix[k]; }
    for (k in t.attr) { o.attr[k] = t.attr[k] * f; t.attr[k] -= o.attr[k]; }
    t.q -= q; if (t.q < EPS) { t.q = 0; t.mix = {}; t.attr = {}; }
    return o;
  }
  function takeFifo(t, q) { // remove q from a first-in-first-out store (t.layers oldest first)
    var out = [], need = q;
    while (need > EPS && t.layers.length) { var L = t.layers[0]; if (L.q <= need + EPS) { out.push(t.layers.shift()); need -= L.q; } else { out.push(take(L, need)); need = 0; } }
    var o = sum(out); syncFifo(t); return o;
  }
  function syncFifo(t) { var s = sum(t.layers); t.q = s.q; t.mix = s.mix; t.attr = s.attr; }
  function scaleTo(t, q, unknownLot) {
    if (t.layers) { if (t.q <= EPS) { t.layers = [parcel(q, unknownLot)]; } else { var f0 = q / t.q; t.layers.forEach(function (L) { scaleTo(L, L.q * f0, unknownLot); }); } syncFifo(t); return; }
    if (t.q <= EPS) { t.q = q; t.mix = {}; t.mix[unknownLot] = q; t.attr = {}; return; }
    var f = q / t.q, k; for (k in t.mix) t.mix[k] *= f; for (k in t.attr) t.attr[k] *= f; t.q = q;
  }
  function clone(p) { return JSON.parse(JSON.stringify(p)); }
  function percent(p) { var o = {}; if (p.q <= EPS) return o; for (var k in p.mix) o[k] = 100 * p.mix[k] / p.q; return o; }

  /* ---------- production records -> units per step ----------
   * records: [{source, lot, start, end, units, excluded?, attrPerUnit?:{name:value}, attrIfExcluded?:{...}}]
   * start/end in steps; units spread evenly in the window; 'excluded' units (e.g. unpoured moulds) get attrIfExcluded. */
  function unitsPerStep(records) {
    var by = {};
    (records || []).forEach(function (r) {
      var a = r.start, b = Math.max(r.end, r.start + 1), n = r.units | 0, ex = r.excluded | 0, ni = n - ex, S = by[r.source] || (by[r.source] = {});
      for (var k = 0; k < n; k++) {
        var step = Math.floor(a + (b - a) * (k + 0.5) / n);
        var included = ex === 0 || (ni > 0 && Math.floor((k + 1) * ni / n) > Math.floor(k * ni / n));
        (S[step] || (S[step] = [])).push({ lot: r.lot, attr: included ? (r.attrPerUnit || {}) : (r.attrIfExcluded || {}) });
      }
    });
    return by;
  }

  /* ---------- graph ----------
   * block types:
   *   source  - emits units (unitQty each) from production records
   *   path    - ordered delay, no mixing; unit:'count' (advances when its source emits) or 'time' (steps)
   *   merge   - adds all inputs by quantity
   *   split   - routes everything to one output, chosen by a signal ({id}) or a fallback rule
   *   store   - holds material; mixing:'mixed' | 'fifo'; passes on what flows in unless a sink draws from it
   *   sink    - draws from its input stores what its consumers use (demand), or whole batches (batchKg, batchSignal counter, batchKgSignal), ends tracking
   */
  var TYPES = { source: 1, path: 1, merge: 1, split: 1, store: 1, sink: 1 };
  function validate(cfg) {
    var errs = [], ids = {}, ins = {}, outs = {};
    (cfg.blocks || []).forEach(function (b) {
      if (!b.id) errs.push('A block has no id'); else if (ids[b.id]) errs.push('Duplicate block id ' + b.id);
      if (!TYPES[b.type]) errs.push(b.id + ': unknown type ' + b.type);
      ids[b.id] = b; ins[b.id] = []; outs[b.id] = [];
    });
    (cfg.links || []).forEach(function (l) {
      if (!ids[l[0]] || !ids[l[1]]) { errs.push('Link ' + l[0] + ' -> ' + l[1] + ' names a missing block'); return; }
      outs[l[0]].push(l[1]); ins[l[1]].push(l[0]);
    });
    Object.keys(ids).forEach(function (id) {
      var b = ids[id], o = outs[id];
      if (b.type === 'source' && ins[id].length) errs.push(id + ': a source takes no input');
      if (b.type !== 'source' && !ins[id].length) errs.push(id + ': nothing feeds it');
      if (b.type !== 'sink' && !o.length) errs.push(id + ': dead end, material goes nowhere');
      if (b.type === 'sink' && o.length) errs.push(id + ': a sink has no outputs');
      if (b.type === 'path' && (ins[id].length !== 1 || o.length !== 1)) errs.push(id + ': a path needs exactly one input and one output');
      if (b.type === 'path' && !(b.length >= 0)) errs.push(id + ': path length missing');
      if (b.type === 'path' && b.unit === 'count') { var src = ins[id][0] && ids[ins[id][0]]; if (!src || src.type !== 'source') errs.push(id + ': a path counted in units must follow a source'); }
      if (b.type === 'split' && o.length < 2) errs.push(id + ': a split needs at least two outputs');
      if (b.type !== 'split' && o.length > 1 && !o.every(function (x) { return ids[x] && ids[x].type === 'sink'; })) errs.push(id + ': more than one output needs a split block');
      if (b.type === 'sink' && !ins[id].every(function (x) { return ids[x] && ids[x].type === 'store'; })) errs.push(id + ': a sink draws only from stores');
    });
    var seen = {}, stack = Object.keys(ids).filter(function (id) { return ids[id].type === 'source'; });
    while (stack.length) { var x = stack.pop(); if (seen[x]) continue; seen[x] = 1; outs[x].forEach(function (y) { stack.push(y); }); }
    Object.keys(ids).forEach(function (id) { if (!seen[id]) errs.push(id + ': not reachable from any source'); });
    var ord = null, back = {};
    if (!errs.length) { back = backEdges(cfg, ins, outs); try { ord = order(cfg, ins, outs, back); } catch (e) { errs.push(e.message); } }
    return { ok: !errs.length, errors: errs, ins: ins, outs: outs, byId: ids, order: ord, back: back };
  }
  // links that close a loop (recirculation, overflow back, bypass returns) are found by a depth-first walk
  // from the sources; material on them arrives one step later, so any loop can be traced.
  function backEdges(cfg, ins, outs) {
    var back = {}, colour = {};
    function walk(x) { colour[x] = 1; outs[x].forEach(function (y) { if (colour[y] === 1) back[x + '>' + y] = 1; else if (!colour[y]) walk(y); }); colour[x] = 2; }
    cfg.blocks.forEach(function (b) { if (b.type === 'source' && !colour[b.id]) walk(b.id); });
    cfg.blocks.forEach(function (b) { if (!colour[b.id]) walk(b.id); });
    return back;
  }
  function order(cfg, ins, outs, back) {
    var deg = {}, q = [], res = [];
    back = back || {};
    cfg.blocks.forEach(function (b) { deg[b.id] = ins[b.id].filter(function (x) { return !back[x + '>' + b.id]; }).length; if (!deg[b.id]) q.push(b.id); });
    while (q.length) { var x = q.shift(); res.push(x); outs[x].forEach(function (y) { if (back[x + '>' + y]) return; if (--deg[y] === 0) q.push(y); }); }
    if (res.length !== cfg.blocks.length) throw new Error('The graph could not be ordered');
    return res;
  }

  /* ---------- engine ---------- */
  var CONF = { 3: 'high', 2: 'medium', 1: 'low' };
  function Engine(cfg) {
    var v = validate(cfg);
    if (!v.ok) { var e = new Error('Invalid process graph: ' + v.errors.join('; ')); e.errors = v.errors; throw e; }
    this.cfg = clone(cfg); this.ins = v.ins; this.outs = v.outs; this.by = v.byId; this.flow = v.order; this.back = v.back; this.carry = {};
    this.unknownLot = cfg.unknownLot || 'Earlier material';
    this.step_ = -1; this.log = []; this.signals = {}; this.units = {};
    this.state = {}; this.totals = { initial: 0, in: 0, drawn: 0, corrections: 0 };
    var self = this;
    this.cfg.blocks.forEach(function (b) {
      var s = { out: empty() };
      if (b.type === 'path') {
        s.queue = [];
        var srcQ = b.unit === 'count' ? (self.by[self.ins[b.id][0]].unitQty || 1) : 0;
        for (var i = 0; i < b.length; i++) s.queue.push(b.unit === 'count' ? parcel(srcQ, self.unknownLot, b.startAttrPerUnit) : empty());
        s.queue.forEach(function (p) { self.totals.initial += p.q; });
      }
      if (b.type === 'store') {
        var q0 = b.startQty || 0;
        if (b.mixing === 'fifo') { s.store = { q: 0, mix: {}, attr: {}, layers: q0 > 0 ? [parcel(q0, self.unknownLot, b.startAttr)] : [] }; syncFifo(s.store); }
        else s.store = q0 > 0 ? parcel(q0, self.unknownLot, b.startAttr) : empty();
        self.totals.initial += q0;
      }
      self.state[b.id] = s;
    });
  }
  Engine.prototype.loadRecords = function (records) { this.units = unitsPerStep(records); };
  Engine.prototype.setSignal = function (key, value) { this.signals[key] = value; };
  Engine.prototype.inventory = function () {
    var self = this, t = 0;
    this.cfg.blocks.forEach(function (b) { var s = self.state[b.id]; if (s.queue) s.queue.forEach(function (p) { t += p.q; }); if (s.store) t += s.store.q; });
    for (var k in this.carry) t += this.carry[k].q;
    return t;
  };
  Engine.prototype.step = function (n, inputs) {
    inputs = inputs || {};
    if (inputs.signals) for (var k in inputs.signals) this.signals[k] = inputs.signals[k];
    this.step_ = n;
    var self = this, emitted = {}, conf = {};
    this.flow.forEach(function (id) {
      var b = self.by[id], s = self.state[id], inc;
      if (b.type === 'source') {
        var on = self.signals[id + ':running'] !== false, us = on && self.units[b.source || id] ? (self.units[b.source || id][n] || []) : [];
        s.newUnits = us.map(function (u) {
          var a = {}; for (var x in u.attr) a[x] = u.attr[x];
          return parcel(b.unitQty || 1, u.lot, a);
        });
        s.current = us.length ? us[us.length - 1].lot : (s.current || null);
        s.out = sum(s.newUnits); emitted[id] = s.out.q; self.totals.in += s.out.q; conf[id] = 3;
        return;
      }
      if (b.type === 'path') {
        if (b.unit === 'count') {
          var outList = []; (self.state[self.ins[id][0]].newUnits || []).forEach(function (p) { s.queue.push(p); outList.push(s.queue.shift()); });
          s.out = sum(outList);
        } else {
          inc = sum(self.ins[id].map(function (x) { return self.outOf(x, id); }));
          if (self.signals[id + ':running'] === false) { if (s.queue.length) addInto(s.queue[s.queue.length - 1], inc); else s.held = addInto(s.held || empty(), inc); s.out = empty(); }
          else if (!s.queue.length) s.out = inc;
          else { s.queue.push(inc); s.out = s.queue.shift(); }
        }
      } else if (b.type === 'merge') {
        s.out = sum(self.ins[id].map(function (x) { return self.outOf(x, id); }));
      } else if (b.type === 'split') {
        var o = self.outs[id], pick = b.signal ? self.signals[b.signal] : undefined;
        if (b.signalMap && pick != null) pick = b.signalMap[String(pick)];
        if (pick == null || o.indexOf(pick) < 0) { pick = self.fallbackRoute(id); s.simulated = true; } else s.simulated = false;
        s.route = pick; s.out = sum(self.ins[id].map(function (x) { return self.outOf(x, id); }));
      } else if (b.type === 'store') {
        inc = sum(self.ins[id].map(function (x) { return self.outOf(x, id); }));
        if (s.store.layers) { if (inc.q > EPS) s.store.layers.push(inc); syncFifo(s.store); } else addInto(s.store, inc);
        s.inNow = inc;
        var drawn = self.outs[id].some(function (x) { return self.by[x].type === 'sink'; });
        s.out = drawn ? empty() : (s.store.layers ? takeFifo(s.store, inc.q) : take(s.store, inc.q));
        var lvl = b.levelSignal ? self.signals[b.levelSignal] : undefined;
        if (lvl != null && isFinite(lvl)) { var target = Math.max(0, lvl * (b.levelScale || 1)), gap = target - s.store.q; if (Math.abs(gap) > EPS) { self.totals.corrections += gap; scaleTo(s.store, target, self.unknownLot); self.log.push({ step: n, block: id, msg: 'level corrected by ' + gap.toFixed(2) }); if (self.log.length > 500) self.log.splice(0, self.log.length - 500); } }
      } else if (b.type === 'sink') {
        var need = 0; (b.consumers || []).forEach(function (c) { need += emitted[c] || 0; }); need *= (b.share != null ? b.share : 1);
        if (b.demandSignal && self.signals[b.demandSignal] != null) need = self.signals[b.demandSignal];
        if (b.batchKg || b.batchSignal) { // batch mode: draws whole batches (e.g. 4500 kg of return sand per mixer batch)
          var bk = b.batchKgSignal && isFinite(self.signals[b.batchKgSignal]) ? +self.signals[b.batchKgSignal] : (b.batchKg || 0), nb = 0;
          var cnt = b.batchSignal != null ? self.signals[b.batchSignal] : undefined;
          if (cnt != null && isFinite(cnt)) { cnt = Math.floor(+cnt + 1e-9); if (s.lastCount == null || cnt < s.lastCount - 2) s.lastCount = cnt; /* first read or counter reset */ else if (cnt > s.lastCount) { nb = cnt - s.lastCount; s.lastCount = cnt; } s.batchMode = 'signal'; }
          else { s.acc = (s.acc || 0) + need; nb = bk > 0 ? Math.floor((s.acc + EPS) / bk) : 0; s.acc -= nb * bk; s.batchMode = 'estimated'; }
          need = nb * bk; s.batches = (s.batches || 0) + nb; s.lastBatches = nb;
        }
        var draws = [], hs = self.ins[id].slice();
        while (need > EPS && hs.length) {
          hs.sort(function (a, c) { return self.state[c].store.q - self.state[a].store.q; });
          var st = self.state[hs[0]].store; if (st.q <= EPS) break;
          var d = st.layers ? takeFifo(st, need) : take(st, need); draws.push(d); need -= d.q; if (st.q <= EPS) hs.shift();
        }
        s.out = sum(draws); s.short = need > EPS ? need : 0; self.totals.drawn += s.out.q; if (s.batchMode && s.out.q > EPS) s.lastBatch = clone(s.out);
      }
      // confidence: lowest on the way; a split without its signal is low, a store is at most medium unless its level is measured
      var own = 3;
      if (b.type === 'split') own = s.simulated ? 1 : 3;
      if (b.type === 'store' || b.type === 'sink') own = 2; // a level measures quantity, not the mix
      conf[id] = Math.min.apply(null, [own].concat(self.ins[id].map(function (x) { return conf[x] || 3; })));
    });
    this.conf = conf;
    this.sendBack();
    var lhs = this.totals.initial + this.totals.in + this.totals.corrections, rhs = this.inventory() + this.totals.drawn + this.heldOutside();
    if (Math.abs(lhs - rhs) > 0.1 * Math.max(1, (this.cfg.balanceTolerance || 1))) throw new Error('Mass balance broken at step ' + n + ': ' + lhs.toFixed(3) + ' in vs ' + rhs.toFixed(3) + ' held + drawn');
    return this.results(emitted);
  };
  Engine.prototype.heldOutside = function () { var self = this, t = 0; this.cfg.blocks.forEach(function (b) { var h = self.state[b.id].held; if (h) t += h.q; }); return t; };
  Engine.prototype.outOf = function (from, to) { // what block `from` hands to block `to` this step
    if (this.back[from + '>' + to]) { var c = this.carry[from + '>' + to] || empty(); delete this.carry[from + '>' + to]; return c; }
    var s = this.state[from]; if (this.by[from].type === 'split') return s.route === to ? s.out : empty(); return s.out;
  };
  Engine.prototype.sendBack = function () { // what goes along a loop-closing link this step arrives next step
    var self = this;
    Object.keys(this.back).forEach(function (k) {
      var p = k.split('>'), s = self.state[p[0]], b = self.by[p[0]];
      var o = b.type === 'split' ? (s.route === p[1] ? s.out : empty()) : s.out;
      self.carry[k] = clone(o);
    });
  };
  Engine.prototype.fallbackRoute = function (id) {
    var self = this, b = this.by[id], o = this.outs[id];
    if (b.fallback === 'first') return o[0];
    var best = o[0], lv = Infinity; // default: the emptiest downstream store
    o.forEach(function (x) { var st = self.state[x].store; var L = st ? st.q / (self.by[x].capacity || 1) : 0; if (L < lv) { lv = L; best = x; } });
    return best;
  };
  Engine.prototype.results = function (emitted) {
    var self = this, out = [];
    this.cfg.blocks.forEach(function (b) {
      var s = self.state[b.id], view;
      if (b.type === 'store') view = s.store;
      else if (b.type === 'path' && b.unit === 'count') view = sum(s.queue.slice(0, Math.max(1, Math.ceil(s.queue.length * 0.1)))); // nearest the exit
      else if (b.type === 'sink' && s.batchMode && s.out.q <= EPS && s.lastBatch) view = s.lastBatch; // between batches: show the last batch
      else view = s.out;
      var pct = percent(view), dom = null, dv = 0, k;
      for (k in pct) if (pct[k] > dv) { dv = pct[k]; dom = k; }
      var per = {}; if (view.q > EPS) for (k in view.attr) per[k] = view.attr[k] / view.q;
      var r = { block: b.id, ref: b.ref || null, step: self.step_, qty: view.q, mix: pct, attrPerQty: per, dominant: dom, dominantPct: dv, confidence: CONF[self.conf[b.id] || 3] };
      if (b.type === 'source') { r.current = s.current; r.emitted = emitted[b.id] || 0; }
      if (b.type === 'split') { r.route = s.route; r.simulated = !!s.simulated; }
      if (b.type === 'sink') { r.short = s.short || 0; if (s.batchMode) { r.batches = s.batches || 0; r.lastBatches = s.lastBatches || 0; r.batchMode = s.batchMode; } }
      var th = b.singleLotPct != null ? b.singleLotPct : (self.cfg.singleLotPct || 90);
      if (b.type === 'store' || b.type === 'sink' || b.type === 'merge') r.state = view.q <= EPS ? 'empty' : (dom && dom !== self.unknownLot && dv >= th ? 'single' : 'blended');
      out.push(r);
    });
    return out;
  };
  Engine.prototype.snapshot = function () { return JSON.stringify({ step: this.step_, state: this.state, signals: this.signals, totals: this.totals, log: this.log.slice(-200), carry: this.carry }); };
  Engine.prototype.restore = function (snap) { var o = JSON.parse(snap); this.step_ = o.step; this.state = o.state; this.signals = o.signals; this.totals = o.totals; this.log = o.log; this.carry = o.carry || {}; };
  Engine.prototype.run = function (from, to, inputsAt) { var last; for (var n = from; n <= to; n++) last = this.step(n, inputsAt ? inputsAt(n) : null); return last; };

  var api = { Engine: Engine, validate: validate, unitsPerStep: unitsPerStep, percent: percent, version: '0.3', presets: {} };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.OrbixFlow = api;
})(typeof window !== 'undefined' ? window : this);
