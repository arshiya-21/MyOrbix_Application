/* MyOrbix super admin console 24 Dec: Others › Equipment (the Digital Twin equipment library of every customer) and the
   "Foundry processes" box on a customer's Modules page. Uses window.MOSA from console.js. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var el = M.el, chip = M.chip;
  var lib = null; // { processes, customers, items }
  var errBox = function () { return $('eqView').querySelector('[data-err]'); };

  // ---- the library ------------------------------------------------------------------------------------------------
  function open() {
    M.showOnly('eqView');
    M.show($('okMsg'), ''); M.show($('pageErr'), '');
    load();
  }
  function load(message) {
    return M.api('GET', 'equipment').then(function (b) {
      // "Equipment not found in Library" is the Studio's stand-in for a missing drawing, not library equipment
      b.items = (b.items || []).filter(function (it) { return it.key !== 'unmapped'; });
      lib = b; fillCustFilter(); fillProcCatFilters(); show();
      if (message) M.okMsg(message);
    }, function (x) { M.show(errBox(), x.message); });
  }
  /* 24 Dec: the filter and the tick boxes are customers (who is offered an item), not foundry processes.
     The process tags stay on each item and still apply inside the customer's loops. */
  function fillCustFilter() {
    var s = $('eqProc'), was = s.value;
    s.textContent = ''; s.setAttribute('aria-label', 'Customer');
    [['', 'All customers']].concat((lib.customers || []).map(function (c) { return [String(c.pkey), 'Offered to ' + c.name]; })).forEach(function (o) {
      var opt = el('option', null, o[1]); opt.value = o[0]; s.appendChild(opt);
    });
    s.value = was;
  }
  function custName(k) { var c = (lib.customers || []).filter(function (x) { return x.pkey === Number(k); })[0]; return c ? c.name : 'customer ' + k; }

  /* 24 Dec: each row has a Process and a Customers dropdown (tick boxes: "All", then each one) and a Category dropdown
     that lists the categories right there; the filters on top narrow by process, customer, category and shown. */
  function procName(k) { var p = (lib.processes || []).filter(function (x) { return x.key === k; })[0]; return p ? p.name : k; }
  function categories() {
    var seen = {};
    lib.items.forEach(function (it) { if (it.category) seen[it.category] = 1; });
    return Object.keys(seen).sort(function (a, b) { return a.localeCompare(b); });
  }
  function fillFilter(id, first, list, keep) {
    var sel = $(id), was = keep ? sel.value : '';
    sel.textContent = '';
    [['', first]].concat(list).forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
    if (was && list.some(function (o) { return o[0] === was; })) sel.value = was;
  }
  function fillProcCatFilters() {
    fillFilter('eqPr', 'All processes', (lib.processes || []).map(function (p) { return [p.key, p.name]; }), true);
    fillFilter('eqCat', 'All categories', categories().map(function (c) { return [c, c]; }), true);
  }
  function allProcs(it) { return !it.processes || !it.processes.length || it.processes.indexOf('*') >= 0; }

  /* ---- 24 Dec: three levels — the foundry processes (who gets each), a process's categories, the equipment list ---- */
  var VIEW = { level: 'proc', p: '', cat: '' };
  var NOCAT = '\u0000none'; // the equipment of a process that has no category
  function itemsOf(p, cat) { return lib.items.filter(function (it) { return (!p || allProcs(it) || it.processes.indexOf(p) >= 0) && (cat == null || (it.category || '') === cat); }); }
  function go(level, p, cat) { VIEW = { level: level, p: p || '', cat: cat || '' }; closePop(); show(); var v = $('eqView'); if (v.scrollIntoView) v.scrollIntoView({ block: 'start' }); }
  function crumb() {
    var c = $('eqCrumb'); c.textContent = '';
    c.hidden = VIEW.level === 'proc';
    if (c.hidden) return;
    var back = el('button', 'btn ghost small', '‹ Processes'); back.type = 'button'; back.addEventListener('click', function () { go('proc'); }); c.appendChild(back);
    c.appendChild(el('span', 'sep', '/'));
    if (VIEW.level === 'items' && VIEW.cat) {
      var pb = el('button', 'lnk', procName(VIEW.p)); pb.type = 'button'; pb.addEventListener('click', function () { go('cats', VIEW.p); }); c.appendChild(pb);
      c.appendChild(el('span', 'sep', '/')); c.appendChild(el('b', null, VIEW.cat === NOCAT ? procName(VIEW.p) : VIEW.cat));
    } else c.appendChild(el('b', null, procName(VIEW.p) + (VIEW.level === 'cats' ? ' · categories' : ' · equipment')));
  }
  function show() {
    $('eqProcWrap').hidden = VIEW.level !== 'proc';
    $('eqNewProc').hidden = VIEW.level !== 'proc'; if (VIEW.level !== 'proc') $('eqPForm').hidden = true;
    $('eqCatWrap').hidden = VIEW.level !== 'cats';
    $('eqItemWrap').hidden = VIEW.level !== 'items';
    crumb();
    if (VIEW.level === 'proc') renderProcs();
    else if (VIEW.level === 'cats') renderCats();
    else {
      $('eqPr').value = VIEW.p; $('eqPr').hidden = true;
      $('eqCat').value = VIEW.cat === NOCAT ? '' : VIEW.cat; $('eqCat').hidden = !!VIEW.cat;
      render();
    }
  }
  // action icons, the same pictures and size as the customer list's (Customers › Actions); name on hover
  var ICON_SRC = { category: '/mosa/img/category.svg', equipment: '/mosa/img/modules.png' };
  function actBtn(text, fn, icon, forWhom) {
    var b = el('button', 'act'); b.type = 'button'; b.title = text; b.setAttribute('aria-label', text + (forWhom ? ' - ' + forWhom : ''));
    b.innerHTML = '<img src="' + ICON_SRC[icon] + '" width="18" height="18" alt="">';
    b.addEventListener('click', fn); return b;
  }

  // the foundry processes: who gets each (each customer's own list, also on its Modules page)
  function renderProcs() {
    var tb = $('eqPRows'); tb.textContent = '';
    (lib.processes || []).forEach(function (p) {
      var tr = el('tr');
      var its = itemsOf(p.key), cats = {}; its.forEach(function (it) { cats[it.category || '—'] = 1; });
      var nm = el('td', 'eq-name'); nm.appendChild(el('b', null, p.name)); nm.appendChild(el('small', null, its.length + ' equipment · ' + Object.keys(cats).length + ' categories')); tr.appendChild(nm);
      var has = (lib.customers || []).filter(function (c) { return !c.runs || !c.runs.length || c.runs.indexOf(p.key) >= 0; }).map(function (c) { return String(c.pkey); });
      var everyone = (lib.customers || []).length > 0 && has.length === lib.customers.length;
      var st = { all: everyone, picked: everyone ? [] : has };
      // the customers as tick boxes across the cell: "All customers", then each one
      var ct = el('td'), box = el('div', 'eq-procs');
      var allBox = checkbox('All customers', st.all, 'all'); box.appendChild(allBox.label);
      var boxes = (lib.customers || []).map(function (c) {
        var x = checkbox(c.name, st.all || st.picked.indexOf(String(c.pkey)) >= 0); x.input.disabled = st.all; x.input.value = String(c.pkey); box.appendChild(x.label); return x.input;
      });
      allBox.input.addEventListener('change', function () {
        st.all = allBox.input.checked;
        boxes.forEach(function (b) { b.disabled = st.all; b.checked = st.all; }); // untick "All": tick the ones that get it
        st.picked = [];
        saveProc(p, st);
      });
      boxes.forEach(function (b) { b.addEventListener('change', function () {
        st.picked = boxes.filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
        saveProc(p, st);
      }); });
      if (!(lib.customers || []).length) box.appendChild(el('span', 'hint', 'No customers yet'));
      ct.appendChild(box); tr.appendChild(ct);
      var ac = el('td', 'acts-c');
      ac.appendChild(actBtn('Category', function () { go('cats', p.key); }, 'category', p.name));
      ac.appendChild(actBtn('Equipment', function () { go('items', p.key); }, 'equipment', p.name));
      tr.appendChild(ac);
      tb.appendChild(tr);
    });
  }
  var procTimers = {};
  function saveProc(p, st) {
    clearTimeout(procTimers[p.key]);
    procTimers[p.key] = setTimeout(function () {
      var body = { customers: st.all ? ['*'] : st.picked.map(Number) };
      M.api('POST', 'equipment/process/' + encodeURIComponent(p.key) + '/customers', body).then(function () {
        (lib.customers || []).forEach(function (c) {
          var gets = st.all || st.picked.indexOf(String(c.pkey)) >= 0, runs = c.runs && c.runs.length ? c.runs.slice() : lib.processes.map(function (x) { return x.key; });
          var has = runs.indexOf(p.key) >= 0;
          if (gets && !has) runs.push(p.key); if (!gets && has) runs = runs.filter(function (k) { return k !== p.key; });
          c.runs = runs.length === lib.processes.length ? [] : runs;
        });
        M.okMsg(p.name + ': ' + (st.all ? 'every customer' : st.picked.length ? st.picked.map(custName).join(', ') : 'no customer') + '.');
      }, function (x) { M.show(errBox(), x.message); load(); });
    }, 500);
  }

  // a process's categories
  function renderCats() {
    var tb = $('eqCRows'); tb.textContent = '';
    var by = {};
    itemsOf(VIEW.p).forEach(function (it) { var k = it.category || ''; (by[k] = by[k] || []).push(it); });
    var keys = Object.keys(by).sort(function (a, b) { return !a ? -1 : !b ? 1 : a.localeCompare(b); }); // the process itself (its uncategorised equipment) first
    if (!keys.length) { var tr0 = el('tr'), td0 = el('td', 'empty', 'No equipment in this process yet.'); td0.colSpan = 3; tr0.appendChild(td0); tb.appendChild(tr0); return; }
    keys.forEach(function (k) {
      var L = by[k], on = L.filter(function (it) { return it.active; }).length, tr = el('tr');
      var nm = el('td', 'eq-name'); nm.appendChild(el('b', null, k || procName(VIEW.p))); tr.appendChild(nm);
      tr.appendChild(el('td', 'hint', L.length + ' equipment' + (on < L.length ? ' · ' + (L.length - on) + ' hidden' : '')));
      var ac = el('td', 'acts-c'); ac.appendChild(actBtn('Equipment', function () { go('items', VIEW.p, k || NOCAT); }, 'equipment', k || procName(VIEW.p))); tr.appendChild(ac);
      tb.appendChild(tr);
    });
  }

  function render() {
    var q = $('eqQ').value.trim().toLowerCase(), cust = $('eqProc').value, show = $('eqShow').value, pr = $('eqPr').value, cat = $('eqCat').value;
    var rows = lib.items.filter(function (it) {
      if (q && (it.name + ' ' + it.key + ' ' + it.category).toLowerCase().indexOf(q) < 0) return false;
      if (cust && !it.allCustomers && it.customers.indexOf(Number(cust)) < 0) return false;
      if (pr && !allProcs(it) && it.processes.indexOf(pr) < 0) return false;
      if (VIEW.level === 'items' && VIEW.cat === NOCAT) { if (it.category) return false; } else if (cat && it.category !== cat) return false;
      if (show === 'on' && !it.active) return false;
      if (show === 'off' && it.active) return false;
      if (show === 'custom' && !it.custom) return false;
      return true;
    });
    $('eqCount').textContent = rows.length + ' of ' + lib.items.length + ' items';
    var tb = $('eqRows'); tb.textContent = '';
    if (!rows.length) { var tr0 = el('tr'), td0 = el('td', 'empty', 'No equipment matches.'); td0.colSpan = 7; tr0.appendChild(td0); tb.appendChild(tr0); return; }
    rows.forEach(function (it) { tb.appendChild(row(it)); });
  }

  /* ---- a dropdown of tick boxes: "All …" first, then each option. Never left with nothing ticked (that is "All"). */
  var openPop = null;
  function closePop() { if (openPop) { var o = openPop; openPop = null; o.pop.remove(); o.btn.setAttribute('aria-expanded', 'false'); if (o.onClose) o.onClose(); } }
  document.addEventListener('mousedown', function (e) { if (openPop && !openPop.pop.contains(e.target) && !openPop.btn.contains(e.target)) closePop(); }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openPop) { var b = openPop.btn; closePop(); b.focus(); } });
  window.addEventListener('resize', closePop);
  document.addEventListener('scroll', function (e) { if (openPop && !openPop.pop.contains(e.target)) closePop(); }, true);

  function multi(allText, options, state, onChange, noneText) { // noneText: nothing ticked is allowed and reads so
    // state: { all: bool, picked: [values] }
    var btn = el('button', 'ms-btn'); btn.type = 'button'; btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
    function names() { return options.filter(function (o) { return state.picked.indexOf(o.v) >= 0; }).map(function (o) { return o.t; }); }
    function label() {
      var n = names(), t = state.all ? allText : !n.length ? (noneText || 'Choose…') : n.length <= 2 ? n.join(', ') : n.slice(0, 2).join(', ') + ' +' + (n.length - 2);
      btn.textContent = ''; btn.appendChild(el('span', 'ms-t', t)); btn.appendChild(el('span', 'ms-c', '▾'));
      btn.title = state.all ? allText : n.join(', ');
    }
    label();
    btn.addEventListener('click', function () {
      if (openPop && openPop.btn === btn) { closePop(); return; }
      closePop();
      var pop = el('div', 'ms-pop'); pop.setAttribute('role', 'group'); pop.setAttribute('aria-label', allText);
      var allBox = checkbox(allText, state.all, 'all');
      pop.appendChild(allBox.label);
      var boxes = options.map(function (o) {
        var x = checkbox(o.t, state.all || state.picked.indexOf(o.v) >= 0); x.input.disabled = state.all; x.input.value = o.v; pop.appendChild(x.label); return x.input;
      });
      function changed() {
        state.all = allBox.input.checked;
        state.picked = state.all ? [] : boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
        if (!noneText && !state.all && !state.picked.length) { state.all = true; allBox.input.checked = true; } // nothing ticked = everyone
        boxes.forEach(function (b) { b.disabled = state.all; if (state.all) b.checked = true; });
        label(); onChange(state);
      }
      allBox.input.addEventListener('change', function () {
        // untick "All": tick the ones wanted below (nothing is saved until one is ticked)
        if (!allBox.input.checked) { state.all = false; state.picked = []; boxes.forEach(function (b) { b.checked = false; b.disabled = false; }); label(); if (noneText) onChange(state); return; }
        changed();
      });
      boxes.forEach(function (b) { b.addEventListener('change', changed); });
      document.body.appendChild(pop);
      var r = btn.getBoundingClientRect(), h = pop.offsetHeight, below = window.innerHeight - r.bottom;
      pop.style.left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 8) + 'px';
      pop.style.top = (below < h + 8 && r.top > below ? Math.max(8, r.top - h - 4) : r.bottom + 4) + 'px';
      btn.setAttribute('aria-expanded', 'true');
      // closed with nothing ticked: back to "All" (what is saved)
      openPop = { btn: btn, pop: pop, onClose: function () { if (!noneText && !state.all && !state.picked.length) { state.all = true; label(); } } };
      allBox.input.focus();
    });
    return btn;
  }

  function row(it) {
    var tr = el('tr', it.active ? '' : 'off');
    var pic = el('td'); var img = el('img', 'eq-pic'); img.loading = 'lazy'; img.alt = ''; img.src = '/api/symbols/' + encodeURIComponent(it.key) + '.svg?t=' + new Date(it.updatedOn).getTime(); pic.appendChild(img); tr.appendChild(pic);
    var nm = el('td', 'eq-name'); nm.appendChild(el('b', null, it.name)); nm.appendChild(el('small', null, it.key + (it.custom ? ' · made here' : ''))); tr.appendChild(nm);

    var procState = { all: allProcs(it), picked: allProcs(it) ? [] : it.processes.slice() };
    var pt = el('td'); pt.appendChild(multi('All processes', (lib.processes || []).map(function (p) { return { v: p.key, t: p.name }; }), procState, function () { save(it, tr); })); tr.appendChild(pt);

    var custState = { all: it.allCustomers, picked: it.allCustomers ? [] : it.customers.map(String) };
    var ct = el('td'); ct.appendChild(multi('All customers', (lib.customers || []).map(function (c) { return { v: String(c.pkey), t: c.name }; }), custState, function () { save(it, tr); })); tr.appendChild(ct);

    // category: the list opens right in the row; the last choice adds a new one
    var cg = el('td'), sel = el('select', 'eq-cat'); sel.setAttribute('aria-label', 'Category of ' + it.name);
    var cats = categories(); if (it.category && cats.indexOf(it.category) < 0) cats.push(it.category);
    if (!it.category) { var none = el('option', null, '— choose —'); none.value = ''; sel.appendChild(none); }
    cats.forEach(function (c) { var op = el('option', null, c); op.value = c; sel.appendChild(op); });
    var add = el('option', null, '+ New category…'); add.value = '\u0000new'; sel.appendChild(add);
    sel.value = it.category || '';
    sel.addEventListener('change', function () {
      if (sel.value === '\u0000new') {
        var name = (window.prompt('Name of the new category') || '').trim();
        if (!name) { sel.value = it.category || ''; return; }
        if (![].some.call(sel.options, function (o) { return o.value === name; })) { var op = el('option', null, name); op.value = name; sel.insertBefore(op, add); }
        sel.value = name;
      }
      it.category = sel.value;
      save(it, tr);
    });
    cg.appendChild(sel); tr.appendChild(cg);

    var sh = el('td'); var sw = checkbox(it.active ? 'Shown' : 'Hidden', it.active); sw.label.className = 'switch';
    sw.input.addEventListener('change', function () { sw.label.lastChild.textContent = sw.input.checked ? 'Shown' : 'Hidden'; tr.classList.toggle('off', !sw.input.checked); save(it, tr); });
    sh.appendChild(sw.label); tr.appendChild(sh);

    var act = el('td', 'eq-act');
    if (it.custom) {
      var ed = el('button', 'btn ghost small', 'Edit'); ed.type = 'button'; ed.addEventListener('click', function () { designer(it.key, null, 'Edit ' + it.name); }); act.appendChild(ed);
      var del = el('button', 'btn danger small', 'Delete'); del.type = 'button';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete "' + it.name + '" from the library? Customers can no longer add it. Drawings that already use it keep their copy.')) return;
        M.run($('eqView'), del, 'Deleting…', function () { return M.api('DELETE', 'equipment/item/' + encodeURIComponent(it.key)).then(function () { return load('"' + it.name + '" deleted.'); }); });
      });
      act.appendChild(del);
    } else {
      var cp = el('button', 'btn ghost small', 'Make a copy'); cp.type = 'button'; cp.title = 'Start new equipment from this drawing';
      cp.addEventListener('click', function () { designer('new', it.key, 'New equipment from ' + it.name); }); act.appendChild(cp);
    }
    tr.appendChild(act);
    tr._read = function () {
      return {
        name: it.name, category: sel.value === '\u0000new' ? (it.category || '') : sel.value, active: sw.input.checked,
        processes: procState.all ? ['*'] : procState.picked.slice(),
        customers: custState.all ? ['*'] : custState.picked.map(Number)
      };
    };
    return tr;
  }
  function checkbox(text, on, cls) {
    var label = el('label', cls || null), input = el('input'); input.type = 'checkbox'; input.checked = !!on;
    label.appendChild(input); label.appendChild(document.createTextNode(' ' + text));
    return { label: label, input: input };
  }

  var timers = {};
  function save(it, tr) { // a short pause first, so ticking several boxes sends one change
    clearTimeout(timers[it.key]);
    timers[it.key] = setTimeout(function () {
      var body = tr._read();
      M.api('POST', 'equipment/item/' + encodeURIComponent(it.key), body).then(function () {
        var allC = body.customers[0] === '*', allP = body.processes[0] === '*', newCat = it.category !== body.category || $('eqCat').querySelector('option[value="' + CSS.escape(body.category) + '"]') === null;
        it.allCustomers = allC; it.customers = allC ? [] : body.customers; it.active = body.active; it.processes = body.processes; it.category = body.category;
        if (newCat) fillProcCatFilters();
        M.okMsg('"' + it.name + '": ' + (body.active ? 'offered to ' + (allC ? 'every customer' : body.customers.map(custName).join(', ')) + ', ' + (allP ? 'all processes' : body.processes.map(procName).join(', ')) : 'hidden from every customer') + (body.category ? ' · ' + body.category : '') + '.');
      }, function (x) { M.show(errBox(), x.message); });
    }, 500);
  }

  // ---- the designer: the Studio's own, saving to this library ------------------------------------------------------
  function designer(key, base, title) {
    $('eqEdTitle').textContent = title || 'New equipment';
    $('eqEd').hidden = false; $('eqEd').classList.remove('ready'); // "Opening the designer…" until it says it is ready
    $('eqEdF').src = '/mosa/studio.html?eqeditor=' + encodeURIComponent(key) + (base ? '&base=' + encodeURIComponent(base) : '') + '&t=' + Date.now();
    document.body.style.overflow = 'hidden';
  }
  function closeDesigner() { $('eqEd').hidden = true; $('eqEdF').src = 'about:blank'; document.body.style.overflow = ''; }
  $('eqEdClose').addEventListener('click', closeDesigner);
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || typeof e.data.ox !== 'string') return;
    if (e.data.ox === 'eq-saved') load('"' + e.data.key + '" saved to the equipment library.' + (e.data.added ? ' It is offered to every customer until you narrow it below.' : ''));
    else if (e.data.ox === 'eq-closed') closeDesigner();
    else if (e.data.ox === 'eq-ready') $('eqEd').classList.add('ready');
    else if (e.data.ox === 'eq-error') { closeDesigner(); M.show(errBox(), e.data.error); }
  });

  // ---- import / export (the Studio's equipment file) ---------------------------------------------------------------
  $('eqExport').addEventListener('click', function () { location.href = '/mosa/api/equipment/export'; });
  $('eqImport').addEventListener('click', function () { $('eqFile').value = ''; $('eqFile').click(); });
  $('eqFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (t) {
      var body; try { body = JSON.parse(t); } catch (e) { throw new Error('That file is not JSON.'); }
      return M.run($('eqView'), $('eqImport'), 'Importing…', function () {
        return M.api('POST', 'equipment/import', body).then(function (r) {
          return load('Import: ' + r.added + ' added, ' + r.changed + ' changed' + (r.skipped.length ? ', ' + r.skipped.length + ' skipped (' + r.skipped.slice(0, 3).map(function (s) { return s.id + ': ' + s.reason; }).join('; ') + ')' : '') + '.');
        });
      });
    }).catch(function (x) { M.show(errBox(), x.message); });
  });

  $('eqNew').addEventListener('click', function () { designer('new', null, 'New equipment'); });

  // 24 Dec: "+ New process": a foundry process of the super admin's own, saved in the central database
  $('eqNewProc').addEventListener('click', function () {
    var f = $('eqPForm'); f.hidden = !f.hidden;
    if (!f.hidden) { $('eqPName').value = ''; $('eqPName').focus(); }
  });
  $('eqPCancel').addEventListener('click', function () { $('eqPForm').hidden = true; });
  $('eqPForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('eqPName').value.replace(/\s+/g, ' ').trim();
    if (name.length < 2) { M.show(errBox(), 'Give the process a name.'); $('eqPName').focus(); return; }
    var b = $('eqPAdd'); b.disabled = true;
    M.api('POST', 'equipment/process', { name: name }).then(function (r) {
      b.disabled = false; $('eqPForm').hidden = true; M.show(errBox(), '');
      return load('Process "' + r.process.name + '" added. Customers that run every process have it already; tick the others below.');
    }, function (x) { b.disabled = false; M.show(errBox(), x.message); });
  });
  ['eqQ', 'eqProc', 'eqPr', 'eqCat', 'eqShow'].forEach(function (id) { $(id).addEventListener(id === 'eqQ' ? 'input' : 'change', function () { if (lib) render(); }); });
  $('eqBtn').addEventListener('click', open);

  // ---- a customer's foundry processes (Modules page) ---------------------------------------------------------------
  var procState = null;
  document.addEventListener('mosa:customer', function () {
    var c = M.current(); if (!c || !c.pkey) return;
    $('procList').textContent = 'Loading…';
    M.api('GET', 'customers/' + c.pkey + '/processes').then(function (b) {
      procState = b; var list = $('procList'); list.textContent = '';
      b.processes.forEach(function (p) {
        var x = checkbox(p.name, b.runs.indexOf(p.key) >= 0); x.input.dataset.k = p.key; list.appendChild(x.label);
      });
    }, function (x) { $('procList').textContent = x.message; });
  });
  $('procSave').addEventListener('click', function () {
    var c = M.current(); if (!c || !procState) return;
    var runs = [].map.call($('procList').querySelectorAll('input:checked'), function (i) { return i.dataset.k; });
    M.run($('tab-modules'), $('procSave'), 'Saving…', function () {
      return M.api('POST', 'customers/' + c.pkey + '/processes', { runs: runs }).then(function (r) {
        M.okMsg(c.name + ' runs ' + (r.runs.length ? r.runs.map(function (k) { var p = procState.processes.filter(function (x) { return x.key === k; })[0]; return p ? p.name : k; }).join(', ') : 'every process') + '.');
      });
    });
  });
})();
