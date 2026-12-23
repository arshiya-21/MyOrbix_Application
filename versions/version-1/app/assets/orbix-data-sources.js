/* MyOrbix 23 Dec · Process View data sources and live values.
   Loaded at the end of studio.html, after orbix-loop-sync.js.
   - Data › Data sources lists the line's connections from Data Management › Data Connection (no demo servers);
     Test connection, Test connections and the table browser ask the server, which dials the plant database.
   - Readings linked to one of them show the plant's newest value, polled every POLL_MS while the page is visible.
     The server decides which tables and columns to read from the saved loop; the browser sends only line + process.
   Uses the Studio's globals: sources, SRC, SRC_TYPES, catalog, testSource, sourceEdit, sourcesForm, dbFetchTables,
   dbList, srcOptions, dbBlockHTML, chipFor, renderHeader, REG, VAL, DBT, LW, ensureVal, openModal, closeModal,
   toast, esc, $, $$, lwRender, renderProps, renderAll. Does nothing outside MyOrbix. */
(function () {
  'use strict';
  var C = window.ORBIX_STUDIO;
  if (!C || !C.customer || !C.line || typeof sources !== 'function' || typeof catalog !== 'function') return;

  var POLL_MS = 5000;
  var proc = (new URLSearchParams(location.search).get('process') || 'sand').toLowerCase();
  var API = '/api/data-sources/' + C.line;
  var LIVE_API = '/api/live/' + C.line + '/' + encodeURIComponent(proc);
  var TYPE = { mysql: 'mysql', mariadb: 'mysql', postgres: 'postgres', sqlserver: 'mssql', azuresql: 'mssql' };
  var ENGINE = { mysql: 'MySQL', mariadb: 'MariaDB', postgres: 'PostgreSQL', sqlserver: 'SQL Server', azuresql: 'Azure SQL' };

  var LIST = [];        // the line's connections, in the Studio's source shape
  var loaded = false;
  var canManage = false;
  var SCHEMA = {};      // source id → { st: 'loading'|'ok'|'error', tables, msg, promise }
  var STATE = {};       // reading id → { st: 'live'|'stale'|'err', at, msg }
  var lastPoll = { at: 0, ok: false, error: '' };

  var orig = {
    catalog: window.catalog, testSource: window.testSource, sourceEdit: window.sourceEdit, sourcesForm: window.sourcesForm,
    dbFetchTables: window.dbFetchTables, dbList: window.dbList, srcOptions: window.srcOptions, dbBlockHTML: window.dbBlockHTML,
    chipFor: window.chipFor, renderHeader: window.renderHeader
  };
  var isOurs = function (id) { return typeof id === 'string' && id.indexOf('conn_') === 0; };
  var e = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  function signedOut() { try { sessionStorage.setItem('orbix_out', '1'); var t = window.top || window; t.location.href = '/home?next=' + encodeURIComponent(t.location.pathname.replace(/^\//, '') + t.location.search); } catch (e) { /* cross-frame */ } }
  function call(method, url, body) {
    return fetch(url, { method: method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (b) {
          if (r.status === 401) signedOut();
          if (!r.ok) throw new Error(b.error || 'The server did not answer. Try again.');
          return b;
        });
      });
  }

  function toStudio(s) {
    return {
      id: s.id, connection: s.connection, name: s.label, type: TYPE[s.engine] || 'mysql', engine: s.engine,
      host: s.host, port: s.port, db: s.database, user: s.username, poll: POLL_MS / 1000, timeout: 10, cred: 'server',
      tunnel: s.tunnel, lastTest: s.lastTest, registered: true
    };
  }

  /* ------------------------------------------------------------------ the line's connections */
  function loadSources() {
    return call('GET', API).then(function (j) {
      LIST = (j.sources || []).map(toStudio);
      canManage = !!j.canManage;
      loaded = true;
      LIST.forEach(function (s) { if (SCHEMA[s.id] && SCHEMA[s.id].st === 'error') delete SCHEMA[s.id]; });
      refreshUi();
      return LIST;
    }).catch(function (err) { loaded = true; if (window.toast) toast('Data sources: ' + err.message); return LIST; });
  }

  window.sources = function () { return LIST; };

  function cnt(id) { var n = 0; for (var k in REG) if (REG[k] && REG[k].link && REG[k].link.src === id) n++; return n; }

  /** Tables and columns of one connection, from the server (which keeps them a few minutes). */
  function loadSchema(id, fresh) {
    var s = SCHEMA[id];
    if (s && !fresh && (s.st === 'ok' || s.st === 'loading')) return s.promise;
    var src = LIST.filter(function (x) { return x.id === id; })[0];
    if (!src) return Promise.reject(new Error('This data source no longer exists.'));
    s = SCHEMA[id] = { st: 'loading', tables: [], msg: '' };
    s.promise = call('GET', API + '/' + src.connection + '/schema' + (fresh ? '?fresh=1' : '')).then(function (j) {
      s.st = 'ok'; s.tables = j.tables || [];
      return s;
    }, function (err) {
      s.st = 'error'; s.msg = err.message;
      throw err;
    });
    s.promise.then(refreshUi, refreshUi);
    return s.promise;
  }

  function refreshUi() {
    try { if (LW && document.querySelector('#mbox .lw-steps')) lwRender(); } catch (x) { /* wizard closed */ }
    try { if (typeof renderProps === 'function') renderProps(); } catch (x) { /* panel not ready */ }
    try { window.renderHeader(); } catch (x) { /* header not ready */ }
  }

  /* ------------------------------------------------------------------ the Studio's hooks */
  window.catalog = function (src) {
    if (!src || !src.registered) return orig.catalog(src);
    var s = SCHEMA[src.id];
    if (!s || s.st !== 'ok') { if (!s || s.st !== 'loading') loadSchema(src.id).catch(function () {}); }
    var tables = s && s.st === 'ok' ? s.tables : [];
    return [{ name: src.db, label: 'Database', tables: tables.map(function (t) { return Object.assign({}, t, { label: 'Table' }); }) }];
  };

  window.dbFetchTables = function (srcId, db) {
    if (!isOurs(srcId)) return orig.dbFetchTables(srcId, db);
    var c = (DBT.cache[srcId + '|' + db] = { st: 'loading', tables: [], msg: '' });
    return loadSchema(srcId).then(function (s) { c.st = 'ok'; c.tables = s.tables; return c; },
      function (err) { c.st = 'error'; c.msg = err.message || 'The tables could not be read.'; return c; });
  };

  // the demo "customer default database" is not a MyOrbix source: only Data Connection's connections are offered
  window.dbList = function () { return orig.dbList().filter(function (d) { return d.src !== 'customer'; }); };
  window.srcOptions = function (cur, withInherit, inheritLabel) {
    return orig.srcOptions(cur, withInherit, inheritLabel).replace(/<option value="customer"[^>]*>[^<]*<\/option>/, '');
  };
  window.dbBlockHTML = function (b, ed) {
    var sel = b && b.props && b.props.dbsel;
    var gone = sel && isOurs(sel.src) && loaded && !LIST.some(function (s) { return s.id === sel.src; }); // e.g. a connection deleted in Digital Loop
    if (b && b.props && (!sel || sel.src === 'customer' || gone)) {
      var first = LIST[0];
      b.props.dbsel = first ? { src: first.id, db: first.db, table: '' } : { src: '', db: '', table: '' };
    }
    return orig.dbBlockHTML(b, ed);
  };

  window.testSource = function (s, el) {
    if (!s || !s.registered) return orig.testSource(s, el);
    if (!el) return;
    el.innerHTML = '<span class="tx1">Testing…</span>';
    call('POST', API + '/' + s.connection + '/test', {}).then(function (r) {
      if (r.source) LIST = LIST.map(function (x) { return x.id === s.id ? toStudio(r.source) : x; });
      el.innerHTML = r.ok
        ? '<span class="tx0">✓ Connected' + (r.tableCount != null ? ' · ' + r.tableCount + ' tables' : '') + (r.version ? ' · ' + e(r.version.slice(0, 60)) : '') + '</span>' +
          (r.canWrite ? '<br><span class="tx2">This account can change data. Use a read-only account.</span>' : '')
        : '<span class="tx3">✕ ' + e(r.error || 'Could not connect.') + '</span>';
      if (r.ok) loadSchema(s.id, true).catch(function () {});
    }).catch(function (err) { el.innerHTML = '<span class="tx3">✕ ' + e(err.message) + '</span>'; });
  };

  function manage() {
    try {
      var top = window.parent;
      if (top && top !== window && typeof top.ORBIX_CONN_OPEN === 'function' && top.ORBIX_CONN_OPEN()) return;
    } catch (x) { /* not inside the MyOrbix shell */ }
    toast('Your company admin adds data connections in Data Management › Data Connection.');
  }
  window.sourceEdit = function () { closeModal(); manage(); };

  function testedText(s) {
    if (!s.lastTest) return '<span class="note">Not tested yet</span>';
    var when = new Date(s.lastTest.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return s.lastTest.ok ? '<span class="tx0">● Connected</span> <span class="note">' + e(when) + '</span>'
      : '<span class="tx3" title="' + e(s.lastTest.error || '') + '">● Failed</span> <span class="note">' + e(when) + '</span>';
  }

  window.sourcesForm = function (back) {
    var body = !loaded ? '<div class="note">Loading data sources…</div>'
      : !LIST.length
        ? '<div class="src" style="grid-column:1/-1"><b>No data connections for this line yet.</b><div class="note" style="margin-top:6px">' +
          (canManage ? 'Add the plant database in Data Management › Data Connection. It then appears here for every loop of this line.'
            : 'Ask your company admin to add the plant database in Data Management › Data Connection.') + '</div></div>'
        : LIST.map(function (s) {
          var sch = SCHEMA[s.id];
          return '<div class="src"><div class="src-h"><span class="src-i">' + (SRC_TYPES[s.type] ? SRC_TYPES[s.type].icon : '🗄') + '</span><div style="min-width:0"><b>' + e(s.name) + '</b>' +
            '<div class="note mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + e(ENGINE[s.engine] || s.engine) + ' · ' + e(s.host) + ':' + e(s.port) + ' / ' + e(s.db) + (s.tunnel ? ' · SSH' : '') + '</div></div></div>' +
            '<div class="note">' + cnt(s.id) + ' reading(s) linked · ' + testedText(s) + (sch && sch.st === 'ok' ? ' · ' + sch.tables.length + ' tables' : '') + '</div>' +
            '<div class="src-a"><button class="sb" data-xt="' + e(s.id) + '">Test connection</button><span class="note" id="xt_' + e(s.id) + '"></span></div></div>';
        }).join('');
    openModal('<div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Data sources</h3><span class="note">Plant databases this line reads live values from, set in Data Management › Data Connection.</span></div>' +
      '<div class="src-g">' + body + '</div>' +
      '<div class="note" style="margin-top:10px">Passwords stay on the MyOrbix server. Readings linked to a source show its newest row, refreshed every ' + POLL_MS / 1000 + ' s; unlinked readings keep demo values.</div>' +
      '<div class="mact">' + (back ? '<button class="ib" id="xsBack">Back to linking</button>' : '') + '<button class="ib" id="xsRe">Refresh</button>' +
      (canManage ? '<button class="ib" id="xsMan">Manage connections</button>' : '') + '<button class="ib pri" id="xsOk">Done</button></div>', 'xl');
    $('#xsOk').onclick = function () { closeModal(); window.renderHeader(); };
    $('#xsRe').onclick = function () { loadSources().then(function () { window.sourcesForm(back); }); };
    if ($('#xsMan')) $('#xsMan').onclick = function () { closeModal(); manage(); };
    if (back && $('#xsBack')) $('#xsBack').onclick = back;
    $$('#mbox [data-xt]').forEach(function (b) {
      b.onclick = function () { window.testSource(SRC(b.dataset.xt), document.getElementById('xt_' + b.dataset.xt)); };
    });
  };

  window.chipFor = function (t) {
    if (!t || !t.link || !isOurs(t.link.src)) return orig.chipFor(t);
    if (!SRC(t.link.src)) return '<span class="ix-chip err">Source removed</span>';
    var s = STATE[t.id];
    if (!s) return '<span class="ix-chip live"><i></i>Linked</span>';
    if (s.st === 'live') return '<span class="ix-chip live" title="' + e(s.at ? 'Plant record ' + s.at : 'Live') + '"><i></i>Live</span>';
    if (s.st === 'stale') return '<span class="ix-chip demo" title="' + e(s.msg || 'The plant database did not answer: last value kept') + '">Stale</span>';
    return '<span class="ix-chip err" title="' + e(s.msg || '') + '">No data</span>';
  };

  window.renderHeader = function () {
    orig.renderHeader.apply(this, arguments);
    try {
      var tags = Object.keys(REG), linked = 0, live = 0;
      tags.forEach(function (id) { var l = REG[id].link; if (l && isOurs(l.src)) { linked++; if (STATE[id] && STATE[id].st === 'live') live++; } });
      $('#gwTxt').textContent = LIST.length + (LIST.length === 1 ? ' data source' : ' data sources') + ' · ' + linked + '/' + tags.length + ' readings linked · ' +
        (linked ? (lastPoll.error ? 'server not answering' : live + ' live') : 'demo values');
    } catch (x) { /* header not ready */ }
  };

  /* ------------------------------------------------------------------ live values */
  function linkedIds() {
    var out = [];
    for (var id in REG) { var l = REG[id] && REG[id].link; if (l && isOurs(l.src)) out.push(id); }
    return out;
  }

  function apply(d) {
    var now = Date.now(), textChanged = false, id, x, V, t;
    var stale = !!d.stale;
    for (id in d.values) {
      t = REG[id];
      if (!t || !t.link || !isOurs(t.link.src)) continue;
      ensureVal(id);
      V = VAL[id]; x = d.values[id];
      if (typeof x.v === 'number' && isFinite(x.v)) {
        V.v = V.x = x.v;
        if (t.txt && !t.states) { t.txt = ''; textChanged = true; }
      } else if (x.v != null) {
        if (t.txt !== String(x.v)) { t.txt = String(x.v); textChanged = true; }
      }
      V.ts = now; // the demo stops moving a reading that has a real value
      V.at = x.at;
      STATE[id] = { st: stale ? 'stale' : 'live', at: x.at, msg: d.error || '' };
    }
    for (id in d.errors) {
      t = REG[id];
      if (!t || !t.link || !isOurs(t.link.src) || (d.values && d.values[id])) continue;
      ensureVal(id);
      V = VAL[id];
      if (!STATE[id] || STATE[id].st === 'err') V.v = V.x = null; // never had a real value: show "—", not a demo number
      V.ts = now;
      STATE[id] = { st: STATE[id] && STATE[id].st !== 'err' ? 'stale' : 'err', at: STATE[id] && STATE[id].at, msg: d.errors[id] };
    }
    if (textChanged && typeof renderAll === 'function') renderAll();
  }

  var inFlight = false;
  function poll() {
    if (inFlight || document.hidden) return;
    if (!linkedIds().length) { if (lastPoll.error) { lastPoll.error = ''; window.renderHeader(); } return; }
    inFlight = true;
    call('GET', LIVE_API).then(function (d) {
      apply(d);
      lastPoll = { at: Date.now(), ok: true, error: '' };
    }).catch(function (err) {
      lastPoll = { at: Date.now(), ok: false, error: err.message };
      linkedIds().forEach(function (id) { if (STATE[id] && STATE[id].st === 'live') STATE[id].st = 'stale'; if (VAL[id]) VAL[id].ts = Date.now(); });
    }).then(function () { inFlight = false; window.renderHeader(); });
  }
  setInterval(poll, POLL_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });

  /* ------------------------------------------------------------------ Data ribbon: Test connections */
  function testAll() {
    if (!LIST.length) { toast('No data connections for this line yet'); return; }
    toast('Testing ' + LIST.length + ' data source' + (LIST.length === 1 ? '' : 's') + '…');
    Promise.all(LIST.map(function (s) {
      return call('POST', API + '/' + s.connection + '/test', {}).then(function (r) { return r.ok; }, function () { return false; });
    })).then(function (ok) {
      var n = ok.filter(Boolean).length;
      toast(n + ' of ' + LIST.length + ' data sources connected');
      loadSources();
    });
  }
  function hookRibbon() { var b = document.getElementById('dTest'); if (b) b.onclick = testAll; }

  /* ------------------------------------------------------------------ start */
  hookRibbon();
  loadSources().then(function () { setTimeout(poll, 300); });
  // a connection added on Data Connection (other frame) shows here when the Studio is looked at again
  window.ORBIX_SOURCES_RELOAD = function () { loadSources.at = Date.now(); return loadSources(); }; // called by Data Management › Data Connection
  window.addEventListener('focus', function () { if (Date.now() - (loadSources.at || 0) > 15000) { loadSources.at = Date.now(); loadSources(); } });
})();
