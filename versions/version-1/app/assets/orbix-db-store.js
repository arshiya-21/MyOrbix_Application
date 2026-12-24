/* MyOrbix 24 Dec · the customer's page data is kept in their database, not only in this browser.
   Maintenance (equipment, plans, work orders, stock, settings), Master Data and Store stock, material checks, KPI
   documents, Trace settings and the Studio's templates, own equipment and gateways used to live only in localStorage.
   The screens still read and write localStorage, so this script, loaded first on each page:
   - puts the database copy into localStorage before any screen starts (the shell gets it with the page as
     window.ORBIX_STORE; a page opened on its own asks GET /api/store);
   - when a screen saves one of those values, sends only the parts that changed (PUT /api/store/<key>), so two people
     editing different work orders or fields do not overwrite each other;
   - keeps changes not yet on the server in an outbox in this browser and sends them again later, so a dropped
     network loses nothing.
   - live: the page listens to /api/store/events; another user's save is put into localStorage at once and the
     screens are told (a 'storage' event, which the screens already redraw on), so nobody has to reload. Other saves
     through the API (check records, SOP runs, connections, ...) are passed on as an 'orbix-db-change' event.
   Data this browser kept before 24 Dec, for the signed-in company, is sent up once when the database has none.
   Removing a value in the browser does not delete it from the database. Does nothing without a signed-in company. */
(function () {
  'use strict';
  if (window.ORBIX_DB_STORE) return;
  var MODES = {
    'orbix-mpm-v1': 'docs', 'orbix-mnt-v2': 'fields', 'orbix-matcheck': 'fields', 'orbix.kpi.v1': 'fields',
    oxTrace8: 'fields', 'sandman-templates': 'whole', 'sandman-equip-lib': 'whole', 'sandman-gw': 'whole'
  };
  var RETRY_MS = 5000;
  var LS;
  try { LS = window.localStorage; } catch (e) { return; }
  var setRaw = Storage.prototype.setItem, getRaw = Storage.prototype.getItem, delRaw = Storage.prototype.removeItem;
  function get(k) { try { return getRaw.call(LS, k); } catch (e) { return null; } }
  function put(k, v) { try { setRaw.call(LS, k, v); return true; } catch (e) { console.warn('MyOrbix: this browser could not keep ' + k, e); return false; } }
  function del(k) { try { delRaw.call(LS, k); } catch (e) { /* ignore */ } }
  function parse(s) { try { return s == null ? null : JSON.parse(s); } catch (e) { return null; } }

  /* ---- who: the shell's preload, the shell this page sits in, or ask the server (page opened on its own) */
  var boot = null, viaShell = false;
  if (window.ORBIX_STORE && window.ORBIX_STORE.c) boot = window.ORBIX_STORE;
  else {
    try { var t = window.top; if (t !== window && t.ORBIX_STORE && t.ORBIX_STORE.c) { boot = t.ORBIX_STORE; viaShell = true; } } catch (e) { /* other origin */ }
    if (!boot) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', '/api/store', false); // before the page's own scripts read localStorage
        x.setRequestHeader('Accept', 'application/json');
        x.send(null);
        if (x.status === 200) { var r = JSON.parse(x.responseText); if (r && r.c) boot = { c: r.c, ok: true, data: r.data || {} }; }
      } catch (e) { /* not signed in, or offline: the page works from this browser as before */ }
    }
  }
  if (!boot) return;
  var C = String(boot.c);
  // one id per browser tab (shared by its frames): our own saves come back on the live stream and are skipped
  var CLIENT = (function () { try { if (viaShell && window.top.ORBIX_DB_STORE) return window.top.ORBIX_DB_STORE.client; } catch (e) { /* ignore */ }
    return 't' + Math.random().toString(36).slice(2, 12); })();
  var OUTBOX = 'orbix-store-outbox#c' + C, OWNER = 'orbix-store-owner';

  // kept per company in the browser: Maintenance and Trace (the Studio's own key for Trace, assets/orbix-trace.js)
  function localKey(k) { return k === 'orbix-mpm-v1' || k === 'oxTrace8' ? k + '#c' + C : k; }
  var BYLOCAL = {};
  Object.keys(MODES).forEach(function (k) { BYLOCAL[localKey(k)] = k; });

  /* ---- a value as parts, the same way the server keeps it (myorbix-db/lib/app-store.js) */
  function split(k, v) {
    var out = {}, m = MODES[k];
    if (m === 'docs') {
      var d = v && typeof v === 'object' && v.docs && typeof v.docs === 'object' ? v.docs : {};
      Object.keys(d).forEach(function (p) { out['d:' + p] = JSON.stringify(d[p]); });
      out.meta = JSON.stringify({ v: v && v.v != null ? v.v : 1 });
    } else if (m === 'fields' && v && typeof v === 'object' && !Array.isArray(v)) {
      Object.keys(v).forEach(function (f) { if (v[f] !== undefined) out['f:' + f] = JSON.stringify(v[f]); });
    } else out[''] = JSON.stringify(v);
    return out;
  }
  function join(k, parts) {
    var m = MODES[k];
    if (m === 'docs') {
      var docs = {}, ver = 1;
      Object.keys(parts).forEach(function (p) {
        if (p === 'meta') { var o = parse(parts[p]); if (o && o.v != null) ver = o.v; } else if (p.indexOf('d:') === 0) docs[p.slice(2)] = JSON.parse(parts[p]);
      });
      return { v: ver, docs: docs };
    }
    if (Object.prototype.hasOwnProperty.call(parts, '')) return JSON.parse(parts['']);
    var o2 = {};
    Object.keys(parts).forEach(function (p) { if (p.indexOf('f:') === 0) o2[p.slice(2)] = JSON.parse(parts[p]); });
    return o2;
  }
  function diff(k, before, after) {
    var a = before == null ? {} : split(k, before), b = after == null ? {} : split(k, after), out = {}, n = 0;
    Object.keys(b).forEach(function (p) { if (a[p] !== b[p]) { out[p] = b[p]; n++; } });
    Object.keys(a).forEach(function (p) { if (!(p in b)) { out[p] = null; n++; } });
    return n ? out : null;
  }
  function patch(k, value, changes) {
    var parts = value == null ? {} : split(k, value);
    Object.keys(changes).forEach(function (p) { if (changes[p] == null) delete parts[p]; else parts[p] = changes[p]; });
    return join(k, parts);
  }

  /* ---- outbox: changes not yet on the server, kept in this browser */
  function outbox() { var o = parse(get(OUTBOX)); return o && typeof o === 'object' ? o : {}; }
  function addOutbox(k, changes) {
    var o = outbox(), cur = o[k] || {};
    Object.keys(changes).forEach(function (p) { cur[p] = changes[p]; });
    o[k] = cur;
    put(OUTBOX, JSON.stringify(o));
  }
  function dropOutbox(k, sent) {
    var o = outbox(), cur = o[k];
    if (!cur) return;
    Object.keys(sent).forEach(function (p) { if (cur[p] === sent[p]) delete cur[p]; });
    if (Object.keys(cur).length) o[k] = cur; else delete o[k];
    if (Object.keys(o).length) put(OUTBOX, JSON.stringify(o)); else del(OUTBOX);
  }

  /* ---- 1. the database copy into localStorage (the shell, or a page opened on its own; not again in each frame) */
  if (!viaShell && boot.ok) {
    var data = boot.data || {}, ob = outbox(), owner = get(OWNER), first = [];
    Object.keys(MODES).forEach(function (k) {
      var lk = localKey(k), pend = ob[k];
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        var v = data[k];
        if (pend) { try { v = patch(k, v, pend); } catch (e) { /* keep the server's */ } }
        put(lk, JSON.stringify(v));
        return;
      }
      var local = parse(get(lk));
      if (local == null) return;
      // nothing in the database yet: what this browser has is sent up once, if it is this company's
      var mine = lk !== k ? true
        : k === 'orbix-mnt-v2' ? !!(local && local.owner === 'c' + C)
        : (owner === C || owner == null);
      if (mine) first.push(k); else del(lk);
    });
    put(OWNER, C);
    first.forEach(function (k) { addOutbox(k, split(k, parse(get(localKey(k))))); });
  }

  /* ---- 2. what each screen saves goes to the server */
  var base = {}, sending = {}, retryT = 0;
  Object.keys(BYLOCAL).forEach(function (lk) { base[lk] = get(lk); });

  function send(k, keepalive) {
    var o = outbox()[k];
    if (!o || !Object.keys(o).length || sending[k]) return;
    var body = JSON.stringify({ changes: o });
    sending[k] = true;
    fetch('/api/store/' + encodeURIComponent(k), {
      method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Orbix-Client': CLIENT }, body: body,
      keepalive: !!keepalive && body.length < 60000
    }).then(function (r) {
      sending[k] = false;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      dropOutbox(k, o);
      if (outbox()[k]) send(k);
    }).catch(function () {
      sending[k] = false;
      clearTimeout(retryT);
      retryT = setTimeout(flushAll, RETRY_MS);
    });
  }
  function flushAll() { Object.keys(outbox()).forEach(function (k) { if (MODES[k]) send(k); }); }

  // a screen saved one of the values: the parts that changed go to the outbox and are sent straight away
  function capture(lk) {
    var k = BYLOCAL[lk], now = get(lk);
    if (now === base[lk] || now == null) return;
    var ch = null;
    try { ch = diff(k, parse(base[lk]), parse(now)); } catch (e) { ch = null; }
    base[lk] = now;
    if (ch) { addOutbox(k, ch); send(k); }
  }
  Storage.prototype.setItem = function (k, v) {
    var r = setRaw.apply(this, arguments);
    if (this === LS && Object.prototype.hasOwnProperty.call(BYLOCAL, String(k))) capture(String(k));
    return r;
  };
  // another page of this browser (a frame, another tab) changed a value: that is now the copy changes are made on
  window.addEventListener('storage', function (e) {
    if (e.storageArea && e.storageArea !== LS) return;
    if (e.key && Object.prototype.hasOwnProperty.call(BYLOCAL, e.key)) base[e.key] = get(e.key);
  });
  // leaving the page: what is waiting is captured and sent now
  function leave() {
    Object.keys(outbox()).forEach(function (k) { if (MODES[k]) send(k, true); });
  }
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') leave(); });
  window.addEventListener('online', flushAll);

  /* ---- 3. live: other users' saves, straight into localStorage, and the screens are told */
  function tell(lk, oldRaw, newRaw) {
    // frames and other tabs get the browser's own 'storage' event; this window does not, so it gets one made here
    try { window.dispatchEvent(new StorageEvent('storage', { key: lk, oldValue: oldRaw, newValue: newRaw, storageArea: LS, url: location.href })); } catch (e) { /* old browser */ }
  }
  function applyRemote(k, value, changes) {
    var lk = localKey(k), oldRaw = get(lk), next;
    try { next = changes ? patch(k, parse(oldRaw), changes) : value; } catch (e) { return; }
    var mine = outbox()[k];
    if (mine) { try { next = patch(k, next, mine); } catch (e) { /* keep theirs */ } } // our unsent edits stay on top
    var raw = JSON.stringify(next);
    if (raw === oldRaw) return;
    if (!put(lk, raw)) return;
    base[lk] = raw;
    tell(lk, oldRaw, raw);
  }
  function eachWindow(w, fn) {
    try { fn(w); } catch (e) { /* ignore */ }
    for (var i = 0; i < w.frames.length; i++) { try { if (w.frames[i].document) eachWindow(w.frames[i], fn); } catch (e) { /* other origin */ } }
  }
  function apiChanged(path) {
    eachWindow(window, function (w) { w.dispatchEvent(new w.CustomEvent('orbix-db-change', { detail: { path: path } })); });
  }
  // read the database copy again (one key, or all) and put it in place
  function reload(only) {
    fetch('/api/store', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.data) return;
        Object.keys(MODES).forEach(function (k) { if ((!only || only === k) && Object.prototype.hasOwnProperty.call(j.data, k)) applyRemote(k, j.data[k], null); });
      }).catch(function () {});
  }
  var live = null, liveOk = false;
  function listen() {
    if (typeof EventSource === 'undefined') return;
    live = new EventSource('/api/store/events');
    live.onopen = function () {
      // what changed between the page being made and now (or during a break) is read again; what waits here is sent
      reload();
      liveOk = true; flushAll();
    };
    live.onerror = function () { liveOk = false; };
    live.onmessage = function (e) {
      var m = parse(e.data);
      if (!m) return;
      if (m.t === 'store' && MODES[m.key]) {
        if (m.client && m.client === CLIENT) return;
        if (m.big || !m.changes) reload(m.key); else applyRemote(m.key, null, m.changes);
      } else if (m.t === 'api' && m.path) apiChanged(m.path);
    };
  }
  if (!viaShell) { setTimeout(flushAll, 0); listen(); }
  window.ORBIX_DB_STORE = { customer: C, client: CLIENT, flush: flushAll, pending: function () { return outbox(); }, live: function () { return !!liveOk; } };
})();
