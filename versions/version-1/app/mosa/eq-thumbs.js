/* 24 Dec · Equipment library thumbnails: small PNG pictures made once in this browser and kept.
   The drawings are big, detailed SVGs (2.8 MB for 120 of them, up to 250 KB each). Shown as 40 px thumbnails, the browser
   read and redrew every one of them on every visit: a page of 112 thumbnails showed after 0.2-1.7 s. Now the first visit
   shows the drawings as before, and while the browser is idle each one is turned into a 96 px PNG by the browser itself
   (so it looks the same) and kept in IndexedDB under its key and last-change time. The next visits show the PNGs: the
   page is on screen in about 0.08 s and every picture in about 0.3 s. A changed drawing has a new time, so it gets a new
   thumbnail. If anything fails, the drawing itself is shown, as before.
   window.EQ_THUMB(img, src, version): img = the <img> to fill, src = the drawing's address, version = its last-change time. */
(function () {
  'use strict';
  var DB = 'ox-eq-thumbs', STORE = 'png', SIZE = 96;
  var dbp = null, urls = {}, waiting = {}, queue = [], busy = false;

  function db() {
    if (!dbp) dbp = new Promise(function (res) {
      try {
        var r = indexedDB.open(DB, 1);
        r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { res(null); };
        r.onblocked = function () { res(null); };
      } catch (e) { res(null); }
    });
    return dbp;
  }
  function get(k) {
    return db().then(function (d) {
      if (!d) return null;
      return new Promise(function (res) {
        try { var q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = function () { res(q.result || null); }; q.onerror = function () { res(null); }; }
        catch (e) { res(null); }
      });
    });
  }
  function put(k, blob) { db().then(function (d) { if (d) try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(blob, k); } catch (e) { /* storage full or blocked: shown, not kept */ } }); }

  /* the drawing → a PNG of at most SIZE x SIZE, same proportions */
  function make(src) {
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () {
        try {
          var w = im.naturalWidth || SIZE, h = im.naturalHeight || SIZE, s = Math.min(SIZE / w, SIZE / h);
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
          c.toBlob(function (b) { res(b); }, 'image/png');
        } catch (e) { res(null); }
      };
      im.onerror = function () { res(null); };
      im.src = src;
    });
  }
  function show(k, blob, src) {
    var u = blob ? (urls[k] = urls[k] || URL.createObjectURL(blob)) : src;
    (waiting[k] || []).forEach(function (img) { if (img.dataset.thumb === k) img.src = u; });
    delete waiting[k];
  }
  /* PNGs for next time: one at a time, only while the browser has nothing else to do */
  var idle = window.requestIdleCallback || function (f) { return setTimeout(function () { f({ timeRemaining: function () { return 10; } }); }, 200); };
  function pump() {
    if (busy || !queue.length) return;
    busy = true;
    idle(function () {
      var job = queue.shift();
      make(job.src).then(function (blob) { if (blob) { put(job.k, blob); if (job.key) upload(job.key, job.v, blob); } })
        .then(function () { busy = false; pump(); });
    }, { timeout: 5000 });
  }

  /* 24 Dec (2): the PNGs are also kept on the server (central table equipment_thumb), so the first visit on any computer
     is quick too: a library item's picture is the server's PNG when there is one for the drawing as it is now
     (/api/symbols/<key>.thumb.png), else as above; a PNG made here is sent to the server for everyone. */
  function upload(key, v, blob) {
    if (!v) return;
    var r = new FileReader();
    r.onload = function () {
      fetch('/mosa/api/equipment/thumb/' + encodeURIComponent(key), {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: String(v), png: String(r.result) })
      }).catch(function () { /* kept in this browser only */ });
    };
    r.readAsDataURL(blob);
  }
  window.EQ_THUMB = function (img, src, version, key) {
    var k = src.split('?')[0] + '@' + (version || '');
    img.dataset.thumb = k;
    if (urls[k]) { img.src = urls[k]; return; }
    if (waiting[k]) { waiting[k].push(img); return; }
    waiting[k] = [img];
    get(k).then(function (blob) {
      if (blob) { show(k, blob, src); return; }
      show(k, null, src); // first time: the drawing itself, as before
      queue.push({ k: k, src: src, key: key, v: version }); pump();
    });
  };
  /* a library item's picture: its still drawing (/api/symbols/<key>.still.svg), through the kept thumbnails */
  window.EQ_PIC = function (img, key, updatedOn) {
    var t = new Date(updatedOn).getTime() || 0;
    var svg = '/api/symbols/' + encodeURIComponent(key) + '.still.svg?t=' + t;
    if (!t) { window.EQ_THUMB(img, svg, t); return; }
    img.dataset.thumb = '';
    img.onerror = function () { img.onerror = null; window.EQ_THUMB(img, svg, t, key); }; // none on the server yet
    img.src = '/api/symbols/' + encodeURIComponent(key) + '.thumb.png?v=' + t;
  };
})();
