/* MyOrbix 24 Dec: Process View shows the still equipment pictures as bitmaps.
   Each equipment picture is a detailed vector drawing (an SVG <image>). The browser replays every vector in it each
   time the part of the screen around it is redrawn, and the live values redraw the screen every second: on a real
   loop (165 pictures) that kept the graphics process 98 % busy and Process View at 3-4 frames a second.
   A bitmap is drawn once and reused, so each still picture on screen is turned into one and put in place of the vector:
   - at the size it is shown (with some room), made again larger when the user zooms in, so it stays sharp;
   - a few small ones at a time, and not while Process View rests behind another page, so opening the app never
     stalls (making them all at once at 640 px cost 4-5 s of frozen page after sign-in).
   With Full animation nothing changes (see fullAnim). Moving pictures, pictures that show a drive, hidden pictures and anything that fails keep the
   vector, exactly as before. Loaded after the Studio's own scripts. */
(function () {
  if (typeof window.smlibUrl !== 'function' || window.__oxRasterPics) return;
  window.__oxRasterPics = 1;
  var vecUrl = window.smlibUrl;
  var RASTER = new Map(); // vector data: URL -> { url: blob: URL of its bitmap, px: its longest side }
  var BACK = new Map(); // blob: URL -> vector data: URL
  var WANT = new Set(); // vector URLs waiting to be made (or made larger)
  var busy = 0; // pictures being made now
  var SIZES = [64, 96, 128, 192, 256, 384, 512, 768, 1024]; // longest side of a bitmap, in pixels
  var GAP = 40; // ms between two pictures
  var STATS = window.__oxRasterStats = { made: 0, larger: 0, skipped: {} }; // for checking in the console
  function skip(why) { STATS.skipped[why] = (STATS.skipped[why] || 0) + 1; }

  function sizeOf(svg) {
    var m = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
    if (m) return { w: +m[1], h: +m[2] };
    var w = /<svg[^>]*\swidth="([\d.]+)/.exec(svg), h = /<svg[^>]*\sheight="([\d.]+)/.exec(svg);
    return w && h ? { w: +w[1], h: +h[1] } : null;
  }
  function resting() { return document.hidden || document.documentElement.classList.contains('ox-rest'); }
  /* with Full animation the moving pictures redraw the loop every frame anyway: bitmaps gave no gain there (4 frames a
     second either way), only work, so they are made only with Auto or Still pictures (Process View › Simulate › Equipment) */
  function fullAnim() { var e = document.getElementById('eqAnim'); return !e || e.value === 'full'; }

  /* the pictures showing this vector (or its bitmap), and the bitmap size they need: their size on screen with a
     quarter more, in device pixels; 0 when none of them is visible */
  function users(u) {
    var r = RASTER.get(u), out = [], els = document.querySelectorAll('image.smi');
    for (var i = 0; i < els.length; i++) { var h = els[i].getAttribute('href'); if (h === u || (r && h === r.url)) out.push(els[i]); }
    return out;
  }
  function needPx(els) {
    var m = 0, d = window.devicePixelRatio || 1;
    for (var i = 0; i < els.length; i++) { var b = els[i].getBoundingClientRect(); m = Math.max(m, b.width, b.height); }
    if (!m) return 0;
    var want = m * d * 1.25;
    for (var j = 0; j < SIZES.length; j++) if (SIZES[j] >= want) return SIZES[j];
    return SIZES[SIZES.length - 1];
  }

  function make(u, px, done) {
    var svg = '';
    try { svg = decodeURIComponent(u.slice(u.indexOf(',') + 1)); } catch (e) { skip('unreadable'); return done(); }
    if (/<foreignObject/i.test(svg)) { skip('foreignObject'); return done(); } // would block reading the bitmap back
    var sz = sizeOf(svg);
    if (!sz || !sz.w || !sz.h) { skip('no size'); return done(); }
    var k = px / Math.max(sz.w, sz.h), W = Math.max(1, Math.round(sz.w * k)), H = Math.max(1, Math.round(sz.h * k));
    var img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        c.getContext('2d').drawImage(img, 0, 0, W, H);
        c.toBlob(function (b) {
          if (!b) { skip('no bitmap'); return done(); }
          var old = RASTER.get(u), url = URL.createObjectURL(b);
          RASTER.set(u, { url: url, px: px }); BACK.set(url, u);
          if (old) STATS.larger++; else STATS.made++;
          var els = users(u);
          for (var i = 0; i < els.length; i++) els[i].setAttribute('href', url);
          if (old) { BACK.delete(old.url); URL.revokeObjectURL(old.url); }
          trim();
          done();
        }, 'image/png');
      } catch (e) { skip('draw failed'); done(); }
    };
    img.onerror = function () { skip('does not load'); done(); };
    img.src = u;
  }

  /* a vessel's picture changes with its fill level, so bitmaps keep being made: only the newest MAX_KEPT are kept, and a
     picture still showing a dropped one gets its vector back */
  var MAX_KEPT = 240;
  function trim() {
    while (RASTER.size > MAX_KEPT) {
      var first = RASTER.keys().next().value, r = RASTER.get(first);
      RASTER.delete(first); BACK.delete(r.url);
      var els = document.querySelectorAll('image.smi');
      for (var i = 0; i < els.length; i++) if (els[i].getAttribute('href') === r.url) els[i].setAttribute('href', first);
      URL.revokeObjectURL(r.url);
    }
  }

  /* a few small pictures at a time, each in its own short task; waits while Process View rests. (One at a time took
     about a second each on a busy Process View, as every step waits for the frame being drawn.) */
  var LANES = 4;
  function pump() {
    while (busy < LANES && WANT.size) {
      var u = WANT.values().next().value;
      WANT.delete(u);
      busy++;
      (function (u) {
        setTimeout(function () {
          if (resting() || fullAnim()) { busy--; WANT.add(u); return setTimeout(pump, 2000); }
          var els = users(u), px = needPx(els), have = RASTER.get(u);
          if (!px || (have && have.px >= px)) { busy--; return pump(); } // not on screen, or sharp enough already
          make(u, px, function () { busy--; pump(); });
        }, GAP);
      })(u);
    }
  }
  function want(u) { if (!WANT.has(u)) { WANT.add(u); pump(); } }

  window.smlibUrl = function (id, v, pal, paint, lv, dk) {
    var u = vecUrl.apply(this, arguments);
    if (v !== 'still' || dk || typeof u !== 'string' || u.indexOf('data:image/svg+xml') !== 0) return u;
    var r = RASTER.get(u);
    if (r) return r.url;
    want(u);
    return u;
  };

  /* pictures on screen that are still vectors, or bitmaps now shown larger than they were made (zoomed in) */
  function sweep() {
    if (resting() || fullAnim()) return;
    var els = document.querySelectorAll('image.smi[data-smi]');
    for (var i = 0; i < els.length; i++) {
      var p = els[i].getAttribute('data-smi').split('|');
      if (p[1] !== 'still' || p[5]) continue;
      var h = els[i].getAttribute('href') || '';
      if (h.indexOf('data:image/svg+xml') === 0) { if (!RASTER.has(h)) want(h); continue; }
      var u = BACK.get(h);
      if (u) { var b = els[i].getBoundingClientRect(), r = RASTER.get(u); if (r && Math.max(b.width, b.height) * (window.devicePixelRatio || 1) > r.px) want(u); }
    }
  }
  setTimeout(sweep, 1500);
  setInterval(sweep, 3000);
  var zt = 0;
  ['wheel', 'pointerup', 'keyup'].forEach(function (ev) { document.addEventListener(ev, function () { clearTimeout(zt); zt = setTimeout(sweep, 500); }, { passive: true }); });
})();
