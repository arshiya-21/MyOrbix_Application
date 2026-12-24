/* MyOrbix super admin console: module access and subscriptions. Uses window.MOSA from console.js.
   The dates of each line are on the customer's Lines tab. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var el = M.el, chip = M.chip;
  var plan = null; // { modules, subscriptions, lines } of the open customer
  var editing = null; // subscription pkey being edited, or null for a new one

  function cust() { return M.current(); }
  function base() { return 'customers/' + cust().pkey; }
  function panelOf(id) { return $(id); }
  function money(v, cur) {
    if (v == null) return '—';
    return (cur ? cur + ' ' : '') + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  var fmtDate = M.date, left = M.left;

  // ---- load for the open customer -----------------------------------------------------
  function load(message) {
    return M.api('GET', base() + '/plan').then(function (b) {
      plan = b; renderModules(); renderSubs();
      if (message) M.okMsg(message);
    }, function (x) { M.show($('pageErr'), x.message); });
  }
  document.addEventListener('mosa:customer', function () { load(); });

  // ---- Modules tab ------------------------------------------------------------------------
  function renderModules() {
    var c = cust();
    $('modIntro').textContent = c.name + ' has the ' + (c.fullVersion ? 'Full version, which has every module.' : 'Lite version.') + ' You can switch one module on or off for this customer only. They see the change at the next page load.';
    var rows = [];
    plan.modules.forEach(function (m) {
      var tr = el('tr');
      var name = el('td'); name.appendChild(el('b', null, m.name)); tr.appendChild(name);
      tr.appendChild(M.cell(m.byPlan ? 'Yes' : 'No'));
      var sel = el('select'); sel.setAttribute('aria-label', 'Access to ' + m.name + ' for this customer');
      [['plan', 'Same as the plan'], ['on', 'On'], ['off', 'Off']].forEach(function (o) {
        var opt = el('option', null, o[1]); opt.value = o[0]; sel.appendChild(opt);
      });
      sel.value = m.override === null ? 'plan' : (m.override ? 'on' : 'off');
      sel.addEventListener('change', function () {
        var mode = sel.value;
        if (mode !== 'plan' && (mode === 'on') === m.byPlan) mode = 'plan'; // same as the plan: no switch needed
        M.run(panelOf('tab-modules'), null, '', function () {
          return M.api('POST', base() + '/modules/' + m.pkey, { mode: mode })
            .then(function () { return load(m.name + (mode === 'plan' ? ' follows the plan again.' : ' is switched ' + mode + ' for ' + cust().name + '.')); });
        });
      });
      var td = el('td'); td.appendChild(sel); tr.appendChild(td);
      var res = el('td'); res.appendChild(m.enabled ? chip('on', 'Can use it') : chip('off', 'Hidden')); tr.appendChild(res);
      rows.push(tr);
    });
    M.list('modRows', rows, 'No modules.', true);
  }

  // ---- Subscription tab -------------------------------------------------------------------
  function fact(k, v) { var d = el('div', 'tile'), b = el('b'); d.appendChild(el('span', null, k)); b.appendChild(typeof v === 'string' ? document.createTextNode(v) : v); d.appendChild(b); return d; }
  function renderSubs() {
    var act = plan.subscriptions.filter(function (s) { return s.isActive; })[0];
    var f = $('subFacts'); f.textContent = '';
    f.appendChild(fact('Active plan', act ? act.plan : 'None'));
    f.appendChild(fact('Ends', act ? fmtDate(act.endDate) : '—'));
    f.appendChild(fact('Time left', act ? left(act.daysLeft) : el('span', 'none', '—')));
    f.appendChild(fact('Balance', act ? money(act.balanceAmount, act.currency) : '—'));

    M.list('subRows', plan.subscriptions.map(function (s) {
      var tr = el('tr');
      tr.appendChild(M.cell(M.link(s.plan, function () { openForm(s); })));
      tr.appendChild(M.cell(fmtDate(s.startDate), 'nw')); tr.appendChild(M.cell(fmtDate(s.endDate), 'nw'));
      [s.paymentTotal, s.paidAmount, s.balanceAmount].forEach(function (v) { tr.appendChild(M.cell(money(v, s.currency), 'num')); });
      tr.appendChild(M.cell(s.isActive ? (s.daysLeft < 0 ? chip('bad', 'Active, but ended') : chip('on', 'Active')) : chip('off', 'Earlier plan')));
      tr.appendChild(M.acts(s.plan, [['edit', 'Edit', function () { openForm(s); }],
        s.isActive ? ['off', 'Turn off', function () { setActive(s, false); }, 'r'] : ['on', 'Make active', function () { setActive(s, true); }, 'g']]));
      return tr;
    }), 'No subscriptions yet.', true);
  }
  function setActive(s, on) {
    M.ask(on ? { title: 'Make ' + s.plan + ' the active plan?', text: 'It replaces the plan that is active now.', yes: 'Make active' }
      : { title: 'Turn off ' + s.plan + '?', text: cust().name + ' will have no active plan.', yes: 'Turn off', danger: true }).then(function (yes) {
      if (!yes) return;
      return M.run(panelOf('tab-subscription'), null, '', function () {
        return M.api('POST', base() + '/subscriptions/' + s.pkey + '/active', { active: on }).then(function () { return load(s.plan + (on ? ' is now the active plan.' : ' is turned off.')); });
      });
    });
  }

  function balance() {
    var t = parseFloat($('sTotal').value), p = parseFloat($('sPaid').value) || 0;
    $('sBal').textContent = isNaN(t) ? '—' : money(Math.round((t - p) * 100) / 100, $('sCur').value.trim().toUpperCase());
  }
  ['sTotal', 'sPaid', 'sCur'].forEach(function (id) { $(id).addEventListener('input', balance); });

  function openForm(s) {
    editing = s ? s.pkey : null;
    $('subFormTitle').textContent = s ? 'Edit ' + s.plan : 'Add subscription';
    $('subFormSub').textContent = s ? '' : 'It becomes the active plan. The plan before it stays in the list.';
    $('sPlan').value = s ? s.plan : ''; $('sStart').value = s ? s.startDate : ''; $('sEnd').value = s ? s.endDate : '';
    $('sCur').value = s ? s.currency : 'INR';
    $('sTotal').value = s && s.paymentTotal != null ? s.paymentTotal : ''; $('sPaid').value = s && s.paidAmount != null ? s.paidAmount : '';
    $('sPay').value = s && s.payment != null ? s.payment : ''; $('sDet').value = s ? s.paymentDetails : '';
    balance();
    M.open('subForm'); $('sPlan').focus();
  }
  $('subNew').addEventListener('click', function () { openForm(null); });
  $('subForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { plan: $('sPlan').value, startDate: $('sStart').value, endDate: $('sEnd').value, currency: $('sCur').value,
      paymentTotal: $('sTotal').value, paidAmount: $('sPaid').value, payment: $('sPay').value, paymentDetails: $('sDet').value };
    var err = M.errOf(this);
    if (!body.plan.trim() || !body.startDate || !body.endDate) { M.show(err, 'Fill in the plan, start date and end date.'); return; }
    if (body.endDate < body.startDate) { M.show(err, 'The end date is before the start date.'); return; }
    var path = base() + '/subscriptions' + (editing ? '/' + editing : '');
    M.run(this, $('subSave'), 'Saving…', function () {
      return M.api('POST', path, body).then(function () {
        M.shut('subForm');
        return load(body.plan.trim() + (editing ? ' is saved.' : ' is added and is now the active plan.'));
      });
    });
  });

  // ---- Lite modules page (all customers) ---------------------------------------------------
  function openLite() {
    M.showOnly('liteView');
    M.show($('okMsg'), ''); M.show($('pageErr'), '');
    M.api('GET', 'modules').then(renderLite, function (x) { M.show($('liteView').querySelector('[data-err]'), x.message); });
  }
  function renderLite(b) {
    M.list('liteRows', b.modules.map(function (m) {
      var tr = el('tr');
      tr.appendChild(M.cell(el('b', null, m.name))); tr.appendChild(M.cell(m.description));
      tr.appendChild(M.cell(M.toggle(m.isLite, m.isLite ? 'Yes' : 'No', m.name + ' in Lite', function () { setLite(m); })));
      return tr;
    }), 'No modules.', true);
  }
  function setLite(m) {
    M.ask(m.isLite ? { title: 'Take ' + m.name + ' out of Lite?', text: 'Lite customers lose it, unless it is switched on for them on their Modules tab.', yes: 'Take out', danger: true }
      : { title: 'Add ' + m.name + ' to Lite?', text: 'All Lite customers get it, unless it is switched off for them.', yes: 'Add to Lite' }).then(function (yes) {
      if (!yes) return;
      return M.run($('liteView'), null, '', function () {
        return M.api('POST', 'modules/' + m.pkey + '/lite', { lite: !m.isLite }).then(function () {
          M.okMsg(m.name + (m.isLite ? ' is no longer in Lite.' : ' is now in Lite.'));
          return M.api('GET', 'modules').then(renderLite);
        });
      });
    });
  }
  $('liteBtn').addEventListener('click', openLite);
})();
