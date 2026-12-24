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
  /* 24 Dec: only the designer popup shows, over the super admin's page (the frame is transparent): the Studio behind it
     is hidden and cannot be clicked, so nothing else (Open, the ribbon) can take the popup's place */
  css.textContent = 'html,body{background:transparent!important;color-scheme:light!important}' +
    'body *{visibility:hidden!important}' +
    '#modal,#modal *,#toast,#toast *{visibility:visible!important}' +
    '#modal{background:rgba(16,24,40,.45)!important}';
  // Ctrl+O / Ctrl+S of the Studio do nothing here (the designer has its own Save)
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && /^[os]$/i.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  var q = new URLSearchParams(location.search);
  var key = q.get('eqeditor') || 'new';
  var base = q.get('base');
  var tell = function (msg) { try { parent.postMessage(msg, location.origin); } catch (e) {} };
  try { CUSTLIB.length = 0; } catch (e) {} // this browser's own items are not part of the MyOrbix library

  function post(def, svg) {
    fetch('/mosa/api/equipment/custom', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ definition: def, svg: svg })
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, b: b }; }); })
      .then(function (x) {
        if (!x.ok) throw new Error(x.b.error || 'The equipment was not saved.');
        note('Saved to the MyOrbix equipment library');
        tell({ ox: 'eq-saved', key: def.id, added: !!x.b.added });
      })
      .catch(function (e) { note(e.message); tell({ ox: 'eq-error', error: e.message }); });
  }
  // the designer's Save calls saveCustLib() and then regCustom(): send the drawing once it is registered
  window.saveCustLib = function () {
    var def = JSON.parse(JSON.stringify(DZ));
    setTimeout(function () {
      var svg = '';
      try { svg = palIcon(def.id); } catch (e) {}
      post(def, svg);
    }, 0);
  };
  var baseClose = window.closeModal;
  window.closeModal = function () { var out = baseClose.apply(this, arguments); tell({ ox: 'eq-closed' }); return out; };

  function start() {
    if (key !== 'new') {
      fetch('/mosa/api/equipment/item/' + encodeURIComponent(key) + '/definition', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (b) {
          if (!b.definition) throw new Error(b.error || 'That equipment cannot be edited here.');
          var def = b.definition; def.builtin = 0;
          CUSTLIB.push(def); regCustom(def); openDesigner(def.id);
        })
        .catch(function (e) { note(e.message); tell({ ox: 'eq-error', error: e.message }); });
    } else {
      openDesigner(base && EQ[base] ? base : null);
    }
    tell({ ox: 'eq-ready' });
  }
  if (document.readyState === 'complete') setTimeout(start, 200); else window.addEventListener('load', function () { setTimeout(start, 200); });
})();
