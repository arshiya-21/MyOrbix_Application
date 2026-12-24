/* MyOrbix 24 Dec: the equipment library is managed by the super admin (Others › Equipment), for every customer.

   In a customer's Studio:
     - "New equipment", its import / export and "Edit equipment" are gone (only the super admin makes equipment);
       Templates stays, as the one button of that row;
     - the library shows the items the super admin allows for this loop's process and for the processes the customer
       runs (GET /api/equipment-library?process=), plus the equipment the super admin made.
     Items already on a drawing always keep working: only the library list is filtered.

   In the super admin's equipment designer (studio.html?eqeditor=new|<key>[&base=<built-in type>], opened from the
   console with window.ORBIX_EQ_EDITOR set by /api/studio-context.js), the Studio's own designer saves to the central
   library (POST /mosa/api/equipment/custom) instead of this browser, and tells the console (postMessage). */
(function () {
  'use strict';
  var C = window.ORBIX_STUDIO;
  var EDITOR = window.ORBIX_EQ_EDITOR === true;
  if (!(C && C.customer) && !EDITOR) return;
  var css = document.createElement('style');
  document.head.appendChild(css);
  function note(text) { try { if (typeof toast === 'function') toast(text); } catch (e) {} }

  if (!EDITOR) {
    css.textContent =
      '#bNewEq,#bLibIO{display:none!important}' +
      '#lib .pedit[data-edit]{display:none!important}' +
      '#bTplLib.ox-tpl{flex:1 1 auto!important;width:auto!important;min-width:0;justify-content:center;gap:8px;padding:0 14px!important;' +
      'font-weight:600;font-size:13.5px;white-space:nowrap}' +
      '#bTplLib.ox-tpl svg{flex:none}';
    var MSG = 'Equipment is added to your library by MyOrbix. Ask MPM for a new item.';
    var arrange = function () {
      var t = document.getElementById('bTplLib');
      if (t && !t.classList.contains('ox-tpl')) {
        t.classList.add('ox-tpl');
        var label = document.createElement('span'); label.textContent = 'Templates'; t.appendChild(label);
        t.title = 'Templates: place a saved group of equipment again';
      }
      var sel = document.getElementById('selFile');
      if (sel) [].forEach.call(sel.querySelectorAll('option[value="neweq"],option[value="libio"]'), function (o) { o.remove(); });
    };
    arrange();
    document.addEventListener('DOMContentLoaded', arrange);
    window.openDesigner = function () { note(MSG); };
    window.libIOForm = function () { note(MSG); };

    // the counts under the search box follow the filtered library
    var baseRender = window.renderLib;
    if (typeof baseRender === 'function') {
      window.renderLib = function () {
        var out = baseRender.apply(this, arguments);
        try {
          var n = Object.keys(EQ).filter(function (k) { return EQ[k].cat >= 0 && !EQ[k].nolib; }).length;
          var q = document.getElementById('libQ'); if (q) q.placeholder = 'Search ' + n + ' items';
          var f = document.getElementById('libFootN'); if (f) f.textContent = n + ' SVG items · animated';
          var empty = document.querySelector('#lib > .note');
          if (empty && /New equipment/.test(empty.textContent)) empty.textContent = 'No match. Try “tank”, “DISA”, “pump”.';
        } catch (e) {}
        return out;
      };
    }

    var proc = (new URLSearchParams(location.search).get('process') || 'sand').toLowerCase();
    fetch('/api/equipment-library?process=' + encodeURIComponent(proc), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (b) {
        if (!b) return;
        (b.custom || []).forEach(function (d) {
          if (!d || !d.id) return;
          var def = JSON.parse(JSON.stringify(d)); def.builtin = 1; // a library item here, not the customer's own
          try {
            if (typeof GENLIB !== 'undefined' && !GENLIB.some(function (x) { return x.id === def.id; })) GENLIB.push(def);
            regCustom(def);
          } catch (e) {}
        });
        var hide = {}; (b.hidden || []).forEach(function (k) { hide[k] = 1; });
        Object.keys(EQ).forEach(function (k) { if (hide[k]) EQ[k].nolib = true; });
        if (typeof window.renderLib === 'function') window.renderLib();
      })
      .catch(function () { /* library stays as it is */ });
    return;
  }

  // ---- super admin: the equipment designer, saving to the central library ----------------------------------------
  /* 24 Dec (2): the designer is a page of the console (Others › Equipment › New equipment), not a popup: the frame sits
     in the page and grows with the designer, so only the designer box shows, laid out like a page (no dimmed backdrop,
     no ✕). The console loads this frame ahead (studio.html?eqeditor=idle) and sends {ox:'eq-open', key, base, replace}
     when "+ New equipment", Edit or Make a copy is clicked, so the page shows at once. */
  css.textContent = 'html,body{background:transparent!important;color-scheme:light!important;overflow:hidden!important;height:auto!important;min-height:0!important}' +
    'body *{visibility:hidden!important}' +
    '#modal,#modal *{visibility:visible!important}' +
    '#modal{position:absolute!important;left:0!important;right:0!important;top:0!important;bottom:auto!important;margin:0!important;' +
    'display:none;background:transparent!important;backdrop-filter:none!important;padding:0!important;z-index:60}' +
    '#modal.on{display:block!important}' +
    '#mbox{width:auto!important;max-width:none!important;max-height:none!important;overflow:visible!important;margin:0!important;' +
    'border:1px solid #e4e7ec;border-radius:12px!important;box-shadow:none!important;padding:18px 20px!important}' +
    '#mbox .mclose,#dzPlace,#dzDel{display:none!important}';
  // Ctrl+O / Ctrl+S of the Studio do nothing here (the designer has its own Save); Esc does not leave the page
  // (on window, so this runs before the Studio's own Esc handler, which is on the document)
  window.addEventListener('keydown', function (e) {
    if (((e.ctrlKey || e.metaKey) && /^[os]$/i.test(e.key)) || e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // a click beside the designer box does not close it (it is a page, not a popup)
  window.addEventListener('pointerdown', function (e) { if (e.target && e.target.id === 'modal') e.stopImmediatePropagation(); }, true);
  var q = new URLSearchParams(location.search);
  var key = q.get('eqeditor') || 'new';
  var base = q.get('base');
  var replaces = q.get('replace'); // 24 Dec: Edit of a built-in item: the saved drawing takes its place in the library
  var tell = function (msg) { try { parent.postMessage(msg, location.origin); } catch (e) {} };
  try { CUSTLIB.length = 0; } catch (e) {} // this browser's own items are not part of the MyOrbix library
  // the Studio's short notes (e.g. "Port IDs must be unique") show on the console page, where they can be seen
  var saving = false;
  try { window.toast = function (m) { if (started && !saving) tell({ ox: 'eq-note', text: String(m == null ? '' : m) }); }; } catch (e) {}

  function post(def, svg) {
    fetch('/mosa/api/equipment/custom', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(replaces ? { definition: def, svg: svg, replaces: replaces } : { definition: def, svg: svg })
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, b: b }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error(x.b.error || 'The equipment was not saved.');
        saving = false;
        tell({ ox: 'eq-saved', key: def.id, name: def.n || def.id, added: !!x.b.added, replaced: x.b.replaced || null });
      })
      .catch(function (e) {
        // not saved: the designer comes back with the drawing as it was, and the reason shows on the page
        saving = false;
        try { dzRender(); } catch (er) {}
        tell({ ox: 'eq-note', text: e.message, error: true });
      });
  }
  // the designer's Save calls saveCustLib() and then regCustom(): send the drawing once it is registered
  window.saveCustLib = function () {
    saving = true; // the designer closes its box right after this: the console waits for the answer (eq-saved)
    var def = JSON.parse(JSON.stringify(DZ));
    setTimeout(function () {
      var svg = '';
      try { svg = palIcon(def.id); } catch (e) {}
      post(def, svg);
    }, 0);
  };
  var baseClose = window.closeModal;
  window.closeModal = function () { var out = baseClose.apply(this, arguments); if (!saving) tell({ ox: 'eq-closed' }); return out; };

  // the frame is as tall as the designer, so the console page scrolls (not a box inside it)
  var lastH = 0;
  function sendHeight() {
    var m = document.getElementById('mbox'); if (!m) return;
    var h = Math.ceil(m.getBoundingClientRect().height) + 2;
    if (h > 40 && Math.abs(h - lastH) > 1) { lastH = h; tell({ ox: 'eq-height', h: h }); }
  }
  try { new ResizeObserver(sendHeight).observe(document.getElementById('mbox')); } catch (e) { setInterval(sendHeight, 500); }

  var started = false;
  function start() {
    if (started) return; started = true;
    if (key !== 'new') {
      fetch('/mosa/api/equipment/item/' + encodeURIComponent(key) + '/definition', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (b) {
          if (!b.definition) throw new Error(b.error || 'That equipment cannot be edited here.');
          var def = b.definition; def.builtin = 0;
          CUSTLIB.push(def); regCustom(def); openDesigner(def.id);
          tell({ ox: 'eq-ready' }); sendHeight();
        })
        .catch(function (e) { tell({ ox: 'eq-error', error: e.message }); });
      return;
    }
    openDesigner(base && EQ[base] ? base : null);
    if (replaces && base && EQ[base]) { // keep the built-in one's name, not "… (custom)"
      try { DZ.n = EQ[base].n; dzRender(); } catch (e) {}
    }
    tell({ ox: 'eq-ready' }); sendHeight();
  }
  // loaded ahead: wait for the console to say what to open
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== parent || !e.data || e.data.ox !== 'eq-open' || started) return;
    key = String(e.data.key || 'new'); base = e.data.base || null; replaces = e.data.replace || null;
    start();
  });
  function loaded() {
    if (key === 'idle') {
      // draw the designer once while waiting, so the first real one opens at once
      try { openDesigner(null); baseClose(); } catch (e) {}
      tell({ ox: 'eq-idle' });
    }
    else setTimeout(start, 200); // after the other scripts' load handlers
  }
  if (document.readyState === 'complete') setTimeout(loaded, 0); else window.addEventListener('load', function () { setTimeout(loaded, 0); });
})();
