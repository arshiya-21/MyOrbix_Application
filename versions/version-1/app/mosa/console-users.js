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
  var errBox = function () { return M.errOf(panel()); };
  function userOf(pkey) { return (team.users || []).filter(function (u) { return u.pkey === pkey; })[0] || null; }
  function roleOf(pkey) { return (team.roles || []).filter(function (r) { return r.pkey === pkey; })[0] || null; }

  function load() {
    var c = M.current();
    if (!c) return Promise.resolve();
    loadedFor = c.pkey;
    return M.api('GET', base() + '/team').then(function (t) { team = t; draw(true); })
      .catch(function (x) { M.show(errBox(), x.message); });
  }
  /** [state, colour, what the tooltip says] */
  function status(u) {
    if (u.isAdmin) return ['Admin', 'on'];
    if (u.invited) {
      return u.inviteExpiresOn && new Date(u.inviteExpiresOn) > new Date() ? ['Invited', 'warn', 'The link works until ' + new Date(u.inviteExpiresOn).toLocaleString('en-GB')] : ['Invite expired', 'bad', 'Send the invite again.'];
    }
    if (!u.enabled) return ['Disabled', 'off'];
    if (u.locked) return ['Locked', 'bad'];
    return ['Active', 'on'];
  }

  /** The icons of a row. sure = the question asked first, or null. */
  function actions(u) {
    if (u.isAdmin) return M.cell(M.el('span', 'na', 'See the Admin tab'));
    var L = [['edit', 'Edit', function () { openForm(u); }]];
    if (u.invited) {
      L.push(['mail', 'Send invite again', function () { act(u, 'invite', {}, 'The invite is sent again to ' + u.email + '. The link works for 24 hours.'); }]);
      L.push(['x', 'Cancel invite', function () { act(u, 'cancel', {}, 'The invite is cancelled and ' + u.name + ' is removed.', { title: 'Cancel the invite?', text: u.name + ' is removed from the list.', yes: 'Cancel invite', danger: true }); }, 'r']);
      return M.acts(u.name, L);
    }
    L.push(['key', 'Send password link', function () {
      act(u, 'reset', {}, 'A link to choose a new password is sent to ' + u.email + '.', { title: 'Send a password link?', text: u.name + ' gets an e-mail with a link to choose a new password. It works once, for 24 hours. The old password works until then.', yes: 'Send link' });
    }, 'n']);
    if (u.enabled) {
      L.push(u.locked ? ['unlock', 'Unlock', function () { act(u, 'lock', { locked: false }, u.name + ' is unlocked.'); }, 'g']
        : ['lock', 'Lock', function () { act(u, 'lock', { locked: true }, u.name + ' is locked.', { title: 'Lock ' + u.name + '?', text: 'They are signed out and cannot sign in until you unlock them.', yes: 'Lock', danger: true }); }, 'o']);
    }
    L.push(u.enabled ? ['off', 'Disable', function () { act(u, 'active', { active: false }, u.name + ' is disabled.', { title: 'Disable ' + u.name + '?', text: 'They are signed out and cannot use MyOrbix until you enable them again.', yes: 'Disable', danger: true }); }, 'r']
      : ['on', 'Enable', function () { act(u, 'active', { active: true }, u.name + ' is enabled.'); }, 'g']);
    return M.acts(u.name, L);
  }

  function act(u, what, body, done, sure) {
    return (sure ? M.ask(sure) : Promise.resolve(true)).then(function (yes) {
      if (!yes) return;
      return M.run(panel(), null, '', function () {
        return M.api('POST', base() + '/users/' + u.pkey + '/' + what, body).then(load).then(function () { M.okMsg(done); });
      });
    });
  }

  function draw(keep) {
    var all = team.users || [], q = $('uFind').value.trim().toLowerCase(), st = $('uStat').value;
    var hit = all.filter(function (u) {
      return (!q || [u.name, u.userName, u.email, u.contactNo].join(' ').toLowerCase().indexOf(q) >= 0) && (!st || status(u)[0] === st);
    });
    $('uCount').textContent = (hit.length === all.length ? '' : hit.length + ' of ') + all.length + (all.length === 1 ? ' user' : ' users');
    M.list('uRows', hit.map(function (u) {
      var tr = M.el('tr'), s = status(u), chip = M.chip(s[1], s[0]); if (s[2]) chip.title = s[2];
      tr.appendChild(M.cell(u.isAdmin ? M.el('b', null, u.name) : M.link(u.name, function () { openForm(u); })));
      [u.role, u.department, u.email].forEach(function (v) { tr.appendChild(M.cell(v || '')); });
      tr.appendChild(M.cell(u.contactNo || '', 'nw')); tr.appendChild(M.cell(chip)); tr.appendChild(actions(u));
      return tr;
    }), all.length ? 'No user matches.' : 'No users yet.', keep === true);
    var roles = team.roles || [], sel = $('ur'), was = sel.value; sel.textContent = '';
    sel.appendChild(new Option('Choose a role', ''));
    roles.forEach(function (r) { sel.appendChild(new Option(r.name, String(r.pkey))); }); sel.value = was;
    $('uAddBtn').disabled = !roles.length; $('uNoRole').hidden = !!roles.length;
  }
  $('uFind').addEventListener('input', function () { if (team) draw(); });
  $('uStat').addEventListener('change', function () { if (team) draw(); });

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
      var set = M.el('div', 'acl'); set.appendChild(M.el('h4', null, g[0]));
      g[1].forEach(function (p) {
        var l = M.el('label', 'tick'), c = document.createElement('input');
        c.type = 'checkbox'; c.dataset.page = p[0]; c.checked = on.indexOf(p[0]) >= 0;
        l.appendChild(c);
        var t = M.el('span', null, p[1]);
        if (r && from.indexOf(p[0]) < 0) t.appendChild(M.el('small', null, 'Not in the role'));
        l.appendChild(t);
        set.appendChild(l);
      });
      box.appendChild(set);
    });
  }
  function openForm(u) {
    editing = u || null;
    $('uFormTitle').textContent = u ? 'Edit ' + u.name : 'Add user';
    $('uSave').textContent = u ? 'Save' : 'Send invite';
    $('uf').value = u ? u.firstName : ''; $('ul').value = u ? u.lastName : ''; $('ue').value = u ? u.email : '';
    $('uc').value = u ? u.contactNo : ''; $('ug').value = u ? u.designation : ''; $('ud').value = u ? u.department : '';
    $('ur').value = u && u.rolePkey ? String(u.rolePkey) : '';
    $('uu').value = u ? (u.userName || 'Not joined yet') : '';
    $('uuBox').hidden = !u;
    drawPages(Number($('ur').value), u);
    M.open('uForm');
    $('uf').focus();
  }
  $('ur').addEventListener('change', function () { drawPages(Number(this.value), editing); });
  $('uAddBtn').addEventListener('click', function () { openForm(null); });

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
    M.run($('uForm'), $('uSave'), was ? 'Saving…' : 'Sending…', function () {
      return M.api('POST', base() + '/users' + (was ? '/' + was.pkey : ''), body).then(function () {
        M.shut('uForm'); editing = null;
        return load();
      }).then(function () {
        M.okMsg(was ? body.firstName + ' is saved. They get the change when they sign in again.'
          : (body.firstName + ' ' + body.lastName).trim() + ' is added. The invite is sent to ' + body.email + ' and works for 24 hours.');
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
    if (loadedFor !== e.detail.pkey) { team = null; editing = null; $('uFind').value = ''; $('uStat').value = ''; }
    if (!$('tab-users').hidden) load();
  });
})();
