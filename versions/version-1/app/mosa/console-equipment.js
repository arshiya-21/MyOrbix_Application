/* MyOrbix super admin console 24 Dec: Others › Equipment (the Digital Twin equipment library of every customer) and the
   "Foundry processes" box on a customer's Modules page. Uses window.MOSA from console.js. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var el = M.el, chip = M.chip;
  // 24 Dec: each level reads its own API (equipment/processes, …/processes/<p>/categories, equipment/items)
  var S = { procs: null, cats: null, items: null };
  var NAMES = { p: {}, c: {} }; // names seen so far, for the path on top
  var errBox = function () { return $('eqView').querySelector('[data-err]'); };
  var enc = encodeURIComponent;

  // ---- the library ------------------------------------------------------------------------------------------------
  function open(e) {
    var path = location.pathname; // read first: a click on the menu goes to the top, the address (reload, Back) to its screen
    M.showOnly('eqView');
    M.show($('okMsg'), ''); M.show($('pageErr'), '');
    var a = e && e.isTrusted ? null : fromAddress(path);
    if (a) { RESTORE = true; ACT = a.act ? a : null; go(a.level, a.p, a.cat); } else go('proc');
    if (!FR.state) prepFrame(); // the designer loads in the background, so "+ New equipment" opens at once
  }
  /* 24 Dec: each screen has its own address under /mosa/admin/equipment:
       /<process>                      its categories
       /<process>/<category|all>       the equipment of a category (all = the whole process)
       …/new · …/edit/<key> · …/copy/<key>   the designer, opened from that screen
     Reload and Back open the same screen again. */
  var BASE = '/mosa/admin/equipment', RESTORE = false, ACT = null;
  function fromAddress(path) {
    var t = String(path || '').replace(/\/+$/, '');
    if (t.indexOf(BASE) !== 0) return null;
    t = t.slice(BASE.length).split('/').filter(Boolean);
    var i = t.findIndex(function (x) { return x === 'new' || x === 'edit' || x === 'copy'; }), list = i < 0 ? t : t.slice(0, i), act = i < 0 ? null : t[i], key = i < 0 ? '' : (t[i + 1] || '');
    if (list.length > 2 || list.some(function (x) { return !/^[a-z]{1,20}$/.test(x); }) || (act && act !== 'new' && !/^[A-Za-z0-9_-]{1,80}$/.test(key))) return { level: 'proc' };
    var level = !list.length ? 'proc' : list.length === 1 ? 'cats' : 'items';
    return { level: level, p: list[0] || '', cat: list[1] && list[1] !== 'all' ? list[1] : '', act: act, key: key };
  }
  function listPath(v) { return v.level === 'cats' ? '/' + v.p : v.level === 'items' ? '/' + v.p + '/' + (v.cat || 'all') : ''; }
  function syncUrl() {
    var want = BASE + (VIEW.level === 'design' ? listPath(VIEW.from) + '/' + VIEW.act : listPath(VIEW));
    if (location.pathname !== want) history[RESTORE ? 'replaceState' : 'pushState'](null, '', want);
    if (!ACT) RESTORE = false;
  }
  /** After a reload of a designer address: opens the designer once its list has loaded. */
  function runAct() {
    var a = ACT; ACT = null; if (!a) return;
    if (a.act === 'new') { designer('new', null, 'New equipment'); return; }
    var it = VIEW.level === 'items' && S.items ? S.items.items.filter(function (x) { return x.key === a.key; })[0] : null;
    if (!it) { RESTORE = false; syncUrl(); M.show(errBox(), 'That equipment is not in this list any more.'); return; }
    if (a.act === 'copy') designer('new', it.key, 'New equipment from ' + it.name);
    else if (it.custom) designer(it.key, null, 'Edit ' + it.name);
    else designer('new', it.key, 'Edit ' + it.name, it.key);
  }

  /** Reads the level on screen from the server, then draws it. */
  var loading = 0;
  function load(message) {
    var mine = ++loading, v = VIEW;
    var call = v.level === 'proc' ? M.api('GET', 'equipment/processes')
      : v.level === 'cats' ? M.api('GET', 'equipment/processes/' + enc(v.p) + '/categories')
      : M.api('GET', 'equipment/items?' + (v.cat ? 'category=' + enc(v.cat) : 'process=' + enc(v.p)));
    return call.then(function (b) {
      if (mine !== loading) return; // a later click asked for another level
      if (v.level === 'proc') { S.procs = b; b.processes.forEach(function (p) { NAMES.p[p.key] = p.name; p.categories.forEach(function (c) { NAMES.c[c.key] = c.name; }); }); }
      else if (v.level === 'cats') { S.cats = b; NAMES.p[b.process.key] = b.process.name; b.categories.forEach(function (c) { NAMES.c[c.key] = c.name; }); }
      else { S.items = b; if (b.process) NAMES.p[b.process.key] = b.process.name; b.categories.forEach(function (c) { NAMES.c[c.key] = c.name; }); }
      show();
      if (message) M.okMsg(message);
      if (ACT) runAct();
    }, function (x) { if (mine === loading) { ACT = null; RESTORE = false; M.show(errBox(), x.message); } });
  }
  function customers() { return (S.procs && S.procs.customers) || []; }
  function custName(k) { var c = customers().filter(function (x) { return x.pkey === Number(k); })[0]; return c ? c.name : 'customer ' + k; }

  /* 24 Dec: three levels. Processes (Foundry Process) and who gets each; a process's categories (Material Handling,
     Core Making, …); the equipment of a process or of one category. An item's categories are its process tags. */
  function procName(k) { return NAMES.p[k] || k; }
  function catName(k) { return NAMES.c[k] || k; }
  function fillFilter(id, first, list, keep) {
    var sel = $(id), was = keep ? sel.value : '';
    sel.textContent = '';
    [['', first]].concat(list).forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
    if (was && list.some(function (o) { return o[0] === was; })) sel.value = was;
  }
  function fillItemFilters() {
    fillFilter('eqPr', 'All categories', S.items.categories.map(function (c) { return [c.key, c.name]; }), true);
    fillFilter('eqCat', 'All types', S.items.types.map(function (c) { return [c, c]; }), true);
  }
  function allCats(it) { return !it.processes || !it.processes.length || it.processes.indexOf('*') >= 0; }

  var VIEW = { level: 'proc', p: '', cat: '' };
  function go(level, p, cat) {
    if (VIEW.level === 'design') resetFrame();
    VIEW = { level: level, p: p || '', cat: cat || '' }; closePop(); $('eqPForm').hidden = true;
    if (level === 'items') { $('eqQ').value = ''; $('eqCat').value = ''; $('eqPr').value = ''; $('eqShow').value = ''; }
    show(true); load();
    var v = $('eqView'); if (v.scrollIntoView) v.scrollIntoView({ block: 'start' });
  }
  function crumb() {
    var c = $('eqCrumb'); c.textContent = '';
    c.hidden = VIEW.level === 'proc';
    if (c.hidden) return;
    if (VIEW.level === 'design') { // Equipment library / Foundry Process / Material Handling / New equipment
      var f = VIEW.from, bk = el('button', 'btn ghost small', '‹ Back'); bk.type = 'button';
      bk.addEventListener('click', function () { leaveDesign(); }); c.appendChild(bk);
      c.appendChild(el('span', 'sep', '/'));
      var lib = el('button', 'lnk', 'Equipment library'); lib.type = 'button'; lib.addEventListener('click', function () { go('proc'); }); c.appendChild(lib);
      if (f.level !== 'proc' && f.p) {
        c.appendChild(el('span', 'sep', '/'));
        var pp = el('button', 'lnk', procName(f.p)); pp.type = 'button'; pp.addEventListener('click', function () { go('cats', f.p); }); c.appendChild(pp);
        if (f.level === 'items') {
          c.appendChild(el('span', 'sep', '/'));
          var ib = el('button', 'lnk', f.cat ? catName(f.cat) : 'All equipment'); ib.type = 'button'; ib.addEventListener('click', function () { go('items', f.p, f.cat); }); c.appendChild(ib);
        }
      }
      c.appendChild(el('span', 'sep', '/')); c.appendChild(el('b', null, VIEW.title));
      return;
    }
    /* 24 Dec: the same path everywhere, one level at a time: Equipment library / Foundry Process / Material Handling
       (or "All equipment" of the process); ‹ Back goes one level up */
    var v = VIEW, back = el('button', 'btn ghost small', '‹ Back'); back.type = 'button';
    back.addEventListener('click', function () { if (v.level === 'items') go('cats', v.p); else go('proc'); }); c.appendChild(back);
    c.appendChild(el('span', 'sep', '/'));
    var lib = el('button', 'lnk', 'Equipment library'); lib.type = 'button'; lib.addEventListener('click', function () { go('proc'); }); c.appendChild(lib);
    c.appendChild(el('span', 'sep', '/'));
    if (v.level === 'items') {
      var pb = el('button', 'lnk', procName(v.p)); pb.type = 'button'; pb.addEventListener('click', function () { go('cats', v.p); }); c.appendChild(pb);
      c.appendChild(el('span', 'sep', '/')); c.appendChild(el('b', null, v.cat ? catName(v.cat) : 'All equipment'));
    } else c.appendChild(el('b', null, procName(v.p)));
  }
  /** Draws the level on screen; waiting = its data is on the way (the table says "Loading…"). */
  function show(waiting) {
    syncUrl();
    $('eqDesignWrap').classList.toggle('parked', VIEW.level !== 'design'); // off screen while it loads ahead (not display:none)
    $('eqActs').hidden = VIEW.level === 'design';
    $('eqProcWrap').hidden = VIEW.level !== 'proc';
    $('eqCatWrap').hidden = VIEW.level !== 'cats';
    $('eqItemWrap').hidden = VIEW.level !== 'items';
    $('eqNewProc').hidden = VIEW.level !== 'proc';
    $('eqNewCat').hidden = VIEW.level !== 'cats';
    // 24 Dec: equipment is added inside a category only: one at a time (+ New equipment) or many (Bulk upload)
    var inCat = VIEW.level === 'items' && !!VIEW.cat;
    $('eqNew').hidden = !(inCat || VIEW.level === 'proc'); $('eqImport').hidden = !inCat; $('eqExport').hidden = !inCat; // + New equipment also on the process list
    crumb();
    if (VIEW.level === 'design') return;
    var body = VIEW.level === 'proc' ? $('eqPRows') : VIEW.level === 'cats' ? $('eqCRows') : $('eqRows');
    if (waiting) { body.textContent = ''; var tr = el('tr'), td = el('td', 'empty', 'Loading…'); td.colSpan = 4; tr.appendChild(td); body.appendChild(tr); if (VIEW.level === 'items') $('eqCount').textContent = ''; return; }
    if (VIEW.level === 'proc') renderProcs();
    else if (VIEW.level === 'cats') renderCats();
    else {
      fillItemFilters();
      $('eqPr').hidden = !!VIEW.cat;
      render();
    }
  }
  // action icons, the same pictures and size as the customer list's (Customers › Actions); name on hover
  var ICON_SRC = { category: '/mosa/img/category.svg', equipment: '/mosa/img/modules.png', edit: '/mosa/img/edit.svg', copy: '/mosa/img/copy.svg', delete: '/mosa/img/delete.svg' };
  function actBtn(text, fn, icon, forWhom) {
    var b = el('button', 'act'); b.type = 'button'; b.title = text; b.setAttribute('aria-label', text + (forWhom ? ' - ' + forWhom : ''));
    b.innerHTML = '<img src="' + ICON_SRC[icon] + '" width="18" height="18" alt="">';
    b.addEventListener('click', fn); return b;
  }
  /* 24 Dec: Delete on every level (process, category, equipment): asks first; a refusal (e.g. a category that still has
     its own equipment) shows on top of the page */
  function delBtn(name, question, path, done) {
    var b = actBtn('Delete', function () {
      if (!window.confirm(question)) return;
      b.disabled = true; M.show(errBox(), '');
      M.api('DELETE', path).then(function (r) { b.disabled = false; return done(r || {}); }, function (x) {
        b.disabled = false; M.show(errBox(), x.message);
        var e = errBox(); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }, 'delete', name);
    return b;
  }
  function nameCell(title, sub) { var td = el('td', 'eq-name'); td.appendChild(el('b', null, title)); td.appendChild(el('small', null, sub)); return td; }
  function catCount(n) { return n + (n === 1 ? ' category' : ' categories'); }

  /* who gets these categories: tick boxes across the cell, "All customers" then each one. A customer has them when it
     gets every one of them (a customer with an empty list gets every category). */
  function custCell(keys, label, url, procKey) {
    var td = el('td'), box = el('div', 'eq-procs'), list = customers();
    if (!keys.length) { td.appendChild(procKey ? firstCat(procKey, label) : el('span', 'hint', 'Add a category first')); return td; }
    var has = list.filter(function (c) { return !c.runs || !c.runs.length || keys.every(function (k) { return c.runs.indexOf(k) >= 0; }); }).map(function (c) { return String(c.pkey); });
    var everyone = list.length > 0 && has.length === list.length;
    var st = { all: everyone, picked: everyone ? [] : has };
    var allBox = checkbox('All customers', st.all, 'all'); box.appendChild(allBox.label);
    var boxes = list.map(function (c) {
      var x = checkbox(c.name, st.all || st.picked.indexOf(String(c.pkey)) >= 0); x.input.disabled = st.all; x.input.value = String(c.pkey); box.appendChild(x.label); return x.input;
    });
    allBox.input.addEventListener('change', function () {
      st.all = allBox.input.checked;
      boxes.forEach(function (b) { b.disabled = st.all; b.checked = st.all; }); // untick "All": tick the ones that get it
      st.picked = [];
      saveCustomers(url, keys, label, st);
    });
    boxes.forEach(function (b) { b.addEventListener('change', function () {
      st.picked = boxes.filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
      saveCustomers(url, keys, label, st);
    }); });
    if (!list.length) box.appendChild(el('span', 'hint', 'No customers yet'));
    td.appendChild(box); return td;
  }
  /* 24 Dec: a process with no category yet: add its first category right in the row */
  function firstCat(procKey, procLabel) {
    var f = el('form', 'eq-firstcat'), inp = el('input'), btn = el('button', 'btn small', '+ Add category');
    inp.placeholder = 'First category of ' + procLabel + ', e.g. Kiln'; inp.maxLength = 80;
    inp.setAttribute('aria-label', 'First category of ' + procLabel); btn.type = 'submit';
    f.appendChild(inp); f.appendChild(btn);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = inp.value.replace(/\s+/g, ' ').trim();
      if (name.length < 2) { M.show(errBox(), 'Give the category a name.'); inp.focus(); return; }
      btn.disabled = true;
      M.api('POST', 'equipment/category', { process: procKey, name: name }).then(function (r) {
        M.show(errBox(), '');
        return load('Category "' + r.category.name + '" added to ' + procLabel + '. Choose who gets it here, and its equipment under Categories.');
      }, function (x) { btn.disabled = false; M.show(errBox(), x.message); inp.focus(); });
    });
    return f;
  }
  var custTimers = {};
  function saveCustomers(url, keys, label, st) {
    clearTimeout(custTimers[url]);
    custTimers[url] = setTimeout(function () {
      var body = { customers: st.all ? ['*'] : st.picked.map(Number) };
      M.api('POST', url, body).then(function () {
        var every = [];
        S.procs.processes.forEach(function (p) { p.categories.forEach(function (c) { every.push(c.key); }); });
        customers().forEach(function (c) { // the same change here, so the page shows it without a reload
          var gets = st.all || st.picked.indexOf(String(c.pkey)) >= 0, now = c.runs && c.runs.length ? c.runs.slice() : every.slice();
          var next = gets ? now.concat(keys.filter(function (k) { return now.indexOf(k) < 0; })) : now.filter(function (k) { return keys.indexOf(k) < 0; });
          c.runs = every.every(function (k) { return next.indexOf(k) >= 0; }) ? [] : next;
        });
        M.okMsg(label + ': ' + (st.all ? 'every customer' : st.picked.length ? st.picked.map(custName).join(', ') : 'no customer') + '.');
      }, function (x) { M.show(errBox(), x.message); load(); });
    }, 500);
  }

  function renderProcs() {
    var tb = $('eqPRows'); tb.textContent = '';
    S.procs.processes.forEach(function (p) {
      var tr = el('tr'), keys = p.categories.map(function (c) { return c.key; });
      tr.appendChild(nameCell(p.name, catCount(keys.length) + ' · ' + p.equipment + ' equipment'));
      tr.appendChild(custCell(keys, p.name, 'equipment/process/' + enc(p.key) + '/customers', p.key));
      var ac = el('td', 'acts-c');
      ac.appendChild(actBtn('Categories', function () { go('cats', p.key); }, 'category', p.name));
      ac.appendChild(actBtn('Equipment', function () { go('items', p.key); }, 'equipment', p.name));
      // 24 Dec: deleting a process also deletes its categories and the equipment that is only in them (asked first)
      ac.appendChild(delBtn(p.name, 'Delete the process "' + p.name + '"?' + (keys.length ? '\n\nThis also deletes its ' + catCount(keys.length) + ' and the equipment that is only in them. Equipment that is also in another process stays there.' : '') + '\n\nThis cannot be undone.',
        'equipment/process/' + enc(p.key) + '?all=1', function (r) { var d = r.deleted || {}; return load('Process "' + p.name + '" deleted' + (d.deletedCategories ? ', with ' + catCount(d.deletedCategories) + ' and ' + (d.deletedEquipment || 0) + ' equipment' : '') + '.'); }));
      tr.appendChild(ac);
      tb.appendChild(tr);
    });
  }

  function renderCats() {
    var tb = $('eqCRows'); tb.textContent = '';
    var cats = S.cats.categories;
    if (!cats.length) { var tr0 = el('tr'), td0 = el('td', 'empty', 'No categories yet. Add one with "+ New category".'); td0.colSpan = 3; tr0.appendChild(td0); tb.appendChild(tr0); return; }
    cats.forEach(function (c) {
      var tr = el('tr');
      tr.appendChild(nameCell(c.name, c.equipment + ' equipment' + (c.hidden ? ' · ' + c.hidden + ' hidden' : '')));
      tr.appendChild(previewCell(c.preview, c.equipment, function () { go('items', VIEW.p, c.key); }));
      var ac = el('td', 'acts-c');
      ac.appendChild(actBtn('Edit', function () { editCat(c); }, 'edit', c.name));
      ac.appendChild(actBtn('Equipment', function () { go('items', VIEW.p, c.key); }, 'equipment', c.name));
      ac.appendChild(delBtn(c.name, 'Delete the category "' + c.name + '"?\n\nEquipment that is only in "' + c.name + '" is deleted with it. Equipment that is also in other categories stays there.\n\nThis cannot be undone.',
        'equipment/category/' + enc(c.key) + '?all=1', function (r) { var d = r.deleted || {}; return load('Category "' + c.name + '" deleted' + (d.deletedEquipment ? ', with ' + d.deletedEquipment + ' equipment' : '') + '.'); }));
      tr.appendChild(ac);
      tb.appendChild(tr);
    });
  }

  /* 24 Dec: Edit of a category: its name and its equipment. The process's equipment is listed with a tick for each
     item in the category; Save sends the name and the changes (POST equipment/category/<key>). */
  var CD = null; // { cat, items, was: {key: in}, want: {key: in} }
  function editCat(c) {
    CD = { cat: c, items: [], was: {}, want: {} };
    $('eqCdTitle').textContent = 'Edit category: ' + c.name;
    $('eqCdName').value = c.name; $('eqCdQ').value = ''; $('eqCdShow').value = 'in'; // 24 Dec: opens on this category's own equipment
    M.show($('eqCdErr'), ''); $('eqCdSave').disabled = true;
    $('eqCdList').innerHTML = '<p class="empty">Loading…</p>'; $('eqCdCount').textContent = '';
    var dlg = $('eqCatDlg'); if (!dlg.open) dlg.showModal();
    $('eqCdName').focus();
    var mine = CD;
    M.api('GET', 'equipment/items?process=' + enc(VIEW.p)).then(function (b) {
      if (CD !== mine) return;
      // 24 Dec: the general items that are in every category are left out; only this category's own equipment and the rest
      CD.items = b.items.filter(function (it) { return !allCats(it); }).sort(function (x, y) { return x.name.localeCompare(y.name); });
      CD.items.forEach(function (it) { CD.was[it.key] = CD.want[it.key] = it.processes.indexOf(c.key) >= 0; });
      // what is in the category first
      CD.items.sort(function (x, y) { return (CD.was[y.key] - CD.was[x.key]) || x.name.localeCompare(y.name); });
      $('eqCdSave').disabled = false;
      drawCatItems();
    }, function (x) { if (CD === mine) { $('eqCdList').textContent = ''; M.show($('eqCdErr'), x.message); } });
  }
  function catChanges() {
    var add = [], remove = [];
    CD.items.forEach(function (it) { if (CD.want[it.key] !== CD.was[it.key]) (CD.want[it.key] ? add : remove).push(it.key); });
    return { add: add, remove: remove };
  }
  function drawCatCount() {
    var n = CD.items.filter(function (it) { return CD.want[it.key]; }).length, ch = catChanges(), k = ch.add.length + ch.remove.length;
    $('eqCdCount').textContent = n + ' of ' + CD.items.length + ' in this category' + (k ? ' · ' + k + (k === 1 ? ' change' : ' changes') : '');
  }
  function drawCatItems() {
    var q = $('eqCdQ').value.trim().toLowerCase(), sh = $('eqCdShow').value, box = $('eqCdList');
    box.textContent = '';
    var list = CD.items.filter(function (it) {
      if (q && (it.name + ' ' + it.key + ' ' + it.category).toLowerCase().indexOf(q) < 0) return false;
      if (sh === 'in' && !CD.was[it.key]) return false; // by what it was, so an item you untick stays in view
      if (sh === 'out' && CD.was[it.key]) return false;
      return true;
    });
    if (!list.length) box.appendChild(el('p', 'empty', 'No equipment matches.'));
    list.forEach(function (it) {
      var lb = el('label', CD.want[it.key] !== CD.was[it.key] ? 'chg' : ''), cb = el('input'); cb.type = 'checkbox'; cb.checked = CD.want[it.key];
      cb.addEventListener('change', function () { CD.want[it.key] = cb.checked; lb.className = CD.want[it.key] !== CD.was[it.key] ? 'chg' : ''; drawCatCount(); });
      var img = el('img'); img.loading = 'lazy'; img.alt = ''; EQ_PIC(img, it.key, it.updatedOn);
      var tx = el('span'); tx.appendChild(el('b', null, it.name)); tx.appendChild(el('small', null, (it.category || '—') + (it.active ? '' : ' · hidden')));
      lb.title = it.name; lb.appendChild(cb); lb.appendChild(img); lb.appendChild(tx); box.appendChild(lb);
    });
    drawCatCount();
  }
  $('eqCdQ').addEventListener('input', function () { if (CD && CD.items.length) drawCatItems(); });
  $('eqCdShow').addEventListener('change', function () { if (CD && CD.items.length) drawCatItems(); });
  function closeCat() { var d = $('eqCatDlg'); if (d.open) d.close(); CD = null; }
  $('eqCdCancel').addEventListener('click', function () {
    var ch = CD ? catChanges() : { add: [], remove: [] };
    if ((ch.add.length || ch.remove.length || (CD && $('eqCdName').value.trim() !== CD.cat.name)) && !window.confirm('Leave without saving your changes?')) return;
    closeCat();
  });
  $('eqCatDlg').addEventListener('cancel', function (e) { e.preventDefault(); $('eqCdCancel').click(); }); // Esc asks too
  $('eqCdForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!CD) return;
    var name = $('eqCdName').value.replace(/\s+/g, ' ').trim();
    if (name.length < 2) { M.show($('eqCdErr'), 'Give the category a name.'); $('eqCdName').focus(); return; }
    var ch = catChanges(), was = CD.cat.name, b = $('eqCdSave'); b.disabled = true;
    M.api('POST', 'equipment/category/' + enc(CD.cat.key), { name: name, add: ch.add, remove: ch.remove }).then(function (r) {
      b.disabled = false; closeCat();
      var parts = [];
      if (r.category.name !== was) parts.push('renamed to "' + r.category.name + '"');
      if (r.added) parts.push(r.added + ' equipment added');
      if (r.removed) parts.push(r.removed + ' taken out');
      return load('Category "' + was + '" ' + (parts.length ? parts.join(', ') : 'saved, nothing changed') + '.');
    }, function (x) { b.disabled = false; M.show($('eqCdErr'), x.message); });
  });

  // 24 Dec: list pictures are the still drawings, kept in the browser as small PNGs after the first visit (eq-thumbs.js, EQ_PIC)
  // 24 Dec: a category's equipment at a glance: the first pictures the server sends (shown ones first), then "+N more"
  function previewCell(list, total, openAll) {
    var td = el('td'), strip = el('div', 'eq-strip');
    if (!total) { strip.appendChild(el('span', 'hint', 'No equipment yet')); td.appendChild(strip); return td; }
    list.forEach(function (it) {
      var f = el('button', 'eq-thumb' + (it.active ? '' : ' off')); f.type = 'button'; f.title = it.name + (it.active ? '' : ' (hidden)');
      f.setAttribute('aria-label', it.name);
      var img = el('img'); img.loading = 'lazy'; img.alt = ''; EQ_PIC(img, it.key, it.updatedOn);
      f.appendChild(img); f.addEventListener('click', openAll); strip.appendChild(f);
    });
    if (total > list.length) { var more = el('button', 'lnk eq-more', '+' + (total - list.length) + ' more'); more.type = 'button'; more.addEventListener('click', openAll); strip.appendChild(more); }
    td.appendChild(strip); return td;
  }

  function render() {
    var q = $('eqQ').value.trim().toLowerCase(), show = $('eqShow').value, pr = VIEW.cat ? '' : $('eqPr').value, type = $('eqCat').value;
    var all = S.items.items;
    var rows = all.filter(function (it) {
      if (pr && (allCats(it) || it.processes.indexOf(pr) < 0)) return false; // a category: its own equipment only
      if (q && (it.name + ' ' + it.key + ' ' + it.category).toLowerCase().indexOf(q) < 0) return false;
      if (type && it.category !== type) return false;
      if (show === 'on' && !it.active) return false;
      if (show === 'off' && it.active) return false;
      if (show === 'custom' && !it.custom) return false;
      return true;
    });
    $('eqCount').textContent = rows.length + (rows.length === all.length ? '' : ' of ' + all.length) + ' items';
    var tb = $('eqRows'); tb.textContent = '';
    if (!rows.length) { var tr0 = el('tr'), td0 = el('td', 'empty', 'No equipment matches.'); td0.colSpan = 4; tr0.appendChild(td0); tb.appendChild(tr0); return; }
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

  /* 24 Dec: the equipment list is a plain table, like the customer list: picture and name | Type | Shown | Actions.
     Who gets equipment is set on the process; the item's own categories and customers stay as they are. */
  function row(it) {
    var tr = el('tr', it.active ? '' : 'off');
    var nm = el('td', 'eq-item'); var img = el('img', 'eq-pic'); img.loading = 'lazy'; img.alt = ''; EQ_PIC(img, it.key, it.updatedOn); nm.appendChild(img);
    var tx = el('div'); tx.appendChild(el('b', null, it.name)); tx.appendChild(el('small', null, it.key + (it.custom ? ' · made here' : ''))); nm.appendChild(tx); tr.appendChild(nm);
    tr.appendChild(el('td', null, it.category || '—'));

    var sh = el('td', 'eq-shown'); var sw = checkbox(it.active ? 'Shown' : 'Hidden', it.active); sw.label.className = 'switch';
    sw.input.addEventListener('change', function () { sw.label.lastChild.textContent = sw.input.checked ? ' Shown' : ' Hidden'; tr.classList.toggle('off', !sw.input.checked); save(it, tr); });
    sh.appendChild(sw.label); tr.appendChild(sh);

    var act = el('td', 'acts-c');
    // 24 Dec: Edit and Delete (Make a copy removed); an edited built-in drawing takes the original's place
    act.appendChild(it.custom ? actBtn('Edit', function () { designer(it.key, null, 'Edit ' + it.name); }, 'edit', it.name)
      : actBtn('Edit', function () { designer('new', it.key, 'Edit ' + it.name, it.key); }, 'edit', it.name));
    act.appendChild(delBtn(it.name, 'Delete "' + it.name + '" from the library?\n\nCustomers can no longer add it. Drawings that already use it keep working.',
      'equipment/item/' + enc(it.key), function () { return load('"' + it.name + '" deleted.'); }));
    tr.appendChild(act);
    tr._read = function () {
      return {
        name: it.name, category: it.category || '', active: sw.input.checked,
        processes: allCats(it) ? ['*'] : it.processes.slice(),
        customers: it.allCustomers ? ['*'] : it.customers.slice()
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
        var allC = body.customers[0] === '*';
        it.allCustomers = allC; it.customers = allC ? [] : body.customers; it.active = body.active; it.processes = body.processes; it.category = body.category;
        M.okMsg('"' + it.name + '" ' + (body.active ? 'shown in the Studio library.' : 'hidden from every customer.'));
      }, function (x) { M.show(errBox(), x.message); });
    }, 500);
  }

  // ---- the designer: the Studio's own, saving to this library ------------------------------------------------------
  /* 24 Dec (2): "+ New equipment", Edit and Make a copy open the designer as a page of its own (no popup). The Studio
     with its designer is loaded ahead in a hidden frame (studio.html?eqeditor=idle) and told what to open, so the page
     shows at once; after each use the frame is loaded again, fresh, for the next time. */
  var FR = { state: '', pending: null };
  function prepFrame() {
    FR.state = 'loading'; FR.pending = null;
    $('eqDesignWrap').classList.remove('ready'); $('eqEdF').style.height = '';
    $('eqEdF').src = '/mosa/studio.html?eqeditor=idle&t=' + Date.now();
  }
  function resetFrame() { prepFrame(); }
  function send(req) { FR.state = 'busy'; try { $('eqEdF').contentWindow.postMessage(req, location.origin); } catch (e) {} }
  function designer(key, base, title, replace) {
    var from = VIEW.level === 'design' ? VIEW.from : VIEW;
    closePop(); $('eqPForm').hidden = true; M.show(errBox(), '');
    if (FR.state === 'busy') prepFrame(); // still holds the last drawing
    VIEW = { level: 'design', p: from.p, cat: from.cat, from: from, title: title || 'New equipment',
      act: key !== 'new' ? 'edit/' + key : replace ? 'edit/' + replace : base ? 'copy/' + base : 'new' };
    show();
    window.scrollTo({ top: 0 });
    var req = { ox: 'eq-open', key: key, base: base || null, replace: replace || null };
    if (FR.state === 'idle') send(req);
    else { if (!FR.state) prepFrame(); FR.pending = req; }
  }
  /** Back to the list the designer was opened from (reloaded, with an optional message). */
  function leaveDesign(message) {
    if (VIEW.level !== 'design') return;
    var f = VIEW.from; resetFrame();
    VIEW = { level: f.level, p: f.p, cat: f.cat }; closePop(); RESTORE = true; // the designer's address is replaced by its list's
    show(true); load(message);
  }
  var toastT = 0;
  function toast(text, bad) {
    var t = $('eqToast'); t.textContent = text; t.className = 'eq-toast' + (bad ? ' err' : ''); t.hidden = !text;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, bad ? 6000 : 3000);
  }
  function savedText(d) {
    return d.replaced
      ? '"' + (d.name || d.key) + '" saved. The edited drawing now takes the place of the original in every customer\'s library; drawings that already use the original keep it.'
      : '"' + (d.name || d.key) + '" saved to the equipment library.';
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || typeof e.data.ox !== 'string' || e.source !== $('eqEdF').contentWindow) return;
    var d = e.data;
    if (d.ox === 'eq-idle') { FR.state = 'idle'; if (FR.pending && VIEW.level === 'design') { var r = FR.pending; FR.pending = null; send(r); } }
    else if (d.ox === 'eq-ready') $('eqDesignWrap').classList.add('ready');
    else if (d.ox === 'eq-height') $('eqEdF').style.height = Math.max(420, Math.min(+d.h || 0, 20000)) + 'px';
    else if (d.ox === 'eq-note') toast(d.text, d.error);
    else if (d.ox === 'eq-closed') leaveDesign();
    else if (d.ox === 'eq-error') { leaveDesign(); M.show(errBox(), d.error); }
    else if (d.ox === 'eq-saved') {
      var f = VIEW.from, msg = savedText(d);
      // new equipment made from a category's list goes into that category
      if (d.added && f && f.level === 'items' && f.cat) {
        M.api('POST', 'equipment/category/' + enc(f.cat), { name: catName(f.cat), add: [d.key], remove: [] })
          .then(function () { leaveDesign(msg.replace(/\.$/, '') + ', in ' + catName(f.cat) + '.'); },
            function (x) { leaveDesign(msg); M.show(errBox(), 'It was not added to ' + catName(f.cat) + ': ' + x.message); });
      } else leaveDesign(msg);
    }
  });

  // ---- import / export (the Studio's equipment file) ---------------------------------------------------------------
  // 24 Dec: Export inside a category: its items with their full drawing, animation and library picture
  // 24 Dec: History — every library change, from Activity
  var HIST = [];
  function histDraw() {
    var find = $('eqHistFind').value.trim().toLowerCase(), body = $('eqHistRows'); body.textContent = '';
    var hit = HIST.filter(function (h) { return !find || (h.summary + ' ' + h.by + ' ' + (h.customer || '')).toLowerCase().indexOf(find) >= 0; });
    hit.forEach(function (h) {
      var tr = document.createElement('tr'), d = new Date(h.at);
      tr.appendChild(M.el('td', null, d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })));
      tr.appendChild(M.el('td', null, h.by));
      tr.appendChild(M.el('td', null, h.summary + (h.customer ? ' (' + h.customer + ')' : '')));
      body.appendChild(tr);
    });
    $('eqHistNote').textContent = !HIST.length ? 'No changes recorded yet. Changes are recorded from 24 Dec 2026.' : !hit.length ? 'Nothing matches the search.' : hit.length + ' of ' + HIST.length + ' changes';
  }
  $('eqHistory').addEventListener('click', function () {
    M.open('eqHist'); $('eqHistFind').value = ''; HIST = []; $('eqHistRows').textContent = ''; $('eqHistNote').textContent = 'Loading…';
    M.api('GET', 'equipment/history').then(function (r) { HIST = r.changes || []; histDraw(); }, function (e) {
      $('eqHistNote').textContent = ''; M.show($('eqHist').querySelector('[data-err]'), (e && e.message) || 'The history could not be loaded.');
    });
  });
  $('eqHistFind').addEventListener('input', histDraw);
  $('eqHist').addEventListener('submit', function (e) { e.preventDefault(); });

  $('eqExport').addEventListener('click', function () {
    var cat = VIEW.level === 'items' && VIEW.cat ? VIEW.cat : '';
    M.api('GET', 'equipment/export' + (cat ? '?category=' + enc(cat) : '')).then(function (file) {
      if (!file.items || !file.items.length) {
        M.show(errBox(), 'Nothing to export: ' + (cat ? catName(cat) + "'s " : 'the ') + (file.builtin || 'library') + (file.builtin ? ' items are' : ' items are') + ' built into the Studio, not made here. Only equipment made with "+ New equipment" or uploaded can be exported.');
        return;
      }
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
      a.download = 'myorbix-equipment' + (cat ? '-' + cat : '') + '.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      M.okMsg('Exported ' + file.items.length + ' item' + (file.items.length === 1 ? '' : 's') + (cat ? ' of ' + catName(cat) : '') + ', with drawings, animations and pictures' + (file.builtin ? ' (' + file.builtin + ' built-in items are not in the file)' : '') + '.');
    }, function (x) { M.show(errBox(), x.message); });
  });
  $('eqImport').addEventListener('click', function () { $('eqFile').value = ''; $('eqFile').click(); });
  $('eqFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (t) {
      var body; try { body = JSON.parse(t); } catch (e) { throw new Error('That file is not JSON.'); }
      var cat = VIEW.level === 'items' && VIEW.cat ? VIEW.cat : ''; // uploaded into the category on screen
      if (cat && body && typeof body === 'object') body.processes = [cat];
      return M.run($('eqView'), $('eqImport'), 'Importing…', function () {
        return M.api('POST', 'equipment/import', body).then(function (r) {
          // items already in the library keep their categories on upload, so add them to this one too
          var again = cat && r.changed && r.ids && r.ids.length ? M.api('POST', 'equipment/category/' + enc(cat), { name: catName(cat), add: r.ids, remove: [] }).then(function () { return r; }) : Promise.resolve(r);
          return again;
        }).then(function (r) {
          return load((cat ? 'Bulk upload to ' + catName(cat) : 'Import') + ': ' + r.added + ' added, ' + r.changed + ' changed' + (r.skipped.length ? ', ' + r.skipped.length + ' skipped (' + r.skipped.slice(0, 3).map(function (s) { return s.id + ': ' + s.reason; }).join('; ') + ')' : '') + '.');
        });
      });
    }).catch(function (x) { M.show(errBox(), x.message); });
  });

  $('eqNew').addEventListener('click', function () { designer('new', null, 'New equipment'); });

  // 24 Dec: "+ New process" (process list) and "+ New category" (a process's categories), saved in the central database
  var adding = 'process';
  function openAdd(what) {
    var f = $('eqPForm');
    if (!f.hidden && adding === what) { f.hidden = true; return; }
    adding = what; $('eqPAdd').textContent = 'Add';
    $('eqPLabel').textContent = what === 'process' ? 'New process' : 'New category of ' + procName(VIEW.p);
    $('eqPName').placeholder = what === 'process' ? 'e.g. Cement Process' : 'e.g. Kiln';
    $('eqPName').value = ''; f.hidden = false; $('eqPName').focus();
  }
  $('eqNewProc').addEventListener('click', function () { openAdd('process'); });
  $('eqNewCat').addEventListener('click', function () { openAdd('category'); });
  $('eqPCancel').addEventListener('click', function () { $('eqPForm').hidden = true; });
  $('eqPForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('eqPName').value.replace(/\s+/g, ' ').trim();
    if (name.length < 2) { M.show(errBox(), 'Give the ' + (adding === 'process' ? 'process' : 'category') + ' a name.'); $('eqPName').focus(); return; }
    var b = $('eqPAdd'); b.disabled = true;
    var call = adding === 'process' ? M.api('POST', 'equipment/process', { name: name })
      : M.api('POST', 'equipment/category', { process: VIEW.p, name: name });
    call.then(function (r) {
      b.disabled = false; $('eqPForm').hidden = true; M.show(errBox(), '');
      return load(r.process ? 'Process "' + r.process.name + '" added. Open its categories to add some.'
        : 'Category "' + r.category.name + '" added. Use its Edit to choose its equipment.');
    }, function (x) { b.disabled = false; M.show(errBox(), x.message); });
  });
  ['eqQ', 'eqProc', 'eqPr', 'eqCat', 'eqShow'].forEach(function (id) { $(id).addEventListener(id === 'eqQ' ? 'input' : 'change', function () { if (VIEW.level === 'items' && S.items) render(); }); });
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
        M.okMsg(c.name + ' gets ' + (r.runs.length ? r.runs.map(function (k) { var p = procState.processes.filter(function (x) { return x.key === k; })[0]; return p ? p.name : k; }).join(', ') : 'every category') + '.');
      });
    });
  });
})();
