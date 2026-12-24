/* Plant & Configuration pages of admin.html (24 Dec 2026):
   #teams (teams and e-mail addresses), #routes (who gets e-mails), #tags (tag alerts), #sent (sent e-mails), #cameras (CCTV).
   They show and change the alert setup that is saved with the Digital Loop, through the Studio frame of the MyOrbix app:
   engDoc().teams, rtDoc() (rules, zoneOff, mute, repeat, set) and DOC.cctv. Nothing is stored here. */
(function () {
  'use strict';
  var A = window.ADM, $ = A.$, esc = A.esc;
  var X = null; // the Studio's own functions, see BRIDGE

  var BRIDGE = 'window.__oxA={doc:function(){return rtDoc()},teams:function(){return rtTeams()},emails:rtTeamEmails,mailOk:rtEmailOk,eng:function(){return engDoc()},' +
    'zones:function(){return afZones()},zname:afName,members:afMembers,reg:function(){return REG},blocks:function(){return DOC.blocks},isText:tagIsText,' +
    'real:typeof ORBIX_REAL==="string"&&!!ORBIX_REAL,push:window.ORBIX_LOOP_PUSH||null,cctv:function(){return cctvCfg()},undo:function(){pushUndo()},save:function(){rtDoc().own=1;changed()},keep:function(){rtDoc().own=1;save()}}';

  function studio() {
    var s = A.shell();
    if (!s || !s.studio || !s.run) return Promise.reject(new Error('Open this page from the MyOrbix menu.'));
    var f = s.document.getElementById('app');
    if (!f.getAttribute('src') && f.dataset.src) f.src = f.dataset.src;
    return new Promise(function (ok, no) {
      var t = setTimeout(function () { no(new Error('The Digital Loop did not open. Open this page again.')); }, 40000);
      s.studio(function ready(w, d) {
        if (w.ORBIX_LOOP_READY && !w.ORBIX_LOOP_READY()) { setTimeout(function () { ready(w, d); }, 250); return; } // the loop is still coming from the server
        clearTimeout(t);
        if (!w.__oxA) s.run(w, d, BRIDGE);
        X = w.__oxA;
        if (X) ok(X); else no(new Error('The alert setup could not be read.'));
      });
    });
  }
  /* the name people use on the loop screens */
  function shown(s) { return String(s || '').replace(/\bDISA\s*-?\s*(\d)/gi, 'Moulding-$1').replace(/\bDISA\b/gi, 'Moulding'); }
  /** After a change: with a server the loop's draft is saved there first, and only then the page says so. */
  function done(text) {
    if (!X.push) { A.flash(text); return; }
    X.push().then(function () { A.flash(text + ' Publish the loop to use it for alert e-mails.'); }, function (x) { A.flash('Not saved on the server: ' + x.message, 'err'); });
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function icon(name) { return '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>'; }
  function act(what, ic, tip, i, name, on) {
    return '<button type="button" data-act="' + what + '"' + (on ? ' data-on' : '') + ' data-i="' + i + '" data-tip="' + tip + '" aria-label="' + tip + ': ' + esc(name) + '">' + icon(ic) + '</button>';
  }
  function sideOpen(d) { d.showModal(); }

  // ---- page frame: way back and the four alert pages side by side ----------------------------------
  var TABS = [['teams', 'Teams'], ['routes', 'Who gets e-mails'], ['tags', 'Tag alerts'], ['sent', 'Sent e-mails']];
  [].forEach.call(document.querySelectorAll('[data-cfg]'), function (box) {
    box.innerHTML = '<button type="button" class="back">Plant &amp; Configuration</button>';
    box.querySelector('.back').addEventListener('click', function () {
      function leave() { var s = A.shell(); A.dirty = null; if (s && s.show) s.show('admin'); }
      if (!(A.dirty && A.dirty())) { leave(); return; }
      A.ask({ title: 'Leave without saving?', text: 'Your changes on this page are not saved yet.', yes: 'Leave', no: 'Stay', danger: true }).then(function (yes) { if (yes) { reset(); leave(); } });
    });
  });
  [].forEach.call(document.querySelectorAll('[data-tabs]'), function (box) {
    box.innerHTML = TABS.map(function (t) { return '<a href="#' + t[0] + '"' + (t[0] === box.dataset.tabs ? ' aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('');
  });
  function reset() { if (X) route = null; }

  /** A list with pages. o: { box, sizes, rows(from, to) draws, total() } */
  function pager(box, draw) {
    var at = 0, SIZES = [10, 25, 50, 100], n = SIZES[0];
    box.innerHTML = '<span></span><label>Rows <select aria-label="Rows on a page">' + SIZES.map(function (s) { return '<option>' + s + '</option>'; }).join('') + '</select></label><nav class="pages" aria-label="Pages of the list"></nav>';
    var sel = box.querySelector('select'), nav = box.querySelector('nav'), range = box.querySelector('span');
    sel.addEventListener('change', function () { n = Number(sel.value); at = 0; draw(); });
    nav.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { at = (Number(b.dataset.page) - 1) * n; draw(); } });
    return {
      first: function () { at = 0; },
      cut: function (list) {
        if (at >= list.length) at = Math.max(0, Math.ceil(list.length / n) - 1) * n;
        var pages = Math.ceil(list.length / n), now = at / n + 1, last = 0, html = '';
        box.hidden = list.length <= SIZES[0];
        range.textContent = (at + 1) + ' to ' + Math.min(at + n, list.length) + ' of ' + list.length;
        for (var i = 1; i <= pages; i++) {
          if (i > 1 && i < pages && Math.abs(i - now) > 1) continue;
          if (i > last + 1) html += '<span>…</span>';
          html += '<button type="button" data-page="' + i + '"' + (i === now ? ' aria-current="page"' : '') + ' aria-label="Page ' + i + '">' + i + '</button>';
          last = i;
        }
        nav.innerHTML = pages < 2 ? '' : '<button type="button" data-page="' + (now - 1) + '"' + (now === 1 ? ' disabled' : '') + '>Previous</button>' + html + '<button type="button" data-page="' + (now + 1) + '"' + (now === pages ? ' disabled' : '') + '>Next</button>';
        return list.slice(at, at + n);
      }
    };
  }

  // ---- Teams ---------------------------------------------------------------------------------------
  var team = null; // { i, name, on, recips } the team in the panel, i = -1 for a new one
  var start = '';
  function drawTeams() {
    var T = X.teams();
    $('tmTable').tBodies[0].innerHTML = T.map(function (t, i) {
      var L = (t.recips || []).filter(function (r) { return r.email; }), on = X.emails(t).length;
      var names = L.map(function (r) { return r.name || r.email; });
      return '<tr><td><button type="button" class="rec" data-act="edit" data-i="' + i + '">' + esc(t.name) + '</button></td>' +
        '<td>' + (L.length ? esc(names.slice(0, 3).join(', ')) + (names.length > 3 ? ' and ' + (names.length - 3) + ' more' : '') : '<span class="st wait">No e-mail address yet</span>') + '</td>' +
        '<td class="stc"><span class="st ' + (t.on === false ? 'mute' : '') + '">' + (t.on === false ? 'Off' : on || !L.length ? 'On' : 'On, all people off') + '</span></td>' +
        '<td class="ac"><div>' + act('edit', 'edit', 'Edit', i, t.name) + act('active', t.on === false ? 'on' : 'off', t.on === false ? 'Turn on' : 'Turn off', i, t.name, t.on === false) + act('cancel', 'x', 'Delete', i, t.name) + '</div></td></tr>';
    }).join('') || '<tr><td colspan="4" class="na">No teams yet.</td></tr>';
  }
  function people() {
    $('tmPeople').innerHTML = team.recips.map(function (r, j) {
      return '<div class="pr"><input data-j="' + j + '" data-k="name" aria-label="Name" placeholder="Name" maxlength="100" value="' + esc(r.name || '') + '">' +
        '<input data-j="' + j + '" data-k="email" id="tmMail' + j + '" type="email" aria-label="E-mail" placeholder="name@company.com" maxlength="255" value="' + esc(r.email || '') + '">' +
        '<label class="tick"><input type="checkbox" data-j="' + j + '" data-k="on"' + (r.on !== false ? ' checked' : '') + '><span>Gets e-mails</span></label>' +
        '<button type="button" class="btn ghost ic" data-rm="' + j + '" aria-label="Remove ' + esc(r.name || r.email || 'this person') + '">&#215;</button></div>';
    }).join('') || '<p class="na">Nobody yet.</p>';
  }
  function openTeam(i) {
    var t = X.teams()[i];
    team = { i: i, name: t ? t.name : '', recips: t ? (t.recips || []).map(function (r) { return { name: r.name || '', email: r.email || '', on: r.on !== false }; }) : [] };
    if (!team.recips.length) team.recips.push({ name: '', email: '', on: true });
    $('tmT').textContent = t ? 'Edit ' + t.name : 'Add team';
    $('tmName').value = team.name;
    $('tmPaste').value = '';
    A.check($('tmForm'), []);
    people();
    start = JSON.stringify(team);
    sideOpen($('tmDlg'));
    $('tmName').focus();
  }
  function closeTeam() {
    if (JSON.stringify(team) === start && !$('tmPaste').value.trim()) { $('tmDlg').close(); return; }
    A.ask({ title: 'Close without saving?', text: 'Your changes to this team are not saved yet.', yes: 'Close', no: 'Stay', danger: true }).then(function (yes) { if (yes) $('tmDlg').close(); });
  }
  $('tmAdd').addEventListener('click', function () { openTeam(-1); });
  $('tmTable').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var i = Number(b.dataset.i), T = X.teams(), t = T[i];
    if (b.dataset.act === 'edit') { openTeam(i); return; }
    if (b.dataset.act === 'active') {
      t.on = t.on === false;
      X.save(); drawTeams();
      done(t.name + (t.on ? ' is on.' : ' is off and receives no e-mails.'));
      var again = document.querySelector('#tmTable [data-act=active][data-i="' + i + '"]'); if (again) again.focus();
      return;
    }
    A.ask({ title: 'Delete the team ' + t.name + '?', text: 'Its people get no more alert e-mails. The team is also taken out of Who gets e-mails.', yes: 'Delete team', danger: true }).then(function (yes) {
      if (!yes) return;
      X.undo();
      T.splice(T.indexOf(t), 1);
      X.doc().rules.forEach(function (r) { r.teams = (r.teams || []).filter(function (n) { return n !== t.name; }); });
      X.save(); drawTeams(); done(t.name + ' deleted.');
    });
  });
  $('tmName').addEventListener('input', function () { team.name = this.value; });
  $('tmPeople').addEventListener('input', function (e) { var d = e.target.dataset; if (d.k) team.recips[d.j][d.k] = d.k === 'on' ? e.target.checked : e.target.value; });
  $('tmPeople').addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (b) { team.recips.splice(Number(b.dataset.rm), 1); people(); $('tmMore').focus(); } });
  $('tmMore').addEventListener('click', function () { team.recips.push({ name: '', email: '', on: true }); people(); document.querySelector('#tmPeople .pr:last-child input').focus(); });
  $('tmCancel').addEventListener('click', closeTeam);
  $('tmDlg').addEventListener('cancel', function (e) { if (e.target === e.currentTarget) { e.preventDefault(); closeTeam(); } });
  $('tmForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('tmName').value.trim().replace(/\s+/g, ' '), T = X.teams(), t = T[team.i], bad = [], seen = {};
    var more = $('tmPaste').value.split(/[\s,;]+/).filter(Boolean), wrong = more.filter(function (m) { return !X.mailOk(m); });
    if (!name) bad.push([$('tmName'), 'Enter the team name']);
    else if (T.some(function (o) { return o !== t && o.name.toLowerCase() === name.toLowerCase(); })) bad.push([$('tmName'), 'A team with this name already exists']);
    team.recips.forEach(function (r, j) {
      var m = r.email.trim().toLowerCase();
      if (!m && !r.name.trim()) return;
      if (!X.mailOk(m)) bad.push([$('tmMail' + j), m ? 'This e-mail is not complete' : 'Enter the e-mail']);
      else if (seen[m]) bad.push([$('tmMail' + j), 'This e-mail is already in the team']);
      seen[m] = 1;
    });
    if (wrong.length) bad.push([$('tmPaste'), 'Not complete: ' + wrong.join(', ')]);
    if (!A.check(e.target, bad)) return;
    var L = team.recips.filter(function (r) { return r.email.trim(); }).map(function (r) { return { name: r.name.trim(), email: r.email.trim(), on: r.on }; });
    more.forEach(function (m) { if (!seen[m.toLowerCase()]) { seen[m.toLowerCase()] = 1; L.push({ name: '', email: m, on: true }); } });
    X.undo();
    if (!t) T.push(t = { id: 'tm' + Date.now().toString(36), name: name, on: true, recips: [], email: '', phone: '' });
    else if (t.name !== name) { // the routing follows the new name
      var old = t.name;
      X.doc().rules.forEach(function (r) { r.teams = (r.teams || []).map(function (n) { return n === old ? name : n; }); });
      (X.eng().rules || []).forEach(function (r) { (r.teams || []).forEach(function (m) { if (m.team === old) m.team = name; }); });
      t.name = name;
    }
    t.recips = L;
    X.save();
    $('tmDlg').close();
    drawTeams();
    done(name + ' saved.');
  });

  // ---- Who gets e-mails ----------------------------------------------------------------------------
  var route = null, routeStart = '';
  function readRoutes() {
    var R = X.doc(), rule = function (kind, zone) { return R.rules.filter(function (r) { return r.simple === kind && (kind === 'crit' || r.zone === zone); })[0]; };
    var c = rule('crit');
    return { rows: X.zones().map(function (z) { var r = rule('zone', z.id); return { id: z.id, name: X.zname(z), on: !R.zoneOff[z.id], teams: (r && r.teams || []).slice() }; })
      .concat([{ id: '', name: 'Critical alerts, any zone', on: !c || c.on !== false, teams: (c && c.teams || []).slice() }]), repeat: R.set.repeatMin, cleared: Boolean(R.set.cleared) };
  }
  function drawRoutes() {
    var T = X.teams();
    $('rtBox').innerHTML = '<table class="grid stack mx"><thead><tr><th>Zone</th><th class="c">E-mails on</th>' + T.map(function (t) {
      return '<th class="c">' + esc(t.name) + (t.on === false ? '<small>off</small>' : X.emails(t).length ? '' : '<small>no address</small>') + '</th>';
    }).join('') + '<th>Goes to</th></tr></thead><tbody>' + route.rows.map(function (r, i) {
      return '<tr' + (r.id ? '' : ' class="any"') + '><td><b>' + esc(r.name) + '</b></td><td class="c" data-l="E-mails on"><input type="checkbox" data-i="' + i + '" data-on1 aria-label="Send e-mails: ' + esc(r.name) + '"' + (r.on ? ' checked' : '') + '></td>' +
        T.map(function (t) { return '<td class="c" data-l="' + esc(t.name) + '"><input type="checkbox" data-i="' + i + '" value="' + esc(t.name) + '" aria-label="' + esc(r.name + ': ' + t.name) + '"' + (r.teams.indexOf(t.name) >= 0 ? ' checked' : '') + '></td>'; }).join('') +
        '<td class="to" data-l="Goes to"></td></tr>';
    }).join('') + '</tbody></table>' + (route.rows.length > 1 ? '' : '<p class="hint">No process zones yet. Draw areas on the Digital Loop to choose the teams for each zone.</p>');
    $('rtRepeat').value = route.repeat;
    $('rtClear').checked = route.cleared;
    markRoutes();
  }
  function markRoutes() {
    var T = X.teams(), any = route.rows[route.rows.length - 1];
    function mails(r) { return r.on ? [].concat.apply([], T.filter(function (t) { return r.teams.indexOf(t.name) >= 0; }).map(X.emails)) : []; }
    [].forEach.call($('rtBox').querySelectorAll('.to'), function (td, i) {
      var r = route.rows[i], all = mails(r).concat(r.id && r.on ? mails(any) : []), n = all.filter(function (m, k) { return all.indexOf(m) === k; }).length;
      td.innerHTML = !r.on ? '<span class="st mute">Turned off</span>' : n ? plural(n, 'address', 'addresses') : '<span class="st wait">Nobody yet</span>';
    });
    var on = JSON.stringify(route) !== routeStart;
    $('rtBar').className = 'savebar' + (on ? ' on' : '');
    $('rtState').textContent = on ? 'Changes not saved' : 'No changes';
    $('rtSave').disabled = $('rtUndo').disabled = !on;
  }
  function openRoutes() { route = readRoutes(); routeStart = JSON.stringify(route); drawRoutes(); A.dirty = function () { return Boolean(route) && JSON.stringify(route) !== routeStart; }; }
  $('rtBox').addEventListener('change', function (e) {
    var r = route.rows[Number(e.target.dataset.i)];
    if ('on1' in e.target.dataset) r.on = e.target.checked;
    else if (e.target.checked) r.teams.push(e.target.value);
    else r.teams = r.teams.filter(function (n) { return n !== e.target.value; });
    markRoutes();
  });
  $('rtRepeat').addEventListener('input', function () { route.repeat = Number(this.value); markRoutes(); });
  $('rtClear').addEventListener('change', function () { route.cleared = this.checked; markRoutes(); });
  $('rtUndo').addEventListener('click', openRoutes);
  $('rtForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!A.check(e.target, route.repeat >= 1 ? [] : [[$('rtRepeat'), 'Enter 1 minute or more']])) return;
    var R = X.doc();
    X.undo();
    route.rows.forEach(function (r) {
      var x = R.rules.filter(function (q) { return r.id ? q.simple === 'zone' && q.zone === r.id : q.simple === 'crit'; })[0];
      if (!x && (r.teams.length || (!r.id && !r.on))) R.rules.push(x = r.id ? { id: 'rz' + r.id, simple: 'zone', on: true, zone: r.id, kind: '', sev: 2, cat: '', alert: '', teams: [] } : { id: 'rcrit', simple: 'crit', on: true, zone: '', kind: '', sev: 3, cat: '', alert: '', teams: [] });
      if (x) x.teams = r.teams.slice();
      if (!r.id) { if (x) x.on = r.on; } else if (r.on) delete R.zoneOff[r.id]; else R.zoneOff[r.id] = 1;
    });
    R.set.repeatMin = Math.round(route.repeat);
    R.set.cleared = route.cleared;
    X.save();
    openRoutes();
    done('Saved.');
  });

  // ---- Tag alerts ----------------------------------------------------------------------------------
  var tags = [];
  var tagPager = pager($('tgPager'), drawTags);
  function readTags() {
    var REG = X.reg(), zoneOf = {};
    X.zones().forEach(function (z) { X.members(z).forEach(function (b) { if (!zoneOf[b.id]) zoneOf[b.id] = z.id; }); });
    tags = [];
    X.blocks().filter(function (b) { return b.name && (b.tags || []).length; }).sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); }).forEach(function (b) {
      b.tags.forEach(function (x) {
        var t = REG[x.id];
        if (t && !X.isText(t) && !t.calc) tags.push({ eq: b.name, t: t, zone: zoneOf[b.id] || '' });
      });
    });
    var v = $('tgZone').value;
    $('tgZone').innerHTML = '<option value="">All</option>' + X.zones().map(function (z) { return '<option value="' + esc(z.id) + '">' + esc(X.zname(z)) + '</option>'; }).join('');
    $('tgZone').value = v;
    if ($('tgZone').selectedIndex < 0) $('tgZone').value = '';
  }
  function limits(t) {
    var L = [t.ll != null && 'below ' + t.ll, t.hh != null && 'above ' + t.hh].filter(Boolean).join(', ');
    return L ? L.charAt(0).toUpperCase() + L.slice(1) + (t.unit ? ' ' + esc(t.unit) : '') : '<span class="na">Not set</span>';
  }
  function drawTags() {
    var R = X.doc(), q = $('tgQ').value.trim().toLowerCase(), z = $('tgZone').value, s = $('tgShow').value;
    var L = tags.filter(function (r) {
      var t = r.t, has = [t.ll, t.lo, t.hi, t.hh].some(function (v) { return v != null; });
      return (!z || r.zone === z) && (s === 'all' || (s === 'with' ? has : !has)) && (!q || shown([r.eq, t.short, t.desc, t.id].join(' ')).toLowerCase().indexOf(q) >= 0);
    });
    $('tgCount').textContent = plural(L.length, 'parameter', 'parameters');
    $('tgTable').tBodies[0].innerHTML = tagPager.cut(L).map(function (r) {
      var t = r.t, k = 'lim:' + t.id, name = shown(t.short || t.desc || t.id);
      return '<tr><td><b>' + esc(name) + '</b><small>' + esc(shown(t.id)) + '</small></td><td>' + esc(shown(r.eq)) + '</td><td data-l="E-mail when">' + limits(t) + '</td>' +
        '<td class="c" data-l="Send e-mail"><input type="checkbox" data-mute="' + esc(k) + '" aria-label="Send e-mail: ' + esc(name) + '"' + (R.mute && R.mute[k] ? '' : ' checked') + '></td>' +
        '<td data-l="E-mail again after"><span class="min"><input type="number" min="1" step="1" data-rep="' + esc(k) + '" aria-label="Minutes before the next e-mail: ' + esc(name) + '" value="' + esc(R.repeat && R.repeat[k] || '') + '" placeholder="' + esc(R.set.repeatMin) + '"> min</span></td></tr>';
    }).join('') || '<tr><td colspan="5" class="na">No parameter matches these filters.</td></tr>';
  }
  function tagsFirst() { tagPager.first(); drawTags(); }
  $('tgQ').addEventListener('input', tagsFirst);
  ['tgZone', 'tgShow'].forEach(function (id) { $(id).addEventListener('change', tagsFirst); });
  $('tgTable').addEventListener('change', function (e) {
    var R = X.doc(), d = e.target.dataset, v = Number(e.target.value);
    if (d.mute) { R.mute = R.mute || {}; if (e.target.checked) delete R.mute[d.mute]; else R.mute[d.mute] = 1; }
    if (d.rep) {
      R.repeat = R.repeat || {};
      if (v > 0) R.repeat[d.rep] = Math.max(1, Math.round(v)); else delete R.repeat[d.rep];
      e.target.value = R.repeat[d.rep] || '';
    }
    X.keep();
    done('Saved.');
  });

  // ---- Sent e-mails --------------------------------------------------------------------------------
  var mails = [];
  var sentPager = pager($('snPager'), drawSent);
  function time(t) { var d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  function drawSent() {
    $('snTable').tBodies[0].innerHTML = sentPager.cut(mails).map(function (o) {
      return '<tr><td class="nw">' + time(o.t) + '</td><td><button type="button" class="rec" data-m="' + mails.indexOf(o) + '">' + esc(o.subject || o.text || 'No subject') + '</button></td><td>' + esc(o.team || '') + '</td><td>' +
        (esc((o.to || []).join(', ')) || '<span class="st wait">No address</span>') + '</td><td>' + esc((o.status || '').replace(/^./, function (c) { return c.toUpperCase(); })) + '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="na">No e-mails sent yet.</td></tr>';
  }
  $('snTable').addEventListener('click', function (e) {
    var b = e.target.closest('[data-m]');
    if (!b) return;
    var o = mails[Number(b.dataset.m)];
    $('snT').textContent = o.subject || 'E-mail';
    $('snBody').innerHTML = '<dl><div><dt>Time</dt><dd>' + time(o.t) + '</dd></div><div><dt>Team</dt><dd>' + esc(o.team || 'None') + '</dd></div><div><dt>To</dt><dd>' + (esc((o.to || []).join(', ')) || 'No address') + '</dd></div></dl><p class="mt"></p>';
    $('snBody').querySelector('.mt').textContent = o.text || '';
    sideOpen($('snDlg'));
  });
  $('snClose').addEventListener('click', function () { $('snDlg').close(); });

  // ---- CCTV cameras --------------------------------------------------------------------------------
  var cam = -1;
  var camPager = pager($('cmPager'), drawCams);
  function live(c) { var s = String(c.stream || '').trim(); return Boolean(s && (/^https?:\/\//i.test(s) || (X.cctv().relay || {}).base)); }
  function drawCams() {
    var L = X.cctv().cams || [], Z = {};
    X.zones().forEach(function (z) { Z[z.id] = X.zname(z); });
    $('cmTable').tBodies[0].innerHTML = camPager.cut(L).map(function (c) {
      var i = L.indexOf(c), off = c.on === false;
      return '<tr><td><button type="button" class="rec" data-act="edit" data-i="' + i + '">' + esc(c.name || 'Camera') + '</button></td><td>' + (esc(Z[c.area] || '') || '<span class="st wait">No area chosen</span>') + '</td>' +
        '<td>' + (live(c) ? 'Live camera' : c.stream ? '<span class="st wait">Needs the camera server address</span>' : X.real ? '<span class="st wait">No stream yet</span>' : 'Demo clip') + '</td><td class="stc"><span class="st ' + (off ? 'mute' : '') + '">' + (off ? 'Off' : 'On') + '</span></td>' +
        '<td class="ac"><div>' + act('edit', 'edit', 'Edit', i, c.name) + act('active', off ? 'on' : 'off', off ? 'Turn on' : 'Turn off', i, c.name, off) + act('cancel', 'x', 'Delete', i, c.name) + '</div></td></tr>';
    }).join('') || '<tr><td colspan="5" class="na">No cameras yet.</td></tr>';
  }
  function openCam(i) {
    var c = X.cctv().cams[i] || { name: '', area: '', stream: '' };
    cam = i;
    A.check($('cmForm'), []);
    $('cmT').textContent = i < 0 ? 'Add camera' : 'Edit ' + c.name;
    $('cmName').value = c.name || '';
    $('cmArea').innerHTML = '<option value="">Choose an area</option>' + X.zones().map(function (z) { return '<option value="' + esc(z.id) + '">' + esc(X.zname(z)) + '</option>'; }).join('');
    $('cmArea').value = c.area || '';
    $('cmStream').value = c.stream || '';
    $('cmHint').hidden = X.real;
    sideOpen($('cmDlg'));
    $('cmName').focus();
  }
  $('cmAdd').addEventListener('click', function () { openCam(-1); });
  $('cmCancel').addEventListener('click', function () { $('cmDlg').close(); });
  $('cmForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var n = $('cmName').value.trim(), a = $('cmArea').value, C = X.cctv();
    if (!A.check(e.target, [!n && [$('cmName'), 'Enter the camera name'], !a && [$('cmArea'), 'Choose the process area']].filter(Boolean))) return;
    var c = C.cams[cam];
    if (!c) C.cams.push(c = { id: 'cam' + Date.now().toString(36), on: true, demo: C.cams.length % 3 + 1 });
    c.name = n; c.area = a; c.stream = $('cmStream').value.trim();
    X.save(); $('cmDlg').close(); drawCams(); done(n + ' saved.');
  });
  $('cmTable').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    var L = X.cctv().cams, i = Number(b.dataset.i), c = L[i];
    if (b.dataset.act === 'edit') { openCam(i); return; }
    if (b.dataset.act === 'active') {
      c.on = c.on === false; X.save(); drawCams(); done(c.name + (c.on ? ' is on.' : ' is off.'));
      var again = document.querySelector('#cmTable [data-act=active][data-i="' + i + '"]'); if (again) again.focus();
      return;
    }
    A.ask({ title: 'Delete ' + c.name + '?', text: 'The camera is removed from its process area.', yes: 'Delete camera', danger: true }).then(function (yes) {
      if (!yes) return;
      X.undo(); L.splice(L.indexOf(c), 1); X.save(); drawCams(); done(c.name + ' deleted.');
    });
  });
  $('cmLink').addEventListener('click', function () {
    var r = X.cctv().relay || {};
    A.check($('clForm'), []);
    $('clType').value = r.type === 'mediamtx' ? 'mediamtx' : 'go2rtc';
    $('clBase').value = r.base || '';
    $('clDlg').showModal();
  });
  $('clCancel').addEventListener('click', function () { $('clDlg').close(); });
  $('clForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('clBase').value.trim();
    if (!A.check(e.target, v && !/^https?:\/\//i.test(v) ? [[$('clBase'), 'Start with https:// or http://']] : [])) return;
    X.cctv().relay = { type: $('clType').value, base: v };
    X.save(); $('clDlg').close(); drawCams(); done('Camera server saved.');
  });

  // ---- pages ---------------------------------------------------------------------------------------
  function page(name, open, menu) {
    A.page(name, {
      menu: menu || 'alerts',
      open: function () {
        var sec = $('pg-' + name);
        sec.classList.add('wait');
        studio().then(function () { if (!sec.hidden) open(); sec.classList.remove('wait'); }).catch(function (x) { sec.classList.remove('wait'); A.flash(x.message, 'err'); });
      },
      close: function () { route = null; }
    });
  }
  page('teams', drawTeams);
  page('routes', openRoutes);
  page('tags', function () { readTags(); drawTags(); });
  page('sent', function () { mails = (X.eng().outbox || []).filter(function (o) { return o.ch === 'email'; }); drawSent(); });
  page('cameras', drawCams, 'plant');
})();
