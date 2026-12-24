/* 21 Dec · Users and roles come from the MyOrbix server (orbix_dev: users + customer_role), not from the browser.
   The server puts the customer's team into window.ORBIX_CUSTOMER.team when it serves the app. This file turns it
   into the shapes the existing screens already use (localStorage 'orbix-mnt-v2': users[] and roleCfg[]), so the
   app shell, the Users & Roles screens (mnt/legacy.html) and the Maintenance pages all see the same registered users.
   Loaded by the app shell (index.html) and by mnt/legacy.html. Nothing here decides access: the server does. */
(function () {
  'use strict';
  function root() {
    try { if (window.ORBIX_CUSTOMER && window.ORBIX_CUSTOMER.team) return window.ORBIX_CUSTOMER; } catch (e) {}
    try { if (window.parent !== window && parent.ORBIX_CUSTOMER && parent.ORBIX_CUSTOMER.team) return parent.ORBIX_CUSTOMER; } catch (e) {}
    return null;
  }
  var C = root();
  if (!C) { window.OX_TEAM = { on: false }; return; }

  /* legacy can(act) words -> role action tick boxes (Role & Access) */
  var CAN = {
    approve: ['approve'], plan: ['eq', 'approve'], schedule: ['assign'], exec: ['work'], validate: ['close'],
    hold: ['work', 'assign', 'close'], purchase: ['stock', 'stage1'], admin: ['admin']
  };

  function team() { return C.team; }
  function idOf(pkey) { return 'db' + pkey; }

  function pagesOf(u, roles) {
    var t = team();
    if (t.me && u.pkey === t.me.pkey) return t.me.pages.slice(); // the server's own answer for the signed-in user
    if (u.isAdmin) return t.pages.slice();
    if (u.pages) return u.pages.slice();
    var r = roles[u.rolePkey] || { pages: [] }, extra = u.extraPages || [], removed = u.removedPages || [];
    return t.pages.filter(function (p) { return (r.pages.indexOf(p) >= 0 || extra.indexOf(p) >= 0) && removed.indexOf(p) < 0; });
  }

  function users() {
    var t = team(), roles = {};
    t.roles.forEach(function (r) { roles[r.pkey] = r; });
    return t.users.map(function (u) {
      return {
        id: idOf(u.pkey), pkey: u.pkey, name: u.name, role: u.role, dept: u.department || '', email: u.email,
        phone: u.contactNo || '', active: u.enabled !== false, userName: u.userName || '', firstName: u.firstName || '',
        lastName: u.lastName || '', designation: u.designation || '', rolePkey: u.rolePkey, isAdmin: !!u.isAdmin,
        locked: !!u.locked, mustChangePassword: !!u.mustChangePassword, invited: !!u.invited, inviteExpiresOn: u.inviteExpiresOn || null, extraPages: u.extraPages || [],
        removedPages: u.removedPages || [], mods: pagesOf(u, roles), registered: true
      };
    });
  }

  function roleCfg() {
    var t = team();
    return [{ name: t.adminRole, mods: t.pages.slice(), acts: t.actions.slice(), pkey: null, fixed: true }]
      .concat(t.roles.map(function (r) { return { name: r.name, mods: r.pages.slice(), acts: r.actions.slice(), pkey: r.pkey, users: r.users }; }));
  }

  /** Puts the registered users and roles into a saved 'orbix-mnt-v2' object (other data untouched). */
  function apply(o) {
    if (!o) return o;
    o.users = users();
    o.roleCfg = roleCfg();
    o.rcApp = 2;
    return o;
  }

  function can(act, acts) {
    if (act === 'request') return true;
    var need = CAN[act];
    if (!need) return false;
    return need.some(function (a) { return (acts || []).indexOf(a) >= 0; });
  }

  function api(method, path, body) {
    return fetch('/api/team' + path, {
      method: method, credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.status === 401) { try { (window.top || window).location.href = (function(){try{sessionStorage.setItem('orbix_out','1')}catch(e){}return '/home'})(); } catch (e) {} }
        if (!r.ok) throw new Error(b.error || 'That did not work. Try again.');
        return b;
      });
    });
  }

  /** Reads the team again from the server (after a change) and keeps it on the shared ORBIX_CUSTOMER. */
  function refresh() {
    return api('GET', '').then(function (t) { C.team = t; C.me = t.me; return t; });
  }

  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js)
  window.addEventListener('orbix-db-change', function (e) { if ((e.detail && e.detail.path || '').indexOf('/api/team') === 0) refresh().catch(function () {}); });

  window.OX_TEAM = {
    on: true, team: team, me: function () { return team().me; }, meId: function () { return idOf(team().me.pkey); },
    canManage: function () { return !!team().canManage; }, idOf: idOf, users: users, roleCfg: roleCfg, apply: apply,
    can: can, api: api, refresh: refresh
  };
})();
