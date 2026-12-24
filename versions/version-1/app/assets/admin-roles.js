/* Roles (admin.html#roles): what each role can open and do. Same data and server calls as the Roles tab of
   mnt/legacy.html: GET /api/team, POST /api/team/roles, /roles/<id>, /roles/<id>/delete (company admin only).
   Ticks are saved together with one Save, because every save signs out the people who have the role. */
(function () {
  'use strict';
  var A = window.ADM;
  var $ = A.$;
  var esc = A.esc;
  var team = null;
  var sel = 0;          // pkey of the open role, 0 = Admin
  var asked = false;

  /** Maintenance actions, names as RC_ACTS in mnt/legacy.html. */
  var ACTS = [['eq', 'Register equipment and PM plans'], ['stage0', 'Release work orders'], ['stage1', 'Material check'], ['stock', 'Update stock and materials'],
    ['approve', 'Approve plans and work orders'], ['assign', 'Assign technicians'], ['close', 'Review and close'], ['work', 'Work on assigned jobs'],
    ['meter', 'Update running hours'], ['admin', 'Manage master data']];

  function load() { return A.api('GET', '/api/team').then(function (t) { team = t; return t; }); }
  // MyOrbix 24 Dec: another admin's change shows at once (assets/orbix-db-store.js), unless this page has unsaved ticks
  window.addEventListener('orbix-db-change', function (e) {
    if ((e.detail && e.detail.path || '').indexOf('/api/team') !== 0 || (A.dirty && A.dirty()) || !team) return;
    load().then(function () { try { draw(); } catch (x) { /* page not drawn yet */ } }).catch(function () {});
  });
  function role() { return (team.roles || []).filter(function (r) { return r.pkey === sel; })[0] || null; }
  function people(r) { return (team.users || []).filter(function (u) { return r ? u.rolePkey === r.pkey : u.isAdmin; }); }
  function ticked(name) { return [].map.call(document.querySelectorAll('#rlForm input[name=' + name + ']:checked'), function (i) { return i.value; }); }
  /** What Save would send; keys this page does not show keep their value. */
  function draft(r) {
    var shown = [].map.call(document.querySelectorAll('#rlForm input[type=checkbox]'), function (i) { return i.name + ':' + i.value; });
    function merge(all, have, name) {
      var on = ticked(name);
      return all.filter(function (k) { return shown.indexOf(name + ':' + k) < 0 ? have.indexOf(k) >= 0 : on.indexOf(k) >= 0; });
    }
    return { name: $('rlName').value.trim().replace(/\s+/g, ' '), pages: merge(team.pages || [], r.pages, 'page'), actions: merge(team.actions || [], r.actions, 'act') };
  }
  function changes(r) {
    if (!r || !$('rlName')) return 0;
    var d = draft(r);
    function diff(a, b) { return a.filter(function (k) { return b.indexOf(k) < 0; }).length + b.filter(function (k) { return a.indexOf(k) < 0; }).length; }
    return diff(d.pages, r.pages) + diff(d.actions, r.actions) + (d.name !== r.name ? 1 : 0);
  }

  function drawList() {
    $('rlList').innerHTML = [{ pkey: 0, name: team.adminRole || 'Admin' }].concat(team.roles || []).map(function (r) {
      return '<button type="button" data-r="' + r.pkey + '" aria-current="' + (r.pkey === sel) + '">' + esc(r.name) + '</button>';
    }).join('');
    $('rlAdd').hidden = !team.canManage;
  }
  function ticks(name, list, have, lock) {
    return '<div class="acl">' + list.map(function (p) {
      return '<label class="tick"><input type="checkbox" name="' + name + '" value="' + p[0] + '"' + (have.indexOf(p[0]) >= 0 ? ' checked' : '') + (lock ? ' disabled' : '') + '><span>' +
        esc(p[1]) + (p[2] ? '<small>' + esc(p[2]) + '</small>' : '') + '</span></label>';
    }).join('') + '</div>';
  }

  function drawRole() {
    var r = role();
    var lock = !r || !team.canManage;
    var pages = r ? r.pages : (team.pages || []);
    var acts = r ? r.actions : (team.actions || []);
    var plan = A.planPages(team);
    var who = people(r).map(function (u) { return u.name; });
    $('rlForm').innerHTML = '<div class="rh">' + (lock ? '<h2>' + esc(r ? r.name : team.adminRole || 'Admin') + '</h2>'
      : '<div class="f"><label for="rlName">Role name</label><input id="rlName" maxlength="80" autocomplete="off" value="' + esc(r.name) + '"></div><span class="sp"></span><button type="button" class="btn danger" id="rlDel">Delete role</button>') + '</div>' +
      '<p class="who">' + (who.length ? 'Used by <b>' + esc(who.join(', ')) + '</b>' : 'Nobody has this role yet.') + '</p>' +
      (r ? '' : '<p class="note">Admin always has every page and action of your plan. This cannot be changed.</p>') +
      (r && !team.canManage ? '<p class="note">Only your company admin can change roles.</p>' : '') +
      A.PAGE_GROUPS.map(function (g) {
        var L = g[1].filter(function (p) { return plan.indexOf(p[0]) >= 0; });
        return L.length ? '<div class="acg"><h3>' + esc(g[0]) + '</h3>' + ticks('page', L, pages, lock) + '</div>' : '';
      }).join('') +
      '<div class="acg"><h3>Actions in Maintenance</h3>' + ticks('act', ACTS, acts, lock) + '</div>' +
      (lock ? '' : '<div class="savebar" id="rlBar"><span id="rlState">No changes</span><button type="button" class="btn ghost" id="rlUndo" disabled>Discard</button><button type="submit" class="btn" id="rlSave" disabled>Save</button></div>');
    A.dirty = lock ? null : function () { return changes(role()) > 0; };
  }
  function mark() {
    var n = changes(role());
    if (!$('rlBar')) return;
    $('rlBar').className = 'savebar' + (n ? ' on' : '');
    $('rlState').textContent = n ? n + (n === 1 ? ' change' : ' changes') + ' not saved' : 'No changes';
    $('rlSave').disabled = $('rlUndo').disabled = !n;
  }
  function draw() { drawList(); drawRole(); }

  function pick(pkey) {
    if (pkey === sel || asked) return;
    function open() { sel = pkey; draw(); }
    if (!(A.dirty && A.dirty())) { open(); return; }
    asked = true;
    A.ask({ title: 'Leave without saving?', text: 'Your changes to ' + role().name + ' are not saved yet.', yes: 'Leave', no: 'Stay', danger: true })
      .then(function (yes) { asked = false; if (yes) open(); });
  }

  $('rlList').addEventListener('click', function (e) { var b = e.target.closest('[data-r]'); if (b) pick(Number(b.dataset.r)); });
  $('rlForm').addEventListener('input', mark);
  $('rlForm').addEventListener('click', function (e) {
    if (e.target.id === 'rlUndo') drawRole();
    if (e.target.id !== 'rlDel') return;
    var r = role();
    var who = people(r);
    if (who.length) { A.flash('People still have the role ' + r.name + '. Give them another role on the Users page first.', 'err'); return; }
    A.ask({ title: 'Delete the role ' + r.name + '?', text: 'Nobody has this role. This cannot be undone.', yes: 'Delete role', danger: true }).then(function (yes) {
      if (!yes) return;
      A.api('POST', '/api/team/roles/' + r.pkey + '/delete', {}).then(load).then(function () { sel = 0; draw(); A.flash(r.name + ' deleted.'); })
        .catch(function (x) { A.flash(x.message, 'err'); });
    });
  });

  function save() {
    var r = role();
    var d = draft(r);
    var btn = $('rlSave');
    A.busy(btn, true);
    return A.api('POST', '/api/team/roles/' + r.pkey, d).then(load).then(function () { draw(); A.flash(d.name + ' saved.'); })
      .catch(function (x) { A.busy(btn, false); A.flash(x.message, 'err'); });
  }
  $('rlForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var r = role();
    if (!r || !changes(r)) return;
    if (!A.check(e.target, $('rlName').value.trim().length < 2 ? [[$('rlName'), 'Enter a name of at least 2 letters']] : [])) return;
    var who = people(r).filter(function (u) { return !u.invited; });
    if (!who.length) { save(); return; }
    A.ask({ title: 'Save ' + r.name + '?', text: who.map(function (u) { return u.name; }).join(', ') + (who.length === 1 ? ' is' : ' are') + ' signed out now and get the change at the next sign-in.', yes: 'Save' })
      .then(function (yes) { if (yes) save(); });
  });

  // ---- Add role ---------------------------------------------------------------------------------
  $('rlAdd').addEventListener('click', function () {
    if (A.dirty && A.dirty()) { A.flash('Save or discard your changes first.', 'err'); return; }
    $('rForm').reset();
    A.check($('rForm'), []);
    A.flash('', '', $('rMsg'));
    $('rCopy').innerHTML = '<option value="">Nothing ticked</option>' + (team.roles || []).map(function (r) { return '<option value="' + r.pkey + '">Same as ' + esc(r.name) + '</option>'; }).join('');
    $('rDlg').showModal();
    $('rName').focus();
  });
  $('rCancel').addEventListener('click', function () { $('rDlg').close(); });
  $('rForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var n = $('rName').value.trim().replace(/\s+/g, ' ');
    var same = (team.roles || []).concat([{ name: team.adminRole || 'Admin' }]).some(function (r) { return r.name.toLowerCase() === n.toLowerCase(); });
    if (!A.check(e.target, n.length < 2 ? [[$('rName'), 'Enter a name of at least 2 letters']] : same ? [[$('rName'), 'That role already exists']] : [])) return;
    var from = (team.roles || []).filter(function (r) { return r.pkey === Number($('rCopy').value); })[0];
    var btn = e.target.querySelector('[type=submit]');
    A.busy(btn, true, 'Adding…');
    A.api('POST', '/api/team/roles', { name: n, pages: from ? from.pages : [], actions: from ? from.actions : [] }).then(function (b) {
      return load().then(function () {
        var made = team.roles.filter(function (r) { return r.pkey === b.pkey || r.name === n; })[0];
        sel = made ? made.pkey : 0;
        $('rDlg').close();
        draw();
        A.flash(n + ' added. Tick what it can open and do, then save.');
      });
    }).catch(function (x) { A.flash(x.message, 'err', $('rMsg')); }).then(function () { A.busy(btn, false); });
  });

  A.page('roles', {
    open: function (args) {
      $('rlForm').innerHTML = '<p class="na">Loading…</p>';
      load().then(function () {
        var want = Number(args && args[0]);
        var ok = function (p) { return (team.roles || []).some(function (r) { return r.pkey === p; }); };
        sel = ok(want) ? want : ok(sel) ? sel : (team.roles && team.roles[0] ? team.roles[0].pkey : 0);
        draw();
      }).catch(function (x) { $('rlForm').innerHTML = ''; A.flash(x.message, 'err'); });
    }
  });
})();
