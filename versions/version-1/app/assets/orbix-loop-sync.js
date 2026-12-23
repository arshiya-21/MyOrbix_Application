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
  var st = { loaded: false, quietUntil: 0, pushing: false, seq: 0, draftOn: null, pub: null, err: '', publishing: false };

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
      st.draftOn = r.savedOn;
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
  // a drawing not saved yet: the browser asks before the page is left (it is also kept in this browser)
  addEventListener('beforeunload', function (e) { if (C.canEdit && meta().unsynced) { e.preventDefault(); e.returnValue = ''; } });
  function flush() {
    if (st.pushing) return new Promise(function (r) { setTimeout(r, 300); }).then(flush);
    return meta().unsynced ? push() : Promise.resolve();
  }
  /* A change not saved when the page closes stays marked "unsynced" in this browser; it is back at the next open, to Save. */

  function publish() {
    if (st.publishing) return;
    st.publishing = true;
    flush().then(function () {
      if (st.err) throw new Error('The draft is not saved on the server yet: ' + st.err);
      return call('POST', API + '/publish', '{}');
    }).then(function (r) {
      st.pub = { version: r.version, on: new Date().toISOString() };
      toast('Published as version ' + r.version + '. Everyone on ' + lineName + ' now sees it.');
    }).catch(function (e) { toast(e.message); }).then(function () { st.publishing = false; });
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

  /* ---- open the line's loop ---- */
  function load() {
    hookButtons(); emptyCard();
    call('GET', API).then(function (j) {
      st.pub = j.published ? { version: j.published.version, on: j.published.on } : null;
      st.draftOn = j.draftSavedOn || null;
      var m = meta(), local = localStorage.getItem(LS);
      var keepLocal = C.canEdit && m.unsynced && local && (!st.draftOn || m.t > Date.parse(st.draftOn));
      var layout = C.canEdit ? ((j.draft && j.draft.layout) || (j.published && j.published.layout)) : (j.published && j.published.layout);
      st.loaded = true;
      if (keepLocal) { st.seq++; } // the unsaved drawing in this browser stays; the user presses Save
      else if (layout && apply(layout)) setMeta({ t: Date.now(), unsynced: false });
      // Nothing saved on the server: an empty loop, for every customer (MPM Demo too, since 22 Dec). The browser's
      // old copy is dropped so it cannot come back.
      else { blank(); try { localStorage.removeItem(LS); } catch (e) { /* storage blocked */ } setMeta({ t: Date.now(), unsynced: false }); }
      setMode(!C.canEdit || DOC.blocks.length ? 'monitor' : 'design', true); // as the Studio opens a saved loop
      emptyCard();
    }).catch(function (e) {
      st.loaded = true; st.err = e.message;
      toast('Could not open the loop from the server (' + e.message + '). Showing the copy kept in this browser.');
    });
  }
  if (document.readyState === 'complete') setTimeout(load, 0); else addEventListener('load', function () { setTimeout(load, 0); });
})();
