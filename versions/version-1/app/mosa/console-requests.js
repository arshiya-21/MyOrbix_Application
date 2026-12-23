/* MyOrbix super admin console: requests from the website (invite, demo, updates sign-up).
   Talks to /mosa/api/requests (server/requests-api.mjs). Uses window.MOSA from console.js.
   Everything from the website is shown with textContent only. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var el = M.el, chip = M.chip;
  var view = $('reqView');
  var STATUSES = {
    invite: ['new', 'contacted', 'approved', 'rejected'],
    demo: ['new', 'contacted', 'scheduled', 'done', 'closed'],
    updates: ['new', 'done']
  };
  var FINAL = ['approved', 'rejected'];
  var TYPE_NAME = { invite: 'Invite', demo: 'Demo', updates: 'Updates sign-up' };
  var STATUS_KIND = { new: 'warn', contacted: 'off', scheduled: 'off', approved: 'on', done: 'on', rejected: 'bad', closed: 'off' };
  var SOURCE_NAMES = { INTERNET: 'Internet', EMAIL: 'E-mail', SALES_REPRESENTATIVE: 'Sales representative', OTHER: 'Other' };
  var LABELS = {
    companySize: 'Company size', plants: 'Number of plants', processType: 'Type of process', goals: 'What they want help with',
    timeline: 'When they want to start', currentSystems: 'Systems used today', requirements: 'Requirements', format: 'Demo format',
    attendees: 'People joining', preferredDate: 'Preferred date', preferredTime: 'Preferred time', interests: 'Areas of interest'
  };
  var list = [];
  var open = null; // the request shown in the form

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
  function when(v) {
    var d = new Date(v);
    return isNaN(d) ? '' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function err() { return view.querySelector('.head ~ [data-err]'); }

  // ---- badge on the customer list (new requests) ---------------------------------------
  function refreshBadge() {
    return M.api('GET', 'requests/counts').then(function (c) {
      var n = c.new.invite + c.new.demo + c.new.updates;
      $('reqBadge').textContent = n; $('reqBadge').hidden = !n;
      $('reqMail').textContent = c.mailQueued
        ? c.mailQueued + (c.mailQueued === 1 ? ' e-mail' : ' e-mails') + ' waiting to be sent.'
        : '';
    }, function () { /* the list still works without the counts */ });
  }

  // ---- list ------------------------------------------------------------------------------
  function fillStatusFilter() {
    var type = $('reqType').value, sel = $('reqStatus'), keep = sel.value;
    var all = type ? STATUSES[type] : ['new', 'contacted', 'scheduled', 'approved', 'rejected', 'done', 'closed'];
    sel.textContent = '';
    sel.appendChild(new Option('Any status', ''));
    all.forEach(function (s) { sel.appendChild(new Option(cap(s), s)); });
    sel.value = all.indexOf(keep) >= 0 ? keep : '';
  }
  function load() {
    M.show(err(), '');
    var q = [];
    if ($('reqType').value) q.push('type=' + encodeURIComponent($('reqType').value));
    if ($('reqStatus').value) q.push('status=' + encodeURIComponent($('reqStatus').value));
    refreshBadge();
    return M.api('GET', 'requests' + (q.length ? '?' + q.join('&') : '')).then(function (b) { list = b.requests; render(); },
      function (x) { M.show(err(), x.message); });
  }
  function render() {
    var tb = $('reqRows'); tb.textContent = '';
    $('reqCount').textContent = list.length + (list.length === 1 ? ' request' : ' requests');
    if (!list.length) {
      var tr0 = el('tr'), td0 = el('td', 'empty', 'No requests match.'); td0.colSpan = 6; tr0.appendChild(td0); tb.appendChild(tr0); return;
    }
    list.forEach(function (r) {
      var tr = el('tr', 'click' + (open && open.pkey === r.pkey ? ' sel' : '')); tr.tabIndex = 0; tr.setAttribute('role', 'button');
      tr.appendChild(el('td', null, when(r.createdOn)));
      tr.appendChild(el('td', 'mono', r.reference));
      tr.appendChild(el('td', null, TYPE_NAME[r.type] || r.type));
      var from = el('td');
      from.appendChild(el('b', null, r.company || r.email));
      if (r.company) from.appendChild(el('div', 'hint', (r.fullName || '') + ' · ' + r.email));
      tr.appendChild(from);
      tr.appendChild(el('td', null, r.industry || '—'));
      var st = el('td'); st.appendChild(chip(STATUS_KIND[r.status] || 'off', cap(r.status))); tr.appendChild(st);
      var pick = function () { showOne(r); };
      tr.addEventListener('click', pick);
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') pick(); });
      tb.appendChild(tr);
    });
  }

  // ---- one request -----------------------------------------------------------------------
  function row(dl, k, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
    dl.appendChild(el('dt', null, k));
    dl.appendChild(el('dd', null, Array.isArray(v) ? v.join(', ') : String(v)));
  }
  function showOne(r) {
    open = r;
    var f = $('reqOne');
    $('reqTitle').textContent = (TYPE_NAME[r.type] || r.type) + ' · ' + (r.company || r.email);
    $('reqSub').textContent = r.reference + ' · received ' + when(r.createdOn) +
      (r.handledBy ? ' · last changed by ' + r.handledBy + ' on ' + when(r.handledOn) : '') +
      (r.mailStatus ? ' · e-mail to MPM: ' + r.mailStatus : '');
    var dl = $('reqData'); dl.textContent = '';
    row(dl, 'Name', r.fullName); row(dl, r.type === 'invite' ? 'Designation' : 'Job title', r.jobTitle);
    row(dl, 'Department', r.department); row(dl, 'E-mail', r.email); row(dl, 'Phone', r.phone);
    row(dl, 'Heard about us', SOURCE_NAMES[r.sourceOfInfo] || r.sourceOfInfo);
    row(dl, 'Company', r.company); row(dl, 'Company phone', r.companyPhone); row(dl, 'Website', r.website); row(dl, 'Industry', r.industry);
    if (r.type === 'invite') {
      row(dl, 'Address', [r.address1, r.address2].filter(Boolean).join(', '));
      row(dl, 'City', r.city); row(dl, 'State', r.state); row(dl, 'PIN / ZIP', r.zip); row(dl, 'Country', r.country);
      row(dl, 'Company size', r.companySize); row(dl, 'Number of plants', r.plants); row(dl, 'Type of process', r.processType);
      row(dl, 'Systems used today', r.currentSystems); row(dl, 'What they want help with', r.additionalInfo);
      row(dl, 'When they want to start', r.timeline);
    } else {
      row(dl, 'Location', [r.city, r.country].filter(Boolean).join(', '));
    }
    Object.keys(r.details || {}).forEach(function (k) { row(dl, LABELS[k] || k, r.details[k]); });
    row(dl, 'Sent from', r.page);
    if (r.status === 'approved' && r.approvedFull != null) row(dl, 'Approved as', r.approvedFull ? 'Full version' : 'Lite version');
    var sel = $('reqSet'); sel.textContent = '';
    (STATUSES[r.type] || []).forEach(function (s) { sel.appendChild(new Option(cap(s), s)); });
    sel.value = r.status;
    var final = FINAL.indexOf(r.status) >= 0;
    sel.disabled = final;
    $('reqNote').value = r.note || '';
    $('reqMakeCust').hidden = !(r.type === 'invite' && r.status !== 'rejected');
    M.show(f.querySelector('[data-err]'), '');
    f.hidden = false;
    render();
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('reqOne').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!open) return;
    var status = $('reqSet').value;
    if (FINAL.indexOf(status) >= 0 && status !== open.status &&
      !window.confirm(cap(status) + ' this request from "' + (open.company || open.email) + '"? This cannot be changed afterwards.')) return;
    var f = $('reqOne'), pkey = open.pkey;
    M.run(f, $('reqSave'), 'Saving…', function () {
      return M.api('POST', 'requests/' + pkey + '/status', { status: status, note: $('reqNote').value }).then(function () {
        M.okMsg('Request ' + open.reference + ' saved as ' + status + '.');
        return load().then(function () {
          var again = list.filter(function (x) { return x.pkey === pkey; })[0];
          if (again) showOne(again); else { f.hidden = true; open = null; }
        });
      });
    });
  });
  $('reqClose').addEventListener('click', function () { $('reqOne').hidden = true; open = null; render(); });

  // invite -> the Add customer form, filled in from the request (the super admin checks and creates it)
  $('reqMakeCust').addEventListener('click', function () {
    var r = open; if (!r) return;
    view.hidden = true; M.show($('okMsg'), '');
    M.openList();
    $('addBtn').click();
    $('nName').value = r.company || '';
    $('nWeb').value = r.website || '';
    if (r.approvedFull != null) $('nVer').value = r.approvedFull ? '1' : '0'; // as approved from the e-mail link
    $('nName').dispatchEvent(new Event('input'));
    M.okMsg('Filled in from request ' + r.reference + '. Check the details, create the customer, then set the request to Approved.');
    $('nName').focus();
  });

  // ---- open / back -------------------------------------------------------------------------
  function openRequests() {
    M.showOnly('reqView');
    M.show($('okMsg'), ''); M.show($('pageErr'), '');
    $('reqOne').hidden = true; open = null;
    fillStatusFilter();
    load();
  }
  $('reqBtn').addEventListener('click', openRequests);
  $('reqType').addEventListener('change', function () { fillStatusFilter(); load(); });
  $('reqStatus').addEventListener('change', load);

  // the badge appears once the console has signed in (console.js shows the list then)
  new MutationObserver(function () { if (!$('console').hidden) refreshBadge(); }).observe($('console'), { attributes: true, attributeFilter: ['hidden'] });
  if (!$('console').hidden) refreshBadge();
})();
