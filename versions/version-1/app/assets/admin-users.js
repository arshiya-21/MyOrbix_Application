/* Users (admin.html#users) and one person (#user/<id>, access: #user/<id>/access).
   Data: GET /api/team (users and roles). Changes: /api/team/users... (company admin only; the server checks).
   MyOrbix keeps roles: a user's pages = role pages + extra - removed, so Access rules saves extra/removed. */
(function () {
  'use strict';
  var A = window.ADM;
  var $ = A.$;
  var esc = A.esc;
  var team = null;

  /** Page groups and names, as the Role & Access screen (mnt/legacy.html RC_GROUPS). Also used by admin-roles.js. */
  var GROUPS = A.PAGE_GROUPS = [
    ['Digital Twin', [['twin', 'Digital Twin', 'Factory View, Process View, Material Flow']]],
    ['Asset Performance · Maintenance', [['dash', 'Command Centre'], ['eq', 'Equipment'], ['wos', 'Work Orders'], ['plans', 'Maintenance Plan'], ['stock', 'Inventory']]],
    ['Data Management', [['io', 'Data Sources and Data Integration'], ['masters', 'Master Data']]],
    ['Administration', [['admin', 'Administration', 'Users, roles, alerts, holidays, settings, audit log'], ['library', 'Library', 'Training videos from MyOrbix']]]
  ];
  /** Pages this customer's plan has (the admin's own pages are exactly those). */
  A.planPages = function (t) { return t.me && t.me.isAdmin ? t.me.pages : (t.pages || []); };

  function load() { return A.api('GET', '/api/team').then(function (t) { team = t; return t; }); }
  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js); the list is drawn
  // again unless a person's panel or a question is open
  window.addEventListener('orbix-db-change', function (e) {
    if ((e.detail && e.detail.path || '').indexOf('/api/team') !== 0 || (A.dirty && A.dirty()) || document.querySelector('dialog[open]')) return;
    load().then(function () { try { drawUsers(); } catch (x) { /* page not drawn yet */ } }).catch(function () {});
  });
  function userOf(pkey) { return (team.users || []).filter(function (u) { return u.pkey === pkey; })[0] || null; }
  function roleOf(pkey) { return (team.roles || []).filter(function (r) { return r.pkey === pkey; })[0] || null; }

  // ---- shared by the list and the person page ----------------------------------------------------
  function isWaiting(u) { return Boolean(u.invited); }
  function statusOf(u) {
    if (u.invited) return u.inviteExpiresOn && new Date(u.inviteExpiresOn) > new Date() ? ['Invited', 'wait'] : ['Invite expired', 'stop'];
    if (u.enabled === false) return ['Disabled', 'mute'];
    if (u.locked) return ['Locked', 'stop'];
    if (u.mustChangePassword) return ['Must set password', 'wait'];
    return ['Active', ''];
  }
  function ownRules(u) { return ((u.extraPages || []).length + (u.removedPages || []).length) > 0; }
  function hhmm(d) { return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  function dayText(d) {
    var n = new Date(), days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return d.toLocaleDateString('en-GB', d.getFullYear() === n.getFullYear() ? { day: '2-digit', month: 'short' } : { day: '2-digit', month: 'short', year: 'numeric' });
  }
  /** "Today, 08:12" */
  function when(v) { var d = new Date(v); return dayText(d) + ', ' + hhmm(d); }
  function lastText(u) { return u.lastSignIn ? when(u.lastSignIn) : 'Not signed in yet'; }
  function cmd(icon, text, what, off) {
    return '<button type="button" data-act="' + what + '"' + (icon === 'unlock' || icon === 'on' ? ' data-on' : '') + (off ? ' disabled' : '') + '><svg aria-hidden="true"><use href="#i-' + icon + '"/></svg>' + text + '</button>';
  }
  /** What can be done with this person: [icon, name, action]. */
  function actionsOf(u) {
    if (u.isAdmin) return [];
    var L = [['edit', 'Edit', 'edit'], ['acc', 'Access rules', 'rules']];
    if (isWaiting(u)) return L.concat([['mail', 'Send invite again', 'invite'], ['x', 'Cancel invite', 'cancel']]);
    return L.concat([u.locked ? ['unlock', 'Unlock', 'lock'] : ['lock', 'Lock', 'lock'], u.enabled === false ? ['on', 'Enable', 'active'] : ['off', 'Disable', 'active']]);
  }
  /** The same actions with their names, for the person page (Access rules has its own tab there). */
  function commands(u) {
    return actionsOf(u).filter(function (a) { return a[2] !== 'rules'; }).map(function (a) { return cmd(a[0], a[1], a[2]); }).join('');
  }

  // ---- Users list -------------------------------------------------------------------------------
  var shown = [];
  var at = 0; // first row of the open page
  var SIZES = [10, 25, 50, 100];
  function size() { return Number($('uSize').value) || SIZES[0]; }
  /** Opens the page of the list that holds this user. */
  function pageOf(pkey) {
    var i = filtered().findIndex(function (u) { return u.pkey === pkey; });
    if (i >= 0) at = i - i % size();
  }
  function rowHtml(u) {
    var s = statusOf(u);
    return '<tr data-row="' + u.pkey + '"' + (person && person.id === u.pkey ? ' class="on"' : '') + '><td><a class="rec" href="#user/' + u.pkey + '">' + esc(u.name) + '</a></td>' +
      '<td>' + esc(u.role || 'No role') + '</td><td class="lg">' + esc(u.department) + '</td>' +
      '<td class="ls' + (u.lastSignIn ? '' : ' na') + '">' + lastText(u) + '</td>' +
      '<td class="stc"><span class="st ' + s[1] + '">' + s[0] + '</span></td><td class="ac">' + (!team.canManage ? '' : u.isAdmin ? '<span class="na" title="Contact MPM to change the company admin">Set by MPM</span>'
        : '<div>' + actionsOf(u).map(function (a) {
          return '<button type="button" data-act="' + a[2] + '"' + (a[0] === 'unlock' || a[0] === 'on' ? ' data-on' : '') + ' data-u="' + u.pkey + '" data-tip="' + a[1] + '" aria-label="' + a[1] + ': ' + esc(u.name) + '"><svg aria-hidden="true"><use href="#i-' + a[0] + '"/></svg></button>';
        }).join('') + '</div>') + '</td></tr>';
  }
  function fill(sel, first, list) {
    var v = sel.value;
    sel.innerHTML = '<option value="">' + first + '</option>' + list.map(function (x) { return '<option value="' + esc(x) + '">' + esc(x) + '</option>'; }).join('');
    sel.value = v;
    if (sel.selectedIndex < 0) sel.value = '';
  }
  function each(key) {
    return (team.users || []).map(function (u) { return u[key]; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).sort(function (a, b) { return a.localeCompare(b); });
  }
  function filtered() {
    var q = $('uq').value.trim().toLowerCase();
    var ro = $('uRole').value, de = $('uDept').value, st = $('uStat').value;
    return (team.users || []).filter(function (u) {
      return (!q || [u.name, u.email, u.contactNo, u.userName, u.designation].join(' ').toLowerCase().indexOf(q) >= 0) &&
        (!ro || u.role === ro) && (!de || u.department === de) && (!st || statusOf(u)[0] === st);
    });
  }
  function drawRows() {
    var all = team.users || [], n = size();
    shown = filtered();
    if (at >= shown.length) at = Math.max(0, Math.ceil(shown.length / n) - 1) * n;
    $('userTable').tBodies[0].innerHTML = shown.length ? shown.slice(at, at + n).map(rowHtml).join('')
      : '<tr><td colspan="6" class="na">' + (all.length ? 'No user matches these filters.' : 'No users yet.') + '</td></tr>';
    $('uClear').hidden = !($('uq').value.trim() || $('uRole').value || $('uDept').value || $('uStat').value);
    drawPager(n);
    $('uCount').textContent = (shown.length < all.length ? shown.length + ' of ' : '') + all.length + (all.length === 1 ? ' user' : ' users');
  }
  /** 1 … 4 5 6 … 12: the first, the last and the pages around the open one. */
  function drawPager(n) {
    var pages = Math.ceil(shown.length / n), now = at / n + 1, last = 0, html = '';
    $('uPager').hidden = shown.length <= SIZES[0];
    $('uRange').textContent = (at + 1) + ' to ' + Math.min(at + n, shown.length) + ' of ' + shown.length;
    for (var i = 1; i <= pages; i++) {
      if (i > 1 && i < pages && Math.abs(i - now) > 1) continue;
      if (i > last + 1) html += '<span>…</span>';
      html += '<button type="button" data-page="' + i + '"' + (i === now ? ' aria-current="page"' : '') + ' aria-label="Page ' + i + '">' + i + '</button>';
      last = i;
    }
    $('uPages').innerHTML = pages < 2 ? '' : '<button type="button" data-page="' + (now - 1) + '"' + (now === 1 ? ' disabled' : '') + '>Previous</button>' + html +
      '<button type="button" data-page="' + (now + 1) + '"' + (now === pages ? ' disabled' : '') + '>Next</button>';
  }
  function firstPage() { at = 0; drawRows(); }
  function drawUsers() {
    fill($('uRole'), 'All', each('role'));
    fill($('uDept'), 'All', each('department'));
    depts();
    $('addBtn').hidden = !team.canManage;
    $('userTable').className = 'grid stack people' + (team.canManage ? '' : ' noact') + (team.history ? '' : ' nolast');
    $('uStat').closest('.f').hidden = !team.canManage;
    drawRows();
  }
  function depts() { $('deptList').innerHTML = each('department').map(function (d) { return '<option value="' + esc(d) + '">'; }).join(''); }
  $('uSize').innerHTML = SIZES.map(function (s) { return '<option>' + s + '</option>'; }).join('');
  $('uSize').addEventListener('change', firstPage);
  $('uPages').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-page]');
    if (!b) return;
    at = (Number(b.dataset.page) - 1) * size();
    drawRows();
    $('uCount').scrollIntoView({ block: 'nearest' });
    var now = $('uPages').querySelector('[aria-current]');
    if (now) now.focus({ preventScroll: true });
  });
  $('uq').addEventListener('input', firstPage);
  ['uRole', 'uDept', 'uStat'].forEach(function (id) { $(id).addEventListener('change', firstPage); });
  $('uClear').addEventListener('click', function () { $('uq').value = $('uRole').value = $('uDept').value = $('uStat').value = ''; firstPage(); $('uq').focus(); });
  $('addBtn').addEventListener('click', function () { openUser(null); });
  var lastBtn = '';
  $('userTable').addEventListener('click', function (e) {
    var a = e.target.closest('a.rec');
    if (a) { lastBtn = 'a[href="' + a.getAttribute('href') + '"]'; return; }
    var b = e.target.closest('button[data-act]');
    var u = b && userOf(Number(b.dataset.u));
    if (!u) return;
    lastBtn = '[data-act="' + b.dataset.act + '"][data-u="' + u.pkey + '"]';
    act(b.dataset.act, u);
  });

  // ---- actions -----------------------------------------------------------------------------------
  /** The message of an action: in the panel when it is open, else on the page. */
  function say(text, kind) { A.flash(text, kind, person ? $('peMsg') : null); }
  /** One change to a person, then the open page again with the new data. */
  function send(u, path, body, text) {
    return A.api('POST', '/api/team/users/' + u.pkey + path, body).then(load).then(function () { redraw(text); say(text); })
      .catch(function (x) { say(x.message, 'err'); });
  }
  function act(what, u) {
    var ask = null, go;
    if (what === 'edit') { openUser(u); return; }
    if (what === 'rules') { A.go('user/' + u.pkey + '/access'); return; }
    if (what === 'invite') go = function () { send(u, '/invite', {}, 'Invite sent again to ' + u.email + '. The new link works for 24 hours.'); };
    if (what === 'cancel') {
      ask = { title: 'Cancel the invite for ' + u.name + '?', text: 'The link stops working and ' + u.name + ' is removed from the list.', yes: 'Cancel invite', no: 'Keep' };
      go = function () { send(u, '/cancel', {}, 'Invite cancelled. ' + u.name + ' was removed.'); };
    }
    if (what === 'lock') {
      if (!u.locked) ask = { title: 'Lock ' + u.name + '?', text: u.name + ' is signed out now and cannot sign in until you unlock the account.', yes: 'Lock' };
      go = function () { send(u, '/lock', { locked: !u.locked }, u.name + (u.locked ? ' unlocked.' : ' locked and signed out.')); };
    }
    if (what === 'active') {
      if (u.enabled) ask = { title: 'Disable ' + u.name + '?', text: u.name + ' is signed out now and cannot use MyOrbix until you enable the account again.', yes: 'Disable' };
      go = function () { send(u, '/active', { active: !u.enabled }, u.name + (u.enabled ? ' disabled and signed out.' : ' enabled.')); };
    }
    if (!ask) { go(); return; }
    ask.danger = true;
    A.ask(ask).then(function (yes) { if (yes) go(); });
  }

  // ---- Add or edit -------------------------------------------------------------------------------
  var cur = null;
  function roleNote() {
    var changed = cur && ownRules(cur) && Number($('nuRole').value) !== cur.rolePkey;
    $('nuRoleNote').textContent = changed ? 'A new role replaces the own access rules of ' + cur.name + '.' : 'The role decides which pages the person can open.';
  }
  function openUser(u) {
    var roles = team.roles || [];
    if (!roles.length) { A.flash('Add a role first, then add people.', 'err'); return; }
    var f = $('uForm').elements;
    cur = u;
    A.check($('uForm'), []);
    A.flash('', '', $('uMsg'));
    $('uDlgT').textContent = u ? 'Edit ' + u.name : 'Add user';
    $('uSave').textContent = u ? 'Save' : 'Send invite';
    $('nuRole').innerHTML = '<option value="">Choose a role</option>' + roles.map(function (r) { return '<option value="' + r.pkey + '">' + esc(r.name) + '</option>'; }).join('');
    ['firstName', 'lastName', 'email', 'contactNo', 'designation', 'department'].forEach(function (k) { f[k].value = u ? u[k] || '' : ''; });
    f.rolePkey.value = u && u.rolePkey ? u.rolePkey : '';
    $('uNote').textContent = u ? (u.invited ? '' : 'Saving signs ' + u.name + ' out. The change applies at the next sign-in.')
      : 'We e-mail a link to this person. They choose their own user name and password from it. The link works once, for 24 hours.';
    roleNote();
    $('uDlg').showModal();
    f.firstName.focus();
  }
  $('nuRole').addEventListener('change', roleNote);
  $('uCancel').addEventListener('click', function () { $('uDlg').close(); });
  $('uForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target.elements, b = {}, bad = [];
    ['firstName', 'lastName', 'email', 'contactNo', 'designation', 'department'].forEach(function (k) { b[k] = f[k].value.trim(); });
    if (!b.firstName) bad.push([f.firstName, 'Enter the first name']);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) bad.push([f.email, b.email ? 'This e-mail is not complete' : 'Enter the e-mail']);
    if (!b.designation) bad.push([f.designation, 'Enter the designation']);
    if (!b.department) bad.push([f.department, 'Enter the department']);
    if (!f.rolePkey.value) bad.push([f.rolePkey, 'Choose a role']);
    if (!A.check(e.target, bad)) return;
    b.rolePkey = Number(f.rolePkey.value);
    if (cur) {
      var same = b.rolePkey === cur.rolePkey;
      b.enabled = cur.enabled;
      b.extraPages = same ? cur.extraPages || [] : [];
      b.removedPages = same ? cur.removedPages || [] : [];
    }
    var name = (b.firstName + ' ' + b.lastName).trim();
    var text = cur ? name + ' saved.' : name + ' added. An invite was e-mailed to ' + b.email + '. The link works for 24 hours.';
    A.busy($('uSave'), true, cur ? 'Saving…' : 'Sending…');
    A.api('POST', '/api/team/users' + (cur ? '/' + cur.pkey : ''), b).then(load).then(function () { $('uDlg').close(); var made = !cur && (team.users || []).filter(function (x) { return x.email === b.email; })[0]; if (made) pageOf(made.pkey); redraw(); say(text); })
      .catch(function (x) { A.flash(x.message, 'err', $('uMsg')); }).then(function () { A.busy($('uSave'), false); });
  });

  A.page('users', {
    open: function () {
      if (back) { back = false; return; } // the panel was closed: the list is still there, as it was
      lastBtn = '';
      $('uCount').textContent = '';
      $('userTable').tBodies[0].innerHTML = '<tr><td colspan="6" class="na">Loading…</td></tr>';
      load().then(drawUsers).catch(function (x) { $('userTable').tBodies[0].innerHTML = ''; A.flash(x.message, 'err'); });
    }
  });

  // ---- One person, in a panel beside the list ------------------------------------------------------
  var person = null; // { id, tab }, tab is '' or 'access'
  var back = false; // the panel closes onto a list that is already drawn
  var changing = false; // the ticks of the access panel are open

  function focusList() { var b = lastBtn && document.querySelector(lastBtn); if (b) b.focus({ preventScroll: true }); }
  /** After a change: the list, and the panel when it is open, with the new data. */
  function redraw(text) {
    drawUsers();
    if (!person) { focusList(); return; }
    if (userOf(person.id)) { drawPerson(); return; }
    window.addEventListener('hashchange', function () { A.flash(text); }, { once: true }); // the person is gone (invite cancelled)
    A.go('users');
  }
  function dl(title, list) {
    return '<section><h3>' + title + '</h3><dl>' + list.filter(Boolean).map(function (r) {
      return '<div><dt>' + r[0] + '</dt><dd>' + (r[2] ? '<span class="st ' + r[2] + '">' + esc(r[1]) + '</span>' : esc(r[1]) || '<span class="na">Not added</span>') + '</dd></div>';
    }).join('') + '</dl></section>';
  }
  /** What needs attention, in one sentence with its button. */
  function noticeHtml(u) {
    var s = statusOf(u)[0];
    var n = {
      'Locked': ['', 'This account is locked.', 'The person cannot sign in until you unlock it.', 'Unlock', 'lock'],
      'Invited': ['w', 'Invite sent, not used yet.', 'The link works until ' + when(u.inviteExpiresOn) + '.', 'Send again', 'invite'],
      'Invite expired': ['', 'The invite link has expired.', 'It was not used in time.', 'Send invite again', 'invite'],
      'Disabled': ['w', 'This account is disabled.', 'The person cannot sign in.', 'Enable', 'active'],
      'Must set password': ['w', 'A temporary password is set.', 'The person must choose a new password at the next sign-in.']
    }[s];
    return n ? '<div class="notice ' + n[0] + '"><span><b>' + n[1] + '</b> ' + n[2] + '</span>' + (n[3] ? '<button type="button" class="btn ghost" data-act="' + n[4] + '">' + n[3] + '</button>' : '') + '</div>' : '';
  }
  function drawOverview(u) {
    var s = statusOf(u);
    $('peBody').innerHTML = (team.canManage && !u.isAdmin ? noticeHtml(u) : '') + '<div class="cgrid">' +
      dl('Details', [['E-mail', u.email], ['Phone', u.contactNo], ['Designation', u.designation], ['Department', u.department]]) +
      (team.canManage ? dl('Sign-in', [['Status', s[0], s[1] || 'ok'], team.history && ['Last sign-in', lastText(u)], !u.invited && ['User name', u.userName], ['Role', u.role || 'No role'], !u.isAdmin && ['Access', ownRules(u) ? 'Own access rules' : 'Same as role']])
        : dl('Role', [['Role', u.role || 'No role']])) + '</div>';
  }
  /** What the person can open, in words. The ticks come only with the button: most people simply have their role. */
  function drawAccessView(u) {
    var plan = A.planPages(team), have = userPages(u), r = roleOf(u.rolePkey), base = basePages(u);
    var names = function (test) { return [].concat.apply([], GROUPS.map(function (g) { return g[1]; })).filter(function (p) { return plan.indexOf(p[0]) >= 0 && test(p[0]); }).map(function (p) { return p[1]; }).join(', '); };
    var added = names(function (p) { return have.indexOf(p) >= 0 && base.indexOf(p) < 0; }), gone = names(function (p) { return have.indexOf(p) < 0 && base.indexOf(p) >= 0; });
    var rows = GROUPS.map(function (g) {
      var L = g[1].filter(function (p) { return have.indexOf(p[0]) >= 0 && plan.indexOf(p[0]) >= 0; }).map(function (p) { return p[1]; });
      return L.length ? [g[0].replace('Asset Performance · ', ''), L.join(', ')] : null;
    });
    $('peBody').innerHTML = '<p class="from">' + (r ? 'Access comes from the role <a href="#roles/' + r.pkey + '">' + esc(r.name) + '</a>' + (added || gone ? ', with a change for this person.' : '.') : 'This person has no role.') + '</p>' +
      '<div class="cgrid">' + (rows.some(Boolean) ? dl('Can open', rows) : '<p class="na">No pages yet.</p>') +
      (added || gone ? dl('Only for ' + esc(u.name), [added && ['Added', added], gone && ['Taken away', gone]]) : '') + '</div>' +
      '<button type="button" class="btn ghost give" data-change>' + (added || gone ? 'Change access' : 'Give different access') + '</button>';
  }
  /** The panel shows the details of a person or, from the Access icon, their access and nothing else. */
  function drawPerson() {
    var u = userOf(person.id);
    var access = person.tab === 'access' && team.canManage && !u.isAdmin;
    var ticks = access && changing;
    $('peName').textContent = access ? 'Access of ' + u.name : u.name;
    $('peSub').textContent = access ? '' : [u.designation, u.department].filter(Boolean).join(', ') + (u.isAdmin && team.canManage ? '. Company admin, changed by MPM only.' : '');
    $('peCmd').innerHTML = team.canManage && !access ? commands(u) : '';
    $('acForm').hidden = !ticks;
    $('peBody').hidden = ticks;
    A.dirty = null;
    A.flash('', '', $('peMsg'));
    editing = null;
    if (!$('peDlg').open) { $('peDlg').showModal(); $('peClose').focus(); }
    if (ticks) { editing = u; drawAccess(u); } else if (access) drawAccessView(u); else drawOverview(u);
  }
  function onPerson(e) {
    var b = e.target.closest('button');
    if (!b) return;
    if ('change' in b.dataset) { changing = true; drawPerson(); return; }
    var u = person && userOf(person.id);
    if (u && b.dataset.act) act(b.dataset.act, u);
  }
  $('peCmd').addEventListener('click', onPerson);
  $('peBody').addEventListener('click', onPerson);

  $('peClose').addEventListener('click', function () { A.go('users'); });
  $('peDlg').addEventListener('click', function (e) { if (e.target === e.currentTarget) A.go('users'); }); // beside the panel
  $('peDlg').addEventListener('cancel', function (e) { if (e.target === e.currentTarget) { e.preventDefault(); A.go('users'); } }); // Esc

  A.page('user', {
    menu: 'users',
    view: 'users', // the list stays under the panel
    open: function (args) {
      var at = person = { id: Number(args[0]), tab: args[1] || '' };
      changing = false;
      if (!lastBtn) lastBtn = 'a[href="#user/' + at.id + '"]';
      (team && userOf(at.id) ? Promise.resolve() : load()).then(function () {
        if (person !== at) return;
        pageOf(at.id);
        drawUsers();
        if (userOf(at.id)) { drawPerson(); return; }
        person = null;
        if ($('peDlg').open) $('peDlg').close(); // the panel of somebody else
        A.flash('That user was not found.', 'err');
      }).catch(function (x) { if (person === at) { person = null; A.flash(x.message, 'err'); } });
    },
    close: function (next) {
      back = next === 'users' && Boolean(person);
      person = editing = null;
      if ($('peDlg').open) $('peDlg').close();
      [].forEach.call(document.querySelectorAll('#userTable tr.on'), function (r) { r.classList.remove('on'); });
      if (back) focusList();
      lastBtn = '';
    }
  });

  // ---- Access rules ------------------------------------------------------------------------------
  var editing = null;
  function basePages(u) { var r = roleOf(u.rolePkey); return r ? r.pages : []; }
  function userPages(u) {
    var base = basePages(u);
    return (team.pages || []).filter(function (p) { return (base.indexOf(p) >= 0 || u.extraPages.indexOf(p) >= 0) && u.removedPages.indexOf(p) < 0; });
  }
  function boxes() { return [].slice.call(document.querySelectorAll('#acGroups input[name=pg]')); }

  function drawAccess(u) {
    var plan = A.planPages(team);
    var have = userPages(u);
    var r = roleOf(u.rolePkey);
    $('acRole').textContent = r ? 'Tick what ' + u.name + ' can open. The role ' + r.name + ' and other people do not change.' : 'This user has no role. Tick the pages they may open.';
    $('acGroups').innerHTML = GROUPS.map(function (g) {
      var items = g[1].filter(function (p) { return plan.indexOf(p[0]) >= 0; });
      return items.length ? '<div class="acg"><h3>' + esc(g[0]) + '</h3><div class="acl">' + items.map(function (p) {
        return '<label class="tick"><input type="checkbox" name="pg" value="' + p[0] + '"' + (have.indexOf(p[0]) >= 0 ? ' checked' : '') + '><span>' +
          esc(p[1]) + (p[2] ? '<small>' + esc(p[2]) + '</small>' : '') + '<small class="diff" data-diff="' + p[0] + '"></small></span></label>';
      }).join('') + '</div></div>' : '';
    }).join('') || '<p class="na">Your plan has no pages to give.</p>';
    $('acBar').hidden = false;
    markAccess();
    A.dirty = function () { return editing && accessChanges(editing) > 0; };
  }
  function accessChanges(u) {
    var have = userPages(u);
    return boxes().filter(function (i) { return i.checked !== (have.indexOf(i.value) >= 0); }).length;
  }
  function markAccess() {
    var base = basePages(editing);
    var own = 0;
    boxes().forEach(function (i) {
      var inRole = base.indexOf(i.value) >= 0;
      var t = i.checked === inRole ? '' : i.checked ? 'Added for this person' : 'Taken away from this person';
      if (t) own++;
      document.querySelector('[data-diff="' + i.value + '"]').textContent = t;
    });
    var n = accessChanges(editing);
    $('acBar').className = 'savebar' + (n ? ' on' : '');
    $('acState').textContent = n ? n + (n === 1 ? ' change' : ' changes') + ' not saved' : 'No changes';
    $('acSave').disabled = !n;
    $('acReset').disabled = !own;
  }
  $('acGroups').addEventListener('change', markAccess);
  $('acCancel').addEventListener('click', function () { changing = false; drawPerson(); });
  $('acReset').addEventListener('click', function () {
    var base = basePages(editing);
    boxes().forEach(function (i) { i.checked = base.indexOf(i.value) >= 0; });
    markAccess();
  });

  /** extra / removed pages from the ticks; pages outside the plan keep what they had. */
  function rulesFromTicks(u) {
    var base = basePages(u);
    var shown = {}, extra = [], removed = [];
    boxes().forEach(function (i) { shown[i.value] = i.checked; });
    (team.pages || []).forEach(function (p) {
      if (!(p in shown)) {
        if (u.extraPages.indexOf(p) >= 0) extra.push(p);
        if (u.removedPages.indexOf(p) >= 0) removed.push(p);
        return;
      }
      if (shown[p] && base.indexOf(p) < 0) extra.push(p);
      if (!shown[p] && base.indexOf(p) >= 0) removed.push(p);
    });
    return { extraPages: extra, removedPages: removed };
  }
  function saveAccess() {
    var u = editing;
    var rules = rulesFromTicks(u);
    A.busy($('acSave'), true);
    A.api('POST', '/api/team/users/' + u.pkey, {
      firstName: u.firstName, lastName: u.lastName, email: u.email, contactNo: u.contactNo, designation: u.designation,
      department: u.department, rolePkey: u.rolePkey, enabled: u.enabled, extraPages: rules.extraPages, removedPages: rules.removedPages
    }).then(load).then(function () {
      A.busy($('acSave'), false);
      changing = false;
      redraw();
      say('Access saved for ' + u.name + '.');
    }).catch(function (x) { A.busy($('acSave'), false); say(x.message, 'err'); });
  }
  $('acForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!editing || !accessChanges(editing)) return;
    if (editing.invited) { saveAccess(); return; }
    A.ask({ title: 'Save access rules?', text: editing.name + ' is signed out now and gets the new pages at the next sign-in.', yes: 'Save' }).then(function (yes) { if (yes) saveAccess(); });
  });
})();
