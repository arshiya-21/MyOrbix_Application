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
  /** A state in plain words: on, off, warn or bad (only warn and bad are coloured). */
  function chip(kind, text) { return el('span', 'st ' + kind, text); }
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
    var err = errOf(panel);
    show(err, ''); show($('okMsg'), '');
    busy(btn, true, label);
    return fn().catch(function (x) { if (x.status !== 401) show(err, x.message); })
      .then(function () { busy(btn, false); });
  }
  /** The message box of the open side panel, else of the page. */
  function errOf(panel) { return panel.querySelector('dialog[open] [data-err]') || panel.querySelector('[data-err]') || $('pageErr'); }

  // ---- side panels: a form inside a <dialog>, opened and closed by the id of the form ----------
  function open(id) {
    var d = $(id).closest('dialog');
    show(d.querySelector('[data-err]'), '');
    if (!d.open) d.showModal();
    var b = d.querySelector('.body'); if (b) b.scrollTop = 0;
  }
  function shut(id) { var d = $(id).closest('dialog'); if (d.open) d.close(); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-close]');
    if (b) b.closest('dialog').close();
  });

  /** A question in the console's own style. Resolves true / false, or the typed text / null when o.label is given. */
  function ask(o) {
    var d = $('askDlg'), yes = $('askYes'), box = $('askIn');
    $('askT').textContent = o.title; $('askP').textContent = o.text || ''; $('askP').hidden = !o.text;
    yes.textContent = o.yes; yes.className = 'btn' + (o.danger ? ' red' : '');
    $('askBox').hidden = !o.label; $('askL').textContent = o.label || ''; box.value = o.value || '';
    return new Promise(function (done) {
      d.returnValue = '';
      d.addEventListener('close', function () {
        var ok = d.returnValue === 'yes';
        done(o.label ? (ok && box.value.trim() ? box.value.trim() : null) : ok);
      }, { once: true });
      d.showModal(); (o.label ? box : $('askNo')).focus();
    });
  }

  // ---- what can be done with a row: coloured icons with their name on hover ---------------------
  function icon(name) { return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>'; } // fixed names only, never data
  /** list: [icon, name, onClick(button), colour]; colours: o orange, r red, g green, n olive, none = blue. */
  function acts(who, list) {
    var td = el('td', 'ac'), box = el('div');
    list.forEach(function (a) {
      var b = el('button', a[3] || null); b.type = 'button'; b.dataset.tip = a[1]; b.setAttribute('aria-label', a[1] + ': ' + who);
      b.innerHTML = icon(a[0]);
      b.addEventListener('click', function (e) { e.stopPropagation(); a[2](b); });
      box.appendChild(b);
    });
    td.appendChild(box);
    return td;
  }
  /** On / off switch; the page is redrawn after a change. */
  function toggle(on, text, label, onToggle) {
    var b = el('button', 'sw', text); b.type = 'button';
    b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(!!on)); b.setAttribute('aria-label', label);
    b.addEventListener('click', function () { onToggle(b); });
    return b;
  }
  function link(text, go) { var b = el('button', 'rec', text); b.type = 'button'; b.addEventListener('click', function (e) { e.stopPropagation(); go(); }); return b; }
  function cell(content, cls) {
    var td = el('td', cls || null);
    if (content && content.nodeType) td.appendChild(content); else if (content != null) td.textContent = String(content);
    return td;
  }

  // ---- lists: rows in pages of 10, 25, 50 or 100 -------------------------------------------------
  var SIZES = [10, 25, 50, 100];
  /** Fills the table body `id` with rows (tr) and draws the pager `id`P. keep = stay on the page that is open. */
  function list(id, rows, empty, keep) {
    var tb = $(id), bar = $(id + 'P'), heads = [].map.call(tb.closest('table').querySelectorAll('thead th'), function (h) { return h.textContent; });
    var size = bar._size || SIZES[0], at = keep && bar._at ? bar._at : 0;
    function draw(from, focus) {
      if (from >= rows.length) from = Math.max(0, Math.ceil(rows.length / size) - 1) * size;
      bar._at = from; bar._size = size;
      tb.textContent = '';
      if (!rows.length) { var tr = el('tr'), td = el('td', 'empty', empty); td.colSpan = heads.length; tr.appendChild(td); tb.appendChild(tr); }
      rows.slice(from, from + size).forEach(function (r) {
        [].forEach.call(r.cells, function (c, i) { c.dataset.l = heads[i] || ''; });
        tb.appendChild(r);
      });
      bar.textContent = ''; bar.hidden = rows.length <= SIZES[0];
      if (bar.hidden) return;
      var lab = el('label', null, 'Rows per page '), sel = el('select');
      SIZES.forEach(function (n) { sel.appendChild(new Option(String(n), String(n))); }); sel.value = String(size);
      sel.addEventListener('change', function () { size = Number(sel.value); draw(0); });
      lab.appendChild(sel); bar.appendChild(lab);
      bar.appendChild(el('span', null, (from + 1) + '–' + Math.min(from + size, rows.length) + ' of ' + rows.length));
      var pages = Math.ceil(rows.length / size), now = from / size + 1, nav = el('div', 'pages'), last = 0;
      if (pages < 2) return;
      function button(text, page, off) {
        var b = el('button', null, text); b.type = 'button'; b.disabled = !!off;
        if (page === now) b.setAttribute('aria-current', 'page');
        b.addEventListener('click', function () { draw((page - 1) * size, text); });
        nav.appendChild(b);
      }
      button('Previous', now - 1, now === 1);
      for (var i = 1; i <= pages; i++) {
        if (i > 1 && i < pages && Math.abs(i - now) > 1) continue;
        if (last && i - last > 1) nav.appendChild(el('span', null, '…'));
        button(String(i), i); last = i;
      }
      button('Next', now + 1, now === pages);
      bar.appendChild(nav);
      if (focus) [].some.call(nav.children, function (b) { if (b.textContent === focus && !b.disabled) { b.focus({ preventScroll: true }); return true; } return false; });
    }
    draw(at);
  }
  /** "5 Jan 2027" from 2027-01-05 or a full date and time. */
  function date(v) { return v ? new Date(v.length === 10 ? v + 'T00:00:00' : v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; }
  /** Time left of a plan or a line: coloured from 30 days, red once ended. */
  function left(days) {
    if (days == null) return el('span', 'na', 'No end date');
    if (days < 0) return chip('bad', 'Ended ' + (-days) + (days === -1 ? ' day ago' : ' days ago'));
    return chip(days <= 30 ? 'warn' : 'on', days === 0 ? 'Ends today' : days + (days === 1 ? ' day' : ' days'));
  }

  // the customer's own pages (each one has its own address, shown as tabs)
  var SECTIONS = { details: 1, database: 1, lines: 1, modules: 1, subscription: 1, admin: 1, users: 1, activity: 1 };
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
    // the screens live under /mosa/admin/; signed out (or session ended) -> the sign-in page
    if (location.pathname !== HOME) { location.replace(HOME); return; }
    $('console').hidden = true; $('signin').hidden = false; $('lu').focus();
  }
  function showConsole(admin) {
    $('signin').hidden = true; $('console').hidden = false;
    $('who').textContent = admin.name || admin.userName;
    $('whoFull').textContent = admin.name ? admin.userName : 'Super admin';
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
    else if (page === 'equipment' || page.indexOf('equipment/') === 0) $('eqBtn').click(); // the library reads the rest of the address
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
    var deeper = id === 'eqView' && location.pathname.indexOf(want + '/') === 0; // 24 Dec: an Equipment library screen keeps its own address
    if (location.pathname !== want && !deeper) history[following ? 'replaceState' : 'pushState'](null, '', want);
    var menu = id === 'detailView' ? 'listView' : id;
    [].forEach.call(document.querySelectorAll('.menu [data-view]'), function (b) {
      if (b.dataset.view === menu) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    [].forEach.call(document.querySelectorAll('dialog[open]'), function (d) { d.close(); });
    window.scrollTo(0, 0);
  }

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
      $('lp').value = ''; $('lp').type = 'password'; location.replace(BASE + 'dashboard'); // always the dashboard after sign-in
    }, function (x) { show($('loginErr'), x.message); $('lp').value = ''; $('lp').focus(); })
      .then(function () { busy($('loginBtn'), false); });
  });
  var toHome = function () { location.replace(HOME); };
  $('logout').addEventListener('click', function () { api('POST', 'logout').then(toHome, toHome); });

  // ---- customer list ---------------------------------------------------------------
  var customers = [];
  function openList() {
    current = null;
    showOnly('listView');
    show($('pageErr'), '');
    return loadList();
  }
  function loadList(keep) {
    return api('GET', 'customers').then(function (b) { customers = b.customers; renderList(keep); }, function (x) { show($('pageErr'), x.message); });
  }
  function daysTo(ymd) { return ymd ? Math.round((new Date(ymd + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 864e5) : null; }
  function renderList(keep) {
    var q = $('cFind').value.trim().toLowerCase(), ver = $('cVer').value, st = $('cSt').value;
    var hit = customers.filter(function (c) {
      return (!q || [c.name, c.director, c.address, c.phone, c.email].join(' ').toLowerCase().indexOf(q) >= 0) &&
        (!ver || (ver === '1') === !!c.fullVersion) && (!st || (st === '1') === !!c.isActive);
    });
    $('count').textContent = (hit.length === customers.length ? '' : hit.length + ' of ') + customers.length + (customers.length === 1 ? ' customer' : ' customers');
    list('rows', hit.map(function (c) {
      var tr = el('tr'), name = el('td'), end = c.subscription ? c.subscription.end : null, d = daysTo(end);
      if (c.logoVersion) { var lg = el('img', 'list-logo'); lg.alt = ''; lg.loading = 'lazy'; lg.src = '/mosa/api/customers/' + c.pkey + '/logo?v=' + c.logoVersion; name.appendChild(lg); }
      name.appendChild(link(c.name, function () { openCustomer(c.pkey, '', 'details'); }));
      tr.appendChild(name);
      tr.appendChild(cell(c.fullVersion ? 'Full' : 'Lite'));
      tr.appendChild(cell(c.director)); tr.appendChild(cell(c.phone, 'nw')); tr.appendChild(cell(c.email));
      tr.appendChild(cell(end ? chip(d < 0 ? 'bad' : d <= 30 ? 'warn' : 'on', date(end)) : el('span', 'na', 'No plan')));
      tr.appendChild(cell(c.isActive ? chip('on', 'Active') : chip('bad', 'Inactive')));
      tr.appendChild(acts(c.name, [
        ['edit', 'Edit details', function () { openCustomer(c.pkey, '', 'details').then(function () { if (current) editDetails(true); }); }],
        ['users', 'Users', function () { openCustomer(c.pkey, '', 'users'); }, 'n'],
        c.isActive ? ['off', 'Make inactive', function () { setActive(c, false); }, 'r'] : ['on', 'Make active', function () { setActive(c, true); }, 'g']
      ]));
      return tr;
    }), customers.length ? 'No customer matches.' : 'No customers yet. Add the first one.', keep === true);
  }
  $('cFind').addEventListener('input', function () { renderList(); });
  $('cVer').addEventListener('change', function () { renderList(); });
  $('cSt').addEventListener('change', function () { renderList(); });

  function askActive(name, makeActive) {
    return ask(makeActive ? { title: 'Make ' + name + ' active?', text: 'Its users can sign in again.', yes: 'Make active' }
      : { title: 'Make ' + name + ' inactive?', text: 'All its users are signed out now, and nobody from this customer can sign in until you make it active again.', yes: 'Make inactive', danger: true });
  }
  function activeText(name, on, n) { return name + ' is now ' + (on ? 'active' : 'inactive') + '. ' + n + (n === 1 ? ' user' : ' users') + (on ? ' can sign in again.' : ' signed out.'); }
  function setActive(c, makeActive) {
    askActive(c.name, makeActive).then(function (yes) {
      if (!yes) return;
      show($('pageErr'), '');
      return api('POST', 'customers/' + c.pkey + '/active', { active: makeActive }).then(function (b) {
        okMsg(activeText(c.name, makeActive, b.users));
        return loadList(true);
      }, function (x) { show($('pageErr'), x.message); });
    });
  }

  // add customer
  $('addBtn').addEventListener('click', function () {
    ['nName', 'nWeb', 'nDb'].forEach(function (id) { $(id).value = ''; });
    $('nLine').value = 'Line 1'; $('nVer').value = '0'; $('nDbOut').textContent = '—';
    open('addForm'); $('nName').focus();
  });
  function updateDbOut() { $('nDbOut').textContent = dbNameFrom($('nDb').value || $('nName').value) || '—'; }
  $('nName').addEventListener('input', updateDbOut);
  $('nDb').addEventListener('input', updateDbOut);
  $('addForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { name: $('nName').value.trim(), website: $('nWeb').value.trim(), dbName: $('nDb').value.trim(),
      lineName: $('nLine').value.trim(), fullVersion: $('nVer').value === '1' };
    if (!body.name || !body.lineName) { show(errOf(this), 'Enter the customer name and the first line name.'); return; }
    run(this, $('addSave'), 'Creating…', function () {
      return api('POST', 'customers', body).then(function (b) {
        shut('addForm');
        return openCustomer(b.pkey, body.name + ' is created. Next, create its admin.', 'admin');
      });
    });
  });

  // ---- one customer -------------------------------------------------------------------
  /** tab: one of SECTIONS (default: the one open now). */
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
    $('backBtn').textContent = backTo === 'dashView' ? 'Dashboard' : 'Customers';
    var st = $('cStatus'); st.textContent = ''; if (!c.isActive) st.appendChild(chip('bad', 'Inactive'));
    var ab = $('activeBtn');
    ab.textContent = c.isActive ? 'Make inactive' : 'Make active';
    ab.className = 'btn ' + (c.isActive ? 'danger' : '');
    var meta = $('cMeta'); meta.textContent = '';
    [c.fullVersion ? 'Full version' : 'Lite version',
      c.lines.length + (c.lines.length === 1 ? ' line' : ' lines'), c.users + (c.users === 1 ? ' user' : ' users'),
      'Customer no. ' + c.pkey].forEach(function (t) { meta.appendChild(el('span', null, t)); });
    fillDetails(c); fillDatabase(c); renderLines(c); renderAdmin(c);
    document.dispatchEvent(new CustomEvent('mosa:customer', { detail: c }));
  }

  // tabs
  var tabs = document.querySelectorAll('.tabs [role=tab]');
  function selectTab(name) {
    section = SECTIONS[name] ? name : 'details';
    var want = BASE + 'customers/' + current.pkey + '/' + section;
    if (!$('detailView').hidden && location.pathname !== want) history.replaceState(null, '', want);
    Array.prototype.forEach.call(tabs, function (o) {
      var on = o.dataset.tab === section; o.setAttribute('aria-selected', on ? 'true' : 'false'); o.tabIndex = on ? 0 : -1;
      if (on && o.scrollIntoView) o.parentNode.scrollLeft = o.offsetLeft - o.parentNode.offsetLeft - 20;
      $('tab-' + o.dataset.tab).hidden = !on;
    });
  }
  Array.prototype.forEach.call(tabs, function (t, i) {
    t.addEventListener('click', function () { show($('okMsg'), ''); selectTab(t.dataset.tab); });
    t.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      var n = tabs[(i + d + tabs.length) % tabs.length]; selectTab(n.dataset.tab); n.focus();
    });
  });

  // active / inactive
  $('activeBtn').addEventListener('click', function () {
    var makeActive = !current.isActive, name = current.name;
    askActive(name, makeActive).then(function (yes) {
      if (!yes) return;
      return run($('tab-' + section), $('activeBtn'), 'Saving…', function () {
        return api('POST', 'customers/' + current.pkey + '/active', { active: makeActive }).then(function (b) { return reload(activeText(name, makeActive, b.users)); });
      });
    });
  });

  // details tab
  function fillDetails(c) {
    $('dName').value = c.name; $('dWeb').value = c.website; $('dVer').value = c.fullVersion ? '1' : '0';
    INFO.forEach(function (k) { $('i_' + k).value = c.info[k] || ''; });
    showDetails(c); editDetails(false);
  }
  // read-only view (text only, never HTML from data)
  function line(dl, label, value, href) {
    if (!value) return;
    var row = el('div'), dd = el('dd'); row.appendChild(el('dt', null, label));
    if (href) { var a = el('a', null, value); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; dd.appendChild(a); }
    else dd.textContent = value;
    row.appendChild(dd); dl.appendChild(row);
  }
  function showDetails(c) {
    var i = c.info || {}, top = $('detTop'), box = $('detContact'), web = String(c.website || '').trim();
    top.textContent = ''; box.textContent = '';
    line(top, 'Name', c.name); line(top, 'Short name', i.shortName); line(top, 'Director', i.managingDir);
    line(top, 'Website', web, /^https?:\/\//i.test(web) ? web : '');
    line(top, 'Version', c.fullVersion ? 'Full' : 'Lite'); line(top, 'Time zone', i.timezone); line(top, 'Currency', i.currency);
    line(box, 'Address', [i.address1, i.address2, i.city, i.state, i.zip, i.country].filter(Boolean).join(', '));
    line(box, 'Phone', [i.phone1, i.phone2].filter(Boolean).join(', ')); line(box, 'E-mail', [i.email1, i.email2].filter(Boolean).join(', '));
    if (!box.children.length) box.appendChild(el('p', 'na', 'No contact details yet.'));
  }
  function editDetails(on) {
    $('detShow').hidden = on; $('detForm').hidden = !on;
    if (on) $('dName').focus();
  }
  $('detEditBtn').addEventListener('click', function () { editDetails(true); });
  $('detCancel').addEventListener('click', function () { fillDetails(current); show(errOf($('tab-details')), ''); });
  $('tab-details').addEventListener('submit', function (e) {
    e.preventDefault();
    if ($('detForm').hidden) return;
    if (!$('dName').value.trim()) { show(errOf(this), 'Enter the customer name.'); $('dName').focus(); return; }
    var info = {}; INFO.forEach(function (k) { info[k] = $('i_' + k).value; });
    var body = { name: $('dName').value, website: $('dWeb').value, fullVersion: $('dVer').value === '1', info: info };
    run(this, this.querySelector('[type=submit]'), 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/details', body).then(function () { return reload('Details saved.'); });
    });
  });

  // database tab
  function fillDatabase(c) {
    var d = c.db || { host: 'localhost', port: 3306, dbName: '', username: '', hasPassword: false };
    $('bHost').value = d.host; $('bPort').value = d.port; $('bName').value = d.dbName; $('bUser').value = d.username; $('bPass').value = '';
    $('bPassHint').textContent = d.hasPassword ? 'A password is saved. Leave this empty to keep it.' : 'No password is saved yet.';
    show($('tab-database').querySelector('[data-ok]'), '');
  }
  function dbBody() {
    return { host: $('bHost').value, port: $('bPort').value, dbName: $('bName').value, username: $('bUser').value, password: $('bPass').value };
  }
  function dbResult(r) { return r.hasLines ? 'The connection works.' : 'The connection works, but this database has no MyOrbix tables.'; }
  $('bTest').addEventListener('click', function () {
    var panel = $('tab-database'); var okBox = panel.querySelector('[data-ok]');
    show(okBox, '');
    run(panel, $('bTest'), 'Testing…', function () {
      return api('POST', 'customers/' + current.pkey + '/db/test', dbBody()).then(function (r) { show(okBox, dbResult(r)); });
    });
  });
  $('tab-database').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = dbBody(), form = this;
    ask({ title: 'Save the database settings?', text: 'MyOrbix will use this database for everything ' + current.name + ' sees.', yes: 'Save', danger: true }).then(function (yes) {
      if (!yes) return;
      return run(form, form.querySelector('[type=submit]'), 'Saving…', function () {
        return api('POST', 'customers/' + current.pkey + '/db', body).then(function (r) { return reload('Database settings saved. ' + dbResult(r)); });
      });
    });
  });

  // lines tab: name, description and subscription dates of each line are changed in one side panel
  var editLine = null; // the line in the panel, or null for a new one
  function renderLines(c) {
    list('lineRows', c.lines.map(function (l) {
      var tr = el('tr');
      tr.appendChild(cell(link(l.name, function () { lineForm(l); })));
      tr.appendChild(cell(l.description)); tr.appendChild(cell(date(l.startDate), 'nw')); tr.appendChild(cell(date(l.endDate), 'nw'));
      tr.appendChild(cell(left(l.daysLeft)));
      tr.appendChild(cell(l.isActive ? chip('on', 'Active') : chip('off', 'Inactive')));
      tr.appendChild(acts(l.name, [['edit', 'Edit', function () { lineForm(l); }],
        l.isActive ? ['off', 'Make inactive', function () { lineActive(l, false); }, 'r'] : ['on', 'Make active', function () { lineActive(l, true); }, 'g']]));
      return tr;
    }), 'No lines yet.', true);
  }
  function lineActive(l, on) {
    (on ? Promise.resolve(true) : ask({ title: 'Make ' + l.name + ' inactive?', text: current.name + ' no longer sees this line. Its data stays.', yes: 'Make inactive', danger: true })).then(function (yes) {
      if (!yes) return;
      return run($('tab-lines'), null, '', function () {
        return api('POST', 'customers/' + current.pkey + '/lines/' + l.linePkey + '/active', { active: on }).then(function () { return reload(l.name + ' is now ' + (on ? 'active' : 'inactive') + '.'); });
      });
    });
  }
  function lineForm(l) {
    editLine = l || null;
    $('lTitle').textContent = l ? 'Edit ' + l.name : 'Add line';
    $('lName').value = l ? l.name : ''; $('lDesc').value = l ? l.description || '' : '';
    $('lStart').value = l ? l.startDate || '' : ''; $('lEnd').value = l ? l.endDate || '' : '';
    $('lDates').hidden = $('lHint').hidden = !l; // the dates are saved on a line that exists
    open('lineForm'); $('lName').focus();
  }
  $('lineAdd').addEventListener('click', function () { lineForm(null); });
  $('lineForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var l = editLine, name = $('lName').value.trim(), desc = $('lDesc').value.trim(), from = $('lStart').value, to = $('lEnd').value;
    var base = 'customers/' + current.pkey, err = errOf(this);
    if (!name) { show(err, 'Enter the line name.'); $('lName').focus(); return; }
    if (l && !from !== !to) { show(err, 'Choose both dates, or leave both empty.'); return; }
    if (l && to < from) { show(err, 'The end date is before the start date.'); return; }
    run(this, $('lSave'), 'Saving…', function () {
      if (!l) return api('POST', base + '/lines', { name: name, description: desc }).then(function () { shut('lineForm'); return reload(name + ' is added.'); });
      var details = name !== l.name || desc !== (l.description || ''), dates = from !== (l.startDate || '') || to !== (l.endDate || '');
      return (details ? api('POST', base + '/lines/' + l.linePkey, { name: name, description: desc }) : Promise.resolve())
        .then(function () { return dates ? api('POST', base + '/line-dates/' + l.pkey, from ? { startDate: from, endDate: to } : { clear: true }) : null; })
        .then(function () { shut('lineForm'); return reload(details || dates ? name + ' is saved.' : ''); });
    });
  });

  // customer admin tab
  function renderAdmin(c) {
    var a = c.admin;
    $('adminNone').hidden = !!a; $('adminEdit').hidden = !a;
    if (!a) return;
    var f = $('adminFacts'); f.textContent = '';
    line(f, 'Name', (a.firstName + ' ' + (a.lastName || '')).trim()); line(f, 'User name', a.userName); line(f, 'E-mail', a.email); line(f, 'Phone', a.contactNo);
    var st = a.locked ? chip('bad', 'Locked, cannot sign in') : !a.enabled ? chip('off', 'Off, because the customer is inactive') : a.mustChangePassword ? chip('warn', 'Must choose a new password at the next sign-in') : chip('on', 'Active');
    var row = el('div'), dd = el('dd'); row.appendChild(el('dt', null, 'Status')); dd.appendChild(st); row.appendChild(dd); f.appendChild(row);
    if (a.invalidAttempts) line(f, 'Wrong passwords', String(a.invalidAttempts));
    var lb = $('lockBtn'); lb.textContent = a.locked ? 'Unlock' : 'Lock'; lb.className = 'btn ' + (a.locked ? 'ghost' : 'danger');
  }
  $('adminNew').addEventListener('click', function () {
    ['au', 'ae', 'af', 'al', 'ap', 'ac'].forEach(function (id) { $(id).value = ''; });
    open('adminCreate'); $('af').focus();
  });
  $('adminChange').addEventListener('click', function () {
    var a = current.admin; $('xu').value = a.userName; $('xe').value = a.email; $('xf').value = a.firstName; $('xl').value = a.lastName; $('xc').value = a.contactNo;
    open('adminDetails'); $('xf').focus();
  });
  $('adminPw').addEventListener('click', function () { $('rp').value = ''; $('rc').value = ''; open('adminPassword'); $('rp').focus(); });
  $('adminCreate').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { userName: $('au').value.trim(), email: $('ae').value.trim(), firstName: $('af').value.trim(),
      lastName: $('al').value.trim(), password: $('ap').value, confirm: $('ac').value }, err = errOf(this);
    if (!body.userName || !body.email || !body.firstName || !body.password) { show(err, 'Fill in the first name, e-mail, user name and password.'); return; }
    if (body.password !== body.confirm) { show(err, 'The two passwords are not the same.'); return; }
    run(this, this.querySelector('[type=submit]'), 'Creating…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin', body).then(function (b) { shut('adminCreate'); return reload('Admin ' + b.userName + ' is created and can sign in now.'); });
    });
  });
  $('adminDetails').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { firstName: $('xf').value, lastName: $('xl').value, email: $('xe').value, contactNo: $('xc').value };
    if (!body.firstName.trim() || !body.email.trim()) { show(errOf(this), 'Fill in the first name and e-mail.'); return; }
    run(this, this.querySelector('[type=submit]'), 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin/details', body).then(function () { shut('adminDetails'); return reload('Admin saved.'); });
    });
  });
  $('adminPassword').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { password: $('rp').value, confirm: $('rc').value }, err = errOf(this);
    if (!body.password) { show(err, 'Enter the new password.'); return; }
    if (body.password !== body.confirm) { show(err, 'The two passwords are not the same.'); return; }
    run(this, this.querySelector('[type=submit]'), 'Saving…', function () {
      return api('POST', 'customers/' + current.pkey + '/admin/password', body).then(function () { shut('adminPassword'); return reload('The new password is set. Give it to ' + current.admin.userName + '.'); });
    });
  });
  $('lockBtn').addEventListener('click', function () {
    var lock = !current.admin.locked, who = current.admin.userName;
    (lock ? ask({ title: 'Lock ' + who + '?', text: 'They are signed out and cannot sign in until you unlock them. Other users are not affected.', yes: 'Lock', danger: true }) : Promise.resolve(true)).then(function (yes) {
      if (!yes) return;
      return run($('tab-admin'), $('lockBtn'), 'Saving…', function () {
        return api('POST', 'customers/' + current.pkey + '/admin/lock', { locked: lock }).then(function () { return reload(who + (lock ? ' is locked.' : ' is unlocked.')); });
      });
    });
  });

  // shared with console-plan.js (modules and subscriptions)
  $('custBtn').addEventListener('click', function () { show($('okMsg'), ''); openList(); });
  window.MOSA = { api: api, show: show, el: el, chip: chip, run: run, okMsg: okMsg, openList: openList, openCustomer: openCustomer, showOnly: showOnly,
    errOf: errOf, open: open, shut: shut, ask: ask, acts: acts, toggle: toggle, link: link, cell: cell, list: list, date: date, left: left, icon: icon,
    current: function () { return current; } };

  // wait for the other console scripts (dashboard, requests, plans) before choosing the first screen
  function boot() { api('GET', 'me').then(function (b) { showConsole(b.admin); }, showSignin); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
