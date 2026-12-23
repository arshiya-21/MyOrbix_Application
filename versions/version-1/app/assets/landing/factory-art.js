/* Coloured equipment pictures for the industry process sheets, in the style of the MyOrbix app's plant renders
   (steel-blue bodies, grey frames, navy motors, orange for heat). Each picture is drawn on a 120 x 80 canvas, floor at y 76.
   Loaded after factory-data.js; replaces the line-drawing glyphs of the same name. */
(function () {
  var F = window.ORBIX_FACTORY; if (!F || !F.glyphs) return;
  /* Shared 3D shading, defined once in the page: metal gradients, drum highlight, molten glow and a soft floor shadow */
  if (!document.getElementById('oxm-defs')) {
    var d = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); d.setAttribute('id', 'oxm-defs'); d.setAttribute('width', '0'); d.setAttribute('height', '0');
    d.setAttribute('aria-hidden', 'true'); d.style.position = 'absolute';
    d.innerHTML = '<defs>' +
      '<linearGradient id="oxm-b1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#DCE9F2"/><stop offset=".45" stop-color="#A9C6DA"/><stop offset="1" stop-color="#6F93AE"/></linearGradient>' +
      '<linearGradient id="oxm-b3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#86A9C4"/><stop offset="1" stop-color="#46698A"/></linearGradient>' +
      '<linearGradient id="oxm-b2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3F8FB"/><stop offset="1" stop-color="#B9CFDF"/></linearGradient>' +
      '<linearGradient id="oxm-g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#EEF2F5"/><stop offset=".5" stop-color="#C6CFD6"/><stop offset="1" stop-color="#8F9BA5"/></linearGradient>' +
      '<linearGradient id="oxm-g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9AA6AF"/><stop offset="1" stop-color="#5F6B75"/></linearGradient>' +
      '<linearGradient id="oxm-n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4C6E92"/><stop offset="1" stop-color="#22384F"/></linearGradient>' +
      '<linearGradient id="oxm-w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE4EA"/></linearGradient>' +
      '<linearGradient id="oxm-gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4F7596"/><stop offset=".5" stop-color="#2B4660"/><stop offset="1" stop-color="#1C2F42"/></linearGradient>' +
      '<linearGradient id="oxm-hot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE08A"/><stop offset=".5" stop-color="#F7A43A"/><stop offset="1" stop-color="#E0642A"/></linearGradient>' +
      '<linearGradient id="oxm-orange" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB45C"/><stop offset="1" stop-color="#D9701F"/></linearGradient>' +
      '<linearGradient id="oxm-br" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#DDB688"/><stop offset="1" stop-color="#9C7443"/></linearGradient>' +
      '<linearGradient id="oxm-dk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6B7077"/><stop offset="1" stop-color="#2E3237"/></linearGradient>' +
      '<linearGradient id="oxm-rust" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9805A"/><stop offset="1" stop-color="#9E4428"/></linearGradient>' +
      '<radialGradient id="oxm-glow"><stop offset="0" stop-color="#FFD35C" stop-opacity=".9"/><stop offset="1" stop-color="#F39A2D" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="oxm-shadow"><stop offset="0" stop-color="#2E3A12" stop-opacity=".28"/><stop offset="1" stop-color="#2E3A12" stop-opacity="0"/></radialGradient>' +
      '</defs>';
    (document.body || document.documentElement).appendChild(d);
  }
  var O = '#4A5866', B1 = 'url(#oxm-b1)', B2 = 'url(#oxm-b2)', B3 = 'url(#oxm-b3)', N = 'url(#oxm-n)', G1 = 'url(#oxm-g1)', G2 = 'url(#oxm-g2)',
    HOT = 'url(#oxm-orange)', HOT2 = '#FFE08A', RED = '#E5603A', W = 'url(#oxm-w)', GL = 'url(#oxm-gl)', OK = '#7FB33A', BR = 'url(#oxm-br)';

  function R(x, y, w, h, f, rx) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (rx == null ? 1.5 : rx) + '" fill="' + f + '" stroke="' + O + '" stroke-width=".8"/>' }
  function P(d, f, sw) { return '<path d="' + d + '" fill="' + (f || 'none') + '" stroke="' + O + '" stroke-width="' + (sw || 1.1) + '" stroke-linejoin="round" stroke-linecap="round"/>' }
  function C(cx, cy, r, f) { return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + f + '" stroke="' + O + '" stroke-width=".8"/>' }
  function L(d, c, w) { return '<path d="' + d + '" fill="none" stroke="' + (c || O) + '" stroke-width="' + (w || 1) + '" stroke-linecap="round"/>' }
  function A_(cls, inner, ox, oy) { return '<g class="oxm-' + cls + '"' + (ox != null ? ' style="transform-origin:' + ox + 'px ' + oy + 'px"' : '') + '>' + inner + '</g>' }
  function floor(x1, x2) { x1 = x1 == null ? 6 : x1; x2 = x2 == null ? 114 : x2; return '<ellipse cx="' + (x1 + x2) / 2 + '" cy="75" rx="' + (x2 - x1) / 2 + '" ry="4.5" fill="url(#oxm-shadow)"/>' }
  function legs(xs, y1) { return xs.map(function (x) { return R(x, y1, 3, 74 - y1, G2, .5) }).join('') }
  function motor(x, y, w, h) { w = w || 16; h = h || 10; var f = ''; for (var i = 3; i < w - 2; i += 3) f += 'M' + (x + i) + ' ' + (y + 2) + 'V' + (y + h - 2);
    return R(x, y, w, h, N, 2) + L(f, '#5C7C9C', .8) }
  function panel(x, y, w, h) { w = w || 12; h = h || 18; return R(x, y, w, h, W) + R(x + 2, y + 2, w - 4, 6, GL, .8) + A_('blink', C(x + 3.5, y + h - 4, 1.3, OK)) + C(x + 8, y + h - 4, 1.3, RED) }
  function belt(x1, x2, y) { var r = ''; for (var x = x1 + 4; x < x2 - 2; x += 8) r += C(x, y + 3, 1.6, G1);
    return R(x1, y, x2 - x1, 6, G2, 3) + r + '<path class="oxm-belt" d="M' + (x1 + 3) + ' ' + (y + 1.4) + 'H' + (x2 - 3) + '" stroke="#D9E0E5" stroke-width="1.1" stroke-dasharray="3 5" fill="none"/>' }
  function glow(x, y, w, h) { return A_('pulse', '<ellipse cx="' + (x + w / 2) + '" cy="' + (y + h / 2) + '" rx="' + w * .7 + '" ry="' + (h + 8) + '" fill="url(#oxm-glow)"/>') + R(x, y, w, h, HOT, 1) + R(x + 2, y + 1, w - 4, Math.max(1, h / 2 - 1), HOT2, .5) }
  function sparks(x, y) { return A_('flicker', L('M' + x + ' ' + y + 'l4 -3M' + x + ' ' + y + 'l5 1M' + x + ' ' + y + 'l2 4', HOT, 1.3)) }

  var A = {
    rack: floor() + R(14, 10, 4, 64, G2, .5) + R(60, 10, 4, 64, G2, .5) + R(102, 10, 4, 64, G2, .5) +
      [26, 46, 66].map(function (y) { return R(12, y, 96, 4, HOT, .5) }).join('') +
      R(20, 14, 14, 12, BR) + R(36, 16, 14, 10, B1) + R(68, 14, 16, 12, BR) + R(86, 18, 12, 8, B2) +
      R(20, 36, 16, 10, B1) + R(40, 34, 14, 12, BR) + R(68, 36, 20, 10, B3) + R(22, 56, 30, 10, BR) + R(70, 54, 26, 12, B1),
    press: floor() + R(22, 6, 76, 12, B3, 2) + motor(46, 0, 22, 7) + R(26, 18, 10, 56, B1) + R(84, 18, 10, 56, B1) +
      A_('ram', R(36, 30, 48, 12, G1) + L('M60 18V30', O, 3)) + R(36, 52, 48, 8, G2) + R(32, 60, 56, 14, B3) + panel(100, 40, 12, 20) +
      L('M44 46h32', HOT, 2),
    cnc: floor() + R(10, 14, 82, 60, W, 3) + R(10, 14, 82, 8, B3, 3) + R(18, 28, 44, 32, GL, 2) + R(22, 32, 36, 24, '#4D6F8C', 1) +
      C(40, 44, 5, G1) + A_('spin', L('M40 40v8M36 44h8', G2, 1.6), 40, 44) + L('M40 32v7', G1, 2) + R(66, 28, 20, 30, B1) + R(69, 31, 14, 9, '#BFE3A6', 1) +
      [0, 1, 2].map(function (i) { return C(71 + i * 5, 46, 1.8, i == 2 ? RED : G2) }).join('') + R(94, 36, 18, 38, B1) + L('M10 66h82', O, 1),
    robot: floor() + R(20, 64, 26, 10, G2, 2) + R(26, 56, 14, 9, HOT, 2) + P('M33 58 L48 30', 'none', 7).replace('fill="none"', 'fill="none"') +
      A_('sway', L('M33 58L48 30', HOT, 6) + C(48, 30, 5, HOT) + L('M48 30L76 24', HOT, 5) + C(76, 24, 4, G1) + L('M76 24L84 38', G2, 3), 33, 58) +
      C(33, 58, 4, G1) + sparks(85, 42) + R(84, 52, 30, 8, B3) + R(88, 46, 22, 7, G1) + L('M20 64h26', O, 1),
    oven: floor() + legs([16, 100], 56) + R(10, 22, 100, 34, B1, 3) + R(10, 22, 100, 8, B3, 3) + R(30, 4, 8, 18, G1) + R(80, 8, 8, 14, G1) +
      R(4, 52, 112, 6, G2, 3) + R(16, 36, 18, 12, GL, 1) + R(86, 36, 18, 12, GL, 1) + L('M40 42h40', HOT, 2) + L('M44 47h32', HOT2, 1.5) + panel(50, 32, 18, 16),
    assembly: floor() + belt(4, 116, 60) + P('M22 58 L26 46 L38 42 L60 42 L70 48 L90 50 L94 58 Z', B1) + R(40, 44, 16, 6, GL, 1) + C(32, 58, 4, GL) + C(84, 58, 4, GL) +
      R(14, 6, 92, 6, G2, 1) + L('M46 12v14', O, 2) + R(42, 26, 8, 6, HOT, 1) + L('M80 12v18', O, 2) + R(76, 30, 8, 6, HOT, 1) + sparks(84, 40),
    lab: floor() + legs([16, 98], 50) + R(10, 46, 98, 6, G1, 1) + R(18, 14, 40, 28, N, 2) + R(21, 17, 34, 20, W, 1) +
      '<path class="oxm-draw" d="M24 32l6 -6 5 3 6 -8 5 4 6 -7" fill="none" stroke="' + OK + '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" pathLength="100"/>' + R(34, 42, 8, 4, G2, .5) + R(66, 26, 14, 20, B1) + P('M68 26 L73 14 L78 26', B2) +
      C(73, 36, 3, W) + R(84, 30, 18, 16, W) + L('M88 36h10M88 40h7', GL, 1),
    truck: floor() + R(8, 22, 66, 40, W, 2) + L('M24 22v40M40 22v40M56 22v40', G1, 1) + R(74, 34, 30, 28, B3, 3) + R(80, 38, 16, 10, GL, 1) +
      R(104, 52, 8, 10, G2, 1) + C(24, 64, 7, GL) + C(24, 64, 3, G1) + A_('spin', L('M24 59v10M19 64h10', G2, 1), 24, 64) + C(56, 64, 7, GL) + C(56, 64, 3, G1) + A_('spin', L('M56 59v10M51 64h10', G2, 1), 56, 64) + C(92, 64, 7, GL) + C(92, 64, 3, G1) + A_('spin', L('M92 59v10M87 64h10', G2, 1), 92, 64),
    silo: floor() + [22, 62].map(function (x) { return legs([x + 3, x + 29], 54) + P('M' + x + ' 12 Q' + (x + 18) + ' 2 ' + (x + 36) + ' 12 V46 L' + (x + 22) + ' 58 H' + (x + 14) + ' L' + x + ' 46 Z', B1) +
      L('M' + x + ' 24h36M' + x + ' 36h36', B3, 1) + R(x + 14, 58, 8, 6, G2, 1) }).join('') + R(56, 4, 4, 70, G1, .5),
    mixer: floor() + legs([30, 90], 56) + P('M18 40 Q18 30 28 30 H92 Q102 30 102 40 V56 H18 Z', B1) + R(14, 26, 92, 6, B3, 2) + R(50, 8, 20, 18, G1) + P('M50 8 L56 2 H64 L70 8', B2) +
      motor(82, 14, 18, 10) + L('M60 32v12', O, 2) + A_('paddle', L('M46 44h28', N, 2.4), 60, 44) + R(30, 46, 60, 4, '#6D5A44', 1) + R(98, 48, 10, 8, G2, 1),
    coreShooter: floor() + R(16, 8, 10, 66, B3) + R(94, 8, 10, 66, B3) + R(16, 6, 88, 8, B3, 2) + P('M44 14 H76 L70 30 H50 Z', '#C8B27A') +
      R(40, 30, 40, 8, G1) + R(36, 46, 48, 16, BR) + L('M60 46v16M36 54h48', '#6D5A44', 1) + R(30, 62, 60, 12, G2) + panel(104, 40, 10, 18),
    mould: floor() + belt(4, 116, 62) + [10, 32, 54, 76, 98].map(function (x) { return R(x, 50, 18, 12, 'url(#oxm-dk)', 1) + L('M' + (x + 2) + ' 56h14', '#8B9098', 1) }).join('') +
      R(28, 4, 8, 46, B3) + R(84, 4, 8, 46, B3) + R(28, 4, 64, 8, B3, 2) + R(44, 16, 32, 22, B1) + R(50, 38, 20, 8, G1) + motor(52, 6, 16, 6),
    furnace: floor() + R(76, 50, 30, 24, G1) + panel(88, 52, 14, 18) + P('M18 18 H70 V66 Q70 72 64 72 H24 Q18 72 18 66 Z', B1) +
      [26, 34, 42, 50, 58].map(function (y) { return R(18, y, 52, 3, '#C9773C', .5) }).join('') + R(14, 14, 60, 6, B3, 2) +
      P('M22 14 Q44 2 66 14 Z', HOT) + A_('pulse', P('M30 14 Q44 7 58 14 Z', HOT2, .6)) + A_('rise', L('M36 8q3 -3 0 -5M48 7q3 -3 0 -5M60 8q3 -3 0 -5', '#C9D2D8', 1.4)) + legs([24, 60], 72),
    ladle: floor() + R(10, 4, 100, 5, G2, 1) + L('M40 9v10M80 9v10', O, 1.5) + P('M36 19 H84 L80 46 Q60 52 40 46 Z', 'url(#oxm-rust)') + R(34, 17, 52, 5, G1, 1) +
      R(42, 22, 36, 4, HOT, 1) + P('M80 30 Q92 34 90 52', 'none', 1.2) + L('M86 38 Q91 46 89 58', HOT, 3) + '<path class="oxm-flow" d="M86 38 Q91 46 89 58" fill="none" stroke="' + HOT2 + '" stroke-width="1.6" stroke-dasharray="3 4" stroke-linecap="round"/>' +
      belt(6, 114, 66) + [12, 34, 76, 98].map(function (x) { return R(x, 58, 18, 8, 'url(#oxm-dk)', 1) }).join(''),
    magnet: floor() + R(6, 6, 108, 6, HOT, 1) + R(42, 12, 16, 8, G2, 1) + A_('lift', L('M50 20v14', O, 1.5) + P('M38 34 H62 V40 Q50 46 38 40 Z', N) + L('M42 38h16', '#5C7C9C', 1)) +
      P('M20 74 L28 60 L36 64 L46 54 L56 62 L66 52 L78 62 L88 56 L100 74 Z', 'url(#oxm-g2)') + L('M34 66l6 -3M58 64l8 2M78 66l5 -4M48 70l6 -2', '#5E5E5E', 1.2),
    caster: floor() + R(20, 8, 40, 14, 'url(#oxm-rust)', 2) + R(22, 10, 36, 4, HOT, 1) + L('M40 22v8', HOT, 2.5) + R(34, 28, 12, 10, G1) +
      P('M38 38 Q40 64 72 66 H112', 'none', 1) + L('M40 40 Q42 62 72 64 H110', HOT, 6) + '<path class="oxm-flow" d="M40 40 Q42 62 72 64 H110" fill="none" stroke="' + HOT2 + '" stroke-width="2" stroke-dasharray="4 6" stroke-linecap="round"/>' +
      [[48, 50], [56, 58], [66, 62], [80, 62], [94, 62]].map(function (p) { return C(p[0], p[1] - 4, 3, G1) + C(p[0] + 3, p[1] + 6, 3, G1) }).join(''),
    rolling: floor() + [24, 60].map(function (x) { return R(x, 10, 6, 64, B3) + R(x + 26, 10, 6, 64, B3) + R(x, 8, 32, 6, B3, 1) + C(x + 16, 30, 9, G1) + C(x + 16, 30, 4, G2) +
      C(x + 16, 52, 9, G1) + C(x + 16, 52, 4, G2) }).join('') + L('M4 41H116', HOT, 4) + '<path class="oxm-flow" d="M4 41H116" fill="none" stroke="' + HOT2 + '" stroke-width="1.6" stroke-dasharray="5 6"/>' + motor(98, 60, 16, 12),
    coil: floor() + R(30, 64, 60, 10, G2, 2) + C(60, 40, 26, G1) + C(60, 40, 20, '#D6DDE2') + C(60, 40, 13, G1) + C(60, 40, 8, W) +
      A_('spin', L('M60 14a26 26 0 0 1 0 52', '#9AA6AF', 1.4) + L('M60 27v-6', '#8E9AA4', 1.6), 60, 40) + R(54, 62, 12, 4, G2, 1),
    extruder: floor() + legs([22, 96], 50) + R(12, 38, 92, 12, B1, 6) + L('M30 38v12M50 38v12M70 38v12', B3, 1.4) + P('M66 20 H88 L82 38 H72 Z', B2) +
      motor(4, 34, 12, 20) + R(104, 36, 8, 16, G2, 1) + L('M112 44h6', '#3C3F44', 4) + panel(26, 54, 16, 16),
    tyre: floor() + R(26, 64, 68, 10, G2, 2) + C(60, 38, 28, 'url(#oxm-dk)') + C(60, 38, 17, '#4A4D52') + C(60, 38, 11, G1) + C(60, 38, 4, G2) +
      A_('spin', L('M60 10v6M60 60v6M32 38h6M82 38h6M40 18l4 4M76 54l4 4M80 18l-4 4M44 54l-4 4', '#6C7077', 2) + L('M60 27v-6M60 49v6', G2, 2), 60, 38),
    camera: floor() + belt(4, 116, 64) + R(30, 54, 18, 10, B1, 1) + R(70, 54, 18, 10, B1, 1) + R(56, 6, 4, 18, G2, .5) + R(20, 4, 76, 4, G2, 1) +
      R(48, 22, 22, 12, N, 2) + C(59, 34, 4, GL) + A_('scan', P('M52 38 L40 64 H78 L66 38 Z', 'rgba(139,171,42,.3)', .6)) + C(66, 26, 1.4, OK),
    crusher: floor() + legs([28, 88], 54) + P('M18 6 H102 L82 34 H38 Z', B1) + P('M30 8 L40 2 L52 6 L64 1 L76 6 L90 3 L96 8 Z', 'url(#oxm-g2)') +
      R(36, 34, 48, 20, B3) + A_('shake', L('M48 34 L58 52 M72 34 L62 52', G1, 2.5)) + C(98, 44, 10, G1) + C(98, 44, 3, G2) + P('M48 58 L60 70 L72 58 Z', 'url(#oxm-g2)'),
    mill: floor() + R(14, 56, 10, 18, G2) + R(94, 56, 10, 18, G2) + R(18, 24, 82, 34, B1, 14) + A_('roll', L('M36 24v34M56 24v34M76 24v34', B3, 1.2)) +
      C(86, 41, 15, 'none') + R(96, 62, 18, 12, N, 2) + R(6, 34, 12, 12, G1, 2),
    cyclone: floor() + R(54, 4, 12, 70, G1, 1) + [[30, 8], [76, 22], [30, 38]].map(function (p) { var x = p[0], y = p[1];
      return P('M' + x + ' ' + y + ' H' + (x + 18) + ' V' + (y + 12) + ' L' + (x + 12) + ' ' + (y + 26) + ' H' + (x + 6) + ' L' + x + ' ' + (y + 12) + ' Z', B1) + L('M' + (x + 18) + ' ' + (y + 6) + 'H54', O, 1.6) }).join('') +
      R(24, 62, 72, 12, B3, 2),
    kiln: floor() + P('M8 34 L104 18 L108 32 L12 48 Z', 'url(#oxm-rust)') + L('M10 41 L106 25', '#E7A27A', 1) + [[30, 44], [62, 39], [92, 34]].map(function (p) { return R(p[0] - 5, p[1] - 3, 10, 6, G1, 1) + R(p[0] - 3, p[1] + 3, 6, 74 - p[1] - 3, G2, .5) }).join('') +
      A_('flicker', P('M2 36 Q-2 42 6 46 L12 44 Z', HOT), 10, 42) + R(104, 6, 12, 30, G1, 1) + motor(70, 48, 14, 9),
    cooler: floor() + R(10, 20, 100, 36, B1, 3) + R(10, 20, 100, 7, B3, 3) + glow(16, 34, 50, 6) + R(66, 34, 38, 6, 'url(#oxm-g2)', 1) + legs([18, 98], 56) +
      [32, 56, 80].map(function (x) { return C(x, 65, 7, G1) + A_('spin', L('M' + (x - 4) + ' 65h8M' + x + ' 61v8', G2, 1.4), x, 65) }).join(''),
    carton: floor() + belt(4, 116, 62) + R(8, 46, 18, 16, BR, 1) + L('M8 51h18', '#9C7443', 1) + R(94, 46, 18, 16, BR, 1) + L('M94 51h18', '#9C7443', 1) +
      R(34, 14, 52, 48, B1, 3) + R(34, 14, 52, 8, B3, 3) + R(42, 28, 36, 18, GL, 1) + R(48, 34, 14, 12, BR, 1) + panel(72, 48, 12, 12),
    tank: floor() + legs([28, 52, 76], 64) + P('M24 14 Q54 2 84 14 V64 H24 Z', B1) + L('M24 30h60M24 46h60', B3, 1) + R(86, 10, 3, 54, G2, .5) + R(94, 10, 3, 54, G2, .5) +
      L('M86 18h11M86 26h11M86 34h11M86 42h11M86 50h11M86 58h11', G2, 1) + R(46, 4, 16, 4, G1, 1) + C(36, 54, 3, W),
    reactor: floor() + legs([30, 78], 60) + P('M24 22 H90 V52 Q90 66 57 66 Q24 66 24 52 Z', B1) + P('M20 30 H94 V48 H20 Z', 'rgba(95,135,166,.35)', .8) +
      R(22, 18, 70, 6, B3, 2) + motor(48, 2, 18, 12) + L('M57 14v40', O, 1.6) + A_('paddle', L('M47 54h20', N, 2.4), 57, 54) + R(96, 32, 14, 6, G1, 1) + R(4, 26, 16, 6, G1, 1),
    column: floor() + R(40, 2, 20, 72, B1, 8) + [12, 22, 32, 42, 52, 62].map(function (y) { return L('M42 ' + y + 'h16', B3, 1) }).join('') +
      R(70, 50, 30, 18, B2, 8) + L('M60 58h10', O, 1.6) + L('M60 8h26V22', O, 1.6) + R(78, 22, 16, 10, G1, 3) + R(14, 30, 26, 6, G1, 1) + legs([44, 54], 70),
    filler: floor() + belt(4, 116, 64) + [10, 24, 38, 52, 66, 80, 94].map(function (x, i) { return P('M' + x + ' 64 V54 Q' + x + ' 50 ' + (x + 3) + ' 48 V44 H' + (x + 7) + ' V48 Q' + (x + 10) + ' 50 ' + (x + 10) + ' 54 V64 Z', i < 4 ? '#F3F7FA' : '#E9F2DA', .9) }).join('') +
      R(22, 8, 76, 24, B1, 3) + R(22, 8, 76, 6, B3, 3) + [34, 48, 62, 76].map(function (x) { return R(x - 2, 32, 6, 8, G1, 1) }).join('') + panel(100, 30, 14, 18),
    gauge: floor() + R(30, 54, 60, 20, G2, 2) + C(60, 32, 26, W) + C(60, 32, 21, '#FFFFFF') + P('M42 46 A21 21 0 1 1 78 46', 'none', 1) +
      '<path d="M66 16 A21 21 0 0 1 78 46" fill="none" stroke="' + RED + '" stroke-width="3"/>' + '<path d="M42 46 A21 21 0 0 1 54 16" fill="none" stroke="' + OK + '" stroke-width="3"/>' +
      A_('needle', L('M60 32 L48 20', O, 2), 60, 32) + C(60, 32, 3, N),
    exchanger: floor() + legs([24, 88], 56) + R(10, 30, 96, 26, B1, 13) + L('M28 30v26M88 30v26', B3, 1.4) + L('M34 38h48M34 43h48M34 48h48', '#7FA3BE', 1) +
      R(36, 18, 8, 12, G1, 1) + R(72, 56, 8, 10, G1, 1) + R(104, 36, 12, 6, HOT, 1) + R(2, 42, 10, 6, B2, 1)
  };
  Object.keys(A).forEach(function (k) { F.glyphs[k] = A[k] });
})();
