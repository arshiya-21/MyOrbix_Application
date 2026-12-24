/* MyOrbix Flow Engine — Studio connection (v0.3)
 * Reads the loop drawing and the production booking, runs the engine, and shows
 * "what is inside" on every piece of equipment: Properties › Sand tab, Sand balance pills,
 * Publish view click card, Traceability, and the Sand flow check.
 * Uses the Studio's own globals (DOC, B, traceStage, mbConf, moldKgFor, TDATA, RP, PRESENT, renderProps, mbOverlay, ...).
 */
(function () {
  'use strict';
  if (!window.OrbixFlow || !OrbixFlow.presets.foundrySand) return;
  var OF = OrbixFlow;
  var KINDS = { sand: 1, ret: 1, mold: 1, cast: 1 };
  var PAL = ['#5A7D1C', '#E6A23C', '#1D7FAF', '#8E44AD', '#C0392B', '#16A085', '#B7950B', '#D35400', '#2C3E91', '#6D4C41', '#00838F', '#AD1457'];
  var OLD = 'Earlier sand';
  var FL = window.ORBIX_FLOW = { on: true, eng: null, map: {}, viewOf: {}, check: [], res: {}, cols: {}, t0: 0, step: -1, cfg: null, mode: 'simulated', tab: false, card: false /* Publish view card: off until its place next to the PLC Tag Monitor is approved */ };
  FL.signs = true;
  try { var p = JSON.parse(localStorage.getItem('orbixFlowPrefs') || '{}'); if (p.on === false) FL.on = false; if (p.signs === false) FL.signs = false; } catch (e) {}
  function savePrefs() { try { localStorage.setItem('orbixFlowPrefs', JSON.stringify({ on: FL.on, signs: FL.signs })); } catch (x) {} }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var colOf = function (lot) { if (lot === OLD) return '#B9C0B3'; if (!FL.cols[lot]) FL.cols[lot] = PAL[Object.keys(FL.cols).length % PAL.length]; return FL.cols[lot]; };
  var fmtT = function (kg) { return kg >= 1000 ? (kg / 1000).toFixed(kg >= 10000 ? 0 : 1) + ' t' : Math.round(kg) + ' kg'; };
  var flowProps = function (b) { return (b.props && b.props.flow) || {}; };

  /* ---------- 1. the drawing -> an engine graph ---------- */
  function material(s) { return s && KINDS[s.kind]; }
  function outsOf(id) { return DOC.streams.filter(function (s) { return s.from.b === id && material(s); }).map(function (s) { return s.to.b; }); }
  function insOf(id) { return DOC.streams.filter(function (s) { return s.to.b === id && material(s); }).map(function (s) { return s.from.b; }); }
  function kindOf(b) {
    var st = traceStage(b), t = String(b.type).toLowerCase(), c = mbConf(b), f = flowProps(b);
    if (f.role) return f.role;
    if (st === 'mold') return 'line';
    if (st === 'pour') return 'pour';
    if (st === 'shake') return 'shake';
    if (st === 'mixer') return 'mixer';
    if (st === 'furnace') return 'skip';
    if (b.type === 'junction') return 'junction';
    if (c.k === 'level' || /silo|hopper|bin|cooler|drum|bunker/.test(t)) return 'store';
    if (c.k === 'batch') return 'mixer';
    return 'transport';
  }
  function storeCap(b) { var c = mbConf(b), f = flowProps(b); if (f.capacityKg) return f.capacityKg; var t = c.cap || c.hold || (/cooler|drum/i.test(b.type) ? 6 : /silo/i.test(b.type) ? 60 : 20); return t * 1000; }
  var TAGS = {};
  function useTag(t) { if (t) TAGS[t] = 1; }
  function levelScale(f, cap) { var u = f.levelUnit || 'kg'; return u === 't' ? 1000 : u === '%' ? cap / 100 : 1; }
  function gateMap(txt, outs) { // "1=SILO-1, 0=SILO-2" -> value: studio id; resolved to engine ids after build
    var m = {}; outs.forEach(function (x) { if (B(x)) m[B(x).name] = '@' + x; });
    String(txt || '').split(/[,;]/).forEach(function (kv) { var a = kv.split('='); if (a.length < 2) return; var nm = a[1].trim(), t = outs.find(function (x) { return B(x) && B(x).name === nm; }); if (t) m[a[0].trim()] = '@' + t; });
    return m;
  }
  function build() {
    TAGS = {};
    var blocks = [], links = [], check = [], viewOf = {}, map = {}, seen = {};
    var add = function (o) { blocks.push(o); return o.id; };
    var lines = (typeof moldingMachines === 'function' ? moldingMachines() : []);
    if (!lines.length) { check.push({ lvl: 'bad', what: 'No moulding line found', how: 'Mark a machine as a moulding line (Traceability stage: Moulding).' }); return { ok: false, check: check }; }
    var queue = [], entry = {}; // studio id -> engine id that receives material entering it
    lines.forEach(function (m) {
      var f = flowProps(m), boxes = f.boxes != null ? f.boxes : 90, sand = f.sandKgPerMould || (BK && BK.sandKgPerMould) || (typeof moldKgFor === 'function' ? moldKgFor(m) : 110) || 110;
      var S = add({ id: 'S:' + m.id, type: 'source', source: m.id, unitQty: sand, ref: m.id });
      var P = add({ id: 'P:' + m.id, type: 'path', unit: 'count', length: boxes, ref: m.id, startAttrPerUnit: { pouredKg: sand * 0.85, metalKg: 0 } });
      links.push([S, P]); viewOf[m.id] = { id: S, as: 'line' }; map[m.id] = S;
      check.push({ lvl: 'ok', who: m.name, role: 'Moulding line', val: 'production booking · ' + Math.round(sand) + ' kg sand per mould', ref: m.id });
      check.push({ lvl: f.boxes != null ? 'ok' : 'as', who: m.name + ' → shakeout', role: 'Moulds in order (counted)', val: boxes + ' moulds from pour to shakeout', ref: m.id, key: 'boxes' });
      // walk the mould chain (pouring, mould cooling line) to the shakeout
      var cur = m.id, guard = 0, pours = [];
      while (guard++ < 20) {
        var nx = outsOf(cur); if (!nx.length) break;
        var nb = B(nx[0]); if (!nb) break; var k = kindOf(nb);
        if (k === 'shake') { entry[nb.id] = entry[nb.id] || []; entry[nb.id].push(P); break; }
        pours.push(nb); cur = nb.id; seen[nb.id] = 1;
      }
      pours.forEach(function (pb, i) { viewOf[pb.id] = { id: P, as: 'path', part: [i / pours.length, (i + 1) / pours.length], lineId: m.id }; check.push({ lvl: 'ok', who: pb.name, role: kindOf(pb) === 'pour' ? 'Pouring' : 'Mould cooling line', val: 'part of ' + m.name + "'s mould order", ref: pb.id }); });
      if (cur === m.id || !Object.keys(entry).some(function (k) { return entry[k].indexOf(P) >= 0; })) {
        check.push({ lvl: 'bad', who: m.name, role: 'Moulding line', val: 'no shakeout found downstream', how: 'Connect the mould line to its shakeout.', ref: m.id });
        var dead = add({ id: 'E:' + m.id, type: 'store', ref: m.id }); links.push([P, dead]); var ks = add({ id: 'K:' + m.id, type: 'sink', consumers: [] }); links.push([dead, ks]);
      }
      seen[m.id] = 1;
    });
    // everything downstream of the shakeouts
    Object.keys(entry).forEach(function (sid) { queue.push(sid); });
    var done = {}, tail = {}; // studio id -> engine id whose output leaves this studio block
    var sinks = [];
    while (queue.length) {
      var id = queue.shift(); if (done[id]) continue; done[id] = 1; seen[id] = 1;
      var b = B(id); if (!b) continue;
      var k = kindOf(b), outs = outsOf(id).filter(function (x) { var xb = B(x); return xb && kindOf(xb) !== 'skip'; }), ins = insOf(id);
      var nIn = Math.max(ins.length, (entry[id] || []).length), last, f = flowProps(b);
      if (k === 'mixer') {
        last = add({ id: 'K:' + id, type: 'sink', consumers: lines.map(function (m) { return 'S:' + m.id; }), share: 1, ref: id, batchKg: f.batchKg || 4500, batchSignal: f.batchTag || (BK ? '__bk.count' : null), batchKgSignal: f.batchKgTag || (BK ? '__bk.kg' : null) });
        useTag(f.batchTag); useTag(f.batchKgTag);
        sinks.push(id); viewOf[id] = { id: last, as: 'sink' }; map[id] = last; tail[id] = null;
        check.push({ lvl: f.batchKg ? 'ok' : 'as', who: b.name, role: 'Mixer: return sand per batch', val: fmtT(f.batchKg || 4500) + ' per batch', ref: id, key: 'batchKg' });
        if (BK && !f.batchTag) check.push({ lvl: 'ok', who: b.name, role: 'Mixer: batch log', val: BK.cycles.length + ' cycles with return sand weight, from ' + BK.mixer, ref: id }); else check.push({ lvl: f.batchTag ? 'ok' : 'warn', who: b.name, role: 'Mixer: batch counter', val: f.batchTag ? f.batchTag : 'no batch tag: batches estimated from moulds made', how: f.batchTag ? '' : 'Pick the batch counter tag in the mixer\'s Sand tab.', ref: id, key: 'batchTag' });
        check.push({ lvl: f.batchKgTag ? 'ok' : 'as', who: b.name, role: 'Mixer: return sand weight per batch', val: f.batchKgTag || 'fixed kg per batch', ref: id, key: 'batchKgTag' });
        continue;
      }
      var head = null; last = null;
      if (k === 'shake' || k === 'junction' || nIn > 1) head = add({ id: 'M:' + id, type: 'merge', ref: id });
      if (k === 'store') {
        var cap = storeCap(b), st = add({ id: 'H:' + id, type: 'store', mixing: f.mixing || 'mixed', capacity: cap, startQty: f.startKg != null ? f.startKg : cap * (/cooler|drum/i.test(b.type) ? 1 : 0.5), startAttr: { pouredKg: cap * 0.4, metalKg: 0 }, ref: id, levelSignal: f.levelTag || null, levelScale: levelScale(f, cap) });
        useTag(f.levelTag);
        if (head) links.push([head, st]); head = head || st; last = st; viewOf[id] = { id: st, as: 'store' };
        check.push({ lvl: f.capacityKg ? 'ok' : 'as', who: b.name, role: 'Holds and blends', val: fmtT(cap) + (f.capacityKg ? '' : ' (from Sand balance / type)'), ref: id, key: 'capacityKg' });
        check.push({ lvl: f.levelTag ? 'ok' : 'warn', who: b.name, role: 'Level / weight signal', val: f.levelTag ? f.levelTag + ' (' + (f.levelUnit || 'kg') + ')' : 'no level tag: contents are estimated', how: f.levelTag ? '' : 'Pick the level or weight tag in its Sand tab.', ref: id, key: 'levelTag' });
        if (f.levelTag) check.push({ lvl: 'ok', who: b.name, role: 'Level tag unit', val: f.levelUnit || 'kg', ref: id, key: 'levelUnit' });
      } else if (k === 'transport') {
        var mins = f.minutes != null ? f.minutes : 1, pth = add({ id: 'T:' + id, type: 'path', unit: 'time', length: mins, ref: id });
        if (head) links.push([head, pth]); head = head || pth; last = pth; viewOf[id] = { id: pth, as: 'transport' };
        check.push({ lvl: f.minutes != null ? 'ok' : 'as', who: b.name, role: 'Carries in order', val: mins + ' min transit', ref: id, key: 'minutes' });
      } else { last = head; viewOf[id] = { id: head, as: k }; if (k === 'shake') check.push({ lvl: 'ok', who: b.name, role: 'Shakeout (merges lines)', val: '', ref: id }); }
      map[id] = head;
      if (outs.length > 1) {
        var sp = add({ id: 'D:' + id, type: 'split', signal: f.gateTag || null, signalMap: gateMap(f.gateMap, outs), ref: id }); useTag(f.gateTag);
        links.push([last, sp]); last = sp;
        check.push({ lvl: f.gateTag ? 'ok' : 'warn', who: b.name, role: 'Split to ' + outs.map(function (x) { return B(x).name; }).join(' / '), val: f.gateTag ? 'gate: ' + f.gateTag : 'no gate signal: routed to the emptiest store, low confidence after this point', ref: id, key: 'gateTag' });
        if (f.gateTag) check.push({ lvl: f.gateMap ? 'ok' : 'as', who: b.name, role: 'Gate value → destination', val: f.gateMap || 'value = destination name', ref: id, key: 'gateMap' });
      }
      tail[id] = last;
      if (!outs.length) {
        if (k !== 'store') { var es = add({ id: 'E:' + id, type: 'store', ref: id }); links.push([last, es]); last = es; }
        var kk = add({ id: 'K:' + id, type: 'sink', consumers: [] }); links.push([last, kk]);
        check.push({ lvl: 'bad', who: b.name, role: 'Dead end', val: 'sand goes nowhere after this', how: 'Connect it to the next equipment in Design mode.', ref: id });
      }
      outs.forEach(function (x) { queue.push(x); });
    }
    // links between studio blocks
    Object.keys(entry).forEach(function (sid) { entry[sid].forEach(function (p) { links.push([p, map[sid]]); }); });
    Object.keys(done).forEach(function (id) {
      if (!tail[id]) return;
      outsOf(id).forEach(function (x) { if (map[x] && B(x) && kindOf(B(x)) !== 'skip') links.push([tail[id], map[x]]); });
    });
    // the mixer draws its batches straight from the return sand hoppers upstream (through junctions and belts)
    blocks.filter(function (x) { return x.type === 'sink' && x.consumers && x.consumers.length; }).forEach(function (k) {
      var by = {}; blocks.forEach(function (x) { by[x.id] = x; });
      var stores = [], seenU = {}, stack = links.filter(function (l) { return l[1] === k.id; }).map(function (l) { return l[0]; });
      while (stack.length) { var u = stack.pop(); if (seenU[u]) continue; seenU[u] = 1; var ub = by[u]; if (!ub) continue; if (ub.type === 'store') { stores.push(u); continue; } if (ub.type === 'source') continue; links.filter(function (l) { return l[1] === u; }).forEach(function (l) { stack.push(l[0]); }); }
      if (!stores.length) return;
      links = links.filter(function (l) { return !(stores.indexOf(l[0]) >= 0 && l[1] !== k.id) && l[1] !== k.id; });
      stores.forEach(function (st) { links.push([st, k.id]); });
      // drop the in-between blocks nothing feeds any more
      var changed = true; while (changed) { changed = false; blocks = blocks.filter(function (x) { if (x.type === 'source') return true; var fed = links.some(function (l) { return l[1] === x.id; }); if (!fed) { links = links.filter(function (l) { return l[0] !== x.id; }); changed = true; return false; } return true; }); }
    });
    // a sink takes from stores only: put a small hopper in front of a mixer fed by a belt or junction
    blocks.filter(function (x) { return x.type === 'sink'; }).forEach(function (k) {
      var feeders = links.filter(function (l) { return l[1] === k.id; });
      feeders.forEach(function (l) { var fb = blocks.find(function (x) { return x.id === l[0]; }); if (fb && fb.type !== 'store') { var h = add({ id: 'I:' + k.id + ':' + fb.id, type: 'store', ref: k.ref }); l[1] = h; links.push([h, k.id]); } });
    });
    // a path accepts one input: merge in front when needed
    blocks.filter(function (x) { return x.type === 'path' && x.unit === 'time'; }).forEach(function (pth) {
      var ins2 = links.filter(function (l) { return l[1] === pth.id; }); if (ins2.length > 1) { var mg = add({ id: 'N:' + pth.id, type: 'merge' }); ins2.forEach(function (l) { l[1] = mg; }); links.push([mg, pth.id]); }
    });
    // anything that carries sand but is not reached from a moulding line
    DOC.blocks.forEach(function (b) {
      if (seen[b.id] || EQ[b.type].widget || EQ[b.type].inst) return;
      var k = kindOf(b);
      if ((k === 'store' || /cool/i.test(b.type)) && !insOf(b.id).length && !outsOf(b.id).length) check.push({ lvl: 'bad', who: b.name, role: 'Not connected', val: 'no sand stream in or out', how: 'Connect it into the return-sand line in Design mode.', ref: b.id });
      else if ((k === 'store' || k === 'transport') && (insOf(b.id).length || outsOf(b.id).length) && !sinks.length) {}
      else if ((k === 'store' || k === 'transport') && DOC.streams.some(function (x) { return (x.from.b === b.id || x.to.b === b.id) && x.kind !== 'sand'; })) check.push({ lvl: 'warn', who: b.name, role: 'Not reached from the moulding lines', val: 'no stream path from a shakeout to here', how: 'Connect the gap in Design mode.', ref: b.id });
    });
    blocks.forEach(function (x) { if (!x.signalMap) return; for (var k in x.signalMap) { var sid = x.signalMap[k].slice(1), l = links.find(function (L) { return L[0] === x.id && (L[1] === map[sid] || blocks.some(function (y) { return y.id === L[1] && y.ref === sid; })); }); x.signalMap[k] = l ? l[1] : map[sid]; } });
    var cfg = { name: DOC.name, unit: 'kg', unknownLot: OLD, singleLotPct: 90, blocks: blocks, links: dedupe(links) };
    var v = OF.validate(cfg);
    if (!v.ok) check.push({ lvl: 'bad', who: 'Loop', role: 'Graph', val: v.errors.join('; ') });
    return { ok: v.ok, cfg: cfg, check: check, viewOf: viewOf };
  }
  function dedupe(L) { var s = {}, o = []; L.forEach(function (l) { var k = l[0] + '>' + l[1]; if (!s[k] && l[0] !== l[1]) { s[k] = 1; o.push(l); } }); return o; }

  /* ---------- 2. production booking -> records; run to "now" ---------- */
  var MIN = 60000;
  // the bundled booking (assets/orbix-booking.js) is a sample: a signed-in company's loop never uses it (MyOrbix 24 Dec)
  var BK = (typeof ORBIX_REAL === 'string' && ORBIX_REAL) ? null : (window.ORBIX_BOOKING || null);
  FL.booking = !!BK;
  if (BK) { FL.bkLast = Math.max.apply(null, BK.runs.map(function (r) { return r[3]; })); FL.bkFirst = Math.min.apply(null, BK.runs.map(function (r) { return r[2]; })); }
  function lineFor(name) { // "Disa2" -> the moulding machine whose name carries 2
    var n = (String(name).match(/(\d+)\s*$/) || [])[1], L = typeof moldingMachines === 'function' ? moldingMachines() : [];
    return L.find(function (m) { return (String(m.name).match(/(\d+)\s*$/) || [])[1] === n; }) || null;
  }
  function bkRuns(fromMs, toMs) {
    return BK.runs.filter(function (r) { return r[3] > fromMs && r[2] < toMs; }).map(function (r) {
      var l = lineFor(r[0]); if (!l) return null;
      var end = Math.min(r[3], toMs), frac = (end - r[2]) / Math.max(1, r[3] - r[2]); // a run still going at the view time counts its moulds so far
      return { line: l, component: r[1], start: r[2], end: end, moulds: Math.round(r[4] * Math.min(1, Math.max(0, frac))) || (end >= r[3] ? r[4] : 0), unpoured: 0 };
    }).filter(Boolean);
  }
  function bkSignals(tMs) { var c = 0, kg = 4950; for (var i = 0; i < BK.cycles.length && BK.cycles[i][0] <= tMs; i++) { c++; kg = BK.cycles[i][1]; } return { '__bk.count': c, '__bk.kg': kg }; }
  function records(fromMs, toMs) {
    var runs = BK ? bkRuns(fromMs, toMs) : TDATA.runs(fromMs, toMs);
    return runs.map(function (r) {
      var sand = (FL.cfg.blocks.find(function (x) { return x.id === 'S:' + r.line.id; }) || {}).unitQty || 110;
      return { source: r.line.id, lot: r.component, start: Math.floor(r.start / MIN) - FL.t0, end: Math.ceil(r.end / MIN) - FL.t0, units: r.moulds, excluded: r.unpoured || 0, attrPerUnit: { pouredKg: sand, metalKg: 0 }, attrIfExcluded: { pouredKg: 0, metalKg: 0 } };
    });
  }
  function sigAt(tMs) {
    var o = BK ? bkSignals(tMs) : {}, k = Object.keys(TAGS); if (!k.length) return o;
    k.forEach(function (t) { var v = null; try { v = (typeof histVal === 'function' && typeof REG !== 'undefined' && REG[t]) ? histVal(t, tMs) : ((Math.abs(Date.now() - tMs) < 2 * MIN || (RP && RP.T && Math.abs(RP.T - tMs) < 2 * MIN)) ? val(t) : null); } catch (e) {} if (v != null) o[t] = isFinite(+v) ? +v : v; });
    return o;
  }
  FL.sigAt = sigAt;
  function runTo(tMs) {
    var g = build(); FL.check = g.check; FL.viewOf = g.viewOf || {}; FL.cfg = g.cfg; FL.eng = null; FL.res = {};
    if (!g.ok) return;
    FL.t0 = Math.floor((tMs - 24 * 3600e3) / MIN);
    try {
      var e = new OF.Engine(g.cfg); e.loadRecords(records(FL.t0 * MIN, tMs));
      var n = Math.floor(tMs / MIN) - FL.t0, last = e.run(0, n, function (k) { return { signals: sigAt((FL.t0 + k) * MIN) }; });
      FL.eng = e; FL.step = n; index(last);
    } catch (x) { FL.check.push({ lvl: 'bad', who: 'Engine', role: 'Run', val: x.message }); }
  }
  function index(res) { // a mixer shows its last batch until the next one
    var prev = FL.res || {}; FL.res = {};
    (res || []).forEach(function (r) { var p = prev[r.block]; FL.res[r.block] = r; });
  }
  function stepNow() {
    if (!FL.on || !FL.eng) return;
    if (BK) return; // booking data: time stays where it was set
    var now = (typeof RP !== 'undefined' && RP) ? null : Date.now(); if (now == null) return;
    var n = Math.floor(now / MIN) - FL.t0;
    if (n > FL.step + 120) { runTo(now); return; }
    try { FL.eng.loadRecords(records(FL.t0 * MIN, now)); var last; for (var i = FL.step + 1; i <= n; i++) last = FL.eng.step(i, { signals: sigAt((FL.t0 + i) * MIN) }); if (last) { FL.step = n; index(last); } } catch (x) { runTo(now); }
  }
  FL.refresh = function () { if (!FL.on) { FL.eng = null; FL.res = {}; return; } var rp = typeof RP !== 'undefined' && RP && RP.T; var t = rp ? RP.T : BK ? (FL.bkAt || FL.bkLast) : Date.now(); FL.mode = rp ? 'replay' : BK ? 'booking' : 'simulated'; FL.at = t; runTo(t); };

  /* ---------- 3. what a studio block holds now ---------- */
  function viewFor(studioId) {
    var v = FL.viewOf[studioId]; if (!v || !FL.eng) return null;
    if (v.as === 'path' && v.part) { // a stretch of a line's mould order (pouring, mould cooling line)
      var q = FL.eng.state[v.id].queue, a = Math.floor(q.length * v.part[0]), z = Math.max(a + 1, Math.floor(q.length * v.part[1]));
      var seg = q.slice(q.length - z, q.length - a), tot = { q: 0, mix: {}, attr: {} };
      seg.forEach(function (p) { tot.q += p.q; for (var k in p.mix) tot.mix[k] = (tot.mix[k] || 0) + p.mix[k]; for (var n in p.attr) tot.attr[n] = (tot.attr[n] || 0) + p.attr[n]; });
      var pct = OF.percent(tot), dom = null, dv = 0; for (var c in pct) if (pct[c] > dv) { dv = pct[c]; dom = c; }
      var lr = FL.res['S:' + v.lineId] || {};
      return { qty: tot.q, mix: pct, attrPerQty: tot.q ? { pouredKg: tot.attr.pouredKg / tot.q } : {}, confidence: 'high', dominant: dom, dominantPct: dv, moulds: seg.length, current: lr.current };
    }
    var r = FL.res[v.id]; if (!r) return null;
    if (v.as === 'line') { var e = FL.eng.state[v.id]; return Object.assign({}, r, { line: true, current: e.current, emitted: r.emitted }); }
    return r;
  }
  FL.viewFor = viewFor;

  /* ---------- 4. the "inside now" box (shared by Properties and Publish view) ---------- */
  function insideHtml(b, opts) {
    opts = opts || {};
    if (!FL.on) return '<p class="note">The MyOrbix Engine is off. Turn it on from Simulate › Sand flow.</p>';
    var r = viewFor(b.id);
    if (!r) return '<p class="note">' + esc(b.name) + ' is not on the traced sand path. ' + (FL.check.some(function (c) { return c.ref === b.id; }) ? esc((FL.check.find(function (c) { return c.ref === b.id; }).how) || '') : 'Open Sand flow check to see why.') + '</p>';
    var keys = Object.keys(r.mix || {}).sort(function (a, c) { return r.mix[c] - r.mix[a]; });
    var when = new Date(FL.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), badge = FL.mode === 'replay' ? 'Replay ' + when : FL.mode === 'booking' ? 'Plant data · ' + when : 'Simulated';
    var conf = { high: ['High', '#2e7d32', '#e8f5e9'], medium: ['Medium', '#9a6212', '#fdf3e1'], low: ['Low', '#b42318', '#fdecea'] }[r.confidence || 'high'];
    var h = '<div class="ofx"><div class="ofx-h"><span>' + (r.line ? 'Running now' : 'Sand inside now') + '</span><span class="ofx-b">' + esc(badge) + '</span></div>';
    if (r.line) {
      h += '<div class="ofx-big"><i style="background:' + colOf(r.current || OLD) + '"></i>' + esc(r.current || 'Not running') + '</div>';
      h += '<div class="ofx-kv"><span>Moulds in the last minute</span><b>' + (r.emitted ? Math.round(r.emitted / (r.qty / Math.max(1, r.emitted) || 1)) : 0) + '</b></div>';
    } else if (!r.qty || r.qty < 1) {
      h += '<p class="note" style="margin:6px 0">Empty at the moment.</p>';
    } else {
      h += '<div class="ofx-bar">' + keys.map(function (k) { return '<i style="width:' + r.mix[k].toFixed(2) + '%;background:' + colOf(k) + '"></i>'; }).join('') + '</div>';
      h += '<div class="ofx-lg">' + keys.slice(0, 6).map(function (k) { return '<div><i style="background:' + colOf(k) + '"></i><span>' + esc(k) + '</span><b>' + (r.mix[k] < 1 ? '<1' : Math.round(r.mix[k])) + '%</b></div>'; }).join('') + (keys.length > 6 ? '<div><i></i><span class="note">' + (keys.length - 6) + ' more</span><b></b></div>' : '') + '</div>';
      h += '<div class="ofx-kv"><span>Sand ' + (r.moulds ? 'in ' + r.moulds + ' moulds' : 'held') + '</span><b>' + fmtT(r.qty) + '</b>';
      if (r.batchMode) h += '<span>Last batch · batches in 24 h (' + (r.batchMode === 'signal' ? 'counter' : 'estimated') + ')</span><b>' + r.batches + '</b>';
      if (r.attrPerQty && r.attrPerQty.pouredKg != null) h += '<span>From poured moulds</span><b>' + Math.round(100 * r.attrPerQty.pouredKg) + '%</b>';
      h += '</div>';
      if (r.state === 'single') h += '<div class="ofx-dec g"><b>Group limits: ' + esc(r.dominant) + '</b>One component is ' + Math.round(r.dominantPct) + '% of the sand.</div>';
      else if (r.state === 'blended') h += '<div class="ofx-dec y"><b>Mixed sand → heat-load limits</b>Largest share ' + Math.round(r.dominantPct) + '% (' + esc(r.dominant) + ').</div>';
    }
    h += '<div class="ofx-kv"><span>Confidence</span><b><span class="ofx-c" style="color:' + conf[1] + ';background:' + conf[2] + '">' + conf[0] + '</span></b></div>';
    if (!opts.readOnly) {
      var mine = FL.check.filter(function (c) { return c.ref === b.id && c.key; });
      if (mine.length) {
        h += '<div class="ofx-set"><div class="ofx-h"><span>Sand flow settings</span></div>' + mine.map(function (c) {
          var f = flowProps(b), val = f[c.key] != null ? f[c.key] : '', ph = c.key === 'boxes' ? '90' : c.key === 'minutes' ? '1' : c.key === 'capacityKg' ? Math.round(storeCap(b)) : c.key === 'batchKg' ? '4500' : c.key === 'gateMap' ? '1=SILO-1, 0=SILO-2' : 'pick a tag';
          var lab = { boxes: 'Moulds from pour to shakeout', minutes: 'Transit time (min)', capacityKg: 'Holds (kg)', gateTag: 'Gate signal tag', gateMap: 'Gate value = destination', levelTag: 'Level / weight tag', levelUnit: 'Level tag unit', batchKg: 'Return sand per batch (kg)', batchTag: 'Batch counter tag', batchKgTag: 'Return sand weight tag' }[c.key];
          if (c.key === 'levelUnit') return '<label class="ofx-f"><span>' + lab + '</span><select data-ofk="levelUnit">' + ['kg', 't', '%'].map(function (u) { return '<option' + ((f.levelUnit || 'kg') === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></label>';
          var isTag = /Tag$/.test(c.key);
          return '<label class="ofx-f"><span>' + lab + (c.lvl === 'as' ? ' <em class="ofx-as">assumed</em>' : '') + '</span><input data-ofk="' + c.key + '"' + (isTag ? ' list="ofxTags"' : '') + ' value="' + esc(val) + '" placeholder="' + esc(ph) + '"></label>';
        }).join('') + tagList(b) + '</div>';
      }
    }
    return h + '</div>';
  }
  FL.insideHtml = insideHtml;
  function tagList(b) { // own tags first, then every tag in the drawing
    var own = (b.tags || []).map(function (t) { return t.id; }), all = [];
    DOC.blocks.forEach(function (x) { (x.tags || []).forEach(function (t) { if (t.id && own.indexOf(t.id) < 0) all.push(t.id); }); });
    return '<datalist id="ofxTags">' + own.concat(all).map(function (t) { return '<option value="' + esc(t) + '">'; }).join('') + '</datalist>';
  }
  function bindSettings(root, b) {
    root.querySelectorAll('[data-ofk]').forEach(function (inp) {
      inp.onchange = function () {
        var k = inp.dataset.ofk, v = inp.value.trim(); b.props.flow = b.props.flow || {};
        if (v === '') delete b.props.flow[k]; else b.props.flow[k] = /Tag$|Map$|Unit$/.test(k) ? v : Number(v);
        if (typeof save === 'function') save(); FL.refresh(); if (typeof renderProps === 'function') renderProps(); if (typeof mbOverlay === 'function') mbOverlay();
      };
    });
  }

  /* ---------- 5. styles ---------- */
  var css = document.createElement('style');
  css.textContent = '.ofx{display:flex;flex-direction:column;gap:9px;padding:4px 0}.ofx-h{display:flex;justify-content:space-between;align-items:center;font:600 10.5px var(--mono,monospace);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}' +
    '.ofx-b{font:600 10.5px var(--sans,Inter,sans-serif);letter-spacing:0;text-transform:none;color:#1d5faf;background:#eaf2fc;border-radius:999px;padding:2px 8px}' +
    '.ofx-bar{display:flex;height:11px;border-radius:6px;overflow:hidden;background:var(--line)}.ofx-bar i{display:block;height:100%}' +
    '.ofx-lg{display:flex;flex-direction:column;gap:4px;font-size:12.5px}.ofx-lg div{display:grid;grid-template-columns:11px minmax(0,1fr) auto;gap:7px;align-items:center}.ofx-lg i{width:11px;height:11px;border-radius:3px}.ofx-lg b,.ofx-kv b{font:600 12px var(--mono,monospace)}' +
    '.ofx-kv{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;font-size:12.5px}.ofx-kv b{text-align:right}' +
    '.ofx-big{display:flex;align-items:center;gap:8px;font-weight:700;font-size:15px}.ofx-big i{width:12px;height:12px;border-radius:3px}' +
    '.ofx-dec{border-radius:8px;padding:8px 10px;font-size:12px}.ofx-dec b{display:block}.ofx-dec.g{background:#eef3e0}.ofx-dec.y{background:#fdf3e1}' +
    '.ofx-c{border-radius:999px;padding:1px 8px;font:600 11px var(--sans,Inter,sans-serif)}.ofx-set{border-top:1px solid var(--line);padding-top:9px;display:flex;flex-direction:column;gap:7px}' +
    '.ofx-f{display:grid;grid-template-columns:minmax(0,1fr) 120px;gap:8px;align-items:center;font-size:12.5px}.ofx-f input{font:inherit;padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--text);min-width:0}' +
    '.ofx-as{font-style:normal;font:600 10px var(--sans,Inter,sans-serif);color:#1d5faf;background:#eaf2fc;border-radius:4px;padding:0 5px}' +
    '.pm-sand{padding:14px 22px 18px;overflow:auto}.pm-sand-in{max-width:520px}.pm-sand .ofx-lg{font-size:13.5px}.pm-sand .ofx-bar{height:14px}' +
    '#ofxCard{position:fixed;z-index:9999;width:300px;background:var(--panel,#fff);color:var(--text);border:1px solid var(--line);border-radius:12px;box-shadow:0 18px 40px rgba(0,0,0,.18);padding:12px 14px}#ofxCard .ofx-t{display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:4px}#ofxCard button{border:0;background:none;font-size:18px;cursor:pointer;color:var(--muted)}' +
    '#ofxChk{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.35);display:grid;place-items:center}#ofxChk>div{width:min(1200px,96vw);max-height:86vh;overflow:auto;background:var(--panel,#fff);color:var(--text);border-radius:14px;padding:18px 20px;box-shadow:0 30px 80px rgba(0,0,0,.3)}' +
    '#ofxChk table{width:100%;border-collapse:collapse;font-size:12.5px}#ofxChk th{text-align:left;font:600 10.5px var(--mono,monospace);text-transform:uppercase;letter-spacing:.06em;color:var(--muted);padding:6px 8px;border-bottom:1px solid var(--line)}#ofxChk td{padding:6px 8px;white-space:normal;border-bottom:1px solid var(--line);vertical-align:top}' +
    'body.mst-ph .ofx-sign .ofx-ring{opacity:.35}.ofx-sign .ofx-ring{transition:opacity .25s}.ofx-sign:hover .ofx-ring{opacity:1!important}' +
    '.ofx-st{font:600 10.5px var(--sans,Inter,sans-serif);border-radius:999px;padding:1px 8px;white-space:nowrap}.ofx-st.ok{background:#e8f5e9;color:#2e7d32}.ofx-st.as{background:#eaf2fc;color:#1d5faf}.ofx-st.warn{background:#fdf3e1;color:#9a6212}.ofx-st.bad{background:#fdecea;color:#b42318}';
  document.head.appendChild(css);

  /* ---------- 6. Properties › Sand tab ---------- */
  var origRender = window.renderProps;
  if (typeof origRender === 'function') {
    window.renderProps = renderProps = function () {
      var r = origRender.apply(this, arguments);
      try {
        if (!SEL || SEL.t !== 'b' || (typeof RP !== 'undefined' && RP && !FL.viewOf)) return r;
        var b = B(SEL.id); if (!b || !FL.viewOf[b.id] && !FL.check.some(function (c) { return c.ref === b.id; })) { FL.tab = false; return r; }
        var tabs = document.querySelector('#props .ptabs'); if (!tabs) return r;
        var btn = document.createElement('button'); btn.textContent = 'Sand'; btn.dataset.ofTab = '1'; btn.className = FL.tab ? 'on' : '';
        var more = tabs.querySelector('.ptmore'); tabs.insertBefore(btn, more || null);
        tabs.querySelectorAll('[data-pt]').forEach(function (x) { x.addEventListener('click', function () { FL.tab = false; }, true); });
        btn.onclick = function () { FL.tab = true; renderProps(); };
        if (FL.tab) { tabs.querySelectorAll('[data-pt]').forEach(function (x) { x.classList.remove('on'); }); var T = document.getElementById('ptab'); T.innerHTML = insideHtml(b); bindSettings(T, b); }
      } catch (e) { console.warn('MyOrbix Flow tab', e); }
      return r;
    };
  }

  /* ---------- 7. Sand balance pills: colour strip of the mix ---------- */
  var origOverlay = window.mbOverlay;
  if (typeof origOverlay === 'function') {
    window.mbOverlay = mbOverlay = function () {
      var r = origOverlay.apply(this, arguments);
      try {
        var L = document.getElementById('Lmass'); if (!L || !PREF.mbOverlay || !FL.on || !FL.eng) return r;
        var s = '';
        DOC.blocks.forEach(function (b) {
          var v = FL.viewOf[b.id]; if (!v || v.as === 'line' || v.as === 'junction' || v.as === 'merge' || v.as === 'sink') return;
          var res = viewFor(b.id); if (!res || !res.qty || res.qty < 1) return;
          var d = dims(b), keys = Object.keys(res.mix).sort(function (a, c) { return res.mix[c] - res.mix[a]; }), w = 46, x = b.x + d.W - w + 6, y = b.y + 9, cx = 0;
          s += '<g class="ofx-strip" transform="translate(' + x + ',' + y + ')" pointer-events="none"><rect x="-1" y="-1" width="' + (w + 2) + '" height="6" rx="3" fill="#fff"/>';
          keys.forEach(function (k) { var ww = w * res.mix[k] / 100; if (ww < 0.4) return; s += '<rect x="' + cx.toFixed(1) + '" y="0" width="' + ww.toFixed(1) + '" height="4" fill="' + colOf(k) + '"/>'; cx += ww; });
          s += '</g>';
        });
        L.insertAdjacentHTML('beforeend', s);
      } catch (e) { console.warn('MyOrbix Flow pills', e); }
      return r;
    };
  }

  /* ---------- 8. Publish view: click equipment -> read-only card ---------- */
  function closeCard() { var c = document.getElementById('ofxCard'); if (c) c.remove(); }
  var DOWN = null; // the Studio redraws on press, so a 'click' never arrives: use press + release
  document.addEventListener('pointerdown', function (e) {
    DOWN = null; if (!FL.card || !(typeof PRESENT !== 'undefined' && PRESENT) || !FL.on || e.button) return;
    if (e.target.closest && e.target.closest('#ofxCard')) return;
    var g = e.target.closest && e.target.closest('[data-b]'); DOWN = { id: g ? g.dataset.b : null, x: e.clientX, y: e.clientY };
  }, true);
  document.addEventListener('pointerup', function (e) {
    var d = DOWN; DOWN = null; if (!d || Math.abs(e.clientX - d.x) > 6 || Math.abs(e.clientY - d.y) > 6) return;
    closeCard(); if (!d.id) return;
    var b = B(d.id); if (!b || !FL.viewOf[b.id]) return;
    openCard(b, e.clientX, e.clientY);
  }, true);
  function openCard(b, cx, cy) { // the small "Sand inside" card, next to where it was opened
    closeCard();
    var c = document.createElement('div'); c.id = 'ofxCard'; c.dataset.b = b.id; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', b.name + ': sand inside');
    var fill = function () { c.innerHTML = '<div class="ofx-t"><span>' + esc(b.name) + '</span><button aria-label="Close">×</button></div>' + insideHtml(b, { readOnly: true }); c.querySelector('button').onclick = closeCard; };
    fill(); document.body.appendChild(c);
    var x = cx + 18 + 316 > window.innerWidth ? cx - 18 - 316 : cx + 18, y = Math.min(window.innerHeight - c.offsetHeight - 12, cy - 30);
    c.style.left = Math.max(8, x) + 'px'; c.style.top = Math.max(8, y) + 'px';
    var tick = setInterval(function () { if (!document.body.contains(c)) return clearInterval(tick); fill(); }, 5000);
  }
  FL.openCard = openCard;
  document.addEventListener('pointerdown', function (e) { var c = document.getElementById('ofxCard'); if (c && !c.contains(e.target) && !(e.target.closest && e.target.closest('[data-ofsign]'))) closeCard(); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCard(); });

  /* ---------- 8b. Publish view: a "Sand inside" tab in the PLC Tag Monitor pop-up ---------- */
  var origPm = window.pmMntMount;
  if (false && typeof origPm === 'function') { /* 8 Dec: 'Sand inside' tab removed from the machine pop-up on request */
    window.pmMntMount = pmMntMount = function (ov, scope) {
      var r = origPm.apply(this, arguments);
      try {
        if (!FL.on) return r;
        var b = typeof dmBlock === 'function' ? dmBlock(scope.equipment_id || scope.plc_id || scope.scada_id) : null;
        if (!b || !FL.viewOf[b.id]) return r;
        var tabs = ov.querySelector('.pm-tabs');
        if (!tabs) { var head = ov.querySelector('.pm-head'); if (!head) return r; head.insertAdjacentHTML('afterend', '<div class="pm-tabs"><button data-pmt="live" class="on">Live data</button></div>'); tabs = ov.querySelector('.pm-tabs'); }
        var btn = document.createElement('button'); btn.dataset.ofpm = '1'; btn.textContent = 'Sand inside';
        var live = tabs.querySelector('[data-pmt="live"]'); tabs.insertBefore(btn, live ? live.nextSibling : null);
        var pane = document.createElement('div'); pane.className = 'pm-sand'; pane.hidden = true; tabs.insertAdjacentElement('afterend', pane);
        var parts = ['.pm-bar', '.pm-msg', '.pm-scroll', '#pmMnt'].map(function (q) { return ov.querySelector(q); });
        var draw = function () { pane.innerHTML = '<div class="pm-sand-in">' + insideHtml(b, { readOnly: true }) + '</div>'; };
        var show = function (on) {
          FL.pmTab = on; btn.classList.toggle('on', on); pane.hidden = !on;
          if (on) { tabs.querySelectorAll('[data-pmt]').forEach(function (x) { x.classList.remove('on'); }); parts.forEach(function (el) { if (el) { if (el.id === 'pmMnt') el.hidden = true; else el.classList.add('pm-hide'); } }); draw(); }
        };
        btn.onclick = function () { show(true); };
        tabs.querySelectorAll('[data-pmt]').forEach(function (x) { x.addEventListener('click', function () { show(false); if (x.dataset.pmt === 'live') parts.forEach(function (el) { if (el && el.id !== 'pmMnt') el.classList.remove('pm-hide'); }); }); });
        var tick = setInterval(function () { if (!document.body.contains(pane)) return clearInterval(tick); if (!pane.hidden) draw(); }, 5000);
        if (FL.pmTab) show(true);
      } catch (e) { console.warn('MyOrbix Flow tag monitor', e); }
      return r;
    };
  }

  /* ---------- 8c. Publish view: donut sign on key machines (click -> Sand inside) ---------- */
  var SIGN_AS = { store: 1, shake: 1, line: 1, sink: 1 };
  function arcs(mix, r) { // donut segments as dashed circles, largest first, from 12 o'clock
    var C = 2 * Math.PI * r, a = 0, o = '';
    Object.keys(mix).sort(function (x, y) { return mix[y] - mix[x]; }).forEach(function (k) {
      var L = C * mix[k] / 100; if (L < 0.3) { a += L; return; }
      o += '<circle r="' + r + '" fill="none" stroke="' + colOf(k) + '" stroke-width="7" stroke-dasharray="' + L.toFixed(2) + ' ' + (C - L).toFixed(2) + '" stroke-dashoffset="' + (-a).toFixed(2) + '" transform="rotate(-90)"/>'; a += L;
    });
    return o;
  }
  function drawSigns() {
    var vp = document.getElementById('vp'); if (!vp) return;
    var L = document.getElementById('Lsand'); if (!L) { L = document.createElementNS('http://www.w3.org/2000/svg', 'g'); L.id = 'Lsand'; var m = document.getElementById('Lmass'); vp.insertBefore(L, m ? m.nextSibling : null); }
    // v24.1: no sign on the machines — click the machine itself; its Tag Monitor has the 'Sand inside' tab
    var show = false;
    if (!show) { L.innerHTML = ''; return; }
    var h = '', CF = { high: '#2e7d32', medium: '#c98a1a', low: '#c0392b' };
    DOC.blocks.forEach(function (b) {
      var v = FL.viewOf[b.id]; if (!v || !SIGN_AS[v.as]) return;
      var r = viewFor(b.id); if (!r) return;
      var f = flowProps(b), d = dims(b), x = (v.as === 'line' || v.as === 'shake' ? b.x + 20 : b.x + d.W - 20) + (f.signDx || 0), y = b.y + 20 + (f.signDy || 0);
      var name = r.line ? (r.current || 'Idle') : (r.qty >= 1 ? r.dominant : 'Empty'), pct = r.line ? null : (r.qty >= 1 ? Math.round(r.dominantPct) : null);
      var mix = r.line ? (r.current ? (function () { var o = {}; o[r.current] = 100; return o; })() : {}) : (r.mix || {});
      if (name && name.length > 12) name = name.slice(0, 11) + '…';
      var tip = b.name + ': ' + (r.line ? 'moulding ' + (r.current || 'nothing') : Object.keys(r.mix || {}).sort(function (a, c) { return r.mix[c] - r.mix[a]; }).slice(0, 3).map(function (k) { return k + ' ' + Math.round(r.mix[k]) + '%'; }).join(', ')) + ' · confidence ' + (r.confidence || 'high');
      // small blinking sign, no % (v24.1) — click shows the component-wise layers
      h += '<g class="ofx-sign" data-ofsign="' + b.id + '" transform="translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ')" style="cursor:pointer"><title>' + esc(tip) + ' — click for component layers</title>' +
        '<circle r="16" fill="transparent"/>' +
        '<g class="ofx-ring"><circle r="11" fill="#fff" stroke="' + CF[r.confidence || 'high'] + '" stroke-width="1.6"' + (r.confidence === 'low' ? ' stroke-dasharray="3 2.5"' : '') + '/>' +
        '<circle r="7.5" fill="none" stroke="#e6e8eb" stroke-width="4"/>' + arcs(mix, 7.5).replace(/stroke-width="7"/g, 'stroke-width="4"') +
        (r.line ? '<path d="M-1.6 -2.6 L2.8 0 L-1.6 2.6 Z" fill="#111"/>' : '') + '</g>' +
        '<text y="22" text-anchor="middle" font-size="8.5" font-weight="700" fill="#111" stroke="#fff" stroke-width="2.5" paint-order="stroke" font-family="Inter,sans-serif">' + esc(name || '') + '</text></g>';
    });
    L.innerHTML = h;
  }
  FL.drawSigns = drawSigns;
  var SDOWN = null;
  document.addEventListener('pointerdown', function (e) { var g = e.target.closest && e.target.closest('[data-ofsign]'); SDOWN = g ? { id: g.dataset.ofsign, x: e.clientX, y: e.clientY } : null; if (g) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('pointerup', function (e) {
    var d = SDOWN; SDOWN = null; if (!d || Math.abs(e.clientX - d.x) > 6 || Math.abs(e.clientY - d.y) > 6) return;
    e.stopPropagation(); var b = B(d.id); if (!b) return;
    var c = document.getElementById('ofxCard'); if (c && c.dataset.b === b.id) { closeCard(); return; } // second click closes
    openCard(b, e.clientX, e.clientY);
  }, true);

  /* ---------- 9. Traceability: where is this component's sand now? ---------- */
  var origTr = window.trResultsHtml;
  if (typeof origTr === 'function') {
    window.trResultsHtml = trResultsHtml = function (R) {
      var h = origTr.apply(this, arguments);
      try {
        if (!FL.on || !FL.eng || !R || !R.q || !R.q.comp) return h;
        var name = typeof compLabel === 'function' ? compLabel(R.q.comp) : R.q.comp, rows = [];
        DOC.blocks.forEach(function (b) {
          var v = FL.viewOf[b.id]; if (!v || v.as === 'junction' || v.as === 'merge' || v.as === 'sink') return;
          var r = viewFor(b.id); if (!r || !r.qty) return;
          var share = r.line ? (r.current === name || r.current === R.q.comp ? 100 : 0) : ((r.mix[name] || r.mix[R.q.comp] || 0));
          if (share < 0.5) return; rows.push({ b: b, share: share, kg: r.line ? 0 : r.qty * share / 100, conf: r.confidence });
        });
        rows.sort(function (a, c) { return c.kg - a.kg; });
        h += '<section class="tr-card" style="margin-top:12px"><h4>Where is its sand now? <span class="note">· ' + (FL.mode === 'replay' ? 'at the replay time' : 'simulated, now') + '</span></h4>' +
          (rows.length ? '<table class="tbl" style="width:100%"><thead><tr><th>Equipment</th><th>Share of the sand inside</th><th>Sand</th><th>Confidence</th></tr></thead><tbody>' + rows.map(function (x) {
            return '<tr><td>' + esc(x.b.name) + '</td><td>' + (x.share < 1 ? '<1' : Math.round(x.share)) + '%</td><td>' + (x.kg ? fmtT(x.kg) : 'moulding now') + '</td><td>' + esc(x.conf) + '</td></tr>';
          }).join('') + '</tbody></table>' : '<p class="note">None of its sand is inside the traced equipment now.</p>') + '</section>';
      } catch (e) { console.warn('MyOrbix Flow trace', e); }
      return h;
    };
  }

  /* ---------- 10. Sand flow check (Simulate ribbon) ---------- */
  function openCheck() {
    FL.refresh();
    var labels = { ok: 'OK', as: 'Assumed', warn: 'Check', bad: 'Missing' };
    var rows = FL.check.slice().sort(function (a, c) { var o = { bad: 0, warn: 1, as: 2, ok: 3 }; return o[a.lvl] - o[c.lvl]; });
    var n = { ok: 0, as: 0, warn: 0, bad: 0 }; rows.forEach(function (c) { n[c.lvl]++; });
    var d = document.createElement('div'); d.id = 'ofxChk';
    d.innerHTML = '<div role="dialog" aria-label="Sand flow check"><div style="display:flex;align-items:center;gap:12px;margin-bottom:10px"><div style="flex:1"><b style="font-size:17px">Sand flow check</b><div class="note">MyOrbix Engine reads this loop and the production booking' + (BK ? ' (plant data: ' + BK.runs.length + ' runs, ' + BK.cycles.length + ' mixer cycles)' : '') + '. ' + n.ok + ' OK · ' + n.as + ' assumed · ' + n.warn + ' to check · ' + n.bad + ' missing</div></div>' +
      (BK ? '<label style="display:flex;gap:6px;align-items:center;font-weight:600">Plant data at <input type="datetime-local" id="ofxAt" value="' + localIso(FL.at) + '" min="' + localIso(FL.bkFirst) + '" max="' + localIso(FL.bkLast) + '"></label>' : '') + '<input type="checkbox" id="ofxSg" hidden><label style="display:flex;gap:6px;align-items:center;font-weight:600"><input type="checkbox" id="ofxOn"' + (FL.on ? ' checked' : '') + '> MyOrbix Engine on</label><button class="sb" id="ofxX">Close</button></div>' +
      '<table><thead><tr><th>Equipment</th><th>Role in the sand flow</th><th>Value</th><th>Status</th><th>What to do</th></tr></thead><tbody>' +
      rows.map(function (c) { return '<tr><td>' + (c.ref ? '<a href="#" data-ofgo="' + esc(c.ref) + '">' + esc(c.who) + '</a>' : esc(c.who)) + '</td><td>' + esc(c.role) + '</td><td>' + esc(c.val) + '</td><td><span class="ofx-st ' + c.lvl + '">' + labels[c.lvl] + '</span></td><td class="note">' + esc(c.how || (c.lvl === 'as' ? 'Set the real value in the equipment\'s Sand tab.' : '')) + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
    document.body.appendChild(d);
    var close = function () { d.remove(); };
    d.onclick = function (e) { if (e.target === d) close(); };
    d.querySelector('#ofxX').onclick = close;
    d.querySelector('#ofxOn').onchange = function (e) { FL.on = e.target.checked; savePrefs(); FL.refresh(); drawSigns(); if (typeof mbOverlay === 'function') mbOverlay(); if (typeof renderProps === 'function') renderProps(); };
    var at = d.querySelector('#ofxAt'); if (at) at.onchange = function () { var v = Date.parse(at.value); if (isFinite(v)) { FL.bkAt = v; d.remove(); openCheck(); if (typeof mbOverlay === 'function') mbOverlay(); drawSigns(); } };
    d.querySelector('#ofxSg').onchange = function (e) { FL.signs = e.target.checked; savePrefs(); drawSigns(); };
    d.querySelectorAll('[data-ofgo]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); close(); var b = B(a.dataset.ofgo); if (b && typeof select === 'function') { select({ t: 'b', id: b.id }); if (typeof center === 'function') center(b); FL.tab = true; renderProps(); } }; });
  }
  function localIso(ms) { var d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
  FL.openCheck = openCheck;
  function addRibbon() {
    var t = document.getElementById('bMB') || document.getElementById('bTons'); if (!t || document.getElementById('bFlow')) return;
    var b = t.cloneNode(true); b.id = 'bFlow'; b.removeAttribute('data-tgl'); b.classList.remove('on'); b.onclick = null; b.title = 'MyOrbix Engine: Sand flow check — what is inside every piece of equipment';
    var lab = Array.prototype.find.call(b.querySelectorAll('*'), function (x) { return /Sand balance/.test(x.textContent) && !x.children.length; }) || b;
    if (lab === b) b.innerHTML = b.innerHTML.replace(/Sand balance/, 'Sand flow'); else lab.textContent = 'Sand flow';
    b.onclick = openCheck; t.parentNode.insertBefore(b, t.nextSibling);
  }

  /* ---------- 11. start, then keep up every minute ---------- */
  function start() { addRibbon(); FL.refresh(); if (typeof mbOverlay === 'function') mbOverlay(); drawSigns(); }
  if (document.readyState === 'complete') setTimeout(start, 300); else window.addEventListener('load', function () { setTimeout(start, 300); });
  var SIG = ''; setInterval(function () { try { drawSigns(); var sig = DOC && DOC.name + DOC.blocks.length + ':' + DOC.streams.length; if (sig !== SIG) { SIG = sig; FL.refresh(); if (PREF.mbOverlay) mbOverlay(); return; } var rpNow = (typeof RP !== 'undefined' && RP && RP.T) ? RP.T : null; if (rpNow && Math.abs(rpNow - (FL.at || 0)) > MIN) { FL.refresh(); if (PREF.mbOverlay) mbOverlay(); return; } if (!rpNow) { if (FL.mode === 'replay') FL.refresh(); else stepNow(); if (PREF.mbOverlay) mbOverlay(); } } catch (e) {} }, 2000);
})();
