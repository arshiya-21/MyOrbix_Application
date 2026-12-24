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
  // action icons: SandMan's own pictures (themes/img/misc), copied to /mosa/img; fixed names only, never data
  var ICONS = { details: 1, database: 1, lines: 1, modules: 1, subscription: 1, admin: 1, users: 1, activity: 1, disable: 1, enable: 1 };
  /** One action icon button: title shown on hover, label read out with the customer's name. */
  function iconBtn(icon, label, forWhom, onClick, cls) {
    var b = el('button', 'act' + (cls ? ' ' + cls : ''));
    b.type = 'button'; b.title = label; b.setAttribute('aria-label', label + ' - ' + forWhom);
    if (ICONS[icon]) b.innerHTML = '<img src="/mosa/img/' + icon + '.png" width="18" height="18" alt="">';
    b.addEventListener('click', function (e) { e.stopPropagation(); onClick(); });
    return b;
  }
  /** On / off slider (role=switch): on = enabled. Clicking asks onToggle(makeOn); the list is redrawn after a change. */
  function activeSwitch(isOn, forWhom, onToggle) {
    var label = isOn ? 'Enabled - click to disable' : 'Disabled - click to enable';
    var b = el('button', 'sw' + (isOn ? ' on' : ''));
    b.type = 'button'; b.title = label;
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(isOn));
    b.setAttribute('aria-label', 'Customer active - ' + forWhom);
    b.appendChild(el('span', 'knob'));
    b.addEventListener('click', function (e) { e.stopPropagation(); onToggle(!isOn); });
    return b;
  }
  // the customer's own pages (SandMan opens each setting as a page of its own)
  var SECTIONS = { details: 'Customer Details', database: 'DB Settings', lines: 'Line Settings', modules: 'Modules',
    subscription: 'Customer Subscription', admin: 'Customer Admin', users: 'Users', activity: 'User Activity' };
  var section = 'details'; // the customer page open now
  var backTo = 'listView'; // where Back goes from a customer page

  function dbNameFrom(typed) {
    var s = String(typed || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    if (!s) return '';
    return /_orbix$/.test(s) ? s : s + '_orbix';
  }

  // ---- sign-in / shell ---------------------------------------------------------------
  var HOME = '/mosa/home', BASE = '/mosa/admin/';
  var PAGES = { dashView: 'dashboard', listView: 'customers', reqView: 'requests', liteView: 'lite_modules', eqView: 'equipment', vlibView: 'video_library' };
  var following = false; // true while opening the screen named in the address (no new history entry)
  function showSignin() {
    // the screens live under /mosa/admin/; signed out (or session ended) -> the sign-in page, as SandMan
    if (location.pathname !== HOME) { location.replace(HOME); return; }
    $('console').hidden = true; $('signin').hidden = false; $('lu').focus();
  }
  function showConsole(admin) {
    $('signin').hidden = true; $('console').hidden = false;
    $('who').textContent = admin.userName;
    $('whoFull').textContent = 'Signed in as ' + (admin.name ? admin.name + ' (' + admin.userName + ')' : admin.userName);
    openFromAddress();
  }
  /** Opens the screen named in the address bar: /mosa/admin/dashboard, customers, customers/<pkey>[/<page>], requests, lite_modules. */
  function openFromAddress() {
    var p = location.pathname.replace(/\/+$/, '');
    var one = /^\/mosa\/admin\/customers\/(\d{1,9})(?:\/([a-z]+))?$/.exec(p);
    var page = p.indexOf(BASE) === 0 ? p.slice(BASE.length) : 'dashboard';
    following = true;
    var done = function () { following = false; };
    if (one) return openCustomer(Number(one[1]), '', SECTIONS[one[2]] ? one[2] : 'details').then(function () { if (!current) openList(); }).then(done, done);
    if (page === 'customers') openList();
    else if (page === 'requests') $('reqBtn').click();
    else if (page === 'lite_modules') $('liteBtn').click();
    else if (page === 'equipment') $('eqBtn').click();
    else if (page === 'video_library') $('vlibBtn').click();
    else window.MOSA.openDashboard();
    done();
  }
  window.addEventListener('popstate', function () { if (!$('console').hidden) openFromAddress(); });
  /** Shows one screen and marks its item in the top menu (the customer screen belongs to Customers). */
  var VIEWS = ['dashView', 'listView', 'detailView', 'reqView', 'liteView', 'eqView', 'vlibView'];
  function showOnly(id) {
    var was = VIEWS.filter(function (v) { return !$(v).hidden; })[0];
    if (id === 'detailView' && was && was !== 'detailView') backTo = was;
    VIEWS.forEach(function (v) { $(v).hidden = v !== id; });
    var want = BASE + (id === 'detailView' ? (current && current.pkey ? 'customers/' + current.pkey + '/' + section : 'customers') : PAGES[id]);
    if (location.pathname !== want) history[following ? 'replaceState' : 'pushState'](null, '', want);
    var menu = id === 'detailView' ? 'listView' : id;
    [].forEach.call(document.querySelectorAll('.menu [data-view], .menu [data-group]'), function (b) {
      var on = b.dataset.group ? b.dataset.group.split(' ').indexOf(menu) >= 0 : b.dataset.view === menu;
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    closeMenus();
    window.scrollTo(0, 0);
  }

  // header drop-downs (Others, the user menu): open on click, close on a click elsewhere or Escape
  function closeMenus(except) {
    [].forEach.call(document.querySelectorAll('.top .dd'), function (d) {
      if (d === except) return;
      d.querySelector('.dd-m').hidden = true; d.querySelector('.dd-t').setAttribute('aria-expanded', 'false');
    });
  }
  [].forEach.call(document.querySelectorAll('.top .dd'), function (d) {
    var t = d.querySelector('.dd-t'), m = d.querySelector('.dd-m');
    t.addEventListener('click', function (e) {
      e.stopPropagation(); closeMenus(d);
      m.hidden = !m.hidden; t.setAttribute('aria-expanded', m.hidden ? 'false' : 'true');
    });
    m.addEventListener('click', function () { closeMenus(); });
  });
  document.addEventListener('click', function () { closeMenus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(); });
  $('lpEye').addEventListener('click', function () {
    var pw = $('lp'), isShown = pw.type === 'password';
    pw.type = isShown ? 'text' : 'password';
    this.setAttribute('aria-pressed', String(isShown));
    this.setAttribute('aria-label', isShown ? 'Hide password' : 'Show password');
    pw.focus();
  });
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); show($('loginErr'), '');
    if (!$('lu').value.trim() || !$('lp').value) { show($('loginErr'), 'Enter the user name and password.'); return; }
    busy($('loginBtn'), true, 'Signing in…');
    api('POST', 'login', { userName: $('lu').value.trim(), password: $('lp').value }).then(function (b) {
      $('lp').value = ''; $('lp').type = 'password'; location.replace(BASE + 'dashboard'); // as SandMan: always the dashboard after sign-in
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
  function day(iso) {
    return iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-') : '';
  }
  // as SandMan's customers_info: contact details, the active subscription, and the action icons
  function renderList(customers) {
    var tb = $('rows'); tb.textContent = '';
    $('count').textContent = customers.length + (customers.length === 1 ? ' customer' : ' customers');
    if (!customers.length) {
      var tr0 = el('tr'); var td0 = el('td', 'empty', 'No customers yet. Use "Add customer".'); td0.colSpan = 8; tr0.appendChild(td0); tb.appendChild(tr0); return;
    }
    customers.forEach(function (c) {
      var tr = el('tr');
      var name = el('td', 'cname');
      if (c.logoVersion) { var lg = el('img', 'list-logo'); lg.alt = ''; lg.loading = 'lazy'; lg.src = '/mosa/api/customers/' + c.pkey + '/logo?v=' + c.logoVersion; name.appendChild(lg); }
      name.appendChild(el('b', null, c.name));
      name.appendChild(el('small', 'mut', ' ' + (c.fullVersion ? 'Full' : 'Lite')));
      if (!c.isActive) { name.appendChild(document.createTextNode(' ')); name.appendChild(chip('bad', 'Disabled')); }
      tr.appendChild(name);
      tr.appendChild(el('td', null, c.director));
      tr.appendChild(el('td', null, c.address));
      tr.appendChild(el('td', 'nowrap', c.phone));
      tr.appendChild(el('td', null, c.email));
      tr.appendChild(el('td', 'nowrap', c.subscription ? day(c.subscription.start) : ''));
      tr.appendChild(el('td', 'nowrap', c.subscription ? day(c.subscription.end) : ''));
      var acts = el('td', 'acts-c');
      Object.keys(SECTIONS).forEach(function (k) {
        acts.appendChild(iconBtn(k, SECTIONS[k], c.name, function () { openCustomer(c.pkey, '', k); }));
      });
      acts.appendChild(activeSwitch(c.isActive, c.name, function (makeOn) { setActive(c, makeOn); }));
      tr.appendChild(acts);
      tb.appendChild(tr);
    });
  }
  /** Enable / disable from the list (SandMan's Disable / Enable icon and its confirm). */
  function setActive(c, makeActive) {
    var q = makeActive
      ? 'Do you want to Enable "' + c.name + '"? Its users can sign in again.'
      : 'Do you want to Disable "' + c.name + '"? All its users are turned off and signed out.';
    if (!window.confirm(q)) return;
    show($('pageErr'), '');
    api('POST', 'customers/' + c.pkey + '/active', { active: makeActive }).then(function (b) {
      okMsg('"' + c.name + '" is now ' + (makeActive ? 'enabled' : 'disabled') + ' (' + b.users + ' users ' + (makeActive ? 'turned on' : 'turned off') + ').');
      return api('GET', 'customers').then(function (r) { renderList(r.customers); });
    }, function (x) { show($('pageErr'), x.message); });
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
  /** tab: details | database | lines | modules | subscription | admin (default: the one open now). */
  function openCustomer(pkey, message, tab) {
    show($('pageErr'), '');
    var same = current && current.pkey === pkey; // a reload stays on the same page
    return api('GET', 'customers/' + pkey).then(function (b) {
      current = b.customer;
      section = tab || (same ? section : 'details');
      showOnly('detailView');
      renderCustomer();
      selectTab(section);
      okMsg(message || '');
    }, function (x) { show($('pageErr'), x.message); });
  }
  function reload(message) { return openCustomer(current.pkey, message); }
  $('backBtn').addEventListener('click', function () {
    show($('okMsg'), '');
    if (backTo === 'dashView') window.MOSA.openDashboard(); else openList();
  });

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
  function selectTab(name) {
    section = SECTIONS[name] ? name : 'details';
    $('secTitle').textContent = SECTIONS[section];
    $('activeBtn').hidden = section !== 'details';
    var want = BASE + 'customers/' + current.pkey + '/' + section;
    if (!$('detailView').hidden && location.pathname !== want) history.replaceState(null, '', want);
    Array.prototype.forEach.call(tabs, function (o) {
      var on = o.dataset.tab === section; o.setAttribute('aria-selected', on ? 'true' : 'false');
      $('tab-' + o.dataset.tab).hidden = !on;
    });
  }
  Array.prototype.forEach.call(tabs, function (t) {
    t.addEventListener('click', function () { selectTab(t.dataset.tab); });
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
    showDetails(c); editDetails(false);
  }
  // read-only view, as SandMan Customer Information (text only, never HTML from data)
  function line(box, label, value, href) {
    if (!value) return;
    var p = el('p', 'det-l');
    if (label) p.appendChild(el('span', 'det-k', label + ': '));
    if (href) { var a = el('a', null, value); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; p.appendChild(a); }
    else p.appendChild(document.createTextNode(value));
    box.appendChild(p);
  }
  function showDetails(c) {
    var i = c.info || {}, top = $('detTop'), box = $('detContact');
    top.textContent = ''; box.textContent = '';
    var web = String(c.website || '').trim();
    line(top, 'Director', i.managingDir);
    line(top, 'Website', web, /^https?:\/\//i.test(web) ? web : '');
    if (!i.managingDir && !web) line(top, '', 'No director or website saved yet.');
    var b = el('p', 'det-l det-name', c.name + (i.shortName ? ' (' + i.shortName + ')' : '')); box.appendChild(b);
    line(box, '', [i.address1, i.address2].filter(Boolean).join(', '));
    line(box, '', [i.city, i.state, i.country].filter(Boolean).join(', '));
    line(box, '', i.zip);
    line(box, 'Phone', i.phone1); line(box, 'Phone', i.phone2);
    line(box, 'E-mail', i.email1); line(box, 'E-mail', i.email2);
    line(box, 'Time zone', i.timezone); line(box, 'Currency', i.currency);
    line(box, 'Version', c.fullVersion ? 'Full' : 'Lite');
    if (c.logo) {
      var p = el('p', 'det-l'); p.appendChild(el('span', 'det-k', 'Company logo: '));
      var img = el('img', 'det-logo'); img.alt = c.name + ' logo'; img.src = '/mosa/api/customers/' + c.pkey + '/logo?v=' + c.logo.version;
      p.appendChild(img); box.appendChild(p);
    } else line(box, 'Company logo', 'none');
  }
  function editDetails(on) {
    $('detShow').hidden = on; $('detForm').hidden = !on;
    if (on) $('i_managingDir').focus();
  }
  $('detEditBtn').addEventListener('click', function () { editDetails(true); });
  $('detCancel').addEventListener('click', function () { fillDetails(current); show($('tab-details').querySelector('[data-err]'), ''); });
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
  /** Days left of a line's subscription: amber from 30 days, red once ended, as the Subscription tab. */
  function daysLeft(days) {
    if (days == null) return el('span', 'none', 'No dates');
    if (days < 0) return chip('bad', 'Ended ' + (-days) + 'd ago');
    if (days <= 30) return chip('warn', days + (days === 1 ? ' day' : ' days'));
    return document.createTextNode(days + ' days');
  }
  function renderLines(c) {
    var tb = $('lineRows'); tb.textContent = '';
    if (!c.lines.length) { var tr0 = el('tr'); var td0 = el('td', 'empty', 'No lines yet.'); td0.colSpan = 8; tr0.appendChild(td0); tb.appendChild(tr0); }
    c.lines.forEach(function (l) {
      var tr = el('tr');
      tr.appendChild(el('td', 'mono', String(l.linePkey)));
      // name, description and subscription dates are edited in the row; Save stores what changed
      var nm = el('input'); nm.value = l.name; nm.maxLength = 160; nm.setAttribute('aria-label', 'Name of line ' + l.linePkey);
      var ds = el('input'); ds.value = l.description || ''; ds.maxLength = 500; ds.placeholder = 'Optional'; ds.setAttribute('aria-label', 'Description of line ' + l.linePkey);
      var tnm = el('td', 'ln-name'); tnm.appendChild(nm); tr.appendChild(tnm);
      var tds = el('td', 'ln-desc'); tds.appendChild(ds); tr.appendChild(tds);
      // subscription dates: same save as the Subscription tab (line-dates)
      var sd = el('input'); sd.type = 'date'; sd.value = l.startDate || ''; sd.setAttribute('aria-label', 'Start date for ' + l.name);
      var ed = el('input'); ed.type = 'date'; ed.value = l.endDate || ''; ed.setAttribute('aria-label', 'End date for ' + l.name);
      var tsd = el('td', 'dt'); tsd.appendChild(sd); tr.appendChild(tsd);
      var ted = el('td', 'dt'); ted.appendChild(ed); tr.appendChild(ted);
      var tdl = el('td'); tdl.appendChild(daysLeft(l.daysLeft)); tr.appendChild(tdl);
      var st = el('td'); st.appendChild(l.isActive ? chip('on', 'Active') : chip('off', 'Inactive')); tr.appendChild(st);
      var act = el('td'); act.style.whiteSpace = 'nowrap';
      var sv = el('button', 'btn small', 'Save'); sv.type = 'button';
      sv.addEventListener('click', function () {
        var err = $('tab-lines').querySelector('[data-err]');
        var name = nm.value.trim(), desc = ds.value.trim();
        var detailsChanged = name !== l.name || desc !== (l.description || '');
        var datesChanged = sd.value !== (l.startDate || '') || ed.value !== (l.endDate || '');
        if (!name) { show(err, 'Enter the name of line ' + l.linePkey + '.'); nm.focus(); return; }
        if (datesChanged && (!sd.value || !ed.value)) { show(err, 'Choose both dates for ' + name + '.'); return; }
        if (datesChanged && ed.value < sd.value) { show(err, 'The end date of ' + name + ' is before its start date.'); return; }
        if (!detailsChanged && !datesChanged) { show(err, 'Nothing changed for ' + name + '.'); return; }
        run($('tab-lines'), sv, 'Saving…', function () {
          var base = 'customers/' + current.pkey;
          var first = detailsChanged ? api('POST', base + '/lines/' + l.linePkey, { name: name, description: desc }) : Promise.resolve();
          return first
            .then(function () { return datesChanged ? api('POST', base + '/line-dates/' + l.pkey, { startDate: sd.value, endDate: ed.value }) : null; })
            .then(function () { return reload('Saved ' + name + '.'); });
        });
      });
      act.appendChild(sv);
      var b = el('button', 'btn ghost small', l.isActive ? 'Make inactive' : 'Make active'); b.type = 'button';
      b.addEventListener('click', function () {
        run($('tab-lines'), b, 'Saving…', function () {
          return api('POST', 'customers/' + current.pkey + '/lines/' + l.linePkey + '/active', { active: !l.isActive })
            .then(function () { return reload('Line "' + l.name + '" is now ' + (l.isActive ? 'inactive' : 'active') + '.'); });
        });
      });
      b.style.marginLeft = '6px';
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
    iconBtn: iconBtn, SECTIONS: SECTIONS,
    current: function () { return current; } };

  // wait for the other console scripts (dashboard, requests, plans) before choosing the first screen
  function boot() { api('GET', 'me').then(function (b) { showConsole(b.admin); }, showSignin); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
