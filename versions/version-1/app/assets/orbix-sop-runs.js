/* MyOrbix 23 Dec · signed-off guided SOP runs in the customer's database (/api/sop-runs -> sop_run).
   Loaded at the end of studio.html. Before this the Studio kept them in the browser only (SOPRUNS,
   localStorage 'sandman-sop-runs'). Check records are saved by assets/orbix-check-records.js.
   - the line's runs come from the server when the Studio opens, every minute and when the tab is shown;
   - each signed-off run is sent straight away; until the server has it, it waits in an outbox in this browser
     (localStorage), so nothing is lost when the network drops.
   Uses the Studio's globals SOPRUNS, logEv, cpRefreshAll, toast. Does nothing outside MyOrbix. */
(function () {
  'use strict';
  var C = window.ORBIX_STUDIO;
  if (!C || !C.customer || !C.line || typeof SOPRUNS === 'undefined') return;

  var REFRESH_MS = 60000;
  var RETRY_MS = 15000;
  var FRESH_MS = 120000; // a run without a uid that ended this recently was just signed off here
  var proc = (new URLSearchParams(location.search).get('process') || 'sand').toLowerCase();
  var API = '/api/sop-runs/' + C.line + '/' + encodeURIComponent(proc);
  var OUTBOX = 'orbix-sop-outbox#c' + C.customer + '#l' + C.line + '#' + proc;
  var openedAt = Date.now();
  var st = { loading: false, sending: false, retry: 0, warned: false };

  function readOutbox() { try { var o = JSON.parse(localStorage.getItem(OUTBOX) || '[]'); return Array.isArray(o) ? o : []; } catch (e) { return []; } }
  function writeOutbox() { try { localStorage.setItem(OUTBOX, JSON.stringify(outbox)); } catch (e) { /* storage full: still in memory */ } }
  var outbox = readOutbox();

  function newUid() {
    var b = new Uint8Array(10);
    crypto.getRandomValues(b);
    return 'r' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function say(m) { try { if (typeof toast === 'function') toast(m); } catch (e) { /* no toast */ } }
  function signedOut() { try { sessionStorage.setItem('orbix_out', '1'); var t = window.top || window; t.location.href = '/home?next=' + encodeURIComponent(t.location.pathname.replace(/^\//, '') + t.location.search); } catch (e) { /* cross-frame */ } }
  function api(method, body) {
    return fetch(API, { method: method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) {
          if (res.status === 401) signedOut();
          if (!res.ok) { var e = new Error(j.error || ('Server answered ' + res.status)); e.status = res.status; throw e; }
          return j;
        });
      });
  }

  /* new runs: the Studio logs an event right after adding a signed-off run to SOPRUNS */
  function collect() {
    var now = Date.now(), from = Math.max(openedAt, now - FRESH_MS) - 5000, found = 0;
    Object.keys(SOPRUNS).forEach(function (pid) {
      (SOPRUNS[pid] || []).forEach(function (r) {
        if (!r || r.uid || !(r.end >= from && r.end <= now + 60000)) return;
        r.uid = newUid();
        outbox.push({ uid: r.uid, process: pid, sop: r.sop, rev: r.rev, by: r.by, start: r.start, end: r.end, done: r.done, total: r.total, skipped: r.skipped, note: r.note || '' });
        found++;
      });
    });
    if (found) { writeOutbox(); send(); }
  }
  var origLogEv = window.logEv;
  if (typeof origLogEv === 'function') {
    window.logEv = function () { var out = origLogEv.apply(this, arguments); setTimeout(collect, 0); return out; };
  }

  function send() {
    if (st.sending || !outbox.length) return;
    st.sending = true;
    clearTimeout(st.retry);
    var run = outbox[0];
    api('POST', run).then(function () {
      outbox = outbox.filter(function (r) { return r.uid !== run.uid; });
      writeOutbox();
      st.warned = false; st.sending = false;
      if (outbox.length) send();
    }, function (err) {
      st.sending = false;
      if (err.status === 400) { // refused (not valid): drop it so it does not block the rest
        outbox = outbox.filter(function (r) { return r.uid !== run.uid; });
        writeOutbox();
        say('SOP run not saved: ' + err.message);
        if (outbox.length) send();
        return;
      }
      if (!st.warned) { st.warned = true; say('SOP run saved on this device · it is sent to the server when the connection is back'); }
      st.retry = setTimeout(send, RETRY_MS);
    });
  }

  function load() {
    if (st.loading) return;
    st.loading = true;
    api('GET').then(function (j) {
      st.loading = false;
      collect();
      var runs = j.runs || {};
      outbox.forEach(function (p) {
        var list = runs[p.process] || (runs[p.process] = []);
        if (!list.some(function (r) { return r.uid === p.uid; })) list.push({ uid: p.uid, sop: p.sop, rev: p.rev, by: p.by, start: p.start, end: p.end, done: p.done, total: p.total, skipped: p.skipped, note: p.note });
      });
      Object.keys(runs).forEach(function (k) { runs[k].sort(function (a, b) { return a.end - b.end; }); runs[k] = runs[k].slice(-200); });
      SOPRUNS = runs; // eslint-disable-line no-global-assign -- the Studio's run log (classic-script global)
      try { if (typeof cpRefreshAll === 'function') cpRefreshAll(); } catch (e) { /* not ready */ }
    }, function () { st.loading = false; /* keep what is shown */ });
  }

  try { localStorage.removeItem('sandman-sop-runs'); } catch (e) { /* ignore */ }
  load();
  send();
  setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js)
  window.addEventListener('orbix-db-change', function (e) { if ((e.detail && e.detail.path || '').indexOf('/api/sop-runs/') === 0) load(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { load(); send(); } });
  window.addEventListener('online', send);
})();
