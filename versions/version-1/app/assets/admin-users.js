/* User Management and Access Rules, as SandMan /customer/admin/user_mgmt and /access_control/{user}.
   Data: GET /api/team (users and roles). Changes: /api/team/users... (company admin only; the server checks).
   MyOrbix keeps roles: a user's pages = role pages + extra - removed, so Access Rules saves extra/removed. */
(function () {
  'use strict';
  var A = window.ADM;
  var $ = A.$;
  var esc = A.esc;
  var team = null;

  /** Page groups and names, as the Role & Access screen (mnt/legacy.html RC_GROUPS). */
  var GROUPS = [
    ['Digital Twin', [['twin', 'Digital Twin', 'Factory View, Process View, Material Flow']]],
    ['Asset Performance · Maintenance', [['dash', 'Command Centre'], ['eq', 'Equipment'], ['wos', 'Work Orders'], ['plans', 'Maintenance Plan'], ['stock', 'Inventory']]],
    ['Data Management', [['io', 'Data Sources & Data Integration'], ['masters', 'Master Data']]],
    ['Administration', [['admin', 'Administration', 'Users, roles, alerts, holidays, settings, audit log'], ['library', 'Library', 'Training videos from MyOrbix']]]
  ];

  function load() {
    return A.api('GET', '/api/team').then(function (t) { team = t; return t; });
  }
  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js)
  window.addEventListener('orbix-db-change', function (e) {
    if ((e.detail && e.detail.path || '').indexOf('/api/team') !== 0 || editing || document.querySelector('dialog[open]')) return;
    load().then(function () { try { drawUsers(); } catch (x) { /* page not drawn yet */ } }).catch(function () {});
  });
  function userOf(pkey) { return (team.users || []).filter(function (u) { return u.pkey === pkey; })[0] || null; }
  function roleOf(pkey) { return (team.roles || []).filter(function (r) { return r.pkey === pkey; })[0] || null; }

  // ---- User Management ------------------------------------------------------------------------
  function rowHtml(u) {
    var who = '<b>' + esc(u.name) + '</b>' + (u.enabled === false ? '<span class="tag">Disabled</span>' : '') +
      (u.locked ? '<span class="tag bad">Locked</span>' : '') +
      (u.invited ? '<span class="tag" title="' + esc(inviteNote(u)) + '">Invited</span>' : '') +
      '<small>' + esc(u.userName ? u.userName + ' · ' : '') + esc(u.role || '') + '</small>';
    var rules;
    if (u.isAdmin) rules = '<span class="na" title="The admin\'s pages come from the modules MPM set up for your company.">Set by MPM</span>';
    else if (!team.canManage) rules = '<span class="na">-</span>';
    else if (u.invited) {
      rules = '<div class="ar"><button type="button" class="link" data-act="rules" data-u="' + u.pkey + '">Edit Access Rules</button>' +
        '<button type="button" class="link" data-act="invite" data-u="' + u.pkey + '">Send Invite Again</button>' +
        '<button type="button" class="link bad" data-act="cancel" data-u="' + u.pkey + '">Cancel Invite</button></div>';
    } else {
      rules = '<div class="ar"><button type="button" class="link" data-act="rules" data-u="' + u.pkey + '">Edit Access Rules</button>' +
        '<button type="button" class="link' + (u.enabled ? ' bad' : '') + '" data-act="active" data-u="' + u.pkey + '">' + (u.enabled ? 'Disable' : 'Enable') + '</button>' +
        '<button type="button" class="link' + (u.locked ? '' : ' bad') + '" data-act="lock" data-u="' + u.pkey + '">' + (u.locked ? 'Unlock' : 'Lock') + '</button></div>';
    }
    return '<tr' + (u.enabled === false ? ' class="off"' : '') + '><td>' + who + '</td><td>' + esc(u.designation) + '</td><td>' +
      esc(u.department) + '</td><td>' + esc(u.contactNo) + '</td><td>' + esc(u.email) + '</td><td>' + rules + '</td></tr>';
  }

  function drawUsers() {
    var body = $('userTable').tBodies[0];
    var list = team.users || [];
    body.innerHTML = list.length ? list.map(rowHtml).join('') : '<tr><td colspan="6" class="na">No users yet.</td></tr>';
    $('addUser').hidden = !team.canManage;
    $('rolesBtn').hidden = !team.canManage;
    var sel = $('nuRole');
    var roles = team.roles || [];
    sel.innerHTML = roles.length
      ? '<option value="">Choose a role</option>' + roles.map(function (r) { return '<option value="' + r.pkey + '">' + esc(r.name) + '</option>'; }).join('')
      : '<option value="">No roles yet - add one under Roles</option>';
    sel.disabled = !roles.length;
  }

  function inviteNote(u) {
    if (!u.inviteExpiresOn) return 'The invite link has expired. Send it again.';
    var d = new Date(u.inviteExpiresOn);
    return d < new Date() ? 'The invite link has expired. Send it again.' : 'Waiting to join. The link works until ' + d.toLocaleString() + '.';
  }

  function inviteAct(act, u) {
    if (act === 'cancel' && !confirm('Cancel the invite for ' + u.name + '? They will be removed from the list.')) return Promise.resolve();
    var text = act === 'cancel' ? 'Invite cancelled. ' + u.name + ' was removed.' : 'Invite sent again to ' + u.email + '. The new link works for 24 hours.';
    return A.api('POST', '/api/team/users/' + u.pkey + '/' + act, {}).then(load).then(function () { drawUsers(); A.flash(text); });
  }

  function toggle(act, u) {
    if (act === 'invite' || act === 'cancel') return inviteAct(act, u);
    var on = act === 'active' ? !u.enabled : !u.locked;
    var body = act === 'active' ? { active: on } : { locked: on };
    var text = act === 'active'
      ? (on ? 'User enabled successfully.' : 'User disabled successfully. ' + u.name + ' has been signed out.')
      : (on ? 'User locked successfully. ' + u.name + ' has been signed out.' : 'User unlocked successfully.');
    return A.api('POST', '/api/team/users/' + u.pkey + '/' + act, body).then(load).then(function () { drawUsers(); A.flash(text); });
  }

  $('userTable').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var u = userOf(Number(b.dataset.u));
    if (!u) return;
    if (b.dataset.act === 'rules') { A.go('access/' + u.pkey); return; }
    b.disabled = true;
    toggle(b.dataset.act, u).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { b.disabled = false; });
  });

  $('rolesBtn').addEventListener('click', function () {
    var s = A.shell();
    if (s && s.openUsersTab) s.openUsersTab('roles');
  });

  $('addUser').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    var v = function (n) { return f.elements[n].value.trim(); };
    var missing = [['firstName', 'Name'], ['email', 'Email Id'], ['designation', 'Designation'], ['department', 'Department'],
      ['rolePkey', 'Role']].filter(function (x) { return !v(x[0]); });
    if (missing.length) { A.flash('Fill in: ' + missing.map(function (x) { return x[1]; }).join(', ') + '.', 'err'); return; }
    var body = {
      firstName: v('firstName'), lastName: v('lastName'), email: v('email'), contactNo: v('contactNo'),
      designation: v('designation'), department: v('department'), rolePkey: Number(v('rolePkey'))
    };
    var btn = f.querySelector('[type=submit]');
    A.busy(btn, true, 'Sending…');
    A.api('POST', '/api/team/users', body).then(load).then(function () {
      f.reset();
      drawUsers();
      A.flash((body.firstName + ' ' + body.lastName).trim() + ' added. An invite was e-mailed to ' + body.email +
        '. The link works for 24 hours.');
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { A.busy(btn, false); });
  });

  A.page('users', {
    open: function () {
      $('userTable').tBodies[0].innerHTML = '<tr><td colspan="6" class="na">Loading…</td></tr>';
      load().then(drawUsers).catch(function (x) { A.flash(x.message, 'err'); });
    }
  });

  // ---- Access Rules ---------------------------------------------------------------------------
  var editing = null;

  /** Pages this customer's plan has (the admin's own pages are exactly those). */
  function planPages() {
    return team.me && team.me.isAdmin ? team.me.pages : (team.pages || []);
  }
  function userPages(u) {
    var r = roleOf(u.rolePkey);
    var base = r ? r.pages : [];
    return (team.pages || []).filter(function (p) {
      return (base.indexOf(p) >= 0 || u.extraPages.indexOf(p) >= 0) && u.removedPages.indexOf(p) < 0;
    });
  }

  function drawAccess(u) {
    var inPlan = planPages();
    var have = userPages(u);
    var r = roleOf(u.rolePkey);
    $('acWho').textContent = 'User - ' + (u.userName || 'Invited') + (u.name ? ' (' + u.name + ')' : '');
    $('acRole').textContent = r
      ? 'Role: ' + r.name + '. The ticks start from the role; changes here apply to this user only. Saving signs ' + u.name + ' out so the new pages apply at once.'
      : 'This user has no role. Tick the pages they may open.';
    $('acGroups').innerHTML = GROUPS.map(function (g) {
      var items = g[1].filter(function (p) { return inPlan.indexOf(p[0]) >= 0; });
      if (!items.length) return '';
      return '<div class="acg"><h3>' + esc(g[0]) + '</h3><div class="acl">' + items.map(function (p) {
        return '<label class="tick"><input type="checkbox" name="pg" value="' + p[0] + '"' + (have.indexOf(p[0]) >= 0 ? ' checked' : '') + '><span>' +
          esc(p[1]) + (p[2] ? '<small>' + esc(p[2]) + '</small>' : '') + '</span></label>';
      }).join('') + '</div></div>';
    }).join('') || '<p class="na">Your plan has no pages to give.</p>';
  }

  /** extra / removed pages from the ticks; pages outside the plan keep what they had. */
  function rulesFromTicks(u) {
    var r = roleOf(u.rolePkey);
    var base = r ? r.pages : [];
    var shown = [].map.call(document.querySelectorAll('#acGroups input[name=pg]'), function (i) { return i.value; });
    var ticked = [].filter.call(document.querySelectorAll('#acGroups input[name=pg]'), function (i) { return i.checked; }).map(function (i) { return i.value; });
    var extra = [];
    var removed = [];
    (team.pages || []).forEach(function (p) {
      if (shown.indexOf(p) < 0) {
        if (u.extraPages.indexOf(p) >= 0) extra.push(p);
        if (u.removedPages.indexOf(p) >= 0) removed.push(p);
        return;
      }
      var on = ticked.indexOf(p) >= 0;
      if (on && base.indexOf(p) < 0) extra.push(p);
      if (!on && base.indexOf(p) >= 0) removed.push(p);
    });
    return { extraPages: extra, removedPages: removed };
  }

  $('acForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var u = editing;
    if (!u) return;
    var rules = rulesFromTicks(u);
    var body = {
      firstName: u.firstName, lastName: u.lastName, email: u.email, contactNo: u.contactNo, designation: u.designation,
      department: u.department, rolePkey: u.rolePkey, enabled: u.enabled,
      extraPages: rules.extraPages, removedPages: rules.removedPages
    };
    var btn = e.target.querySelector('[type=submit]');
    A.busy(btn, true);
    A.api('POST', '/api/team/users/' + u.pkey, body).then(load).then(function () {
      editing = userOf(u.pkey);
      if (editing) drawAccess(editing);
      A.flash('Access Rules saved. ' + u.name + ' has been signed out and gets the new pages at the next sign-in.');
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { A.busy(btn, false); });
  });
  $('acBack').addEventListener('click', function () { A.go('users'); });

  A.page('access', {
    open: function (args) {
      editing = null;
      $('acGroups').innerHTML = '<p class="na">Loading…</p>';
      $('acWho').textContent = '';
      $('acRole').textContent = '';
      load().then(function () {
        if (!team.canManage) throw new Error('Only your company admin can change access rules.');
        var u = userOf(Number(args[0]));
        if (!u) throw new Error('That user was not found. Go back to User Management.');
        if (u.isAdmin) throw new Error('The company admin always has every page of your plan.');
        editing = u;
        drawAccess(u);
      }).catch(function (x) { $('acGroups').innerHTML = ''; A.flash(x.message, 'err'); });
    }
  });
})();
