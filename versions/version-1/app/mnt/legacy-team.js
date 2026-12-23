/* 21 Dec · Users and Role & access, inside MyOrbix: the same screens, but every change goes to the MyOrbix server
   (/api/team) and the lists are the customer's registered users and roles. Only the company admin can change them;
   everyone else sees them read-only. Loaded before the main script of legacy.html, which calls OX_TEAM_UI(helpers) inside MyOrbix only
   (the page keeps its helpers in a block, so they are handed over here). */
window.OX_TEAM_UI = function (P) {
  'use strict';
  const { OXT, SUBT, UTV, BIND, VIEWS, ROLES, RC_MODS, dlg, close, toast, err, opt, esc, save, render, $, $$ } = P;
  if (!OXT) return;
  const st = () => P.S();

  const MIN_PW = 10;
  const manage = () => OXT.canManage();
  const byPkey = (pkey) => st().users.find((u) => u.pkey === pkey);
  const dbRoles = () => st().roleCfg.filter((r) => r.pkey);
  const planPages = () => OXT.team().pages || [];

  /* After a change: read the team again, put it into the page data, tell the other tabs (save), draw again. */
  function sync () {
    return OXT.refresh().then(() => {
      OXT.apply(st());
      ROLES.splice(0, ROLES.length, ...st().roleCfg.map((r) => r.name));
      save(); render();
    });
  }
  function send (path, body, done) {
    return OXT.api('POST', path, body).then(sync).then(() => { if (done) toast(done); return true; })
      .catch((e) => { toast(e.message); return false; });
  }

  /* ---- Users table ---- */
  const status = (u) => u.invited ? (u.inviteExpiresOn && new Date(u.inviteExpiresOn) > new Date() ? '<span class="st c-amb">Invited</span>' : '<span class="st c-red">Invite expired</span>')
    : !u.active ? '<span class="st c-mut">Disabled</span>'
    : u.locked ? '<span class="st c-red">Locked</span>'
    : u.mustChangePassword ? '<span class="st c-amb">Must set password</span>'
    : '<span class="st c-grn">Active</span>';

  function rowActions (u) {
    if (u.isAdmin) return '<span class="note">Managed by MPM</span>';
    if (!manage()) return '';
    const k = u.pkey;
    if (u.invited) return `<span class="ux-a"><button class="btn sm" data-uxe="${k}">Edit</button>`
      + `<button class="btn sm" data-uxi="${k}">Send invite again</button>`
      + `<button class="btn sm" data-uxx="${k}">Cancel invite</button></span>`;
    return `<span class="ux-a"><button class="btn sm" data-uxe="${k}">Edit</button>`
      + `<button class="btn sm" data-uxp="${k}">Reset password</button>`
      + (u.active ? `<button class="btn sm" data-uxl="${k}">${u.locked ? 'Unlock' : 'Lock'}</button>` : '')
      + `<button class="btn sm" data-uxa="${k}">${u.active ? 'Disable' : 'Enable'}</button></span>`;
  }

  UTV.users = () => `<section class="pn"><div class="tw"><table class="t"><thead><tr><th>Name</th><th>User name</th><th>Role</th><th>Department</th><th>Email</th><th>Phone</th><th>Status</th><th></th></tr></thead><tbody>${
    st().users.map((u) => `<tr><td><b>${esc(u.name)}</b>${u.designation ? `<br><small class="note">${esc(u.designation)}</small>` : ''}</td><td>${esc(u.userName || '—')}</td><td>${esc(u.role || '—')}</td><td>${esc(u.dept || '—')}</td><td>${esc(u.email || '—')}</td><td>${esc(u.phone || '—')}</td><td>${status(u)}</td><td class="nw">${rowActions(u)}</td></tr>`).join('')
  }</tbody></table></div></section>
  <p class="note" style="margin:10px 2px">Only people registered for your company are listed. ${manage() ? 'A new user gets an e-mail link and chooses their own user name and password. The link works once, for 24 hours.' : 'Ask your company admin to add people or change access.'}</p>
  <style>.ux-a{display:inline-flex;gap:6px;flex-wrap:nowrap;justify-content:flex-end}
  .ux-pg{grid-column:1/-1}.ux-pg .rc-o{margin-bottom:4px;padding:7px 10px}.ux-pg h4{margin:4px 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:#6A6D70}
  .ux-pg .ux-gr{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}@media (max-width:700px){.ux-pg .ux-gr{grid-template-columns:1fr}}</style>`;

  /* ---- Add / edit dialog ---- */
  function pageBoxes (rolePkey, ticked) {
    const r = dbRoles().find((x) => x.pkey === rolePkey);
    const L = RC_MODS.filter((m) => planPages().includes(m[0]));
    return `<h4>Pages this person can open</h4><div class="ux-gr">${L.map(([k, l]) => {
      const on = ticked.includes(k), fromRole = !!r && r.mods.includes(k);
      return `<label class="rc-o${on ? ' on' : ''}"><input type="checkbox" data-uxpg="${k}" ${on ? 'checked' : ''}><span>${esc(l)}${fromRole ? '' : ' <small class="note">(not in role)</small>'}</span></label>`;
    }).join('')}</div><p class="note">Ticks start from the role. Untick a page to take it away from this person only; tick a page marked "not in role" to give it to this person only.</p>`;
  }

  function editUser (u) {
    const isNew = !u;
    const roles = dbRoles();
    if (!roles.length) { toast('Add a role first on Role & access, then add people.'); return; }
    const cur = u || { firstName: '', lastName: '', email: '', phone: '', dept: '', designation: '', rolePkey: roles[0].pkey, mods: roles[0].mods.slice() };
    let rolePkey = cur.rolePkey || roles[0].pkey;
    const v = (x) => esc(x || '');
    dlg(isNew ? 'Add user' : 'Edit ' + u.name, `<div class="fm">
      ${isNew ? '' : `<div><label>User name</label><input class="i" value="${v(u.userName || 'Not joined yet')}" disabled></div><div></div>`}
      <div><label for="uxF">First name</label><input class="i" id="uxF" value="${v(cur.firstName)}"></div><div><label for="uxL">Last name</label><input class="i" id="uxL" value="${v(cur.lastName)}"></div>
      <div><label for="uxE">Email</label><input class="i" type="email" id="uxE" value="${v(cur.email)}"></div><div><label for="uxP">Phone</label><input class="i" type="tel" id="uxP" value="${v(cur.phone)}"></div>
      <div><label for="uxD">Department</label><input class="i" id="uxD" value="${v(cur.dept)}"></div><div><label for="uxG">Designation</label><input class="i" id="uxG" value="${v(cur.designation)}"></div>
      <div><label for="uxR">Role</label><select class="i" id="uxR">${opt(roles.map((r) => [r.pkey, r.name]), rolePkey)}</select></div><div></div>
      ${isNew ? '<p class="note" style="grid-column:1/-1;margin:0">We e-mail this person a link to choose their own user name and password. It works once, for 24 hours.</p>' : ''}
      <div class="ux-pg" id="uxPg">${pageBoxes(rolePkey, cur.mods || [])}</div></div>`,
    `<button class="btn" id="dxc">Cancel</button><button class="btn p" id="uxOk">${isNew ? 'Add user' : 'Save'}</button>`);
    $('#dxc').onclick = close;
    $('#uxR').onchange = () => { rolePkey = +$('#uxR').value; const r = roles.find((x) => x.pkey === rolePkey); $('#uxPg').innerHTML = pageBoxes(rolePkey, r ? r.mods.slice() : []); };
    $('#uxOk').onclick = () => {
      const val = (id) => ($('#' + id) ? $('#' + id).value.trim() : '');
      if (!val('uxF')) { err('uxF', 'Enter the first name'); return; }
      if (!/^\S+@\S+\.\S+$/.test(val('uxE'))) { err('uxE', 'Enter a valid email'); return; }
      if (isNew && !val('uxD')) { err('uxD', 'Enter the department'); return; }
      if (isNew && !val('uxG')) { err('uxG', 'Enter the designation'); return; }
      const r = roles.find((x) => x.pkey === rolePkey) || { mods: [] };
      const ticked = $$('[data-uxpg]').filter((c) => c.checked).map((c) => c.dataset.uxpg);
      const shown = $$('[data-uxpg]').map((c) => c.dataset.uxpg);
      const body = {
        firstName: val('uxF'), lastName: val('uxL'), email: val('uxE'), contactNo: val('uxP'), department: val('uxD'), designation: val('uxG'),
        rolePkey, extraPages: ticked.filter((k) => !r.mods.includes(k)), removedPages: shown.filter((k) => r.mods.includes(k) && !ticked.includes(k))
      };
      const b = $('#uxOk'); b.disabled = true;
      send(isNew ? '/users' : '/users/' + u.pkey, body, isNew ? 'User added. An invite was e-mailed to ' + body.email + '.' : 'User saved. They sign in again to get the change.')
        .then((okd) => { if (okd) close(); else b.disabled = false; });
    };
  }

  function resetPassword (u) {
    dlg('Reset password · ' + u.name, `<div class="fm"><div><label for="uxW">New temporary password</label><input class="i" type="password" id="uxW" autocomplete="new-password"></div><div><label for="uxC">Type it again</label><input class="i" type="password" id="uxC" autocomplete="new-password"></div>
      <p class="note" style="grid-column:1/-1;margin:0">${esc(u.name)} is signed out and must choose a new password at the next sign-in.</p></div>`,
    '<button class="btn" id="dxc">Cancel</button><button class="btn p" id="uxOk">Reset password</button>');
    $('#dxc').onclick = close;
    $('#uxOk').onclick = () => {
      const p = $('#uxW').value;
      if (p.length < MIN_PW) { err('uxW', 'At least ' + MIN_PW + ' characters'); return; }
      if (p !== $('#uxC').value) { err('uxC', 'The two passwords are not the same'); return; }
      send('/users/' + u.pkey + '/password', { password: p, confirm: $('#uxC').value }, 'Password reset').then((okd) => { if (okd) close(); });
    };
  }

  function confirmThen (title, text, label, go) {
    dlg(title, `<p style="margin:0">${text}</p>`, `<button class="btn" id="dxc">Cancel</button><button class="btn d" id="uxOk">${label}</button>`);
    $('#dxc').onclick = close;
    $('#uxOk').onclick = () => { close(); go(); };
  }

  /* ---- Page header: no "Reset sample data"; "Add user" only for the company admin ---- */
  const viewUsers = VIEWS.users;
  VIEWS.users = () => {
    let h = viewUsers().replace('<button class="btn" id="uReset">Reset sample data</button>', '');
    if (!manage()) h = h.replace('<button class="btn p" id="uAdd">Add user</button>', '');
    return h;
  };

  /* ---- Role & access: read-only unless company admin ---- */
  const viewRoles = UTV.roles;
  UTV.roles = () => {
    let h = viewRoles();
    if (!manage()) {
      h = h.replace(/<input type="checkbox" data-(rcm|rca)=/g, '<input disabled type="checkbox" data-$1=')
        .replace(/<div class="rc-add">[\s\S]*?<\/div>/, '').replace(/<button class="btn sm" data-rcd="\d+">Delete role<\/button>/, '');
    }
    return h.replace('Changes save immediately.', manage() ? 'Changes save immediately. People with this role sign in again to get them.' : 'Only your company admin can change roles.');
  };

  const roleBody = (r) => ({ name: r.name, pages: r.mods.slice(), actions: r.acts.slice() });

  const bindUsers = BIND.users;
  BIND.users = () => {
    bindUsers();
    const a = $('#uAdd'); if (a) a.onclick = () => (manage() ? editUser(null) : null);
    $$('[data-uxe]').forEach((b) => { b.onclick = () => editUser(byPkey(+b.dataset.uxe)); });
    $$('[data-uxp]').forEach((b) => { b.onclick = () => resetPassword(byPkey(+b.dataset.uxp)); });
    $$('[data-uxi]').forEach((b) => { b.onclick = () => { const u = byPkey(+b.dataset.uxi); send('/users/' + u.pkey + '/invite', {}, 'Invite sent again to ' + u.email + '. The new link works for 24 hours.'); }; });
    $$('[data-uxx]').forEach((b) => { b.onclick = () => { const u = byPkey(+b.dataset.uxx);
      confirmThen('Cancel invite for ' + u.name, esc(u.name) + ' has not joined yet and is removed from the list.', 'Cancel invite', () => send('/users/' + u.pkey + '/cancel', {}, 'Invite cancelled')); }; });
    $$('[data-uxl]').forEach((b) => { b.onclick = () => { const u = byPkey(+b.dataset.uxl);
      if (u.locked) send('/users/' + u.pkey + '/lock', { locked: false }, u.name + ' unlocked');
      else confirmThen('Lock ' + u.name, esc(u.name) + ' is signed out and cannot sign in until unlocked.', 'Lock', () => send('/users/' + u.pkey + '/lock', { locked: true }, u.name + ' locked')); }; });
    $$('[data-uxa]').forEach((b) => { b.onclick = () => { const u = byPkey(+b.dataset.uxa);
      if (!u.active) send('/users/' + u.pkey + '/active', { active: true }, u.name + ' enabled');
      else confirmThen('Disable ' + u.name, esc(u.name) + ' is signed out and cannot use MyOrbix until enabled again.', 'Disable', () => send('/users/' + u.pkey + '/active', { active: false }, u.name + ' disabled')); }; });

    /* roles */
    $$('[data-rcm],[data-rca]').forEach((c) => { c.onchange = () => {
      const [i, k] = (c.dataset.rcm || c.dataset.rca).split(':'), r = st().roleCfg[+i];
      if (!r || !r.pkey || !manage()) { c.checked = !c.checked; return; }
      const body = roleBody(r), L = c.dataset.rcm ? body.pages : body.actions;
      if (c.checked) { if (!L.includes(k)) L.push(k); } else if (L.includes(k)) L.splice(L.indexOf(k), 1);
      c.disabled = true;
      send('/roles/' + r.pkey, body, r.name + ' updated').then((okd) => { if (!okd) render(); });
    }; });
    $$('[data-rcd]').forEach((b) => { b.onclick = () => { const r = st().roleCfg[+b.dataset.rcd]; if (!r || !r.pkey) return;
      confirmThen('Delete ' + r.name, 'Delete the role ' + esc(r.name) + '?', 'Delete role', () => send('/roles/' + r.pkey + '/delete', {}, r.name + ' deleted').then(() => { SUBT.rcSel = ''; render(); })); }; });
    const add = $('#rcAdd'); if (add) add.onclick = () => {
      const n = $('#rcN').value.trim(); if (!n) return;
      if (st().roleCfg.some((r) => r.name.toLowerCase() === n.toLowerCase())) { toast('That role already exists'); return; }
      add.disabled = true;
      send('/roles', { name: n, pages: ['dash'], actions: [] }, n + ' added. Tick what it can do.').then((okd) => { if (okd) { SUBT.rcSel = n; render(); } else add.disabled = false; });
    };
  };
};
