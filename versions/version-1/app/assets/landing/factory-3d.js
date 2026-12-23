/* 3D equipment for the industry process line, drawn in code (no pictures): shaded metal bodies seen from above-front-right,
   a floor shadow under each machine, and moving parts (belts run, drums roll, mixers turn, presses stamp, robots swing,
   furnaces glow, ladles pour). Every machine sits on a 120 x 80 canvas with the floor at y 76, the same canvas as the
   flat glyphs in factory-data.js, so the process line can swap one for the other.
   Loaded after factory-data.js. Adds window.ORBIX_FACTORY.g3d = { glyphName: svgMarkup }. */
(function () {
  var F = window.ORBIX_FACTORY; if (!F) return;
  var KX = 0.55, KY = 0.38; /* depth direction: right and up */

  /* ---------- shared gradients and motion, defined once in the page ---------- */
  function grad(id, stops, x2, y2) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (x2 || 0) + '" y2="' + (y2 == null ? 1 : y2) + '">' +
      stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
  }
  var PAL = { /* face colours: top, front gradient (top to bottom), side */
    st: ['#EEF2F5', '#CDD5DC', '#A2AEB9', '#8592A0'],
    dk: ['#79838E', '#56606B', '#3E4650', '#30373F'],
    gr: ['#C6DE7A', '#96BC40', '#6E8F22', '#587419'],
    bl: ['#D3E1EE', '#9DB7CF', '#7393B2', '#5A7896'],
    or: ['#F7C07A', '#E5913A', '#C26E16', '#9C5710'],
    ye: ['#FBE08A', '#F2C94C', '#D9A520', '#B38613'],
    cb: ['#EBCB9A', '#D9AE6E', '#BC8F4F', '#9E7640'],
    wt: ['#FFFFFF', '#F1F4F6', '#D9E0E6', '#C2CBD3'],
    rd: ['#F7A39A', '#E2463A', '#B42A20', '#8C1F17'],
    cc: ['#ECEDE7', '#DADCD4', '#C4C7BD', '#AEB1A7'],
    ss: ['#FFFFFF', '#E3E8EC', '#B3BDC6', '#8E99A4']
  };
  if (!document.getElementById('m3-defs')) {
    var defs = '';
    Object.keys(PAL).forEach(function (k) {
      var p = PAL[k];
      defs += grad('m3-f-' + k, [[0, p[1]], [1, p[2]]]) +
        grad('m3-c-' + k, [[0, p[3]], [0.32, p[0]], [0.68, p[1]], [1, p[3]]], 1, 0) +   /* round body, lit from the left */
        grad('m3-h-' + k, [[0, p[0]], [0.4, p[1]], [1, p[3]]]);                           /* horizontal drum, lit from above */
    });
    defs += '<radialGradient id="m3-heat"><stop offset="0" stop-color="#FFF2B8"/><stop offset=".45" stop-color="#FFB347"/><stop offset="1" stop-color="#E0661B" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="m3-shadow"><stop offset="0" stop-color="#000" stop-opacity=".32"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="m3-melt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE38A"/><stop offset=".5" stop-color="#FF9B2F"/><stop offset="1" stop-color="#E0561B"/></linearGradient>' +
      '<linearGradient id="m3-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3B4652"/><stop offset="1" stop-color="#1B2128"/></linearGradient>' +
      '<linearGradient id="m3-ss" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7D8996"/><stop offset=".18" stop-color="#C9D1D8"/><stop offset=".3" stop-color="#FFFFFF"/><stop offset=".42" stop-color="#D5DCE2"/><stop offset=".75" stop-color="#A3AEB9"/><stop offset="1" stop-color="#6F7B88"/></linearGradient>' +
      '<radialGradient id="m3-tyre"><stop offset=".55" stop-color="#3A4047"/><stop offset=".8" stop-color="#22272C"/><stop offset="1" stop-color="#121518"/></radialGradient>' +
      '<radialGradient id="m3-rim" cx=".38" cy=".35"><stop offset="0" stop-color="#F4F7F9"/><stop offset=".6" stop-color="#B7C1CA"/><stop offset="1" stop-color="#6E7A86"/></radialGradient>' +
      '<linearGradient id="m3-chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F2F5F7"/><stop offset=".45" stop-color="#AEB9C3"/><stop offset=".55" stop-color="#8794A1"/><stop offset="1" stop-color="#C9D1D8"/></linearGradient>' +
      '<linearGradient id="m3-paint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB2A6"/><stop offset=".28" stop-color="#EC4C3E"/><stop offset=".72" stop-color="#BB2A1F"/><stop offset="1" stop-color="#851A13"/></linearGradient>' +
      '<linearGradient id="m3-cab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D7E3EE"/><stop offset=".3" stop-color="#8FB0CF"/><stop offset="1" stop-color="#4E7398"/></linearGradient>' +
      '<linearGradient id="m3-win" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5D7086"/><stop offset=".45" stop-color="#26303B"/><stop offset="1" stop-color="#141A21"/></linearGradient>';
    var holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.setAttribute('id', 'm3-defs'); holder.setAttribute('width', '0'); holder.setAttribute('height', '0');
    holder.setAttribute('aria-hidden', 'true'); holder.style.position = 'absolute';
    holder.innerHTML = '<defs>' + defs + '</defs>';
    (document.body || document.documentElement).appendChild(holder);
    var css = document.createElement('style'); css.id = 'm3-css';
    css.textContent =
      '.gl3 .m3-spin{transform-box:fill-box;transform-origin:50% 50%;animation:m3spin 2.6s linear infinite}' +
      '.gl3 .m3-spin.slow{animation-duration:7s}' +
      '.gl3 .m3-belt{animation:m3belt .8s linear infinite}' +
      '.gl3 .m3-pour{animation:m3belt .45s linear infinite}' +
      '.gl3 .m3-press{animation:m3press 2.4s ease-in-out infinite}' +
      '.gl3 .m3-bob{animation:m3bob 2.8s ease-in-out infinite}' +
      '.gl3 .m3-swing{transform-box:view-box;animation:m3swing 3.2s ease-in-out infinite alternate}' +
      '.gl3 .m3-glow{animation:m3glow 1.8s ease-in-out infinite}' +
      '.gl3 .m3-move{animation:m3move 3.6s linear infinite}' +
      '.gl3 .m3-roll{animation:m3roll 1.1s linear infinite}' +
      '.gl3 .m3-sweep{animation:m3sweep 2.6s ease-in-out infinite alternate}' +
      '.gl3 .m3-blink{animation:m3blink 1.4s steps(2,jump-none) infinite}' +
      '.gl3 .m3-draw{stroke-dasharray:60;animation:m3draw 3s ease-in-out infinite}' +
      '.gl3 .m3-shake{animation:m3shake .28s linear infinite}' +
      '@keyframes m3spin{to{transform:rotate(360deg)}}' +
      '@keyframes m3belt{to{stroke-dashoffset:-8}}' +
      '@keyframes m3press{0%,34%,86%,100%{transform:none}52%,66%{transform:translateY(var(--pd,6px))}}' +
      '@keyframes m3bob{0%,100%{transform:none}50%{transform:translateY(var(--bd,4px))}}' +
      '@keyframes m3swing{from{transform:rotate(var(--a0,-14deg))}to{transform:rotate(var(--a1,12deg))}}' +
      '@keyframes m3glow{0%,100%{opacity:.62}50%{opacity:1}}' +
      '@keyframes m3move{0%{transform:translateX(0);opacity:0}12%,84%{opacity:1}100%{transform:translateX(var(--mx,30px));opacity:0}}' +
      '@keyframes m3roll{to{transform:translateY(var(--rl,6px))}}' +
      '@keyframes m3sweep{from{transform:translateX(0)}to{transform:translateX(var(--sx,20px))}}' +
      '@keyframes m3blink{0%{opacity:1}50%{opacity:.25}}' +
      '@keyframes m3draw{0%{stroke-dashoffset:60}55%,100%{stroke-dashoffset:0}}' +
      '@keyframes m3shake{0%,100%{transform:none}50%{transform:translateX(.6px)}}' +
      '@media (prefers-reduced-motion:reduce){.gl3 *{animation:none!important}}';
    document.head.appendChild(css);
  }

  /* ---------- primitives (floor at y 76) ---------- */
  function n(v) { return Math.round(v * 10) / 10; }
  function pts(a) { return a.map(function (p) { return n(p[0]) + ',' + n(p[1]); }).join(' '); }
  function poly(a, fill, extra) { return '<polygon points="' + pts(a) + '" fill="' + fill + '"' + (extra || '') + '/>'; }
  var EDGE = ' stroke="#263038" stroke-opacity=".5" stroke-width=".55" stroke-linejoin="round"';
  var RAIL = '#E2B12C', STEEL = '#6B7682', DARK = '#3E4650';
  function line(d, c, w, extra) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (w || 1) + '" stroke-linecap="round" stroke-linejoin="round"' + (extra || '') + '/>'; }
  function shine(d, w, op) { return line(d, '#fff', w || 1, ' stroke-opacity="' + (op || 0.5) + '"'); }

  /* box: front-left-bottom corner at (x, y), width w, height h, depth d; lit top, gradient front, dark side, bright top edge */
  function box(x, y, w, h, d, k, cls) {
    var p = PAL[k || 'st'], dx = d * KX, dy = d * KY;
    return '<g' + (cls ? ' class="' + cls + '"' : '') + '>' +
      poly([[x, y - h], [x + w, y - h], [x + w + dx, y - h - dy], [x + dx, y - h - dy]], p[0], EDGE) +
      poly([[x + w, y], [x + w, y - h], [x + w + dx, y - h - dy], [x + w + dx, y - dy]], p[3], EDGE) +
      '<rect x="' + n(x) + '" y="' + n(y - h) + '" width="' + n(w) + '" height="' + n(h) + '" fill="url(#m3-f-' + (k || 'st') + ')"' + EDGE + '/>' +
      (h > 3 && w > 3 ? shine('M' + n(x + 0.6) + ' ' + n(y - h + 0.5) + 'H' + n(x + w - 0.6), 0.5, 0.75) : '') + '</g>';
  }
  /* upright cylinder; opt: {dome, cone, rings:[y...], gloss} */
  function cyl(cx, y, r, h, k, topFill, opt) {
    opt = opt || {};
    var ry = r * 0.34, p = PAL[k || 'st'], fill = opt.gloss || k === 'ss' ? 'url(#m3-ss)' : 'url(#m3-c-' + (k || 'st') + ')', top = y - h;
    var o = '<path d="M' + n(cx - r) + ' ' + n(top) + 'V' + n(y) + 'A' + n(r) + ' ' + n(ry) + ' 0 0 0 ' + n(cx + r) + ' ' + n(y) + 'V' + n(top) + 'Z" fill="' + fill + '"' + EDGE + '/>';
    (opt.rings || []).forEach(function (yy) { o += '<path d="M' + n(cx - r) + ' ' + n(yy) + 'A' + n(r) + ' ' + n(ry) + ' 0 0 0 ' + n(cx + r) + ' ' + n(yy) + '" fill="none" stroke="#4E5A66" stroke-opacity=".45" stroke-width=".7"/>'; });
    if (opt.dome) o += '<path d="M' + n(cx - r) + ' ' + n(top) + 'A' + n(r) + ' ' + n(r * 0.55) + ' 0 0 1 ' + n(cx + r) + ' ' + n(top) + 'A' + n(r) + ' ' + n(ry) + ' 0 0 1 ' + n(cx - r) + ' ' + n(top) + 'Z" fill="' + fill + '"' + EDGE + '/>' + shine('M' + n(cx - r * 0.5) + ' ' + n(top - r * 0.3) + 'Q' + n(cx - r * 0.1) + ' ' + n(top - r * 0.52) + ' ' + n(cx + r * 0.25) + ' ' + n(top - r * 0.48), 0.9, 0.7);
    else if (opt.cone) o += '<path d="M' + n(cx - r) + ' ' + n(top) + 'L' + n(cx) + ' ' + n(top - opt.cone) + 'L' + n(cx + r) + ' ' + n(top) + 'A' + n(r) + ' ' + n(ry) + ' 0 0 1 ' + n(cx - r) + ' ' + n(top) + 'Z" fill="' + fill + '"' + EDGE + '/>';
    else o += '<ellipse cx="' + n(cx) + '" cy="' + n(top) + '" rx="' + n(r) + '" ry="' + n(ry) + '" fill="' + (topFill || p[0]) + '"' + EDGE + '/>';
    return o;
  }
  /* cone or hopper between two rings */
  function cone(cx, y1, r1, y2, r2, k) {
    return '<path d="M' + n(cx - r1) + ' ' + n(y1) + 'L' + n(cx - r2) + ' ' + n(y2) + 'A' + n(r2) + ' ' + n(r2 * 0.34) + ' 0 0 0 ' + n(cx + r2) + ' ' + n(y2) + 'L' + n(cx + r1) + ' ' + n(y1) + 'Z" fill="' + (k === 'ss' ? 'url(#m3-ss)' : 'url(#m3-c-' + (k || 'st') + ')') + '"' + EDGE + '/>';
  }
  /* horizontal drum from x to x+L, centre line cy, radius r; rolling bands when roll is set */
  var clipN = 0;
  function drum(x, cy, L, r, k, roll, tilt) {
    var id = 'm3cl' + (++clipN), ex = r * 0.36, body = 'M' + n(x) + ' ' + n(cy - r) + 'H' + n(x + L) + 'A' + n(ex) + ' ' + n(r) + ' 0 0 1 ' + n(x + L) + ' ' + n(cy + r) + 'H' + n(x) + 'A' + n(ex) + ' ' + n(r) + ' 0 0 1 ' + n(x) + ' ' + n(cy - r) + 'Z';
    var bands = '';
    if (roll) { var b = ''; for (var i = -2; i < 5; i++) b += '<rect x="' + n(x) + '" y="' + n(cy - r + i * r * 0.62) + '" width="' + n(L) + '" height="' + n(r * 0.16) + '" fill="#000" opacity=".12"/>';
      bands = '<clipPath id="' + id + '"><path d="' + body + '"/></clipPath><g clip-path="url(#' + id + ')"><g class="m3-roll" style="--rl:' + n(r * 0.62) + 'px">' + b + '</g></g>'; }
    return '<g' + (tilt ? ' transform="rotate(' + tilt + ' ' + n(x + L / 2) + ' ' + n(cy) + ')"' : '') + '><path d="' + body + '" fill="url(#m3-h-' + (k || 'st') + ')"' + EDGE + '/>' + bands +
      shine('M' + n(x + 1) + ' ' + n(cy - r * 0.55) + 'H' + n(x + L - 1), Math.max(0.8, r * 0.12), 0.55) +
      '<ellipse cx="' + n(x + L) + '" cy="' + n(cy) + '" rx="' + n(ex) + '" ry="' + n(r) + '" fill="' + PAL[k || 'st'][3] + '"' + EDGE + '/>' +
      '<ellipse cx="' + n(x + L) + '" cy="' + n(cy) + '" rx="' + n(ex * 0.55) + '" ry="' + n(r * 0.55) + '" fill="' + PAL[k || 'st'][2] + '"/></g>';
  }
  function shadow(cx, w) { return '<ellipse cx="' + n(cx) + '" cy="75" rx="' + n(w / 2) + '" ry="4.6" fill="url(#m3-shadow)"/>'; }
  /* concrete pad the machine stands on */
  function pad(x, w, d) { return box(x, 77.5, w, 2, d || 18, 'cc'); }
  function leg(x, y1, y2, w) { return '<rect x="' + n(x) + '" y="' + n(y1) + '" width="' + n(w || 2.2) + '" height="' + n(y2 - y1) + '" fill="url(#m3-f-dk)"/>'; }
  /* handrail: top rail, knee rail, posts; from (x, y) for length L, rising to the right-back by depth d (0 for flat) */
  function rail(x, y, L, c) {
    c = c || RAIL; var o = line('M' + n(x) + ' ' + n(y - 5) + 'H' + n(x + L), c, 0.8) + line('M' + n(x) + ' ' + n(y - 2.5) + 'H' + n(x + L), c, 0.5);
    for (var i = 0; i <= Math.round(L / 6); i++) o += line('M' + n(x + i * L / Math.round(L / 6)) + ' ' + n(y) + 'v-5', c, 0.6);
    return o;
  }
  /* steel stair from (x, y) climbing to (x + run, y - rise) */
  function stair(x, y, run, rise, c) {
    c = c || RAIL; var steps = Math.max(3, Math.round(rise / 3)), o = line('M' + n(x) + ' ' + n(y) + 'L' + n(x + run) + ' ' + n(y - rise), STEEL, 1.1);
    for (var i = 1; i < steps; i++) { var t = i / steps; o += line('M' + n(x + run * t - 1.2) + ' ' + n(y - rise * t) + 'h2.6', '#9AA5B0', 0.7); }
    return o + line('M' + n(x) + ' ' + n(y - 5) + 'L' + n(x + run) + ' ' + n(y - rise - 5), c, 0.7) + line('M' + n(x) + ' ' + n(y) + 'v-5M' + n(x + run) + ' ' + n(y - rise) + 'v-5', c, 0.6);
  }
  /* vertical ladder with cage hoops */
  function ladder(x, y1, y2) {
    var o = line('M' + n(x) + ' ' + n(y1) + 'V' + n(y2) + 'M' + n(x + 2.4) + ' ' + n(y1) + 'V' + n(y2), STEEL, 0.5);
    for (var yy = y1 + 2; yy < y2; yy += 2.2) o += line('M' + n(x) + ' ' + n(yy) + 'h2.4', STEEL, 0.4);
    return o;
  }
  /* heap of material, base width w, height h; colours: [light, mid, dark] */
  function pile(cx, y, w, h, c) {
    var o = '<path d="M' + n(cx - w / 2) + ' ' + n(y) + 'Q' + n(cx - w * 0.2) + ' ' + n(y - h * 1.15) + ' ' + n(cx) + ' ' + n(y - h) + 'Q' + n(cx + w * 0.2) + ' ' + n(y - h * 1.12) + ' ' + n(cx + w / 2) + ' ' + n(y) + 'Z" fill="' + c[1] + '"/>' +
      '<path d="M' + n(cx - w / 2) + ' ' + n(y) + 'Q' + n(cx - w * 0.2) + ' ' + n(y - h * 1.15) + ' ' + n(cx) + ' ' + n(y - h) + 'Q' + n(cx - w * 0.05) + ' ' + n(y - h * 0.4) + ' ' + n(cx - w * 0.15) + ' ' + n(y) + 'Z" fill="' + c[0] + '"/>';
    for (var i = 0; i < Math.round(w / 2.4); i++) { var px = cx - w * 0.38 + (i * 7.3 % (w * 0.76)), py = y - 0.8 - (i * 3.7 % Math.max(1, h * 0.75)) * (1 - Math.abs(px - cx) / (w * 0.6)); o += '<circle cx="' + n(px) + '" cy="' + n(py) + '" r="' + n(0.45 + (i % 3) * 0.2) + '" fill="' + c[2] + '"/>'; }
    return o;
  }
  var SAND = ['#E6D0A2', '#CDB07A', '#8F7448'], ORE = ['#B9675A', '#8D4436', '#5C2A22'], ROCK = ['#B7B4AC', '#8E8A82', '#5C5953'], COAL = ['#5A5D62', '#2F3236', '#15171A'],
    CLINK = ['#A8A39A', '#7D776E', '#4E4A44'], VEG = ['#9CD15A', '#5FA236', '#2F6B1D'], GRAIN = ['#F3C66A', '#D99A34', '#9C6417'];
  /* conveyor: top surface with a running belt, rollers, side frame, on legs; mat = material colours for a load on the belt */
  function belt(x, y, L, d, legs, mat, col) {
    var dx = d * KX, dy = d * KY, o = '';
    if (legs !== false) for (var i = 0; i <= 2; i++) o += leg(x + 3 + i * (L - 8) / 2, y + 2, 76, 1.8);
    o += poly([[x, y], [x + L, y], [x + L + dx, y - dy], [x + dx, y - dy]], col || '#3A424B', EDGE);
    if (mat) { var m = ''; for (var j = 0; j < L / 5; j++) m += '<ellipse cx="' + n(x + 3 + j * 5 + dx / 2) + '" cy="' + n(y - dy / 2 - 0.6) + '" rx="2.8" ry="' + n(Math.max(1, dy * 0.42)) + '" fill="' + mat[j % 2 ? 1 : 0] + '"/>';
      o += '<g class="m3-move" style="--mx:5px;animation-duration:.7s;animation-name:m3sweep;animation-direction:normal">' + m + '</g>'; }
    else o += '<path d="M' + n(x + 2) + ' ' + n(y - dy / 2) + 'H' + n(x + L - 2) + '" stroke="#8C97A2" stroke-width="' + n(Math.max(1.2, dy * 0.7)) + '" stroke-dasharray="3 5" class="m3-belt" transform="translate(' + n(dx / 2) + ' 0)"/>';
    o += '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(L) + '" height="2.8" fill="url(#m3-f-' + (col ? 'bl' : 'dk') + ')"' + EDGE + '/>';
    for (var r = 0; r < L; r += 6) o += '<circle cx="' + n(x + 2 + r) + '" cy="' + n(y + 1.4) + '" r=".7" fill="#9AA5B0"/>';
    return o;
  }
  /* inclined belt conveyor from (x1, y1) up to (x2, y2) on trestles, with material */
  function incline(x1, y1, x2, y2, mat) {
    var o = '', a = Math.atan2(y2 - y1, x2 - x1), w = 4.2, nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
    for (var t = 0.25; t < 1; t += 0.35) { var px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t; o += leg(px - 1, py + 2, 76, 1.6); }
    o += '<path d="M' + n(x1) + ' ' + n(y1) + 'L' + n(x2) + ' ' + n(y2) + 'L' + n(x2 + nx) + ' ' + n(y2 + ny) + 'L' + n(x1 + nx) + ' ' + n(y1 + ny) + 'Z" fill="url(#m3-f-dk)"' + EDGE + '/>';
    o += line('M' + n(x1) + ' ' + n(y1) + 'L' + n(x2) + ' ' + n(y2), '#2B3137', 2.2) + line('M' + n(x1) + ' ' + n(y1 - 1) + 'L' + n(x2) + ' ' + n(y2 - 1), mat ? mat[1] : '#8C97A2', 1.8, ' stroke-dasharray="2.5 1.5" class="m3-belt"');
    o += line('M' + n(x1) + ' ' + n(y1 - 5) + 'L' + n(x2) + ' ' + n(y2 - 5), RAIL, 0.6);
    return o;
  }
  /* things riding along a belt */
  function riders(x, y, L, k, count, w, h) {
    var o = '', dur = 3.6;
    for (var i = 0; i < count; i++) o += '<g class="m3-move" style="--mx:' + n(L - w - 2) + 'px;animation-delay:' + n(-dur * i / count) + 's">' + box(x + 1, y - 0.6, w, h, 4, k) + '</g>';
    return o;
  }
  /* small control screen with a live line */
  function screen(x, y, w, h, hot) {
    return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="1.2" fill="url(#m3-glass)" stroke="#6E7884" stroke-width=".6"/>' +
      '<path class="m3-draw" d="M' + n(x + 1.5) + ' ' + n(y + h * 0.7) + 'l' + n(w * 0.18) + ' ' + n(-h * 0.25) + 'l' + n(w * 0.16) + ' ' + n(h * 0.15) + 'l' + n(w * 0.2) + ' ' + n(-h * 0.35) + 'l' + n(w * 0.16) + ' ' + n(h * 0.2) + 'l' + n(w * 0.15) + ' ' + n(-h * 0.2) + '" fill="none" stroke="' + (hot ? '#FFB347' : '#9BD84A') + '" stroke-width=".9" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  /* control cabinet with screen, buttons and a stack light */
  function cabinet(x, y, w, h) {
    return box(x, y, w, h, 5, 'wt') + screen(x + 1.4, y - h + 3, w - 2.8, Math.min(8, h * 0.3)) +
      '<circle cx="' + n(x + 2.6) + '" cy="' + n(y - h * 0.38) + '" r=".9" fill="#D9483B"/><circle cx="' + n(x + 5) + '" cy="' + n(y - h * 0.38) + '" r=".9" fill="#5AA02C"/>' +
      line('M' + n(x + w / 2) + ' ' + n(y - h - 1.5) + 'v-4', STEEL, 0.8) + '<rect x="' + n(x + w / 2 - 1.2) + '" y="' + n(y - h - 9.5) + '" width="2.4" height="1.6" fill="#D9483B"/><rect x="' + n(x + w / 2 - 1.2) + '" y="' + n(y - h - 7.9) + '" width="2.4" height="1.6" fill="#F2B23A"/>' +
      '<rect class="m3-blink" x="' + n(x + w / 2 - 1.2) + '" y="' + n(y - h - 6.3) + '" width="2.4" height="1.6" fill="#7BC043"/>';
  }
  function heat(cx, cy, r) { return '<circle class="m3-glow" cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '" fill="url(#m3-heat)"/>'; }
  function lamp(cx, cy) { return '<circle class="m3-blink" cx="' + n(cx) + '" cy="' + n(cy) + '" r="1.3" fill="#9BD84A"/>'; }
  function sparks(cx, cy) { return heat(cx, cy, 5) + '<path class="m3-blink" d="M' + cx + ' ' + cy + 'l-3 -2.5M' + cx + ' ' + cy + 'l3.2 -1.6M' + cx + ' ' + cy + 'l-1 3M' + cx + ' ' + cy + 'l2.2 2.4" stroke="#FFD37A" stroke-width=".7" stroke-linecap="round"/>'; }
  /* small worker in coverall and hard hat, standing on the floor at x */
  function worker(x, y, coat, hat) {
    y = y || 76; coat = coat || '#F4F6F8'; hat = hat || '#F2C230';
    return '<ellipse cx="' + n(x) + '" cy="' + n(y) + '" rx="2.6" ry=".8" fill="#000" opacity=".18"/>' +
      '<path d="M' + n(x - 1.3) + ' ' + n(y) + 'v-4.6M' + n(x + 1.1) + ' ' + n(y) + 'v-4.6" stroke="#2F3A46" stroke-width="1.3" stroke-linecap="round"/>' +
      '<path d="M' + n(x - 2.3) + ' ' + n(y - 4) + 'V' + n(y - 9.4) + 'Q' + n(x) + ' ' + n(y - 11) + ' ' + n(x + 2.3) + ' ' + n(y - 9.4) + 'V' + n(y - 4) + 'Z" fill="' + coat + '" stroke="#8D98A3" stroke-width=".4"/>' +
      '<circle cx="' + n(x) + '" cy="' + n(y - 12.3) + '" r="1.5" fill="#D9A47E"/><path d="M' + n(x - 1.8) + ' ' + n(y - 12.6) + 'A1.8 1.6 0 0 1 ' + n(x + 1.8) + ' ' + n(y - 12.6) + 'Z" fill="' + hat + '"/>';
  }
  /* road wheel: tread, chrome rim with turning spokes */
  function wheel(cx, cy, r) {
    var o = '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '" fill="url(#m3-tyre)"/>' +
      '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r * 0.56) + '" fill="url(#m3-rim)" stroke="#59636D" stroke-width=".4"/><g class="m3-spin">';
    for (var i = 0; i < 5; i++) { var a = i * 1.2566; o += '<path d="M' + n(cx) + ' ' + n(cy) + 'L' + n(cx + Math.cos(a) * r * 0.5) + ' ' + n(cy + Math.sin(a) * r * 0.5) + '" stroke="#7B8794" stroke-width="' + n(r * 0.11) + '" stroke-linecap="round"/>'; }
    return o + '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r * 0.16) + '" fill="#4A545E"/></g>';
  }
  /* pipe run with flowing core */
  function pipe(d, c, flow, w) { return line(d, c || '#8592A0', w || 2.4) + shine(d, 0.5, 0.45) + (flow ? line(d, flow, 0.9, ' stroke-dasharray="3 5" class="m3-belt"') : ''); }
  /* hydraulic cylinder: barrel with a chrome rod moving down */
  function hcyl(x, y, len) { return '<rect x="' + n(x - 2.6) + '" y="' + n(y) + '" width="5.2" height="' + n(len) + '" rx="1" fill="url(#m3-c-dk)"' + EDGE + '/>'; }
  /* red car body side (facing right), wheels on y */
  function carBody(x, y, paint) {
    var t = function (px, py) { return n(x + px) + ' ' + n(y + py); };
    var o = '<circle cx="' + n(x + 15) + '" cy="' + n(y) + '" r="6.6" fill="#1B2025"/><circle cx="' + n(x + 65) + '" cy="' + n(y) + '" r="6.6" fill="#1B2025"/>' +
      '<path d="M' + t(0, -2.5) + ' Q' + t(-1, -7.5) + ' ' + t(3.5, -9) + ' L' + t(15, -11) + ' Q' + t(21, -17) + ' ' + t(29, -18.5) + ' L' + t(45, -19) + ' Q' + t(50, -19) + ' ' + t(55, -15) + ' L' + t(61.5, -11) + ' L' + t(77, -9) + ' Q' + t(82.5, -8) + ' ' + t(82.5, -3.5) + ' L' + t(82.5, -1.5) + ' Q' + t(82.5, 0) + ' ' + t(80.5, 0) + ' L' + t(72, 0) + ' A7 7 0 0 0 ' + t(58, 0) + ' L' + t(22, 0) + ' A7 7 0 0 0 ' + t(8, 0) + ' L' + t(2, 0) + ' Q' + t(0, 0) + ' ' + t(0, -2.5) + ' Z" fill="' + (paint || 'url(#m3-paint)') + '"' + EDGE + '/>' +
      poly([[x + 29, y - 18.5], [x + 45, y - 19], [x + 49.4, y - 21.5], [x + 33.4, y - 21]], '#F79A8E', EDGE) +
      poly([[x + 45.5, y - 18.9], [x + 55, y - 15], [x + 59.4, y - 17.5], [x + 49.9, y - 21.4]], 'url(#m3-win)', EDGE) +
      poly([[x + 61.5, y - 11], [x + 77, y - 9], [x + 81.4, y - 11.5], [x + 65.9, y - 13.5]], '#EF6A5E', EDGE) +
      '<path d="M' + t(17, -11.5) + ' Q' + t(22, -15.9) + ' ' + t(29.5, -16.9) + ' H' + t(36, -16.9).split(' ')[0] + ' V' + n(y - 11.5) + ' Z M' + t(38, -16.9) + ' H' + n(x + 44.5) + ' Q' + t(48.5, -16.9) + ' ' + t(52.5, -12.5) + ' L' + t(53.4, -11.5) + ' H' + n(x + 38) + ' Z" fill="url(#m3-win)"/>' +
      shine('M' + t(23, -12.9) + ' L' + t(28, -15.9), 1.2, 0.3) + shine('M' + t(4, -7.5) + ' Q' + t(37, -11.3) + ' ' + t(79, -6.9), 0.9, 0.6) +
      '<path d="M' + t(37, -16.7) + 'V' + n(y - 0.5) + 'M' + t(23.5, -10.9) + 'V' + n(y - 1) + 'M' + t(51, -10.9) + 'V' + n(y - 1) + 'M' + t(2, -4.1) + 'H' + n(x + 81) + '" fill="none" stroke="#5E0F0B" stroke-opacity=".4" stroke-width=".55"/>' +
      '<rect x="' + n(x + 29) + '" y="' + n(y - 8.9) + '" width="3.4" height="1" rx=".5" fill="#5E0F0B"/><rect x="' + n(x + 43.5) + '" y="' + n(y - 8.9) + '" width="3.4" height="1" rx=".5" fill="#5E0F0B"/>' +
      '<path d="M' + t(77.5, -7.3) + ' Q' + t(81.5, -6.9) + ' ' + t(82.2, -4.9) + ' H' + n(x + 78) + ' Z" fill="#FFF3C8"/><path d="M' + t(0.2, -6.9) + ' L' + t(3.6, -7.7) + ' V' + n(y - 4.9) + ' H' + n(x + 0.1) + ' Z" fill="#7A0F0A"/>';
    return o + wheel(x + 15, y, 5.2) + wheel(x + 65, y, 5.2);
  }
  /* orange floor robot standing behind the line; side -1 reaches right, 1 reaches left */
  function robotArm(bx, fy, side, reach) {
    reach = reach || 17;
    var o = cyl(bx, fy, 6.5, 3, 'dk') + cyl(bx, fy - 3, 4.6, 4, 'or');
    var sy = fy - 9, ex = bx - side * 6, ey = fy - 24, tx = bx - side * reach, ty = fy - 15;
    return o + '<g class="m3-swing" style="transform-origin:' + bx + 'px ' + sy + 'px;--a0:' + (side * 6) + 'deg;--a1:' + (-side * 8) + 'deg;animation-duration:' + (side < 0 ? 2.6 : 3.1) + 's">' +
      line('M' + bx + ' ' + sy + 'L' + ex + ' ' + ey, '#B85F0E', 6.4) + line('M' + bx + ' ' + sy + 'L' + ex + ' ' + ey, '#F29A3A', 4) +
      '<g class="m3-swing" style="transform-origin:' + ex + 'px ' + ey + 'px;--a0:' + (-side * 10) + 'deg;--a1:' + (side * 8) + 'deg;animation-duration:1.9s">' +
      line('M' + ex + ' ' + ey + 'L' + tx + ' ' + ty, '#B85F0E', 5) + line('M' + ex + ' ' + ey + 'L' + tx + ' ' + ty, '#F29A3A', 3) +
      line('M' + tx + ' ' + ty + 'l' + (-side * 2) + ' 3.5 l' + (-side * 2.5) + ' -0.5', DARK, 1.4) +
      sparks(tx - side * 4.5, ty + 3) + '<circle cx="' + ex + '" cy="' + ey + '" r="2.6" fill="#58626D"/></g>' +
      '<circle cx="' + bx + '" cy="' + sy + '" r="3.2" fill="#58626D"/></g>';
  }
  /* safety fence panel (mesh) */
  function fence(x, y, w, h) {
    var o = '<rect x="' + n(x) + '" y="' + n(y - h) + '" width="' + n(w) + '" height="' + n(h) + '" fill="#E9C94A" fill-opacity=".1" stroke="#E2B12C" stroke-width=".8"/>';
    for (var i = 2; i < w; i += 2.4) o += line('M' + n(x + i) + ' ' + n(y - h) + 'V' + n(y), '#9AA5B0', 0.25);
    for (var j = 2; j < h; j += 2.4) o += line('M' + n(x) + ' ' + n(y - h + j) + 'H' + n(x + w), '#9AA5B0', 0.25);
    return o;
  }

  /* ---------- the machines ---------- */
  var G = {};
  G.rack = function () {   /* pallet racking with stock, and a forklift */
    var o = shadow(58, 108) + '<path d="M4 76.5H116" stroke="#F2C230" stroke-width="1" stroke-dasharray="4 3"/>', x = 10, w = 78;
    [x - 2, x + w / 2 - 1, x + w - 1].forEach(function (px) { o += box(px, 73, 2.4, 58, 16, 'bl'); for (var yy = 20; yy < 72; yy += 4) o += '<circle cx="' + (px + 1.2) + '" cy="' + yy + '" r=".35" fill="#2A3A4E"/>'; });
    [55, 37, 19].forEach(function (yy) { o += box(x - 2, yy + 1.5, w + 2, 2, 16, 'or'); });
    [[x + 2, 55, 15, 11, 'cb'], [x + 20, 55, 14, 10, 'wt'], [x + 42, 55, 16, 12, 'cb'], [x + 61, 55, 14, 10, 'cb'],
     [x + 3, 37, 13, 10, 'wt'], [x + 18, 37, 16, 12, 'cb'], [x + 43, 37, 13, 9, 'cb'], [x + 59, 37, 15, 11, 'wt'],
     [x + 4, 73, 18, 12, 'cb'], [x + 44, 73, 14, 10, 'cb'], [x + 60, 73, 15, 11, 'cb']].forEach(function (b) { o += box(b[0] - 1, b[1], b[2] + 2, 1.6, 12, 'cb') + box(b[0], b[1] - 1.6, b[2], b[3], 11, b[4]); });
    o += '<g class="m3-sweep" style="--sx:-8px">' + box(94, 72, 14, 7, 8, 'ye') + box(95, 65, 8, 10, 6, 'ye') + '<path d="M96 55 h6 v10 h-6Z" fill="url(#m3-win)"/>' +
      line('M93 48V72M91.5 48V72', DARK, 1) + line('M84 72H93', DARK, 1.4) + wheel(97, 73, 3) + wheel(105, 73, 3) + '</g>';
    return o;
  };
  G.press = function () {   /* straight-side hydraulic press with light curtain and part bin */
    var o = shadow(56, 96) + pad(14, 86, 20);
    o += box(20, 75, 64, 9, 22, 'dk');
    o += box(23, 66, 8, 44, 16, 'bl') + box(73, 66, 8, 44, 16, 'bl');
    o += box(20, 22, 64, 13, 22, 'bl') + '<rect x="24" y="12" width="56" height="2" fill="#2A3A4E" opacity=".25"/>';
    o += hcyl(40, 2, 8) + hcyl(64, 2, 8) + box(48, 9, 8, 4, 8, 'dk');
    o += '<g class="m3-press" style="--pd:9px">' + line('M40 10V24M64 10V24', '#E6EBEF', 1.6) + box(32, 34, 40, 10, 16, 'st') + '</g>';
    o += box(36, 64, 32, 4, 14, 'dk') + box(42, 60, 20, 2, 10, 'st');
    o += line('M33 30V64M71 30V64', '#D9483B', 0.5, ' stroke-dasharray="1 1.4"');
    o += cabinet(92, 75, 13, 30) + box(2, 75, 12, 8, 10, 'gr') + '<path d="M3 67 h10" stroke="#A7B3BD" stroke-width="1.6" stroke-dasharray="2 1"/>';
    return o;
  };
  G.cnc = function () {   /* machining centre: enclosure with window, spindle working, tool magazine, chip conveyor */
    var o = shadow(56, 100) + pad(8, 94, 22);
    o += box(66, 74, 30, 6, 10, 'dk') + incline(96, 70, 108, 54) + box(104, 76, 10, 8, 8, 'dk');
    o += box(12, 75, 62, 46, 26, 'wt');
    o += '<rect x="17" y="35" width="34" height="27" rx="2" fill="url(#m3-win)"/>';
    o += '<g class="m3-sweep" style="--sx:16px"><rect x="24" y="35" width="7" height="10" fill="#B8C3CC"/><rect x="26.5" y="45" width="2" height="7" fill="#8592A0"/>' + sparks(27.5, 54) + '</g>';
    o += box(21, 62, 26, 3, 6, 'dk') + box(28, 59, 12, 3, 5, 'st');
    o += shine('M19 37 L29 60', 1.4, 0.18) + '<rect x="17" y="35" width="34" height="27" rx="2" fill="none" stroke="#9AA6B1" stroke-width="1"/>';
    o += '<path d="M12 64 H74" stroke="#8BAB2A" stroke-width="2"/>' + box(55, 52, 14, 20, 3, 'dk') + screen(56.5, 34, 11, 8) + '<rect x="57" y="44" width="10" height="5" fill="#2A3138"/>';
    o += '<circle cx="84" cy="44" r="9" fill="url(#m3-c-dk)"' + EDGE + '/><g class="m3-spin slow">' + (function () { var t = ''; for (var i = 0; i < 10; i++) { var a = i * 0.628; t += '<circle cx="' + n(84 + Math.cos(a) * 6.5) + '" cy="' + n(44 + Math.sin(a) * 6.5) + '" r="1.1" fill="#C9D1D8"/>'; } return t; })() + '</g>';
    o += cabinet(16, 75, 0.1, 0.1).slice(0, 0) + '<rect x="62" y="21" width="2" height="6" fill="#D9483B"/><rect x="62" y="17" width="2" height="4" fill="#F2B23A"/><rect class="m3-blink" x="62" y="13" width="2" height="4" fill="#7BC043"/>';
    return o;
  };
  G.robot = function () {   /* welding cell: robot, fixture table, fence */
    var o = shadow(56, 100) + pad(6, 104, 20);
    o += fence(10, 58, 96, 30);
    o += box(60, 75, 40, 12, 18, 'dk') + box(64, 63, 30, 4, 14, 'st') + box(70, 59, 16, 6, 10, 'bl') + box(66, 59, 3, 8, 6, 'ye') + box(90, 59, 3, 8, 6, 'ye');
    o += robotArm(36, 75, -1, 28);
    o += cabinet(4, 75, 10, 26);
    return o;
  };
  G.oven = function () {   /* curing oven tunnel with ducts and stack */
    var o = shadow(60, 108) + pad(4, 112, 16);
    o += belt(2, 64, 114, 12);
    o += box(18, 62, 74, 32, 24, 'st');
    for (var i = 0; i < 7; i++) o += line('M' + (24 + i * 10) + ' 31V61', '#8C98A4', 0.5);
    o += '<rect x="18" y="50" width="7" height="12" fill="#22282E"/><rect x="85" y="50" width="7" height="12" fill="#22282E"/>' + heat(21.5, 56, 7) + heat(88.5, 56, 7);
    for (var j = 0; j < 4; j++) o += '<rect x="' + (32 + j * 12) + '" y="38" width="8" height="2.4" rx="1" fill="#E5913A" class="m3-glow" style="animation-delay:' + (-j * 0.4) + 's"/>';
    o += box(30, 30, 14, 6, 10, 'dk') + box(56, 30, 14, 6, 10, 'dk') + cyl(82, 30, 3.6, 22, 'st', null, { rings: [16, 22] });
    o += pipe('M44 26 H56', '#8592A0', null, 2);
    o += '<path class="m3-bob" style="--bd:-3px" d="M82 6 q-2 -3 0 -5 q2 -2 0 -4" fill="none" stroke="#C9D1D8" stroke-width="1.2" opacity=".6"/>';
    o += riders(2, 64, 114, 'rd', 3, 9, 5);
    return o;
  };
  G.assembly = function () {   /* body shop: red car body on a blue conveyor, two orange robots welding it */
    var o = shadow(60, 112) + pad(2, 116, 16);
    o += robotArm(26, 58, -1) + robotArm(92, 58, 1);
    o += belt(2, 69, 114, 12, true, null, '#2F6DB5') + '<rect x="18" y="65.5" width="78" height="2.6" rx=".6" fill="#2B3137"/>';
    o += carBody(16, 62);
    return o;
  };
  G.lab = function () {   /* end-of-line test: car on a rolling road with a tester at the screens */
    var o = shadow(58, 112) + pad(2, 114, 18);
    o += box(6, 74, 90, 3, 20, 'dk') + '<rect x="18" y="70.6" width="16" height="2" fill="#58626D"/><rect x="66" y="70.6" width="16" height="2" fill="#58626D"/>';
    o += '<g class="m3-spin"><path d="M18 71.6H34M66 71.6H82" stroke="#9AA5B0" stroke-width="1.2" stroke-dasharray="2 2"/></g>';
    o += carBody(12, 66);
    o += box(98, 75, 16, 4, 10, 'wt') + leg(99, 52, 71, 1.2) + leg(111, 52, 71, 1.2) + box(97, 52, 18, 2.4, 10, 'wt') + box(99, 50, 14, 10, 2, 'dk') + screen(100, 41, 12, 8);
    o += worker(94, 76, '#F4F6F8', '#8BAB2A');
    return o;
  };
  G.truck = function () {   /* box truck, cab at the front */
    var o = shadow(58, 112), d = 10, dx = d * KX, dy = d * KY;
    o += box(4, 59, 70, 40, d, 'wt');
    o += '<path d="M8 21v36M22 21v36M38 21v36M54 21v36" stroke="#C9D1D8" stroke-width=".8"/>' +
      '<rect x="4" y="54" width="70" height="2.4" fill="#B9C3CC"/><rect x="10" y="26" width="26" height="3.2" rx=".6" fill="#8BAB2A"/><rect x="10" y="30.6" width="16" height="1.6" rx=".6" fill="#B9C3CC"/>';
    o += '<rect x="2" y="58" width="106" height="5" rx="1" fill="#2B3137"/>';
    o += '<rect x="60" y="57.5" width="13" height="6" rx="2.6" fill="url(#m3-chrome)"/><path d="M63 57.6v5.8M70 57.6v5.8" stroke="#7C8894" stroke-width=".5"/>';
    o += poly([[80, 31], [94, 31], [94 + dx, 31 - dy], [80 + dx, 31 - dy]], '#E2EBF3', EDGE) +
      poly([[95, 32], [104, 45], [104 + dx, 45 - dy], [95 + dx, 32 - dy]], 'url(#m3-win)', EDGE) +
      shine('M' + n(97 + dx * 0.4) + ' ' + n(33 - dy * 0.4) + 'L' + n(101 + dx * 0.4) + ' ' + n(39 - dy * 0.4), 0.8, 0.45) +
      poly([[105, 47], [106, 63], [106 + dx, 63 - dy], [105 + dx, 47 - dy]], '#4E7398', EDGE) +
      '<path d="M106.4 52.5l4.6 -3.2M106.4 54.5l4.6 -3.2M106.4 56.5l4.6 -3.2" stroke="#2B3137" stroke-width=".7"/>' +
      poly([[106.2, 58], [106.3, 60.6], [109.4, 58.5], [109.3, 55.9]], '#FFF1B8') +
      '<path d="M78 63 V35 Q78 31 82 31 H93 Q96 31 98 34 L104 44.5 Q106 47 106 50 V63 Z" fill="url(#m3-cab)"' + EDGE + '/>' +
      '<path d="M81.5 35.5 H92.5 L98.8 45 H81.5 Z" fill="url(#m3-win)"/>' + shine('M84 44L90 36.5', 1.4, 0.22) +
      '<path d="M80.5 46.5 H100.5 M80.5 46.5 V61 M100.5 46.5 V61" fill="none" stroke="#2A3138" stroke-opacity=".35" stroke-width=".6"/>' +
      '<rect x="83" y="49" width="4" height="1.3" rx=".6" fill="#2B3137"/>' +
      '<path d="M98.5 40.5 L102.5 38" stroke="#2B3137" stroke-width="1"/><rect x="101.6" y="34.5" width="2.2" height="6.5" rx=".8" fill="#2B3137"/>' +
      '<rect x="87" y="59.5" width="7" height="1.6" fill="#8794A1"/>' +
      '<rect x="103.5" y="59" width="6.5" height="4.5" rx="1" fill="url(#m3-chrome)"/>';
    [24, 39, 94].forEach(function (cx) { o += '<path d="M' + (cx - 8.6) + ' 63 A8.6 8.6 0 0 1 ' + (cx + 8.6) + ' 63" fill="none" stroke="#1E2328" stroke-width="1.6"/>' + wheel(cx, 68.6, 7.4); });
    return o;
  };
  G.silo = function () {   /* three silos with cone roofs, top catwalk, ladder cage, screw feeders below */
    var o = shadow(58, 108) + pad(10, 98, 16);
    [[30, 13], [58, 13], [86, 13]].forEach(function (s) {
      o += leg(s[0] - 11, 50, 76, 2.4) + leg(s[0] + 9, 50, 76, 2.4) + line('M' + (s[0] - 10) + ' 66L' + (s[0] + 10) + ' 56M' + (s[0] - 10) + ' 56L' + (s[0] + 10) + ' 66', STEEL, 0.6);
      o += cone(s[0], 50, s[1], 62, 3, 'ss') + cyl(s[0], 50, s[1], 30, 'ss', null, { cone: 5, rings: [28, 36, 44] });
      o += box(s[0] - 2, 66, 4, 3, 4, 'dk');
    });
    o += box(14, 16, 88, 1.6, 8, 'dk') + rail(14, 15, 88);
    o += ladder(100, 16, 74) + '<path d="M99 20h4.6M99 30h4.6M99 40h4.6M99 50h4.6M99 60h4.6" stroke="' + RAIL + '" stroke-width=".4" fill="none"/>';
    o += box(16, 72, 86, 3, 8, 'st') + '<path class="m3-belt" d="M18 70.5H100" stroke="#CDB07A" stroke-width="1.4" stroke-dasharray="3 2"/>';
    return o;
  };
  G.mixer = function () {   /* horizontal paddle mixer: bolted trough on a frame, feed hopper, discharge gate, geared motor */
    var o = shadow(60, 110) + pad(10, 100, 16);
    o += leg(31, 50, 75, 2.2) + leg(93, 50, 74, 2.2);
    o += leg(25, 52, 76, 2.8) + leg(87, 52, 76, 2.8) + line('M27 70 L88 70', '#58626D', 1.6);
    o += box(51, 66, 14, 6, 6, 'dk') + '<rect x="54" y="55" width="8" height="5" fill="url(#m3-f-dk)"/>' +
      '<rect x="64" y="61" width="9" height="2.6" rx="1.2" fill="url(#m3-chrome)"/>' + line('M73 62.3h3', '#58626D', 1);
    o += drum(16, 43, 80, 12.5, 'st');
    [28, 52, 76].forEach(function (x) { o += line('M' + x + ' 30.6V55.4', '#7C8894', 1.8) + shine('M' + (x + 1.3) + ' 31V55', 0.7, 0.55); });
    for (var b = 0; b < 6; b++) o += '<circle cx="16" cy="' + (34 + b * 3.6) + '" r=".7" fill="#59636D"/>';
    o += '<rect x="32" y="39.5" width="16" height="8" rx="3.6" fill="url(#m3-win)" stroke="#8794A1" stroke-width=".9"/>' +
      '<path class="m3-belt" d="M33 40.6' + (function () { var z = ''; for (var i = 1; i <= 4; i++) z += 'L' + (33 + i * 3.5) + ' ' + (i % 2 ? 46.4 : 40.6); return z; })() + '" fill="none" stroke="#E6D0A2" stroke-width="1.4" stroke-dasharray="5 2"/>';
    o += box(14, 31.4, 86, 2.2, 12, 'st');
    o += '<path d="M47 30 L44.5 15 H68.5 L66 30 Z" fill="url(#m3-c-st)"' + EDGE + '/>' +
      poly([[68.5, 15], [66, 30], [72.6, 25.4], [75.1, 10.4]], PAL.st[3], EDGE) + poly([[43.5, 15], [69.5, 15], [76.1, 10.4], [50.1, 10.4]], '#3E4650', EDGE) +
      '<rect x="43" y="14" width="27" height="1.6" fill="url(#m3-chrome)"/>' + box(46, 31.4, 22, 1.6, 8, 'dk');
    o += '<rect x="97" y="41.5" width="6" height="3" fill="url(#m3-chrome)"/>' + box(96, 54, 6, 9, 5, 'dk') + box(101, 49, 6, 11, 6, 'ye');
    o += drum(106, 43.5, 8, 6, 'gr') + line('M108 38v11M110 37.6v11.8M112 38v11', '#4E6A14', 0.6) + box(105, 52, 10, 2.4, 6, 'dk');
    o += cabinet(1, 76, 10, 24);
    return o;
  };
  G.coreShooter = function () {   /* core shooter: sand magazine, shooting head, core box, cores out on a belt */
    var o = shadow(56, 104) + pad(10, 100, 20);
    o += box(16, 75, 60, 10, 22, 'dk') + box(19, 65, 6, 46, 14, 'bl') + box(67, 65, 6, 46, 14, 'bl') + box(16, 19, 60, 9, 22, 'bl');
    o += cone(46, 10, 10, 19, 3.6, 'st') + cyl(46, 10, 10, 6, 'st', null, { dome: true });
    o += '<g class="m3-press" style="--pd:5px">' + box(32, 33, 28, 7, 14, 'st') + '<rect x="44" y="33" width="4" height="4" fill="#58626D"/></g>';
    o += box(30, 63, 32, 12, 16, 'dk') + '<rect x="30" y="55" width="32" height="1" fill="#2A3138"/>';
    o += belt(74, 67, 42, 10) + riders(74, 67, 42, 'cb', 3, 7, 3);
    o += cabinet(98, 58, 10, 0.1).slice(0, 0) + cabinet(2, 75, 10, 26);
    return o;
  };
  G.mould = function () {   /* moulding line: flask moulding machine with flasks moving out */
    var o = shadow(60, 112) + pad(2, 116, 16);
    o += box(18, 75, 5, 60, 14, 'bl') + box(56, 75, 5, 60, 14, 'bl') + box(16, 20, 48, 9, 16, 'bl');
    o += hcyl(40, 2, 10) + cone(26, 2, 7, 11, 3, 'st');
    o += '<g class="m3-press" style="--pd:10px">' + line('M40 12V26', '#E6EBEF', 1.6) + box(25, 34, 30, 8, 12, 'st') + '</g>';
    o += belt(2, 60, 114, 13);
    for (var i = 0; i < 4; i++) o += '<g class="m3-move" style="--mx:94px;animation-delay:' + (-i * 0.9) + 's">' + box(3, 59.4, 14, 8, 8, 'dk') + '<rect x="4" y="52.4" width="12" height="1.6" fill="#CDB07A"/></g>';
    o += cabinet(98, 50, 12, 18);
    return o;
  };
  G.furnace = function () {   /* induction furnace: two crucibles on a platform, one tilting and glowing, fume hood, control cabinet */
    var o = shadow(56, 110) + pad(4, 108, 20);
    o += box(8, 75, 84, 16, 24, 'dk') + rail(8, 59, 84);
    [[30, 0], [68, 1]].forEach(function (c) {
      o += cyl(c[0], 59, 13, 22, 'dk', null, { rings: [45, 51] });
      o += '<ellipse cx="' + c[0] + '" cy="37" rx="10.5" ry="3.3" fill="' + (c[1] ? '#3E4650' : 'url(#m3-melt)') + '"/>';
      if (!c[1]) o += heat(c[0], 33, 18) + '<path d="M' + c[0] + ' 35 q-3 -8 0 -14 q3 -6 0 -12" fill="none" stroke="#FFD58A" stroke-width="1.4" stroke-linecap="round" opacity=".7" class="m3-bob" style="--bd:-3px"/>';
      for (var i = 0; i < 4; i++) o += '<path d="M' + (c[0] - 12.6) + ' ' + (42 + i * 4) + 'A13 4.4 0 0 0 ' + (c[0] + 12.6) + ' ' + (42 + i * 4) + '" fill="none" stroke="#C26E16" stroke-width=".9" opacity=".7"/>';
    });
    o += box(54, 19, 28, 4, 14, 'st') + pipe('M68 15V4H104', '#8592A0', null, 3);
    o += cabinet(98, 75, 14, 34);
    return o;
  };
  G.ladle = function () {   /* overhead crane pouring a ladle into moulds */
    var o = shadow(58, 100) + pad(30, 84, 16);
    o += box(2, 12, 114, 5, 10, 'ye') + line('M2 4V9M116 4V9', '#58626D', 1.4);
    o += '<g class="m3-sweep" style="--sx:8px">' + box(36, 17, 18, 5, 8, 'dk') +
      line('M40 17 L36 31 M50 17 L54 31', '#3E4650', 1.4) + '<path d="M34 31 h22" stroke="#3E4650" stroke-width="2"/>' +
      '<g transform="rotate(-18 45 46)">' + cone(45, 33, 14, 59, 10, 'dk') + '<ellipse cx="45" cy="33" rx="14" ry="4.6" fill="url(#m3-melt)"/>' +
      '<path d="M31.5 40 A14 4 0 0 0 58.5 40" fill="none" stroke="#C26E16" stroke-width="1" opacity=".6"/></g>' + heat(58, 38, 12) + '</g>';
    o += '<path class="m3-pour" d="M61 37 Q67 48 67 63" fill="none" stroke="url(#m3-melt)" stroke-width="3.4" stroke-dasharray="5 3" stroke-linecap="round"/>';
    o += box(56, 75, 24, 10, 12, 'dk') + '<ellipse cx="70" cy="63.4" rx="6" ry="2" fill="url(#m3-melt)" class="m3-glow"/>' + heat(69, 63, 10);
    o += box(84, 75, 24, 10, 12, 'dk') + '<ellipse cx="98" cy="63.4" rx="4" ry="1.4" fill="#3E4650"/>';
    o += worker(26, 76, '#C9A46A', '#F2C230');
    return o;
  };
  G.magnet = function () {   /* scrap yard: gantry crane with a lifting magnet over a scrap heap */
    var o = shadow(58, 108);
    o += box(6, 76, 3.4, 62, 12, 'ye') + box(104, 76, 3.4, 62, 12, 'ye') + box(4, 14, 106, 6, 12, 'ye');
    o += line('M8 30L4 76M107 30L111 76', '#C89B10', 1);
    o += '<g class="m3-bob" style="--bd:12px">' + box(50, 20, 14, 5, 8, 'dk') + line('M57 20V34', '#3E4650', 1.4) + cyl(57, 42, 11, 6, 'dk', '#58626D') + '<path d="M50 42.5h14" stroke="#F2C230" stroke-width="1" stroke-dasharray="2 2"/></g>';
    var junk = [[18, 76, 20, 8, 'dk'], [34, 76, 22, 6, 'st'], [56, 76, 22, 9, 'or'], [76, 76, 18, 6, 'dk'], [26, 68, 16, 6, 'bl'], [44, 67, 20, 5, 'dk'], [64, 67, 14, 5, 'st'], [36, 62, 14, 5, 'or'], [52, 61, 12, 4, 'dk']];
    junk.forEach(function (j, i) { o += '<g transform="rotate(' + ((i % 3) - 1) * 6 + ' ' + (j[0] + j[2] / 2) + ' ' + (j[1] - j[3] / 2) + ')">' + box(j[0], j[1], j[2], j[3], 10, j[4]) + '</g>'; });
    o += line('M30 66 l10 -6 M62 60 l8 4 M48 58 l-6 -3', '#5C6670', 1.4);
    return o;
  };
  G.caster = function () {   /* continuous caster: ladle, tundish, mould, glowing strand curving out over roll segments */
    var o = shadow(60, 112) + pad(2, 116, 16);
    o += cone(26, 8, 11, 24, 8, 'dk') + '<ellipse cx="26" cy="8" rx="11" ry="3.6" fill="url(#m3-melt)"/>' + heat(26, 8, 10);
    o += '<path class="m3-pour" d="M27 24V31" stroke="url(#m3-melt)" stroke-width="2.4" stroke-dasharray="4 2"/>';
    o += box(14, 38, 32, 7, 12, 'dk') + '<ellipse cx="32" cy="31" rx="10" ry="1.6" fill="url(#m3-melt)"/>';
    o += box(26, 50, 10, 12, 8, 'bl');
    o += '<path d="M31 50 Q31 66 50 66 H116" stroke="#C2410C" stroke-width="7.5" fill="none"/>';
    o += '<path class="m3-pour" d="M31 50 Q31 66 50 66 H116" stroke="url(#m3-melt)" stroke-width="4.6" fill="none" stroke-dasharray="12 5"/>';
    for (var i = 0; i < 6; i++) o += box(48 + i * 11, 76, 3, 6, 8, 'dk') + '<circle cx="' + (49.5 + i * 11) + '" cy="70.6" r="2.4" fill="url(#m3-chrome)"/>';
    o += heat(60, 66, 12) + heat(96, 66, 10) + cabinet(2, 75, 10, 24).slice(0, 0) + box(2, 75, 10, 20, 6, 'wt') + screen(3.5, 58, 7, 6, true);
    return o;
  };
  G.rolling = function () {   /* hot rolling stand: housings, work and backup rolls, glowing strip on a roller table */
    var o = shadow(60, 112) + pad(2, 116, 18);
    for (var r = 0; r < 18; r++) o += '<circle cx="' + (4 + r * 6.4) + '" cy="58" r="1.6" fill="url(#m3-chrome)"/>';
    o += box(2, 61, 114, 2.6, 12, 'dk');
    o += box(34, 75, 8, 62, 16, 'bl') + box(72, 75, 8, 62, 16, 'bl') + box(30, 15, 54, 8, 16, 'bl') + hcyl(57, 4, 9);
    [[57, 34, 9], [57, 46, 4.6]].forEach(function (rl) { o += '<g class="m3-spin"><circle cx="' + rl[0] + '" cy="' + rl[1] + '" r="' + rl[2] + '" fill="url(#m3-rim)"' + EDGE + '/>' + line('M' + (rl[0] - rl[2]) + ' ' + rl[1] + 'h' + rl[2] * 2, '#58626D', 0.8) + '</g>'; });
    o += '<g class="m3-spin"><circle cx="57" cy="60.4" r="4.6" fill="url(#m3-rim)"' + EDGE + '/>' + line('M52.4 60.4h9.2', '#58626D', 0.8) + '</g>';
    o += '<path d="M2 55.5 H116" stroke="#C2410C" stroke-width="3.4"/><path class="m3-pour" d="M2 55.5 H116" stroke="url(#m3-melt)" stroke-width="2" stroke-dasharray="14 6"/>';
    o += heat(18, 55, 8) + heat(98, 55, 7) + drum(86, 68, 18, 5, 'gr');
    return o;
  };
  G.coil = function () {   /* down coiler: mandrel coil, pinch rolls, finished coil on a saddle */
    var o = shadow(58, 110) + pad(2, 112, 18);
    o += box(6, 75, 70, 8, 20, 'dk') + box(10, 67, 10, 34, 14, 'bl');
    o += '<g class="m3-spin slow"><circle cx="46" cy="44" r="22" fill="url(#m3-rim)"' + EDGE + '/>';
    for (var r = 20; r > 6; r -= 2.4) o += '<circle cx="46" cy="44" r="' + r + '" fill="none" stroke="#7D8995" stroke-width=".45"/>';
    o += '<circle cx="46" cy="44" r="6" fill="#3E4650"/>' + shine('M33 32 Q40 26 50 25', 1.6, 0.6) + '</g>';
    o += '<path d="M68 44 H116" stroke="#A2AEB9" stroke-width="3"/><path class="m3-belt" d="M68 44 H116" stroke="#E6EBEF" stroke-width="1" stroke-dasharray="4 4"/>';
    o += '<circle cx="80" cy="40" r="3.2" fill="url(#m3-chrome)"/><circle cx="80" cy="48" r="3.2" fill="url(#m3-chrome)"/>';
    o += box(86, 75, 26, 4, 12, 'dk') + '<ellipse cx="100" cy="61" rx="4.4" ry="11" fill="#8E99A4"/><path d="M100 50 H110 A4.4 11 0 0 1 110 72 H100" fill="url(#m3-h-ss)"' + EDGE + '/>' +
      '<ellipse cx="110" cy="61" rx="4.4" ry="11" fill="url(#m3-rim)"' + EDGE + '/><ellipse cx="110" cy="61" rx="1.6" ry="4" fill="#3E4650"/>';
    return o;
  };
  G.extruder = function () {   /* rubber extruder: feed hopper, barrel with heater bands, gearbox and motor, extrudate on a cooling belt */
    var o = shadow(60, 112) + pad(2, 114, 18);
    o += box(4, 75, 82, 12, 18, 'dk');
    o += drum(4, 52, 14, 7, 'gr') + box(18, 61, 12, 18, 12, 'bl');
    o += drum(30, 52, 52, 7.5, 'st');
    for (var i = 0; i < 6; i++) o += '<rect x="' + (34 + i * 8) + '" y="44" width="4" height="16" rx="1" fill="#C26E16" class="m3-glow" style="animation-delay:' + (-i * 0.3) + 's"/>';
    o += cone(38, 26, 8, 44, 3, 'st') + '<ellipse cx="38" cy="26" rx="8" ry="2.7" fill="#2B3137"/>';
    o += box(82, 58, 6, 12, 8, 'dk');
    o += belt(86, 62, 30, 10, true);
    o += '<g class="m3-move" style="--mx:24px;animation-duration:2.4s"><rect x="88" y="57.6" width="12" height="2.8" rx="1.2" fill="#2B3137"/></g>';
    o += cabinet(104, 76, 0.1, 0.1).slice(0, 0);
    return o;
  };
  G.tyre = function () {   /* curing press: clamshell press with a green tyre, finished tyres stacked */
    var o = shadow(56, 104) + pad(4, 108, 20);
    [[22, 70], [22, 62], [22, 54]].forEach(function (t) { o += '<ellipse cx="' + t[0] + '" cy="' + t[1] + '" rx="15" ry="5.4" fill="#1A1F24"/><ellipse cx="' + t[0] + '" cy="' + (t[1] - 2) + '" rx="15" ry="5.4" fill="#33393F" stroke="#565E66" stroke-width=".6"/><ellipse cx="' + t[0] + '" cy="' + (t[1] - 2) + '" rx="7" ry="2.4" fill="#15191C"/>' + '<path d="M' + (t[0] - 13) + ' ' + (t[1] - 3.4) + 'A15 5.4 0 0 1 ' + (t[0] + 13) + ' ' + (t[1] - 3.4) + '" fill="none" stroke="#6B737B" stroke-width=".5" stroke-dasharray="1 1"/>'; });
    o += box(46, 75, 58, 12, 22, 'dk') + box(48, 63, 6, 32, 14, 'bl') + box(96, 63, 6, 32, 14, 'bl');
    o += '<g class="m3-press" style="--pd:-6px">' + box(48, 31, 54, 10, 22, 'st') + '</g>';
    o += '<g class="m3-spin slow"><circle cx="75" cy="52" r="10" fill="#22282E" stroke="#59616A" stroke-width=".7"/><circle cx="75" cy="52" r="7.6" fill="none" stroke="#3E4650" stroke-width="2.4" stroke-dasharray="2 1.4"/><circle cx="75" cy="52" r="4.4" fill="url(#m3-rim)"/></g>';
    o += pipe('M104 40 H112 V74', '#C26E16', '#FFD58A', 2);
    return o;
  };
  G.camera = function () {   /* vision inspection: camera arch over the belt with lights, inspector at the screen */
    var o = shadow(60, 112) + pad(2, 116, 16);
    o += belt(2, 66, 114, 12, true, null) + riders(2, 66, 114, 'bl', 3, 10, 6);
    o += box(36, 66, 3.4, 46, 8, 'dk') + box(80, 66, 3.4, 46, 8, 'dk') + box(36, 20, 47, 5, 8, 'dk');
    o += '<g class="m3-sweep" style="--sx:-16px">' + box(60, 30, 12, 8, 8, 'st') + '<circle cx="66" cy="31.6" r="2.2" fill="#1B2128" stroke="#9AA5B0" stroke-width=".5"/><circle cx="66" cy="31.6" r=".8" fill="#9BD84A" class="m3-blink"/>' +
      '<path d="M61 32 L52 62 L80 62 L71 32 Z" fill="#9BD84A" opacity=".14"/><path d="M52 62 H80" stroke="#9BD84A" stroke-width="1" opacity=".8"/></g>';
    o += '<rect x="40" y="25.6" width="8" height="2" fill="#FFF7D6"/><rect x="72" y="25.6" width="8" height="2" fill="#FFF7D6"/>';
    o += box(96, 76, 16, 3, 8, 'wt') + leg(97, 56, 73, 1.2) + leg(109, 56, 73, 1.2) + box(95, 56, 18, 2.2, 8, 'wt') + box(98, 54, 12, 9, 2, 'dk') + screen(99, 46, 10, 7);
    o += worker(92, 76, '#F4F6F8', '#8BAB2A');
    return o;
  };
  G.crusher = function () {   /* jaw crusher: rock in the feed hopper, yellow body, flywheel, discharge belt to a stockpile */
    var o = shadow(56, 112) + pad(4, 72, 20);
    o += pile(104, 76, 26, 16, ROCK);
    o += box(10, 75, 62, 10, 22, 'dk');
    o += '<g class="m3-shake">' + box(16, 65, 46, 26, 20, 'ye') + '<path d="M18 46 h42" stroke="#B38613" stroke-width=".8"/>' +
      '<path d="M18 38 L12 22 H66 L60 38 Z" fill="url(#m3-c-st)"' + EDGE + '/>' + pile(39, 27, 34, 7, ROCK) + '</g>';
    o += '<g class="m3-spin"><circle cx="68" cy="50" r="11" fill="url(#m3-c-rd)"' + EDGE + '/><circle cx="68" cy="50" r="8" fill="none" stroke="#8C1F17" stroke-width="1"/><path d="M59 50h18M68 41v18" stroke="#8C1F17" stroke-width="2"/><circle cx="68" cy="50" r="2.6" fill="url(#m3-chrome)"/></g>';
    o += incline(54, 72, 100, 56, ROCK);
    o += stair(2, 76, 12, 11) + rail(14, 39, 44);
    return o;
  };
  G.mill = function () {   /* ball mill: drum with girth gear on trunnion bearings, pinion and motor */
    var o = shadow(58, 112) + pad(2, 116, 20);
    o += box(6, 75, 106, 8, 20, 'cc');
    o += box(10, 67, 10, 22, 12, 'dk') + box(82, 67, 10, 22, 12, 'dk');
    o += drum(14, 44, 74, 15, 'ss', true) + '<ellipse cx="88" cy="44" rx="5.4" ry="15" fill="url(#m3-c-rd)"' + EDGE + '/><ellipse cx="88" cy="44" rx="2" ry="5" fill="#8C1F17"/>';
    o += '<rect x="57" y="28" width="5" height="32" fill="url(#m3-c-dk)"' + EDGE + '/>' + line('M59.5 28.4V59.6', '#8592A0', 1.6, ' stroke-dasharray="1 .8" class="m3-belt"');
    o += '<ellipse cx="14" cy="44" rx="5.4" ry="15" fill="url(#m3-c-rd)"' + EDGE + '/><ellipse cx="14" cy="44" rx="2" ry="5" fill="#8C1F17"/>';
    o += box(90, 67, 10, 10, 8, 'dk') + drum(98, 54, 14, 6, 'gr') + line('M101 48.6v10.8M104 48.6v10.8M107 48.6v10.8', '#4E6A14', 0.6);
    o += rail(14, 27, 70) + stair(2, 75, 10, 47);
    return o;
  };
  G.cyclone = function () {   /* preheater tower: cyclones stacked in a steel structure with floors and stairs */
    var o = shadow(56, 96);
    [[22, 1], [90, 1]].forEach(function (c) { o += box(c[0], 76, 2.6, 72, 10, 'dk'); });
    [24, 46, 66].forEach(function (yy) { o += box(22, yy, 71, 1.6, 10, 'dk') + rail(22, yy - 1.6, 71); });
    [[44, 14, 11, 8], [72, 36, 10, 7], [44, 56, 9, 6]].forEach(function (c) { o += cyl(c[0], c[1] + c[3], c[2], c[3], 'ss') + cone(c[0], c[1] + c[3], c[2], c[1] + c[3] + 11, 2.4, 'ss'); });
    o += pipe('M55 12 Q66 12 70 28', '#8592A0', '#E6D0A2', 3) + pipe('M62 41 Q52 41 48 50', '#8592A0', '#E6D0A2', 3);
    o += stair(94, 76, 18, 10) + ladder(110, 30, 66);
    o += heat(44, 74, 10);
    return o;
  };
  G.kiln = function () {   /* rotary kiln: inclined shell on piers with riding rings, girth gear, burner flame */
    var o = shadow(60, 116);
    [[20, 14], [52, 12], [84, 10]].forEach(function (p) { o += box(p[0], 76, 9, p[1], 12, 'cc') + '<circle cx="' + (p[0] + 2) + '" cy="' + (76 - p[1] - 1) + '" r="2" fill="url(#m3-chrome)"/><circle cx="' + (p[0] + 7) + '" cy="' + (76 - p[1] - 1) + '" r="2" fill="url(#m3-chrome)"/>'; });
    o += drum(2, 50, 106, 11, 'or', true, -6);
    o += '<g transform="rotate(-6 55 50)">' + [24, 56, 88].map(function (x) { return '<rect x="' + x + '" y="38" width="4" height="24" rx="1" fill="url(#m3-f-dk)"/>'; }).join('') + '<rect x="40" y="37.4" width="2" height="25" fill="#3E4650"/></g>';
    o += heat(106, 44, 14) + '<path d="M110 42 q7 -2 9 2 q-4 1 -9 4z" fill="#FFB347" class="m3-glow"/>';
    o += box(2, 34, 10, 16, 8, 'st') + pipe('M6 18V6', '#8592A0', null, 3);
    return o;
  };
  G.cooler = function () {   /* clinker grate cooler: glowing bed through the inspection door, fans below, clinker out */
    var o = shadow(58, 112) + pad(2, 116, 20);
    o += pile(108, 76, 16, 9, CLINK);
    o += box(8, 66, 84, 30, 24, 'st');
    for (var i = 0; i < 5; i++) o += line('M' + (16 + i * 16) + ' 37V65', '#8C98A4', 0.5);
    o += '<rect x="16" y="46" width="58" height="10" rx="1" fill="#2A3138"/><rect x="17" y="48" width="56" height="6" fill="url(#m3-melt)" opacity=".8" class="m3-glow"/>';
    o += pile(45, 54.6, 54, 3, ['#FFD38A', '#E6802E', '#9C3D12']);
    [22, 44, 66].forEach(function (cx) { o += cyl(cx, 76, 6, 9, 'gr') + '<g transform="translate(' + cx + ' 67) scale(1 .34)"><g class="m3-spin"><path d="M-5 0H5M0 -5V5" stroke="#2B3A10" stroke-width="1.6"/></g></g>'; });
    o += cyl(84, 36, 4, 20, 'st') + rail(8, 35, 84) + cabinet(96, 66, 10, 20).slice(0, 0);
    return o;
  };
  G.carton = function () {   /* packing: cartons on a belt through a sealer, palletised at the end */
    var o = shadow(60, 112) + pad(2, 116, 16);
    o += belt(2, 64, 84, 14) + riders(2, 64, 84, 'cb', 4, 11, 9);
    o += box(38, 64, 3, 34, 12, 'bl') + box(68, 64, 3, 34, 12, 'bl') + box(38, 30, 33, 7, 12, 'bl');
    o += '<g class="m3-press" style="--pd:8px"><rect x="48" y="37" width="12" height="5" fill="#58626D"/><rect x="48" y="42" width="12" height="1.4" fill="#C9A46A"/></g>';
    o += box(88, 75, 24, 2.4, 12, 'cb');
    [[88, 72.6], [100, 72.6], [88, 62.6], [100, 62.6], [94, 52.6]].forEach(function (b) { o += box(b[0], b[1], 12, 10, 10, 'cb') + line('M' + (b[0] + 6) + ' ' + (b[1] - 10) + 'v10', '#9E7640', 0.5); });
    o += worker(84, 76, '#2F6DB5', '#F2C230');
    return o;
  };
  G.tank = function () {   /* stainless storage tanks with domed tops, level gauge, ladder, pipework */
    var o = shadow(58, 104) + pad(6, 104, 18);
    o += cyl(32, 74, 18, 40, 'ss', null, { dome: true, rings: [44, 54, 64] });
    o += '<rect x="16" y="40" width="2.6" height="30" fill="#2A3138"/><rect x="16.4" y="52" width="1.8" height="18" fill="#9BD84A" class="m3-glow"/>';
    o += cyl(78, 74, 14, 34, 'ss', null, { dome: true, rings: [50, 62] });
    o += pipe('M50 30 H66 V40', '#8592A0', '#9BD84A') + pipe('M32 74 V76 H78', '#8592A0', null, 2) + '<circle cx="56" cy="76" r="2" fill="#D9483B"/>';
    o += ladder(93, 38, 74) + line('M92 38h5', RAIL, 0.8);
    return o;
  };
  G.reactor = function () {   /* jacketed reactor: agitator drive, operating platform with rails, nozzles, sight glass */
    var o = shadow(58, 108) + pad(6, 104, 18);
    o += leg(36, 60, 76, 2.4) + leg(74, 60, 76, 2.4);
    o += cyl(56, 64, 22, 30, 'ss', null, { dome: true, rings: [44, 54] });
    o += '<path d="M34 64 A22 7.5 0 0 0 78 64 Q78 74 56 74 Q34 74 34 64Z" fill="url(#m3-ss)"' + EDGE + '/>';
    o += '<rect x="44" y="48" width="8" height="6" rx="3" fill="url(#m3-win)" stroke="#8592A0" stroke-width=".6"/>';
    o += box(50, 28, 12, 8, 8, 'gr') + '<g class="m3-spin"><rect x="54" y="14" width="4" height="10" fill="#3E4650"/><path d="M50 18h12" stroke="#9AA5B0" stroke-width="1.6"/></g>';
    o += box(10, 36, 94, 1.8, 10, 'dk') + rail(10, 34.2, 22) + rail(82, 34.2, 22) + leg(12, 36, 76, 1.6) + leg(100, 36, 76, 1.6) + stair(100, 76, 12, -0.1).slice(0, 0);
    o += pipe('M78 50 H96 V76', '#8592A0', '#9BD84A') + pipe('M38 30 V22 H20', '#8592A0', '#9BD84A', 2);
    o += cabinet(104, 76, 10, 24);
    return o;
  };
  G.column = function () {   /* distillation column with platforms and ladder, condenser, reflux drum, reboiler */
    var o = shadow(56, 100) + pad(14, 96, 16);
    o += cyl(40, 76, 10, 66, 'ss', null, { dome: true, rings: [24, 36, 48, 60] });
    [22, 46].forEach(function (yy) { o += box(28, yy, 26, 1.2, 8, 'dk') + rail(28, yy - 1.2, 26); });
    o += ladder(51, 12, 74);
    o += pipe('M48 12 H76 V24', '#8592A0', '#9BD84A') + drum(66, 30, 24, 5.5, 'ss') + pipe('M80 36 V50 H52', '#8592A0', '#9BD84A', 2);
    o += drum(64, 64, 22, 7, 'ss') + pipe('M48 70 H64', '#C26E16', '#FFD58A', 2) + heat(40, 74, 9);
    o += cabinet(98, 76, 12, 26);
    return o;
  };
  G.filler = function () {   /* rotary bottle filler: bottles in on a belt, filling heads, capper */
    var o = shadow(60, 112) + pad(2, 116, 16);
    o += belt(2, 66, 114, 12);
    for (var i = 0; i < 6; i++) o += '<g class="m3-move" style="--mx:100px;animation-delay:' + (-i * 0.6) + 's"><rect x="3" y="54" width="6" height="12" rx="2" fill="#E9F2F8" fill-opacity=".85" stroke="#8FAAC4" stroke-width=".6"/><rect x="3.5" y="59" width="5" height="6.4" rx="1.5" fill="#F2B23A" opacity=".7"/><rect x="4.6" y="51.5" width="2.8" height="3" fill="#3F5A0E"/></g>';
    o += box(36, 50, 46, 22, 16, 'ss') + box(36, 66, 3, 16, 8, 'dk') + box(79, 66, 3, 16, 8, 'dk');
    o += cyl(59, 28, 10, 6, 'ss', null, { dome: true });
    o += '<g class="m3-press" style="--pd:4px">' + [42, 52, 62, 72].map(function (x) { return '<rect x="' + x + '" y="50" width="3" height="5" fill="#58626D"/>'; }).join('') + '</g>';
    o += '<rect x="40" y="31" width="38" height="16" rx="1" fill="url(#m3-win)" opacity=".75"/>' + shine('M42 45L50 32', 1.4, 0.2) + screen(66, 33, 10, 7);
    return o;
  };
  G.gauge = function () {   /* coordinate measuring machine on a granite table */
    var o = shadow(58, 104) + pad(10, 92, 22);
    o += box(14, 75, 80, 10, 24, 'dk') + box(18, 65, 72, 4, 20, 'cc');
    o += box(20, 61, 4, 40, 6, 'bl') + box(84, 61, 4, 40, 6, 'bl') + box(20, 21, 68, 5, 6, 'bl');
    o += '<g class="m3-sweep" style="--sx:36px">' + box(30, 28, 10, 7, 6, 'st') + '<g class="m3-press" style="--pd:12px"><rect x="34" y="28" width="2" height="14" fill="#58626D"/><circle cx="35" cy="43" r="1.6" fill="#D9822B"/></g></g>';
    o += box(46, 61, 22, 8, 10, 'or');
    o += cabinet(100, 75, 12, 26);
    return o;
  };
  G.exchanger = function () {   /* shell-and-tube heat exchanger on saddles with hot and cold lines */
    var o = shadow(58, 104) + pad(10, 92, 16);
    o += box(20, 75, 8, 14, 10, 'dk') + box(78, 75, 8, 14, 10, 'dk');
    o += drum(12, 48, 80, 12, 'ss');
    [26, 46, 66, 86].forEach(function (x) { o += line('M' + x + ' 36V60', '#7D8996', 0.8); });
    o += '<ellipse cx="12" cy="48" rx="4.3" ry="12" fill="url(#m3-c-ss)"' + EDGE + '/>';
    o += pipe('M30 36 V22 H6', '#C26E16', '#FFD58A', 2.6) + pipe('M76 60 V70 H116', '#5A7896', '#D3E1EE', 2.6);
    o += '<circle cx="30" cy="30" r="2" fill="#D9483B"/><circle cx="96" cy="70" r="2" fill="#2F6DB5"/>';
    return o;
  };
  /* aliases used by the "Your process" card */
  G.conveyor = function () { return shadow(60, 108) + belt(4, 62, 110, 14, true, GRAIN); };

  var out = {};
  Object.keys(G).forEach(function (k) { out[k] = G[k](); });
  F.g3d = out;
})();
