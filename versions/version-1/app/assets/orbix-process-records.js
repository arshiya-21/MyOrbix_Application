/* MyOrbix 23 Dec · Process & checks records in the customer's database (/api/process-records).
   Loaded at the end of studio.html, after orbix-loop-sync.js. Before this the Studio kept manual check records
   (CPLOG, localStorage 'sandman-cp-log') and signed-off SOP runs (SOPRUNS, 'sandman-sop-runs') in the browser only.
   Now:
   - the line's records come from the server when the Studio opens, again every minute and when the tab is shown,
     so every user of the line sees the same records;
   - each new check or SOP run is sent to the server straight away; until the server has it, it waits in an
     outbox in this browser (localStorage), so nothing is lost when the network drops;
   - the Studio's made-up demo records (R. Patil, S. Kulkarni …) are no longer created.
   Uses the Studio's own globals: CPLOG, SOPRUNS, cpSaveLog, logEv, cpEnsureHistory, cpDemoRecords, cpAlerts,
   cpRefreshAll, toast. Does nothing outside MyOrbix (no window.ORBIX_STUDIO or no line). */
(function () {
  'use strict';
  var C = window.ORBIX_STUDIO;
  if (!C || !C.customer || !C.line || typeof CPLOG === 'undefined' || typeof SOPRUNS === 'undefined') return;

  var REFRESH_MS = 60000;
  var RETRY_MS = 15000;
  var BATCH = 200;
  var FRESH_MS = 120000; // a record newer than this (and without a uid) was just entered by this user
  var KEEP_PER_ITEM = 500;
  var q = new URLSearchParams(location.search);
  var proc = (q.get('process') || 'sand').toLowerCase();
  var API = '/api/process-records/' + C.line + '/' + encodeURIComponent(proc);
  var OUTBOX = 'orbix-records-outbox#c' + C.customer + '#l' + C.line + '#' + proc;
  var openedAt = Date.now();
  var st = { loading: false, sending: false, retry: 0, warned: false, loaded: false };

  function readOutbox() {
    try { var o = JSON.parse(localStorage.getItem(OUTBOX) || 'null'); if (o && o.checks && o.runs) return o; } catch (e) { /* unreadable: start empty */ }
    return { checks: [], runs: [] };
  }
  function writeOutbox(o) { try { localStorage.setItem(OUTBOX, JSON.stringify(o)); } catch (e) { /* storage full: it is still in memory */ } }
  var outbox = readOutbox();

  function newUid() {
    var b = new Uint8Array(10);
    crypto.getRandomValues(b);
    return 'r' + Array.prototype.map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }
  function say(msg) { try { if (typeof toast === 'function') toast(msg); } catch (e) { /* no toast */ } }
  function redraw() {
    try { if (typeof cpAlerts === 'function') cpAlerts(); } catch (e) { /* not ready */ }
    try { if (typeof cpRefreshAll === 'function') cpRefreshAll(); } catch (e) { /* not ready */ }
  }

  /* ---- the demo record makers: off in MyOrbix (real records come from the database) ---- */
  window.cpEnsureHistory = function () {};
  window.cpDemoRecords = function () {};

  /* ---- new records: picked up whenever the Studio saves its check log or logs an event ---- */
  function collect() {
    var now = Date.now(), from = Math.max(openedAt, now - FRESH_MS) - 5000, found = 0;
    Object.keys(CPLOG).forEach(function (item) {
      (CPLOG[item] || []).forEach(function (r) {
        if (!r || r.uid || !(r.t >= from && r.t <= now + 60000)) return;
        r.uid = newUid();
        outbox.checks.push({ uid: r.uid, item: item, t: r.t, v: r.v == null ? null : r.v, ok: r.ok, by: r.by, note: r.note || '' });
        found++;
      });
    });
    Object.keys(SOPRUNS).forEach(function (pid) {
      (SOPRUNS[pid] || []).forEach(function (r) {
        if (!r || r.uid || !(r.end >= from && r.end <= now + 60000)) return;
        r.uid = newUid();
        outbox.runs.push({ uid: r.uid, process: pid, sop: r.sop, rev: r.rev, by: r.by, start: r.start, end: r.end, done: r.done, total: r.total, skipped: r.skipped, note: r.note || '' });
        found++;
      });
    });
    if (found) { writeOutbox(outbox); send(); }
  }
  window.cpSaveLog = function () { collect(); }; // replaces the browser-only save
  var origLogEv = window.logEv;
  if (typeof origLogEv === 'function') {
    window.logEv = function () {
      var out = origLogEv.apply(this, arguments);
      setTimeout(collect, 0); // an SOP run is logged right after it is added to SOPRUNS
      return out;
    };
  }

  function signedOut() { try { sessionStorage.setItem('orbix_out', '1'); var t = window.top || window; t.location.href = '/home?next=' + encodeURIComponent(t.location.pathname.replace(/^\//, '') + t.location.search); } catch (e) { /* cross-frame */ } }
  function api(method, body) {
    return fetch(API, {
      method: method, credentials: 'same-origin', cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (j) {
        if (res.status === 401) signedOut();
        if (!res.ok) { var e = new Error(j.error || ('Server answered ' + res.status)); e.status = res.status; throw e; }
        return j;
      });
    });
  }

  /* ---- sending the outbox ---- */
  function send() {
    if (st.sending || (!outbox.checks.length && !outbox.runs.length)) return;
    st.sending = true;
    clearTimeout(st.retry);
    var checks = outbox.checks.slice(0, BATCH), runs = outbox.runs.slice(0, Math.max(0, BATCH - checks.length));
    api('POST', { checks: checks, runs: runs }).then(function () {
      var sent = {};
      checks.concat(runs).forEach(function (r) { sent[r.uid] = 1; });
      outbox.checks = outbox.checks.filter(function (r) { return !sent[r.uid]; });
      outbox.runs = outbox.runs.filter(function (r) { return !sent[r.uid]; });
      writeOutbox(outbox);
      st.warned = false;
      st.sending = false;
      if (outbox.checks.length || outbox.runs.length) send();
    }, function (err) {
      st.sending = false;
      if (err.status === 400) {
        // the server refused these records (not valid): drop them so they do not block the rest
        var bad = {};
        checks.concat(runs).forEach(function (r) { bad[r.uid] = 1; });
        outbox.checks = outbox.checks.filter(function (r) { return !bad[r.uid]; });
        outbox.runs = outbox.runs.filter(function (r) { return !bad[r.uid]; });
        writeOutbox(outbox);
        say('Record not saved: ' + err.message);
        return;
      }
      if (!st.warned) { st.warned = true; say('Saved on this device · it is sent to the server when the connection is back'); }
      st.retry = setTimeout(send, RETRY_MS);
    });
  }

  /* ---- loading the line's records ---- */
  function merge(server, pending, keyOf) {
    var out = {};
    Object.keys(server).forEach(function (k) { out[k] = server[k].slice(); });
    pending.forEach(function (p) {
      var k = keyOf(p), list = out[k] || (out[k] = []);
      if (list.some(function (r) { return r.uid === p.uid; })) return;
      list.push(p);
    });
    return out;
  }
  function load() {
    if (st.loading) return;
    st.loading = true;
    api('GET').then(function (j) {
      st.loading = false;
      collect(); // anything entered while the answer was on its way
      var checks = merge(j.checks || {}, outbox.checks.map(function (c) {
        var r = { uid: c.uid, t: c.t, v: c.v, by: c.by, note: c.note, item: c.item };
        if (c.ok != null) r.ok = c.ok;
        return r;
      }), function (c) { return c.item; });
      Object.keys(checks).forEach(function (k) {
        checks[k] = checks[k].map(function (r) { delete r.item; return r; })
          .sort(function (a, b) { return a.t - b.t; }).slice(-KEEP_PER_ITEM);
      });
      var runs = merge(j.runs || {}, outbox.runs.map(function (r) {
        return { uid: r.uid, sop: r.sop, rev: r.rev, by: r.by, start: r.start, end: r.end, done: r.done, total: r.total, skipped: r.skipped, note: r.note, process: r.process };
      }), function (r) { return r.process; });
      Object.keys(runs).forEach(function (k) {
        runs[k] = runs[k].map(function (r) { delete r.process; return r; })
          .sort(function (a, b) { return a.end - b.end; }).slice(-200);
      });
      CPLOG = checks;
      SOPRUNS = runs;
      st.loaded = true;
      redraw();
    }, function (err) {
      st.loading = false;
      if (!st.loaded) {
        // keep showing nothing made-up: the line's records could not be read yet
        CPLOG = {};
        SOPRUNS = {};
        redraw();
        say('Process & checks records could not be loaded: ' + err.message);
      }
    });
  }

  // records kept by the old browser-only Studio are not this line's records: they are replaced by the database's
  try { localStorage.removeItem('sandman-cp-log'); localStorage.removeItem('sandman-sop-runs'); localStorage.setItem('sandman-cp-hist', '2'); } catch (e) { /* ignore */ }
  load();
  send();
  setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { load(); send(); } });
  window.addEventListener('online', send);
  window.ORBIX_RECORDS_RELOAD = load;
})();
