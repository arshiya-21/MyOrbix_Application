/* MyOrbix super admin console: Activity tab. Sign-ins (with how each session ended), pages opened and changes
   between two dates (both included; first the last 30 days). GET /mosa/api/customers/<c>/activity.
   All data is shown with textContent. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var RESULT = {
    success: 'Signed in', wrong_password: 'Wrong password', unknown_user: 'Unknown user name', locked: 'Account locked',
    disabled: 'Account disabled', customer_suspended: 'Company not active'
  };
  var ENDED = { logout: 'Signed out', expired: 'Timed out', revoked: 'Signed out by a change or new sign-in', disabled: 'Signed out, disabled' };
  var loadedFor = null;
  var built = null; // the rows of the last Show, per table; the search box filters these

  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function when(v) {
    if (!v) return '-';
    var d = new Date(v);
    return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear() + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  /** "Chrome on Windows" from a user agent; the whole text is in the tooltip. */
  function browser(ua) {
    if (!ua) return '-';
    var b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other';
    var o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    return b + (o ? ' on ' + o : '');
  }
  /** ::1 and 127.0.0.1 are the server's own computer (opened as localhost). */
  function ipText(v) { return v === '::1' || v === '127.0.0.1' ? 'The server itself' : v; }
  function who(r) { return (r.name || r.userName || '-') + (r.isAdmin ? ', admin' : ''); }
  function cell(tr, text, cls, title) { var td = M.el('td', cls || null, text == null || text === '' || text === '-' ? '' : String(text)); if (title) td.title = title; tr.appendChild(td); return td; }
  /** Text a row is searched by: what is shown plus tooltips (full browser text, localhost note). */
  function rowText(tr) {
    return [].map.call(tr.cells, function (td) { return td.textContent + ' | ' + (td.title || ''); }).join(' | ').replace(/\s+/g, ' ').toLowerCase();
  }
  var EMPTY = { actLogins: 'No sign-ins in these dates.', actPages: 'No pages opened in these dates.', actChanges: 'No changes in these dates.' };
  var part = 'actLogins'; // the list that is open
  /** Draws the open list, only the rows that contain the text typed in Search. */
  function render() {
    [].forEach.call(document.querySelectorAll('.seg [data-act]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.act === part)); });
    Object.keys(EMPTY).forEach(function (k) { $(k + 'W').hidden = k !== part; });
    if (!built) return;
    var find = $('actFind').value.trim().replace(/\s+/g, ' ').toLowerCase(), all = built[part];
    var hit = find ? all.filter(function (x) { return x.text.indexOf(find) >= 0; }) : all;
    M.list(part, hit.map(function (x) { return x.tr; }), find && all.length ? 'Nothing matches the search.' : EMPTY[part]);
    $('actFindN').textContent = (hit.length === all.length ? '' : hit.length + ' of ') + all.length + (all.length === 1 ? ' row' : ' rows') + (all.length >= built.limit ? ', newest first. Choose fewer days to see older ones.' : '');
  }
  [].forEach.call(document.querySelectorAll('.seg [data-act]'), function (b) { b.addEventListener('click', function () { part = b.dataset.act; render(); }); });
  function keep(rows) { return rows.map(function (tr) { return { tr: tr, text: rowText(tr) }; }); }

  function draw(a) {
    built = { limit: a.limit };
    built.actLogins = keep(a.logins.map(function (r) {
      var tr = M.el('tr');
      cell(tr, who(r));
      cell(tr, when(r.at), 'nw');
      cell(tr, r.result === 'success' ? (r.out ? when(r.out) : '') : '', 'nw');
      var res = r.result === 'success' ? (r.out ? ENDED[r.endReason] || 'Signed out' : 'Signed in now') : RESULT[r.result] || r.result;
      var td = cell(tr, '');
      td.textContent = '';
      td.appendChild(M.chip(r.result === 'success' ? 'on' : 'bad', res));
      cell(tr, browser(r.browser), 'brw', r.browser || '');
      cell(tr, ipText(r.ip));
      return tr;
    }));
    built.actPages = keep(a.pages.map(function (r) {
      var tr = M.el('tr');
      cell(tr, who(r)); cell(tr, r.module); cell(tr, r.page); cell(tr, when(r.at), 'nw');
      return tr;
    }));
    built.actChanges = keep(a.changes.map(function (r) {
      var tr = M.el('tr');
      cell(tr, r.summary || r.action); cell(tr, r.by); cell(tr, when(r.at), 'nw'); cell(tr, ipText(r.ip));
      return tr;
    }));
    render();
  }

  function users(c) {
    return M.api('GET', 'customers/' + c.pkey + '/team').then(function (t) {
      var sel = $('actUser'), keep = sel.value; sel.textContent = '';
      sel.appendChild(new Option('All', ''));
      (t.users || []).forEach(function (u) { sel.appendChild(new Option(u.name + (u.userName ? ' (' + u.userName + ')' : '') + (u.isAdmin ? ', admin' : ''), String(u.pkey))); });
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
      var today = new Date(), start = new Date(); start.setDate(today.getDate() - 30); // the last 30 days
      $('actFrom').value = ymd(start); $('actTo').value = ymd(today); $('actUser').value = ''; $('actNonAdmin').checked = false; $('actFind').value = '';
      users(c).catch(function () { /* the list still works with All */ });
    }
    show();
  }

  $('actForm').addEventListener('submit', function (e) { e.preventDefault(); show(); });
  $('actFind').addEventListener('input', render);
  var shown = false;
  new MutationObserver(function () {
    var now = !$('tab-activity').hidden;
    if (now && !shown) open();
    shown = now;
  }).observe($('tab-activity'), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('mosa:customer', function () { if (!$('tab-activity').hidden) open(); });
})();
