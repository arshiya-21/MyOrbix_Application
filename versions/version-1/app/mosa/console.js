/* MyOrbix super admin console (/mosa/home sign-in, /mosa/admin/<page> screens): customers, their database, lines and admin.
   Talks to /mosa/api/... (server/mosa-api.mjs). All data is shown with textContent. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var INFO = ['shortName', 'managingDir', 'timezone', 'address1', 'address2', 'city', 'state', 'country', 'zip',
    'email1', 'email2', 'currency', 'phone1', 'phone2'];
  var current = null; // the customer open in the detail view

  // ---- helpers ------------------------------------------------------------------
  function api(method, path, body) {
    return fetch('/mosa/api/' + path, {
      method: method, credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.status === 401 && path !== 'login') { showSignin(); }
        if (!r.ok) { var e = new Error(b.error || 'Something went wrong. Try again.'); e.status = r.status; throw e; }
        return b;
      });
    });
  }
  function show(el, text) { if (!el) return; el.textContent = text || ''; el.classList.toggle('on', !!text); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function chip(kind, text) { return el('span', 'chip ' + kind, text); }
  function okMsg(text) { show($('okMsg'), text); show($('pageErr'), ''); if (text) window.scrollTo({ top: 0, behavior: 'smooth' }); }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.dataset.busy = label || 'Saving…'; btn.textContent = btn.dataset.busy; btn.disabled = true; }
    else {
      // put the old label back only if nothing re-drew the button meanwhile (e.g. Lock -> Unlock)
      if (btn.textContent === btn.dataset.busy) btn.textContent = btn.dataset.label;
      btn.disabled = false;
    }
  }
  /** Runs fn() for a form/panel with its error box and busy button handled. */
  function run(panel, btn, label, fn) {
    var err = panel.querySelector('[data-err]') || $('pageErr');
    show(err, ''); show($('okMsg'), '');
    busy(btn, true, label);
    return fn().catch(function (x) { if (x.status !== 401) show(err, x.message); })
      .then(function () { busy(btn, false); });
  }
  function dbNameFrom(typed) {
    var s = String(typed || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    if (!s) return '';
    return /_orbix$/.test(s) ? s : s + '_orbix';
  }

  // ---- sign-in / shell ---------------------------------------------------------------
  var HOME = '/mosa/home', BASE = '/mosa/admin/';
  var PAGES = { dashView: 'dashboard', listView: 'customers', reqView: 'requests', liteView: 'lite_modules' };
  var following = false; // true while opening the screen named in the address (no new history entry)
  function showSignin() {
    // the screens live under /mosa/admin/; signed out (or session ended) -> the sign-in page, as SandMan
    if (location.pathname !== HOME) { location.replace(HOME); return; }
    $('console').hidden = true; $('signin').hidden = false; $('lu').focus();
  }
  function showConsole(admin) {
    $('signin').hidden = true; $('console').hidden = false;
    $('who').textContent = admin.name ? admin.name + ' (' + admin.userName + ')' : admin.userName;
    openFromAddress();
  }
  /** Opens the screen named in the address bar: /mosa/admin/dashboard, customers, customers/<pkey>, requests, lite_modules. */
  function openFromAddress() {
    var p = location.pathname.replace(/\/+$/, '');
    var one = /^\/mosa\/admin\/customers\/(\d{1,9})$/.exec(p);
    var page = p.indexOf(BASE) === 0 ? p.slice(BASE.length) : 'dashboard';
    following = true;
    var done = function () { following = false; };
    if (one) return openCustomer(Number(one[1])).then(function () { if (!current) openList(); }).then(done, done);
    if (page === 'customers') openList();
    else if (page === 'requests') $('reqBtn').click();
    else if (page === 'lite_modules') $('liteBtn').click();
    else window.MOSA.openDashboard();
    done();
  }
  window.addEventListener('popstate', function () { if (!$('console').hidden) openFromAddress(); });
  /** Shows one screen and marks its item in the top menu (the customer screen belongs to Customers). */
  var VIEWS = ['dashView', 'listView', 'detailView', 'reqView', 'liteView'];
  function showOnly(id) {
    VIEWS.forEach(function (v) { $(v).hidden = v !== id; });
    var want = BASE + (id === 'detailView' ? (current && current.pkey ? 'customers/' + current.pkey : 'customers') : PAGES[id]);
    if (location.pathname !== want) history[following ? 'replaceState' : 'pushState'](null, '', want);
    var menu = id === 'detailView' ? 'listView' : id;
    [].forEach.call(document.querySelectorAll('.menu [data-view]'), function (b) {
      if (b.dataset.view === menu) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  }
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); show($('loginErr'), '');
    if (!$('lu').value.trim() || !$('lp').value) { show($('loginErr'), 'Enter the user name and password.'); return; }
    busy($('loginBtn'), true, 'Signing in…');
    api('POST', 'login', { userName: $('lu').value.trim(), password: $('lp').value }).then(function (b) {
      $('lp').value = ''; location.replace(BASE + 'dashboard'); // as SandMan: always the dashboard after sign-in
    }, function (x) { show($('loginErr'), x.message); $('lp').value = ''; $('lp').focus(); })
      .then(function () { busy($('loginBtn'), false); });
  });
  var toHome = function () { location.replace(HOME); };
  $('logout').addEventListener('click', function () { api('POST', 'logout').then(toHome, toHome); });

  // ---- customer list ---------------------------------------------------------------
  function openList() {
    current = null;
    showOnly('listView');
    show($('pageErr'), '');
    api('GET', 'customers').then(function (b) { renderList(b.customers); }, function (x) { show($('pageErr'), x.message); });
  }
  function renderList(customers) {
    var tb = $('rows'); tb.textContent = '';
    $('count').textContent = customers.length + (customers.length === 1 ? ' customer' : ' customers');
    if (!customers.length) {
      var tr0 = el('tr'); var td0 = el('td', 'empty', 'No customers yet. Use "Add customer".'); td0.colSpan = 5; tr0.appendChild(td0); tb.appendChild(tr0); return;
    }
    customers.forEach(function (c) {
      var tr = el('tr', 'click'); tr.tabIndex = 0; tr.setAttribute('role', 'link');
      var name = el('td', 'cname');
      if (c.logoVersion) { var lg = el('img', 'list-logo'); lg.alt = ''; lg.loading = 'lazy'; lg.src = '/mosa/api/customers/' + c.pkey + '/logo?v=' + c.logoVersion; name.appendChild(lg); }
      name.appendChild(el('b', null, c.name)); tr.appendChild(name);
      var st = el('td'); st.appendChild(c.isActive ? chip('on', 'Active') : chip('bad', 'Inactive')); tr.appendChild(st);
      tr.appendChild(el('td', null, c.fullVersion ? 'Full' : 'Lite'));
      tr.appendChild(el('td', 'mono', c.dbName || '—'));
      tr.appendChild(c.admin ? el('td', null, c.admin.userName + (c.admin.name ? ' · ' + c.admin.name : '')) : el('td', 'none', 'No admin yet'));
      var open = function () { openCustomer(c.pkey); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') open(); });
      tb.appendChild(tr);
    });
  }

  // add customer
  $('addBtn').addEventListener('click', function () {
    ['nName', 'nWeb', 'nDb'].forEach(function (id) { $(id).value = ''; });
    $('nLine').value = 'Line 1'; $('nVer').value = '0'; $('nDbOut').textContent = '—';
    show($('addErr'), ''); $('addForm').hidden = false; $('nName').focus();
  });
  $('addCancel').addEventListener('click', function () { $('addForm').hidden = true; });
  function updateDbOut() { $('nDbOut').textContent = dbNameFrom($('nDb').value || $('nName').value) || '—'; }
  $('nName').addEventListener('input', updateDbOut);
  $('nDb').addEventListener('input', updateDbOut);
  $('addForm').addEventListener('submit', function (e) {
    e.preventDefault(); show($('addErr'), '');
    var body = { name: $('nName').value.trim(), website: $('nWeb').value.trim(), dbName: $('nDb').value.trim(),
      lineName: $('nLine').value.trim(), fullVersion: $('nVer').value === '1' };
    if (!body.name || !body.lineName) { show($('addErr'), 'Enter the customer name and the first line name.'); return; }
    busy($('addSave'), true, 'Creating database…');
    api('POST', 'customers', body).then(function (b) {
      $('addForm').hidden = true;
      openCustomer(b.pkey, 'Customer "' + body.name + '" created with database ' + b.dbName + '. Next: create its admin.');
    }, function (x) { show($('addErr'), x.message); }).then(function () { busy($('addSave'), false); });
  });

  // ---- one customer -------------------------------------------------------------------
  function openCustomer(pkey, message) {
    show($('pageErr'), '');
    return api('GET', 'customers/' + pkey).then(function (b) {
      current = b.customer;
      showOnly('detailView');
      renderCustomer();
      okMsg(message || '');
    }, function (x) { show($('pageErr'), x.message); });
  }
  function reload(message) { return openCustomer(current.pkey, message); }
  $('backBtn').addEventListener('click', function () { show($('okMsg'), ''); openList(); });

  function renderCustomer() {
    var c = current;
    $('cName').textContent = c.name;
    var st = $('cStatus'); st.textContent = ''; st.appendChild(c.isActive ? chip('on', 'Active') : chip('bad', 'Inactive'));
    var ab = $('activeBtn');
    ab.textContent = c.isActive ? 'Make inactive' : 'Make active';
    ab.className = 'btn small ' + (c.isActive ? 'danger' : '');
    var meta = $('cMeta'); meta.textContent = '';
    [c.fullVersion ? 'Full version' : 'Lite version', c.db ? 'Database ' + c.db.dbName : 'No database',
      c.lines.length + (c.lines.length === 1 ? ' line' : ' lines'), c.users + (c.users === 1 ? ' user' : ' users'),
      'Customer pkey ' + c.pkey].forEach(function (t) { meta.appendChild(el('span', null, t)); });
    fillDetails(c); fillDatabase(c); renderLines(c); renderAdmin(c);
    document.dispatchEvent(new CustomEvent('mosa:customer', { detail: c }));
  }

  // tabs
  var tabs = document.querySelectorAll('.tabs [role=tab]');
  Array.prototype.forEach.call(tabs, function (t) {
    t.addEventListener('click', function () {
      Array.prototype.forEach.call(tabs, function (o) {
        var on = o === t; o.setAttribute('aria-selected', on ? 'true' : 'false');
        $('tab-' + o.dataset.tab).hidden = !on;
      });
    });
  });

  // active / inactive (SandMan disable_customer)
  $('activeBtn').addEventListener('click', function () {
    var makeActive = !current.isActive;
    var q = makeActive
      ? 'Make "' + current.name + '" active? Its users can sign in again.'
      : 'Make "' + current.name + '" inactive? All its users are turned off and signed out, and nobody from this customer can sign in.';
    if (!window.confirm(q)) return;
    var btn = $('activeBtn');
    run($('detailView'), btn, 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/active', { active: makeActive }).then(function (b) {
        return reload('"' + current.name + '" is now ' + (makeActive ? 'active' : 'inactive') + ' (' + b.users + ' users ' + (makeActive ? 'turned on' : 'turned off') + ').');
      });
    });
  });

  // details tab
  function fillDetails(c) {
    $('dName').value = c.name; $('dWeb').value = c.website; $('dVer').value = c.fullVersion ? '1' : '0';
    INFO.forEach(function (k) { $('i_' + k).value = c.info[k] || ''; });
  }
  $('tab-details').addEventListener('submit', function (e) {
    e.preventDefault();
    var info = {}; INFO.forEach(function (k) { info[k] = $('i_' + k).value; });
    var body = { name: $('dName').value, website: $('dWeb').value, fullVersion: $('dVer').value === '1', info: info };
    run(this, this.querySelector('[type=submit]'), 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/details', body).then(function () { return reload('Customer details saved.'); });
    });
  });

  // database tab (SandMan db_settings)
  function fillDatabase(c) {
    var d = c.db || { host: 'localhost', port: 3306, dbName: '', username: '', hasPassword: false };
    $('bHost').value = d.host; $('bPort').value = d.port; $('bName').value = d.dbName; $('bUser').value = d.username; $('bPass').value = '';
    $('bPassHint').textContent = d.hasPassword ? 'A password is saved. Leave empty to keep it.' : 'No password saved yet.';
    show($('tab-database').querySelector('[data-ok]'), '');
  }
  function dbBody() {
    return { host: $('bHost').value, port: $('bPort').value, dbName: $('bName').value, username: $('bUser').value, password: $('bPass').value };
  }
  function dbResult(r) { return 'Connected: ' + r.tables + ' tables' + (r.hasLines ? '' : ' (no MyOrbix tables found)') + '.'; }
  $('bTest').addEventListener('click', function () {
    var panel = $('tab-database'); var okBox = panel.querySelector('[data-ok]');
    show(okBox, '');
    run(panel, $('bTest'), 'Testing…', function () {
      return api('POST', 'customers/' + current.pkey + '/db/test', dbBody()).then(function (r) { show(okBox, dbResult(r)); });
    });
  });
  $('tab-database').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!window.confirm('Save these database settings for "' + current.name + '"? MyOrbix will use this connection for all of this customer\'s data.')) return;
    var body = dbBody();
    run(this, this.querySelector('[type=submit]'), 'Testing and saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/db', body).then(function (r) { return reload('Database settings saved. ' + dbResult(r)); });
    });
  });

  // lines tab
  function renderLines(c) {
    var tb = $('lineRows'); tb.textContent = '';
    if (!c.lines.length) { var tr0 = el('tr'); var td0 = el('td', 'empty', 'No lines yet.'); td0.colSpan = 5; tr0.appendChild(td0); tb.appendChild(tr0); }
    c.lines.forEach(function (l) {
      var tr = el('tr');
      tr.appendChild(el('td', 'mono', String(l.linePkey)));
      tr.appendChild(el('td', null, l.name));
      tr.appendChild(el('td', l.description ? null : 'none', l.description || '—'));
      var st = el('td'); st.appendChild(l.isActive ? chip('on', 'Active') : chip('off', 'Inactive')); tr.appendChild(st);
      var act = el('td'); var b = el('button', 'btn ghost small', l.isActive ? 'Make inactive' : 'Make active'); b.type = 'button';
      b.addEventListener('click', function () {
        run($('tab-lines'), b, 'Saving…', function () {
          return api('POST', 'customers/' + current.pkey + '/lines/' + l.linePkey + '/active', { active: !l.isActive })
            .then(function () { return reload('Line "' + l.name + '" is now ' + (l.isActive ? 'inactive' : 'active') + '.'); });
        });
      });
      act.appendChild(b); tr.appendChild(act); tb.appendChild(tr);
    });
    $('lName').value = ''; $('lDesc').value = '';
  }
  $('lineForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { name: $('lName').value, description: $('lDesc').value };
    if (!body.name.trim()) { show($('tab-lines').querySelector('[data-err]'), 'Enter the line name.'); return; }
    run($('tab-lines'), this.querySelector('[type=submit]'), 'Adding…', function () {
      return api('POST', 'customers/' + current.pkey + '/lines', body).then(function (b) { return reload('Line "' + body.name.trim() + '" added (line pkey ' + b.linePkey + ').'); });
    });
  });

  // customer admin tab
  function fact(k, v) { var d = el('div', 'fact'); d.appendChild(el('div', 'k', k)); var vv = el('div', 'v'); vv.appendChild(v); d.appendChild(vv); return d; }
  function renderAdmin(c) {
    var a = c.admin;
    $('adminCreate').hidden = !!a; $('adminEdit').hidden = !a;
    ['au', 'ae', 'af', 'al', 'ap', 'ac', 'rp', 'rc'].forEach(function (id) { $(id).value = ''; });
    if (!a) return;
    var f = $('adminFacts'); f.textContent = '';
    f.appendChild(fact('User name', document.createTextNode(a.userName)));
    f.appendChild(fact('Account', a.enabled ? chip('on', 'On') : chip('off', 'Off (customer inactive)')));
    f.appendChild(fact('Lock', a.locked ? chip('bad', 'Locked') : chip('on', 'Not locked')));
    f.appendChild(fact('Password', a.mustChangePassword ? chip('warn', 'Must change at sign-in') : document.createTextNode(a.invalidAttempts + ' wrong attempts')));
    $('xu').value = a.userName; $('xe').value = a.email; $('xf').value = a.firstName; $('xl').value = a.lastName; $('xc').value = a.contactNo;
    $('lockText').textContent = a.locked
      ? 'The admin is locked and cannot sign in. Unlocking also clears the wrong-password count.'
      : 'Locking stops the admin signing in and signs them out now (as SandMan). Other users of this customer are not affected.';
    var lb = $('lockBtn'); lb.textContent = a.locked ? 'Unlock admin' : 'Lock admin'; lb.className = 'btn ' + (a.locked ? '' : 'danger');
  }
  $('adminCreate').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { userName: $('au').value.trim(), email: $('ae').value.trim(), firstName: $('af').value.trim(),
      lastName: $('al').value.trim(), password: $('ap').value, confirm: $('ac').value };
    var err = $('tab-admin').querySelector('[data-err]');
    if (!body.userName || !body.email || !body.firstName || !body.password) { show(err, 'Fill in user name, e-mail, first name and the password.'); return; }
    if (body.password !== body.confirm) { show(err, 'The two passwords are not the same.'); return; }
    run($('tab-admin'), this.querySelector('[type=submit]'), 'Creating…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin', body).then(function (b) { return reload('Admin "' + b.userName + '" created. They can sign in at /login.'); });
    });
  });
  $('adminDetails').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { firstName: $('xf').value, lastName: $('xl').value, email: $('xe').value, contactNo: $('xc').value };
    run($('tab-admin'), this.querySelector('[type=submit]'), 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin/details', body).then(function () { return reload('Admin details saved.'); });
    });
  });
  $('adminPassword').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { password: $('rp').value, confirm: $('rc').value };
    var err = $('tab-admin').querySelector('[data-err]');
    if (body.password !== body.confirm) { show(err, 'The two passwords are not the same.'); return; }
    if (!window.confirm('Reset the password of admin "' + current.admin.userName + '"? They will be signed out and must change it at the next sign-in.')) return;
    run($('tab-admin'), this.querySelector('[type=submit]'), 'Resetting…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin/password', body).then(function () { return reload('Password reset. Give the new password to the admin; they must change it at the next sign-in.'); });
    });
  });
  $('lockBtn').addEventListener('click', function () {
    var lock = !current.admin.locked;
    if (lock && !window.confirm('Lock admin "' + current.admin.userName + '"? They are signed out and cannot sign in until unlocked.')) return;
    run($('tab-admin'), $('lockBtn'), 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin/lock', { locked: lock }).then(function () { return reload('Admin ' + (lock ? 'locked' : 'unlocked') + '.'); });
    });
  });

  // shared with console-plan.js (modules and subscriptions)
  $('custBtn').addEventListener('click', function () { show($('okMsg'), ''); openList(); });
  window.MOSA = { api: api, show: show, el: el, chip: chip, run: run, okMsg: okMsg, openList: openList, openCustomer: openCustomer, showOnly: showOnly,
    current: function () { return current; } };

  // wait for the other console scripts (dashboard, requests, plans) before choosing the first screen
  function boot() { api('GET', 'me').then(function (b) { showConsole(b.admin); }, showSignin); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
