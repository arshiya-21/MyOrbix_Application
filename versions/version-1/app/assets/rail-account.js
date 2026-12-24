/* MyOrbix side panel, as SandMan's menubar:
   - My Profile, Change Password and Log Out icons under the signed-in user
   - 24 Dec: the company logo in place of the initials (initials when MPM has set no logo);
     no Change Password button inside My Profile (the lock icon is right beside it)
   Added by server/access.mjs to the app shell (/user/dashboard). Profile data comes from GET /api/me.
   All text is set with textContent. */
(function () {
  'use strict';
  var SVG = 'http://www.w3.org/2000/svg';
  var ICONS = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path d="M12 14.5v2.5"/>',
    out: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/>'
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function icon(name) {
    var s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name]; // fixed markup from this file, never data
    return s;
  }

  // ---- styles -------------------------------------------------------------------------------
  var css = [
    'html body aside.rail .xr.xr .ra-acts{display:flex!important;gap:6px!important;padding:0 12px 12px 68px!important;font-family:Inter,system-ui,sans-serif!important}',
    'html body aside.rail .xr.xr .ra-acts button{display:inline-flex!important;align-items:center!important;justify-content:center!important;width:36px!important;height:32px!important;border:1px solid #E4E7EC!important;border-radius:8px!important;background:#fff!important;color:#475467!important;cursor:pointer!important}',
    'html body aside.rail .xr.xr .ra-acts button:hover{background:#F2F4F7!important;color:#101828!important}',
    'html body aside.rail .xr.xr .ra-acts button.out:hover{color:#B42318!important;border-color:#F3C5C2!important;background:#FEF3F2!important}',
    'html body aside.rail .xr.xr .ra-acts button:focus-visible{outline:2px solid #3F7D1E!important;outline-offset:2px!important}',
    'html body aside.rail .xr.xr .ra-acts svg{width:17px!important;height:17px!important;fill:none!important;stroke:currentColor!important;stroke-width:1.8!important;stroke-linecap:round!important;stroke-linejoin:round!important}',
    /* collapsed side panel (72px): icons stacked */
    'html body.rc aside.rail .xr.xr .ra-acts{flex-direction:column!important;align-items:center!important;padding:0 0 12px!important}',
    /* company logo instead of the initials */
    'html body aside.rail .xr.xr .xme .xav.ra-logo{width:76px!important;height:48px!important;border-radius:10px!important;background:#fff!important;background-image:none!important;border:1px solid #E4E7EC!important;box-shadow:none!important;padding:4px 6px!important;overflow:hidden!important;box-sizing:border-box!important}',
    /* 24 Dec: with a logo the footer is one block: logo on the left over two rows; name and role, then the icons; the menu top right */
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xft{display:grid!important;grid-template-columns:84px minmax(0,1fr) auto!important;grid-template-rows:auto auto!important;column-gap:12px!important;row-gap:8px!important;align-items:center!important;padding:14px 12px 14px 16px!important}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xme{display:contents!important}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xme .xav.ra-logo{grid-column:1!important;grid-row:1 / 3!important;width:84px!important;height:80px!important;padding:6px!important}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xme>div{grid-column:2;grid-row:1;align-self:end;min-width:0}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xme>div b,html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xme>div small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .xme .xkeb{grid-column:3;grid-row:1;justify-self:end;align-self:center}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .ra-acts{grid-column:2 / 4!important;grid-row:2!important;justify-self:start;padding:0!important;gap:5px!important}',
    'html body:not(.rc) aside.rail .xr.xr.ra-haslogo .ra-acts button{width:32px!important}',
    'html body.rc aside.rail .xr.xr .xme .xav.ra-logo{width:44px!important;height:36px!important;padding:3px!important}html body.rc aside.rail .xr.xr.ra-haslogo .ra-acts{padding-left:0!important}',
    'html body aside.rail .xr.xr .xme .xav.ra-logo img{display:block;width:100%;height:100%;object-fit:contain}',
    '.ra-dlg .av.ra-logo{background:#fff!important;background-image:none!important;border:1px solid #E4E7EC;box-shadow:none!important;padding:4px;box-sizing:border-box;overflow:hidden}.ra-dlg .av.ra-logo img{width:100%;height:100%;object-fit:contain}',
    /* My Profile */
    '.ra-dlg{border:0;border-radius:12px;padding:0;width:min(420px,calc(100vw - 32px));box-shadow:0 24px 60px -16px rgba(16,24,40,.45);font-family:Inter,system-ui,sans-serif;color:#101828}',
    '.ra-dlg::backdrop{background:rgba(16,24,40,.45)}',
    '.ra-dlg .hd{display:flex;align-items:center;gap:14px;padding:20px 22px 14px;border-bottom:1px solid #EAECF0}',
    '.ra-dlg .av{width:48px;height:48px;border-radius:50%;background:#101828;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:16px;flex:none}',
    '.ra-dlg h3{margin:0;font-size:17px}.ra-dlg .hd small{color:#475467;font-size:13px}',
    '.ra-dlg dl{display:grid;grid-template-columns:120px 1fr;gap:10px 12px;margin:0;padding:16px 22px;font-size:14px}',
    '.ra-dlg dt{color:#667085}.ra-dlg dd{margin:0;word-break:break-word}',
    '.ra-dlg .ft{display:flex;justify-content:flex-end;gap:8px;padding:12px 22px 18px}',
    '.ra-dlg .ft button{min-height:36px;padding:0 14px;border-radius:8px;border:1px solid #D0D5DD;background:#fff;font:600 14px Inter,system-ui,sans-serif;color:#344054;cursor:pointer}',
    '.ra-dlg .ft button.pri{background:#3F7D1E;border-color:#3F7D1E;color:#fff}',
    '.ra-dlg .err{margin:0 22px;color:#B42318;font-size:13.5px}'
  ].join('\n');

  var dlg = null;
  function changePassword() { location.href = '/change-password?change=1&next=' + encodeURIComponent(/^\/user\//.test(location.pathname) ? location.pathname.slice(1) : 'user/dashboard'); }
  function openProfile() {
    if (!dlg) {
      dlg = el('dialog', 'ra-dlg');
      dlg.setAttribute('aria-labelledby', 'raPName');
      document.body.appendChild(dlg);
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    }
    dlg.textContent = '';
    var hd = el('div', 'hd'), av = el('div', 'av'), who = el('div');
    var name = el('h3', null, 'My Profile'); name.id = 'raPName';
    var sub = el('small', null, 'Loading…');
    who.appendChild(name); who.appendChild(sub);
    putLogo(av); // at once, not after /api/me: no empty circle first
    hd.appendChild(av); hd.appendChild(who); dlg.appendChild(hd);
    var dl = el('dl'); dlg.appendChild(dl);
    var err = el('p', 'err'); dlg.appendChild(err);
    var ft = el('div', 'ft');
    var close = el('button', 'pri', 'Close'); close.type = 'button'; close.addEventListener('click', function () { dlg.close(); });
    ft.appendChild(close); dlg.appendChild(ft);
    dlg.showModal(); close.focus();

    fetch('/api/me', { credentials: 'same-origin' }).then(function (r) {
      if (r.status === 401) { location.replace('/home'); throw new Error('Signed out'); }
      if (!r.ok) throw new Error('Your profile could not be loaded. Try again.');
      return r.json();
    }).then(function (b) {
      var u = b.user || {};
      name.textContent = u.name || u.userName || 'My Profile';
      sub.textContent = u.isAdmin ? 'Company Administrator' : 'User';
      if (!putLogo(av)) av.textContent = String(u.name || u.userName || '?').split(/\s+/).map(function (p) { return p.charAt(0); }).join('').slice(0, 2).toUpperCase();
      [['User Name', u.userName], ['Name', u.name], ['Email', u.email], ['Company', u.customerName], ['Role', u.isAdmin ? 'Company Administrator' : 'User']]
        .forEach(function (f) { dl.appendChild(el('dt', null, f[0])); dl.appendChild(el('dd', null, f[1] || '-')); });
    }).catch(function (x) { sub.textContent = ''; err.textContent = x.message; });
  }

  // ---- icon row (SandMan: My Profile, Change Password, Logout) --------------------------------
  function actions() {
    var row = el('div', 'ra-acts');
    row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'My account');
    [['user', 'My Profile', openProfile, ''], ['lock', 'Change Password', changePassword, ''],
      ['out', 'Log Out', function () { if (window.ORBIX_LOGOUT) window.ORBIX_LOGOUT(); else location.replace((function(){try{sessionStorage.setItem('orbix_out','1')}catch(e){}return '/home'})()); }, 'out']]
      .forEach(function (a) {
        var b = el('button', a[3]); b.type = 'button'; b.title = a[1]; b.setAttribute('aria-label', a[1]);
        b.appendChild(icon(a[0])); b.addEventListener('click', a[2]);
        row.appendChild(b);
      });
    return row;
  }

  /** The customer's logo (set by MPM) into an avatar box; false when there is none. */
  function putLogo(box) {
    var C = window.ORBIX_CUSTOMER, v = C && C.logoVersion;
    if (!v || !box) return false;
    if (box.querySelector('img')) return true;
    var i = document.createElement('img');
    i.src = '/api/logo?v=' + encodeURIComponent(v); i.alt = (C.customer || 'Company') + ' logo';
    i.onerror = function () { box.classList.remove('ra-logo'); i.remove(); box.textContent = box.dataset.ini || ''; };
    box.dataset.ini = box.textContent; box.textContent = ''; box.classList.add('ra-logo'); box.appendChild(i);
    return true;
  }

  // ---- put them in the side panel (it is built after load; rebuilt panels get them again) ------------
  function place() {
    var me = document.querySelector('aside.rail .xr .xme');
    if (!me) return;
    if (putLogo(me.querySelector('.xav'))) { var xr = me.closest('.xr'); if (xr) xr.classList.add('ra-haslogo'); }
    if (me.parentNode.querySelector('.ra-acts')) return;
    me.parentNode.insertBefore(actions(), me.nextSibling);
  }
  function start() {
    var st = el('style'); st.id = 'rail-account'; st.textContent = css; document.head.appendChild(st);
    place();
    var tries = 0;
    var t = setInterval(function () { place(); if (++tries > 40) clearInterval(t); }, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
