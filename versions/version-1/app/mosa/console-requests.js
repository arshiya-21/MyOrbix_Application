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
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /** "2026-12-29" + "14:30" -> "29-Dec-2026 14:30 IST" */
  function meetText(m) { var p = m.date.split('-'); return p[2] + '-' + MON[Number(p[1]) - 1] + '-' + p[0] + ' ' + m.time + ' IST'; }

  // ---- demo meeting fields: shown when a demo is set to Scheduled ---------------------------
  function isMeeting() { return open && open.type === 'demo' && $('reqSet').value === 'scheduled'; }
  function showMeeting() { $('reqMeet').hidden = !isMeeting(); }
  /* the same link checks as the server (myorbix-db/lib/demo-mail.js) */
  var KIND_HOST = {
    google_meet: /^https:\/\/meet\.google\.com\/[a-z]{3,4}-[a-z]{4}-[a-z]{3,4}(\?\S*)?$/i,
    teams: /^https:\/\/(teams\.microsoft\.com|teams\.live\.com)\/\S+$/i,
    zoom: /^https:\/\/([\w-]+\.)?zoom\.us\/\S+$/i
  };
  var KIND_NAME = { google_meet: 'Google Meet', teams: 'Microsoft Teams', zoom: 'Zoom', link: 'online' };
  function kindOf(url) { return ['google_meet', 'teams', 'zoom'].filter(function (k) { return KIND_HOST[k].test(url); })[0] || 'link'; }
  /** A pasted invite -> { link, kind, dial } (same rules as the server's parseInvite). */
  function parseInvite(t) {
    var urls = (t.match(/https:\/\/[^\s<>"')\]]+/gi) || []).map(function (u) { return u.replace(/[.,;]+$/, ''); })
      .filter(function (u) { return !/tel\.meet|support\.google|aka\.ms|go\.microsoft|zoom\.us\/(u|download|support)/i.test(u); });
    var link = urls.filter(function (u) { return kindOf(u) !== 'link'; })[0] || urls[0] || null;
    var phone = /(?:or dial|dial[- ]in(?: by phone)?|dial by your location|join by phone)\s*:?\s*((?:\([A-Z]{2}\)\s*)?\+?\d[\d ().-]{6,}\d)/i.exec(t);
    var get = function (re) { var m = re.exec(t); return m ? m[1].replace(/\s+/g, ' ').trim() : ''; };
    var codes = [];
    var pin = get(/\bPIN\s*:?\s*([\d ]{3,24}#?)/i), conf = get(/conference id\s*:?\s*([\d ]{3,24}#?)/i);
    if (pin) codes.push('PIN: ' + pin);
    else if (conf) codes.push('Conference ID: ' + conf);
    else {
      var id = get(/meeting id\s*:?\s*([\d ]{3,24})/i), pass = get(/passcode\s*:?\s*(\w{3,24})/i);
      if (id) codes.push('Meeting ID: ' + id);
      if (pass) codes.push('Passcode: ' + pass);
    }
    return { link: link, kind: link ? kindOf(link) : null, dial: phone ? [phone[1].replace(/\s+/g, ' ').trim()].concat(codes).join(', ') : '' };
  }
  function showKind() {
    var isPlace = $('reqMeetKind').value === 'place';
    $('reqMeetWhereLab').textContent = isPlace ? 'Place' : 'Meeting link';
    $('reqMeetWhere').placeholder = isPlace ? 'The office or plant address' : 'Paste the meeting link, or the whole invite from Google Calendar / Teams / Zoom';
    $('reqMeetDialBox').hidden = isPlace;
  }
  /** A pasted invite is reduced to its link and dial-in; on paste (isPaste) the type is set from the link too. */
  function tidyLink(isPaste) {
    var box = $('reqMeetWhere'), hint = $('reqMeetHint'), text = box.value.trim();
    hint.textContent = '';
    if ($('reqMeetKind').value === 'place' || !text) return;
    var found = parseInvite(text);
    if (!found.link) { hint.textContent = 'No https:// link found. Paste the meeting link.'; return; }
    var isInvite = found.link !== text;
    box.value = found.link;
    if (isPaste === true) $('reqMeetKind').value = found.kind;
    if (found.dial && !$('reqMeetDial').value.trim()) $('reqMeetDial').value = found.dial;
    showKind();
    hint.textContent = isInvite
      ? 'Picked out the ' + KIND_NAME[found.kind] + ' link' + (found.dial ? ' and the dial-in' : '') + ' from the invite. Check the date and time above match the invite.'
      : '';
  }
  function fillMeeting(r) {
    var m = r.meeting, d = r.details || {};
    $('reqMeetTo').textContent = r.email || '';
    $('reqMeetDate').value = m ? m.date : (/^\d{4}-\d{2}-\d{2}$/.test(d.preferredDate || '') ? d.preferredDate : '');
    $('reqMeetTime').value = m ? m.time : (/^Afternoon/.test(d.preferredTime || '') ? '14:00' : /^Morning/.test(d.preferredTime || '') ? '10:00' : '');
    $('reqMeetMin').value = String((m && m.minutes) || 60);
    $('reqMeetKind').value = (m && m.kind) || (/office|plant/i.test(d.format || '') ? 'place' : 'google_meet');
    $('reqMeetWhere').value = m ? m.where || '' : '';
    $('reqMeetDial').value = m ? m.dial || '' : '';
    $('reqMeetHint').textContent = '';
    showKind();
    showMeeting();
  }
  function meetingBody() {
    if (!isMeeting()) return {};
    var isPlace = $('reqMeetKind').value === 'place';
    return {
      meetingDate: $('reqMeetDate').value, meetingTime: $('reqMeetTime').value, meetingMinutes: Number($('reqMeetMin').value),
      meetingKind: $('reqMeetKind').value, meetingWhere: $('reqMeetWhere').value.trim(), meetingDial: isPlace ? '' : $('reqMeetDial').value.trim()
    };
  }
  function isMeetingChanged() {
    var m = open.meeting, b = meetingBody();
    return !m || open.status !== 'scheduled' || m.date !== b.meetingDate || m.time !== b.meetingTime || (m.where || '') !== b.meetingWhere ||
      Number(m.minutes) !== b.meetingMinutes || (m.kind || '') !== b.meetingKind || (m.dial || '') !== b.meetingDial;
  }
  /** Checks before saving, so the e-mail is not refused by the server for a simple slip. */
  function meetingProblem(b) {
    if (!b.meetingDate || !b.meetingTime) return 'Enter the meeting date and start time.';
    if (!b.meetingWhere) return b.meetingKind === 'place' ? 'Enter the place of the meeting.' : 'Paste the meeting link.';
    if (b.meetingKind === 'place') return '';
    if (!/^https:\/\/\S+$/i.test(b.meetingWhere)) return 'The meeting link must start with https://';
    if (KIND_HOST[b.meetingKind] && !KIND_HOST[b.meetingKind].test(b.meetingWhere)) return 'That is not a ' + KIND_NAME[b.meetingKind] + ' link.';
    return '';
  }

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
    if (r.meeting) row(dl, 'Meeting', meetText(r.meeting) + (r.meeting.minutes ? ' (' + r.meeting.minutes + ' min)' : '') + ' - ' + (r.meeting.where || '') + (r.meeting.dial ? ' - dial ' + r.meeting.dial : ''));
    row(dl, 'Sent from', r.page);
    if (r.status === 'approved' && r.approvedFull != null) row(dl, 'Approved as', r.approvedFull ? 'Full version' : 'Lite version');
    var sel = $('reqSet'); sel.textContent = '';
    (STATUSES[r.type] || []).forEach(function (s) { sel.appendChild(new Option(cap(s), s)); });
    sel.value = r.status;
    var final = FINAL.indexOf(r.status) >= 0;
    sel.disabled = final;
    $('reqNote').value = r.note || '';
    fillMeeting(r);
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
    if (isMeeting()) {
      var b = meetingBody();
      tidyLink(false); b = meetingBody();
      var problem = meetingProblem(b);
      if (problem) { M.show(f0(), problem); return; }
    }
    var f = $('reqOne'), pkey = open.pkey;
    var body = Object.assign({ status: status, note: $('reqNote').value }, meetingBody());
    M.run(f, $('reqSave'), 'Saving…', function () {
      return M.api('POST', 'requests/' + pkey + '/status', body).then(function (res) {
        M.okMsg('Request ' + open.reference + ' saved as ' + status + '.' + (res && res.mailedTo ? ' The meeting details are e-mailed to ' + res.mailedTo + '.' : ''));
        return load().then(function () {
          var again = list.filter(function (x) { return x.pkey === pkey; })[0];
          if (again) showOne(again); else { f.hidden = true; open = null; }
        });
      });
    });
  });
  function f0() { return $('reqOne').querySelector('[data-err]'); }
  $('reqSet').addEventListener('change', showMeeting);
  $('reqMeetKind').addEventListener('change', function () { showKind(); $('reqMeetHint').textContent = ''; });
  $('reqMeetWhere').addEventListener('paste', function () { setTimeout(function () { tidyLink(true); }, 0); });
  $('reqMeetWhere').addEventListener('change', function () { tidyLink(false); });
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
