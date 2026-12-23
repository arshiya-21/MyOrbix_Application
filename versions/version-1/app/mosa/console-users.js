/* MyOrbix super admin console: Users tab - the customer's people (not the admin, who has the Customer Admin tab).
   Add (invite e-mail), edit details / role / access rules, lock, disable, resend or cancel an invite, and a password
   reset by e-mail link. Talks to /mosa/api/customers/<c>/team and /users (server/mosa-team-api.mjs). textContent only. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var GROUPS = [ // as the customer admin's Access Rules (assets/admin-users.js)
    ['Digital Twin', [['twin', 'Digital Twin']]],
    ['Asset Performance · Maintenance', [['dash', 'Command Centre'], ['eq', 'Equipment'], ['wos', 'Work Orders'], ['plans', 'Maintenance Plan'], ['stock', 'Inventory']]],
    ['Data Management', [['io', 'Data Sources & Data Integration'], ['masters', 'Master Data']]],
    ['Administration', [['admin', 'Administration']]]
  ];
  var team = null, editing = null, loadedFor = null;

  var base = function () { return 'customers/' + M.current().pkey; };
  var panel = function () { return $('tab-users'); };
  var errBox = function () { return panel().querySelector('[data-err]'); };
  function userOf(pkey) { return (team.users || []).filter(function (u) { return u.pkey === pkey; })[0] || null; }
  function roleOf(pkey) { return (team.roles || []).filter(function (r) { return r.pkey === pkey; })[0] || null; }

  function load() {
    var c = M.current();
    if (!c) return Promise.resolve();
    loadedFor = c.pkey;
    $('uRows').textContent = '';
    $('uRows').appendChild(row1('Loading…'));
    return M.api('GET', base() + '/team').then(function (t) { team = t; draw(); })
      .catch(function (x) { M.show(errBox(), x.message); $('uRows').textContent = ''; });
  }
  function row1(text) { var tr = M.el('tr'), td = M.el('td', 'na', text); td.colSpan = 8; tr.appendChild(td); return tr; }

  function status(u) {
    if (u.isAdmin) return M.chip('on', 'Admin');
    if (u.invited) {
      var live = u.inviteExpiresOn && new Date(u.inviteExpiresOn) > new Date();
      var ch = M.chip(live ? 'warn' : 'bad', live ? 'Invited' : 'Invite expired');
      ch.title = live ? 'Link works until ' + new Date(u.inviteExpiresOn).toLocaleString() : 'Send the invite again.';
      return ch;
    }
    if (!u.enabled) return M.chip('off', 'Disabled');
    if (u.locked) return M.chip('bad', 'Locked');
    return M.chip('on', 'Active');
  }

  function btn(text, onClick, danger) {
    var b = M.el('button', 'btn small ' + (danger ? 'danger' : 'ghost'), text);
    b.type = 'button';
    b.addEventListener('click', function () { onClick(b); });
    return b;
  }

  function actions(u) {
    var box = M.el('div', 'uacts');
    if (u.isAdmin) { box.appendChild(M.el('span', 'hint', 'Customer Admin tab')); return box; }
    box.appendChild(btn('Edit', function () { openForm(u); }));
    if (u.invited) {
      box.appendChild(btn('Send invite again', function (b) { act(b, u, 'invite', {}, 'Invite sent again to ' + u.email + '. The new link works for 24 hours.'); }));
      box.appendChild(btn('Cancel invite', function (b) {
        if (window.confirm('Cancel the invite for ' + u.name + '? They are removed from the list.')) act(b, u, 'cancel', {}, 'Invite cancelled. ' + u.name + ' was removed.');
      }, true));
      return box;
    }
    box.appendChild(btn('Reset password', function (b) {
      if (window.confirm('E-mail ' + u.name + ' a link to choose a new password? It works once, for 24 hours. The current password keeps working until then.')) {
        act(b, u, 'reset', {}, 'Reset link sent to ' + u.email + '.');
      }
    }));
    if (u.enabled) {
      box.appendChild(btn(u.locked ? 'Unlock' : 'Lock', function (b) {
        if (u.locked || window.confirm('Lock ' + u.name + '? They are signed out and cannot sign in until unlocked.')) {
          act(b, u, 'lock', { locked: !u.locked }, u.name + (u.locked ? ' unlocked.' : ' locked and signed out.'));
        }
      }, !u.locked));
    }
    box.appendChild(btn(u.enabled ? 'Disable' : 'Enable', function (b) {
      if (!u.enabled || window.confirm('Disable ' + u.name + '? They are signed out and cannot use MyOrbix until enabled again.')) {
        act(b, u, 'active', { active: !u.enabled }, u.name + (u.enabled ? ' disabled and signed out.' : ' enabled.'));
      }
    }, u.enabled));
    return box;
  }

  function act(b, u, what, body, done) {
    return M.run(panel(), b, 'Saving…', function () {
      return M.api('POST', base() + '/users/' + u.pkey + '/' + what, body).then(function () { return load(); }).then(function () { M.okMsg(done); });
    });
  }

  function draw() {
    var body = $('uRows'); body.textContent = '';
    var list = team.users || [];
    if (!list.length) { body.appendChild(row1('No users yet.')); }
    list.forEach(function (u) {
      var tr = M.el('tr');
      var who = M.el('td'); who.appendChild(M.el('b', null, u.name));
      who.appendChild(M.el('div', 'hint', u.userName ? u.userName : 'Not joined yet'));
      tr.appendChild(who);
      [u.designation, u.department, u.role, u.contactNo, u.email].forEach(function (v) { tr.appendChild(M.el('td', null, v || '-')); });
      var st = M.el('td'); st.appendChild(status(u)); tr.appendChild(st);
      var ac = M.el('td'); ac.appendChild(actions(u)); tr.appendChild(ac);
      body.appendChild(tr);
    });
    var roles = team.roles || [];
    var sel = $('ur'); sel.textContent = '';
    sel.appendChild(new Option(roles.length ? 'Choose a role' : 'No roles yet - the customer admin adds them under Roles', ''));
    roles.forEach(function (r) { sel.appendChild(new Option(r.name, String(r.pkey))); });
    $('uAddBtn').disabled = !roles.length;
    $('uAddBtn').title = roles.length ? '' : 'The customer has no roles yet.';
  }

  // ---- add / edit form ----------------------------------------------------------------------
  function ticked(rolePkey, u) {
    var r = roleOf(rolePkey), from = r ? r.pages || [] : [];
    if (!u || u.rolePkey !== rolePkey) return from.slice();
    return from.filter(function (p) { return (u.removedPages || []).indexOf(p) < 0; }).concat(u.extraPages || []);
  }
  function drawPages(rolePkey, u) {
    var box = $('uPages'); box.textContent = '';
    var r = roleOf(rolePkey), from = r ? r.pages || [] : [], on = ticked(rolePkey, u);
    GROUPS.forEach(function (g) {
      box.appendChild(M.el('div', 'g', g[0]));
      g[1].forEach(function (p) {
        var l = M.el('label'), c = document.createElement('input');
        c.type = 'checkbox'; c.dataset.page = p[0]; c.checked = on.indexOf(p[0]) >= 0;
        l.appendChild(c);
        var t = M.el('span', null, p[1]);
        if (from.indexOf(p[0]) < 0) t.appendChild(M.el('small', null, ' (not in role)'));
        l.appendChild(t);
        box.appendChild(l);
      });
    });
  }
  function openForm(u) {
    editing = u || null;
    M.show(errBox(), '');
    $('uFormTitle').textContent = u ? 'Edit ' + u.name : 'Add user';
    $('uSave').textContent = u ? 'Save' : 'Add and send invite';
    $('uf').value = u ? u.firstName : ''; $('ul').value = u ? u.lastName : ''; $('ue').value = u ? u.email : '';
    $('uc').value = u ? u.contactNo : ''; $('ug').value = u ? u.designation : ''; $('ud').value = u ? u.department : '';
    $('ur').value = u && u.rolePkey ? String(u.rolePkey) : '';
    $('uu').value = u ? (u.userName || 'Not joined yet') : 'Chosen by the person';
    drawPages(Number($('ur').value), u);
    $('uForm').hidden = false;
    $('uf').focus();
    $('uForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('ur').addEventListener('change', function () { drawPages(Number(this.value), editing); });
  $('uAddBtn').addEventListener('click', function () { openForm(null); });
  $('uCancel').addEventListener('click', function () { $('uForm').hidden = true; editing = null; });

  $('uForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (id) { return $(id).value.trim(); };
    var missing = [['uf', 'First name'], ['ue', 'E-mail'], ['ug', 'Designation'], ['ud', 'Department'], ['ur', 'Role']]
      .filter(function (x) { return !v(x[0]); }).map(function (x) { return x[1]; });
    if (missing.length) { M.show(errBox(), 'Fill in: ' + missing.join(', ') + '.'); return; }
    var rolePkey = Number(v('ur')), r = roleOf(rolePkey), from = r ? r.pages || [] : [];
    var on = [].map.call(document.querySelectorAll('#uPages [data-page]'), function (c) { return c.checked ? c.dataset.page : null; }).filter(Boolean);
    var body = {
      firstName: v('uf'), lastName: v('ul'), email: v('ue'), contactNo: v('uc'), designation: v('ug'), department: v('ud'), rolePkey: rolePkey,
      extraPages: on.filter(function (p) { return from.indexOf(p) < 0; }),
      removedPages: from.filter(function (p) { return on.indexOf(p) < 0; })
    };
    if (editing) body.enabled = editing.enabled;
    var was = editing;
    M.run(panel(), $('uSave'), was ? 'Saving…' : 'Sending…', function () {
      return M.api('POST', base() + '/users' + (was ? '/' + was.pkey : ''), body).then(function () {
        $('uForm').hidden = true; editing = null;
        return load();
      }).then(function () {
        M.okMsg(was ? body.firstName + ' saved. They sign in again to get the change.'
          : (body.firstName + ' ' + body.lastName).trim() + ' added. An invite was e-mailed to ' + body.email + '. The link works for 24 hours.');
      });
    });
  });

  // load when the Users tab shows (a click, or a customer opened on /users); a new customer forgets the old list
  var shown = false;
  new MutationObserver(function () {
    var now = !$('tab-users').hidden;
    if (now && !shown) load();
    shown = now;
  }).observe($('tab-users'), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('mosa:customer', function (e) {
    $('uForm').hidden = true; editing = null;
    if (loadedFor !== e.detail.pkey) team = null;
    if (!$('tab-users').hidden) load();
  });
})();
