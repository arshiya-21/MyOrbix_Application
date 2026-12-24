/* MyOrbix 22 Dec · Data Management → Data Connection (company admin only; was Data Integration → Plant connections until 23 Dec).
   Every connection of a line is offered in Process View › Data › Data sources for that line (data-sources-api.mjs).
   The databases MyOrbix may read plant data from, kept in the customer's database (data_source).
   Talks to /api/connections/<line>. The server never sends a password, SSH key or passphrase back: the form shows
   only whether one is set. Opened by the app menu (Data Management › Data Connection) and by the Studio through window.ORBIX_CONN_OPEN(). */
(function () {
  'use strict';
  var C = window.ORBIX_CUSTOMER;
  if (!C || !C.isAdmin) return;

  var ENGINES = [];
  var LIST = [];
  var view = null;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var line = function () { return window.ORBIX_LINE ? window.ORBIX_LINE() : 0; };
  var lineName = function () { return window.ORBIX_LINE_NAME ? window.ORBIX_LINE_NAME() : ''; };
  var engineLabel = function (id) { var e = ENGINES.filter(function (x) { return x.id === id; })[0]; return e ? e.label : id; };

  /* 23 Dec: when the sign-in has ended, go to the sign-in page (and come back here) instead of showing "Sign in first." */
  function signedOut() { try { sessionStorage.setItem('orbix_out', '1'); var t = window.top || window; t.location.href = '/home?next=' + encodeURIComponent(t.location.pathname.replace(/^\//, '') + t.location.search); } catch (e) { /* cross-frame */ } }
  function api(path, opt) {
    opt = opt || {};
    return fetch('/api/connections' + path, {
      method: opt.method || 'GET', credentials: 'same-origin',
      headers: opt.body ? { 'Content-Type': 'application/json' } : {},
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) signedOut();
        if (!r.ok) throw new Error(j.error || 'The server did not answer. Try again.');
        return j;
      });
    });
  }

  /* ------------------------------------------------------------------ styles */
  function css() {
    var s = document.createElement('style');
    s.textContent =
      '#v-conn .ph{max-width:none}#v-conn .cxh{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:14px}' +
      '#v-conn .cxh>div:first-child{flex:1;min-width:260px}#v-conn .cxh small{display:block;font:600 12px Inter,system-ui,sans-serif;color:#667085;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px}' +
      '#v-conn .cxh p{margin:4px 0 0;color:#5B6678}.cx-tabs{display:flex;border:1px solid #D0D5DD;border-radius:8px;overflow:hidden;background:#fff}' +
      '.cx-tabs button{font:600 13px Inter,system-ui,sans-serif;padding:8px 14px;border:0;background:#fff;color:#344054;cursor:pointer}.cx-tabs button+button{border-left:1px solid #D0D5DD}' +
      '.cx-tabs button[aria-pressed="true"]{background:#0B1320;color:#fff}' +
      '.cx-note{display:flex;gap:8px;align-items:center;color:#475467;font-size:13px;margin:0 0 14px}.cx-note svg{flex:none;color:#067647}' +
      '.cx-note b{font-weight:600;color:#344054}.cx-bar{display:flex;align-items:center;gap:10px;margin-bottom:10px}.cx-bar .cx-n{color:#667085;font-size:13px;margin-right:auto}' +
      '.cxb{font:600 13px Inter,system-ui,sans-serif;border-radius:7px;padding:7px 12px;border:1px solid #D0D5DD;background:#fff;color:#344054;cursor:pointer;white-space:nowrap}' +
      '.cxb:hover{background:#F9FAFB}.cxb.pri{background:#0B1320;border-color:#0B1320;color:#fff}.cxb.pri:hover{background:#1D2939}.cxb.dan{color:#B42318}.cxb.dan:hover{background:#FEF3F2}' +
      '.cxb:disabled{opacity:.55;cursor:default}.cxb.sm{padding:4px 9px;font-size:12px}.cxb:focus-visible,.cx-tabs button:focus-visible{outline:2px solid #7C9C24;outline-offset:1px}' +
      '.cx-tbl{width:100%;border-collapse:collapse;background:#fff;border:1px solid #E4E7EC;border-radius:8px;overflow:hidden;font-size:13px}' +
      '.cx-tbl th{text-align:left;font:600 12px Inter,system-ui,sans-serif;color:#475467;background:#F9FAFB;padding:9px 12px;border-bottom:1px solid #E4E7EC}' +
      '.cx-tbl td{padding:10px 12px;border-bottom:1px solid #F2F4F7;vertical-align:middle;color:#101828}.cx-tbl tr:last-child td{border-bottom:0}' +
      '.cx-tbl td.m{font-family:"JetBrains Mono",Consolas,monospace;font-size:12px;color:#344054}.cx-tbl .act{display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap}' +
      '.cx-st{display:inline-flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap}.cx-st i{width:8px;height:8px;border-radius:50%;background:#98A2B3;flex:none}' +
      '.cx-st.ok i{background:#12B76A}.cx-st.bad i{background:#D92D20}.cx-st.bad{color:#B42318}.cx-st small{color:#667085}' +
      '.cx-empty{background:#fff;border:1px dashed #D0D5DD;border-radius:8px;padding:34px;text-align:center;color:#475467}.cx-empty b{display:block;color:#101828;font-size:15px;margin-bottom:6px}' +
      '.cx-dlg{border:0;border-radius:10px;padding:0;width:min(640px,94vw);box-shadow:0 20px 50px rgba(16,24,40,.25);font:14px Inter,system-ui,sans-serif;color:#101828}' +
      '.cx-dlg::backdrop{background:rgba(16,24,40,.45)}.cx-dlg header{padding:16px 20px;border-bottom:1px solid #EAECF0;display:flex;align-items:center}' +
      '.cx-dlg header h3{margin:0;font:600 16px Inter,system-ui,sans-serif;flex:1}.cx-dlg header button{border:0;background:none;font-size:18px;cursor:pointer;color:#667085}' +
      '.cx-dlg .bd{padding:16px 20px;max-height:min(66vh,620px);overflow:auto}.cx-dlg footer{padding:12px 20px;border-top:1px solid #EAECF0;display:flex;gap:8px;align-items:center}' +
      '.cx-dlg footer .sp{flex:1}.cx-g{display:grid;grid-template-columns:140px 1fr;gap:10px 12px;align-items:center}' +
      '.cx-g input.cx-secret{-webkit-text-security:disc}.cx-g label{font-size:13px;color:#344054;font-weight:500}.cx-g input[type=text],.cx-g input[type=password],.cx-g input[type=number],.cx-g select,.cx-g textarea{font:13px Inter,system-ui,sans-serif;border:1px solid #D0D5DD;border-radius:6px;padding:7px 9px;width:100%;box-sizing:border-box;background:#fff;color:#101828}' +
      '.cx-g textarea{font-family:"JetBrains Mono",Consolas,monospace;font-size:11px;min-height:84px;resize:vertical}' +
      '.cx-g input:focus-visible,.cx-g select:focus-visible,.cx-g textarea:focus-visible{outline:2px solid #7C9C24;outline-offset:0;border-color:#7C9C24}' +
      '.cx-g .hp{grid-column:2;font-size:12px;color:#667085;margin-top:-4px}.cx-g .row{display:flex;gap:8px;align-items:center}.cx-g .chk{display:flex;gap:8px;align-items:center;font-size:13px;color:#344054}' +
      '.cx-sec{grid-column:1/-1;font:600 12px Inter,system-ui,sans-serif;color:#475467;text-transform:uppercase;letter-spacing:.04em;margin-top:8px;padding-top:12px;border-top:1px solid #EAECF0}' +
      '.cx-res{font-size:13px;line-height:1.45}.cx-res.ok{color:#067647}.cx-res.bad{color:#B42318}.cx-res .w{display:block;color:#B54708;margin-top:2px}' +
      '.cx-err{color:#B42318;font-size:13px;margin:0 0 10px}.cx-pub{font-family:"JetBrains Mono",Consolas,monospace;font-size:11px;background:#F2F4F7;border:1px solid #E4E7EC;border-radius:6px;padding:8px;word-break:break-all;margin:6px 0}' +
      '.cx-tl{columns:3 180px;font-family:"JetBrains Mono",Consolas,monospace;font-size:12px;margin:8px 0 0;padding:0;list-style:none}.cx-tl li{padding:2px 0;break-inside:avoid}.cx-tchk li label{display:flex;align-items:center;gap:7px;padding:3px 4px;border-radius:5px;cursor:pointer}.cx-tchk li label:hover{background:#F2F4F7}.cx-tchk input{accent-color:#5F7B17;width:15px;height:15px;margin:0;flex:none}.cx-tchk li label span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '@media (max-width:760px){.cx-tbl thead{display:none}.cx-tbl tr{display:block;border-bottom:1px solid #E4E7EC;padding:8px 0}.cx-tbl td{display:block;border:0;padding:3px 12px}.cx-tbl .act{justify-content:flex-start}.cx-g{grid-template-columns:1fr}.cx-g .hp{grid-column:1}}';
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------------------ page */
  function build() {
    if (view) return view;
    css();
    view = document.createElement('section');
    view.className = 'view'; view.id = 'v-conn';
    view.innerHTML = '<div class="ph"><div class="cxh"><div><small>Data Management</small><h2>Data Connection</h2>' +
      '<p>Plant databases MyOrbix reads live values from, for <b class="cx-line"></b>. Each one is offered in <b>Process View › Data › Data sources</b> for this line. Only the company admin sees this page.</p></div></div>' +
      '<div class="cx-bar"><span class="cx-n" aria-live="polite"></span><button type="button" class="cxb pri" data-add>+ Add connection</button></div><div class="cx-body"></div></div>';
    var anchor = document.getElementById('v-admin');
    (anchor ? anchor.parentNode : document.body).insertBefore(view, anchor);
    view.querySelector('[data-add]').onclick = function () { openForm(null); };
    view.querySelector('.cx-body').addEventListener('click', onRowClick);
    return view;
  }

  function status(c) {
    if (!c.lastTest) return '<span class="cx-st"><i></i>Not tested</span>';
    var when = new Date(c.lastTest.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return c.lastTest.ok
      ? '<span class="cx-st ok"><i></i>Connected <small>' + esc(when) + '</small></span>'
      : '<span class="cx-st bad" title="' + esc(c.lastTest.error || '') + '"><i></i>Failed <small>' + esc(when) + '</small></span>';
  }

  /** Process View frames reload their data sources, so a change here shows there at once. */
  function notifyStudio() {
    [].forEach.call(document.querySelectorAll('iframe'), function (f) {
      try { var w = f.contentWindow; if (w && typeof w.ORBIX_SOURCES_RELOAD === 'function') w.ORBIX_SOURCES_RELOAD(); } catch (e) { /* not ours */ }
    });
  }

  function render() {
    var v = build();
    setTimeout(notifyStudio, 0);
    v.querySelector('.cx-line').textContent = lineName() || 'this line';
    v.querySelector('.cx-n').textContent = LIST.length ? LIST.length + (LIST.length === 1 ? ' connection' : ' connections') : '';
    var body = v.querySelector('.cx-body');
    if (!LIST.length) {
      body.innerHTML = '<div class="cx-empty"><b>No data connections for ' + esc(lineName() || 'this line') + ' yet</b>Add the database this line\'s readings come from. It then appears in Process View › Data › Data sources.</div>';
      return;
    }
    body.innerHTML = '<table class="cx-tbl"><thead><tr><th>Name</th><th>Type</th><th>Host</th><th>Database</th><th>User</th><th>Last test</th><th><span class="sr" style="position:absolute;left:-9999px">Actions</span></th></tr></thead><tbody>' +
      LIST.map(function (c) {
        return '<tr data-id="' + esc(c.id) + '"><td><b>' + esc(c.label) + '</b>' + (c.tunnel ? '<br><small style="color:#667085">via SSH ' + esc(c.tunnel.host) + '</small>' : '') + '</td>' +
          '<td>' + esc(engineLabel(c.engine)) + '</td><td class="m">' + esc(c.host) + ':' + esc(c.port) + '</td><td class="m">' + esc(c.database) + '</td>' +
          '<td class="m">' + esc(c.username) + '</td><td>' + status(c) + '</td><td><div class="act">' +
          '<button type="button" class="cxb sm" data-a="test">Test</button><button type="button" class="cxb sm" data-a="tables">Tables</button>' +
          '<button type="button" class="cxb sm" data-a="edit">Edit</button><button type="button" class="cxb sm dan" data-a="del">Delete</button></div></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function load() {
    var v = build();
    v.querySelector('.cx-body').innerHTML = '<p style="color:#667085">Loading…</p>';
    var get = ENGINES.length ? Promise.resolve() : api('/engines').then(function (j) { ENGINES = j.engines || []; });
    return get.then(function () { return api('/' + line()); })
      .then(function (j) { LIST = j.connections || []; render(); })
      .catch(function (e) { v.querySelector('.cx-body').innerHTML = '<p class="cx-err">' + esc(e.message) + '</p>'; });
  }

  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js)
  // (not while a connection is open for editing, so nothing typed is lost)
  window.addEventListener('orbix-db-change', function (e) {
    var p = e.detail && e.detail.path || '';
    if (p.indexOf('/api/connections/') !== 0 || !document.querySelector('.cx-body') || document.querySelector('dialog.cx-dlg[open]')) return;
    api('/' + line()).then(function (j) { LIST = j.connections || []; render(); }).catch(function () {});
  });

  function byId(id) { return LIST.filter(function (c) { return c.id === id; })[0]; }
  function replace(c) { LIST = LIST.map(function (x) { return x.id === c.id ? c : x; }); }

  function onRowClick(e) {
    var b = e.target.closest('button[data-a]'); if (!b) return;
    var c = byId(b.closest('tr').dataset.id); if (!c) return;
    var a = b.dataset.a;
    if (a === 'edit') openForm(c);
    else if (a === 'del') confirmDelete(c);
    else if (a === 'tables') showTables(c);
    else if (a === 'test') {
      b.disabled = true; b.textContent = 'Testing…';
      api('/' + line() + '/' + c.id + '/test', { method: 'POST', body: {} })
        .then(function (r) { replace(r.connection); render(); })   /* 24 Dec: no "this account can change data" warning: MyOrbix only reads (plant connections run read-only) */
        .catch(function (err) { say(err.message); render(); });
    }
  }

  /* ------------------------------------------------------------------ dialogs */
  function dialog(title, bodyHtml, footHtml) {
    var d = document.createElement('dialog');
    d.className = 'cx-dlg';
    d.setAttribute('aria-label', title);
    d.innerHTML = '<header><h3></h3><button type="button" data-x aria-label="Close">✕</button></header><div class="bd">' + bodyHtml + '</div><footer>' + footHtml + '</footer>';
    d.querySelector('h3').textContent = title;
    document.body.appendChild(d);
    d.querySelector('[data-x]').onclick = function () { d.close(); };
    d.addEventListener('close', function () { d.remove(); });
    d.showModal();
    return d;
  }
  function say(msg) {
    var d = dialog('Data Connection', '<p style="margin:0"></p>', '<span class="sp"></span><button type="button" class="cxb pri" data-ok>OK</button>');
    d.querySelector('.bd p').textContent = msg;
    d.querySelector('[data-ok]').onclick = function () { d.close(); };
  }

  function confirmDelete(c) {
    var d = dialog('Delete connection', '<p style="margin:0">Delete <b></b>? Its saved password and SSH key are removed too. Readings that use it stop getting values.</p>',
      '<span class="sp"></span><button type="button" class="cxb" data-no>Cancel</button><button type="button" class="cxb pri" data-yes style="background:#B42318;border-color:#B42318">Delete</button>');
    d.querySelector('.bd b').textContent = '"' + c.label + '"';
    d.querySelector('[data-no]').onclick = function () { d.close(); };
    d.querySelector('[data-yes]').onclick = function () {
      api('/' + line() + '/' + c.id, { method: 'DELETE' })
        .then(function () { LIST = LIST.filter(function (x) { return x.id !== c.id; }); render(); d.close(); })
        .catch(function (e) { d.close(); say(e.message); });
    };
  }

  /* 24 Dec: tick the tables MyOrbix should use. Only ticked tables are offered in Process View › Data when linking
     readings. Nothing ticked (or every table ticked) = every table, as before. */
  function showTables(c) {
    var d = dialog('Tables in ' + c.label, '<p style="margin:0;color:#667085">Reading the table list…</p>',
      '<span class="cx-tsel" style="color:#667085;font-size:13px"></span><span class="sp"></span><button type="button" class="cxb" data-ok>Cancel</button><button type="button" class="cxb pri" data-save disabled>Save</button>');
    d.querySelector('[data-ok]').onclick = function () { d.close(); };
    api('/' + line() + '/' + c.id + '/tables').then(function (r) {
      var bd = d.querySelector('.bd'), save = d.querySelector('[data-save]'), sel = d.querySelector('.cx-tsel');
      if (!r.tables.length) { bd.innerHTML = '<p style="margin:0">This account can see no tables in <b></b>.</p>'; bd.querySelector('b').textContent = c.database; return; }
      var all = r.tables.slice(), lower = {}, on = {};
      all.forEach(function (t) { lower[t.toLowerCase()] = t; });
      var saved = (r.chosen || []).filter(function (t) { return lower[t.toLowerCase()]; });
      /* nothing saved = every table is in use, so every box starts ticked */
      (saved.length ? saved.map(function (t) { return lower[t.toLowerCase()]; }) : all).forEach(function (t) { on[t] = true; });
      var start = JSON.stringify(Object.keys(on).sort());
      bd.innerHTML = '<p style="margin:0 0 10px;color:#475467">Tick the tables MyOrbix should use. Only these are offered in <b>Process View › Data</b> when you link readings.</p>' +
        '<div class="cx-g" style="grid-template-columns:1fr"><input type="text" placeholder="Filter tables" aria-label="Filter tables"></div>' +
        '<div style="display:flex;align-items:center;gap:8px;margin:8px 0 6px"><p class="cx-tinfo" style="margin:0;color:#667085;font-size:12px;flex:1"></p>' +
        '<button type="button" class="cxb sm" data-all>Tick all shown</button><button type="button" class="cxb sm" data-none>Clear all shown</button></div>' +
        '<ul class="cx-tl cx-tchk"></ul>';
      var ul = bd.querySelector('ul'), info = bd.querySelector('.cx-tinfo'), q = bd.querySelector('input');
      var shownList = function () { var f = q.value.trim().toLowerCase(); return all.filter(function (t) { return !f || t.toLowerCase().indexOf(f) >= 0; }); };
      var count = function () {
        var n = all.filter(function (t) { return on[t]; }).length;
        sel.textContent = n === all.length ? 'All ' + all.length + ' tables in use' : n + ' of ' + all.length + ' tables in use';
        save.disabled = !n || JSON.stringify(Object.keys(on).filter(function (t) { return on[t]; }).sort()) === start;
        save.title = n ? '' : 'Tick at least one table';
      };
      var draw = function () {
        var shown = shownList();
        info.textContent = shown.length + ' of ' + all.length + ' tables shown' + (r.more ? ' (only the first ' + all.length + ' are listed)' : '');
        ul.innerHTML = shown.map(function (t) { return '<li><label><input type="checkbox" value="' + esc(t) + '"' + (on[t] ? ' checked' : '') + '> <span>' + esc(t) + '</span></label></li>'; }).join('');
        count();
      };
      ul.onchange = function (e) { var b = e.target; if (b && b.type === 'checkbox') { on[b.value] = b.checked; count(); } };
      bd.querySelector('[data-all]').onclick = function () { shownList().forEach(function (t) { on[t] = true; }); draw(); };
      bd.querySelector('[data-none]').onclick = function () { shownList().forEach(function (t) { on[t] = false; }); draw(); };
      save.onclick = function () {
        var pick = all.filter(function (t) { return on[t]; });
        save.disabled = true; save.textContent = 'Saving…';
        /* every table ticked = keep no list, so tables added to the database later are offered too */
        api('/' + line() + '/' + c.id + '/tables', { method: 'POST', body: { chosen: pick.length === all.length && !r.more ? [] : pick } })
          .then(function () { d.close(); notifyStudio(); })
          .catch(function (e) { save.textContent = 'Save'; count(); say(e.message); });
      };
      q.oninput = draw; draw(); q.focus();
    }).catch(function (e) { var bd = d.querySelector('.bd'); bd.innerHTML = '<p class="cx-err" style="margin:0"></p>'; bd.firstChild.textContent = e.message; });
  }

  /* ------------------------------------------------------------------ add / edit form */
  function formHtml(c) {
    var t = c && c.tunnel;
    return '<p class="cx-err" hidden></p><div class="cx-g">' +
      '<label for="cxL">Name</label><input type="text" id="cxL" maxlength="120" placeholder="e.g. Sand lab database" autocomplete="off">' +
      '<label for="cxE">Database type</label><select id="cxE">' + ENGINES.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.label) + '</option>'; }).join('') + '</select>' +
      '<span class="hp" id="cxEh"></span>' +
      '<label for="cxH">Host</label><div class="row"><input type="text" id="cxH" placeholder="server name or IP address" autocomplete="off" spellcheck="false"><label for="cxP" style="flex:none">Port</label><input type="number" id="cxP" min="1" max="65535" style="width:96px"></div>' +
      '<label for="cxD">Database</label><input type="text" id="cxD" autocomplete="off" spellcheck="false">' +
      '<label for="cxU">User name</label><input type="text" id="cxU" autocomplete="off" spellcheck="false">' +
      '<label for="cxW">Password</label><input type="password" id="cxW" class="cx-secret" autocomplete="new-password" data-1p-ignore data-lpignore="true" data-form-type="other" placeholder="' + (c && c.hasPassword ? 'Password set: leave blank to keep it' : '') + '">' +
      (c && c.hasPassword ? '<span></span><label class="chk"><input type="checkbox" id="cxWc"> Remove the saved password</label>' : '') +
      '<div class="cx-sec">SSH tunnel</div><span></span><label class="chk"><input type="checkbox" id="cxS"' + (t ? ' checked' : '') + '> Connect through an SSH jump box</label>' +
      '<div style="display:contents" id="cxSs"><label for="cxSh">SSH host</label><div class="row"><input type="text" id="cxSh" autocomplete="off" spellcheck="false"><label for="cxSp" style="flex:none">Port</label><input type="number" id="cxSp" min="1" max="65535" value="22" style="width:96px"></div>' +
      '<label for="cxSu">SSH user</label><input type="text" id="cxSu" autocomplete="off" spellcheck="false">' +
      '<label for="cxSk">Private key</label><textarea id="cxSk" spellcheck="false" placeholder="' + (t && t.hasKey ? 'Key saved: paste a new one only to replace it' : 'Paste the whole key file, with its BEGIN and END lines') + '"></textarea>' +
      '</div></div>';
  }

  function openForm(c) {
    var d = dialog(c ? 'Edit connection' : 'Add connection', formHtml(c),
      '<button type="button" class="cxb" data-test>Test connection</button><span class="cx-res sp" aria-live="polite"></span><button type="button" class="cxb" data-no>Cancel</button><button type="button" class="cxb pri" data-save>Save</button>');
    var $ = function (id) { return d.querySelector('#' + id); };
    var err = d.querySelector('.cx-err'), res = d.querySelector('.cx-res');
    var eng = $('cxE');
    if (c) {
      $('cxL').value = c.label; eng.value = c.engine; $('cxH').value = c.host; $('cxP').value = c.port; $('cxD').value = c.database; $('cxU').value = c.username;
      if (c.tunnel) { $('cxSh').value = c.tunnel.host; $('cxSp').value = c.tunnel.port || 22; $('cxSu').value = c.tunnel.user; }
      var pub = d.querySelector('.cx-pub'); if (pub) pub.textContent = c.tunnel.publicKey;
    }
    function engineChanged(first) {
      var e = ENGINES.filter(function (x) { return x.id === eng.value; })[0] || {};
      $('cxEh').textContent = e.hint || '';
      $('cxP').placeholder = String(e.port || '');
      if (!first && !c) $('cxP').value = '';
    }
    function tunnelShown() { $('cxSs').style.display = $('cxS').checked ? 'contents' : 'none'; }
    eng.onchange = function () { engineChanged(false); };
    $('cxS').onchange = tunnelShown;
    engineChanged(true); tunnelShown();
    // 23 Dec: the browser's password manager offered the user's MyOrbix sign-in here (and would save the plant
    // password as a MyOrbix login). A text box drawn with dots is not a login field to the browser.
    if (window.CSS && CSS.supports && CSS.supports('-webkit-text-security', 'disc')) {
      ['cxW'].forEach(function (id) { var el = $(id); if (el) { el.type = 'text'; el.autocomplete = 'off'; el.spellcheck = false; } });
    }
    if ($('cxWc')) $('cxWc').onchange = function () { $('cxW').disabled = this.checked; if (this.checked) $('cxW').value = ''; };

    /** The form as the API reads it. Blank secrets are left out, so saved ones are kept. */
    function body() {
      var b = { label: $('cxL').value, engine: eng.value, host: $('cxH').value, database: $('cxD').value, username: $('cxU').value }; // 24 Dec: no TLS choice; a saved connection keeps its own setting
      if ($('cxP').value) b.port = Number($('cxP').value);
      if ($('cxWc') && $('cxWc').checked) b.password = '';
      else if ($('cxW').value) b.password = $('cxW').value;
      if ($('cxS').checked) {
        b.tunnel = { host: $('cxSh').value, port: $('cxSp').value ? Number($('cxSp').value) : 22, user: $('cxSu').value };
        if ($('cxSk').value.trim()) b.tunnel.privateKey = $('cxSk').value;
      } else if (c && c.tunnel) b.tunnel = null;
      return b;
    }
    function showErr(m) { err.textContent = m; err.hidden = !m; if (m) err.scrollIntoView({ block: 'nearest' }); }

    d.querySelector('[data-no]').onclick = function () { d.close(); };
    d.querySelector('[data-test]').onclick = function () {
      var btn = this, b = body(); showErr('');
      if (c) b.use = c.id;
      btn.disabled = true; res.className = 'cx-res sp'; res.textContent = 'Connecting…';
      api('/' + line() + '/test', { method: 'POST', body: b }).then(function (r) {
        if (r.ok) {
          res.className = 'cx-res sp ok';
          res.innerHTML = '✓ Connected' + (r.version ? ' · ' + esc(r.version.slice(0, 60)) : '') + (r.tableCount != null ? ' · ' + r.tableCount + ' tables' : '');
          // 24 Dec: a test uses what is typed; Process View reads only what is saved
          if (b.password || (b.tunnel && (b.tunnel.privateKey || b.tunnel.passphrase))) res.innerHTML += '<span class="w">Not saved yet: click Save so Process View can read with this password and key.</span>';
        } else { res.className = 'cx-res sp bad'; res.textContent = '✕ ' + r.error; }
      }).catch(function (e) { res.className = 'cx-res sp bad'; res.textContent = ''; showErr(e.message); })
        .then(function () { btn.disabled = false; });
    };
    d.querySelector('[data-save]').onclick = function () {
      var btn = this; showErr(''); btn.disabled = true;
      var req = c ? api('/' + line() + '/' + c.id, { method: 'POST', body: body() }) : api('/' + line(), { method: 'POST', body: body() });
      req.then(function (r) {
        if (c) replace(r.connection); else LIST = LIST.concat([r.connection]).sort(function (a, b2) { return a.label.localeCompare(b2.label); });
        render(); d.close();
      }).catch(function (e) { showErr(e.message); btn.disabled = false; });
    };
    var gen = $('cxGen');
    if (gen) gen.onclick = function () {
      var go = function () {
        gen.disabled = true;
        api('/' + line() + '/' + c.id + '/keypair', { method: 'POST', body: {} }).then(function (r) {
          replace(r.connection); c = r.connection; render();
          $('cxPub').innerHTML = '<div class="cx-pub"></div><div style="font-size:12px;color:#475467"></div><button type="button" class="cxb sm" id="cxCopy">Copy public key</button>';
          $('cxPub').querySelector('.cx-pub').textContent = r.publicKey;
          $('cxPub').querySelector('div+div').textContent = r.install;
          $('cxCopy').onclick = function () { if (navigator.clipboard) navigator.clipboard.writeText(r.publicKey); this.textContent = 'Copied'; };
          $('cxSk').placeholder = 'Key saved: paste a new one only to replace it';
        }).catch(function (e) { showErr(e.message); }).then(function () { gen.disabled = false; });
      };
      if (c.tunnel && c.tunnel.hasKey) { if (window.confirm('Replace the saved key? The connection stops working until the new public key is installed on the jump box.')) go(); } else go();
    };
    $('cxL').focus();
  }

  /* ------------------------------------------------------------------ entry points */
  /** Opens the page. Returns false when it is not for this user (the menu then opens Import / Export). */
  window.ORBIX_CONN_OPEN = function () {
    if (!window.ORBIX_LINE || !line()) return false;
    build();
    if (window.show) window.show('conn');
    load();
    return true;
  };
  window.addEventListener('orbix-line-changed', function () { if (view && view.classList.contains('on')) load(); });
})();
