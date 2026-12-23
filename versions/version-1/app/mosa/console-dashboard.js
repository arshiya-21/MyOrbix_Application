/* MyOrbix super admin - Dashboard: is every customer's data arriving?
   Reads GET /mosa/api/dashboard (customers, lines, readings, connections, alerts)
   and GET /mosa/api/requests/counts. Text is set with textContent only. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var view = $('dashView');

  var FRESH = {
    live: ['on', 'Live'], today: ['warn', 'Today'],
    stale: ['bad', 'Stopped'], none: ['off', 'No data yet']
  };

  function ago(iso) {
    if (!iso) return '';
    var min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    if (min < 1440) return Math.round(min / 60) + ' h ago';
    return Math.round(min / 1440) + ' days ago';
  }
  function day(iso) {
    return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }

  function tile(label, value, note, kind, go) {
    var t = M.el(go ? 'button' : 'div', 'tile' + (kind ? ' ' + kind : ''));
    if (go) { t.type = 'button'; t.addEventListener('click', go); }
    t.appendChild(M.el('span', 'tl', label));
    t.appendChild(M.el('b', null, String(value)));
    t.appendChild(M.el('small', null, note || ''));
    return t;
  }

  function renderTiles(d, counts) {
    var t = d.totals, box = $('dashTiles');
    box.textContent = '';
    var newReq = counts ? counts.new.invite + counts.new.demo + counts.new.updates : null;
    box.appendChild(tile('Customers', t.activeCustomers, 'active of ' + t.customers, '', M.openList));
    box.appendChild(tile('Lines Live', t.liveLines, 'of ' + t.lines + ' lines, data in the last 15 min', t.lines && !t.liveLines ? 'warn' : ''));
    box.appendChild(tile('No Recent Data', t.linesNoData, 'lines to check', t.linesNoData ? 'bad' : ''));
    box.appendChild(tile('Plans Ending', t.endingSoon, 'within 30 days', t.endingSoon ? 'warn' : ''));
    box.appendChild(tile('Open Alerts', t.openTickets, 'across all plants', ''));
    box.appendChild(tile('New Requests', newReq == null ? '-' : newReq, 'invites, demos and updates', newReq ? 'warn' : '',
      function () { $('reqBtn').click(); }));
  }

  function renderAttention(list) {
    var ul = $('dashAttn');
    ul.textContent = '';
    if (!list.length) { ul.appendChild(M.el('li', 'empty', 'Nothing needs attention. All customers look fine.')); return; }
    list.forEach(function (a) {
      var li = M.el('li');
      var b = M.el('button', 'link');
      b.type = 'button';
      b.appendChild(M.chip(a.level, a.level === 'bad' ? 'Problem' : 'Check'));
      b.appendChild(M.el('span', null, a.text));
      b.addEventListener('click', function () { M.openCustomer(a.customerPkey); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  // SandMan's dashboard grid: the customer (and its plan) once over its lines, the line as a link,
  // Created On, and action icons that open that part of the customer's page.
  var ACTIONS = ['details', 'lines', 'subscription', 'admin'];
  var ADMIN_ONLY = ['admin'];

  function actions(c, list) {
    var td = M.el('td', 'acts-c');
    list.forEach(function (k) {
      td.appendChild(M.iconBtn(k, M.SECTIONS[k], c.name, function () { M.openCustomer(c.pkey, '', k); }));
    });
    return td;
  }
  function link(text, go) {
    var b = M.el('button', 'link', text);
    b.type = 'button';
    b.addEventListener('click', go);
    return b;
  }
  function customerCell(c, rows) {
    var td = M.el('td', 'cname');
    td.rowSpan = rows;
    td.appendChild(link(c.name, function () { M.openCustomer(c.pkey, '', 'details'); }));
    if (!c.isActive) { td.appendChild(document.createTextNode(' ')); td.appendChild(M.chip('off', 'Locked')); }
    return td;
  }
  function planCell(c, rows) {
    var td = M.el('td');
    td.rowSpan = rows;
    if (c.subscription) {
      td.appendChild(M.el('div', null, c.subscription.plan));
      td.appendChild(M.el('small', c.subscription.daysLeft <= 30 ? 'warnt' : 'mut', 'ends ' + day(c.subscription.endDate)));
    } else td.appendChild(M.chip('bad', 'No plan'));
    return td;
  }

  function lineRow(c, l, first) {
    var tr = M.el('tr');
    if (first) tr.appendChild(customerCell(c, c.lines.length));
    var ln = M.el('td');
    ln.appendChild(link(l.name, function () { M.openCustomer(c.pkey, '', 'lines'); }));
    if (!l.isActive) ln.appendChild(M.el('small', 'mut', ' (off)'));
    tr.appendChild(ln);
    tr.appendChild(M.el('td', 'nowrap', day(l.createdOn)));

    tr.appendChild(M.el('td', 'num', l.loopVersion ? String(l.loopVersion) : '-'));
    tr.appendChild(M.el('td', 'nowrap', l.loopVersion ? day(l.loopPublishedOn) : ''));

    var rd = M.el('td');
    if (c.dbError) rd.appendChild(M.chip('bad', 'Database not reachable'));
    else {
      var f = FRESH[l.freshness] || FRESH.none;
      rd.appendChild(M.chip(f[0], f[1]));
      if (l.lastReadingAt) rd.appendChild(M.el('small', 'mut', ' ' + ago(l.lastReadingAt)));
    }
    tr.appendChild(rd);
    var cn = M.el('td');
    if (!l.connections) cn.appendChild(M.el('span', 'mut', 'None'));
    else {
      cn.appendChild(M.el('span', null, l.connections + ' '));
      cn.appendChild(l.connectionsFailing ? M.chip('bad', l.connectionsFailing + ' failing') : M.chip('on', 'OK'));
    }
    tr.appendChild(cn);

    if (first) tr.appendChild(planCell(c, c.lines.length));
    tr.appendChild(M.el('td', l.openTickets ? 'num strong' : 'num mut', String(l.openTickets || 0)));
    tr.appendChild(actions(c, ACTIONS));
    return tr;
  }

  /** A customer with no lines: one row, only the admin icon (as SandMan). */
  function bareRow(c) {
    var tr = M.el('tr');
    tr.appendChild(customerCell(c, 1));
    var td = M.el('td', 'mut', 'No lines yet');
    td.colSpan = 8;
    tr.appendChild(td);
    tr.appendChild(actions(c, ADMIN_ONLY));
    return tr;
  }

  function renderLines(customers) {
    var body = $('dashRows'), n = 0;
    body.textContent = '';
    customers.forEach(function (c) {
      if (!c.lines.length) { body.appendChild(bareRow(c)); return; }
      c.lines.forEach(function (l, i) { n++; body.appendChild(lineRow(c, l, i === 0)); });
    });
    if (!customers.length) {
      var e = M.el('td', 'empty', 'No customers yet.'); e.colSpan = 10;
      body.appendChild(M.el('tr')).appendChild(e);
    }
    $('dashLineCount').textContent = n + (n === 1 ? ' line' : ' lines');
  }

  function load() {
    return M.run(view, $('dashRefresh'), 'Refreshing…', function () {
      return Promise.all([
        M.api('GET', 'dashboard'),
        M.api('GET', 'requests/counts').catch(function () { return null; })
      ]).then(function (r) {
        var d = r[0];
        renderTiles(d, r[1]);
        renderAttention(d.attention);
        renderLines(d.customers);
        $('dashWhen').textContent = 'Updated ' + new Date(d.generatedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      });
    });
  }

  function openDashboard() {
    M.show($('okMsg'), '');
    M.showOnly('dashView');
    load();
  }

  $('dashBtn').addEventListener('click', openDashboard);
  $('dashRefresh').addEventListener('click', load);
  M.openDashboard = openDashboard;
})();
