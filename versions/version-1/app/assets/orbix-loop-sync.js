/* MyOrbix 22 Dec · Loops per customer and foundry line, kept in the customer's database (/api/loops).
   Loaded at the end of studio.html. The Studio still saves its working copy in the browser (LS); this file:
   - opens the chosen line's loop from the server (draft for people who may edit, published version for everyone else);
   - sends the draft to the server only when Save is pressed (no autosave; leaving with unsaved changes asks first);
   - no bar of its own: the Studio's Save (and Ctrl+S) also saves on the server; its Publish also publishes
     the next version (saving first). Edit right only.
   Uses the Studio's own globals: LS, DOC, REG, EQ, cleanLoop, registerDocCustom, ensureVal, seedHist, changed, fit,
   blankDoc, snap, setMode, toast. Does nothing outside MyOrbix (no window.ORBIX_STUDIO or no line). */
(function () {
  'use strict';
  var C = window.ORBIX_STUDIO;
  if (!C || !C.customer || !C.line || typeof LS !== 'string') return;

  var QUIET_MS = 1500;
  var q = new URLSearchParams(location.search);
  var proc = (q.get('process') || 'sand').toLowerCase();
  var loopTitle = proc === 'sand' ? 'Sand Loop' : (q.get('pname') || proc) + ' loop';
  var lineName = (C.lines.filter(function (l) { return l.pkey === C.line; })[0] || {}).name || 'this line';
  var API = '/api/loops/' + C.line + '/' + encodeURIComponent(proc);
  var META = LS + '#meta';
  var st = { loaded: false, quietUntil: 0, pushing: false, seq: 0, draftOn: null, pub: null, err: '', publishing: false, changed: false };

  function meta() { try { return JSON.parse(localStorage.getItem(META) || 'null') || {}; } catch (e) { return {}; } }
  function setMeta(o) { try { localStorage.setItem(META, JSON.stringify(o)); } catch (e) { /* storage full: the server copy still counts */ } }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso), today = new Date().toDateString() === d.toDateString();
    return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function call(method, url, body) {
    return fetch(url, { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (b) {
          if (r.status === 401) { try { (window.top || window).location.href = (function(){try{sessionStorage.setItem('orbix_out','1')}catch(e){}return '/home'})(); } catch (e) { /* cross-frame */ } }
          if (!r.ok) throw new Error(b.error || 'The server did not answer. Try again.');
          return b;
        });
      });
  }

  /* ---- put a loop on the canvas (same checks as File > Open) ---- */
  function apply(layout) {
    var o = typeof layout === 'string' ? JSON.parse(layout) : layout;
    if (!o || !o.DOC || cleanLoop(o)) return false;
    registerDocCustom(o.DOC);
    if (o.DOC.blocks.some(function (b) { return !EQ[b.type]; })) return false;
    st.quietUntil = Date.now() + QUIET_MS;
    DOC = o.DOC; REG = o.REG;
    for (var id in REG) ensureVal(id);
    seedHist();
    changed();
    requestAnimationFrame(function () { try { fit(); } catch (e) { /* canvas not ready */ } });
    return true;
  }
  function blank() {
    st.quietUntil = Date.now() + QUIET_MS;
    DOC = blankDoc(); DOC.name = proc === 'sand' ? 'Digital Sand Loop' : loopTitle; REG = {};
    seedHist();
    changed();
  }
  function emptyCard() {
    var e = document.getElementById('fsEmpty'); if (!e) return;
    var h = e.querySelector('h2'), p = e.querySelector('p'), a = e.querySelector('.fse-acts');
    if (a) a.style.display = 'none';
    if (C.canEdit) { if (h) h.textContent = 'Build the ' + loopTitle + ' for ' + lineName; }
    else {
      if (h) h.textContent = 'Not published yet';
      if (p) p.textContent = 'The ' + loopTitle + ' of ' + lineName + ' has not been published. Your company admin publishes it when it is ready.';
    }
  }

  /* ---- Save: the draft goes to the server only when the user presses Save (no autosave) ---- */
  function push() {
    if (st.pushing) return Promise.resolve();
    var seq = st.seq, body;
    try { body = '{"layout":' + snap() + '}'; } catch (e) { return Promise.resolve(); }
    st.pushing = true; st.err = '';
    return call('POST', API + '/draft', body).then(function (r) {
      st.draftOn = r.savedOn; st.changed = r.changed !== false;
      if (seq === st.seq) setMeta({ t: Date.now(), unsynced: false });
    }).catch(function (e) { st.err = e.message; }).then(function () { st.pushing = false; });
  }
  window.ORBIX_LOOP_SAVED = function () {
    if (!C.canEdit || !st.loaded || Date.now() < st.quietUntil) return;
    st.seq++;
    setMeta({ t: Date.now(), unsynced: true });
  };
  function save() {
    if (st.pushing || st.publishing) return;
    push().then(function () { if (!st.err) toast('Saved.'); else toast('Not saved: ' + st.err); });
  }
  /* 24 Dec: the Administration pages (teams, e-mails, tag alerts, cameras) save the draft here, and wait for the answer */
  window.ORBIX_LOOP_READY = function () { return st.loaded; };
  window.ORBIX_LOOP_PUSH = function () {
    if (!C.canEdit) return Promise.reject(new Error('You can only view this loop.'));
    if (st.pushing || st.publishing) return new Promise(function (r) { setTimeout(r, 300); }).then(window.ORBIX_LOOP_PUSH);
    return push().then(function () { if (st.err) throw new Error(st.err); });
  };
  // no "Changes you made may not be saved" prompt: a drawing not saved yet is kept in this browser and is back after a refresh
  function flush() {
    if (st.pushing) return new Promise(function (r) { setTimeout(r, 300); }).then(flush);
    return meta().unsynced ? push() : Promise.resolve();
  }
  /* A change not saved when the page closes stays marked "unsynced" in this browser; it is back at the next open, to Save. */

  // Publish view also publishes, after asking what changed; with nothing new it just shows the view (24 Dec)
  function publish() {
    if (st.publishing) return;
    st.publishing = true;
    flush().then(function () {
      if (st.err) throw new Error('The draft is not saved on the server yet: ' + st.err);
      if (!st.changed) return null;
      return askNote().then(function (a) { return a ? call('POST', API + '/publish', JSON.stringify({ note: a.note })) : null; });
    }).then(function (r) {
      if (!r) return;
      st.pub = { version: r.version, on: new Date().toISOString() }; st.changed = false; paintHistBtn();
      toast('Published as version ' + r.version + (r.equipment != null ? ' (' + r.equipment + ' equipment, ' + r.streams + ' streams, ' + r.tags + ' tags)' : '') + '. Everyone on ' + lineName + ' now sees it.');
    }).catch(function (e) { toast(e.message); }).then(function () { st.publishing = false; });
  }

  /* ---- people without the edit right: only the published view (23 Dec) ----
     They open straight into Publish view and cannot leave it (no Exit; Esc and leaving full screen do nothing).
     The side bar button (#oxHd, added by the MyOrbix shell) still shows the side bar with the pages their role allows. */
  var VIEW_ONLY = !!window.ORBIX_VIEW_ONLY;
  function lockPublished() {
    if (!VIEW_ONLY || typeof setPresent !== 'function') return;
    document.body.classList.add('ox-viewonly');
    if (!(typeof PRESENT !== 'undefined' && PRESENT)) try { setPresent(true); } catch (e) { /* the Studio is not ready */ }
    document.body.classList.add('ox-ready');
  }
  if (VIEW_ONLY && typeof window.setPresent === 'function') {
    document.head.insertAdjacentHTML('beforeend', '<style>body.ox-viewonly #pExit,body.ox-viewonly #pExit2,body.ox-viewonly .pexit{display:none!important}' +
      'html.ox-viewonly-wait body:not(.ox-ready){visibility:hidden}</style>');
    document.documentElement.classList.add('ox-viewonly-wait'); // no flash of the editor before the published view opens
    var studioSetPresent = window.setPresent;
    window.setPresent = function (on) { if (!on && VIEW_ONLY) return; return studioSetPresent.apply(this, arguments); };
    setTimeout(lockPublished, 8000); // whatever happens with the server, never leave the page hidden
  }

  /* ---- the Studio's own buttons: Save (and Ctrl+S) also saves on the server; Publish also publishes ---- */
  function hookButtons() {
    if (!C.canEdit) return;
    var sv = document.getElementById('bSave');
    if (sv) sv.addEventListener('click', function () { setTimeout(save, 0); });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 's' || e.key === 'S')) setTimeout(save, 0);
    });
    var pb = document.getElementById('bPresent');
    if (pb) pb.addEventListener('click', function () { publish(); });
  }

  /* ---- version history (24 Dec, as Grafana's dashboard versions) ----
     The History chip beside the loop name shows the live version. Its dialog lists the kept versions (the last 10):
     when, who, what changed (the note given at Publish) and the counts; two can be compared; any older one can be
     restored, which publishes it again as a NEW version, so nothing is lost. Edit right only. */
  var CSS_VH = '.ox-hist{display:inline-flex;align-items:center;gap:5px;height:26px;margin-left:8px;padding:0 9px;border:1px solid #D0D5DD;border-radius:999px;background:#fff;color:#344054;font:600 12px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}' +
    '.ox-hist:hover{border-color:#98A2B3;background:#F9FAFB}.ox-hist svg{width:13px;height:13px}' +
    '.ox-vh{position:fixed;inset:0;z-index:2147483000;background:rgba(16,24,40,.45);display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px;font:14px Inter,system-ui,sans-serif;color:#101828}' +
    '.ox-vh-box{background:#fff;border-radius:12px;box-shadow:0 24px 48px -12px rgba(16,24,40,.35);width:min(980px,100%);max-height:88vh;display:flex;flex-direction:column;overflow:hidden}' +
    '.ox-vh-box.sm{width:min(520px,100%)}' +
    '.ox-vh-hd{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid #EAECF0}.ox-vh-hd h3{margin:0;font-size:16px;flex:1}.ox-vh-hd small{color:#667085;font-weight:400;margin-left:6px}' +
    '.ox-vh-x{border:0;background:none;font-size:18px;color:#667085;cursor:pointer;padding:4px 8px;border-radius:6px}.ox-vh-x:hover{background:#F2F4F7}' +
    '.ox-vh-bd{padding:16px 20px;overflow:auto}.ox-vh-ft{display:flex;align-items:center;gap:10px;padding:12px 20px;border-top:1px solid #EAECF0;background:#FCFCFD}.ox-vh-ft .sp{flex:1;color:#667085;font-size:12.5px}' +
    '.ox-vh table{width:100%;border-collapse:collapse}.ox-vh th{text-align:left;font-size:11.5px;letter-spacing:.04em;text-transform:uppercase;color:#667085;font-weight:600;padding:8px 10px;border-bottom:1px solid #EAECF0;background:#F9FAFB}' +
    '.ox-vh td{padding:10px;border-bottom:1px solid #F2F4F7;vertical-align:top}.ox-vh td.n{white-space:nowrap;font-weight:600}.ox-vh td.c{white-space:nowrap;color:#475467;font-size:12.5px}.ox-vh td.note{color:#344054;max-width:340px}.ox-vh td.note i{color:#98A2B3}' +
    '.ox-vh .live{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:#ECFDF3;color:#067647;font-size:11px;font-weight:700}' +
    '.ox-vh-btn{height:32px;padding:0 13px;border:1px solid #D0D5DD;border-radius:8px;background:#fff;color:#344054;font:600 13px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}' +
    '.ox-vh-btn:hover{background:#F9FAFB}.ox-vh-btn.pri{background:#1570EF;border-color:#1570EF;color:#fff}.ox-vh-btn.pri:hover{background:#175CD3}.ox-vh-btn:disabled{opacity:.5;cursor:default}' +
    '.ox-vh textarea{width:100%;box-sizing:border-box;min-height:84px;padding:9px 11px;border:1px solid #D0D5DD;border-radius:8px;font:inherit;resize:vertical}.ox-vh textarea:focus{outline:2px solid #84ADFF;border-color:#1570EF}' +
    '.ox-vh .lab{display:block;font-weight:600;margin:0 0 6px}.ox-vh .hint{color:#667085;font-size:12.5px;margin:8px 0 0}.ox-vh .err{color:#B42318;margin:10px 0 0}' +
    '.ox-vh .df h4{margin:16px 0 6px;font-size:13.5px}.ox-vh .df h4:first-child{margin-top:0}.ox-vh .df ul{margin:0;padding-left:18px}.ox-vh .df li{margin:2px 0}' +
    '.ox-vh .df .a{color:#067647}.ox-vh .df .r{color:#B42318}.ox-vh .df .m{color:#B54708}.ox-vh .df .none{color:#667085}';
  var histBtn = null, vhEl = null, vhOnClose = null;

  function closeVh() { var f = vhOnClose; vhOnClose = null; if (vhEl) { vhEl.remove(); vhEl = null; } document.removeEventListener('keydown', vhKey, true); if (f) f(); }
  function vhKey(e) { if (e.key === 'Escape' && vhEl) { e.stopPropagation(); e.preventDefault(); closeVh(); } }
  function overlay(html, small, onClose) {
    closeVh();
    vhOnClose = onClose || null;
    vhEl = document.createElement('div'); vhEl.className = 'ox-vh'; vhEl.setAttribute('role', 'dialog'); vhEl.setAttribute('aria-modal', 'true');
    vhEl.innerHTML = '<div class="ox-vh-box' + (small ? ' sm' : '') + '">' + html + '</div>';
    vhEl.addEventListener('pointerdown', function (e) { if (e.target === vhEl) closeVh(); });
    document.body.appendChild(vhEl);
    document.addEventListener('keydown', vhKey, true);
    var x = vhEl.querySelector('.ox-vh-x'); if (x) x.onclick = closeVh;
    return vhEl;
  }
  function paintHistBtn() {
    if (!histBtn) return;
    histBtn.lastChild.textContent = st.pub ? 'v' + st.pub.version + ' · History' : 'History';
    histBtn.title = st.pub ? 'Live: version ' + st.pub.version + (st.pub.on ? ', published ' + when(st.pub.on) : '') + '. Open the version history.' : 'Version history';
  }
  function addHistBtn() {
    if (!C.canEdit || histBtn) return;
    var name = document.getElementById('docName'); if (!name) return;
    document.head.insertAdjacentHTML('beforeend', '<style id="ox-vh-css">' + CSS_VH + '</style>');
    histBtn = document.createElement('button'); histBtn.type = 'button'; histBtn.className = 'ox-hist';
    histBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg><span></span>';
    histBtn.addEventListener('click', openHistory);
    name.parentNode.insertBefore(histBtn, name.nextSibling);
    paintHistBtn();
  }

  function openHistory() {
    var el = overlay('<div class="ox-vh-hd"><h3>Version history<small>' + esc(lineName) + ' · ' + esc(loopTitle) + '</small></h3><button class="ox-vh-x" type="button" aria-label="Close">✕</button></div>' +
      '<div class="ox-vh-bd"><p class="hint" style="margin:0">Loading…</p></div>' +
      '<div class="ox-vh-ft"><span class="sp"></span><button class="ox-vh-btn" type="button" data-cmp disabled>Compare selected</button></div>');
    call('GET', API + '/versions').then(function (j) {
      if (vhEl !== el) return;
      var vs = j.versions;
      el.querySelector('.sp').textContent = 'Keeps the last ' + j.keep + ' versions. Restoring publishes that version again as a new version, so nothing is lost. Tick two to compare.';
      if (!vs.length) { el.querySelector('.ox-vh-bd').innerHTML = '<p class="hint" style="margin:0">Nothing published yet. Publish the loop to start its history.</p>'; return; }
      el.querySelector('.ox-vh-bd').innerHTML = '<table><thead><tr><th></th><th>Version</th><th>Published</th><th>By</th><th>What changed</th><th>Equipment · streams · tags</th><th></th></tr></thead><tbody>' +
        vs.map(function (v) {
          return '<tr><td><input type="checkbox" data-v="' + v.version + '" aria-label="Select version ' + v.version + '"></td>' +
            '<td class="n">v' + v.version + (v.live ? '<span class="live">Live</span>' : '') + '</td>' +
            '<td class="c">' + esc(when(v.on)) + '</td><td class="c">' + esc(v.by || '—') + '</td>' +
            '<td class="note">' + (v.note ? esc(v.note) : '<i>No note</i>') + '</td>' +
            '<td class="c">' + v.equipment + ' · ' + v.streams + ' · ' + v.tags + '</td>' +
            '<td>' + (v.live ? '' : '<button class="ox-vh-btn" type="button" data-restore="' + v.version + '">Restore</button>') + '</td></tr>';
        }).join('') + '</tbody></table>';
      var cmp = el.querySelector('[data-cmp]');
      function picked() { return [].map.call(el.querySelectorAll('input[data-v]:checked'), function (i) { return Number(i.dataset.v); }); }
      el.querySelectorAll('input[data-v]').forEach(function (i) {
        i.addEventListener('change', function () {
          var p = picked();
          if (p.length > 2) { i.checked = false; p = picked(); }
          cmp.disabled = p.length !== 2;
        });
      });
      cmp.onclick = function () { var p = picked().sort(function (a, b) { return a - b; }); compare(p[0], p[1]); };
      el.querySelectorAll('[data-restore]').forEach(function (b) { b.onclick = function () { askRestore(Number(b.dataset.restore), vs); }; });
    }).catch(function (e) { if (vhEl === el) el.querySelector('.ox-vh-bd').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  /* ---- compare two versions: what was added, removed or changed (as Grafana's diff summary) ---- */
  function blockName(b) { return (b.name || (EQ[b.type] && EQ[b.type].n) || b.type || b.id) + ' (' + b.id + ')'; }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  var SECTION = { cps: 'Process checks', maint: 'Maintenance settings', tk: 'Alert tickets settings', dmap: 'Data mapping', sources: 'Data sources',
    mon: 'Monitor panel', qrcat: 'QR categories', eng: 'Engine settings', zoneMap: 'Zones', reports: 'Reports', route: 'Routes', publishView: 'Published view',
    page: 'Page', look: 'Look', mbCfg: 'Mass balance', shiftCfg: 'Shifts', alarmSound: 'Alarm sound', mstat: 'Machine status', booking: 'Bookings', plant: 'Plant', custom: 'Custom equipment' };
  function diff(A, B) {
    var out = [];
    function list(title, items, cls) { if (items.length) out.push('<h4>' + title + ' (' + items.length + ')</h4><ul>' + items.slice(0, 60).map(function (t) { return '<li class="' + cls + '">' + esc(t) + '</li>'; }).join('') + (items.length > 60 ? '<li class="none">… and ' + (items.length - 60) + ' more</li>' : '') + '</ul>'); }
    var a = A.DOC, b = B.DOC;
    if ((a.name || '') !== (b.name || '')) list('Name', ['"' + (a.name || '') + '" → "' + (b.name || '') + '"'], 'm');
    var ab = {}, bb = {}; (a.blocks || []).forEach(function (x) { ab[x.id] = x; }); (b.blocks || []).forEach(function (x) { bb[x.id] = x; });
    var added = [], removed = [], moved = [], changed = [];
    Object.keys(bb).forEach(function (id) {
      var x = ab[id], y = bb[id];
      if (!x) { added.push(blockName(y)); return; }
      var parts = [];
      if (!same(x.props, y.props)) parts.push('settings');
      if (!same(x.tags, y.tags)) parts.push('tags');
      if (!same(x.rules, y.rules)) parts.push('rules');
      if (x.name !== y.name || x.type !== y.type) parts.push('name');
      if (parts.length) changed.push(blockName(y) + ': ' + parts.join(', '));
      else if (x.x !== y.x || x.y !== y.y || x.w !== y.w || x.h !== y.h || x.rot !== y.rot || x.flip !== y.flip) moved.push(blockName(y));
    });
    Object.keys(ab).forEach(function (id) { if (!bb[id]) removed.push(blockName(ab[id])); });
    list('Equipment added', added, 'a'); list('Equipment removed', removed, 'r'); list('Equipment changed', changed, 'm'); list('Equipment moved or resized', moved, 'm');
    var as = {}, bs = {}; (a.streams || []).forEach(function (x) { as[x.id] = x; }); (b.streams || []).forEach(function (x) { bs[x.id] = x; });
    var sAdd = [], sRem = [], sChg = [];
    Object.keys(bs).forEach(function (id) { if (!as[id]) sAdd.push(bs[id].name || id); else if (!same(as[id], bs[id])) sChg.push(bs[id].name || id); });
    Object.keys(as).forEach(function (id) { if (!bs[id]) sRem.push(as[id].name || id); });
    list('Streams added', sAdd, 'a'); list('Streams removed', sRem, 'r'); list('Streams changed', sChg, 'm');
    var ra = A.REG || {}, rb = B.REG || {}, tAdd = [], tRem = [], tChg = [];
    Object.keys(rb).forEach(function (k) { if (!ra[k]) tAdd.push(k); else if (!same(ra[k], rb[k])) tChg.push(k + (rb[k].desc ? ' · ' + rb[k].desc : '')); });
    Object.keys(ra).forEach(function (k) { if (!rb[k]) tRem.push(k); });
    list('Tags added', tAdd, 'a'); list('Tags removed', tRem, 'r'); list('Tags changed (limits, unit, source…)', tChg, 'm');
    var other = Object.keys(Object.assign({}, a, b)).filter(function (k) { return ['name', 'blocks', 'streams', 'seq'].indexOf(k) < 0 && !same(a[k], b[k]); })
      .map(function (k) { return SECTION[k] || k; });
    list('Other settings changed', other, 'm');
    return out.length ? out.join('') : '<p class="none">No differences.</p>';
  }
  function compare(from, to) {
    var el = overlay('<div class="ox-vh-hd"><h3>Compare v' + from + ' → v' + to + '<small>what changed from the older to the newer version</small></h3><button class="ox-vh-x" type="button" aria-label="Close">✕</button></div>' +
      '<div class="ox-vh-bd df"><p class="hint" style="margin:0">Loading both versions…</p></div>' +
      '<div class="ox-vh-ft"><span class="sp"></span><button class="ox-vh-btn" type="button" data-back>Back to history</button></div>');
    el.querySelector('[data-back]').onclick = openHistory;
    Promise.all([call('GET', API + '/versions/' + from), call('GET', API + '/versions/' + to)]).then(function (r) {
      if (vhEl !== el) return;
      el.querySelector('.ox-vh-bd').innerHTML = diff(JSON.parse(r[0].layout), JSON.parse(r[1].layout));
    }).catch(function (e) { if (vhEl === el) el.querySelector('.ox-vh-bd').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
  }

  /* ---- restore: version n is published again as a new version and becomes the working drawing ---- */
  function askRestore(n, vs) {
    var live = vs.filter(function (v) { return v.live; })[0], next = (vs[0] ? vs[0].version : 0) + 1;
    var unsaved = meta().unsynced || st.changed;
    var el = overlay('<div class="ox-vh-hd"><h3>Restore version ' + n + '?</h3><button class="ox-vh-x" type="button" aria-label="Close">✕</button></div>' +
      '<div class="ox-vh-bd"><p style="margin:0">Version ' + n + ' is published again as <b>version ' + next + '</b>, and everyone on ' + esc(lineName) + ' sees it.' +
      (live ? ' Version ' + live.version + ' stays in the history.' : '') + '</p>' +
      (unsaved ? '<p class="err">Your drawing has changes that are not published. They are replaced by version ' + n + '.</p>' : '') + '<p class="err" data-err hidden></p></div>' +
      '<div class="ox-vh-ft"><span class="sp"></span><button class="ox-vh-btn" type="button" data-no>Cancel</button><button class="ox-vh-btn pri" type="button" data-yes>Restore version ' + n + '</button></div>', true);
    el.querySelector('[data-no]').onclick = openHistory;
    var yes = el.querySelector('[data-yes]');
    yes.onclick = function () {
      yes.disabled = true; yes.textContent = 'Restoring…';
      call('POST', API + '/versions/' + n + '/restore', '{}').then(function (r) {
        return call('GET', API).then(function (j) {
          var layout = j.draft && j.draft.layout;
          if (layout && apply(layout)) setMeta({ t: Date.now(), unsynced: false });
          st.pub = j.published ? { version: j.published.version, on: j.published.on } : st.pub;
          st.changed = false; st.draftOn = j.draftSavedOn || st.draftOn;
          paintHistBtn(); closeVh();
          toast('Version ' + n + ' restored as version ' + r.version + '. Everyone on ' + lineName + ' now sees it.');
        });
      }).catch(function (e) {
        var x = el.querySelector('[data-err]'); x.hidden = false; x.textContent = e.message;
        yes.disabled = false; yes.textContent = 'Restore version ' + n;
      });
    };
  }

  /* ---- Publish asks what changed (as Grafana's save message); nothing new to publish = no question ---- */
  function askNote() {
    return new Promise(function (resolve) {
      var done = false;
      var next = st.pub ? st.pub.version + 1 : 1;
      var el = overlay('<div class="ox-vh-hd"><h3>Publish version ' + next + '</h3><button class="ox-vh-x" type="button" aria-label="Close">✕</button></div>' +
        '<div class="ox-vh-bd"><label class="lab" for="oxVhNote">What changed? <span style="font-weight:400;color:#667085">(optional)</span></label>' +
        '<textarea id="oxVhNote" maxlength="500" placeholder="e.g. Added Muller 2 water tags; new limits for compactability"></textarea>' +
        '<p class="hint">Everyone on ' + esc(lineName) + ' sees this version. The history keeps the last 10.</p></div>' +
        '<div class="ox-vh-ft"><span class="sp"></span><button class="ox-vh-btn" type="button" data-no>Not now</button><button class="ox-vh-btn pri" type="button" data-yes>Publish</button></div>', true,
        function () { if (!done) { done = true; resolve(null); } }); // Esc, ✕ or a click outside = Not now
      function finish(v) { if (done) return; done = true; resolve(v); closeVh(); }
      el.querySelector('[data-no]').onclick = function () { finish(null); };
      el.querySelector('[data-yes]').onclick = function () { finish({ note: el.querySelector('textarea').value }); };
      el.querySelector('textarea').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) finish({ note: e.target.value }); });
      setTimeout(function () { el.querySelector('textarea').focus(); }, 30);
    });
  }

  /* ---- open the line's loop ---- */
  /* 24 Dec: the loop is asked for as soon as this file runs, while the rest of the Studio page is still loading, instead of
     only after the page has loaded; it is still put on the canvas at load, as before. Saves one server round trip. */
  var early = call('GET', API);
  early.catch(function () { /* handled in load() */ });
  function load() {
    hookButtons(); emptyCard();
    var got = early || call('GET', API); early = null;
    got.then(function (j) {
      st.pub = j.published ? { version: j.published.version, on: j.published.on } : null;
      st.draftOn = j.draftSavedOn || null; st.changed = !!j.draftChanged;
      var m = meta(), local = localStorage.getItem(LS);
      var keepLocal = C.canEdit && m.unsynced && local && (!st.draftOn || m.t > Date.parse(st.draftOn));
      var layout = C.canEdit ? ((j.draft && j.draft.layout) || (j.published && j.published.layout)) : (j.published && j.published.layout);
      st.loaded = true;
      if (keepLocal) { st.seq++; st.changed = true; } // the unsaved drawing in this browser stays; the user presses Save
      else if (layout && apply(layout)) setMeta({ t: Date.now(), unsynced: false });
      // Nothing saved on the server: an empty loop, for every customer (MPM Demo too, since 22 Dec). The browser's
      // old copy is dropped so it cannot come back.
      else { blank(); try { localStorage.removeItem(LS); } catch (e) { /* storage blocked */ } setMeta({ t: Date.now(), unsynced: false }); }
      setMode(!C.canEdit || DOC.blocks.length ? 'monitor' : 'design', true); // as the Studio opens a saved loop
      emptyCard();
      addHistBtn();
      lockPublished();
    }).catch(function (e) {
      st.loaded = true; st.err = e.message;
      lockPublished();
      toast('Could not open the loop from the server (' + e.message + '). Showing the copy kept in this browser.');
    });
  }
  if (document.readyState === 'complete') setTimeout(load, 0); else addEventListener('load', function () { setTimeout(load, 0); });
})();
