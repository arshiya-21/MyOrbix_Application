/* MyOrbix super admin console: Activity tab, as SandMan masters Customer Login Details.
   Filter by user, start date and end date (both included; default the last 30 days) and non admin users only.
   Shows sign-ins (with how each session ended), modules opened and changes. GET /mosa/api/customers/<c>/activity.
   All data is shown with textContent. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var RESULT = {
    success: 'Signed in', wrong_password: 'Wrong password', unknown_user: 'Unknown user name', locked: 'Account locked',
    disabled: 'Account disabled', customer_suspended: 'Company not active'
  };
  var ENDED = { logout: 'Signed out', expired: 'Timed out', revoked: 'Signed out (change or new sign-in)', disabled: 'Signed out (disabled)' };
  var loadedFor = null;

  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function when(v) {
    if (!v) return '-';
    var d = new Date(v);
    return pad(d.getDate()) + '-' + MON[d.getMonth()] + '-' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  /** "Chrome on Windows" from a user agent; the whole text is in the tooltip. */
  function browser(ua) {
    if (!ua) return '-';
    var b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
    var o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    return b + (o ? ' on ' + o : '');
  }
  /** ::1 and 127.0.0.1 are the server's own computer (opened as localhost). */
  function ipText(v) { return v === '::1' || v === '127.0.0.1' ? 'This computer (' + v + ')' : v; }
  function who(r) { return (r.name || r.userName || '-') + (r.isAdmin ? ' (admin)' : ''); }
  function cell(tr, text, cls, title) { var td = M.el('td', cls || null, text == null || text === '' ? '-' : String(text)); if (title) td.title = title; tr.appendChild(td); return td; }
  function fill(id, rows, cols, empty) {
    var body = $(id); body.textContent = '';
    if (!rows.length) { var tr = M.el('tr'), td = M.el('td', 'na', empty); td.colSpan = cols; tr.appendChild(td); body.appendChild(tr); }
    rows.forEach(function (r) { body.appendChild(r); });
  }
  function count(id, n, limit) { $(id + 'N').textContent = n ? '(' + n + (n >= limit ? '+, newest shown' : '') + ')' : ''; }

  function draw(a) {
    fill('actLogins', a.logins.map(function (r) {
      var tr = M.el('tr');
      cell(tr, who(r));
      cell(tr, when(r.at), 'nw');
      cell(tr, r.result === 'success' ? (r.out ? when(r.out) : 'Still signed in') : '-', 'nw');
      var res = r.result === 'success' ? (r.out ? ENDED[r.endReason] || 'Signed out' : 'Signed in') : RESULT[r.result] || r.result;
      var td = cell(tr, '');
      td.textContent = '';
      td.appendChild(M.chip(r.result === 'success' ? 'on' : 'bad', res));
      cell(tr, ipText(r.ip), null, r.ip === '::1' || r.ip === '127.0.0.1' ? 'Opened on the server itself, as localhost' : '');
      cell(tr, browser(r.browser), 'brw', r.browser || '');
      return tr;
    }), 6, 'No sign-ins in these dates.');
    fill('actPages', a.pages.map(function (r) {
      var tr = M.el('tr');
      cell(tr, when(r.at), 'nw'); cell(tr, who(r)); cell(tr, r.module); cell(tr, r.page);
      return tr;
    }), 4, 'No modules opened in these dates.');
    fill('actChanges', a.changes.map(function (r) {
      var tr = M.el('tr');
      cell(tr, when(r.at), 'nw'); cell(tr, r.by); cell(tr, r.summary || r.action); cell(tr, ipText(r.ip));
      return tr;
    }), 4, 'No changes in these dates.');
    count('actLogins', a.logins.length, a.limit); count('actPages', a.pages.length, a.limit); count('actChanges', a.changes.length, a.limit);
  }

  function users(c) {
    return M.api('GET', 'customers/' + c.pkey + '/team').then(function (t) {
      var sel = $('actUser'), keep = sel.value; sel.textContent = '';
      sel.appendChild(new Option('All users', ''));
      (t.users || []).forEach(function (u) { sel.appendChild(new Option(u.name + (u.userName ? ' (' + u.userName + ')' : '') + (u.isAdmin ? ' - admin' : ''), String(u.pkey))); });
      sel.value = keep;
    });
  }

  function show() {
    var c = M.current();
    if (!c) return Promise.resolve();
    var from = $('actFrom').value, to = $('actTo').value, panel = $('tab-activity');
    if (!from || !to) { M.show(panel.querySelector('[data-err]'), 'Choose a start date and an end date.'); return Promise.resolve(); }
    if (from > to) { M.show(panel.querySelector('[data-err]'), 'The end date is before the start date.'); return Promise.resolve(); }
    var q = 'from=' + from + '&to=' + to + ($('actUser').value ? '&user=' + encodeURIComponent($('actUser').value) : '') + ($('actNonAdmin').checked ? '&nonAdmin=1' : '');
    return M.run(panel, $('actShow'), 'Loading…', function () {
      return M.api('GET', 'customers/' + c.pkey + '/activity?' + q).then(draw);
    });
  }

  function open() {
    var c = M.current();
    if (!c) return;
    if (loadedFor !== c.pkey) {
      loadedFor = c.pkey;
      var today = new Date(), start = new Date(); start.setDate(today.getDate() - 30); // as SandMan: the last 30 days
      $('actFrom').value = ymd(start); $('actTo').value = ymd(today); $('actUser').value = ''; $('actNonAdmin').checked = false;
      users(c).catch(function () { /* the list still works with All users */ });
    }
    show();
  }

  $('actForm').addEventListener('submit', function (e) { e.preventDefault(); show(); });
  var shown = false;
  new MutationObserver(function () {
    var now = !$('tab-activity').hidden;
    if (now && !shown) open();
    shown = now;
  }).observe($('tab-activity'), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('mosa:customer', function () { if (!$('tab-activity').hidden) open(); });
})();
