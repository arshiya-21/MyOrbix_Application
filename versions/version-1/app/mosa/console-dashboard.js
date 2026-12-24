/* MyOrbix super admin - Dashboard: is every customer's data arriving?
   Reads GET /mosa/api/dashboard (customers, lines, readings, connections, alerts)
   and GET /mosa/api/requests/counts. Text is set with textContent only. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var view = $('dashView');

  var FRESH = {
    live: ['on', 'Live'], today: ['warn', 'Earlier today'],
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
  function tile(label, value, note, kind, go) {
    var t = M.el(go ? 'button' : 'div', 'tile' + (kind ? ' ' + kind : ''));
    if (go) { t.type = 'button'; t.addEventListener('click', go); }
    t.appendChild(M.el('span', null, label));
    t.appendChild(M.el('b', null, String(value)));
    t.appendChild(M.el('small', null, note || ''));
    return t;
  }

  function renderTiles(d, counts) {
    var t = d.totals, box = $('dashTiles');
    box.textContent = '';
    var newReq = counts ? counts.new.invite + counts.new.demo + counts.new.updates : null;
    box.appendChild(tile('Customers', t.activeCustomers, 'active of ' + t.customers, '', M.openList));
    box.appendChild(tile('Lines live', t.liveLines, 'of ' + t.lines + ' lines', t.lines && !t.liveLines ? 'warn' : ''));
    box.appendChild(tile('No recent data', t.linesNoData, 'lines to check', t.linesNoData ? 'bad' : ''));
    box.appendChild(tile('Plans ending', t.endingSoon, 'within 30 days', t.endingSoon ? 'warn' : ''));
    box.appendChild(tile('Open alerts', t.openTickets, 'all customers', ''));
    box.appendChild(tile('New requests', newReq == null ? '-' : newReq, 'from the website', newReq ? 'warn' : '',
      function () { $('reqBtn').click(); }));
  }

  function renderAttention(list) {
    var ul = $('dashAttn');
    ul.textContent = '';
    if (!list.length) { ul.appendChild(M.el('li', 'na', 'Nothing right now.')); return; }
    list.forEach(function (a) {
      var li = M.el('li');
      var b = M.el('button');
      b.type = 'button';
      b.appendChild(M.chip(a.level, a.level === 'bad' ? 'Problem' : 'Check'));
      b.appendChild(M.el('span', null, a.text));
      b.addEventListener('click', function () { M.openCustomer(a.customerPkey); });
      li.appendChild(b);
      ul.appendChild(li);
    });
  }

  // one row per line; the names open that part of the customer's page
  function lineRow(c, l) {
    var tr = M.el('tr'), sub = c.subscription, name = M.el('td');
    name.appendChild(M.link(c.name, function () { M.openCustomer(c.pkey, '', 'details'); }));
    if (!c.isActive) name.appendChild(M.el('small', null, 'Inactive'));
    tr.appendChild(name);
    if (!l) {
      tr.appendChild(M.cell(M.link('Add a line', function () { M.openCustomer(c.pkey, '', 'lines'); })));
      for (var i = 0; i < 4; i++) tr.appendChild(M.cell(''));
    } else {
      var ln = M.cell(M.link(l.name, function () { M.openCustomer(c.pkey, '', 'lines'); }));
      if (!l.isActive) ln.appendChild(M.el('small', null, 'Inactive'));
      tr.appendChild(ln);
      tr.appendChild(M.cell(M.date(l.createdOn), 'nw'));
      var f = FRESH[l.freshness] || FRESH.none, rd = M.el('span', 'st');
      if (c.dbError) rd = M.chip('bad', 'Database not reachable');
      else { rd = M.chip(f[0], f[1]); if (l.lastReadingAt) rd.textContent += ', ' + ago(l.lastReadingAt); }
      tr.appendChild(M.cell(rd));
      tr.appendChild(M.cell(!l.connections ? M.el('span', 'na', 'None') : l.connectionsFailing ? M.chip('bad', l.connectionsFailing + ' of ' + l.connections + ' failing') : M.chip('on', l.connections + ' working')));
      tr.appendChild(M.cell(l.loopVersion ? 'Version ' + l.loopVersion + ', ' + M.date(l.loopPublishedOn) : M.el('span', 'na', 'Not published')));
    }
    tr.appendChild(M.cell(sub ? M.chip(sub.daysLeft < 0 ? 'bad' : sub.daysLeft <= 30 ? 'warn' : 'on', M.date(sub.endDate)) : M.chip('bad', 'No plan')));
    tr.appendChild(M.cell(l ? (l.openTickets ? M.el('b', null, String(l.openTickets)) : '0') : ''));
    return tr;
  }

  function renderLines(customers) {
    var n = 0, rows = [];
    customers.forEach(function (c) {
      if (!c.lines.length) rows.push(lineRow(c, null));
      c.lines.forEach(function (l) { n++; rows.push(lineRow(c, l)); });
    });
    M.list('dashRows', rows, 'No customers yet.', true);
    $('dashLineCount').textContent = n + (n === 1 ? ' line' : ' lines');
  }

  function load() {
    return M.run(view, $('dashRefresh').querySelector('span'), 'Refreshing…', function () {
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
