/* MyOrbix super admin console: module access and subscriptions (as SandMan's Lite modules,
   customer subscription and subscription details pages). Uses window.MOSA from console.js. */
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
  function fmtDate(d) {
    if (!d) return '—';
    var p = d.split('-');
    return Number(p[2]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p[1]) - 1] + ' ' + p[0];
  }
  function left(days) {
    if (days == null) return el('span', 'none', '—');
    if (days < 0) return chip('bad', 'Ended ' + (-days) + 'd ago');
    if (days <= 30) return chip('warn', days + (days === 1 ? ' day' : ' days'));
    return document.createTextNode(days + ' days');
  }
  function emptyRow(tb, cols, text) { var tr = el('tr'); var td = el('td', 'empty', text); td.colSpan = cols; tr.appendChild(td); tb.appendChild(tr); }

  // ---- load for the open customer -----------------------------------------------------
  function load(message) {
    return M.api('GET', base() + '/plan').then(function (b) {
      plan = b; renderModules(); renderSubs(); renderLineDates();
      if (message) M.okMsg(message);
    }, function (x) { M.show($('pageErr'), x.message); });
  }
  document.addEventListener('mosa:customer', function () { $('subForm').hidden = true; load(); });

  // ---- Modules tab ------------------------------------------------------------------------
  function renderModules() {
    var c = cust();
    $('modIntro').textContent = c.name + ' is on the ' + (c.fullVersion ? 'Full' : 'Lite') + ' version: ' +
      (c.fullVersion ? 'every module is on by plan.' : 'it gets the modules marked "In Lite" (see Lite modules).') +
      ' Use "This customer" to turn one module on or off for this customer only.';
    var tb = $('modRows'); tb.textContent = '';
    plan.modules.forEach(function (m) {
      var tr = el('tr');
      var name = el('td'); name.appendChild(el('b', null, m.name)); tr.appendChild(name);
      var byPlan = el('td'); byPlan.appendChild(m.byPlan ? chip('on', 'On') : chip('off', 'Off'));
      byPlan.appendChild(el('span', 'hint', ' ' + (c.fullVersion ? 'Full' : (m.isLite ? 'in Lite' : 'not in Lite')))); tr.appendChild(byPlan);
      var sel = el('select'); sel.setAttribute('aria-label', 'Access to ' + m.name + ' for this customer');
      [['plan', 'Follow plan'], ['on', 'On for this customer'], ['off', 'Off for this customer']].forEach(function (o) {
        var opt = el('option', null, o[1]); opt.value = o[0]; sel.appendChild(opt);
      });
      sel.value = m.override === null ? 'plan' : (m.override ? 'on' : 'off');
      sel.addEventListener('change', function () {
        var mode = sel.value;
        if (mode !== 'plan' && (mode === 'on') === m.byPlan) mode = 'plan'; // same as the plan: no switch needed
        M.run(panelOf('tab-modules'), null, '', function () {
          return M.api('POST', base() + '/modules/' + m.pkey, { mode: mode })
            .then(function () { return load(m.name + ' for ' + cust().name + ': ' + (mode === 'plan' ? 'follows the plan.' : 'turned ' + mode + '.')); });
        });
      });
      var td = el('td'); td.appendChild(sel); tr.appendChild(td);
      var res = el('td'); res.appendChild(m.enabled ? chip('on', 'Has it') : chip('bad', 'No access')); tr.appendChild(res);
      tb.appendChild(tr);
    });
  }

  // ---- Subscription tab -------------------------------------------------------------------
  function fact(k, v) { var d = el('div', 'fact'); d.appendChild(el('div', 'k', k)); var vv = el('div', 'v'); vv.appendChild(typeof v === 'string' ? document.createTextNode(v) : v); d.appendChild(vv); return d; }
  function renderSubs() {
    var act = plan.subscriptions.filter(function (s) { return s.isActive; })[0];
    var f = $('subFacts'); f.textContent = '';
    f.appendChild(fact('Active plan', act ? act.plan : 'None'));
    f.appendChild(fact('Ends', act ? fmtDate(act.endDate) : '—'));
    f.appendChild(fact('Time left', act ? left(act.daysLeft) : el('span', 'none', '—')));
    f.appendChild(fact('Balance', act ? money(act.balanceAmount, act.currency) : '—'));

    var tb = $('subRows'); tb.textContent = '';
    if (!plan.subscriptions.length) emptyRow(tb, 8, 'No subscriptions yet.');
    plan.subscriptions.forEach(function (s) {
      var tr = el('tr');
      tr.appendChild(el('td', null, s.plan));
      tr.appendChild(el('td', null, fmtDate(s.startDate)));
      tr.appendChild(el('td', null, fmtDate(s.endDate)));
      tr.appendChild(el('td', 'mono', money(s.paymentTotal, s.currency)));
      tr.appendChild(el('td', 'mono', money(s.paidAmount, s.currency)));
      tr.appendChild(el('td', 'mono', money(s.balanceAmount, s.currency)));
      var st = el('td'); st.appendChild(s.isActive ? (s.daysLeft < 0 ? chip('bad', 'Active · ended') : chip('on', 'Active')) : chip('off', 'History')); tr.appendChild(st);
      var acts = el('td');
      var ed = el('button', 'btn ghost small', 'Edit'); ed.type = 'button';
      ed.addEventListener('click', function () { openForm(s); });
      var tg = el('button', 'btn ghost small', s.isActive ? 'Turn off' : 'Make active'); tg.type = 'button'; tg.style.marginLeft = '6px';
      tg.addEventListener('click', function () {
        if (s.isActive && !window.confirm('Turn off the "' + s.plan + '" subscription? ' + cust().name + ' will have no active subscription.')) return;
        M.run(panelOf('tab-subscription'), tg, 'Saving…', function () {
          return M.api('POST', base() + '/subscriptions/' + s.pkey + '/active', { active: !s.isActive })
            .then(function () { return load('Subscription "' + s.plan + '" ' + (s.isActive ? 'turned off.' : 'is now the active one.')); });
        });
      });
      acts.appendChild(ed); acts.appendChild(tg); tr.appendChild(acts);
      tb.appendChild(tr);
    });
  }

  function balance() {
    var t = parseFloat($('sTotal').value), p = parseFloat($('sPaid').value) || 0;
    $('sBal').textContent = isNaN(t) ? '—' : money(Math.round((t - p) * 100) / 100, $('sCur').value.trim().toUpperCase());
  }
  ['sTotal', 'sPaid', 'sCur'].forEach(function (id) { $(id).addEventListener('input', balance); });

  function openForm(s) {
    editing = s ? s.pkey : null;
    $('subFormTitle').textContent = s ? 'Edit subscription "' + s.plan + '"' : 'Add subscription';
    $('subFormSub').textContent = s ? 'Changes this subscription only.' : 'A new subscription becomes the active one; the previous one stays in the history.';
    $('sPlan').value = s ? s.plan : ''; $('sStart').value = s ? s.startDate : ''; $('sEnd').value = s ? s.endDate : '';
    $('sCur').value = s ? s.currency : 'INR';
    $('sTotal').value = s && s.paymentTotal != null ? s.paymentTotal : ''; $('sPaid').value = s && s.paidAmount != null ? s.paidAmount : '';
    $('sPay').value = s && s.payment != null ? s.payment : ''; $('sDet').value = s ? s.paymentDetails : '';
    balance();
    $('subForm').hidden = false; $('sPlan').focus();
  }
  $('subNew').addEventListener('click', function () { openForm(null); });
  $('subCancel').addEventListener('click', function () { $('subForm').hidden = true; });
  $('subForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var body = { plan: $('sPlan').value, startDate: $('sStart').value, endDate: $('sEnd').value, currency: $('sCur').value,
      paymentTotal: $('sTotal').value, paidAmount: $('sPaid').value, payment: $('sPay').value, paymentDetails: $('sDet').value };
    var err = panelOf('tab-subscription').querySelector('[data-err]');
    if (!body.plan.trim() || !body.startDate || !body.endDate) { M.show(err, 'Fill in the plan, start date and end date.'); return; }
    var path = base() + '/subscriptions' + (editing ? '/' + editing : '');
    M.run(panelOf('tab-subscription'), $('subSave'), 'Saving…', function () {
      return M.api('POST', path, body).then(function () {
        $('subForm').hidden = true;
        return load(editing ? 'Subscription saved.' : 'Subscription "' + body.plan.trim() + '" added and made active.');
      });
    });
  });

  // ---- Line dates ---------------------------------------------------------------------------
  function renderLineDates() {
    var tb = $('lineDateRows'); tb.textContent = '';
    if (!plan.lines.length) emptyRow(tb, 5, 'No lines yet. Add lines in the Lines tab.');
    plan.lines.forEach(function (l) {
      var tr = el('tr');
      var nm = el('td'); nm.appendChild(el('b', null, l.name)); if (!l.isActive) nm.appendChild(el('span', 'hint', ' (inactive)')); tr.appendChild(nm);
      var s = el('input'); s.type = 'date'; s.value = l.startDate || ''; s.setAttribute('aria-label', 'Start date for ' + l.name);
      var e = el('input'); e.type = 'date'; e.value = l.endDate || ''; e.setAttribute('aria-label', 'End date for ' + l.name);
      var ts = el('td'); ts.appendChild(s); tr.appendChild(ts);
      var te = el('td'); te.appendChild(e); tr.appendChild(te);
      var lf = el('td'); lf.appendChild(left(l.daysLeft)); tr.appendChild(lf);
      var acts = el('td'); acts.style.whiteSpace = 'nowrap';
      var sv = el('button', 'btn small', 'Save'); sv.type = 'button';
      sv.addEventListener('click', function () {
        if (!s.value || !e.value) { M.show(panelOf('tab-subscription').querySelector('[data-err]'), 'Choose both dates for ' + l.name + '.'); return; }
        M.run(panelOf('tab-subscription'), sv, 'Saving…', function () {
          return M.api('POST', base() + '/line-dates/' + l.customerLinePkey, { startDate: s.value, endDate: e.value })
            .then(function () { return load('Dates saved for ' + l.name + '.'); });
        });
      });
      acts.appendChild(sv);
      if (l.endDate) {
        var cl = el('button', 'btn ghost small', 'Clear'); cl.type = 'button'; cl.style.marginLeft = '6px';
        cl.addEventListener('click', function () {
          M.run(panelOf('tab-subscription'), cl, 'Saving…', function () {
            return M.api('POST', base() + '/line-dates/' + l.customerLinePkey, { clear: true })
              .then(function () { return load('Dates cleared for ' + l.name + '.'); });
          });
        });
        acts.appendChild(cl);
      }
      tr.appendChild(acts);
      tb.appendChild(tr);
    });
  }

  // ---- Lite modules page (all customers) ---------------------------------------------------
  function openLite() {
    M.showOnly('liteView');
    M.show($('okMsg'), ''); M.show($('pageErr'), '');
    M.api('GET', 'modules').then(renderLite, function (x) { M.show($('liteView').querySelector('[data-err]'), x.message); });
  }
  function renderLite(b) {
    var tb = $('liteRows'); tb.textContent = '';
    b.modules.forEach(function (m) {
      var tr = el('tr');
      var nm = el('td'); nm.appendChild(el('b', null, m.name)); tr.appendChild(nm);
      tr.appendChild(el('td', 'hint', m.description));
      var st = el('td'); st.appendChild(m.isLite ? chip('on', 'In Lite') : chip('off', 'Full only')); tr.appendChild(st);
      var act = el('td'); var bt = el('button', 'btn ghost small', m.isLite ? 'Make Full only' : 'Add to Lite'); bt.type = 'button';
      bt.addEventListener('click', function () {
        var q = m.isLite
          ? 'Make ' + m.name + ' Full only? Lite customers lose it (unless switched on for them in their Modules tab).'
          : 'Add ' + m.name + ' to Lite? All Lite customers get it (unless switched off for them).';
        if (!window.confirm(q)) return;
        M.run($('liteView'), bt, 'Saving…', function () {
          return M.api('POST', 'modules/' + m.pkey + '/lite', { lite: !m.isLite }).then(function () {
            M.okMsg(m.name + (m.isLite ? ' is now Full only.' : ' is now in Lite.'));
            return M.api('GET', 'modules').then(renderLite);
          });
        });
      });
      act.appendChild(bt); tr.appendChild(act);
      tb.appendChild(tr);
    });
  }
  $('liteBtn').addEventListener('click', openLite);
})();
