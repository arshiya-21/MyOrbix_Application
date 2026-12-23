/* MyOrbix Flow Engine — foundry green-sand preset.
 * All foundry words live here; the engine stays general.
 *   lot = casting component, unit = mould (box), quantity = kg of sand,
 *   attributes: pouredKg (sand from poured moulds), metalKg (metal poured into the mould).
 */
(function (root) {
  'use strict';
  var F = root.OrbixFlow || (typeof require === 'function' ? require('../orbix-flow.js') : null);

  // production booking rows -> engine records
  // rows: [{line, component, start, end, moulds, unpoured, metalKgPerMould}] ; sandKgPerMould per line
  function records(rows, sandKgPerMould) {
    return rows.map(function (r) {
      var sand = (sandKgPerMould && sandKgPerMould[r.line]) || 300;
      return { source: r.line, lot: r.component, start: r.start, end: r.end, units: r.moulds, excluded: r.unpoured || 0,
        attrPerUnit: { pouredKg: sand, metalKg: r.metalKgPerMould || 0 }, attrIfExcluded: { pouredKg: 0, metalKg: 0 } };
    });
  }

  // the six reference layouts (lines, shakeouts, hoppers, mixers)
  function layout(n, p) {
    p = p || {};
    var dv = function (v, d) { return v == null ? d : v; }, box = dv(p.boxesOnLine, 90), belt = dv(p.beltMinutes, 5), spb = p.sandKgPerMould || 300, cool = p.coolerKg || 4500, hop = p.hopperKg || 60000, start = p.hopperStartKg != null ? p.hopperStartKg : 30000;
    var spec = { 1: [1, 'one', 1, 1], 2: [1, 'one', 1, 2], 3: [2, 'one', 1, 1], 4: [2, 'each', 2, 1], 5: [3, 'each', 2, 1], 6: [3, 'one', 3, 1] }[n];
    var lines = spec[0], each = spec[1] === 'each', hops = spec[2], mixers = spec[3], B = [], L = [], lineIds = [], i;
    var oldAttr = { pouredKg: 0.85, metalKg: 0.4 }; // per kg of earlier sand (assumed)
    for (i = 1; i <= lines; i++) {
      lineIds.push('L' + i);
      B.push({ id: 'L' + i, type: 'source', source: 'L' + i, unitQty: spb, label: 'Moulding line ' + i });
      B.push({ id: 'P' + i, type: 'path', unit: 'count', length: box, assumed: true, label: 'Pour to shakeout ' + i, startAttrPerUnit: { pouredKg: spb * 0.85, metalKg: spb * 0.4 } });
      L.push(['L' + i, 'P' + i]);
    }
    var nso = each ? lines : 1;
    for (i = 1; i <= nso; i++) { B.push({ id: 'SO' + i, type: 'merge', label: 'Shakeout ' + i }); B.push({ id: 'BT' + i, type: 'path', unit: 'time', length: belt, assumed: true, label: 'Return belt ' + i }); L.push(['SO' + i, 'BT' + i]); L.push(['BT' + i, 'CL']); }
    for (i = 1; i <= lines; i++) L.push(['P' + i, 'SO' + (each ? i : 1)]);
    B.push({ id: 'CL', type: 'store', mixing: 'mixed', capacity: cool, startQty: cool, startAttr: { pouredKg: cool * oldAttr.pouredKg, metalKg: cool * oldAttr.metalKg }, assumed: true, label: 'Cooler' });
    if (hops > 1) { B.push({ id: 'DV', type: 'split', signal: 'DV', label: 'Diverter' }); L.push(['CL', 'DV']); }
    for (i = 1; i <= hops; i++) { var s0 = start + (i - 1) * 4000; B.push({ id: 'H' + i, type: 'store', mixing: 'mixed', capacity: hop, startQty: s0, startAttr: { pouredKg: s0 * oldAttr.pouredKg, metalKg: s0 * oldAttr.metalKg }, label: 'Return hopper ' + i }); L.push([hops > 1 ? 'DV' : 'CL', 'H' + i]); }
    for (var m = 1; m <= mixers; m++) { B.push({ id: 'MX' + m, type: 'sink', consumers: lineIds, share: 1 / mixers, label: 'Mixer ' + m }); for (i = 1; i <= hops; i++) L.push(['H' + i, 'MX' + m]); }
    return { name: 'Foundry layout ' + n, unit: 'kg', unknownLot: 'Earlier sand', singleLotPct: 90, blocks: B, links: L };
  }

  // results -> foundry wording (heat-load limits when blended)
  function describe(r) {
    var poured = r.attrPerQty.pouredKg != null ? 100 * r.attrPerQty.pouredKg : null, metal = r.attrPerQty.metalKg != null ? 1000 * r.attrPerQty.metalKg : null;
    var limits = r.state === 'single' ? { kind: 'group', component: r.dominant } : r.state === 'blended' ? { kind: 'heat-load' } : null;
    return { pouredPct: poured, metalKgPerTonne: metal, limits: limits };
  }

  var preset = { records: records, layout: layout, describe: describe };
  if (F) F.presets.foundrySand = preset;
  if (typeof module === 'object' && module.exports) module.exports = preset;
})(typeof window !== 'undefined' ? window : this);
