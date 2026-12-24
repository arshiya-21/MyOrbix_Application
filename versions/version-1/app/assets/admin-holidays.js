/* Holidays, as SandMan /customer/holidays: one weekly holiday, a line filter, a month calendar and a list of the year.
   Click a day to add a holiday, or a holiday to change or delete it. Data: /api/holidays (see server/admin-api.mjs).
   Shift names come from Administration › Shift configuration (kept in the browser); "All" means every shift. */
(function () {
  'use strict';
  var A = window.ADM;
  var $ = A.$;
  var esc = A.esc;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DEFAULT_SHIFTS = ['Shift A', 'Shift B', 'Shift C'];
  var st = { year: 0, month: 0, line: 0, data: null, edit: null, date: '', view: 'month' };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) { return y + '-' + pad(m + 1) + '-' + pad(d); }
  function todayIso() { var t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()); }
  function nice(d) { var p = d.split('-'); return p[2] + '-' + SHORT[Number(p[1]) - 1] + '-' + p[0]; }
  function weekdayOf(d) { var p = d.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
  function lineName(pkey) { var l = (st.data.lines || []).filter(function (x) { return x.pkey === pkey; })[0]; return l ? l.name : 'Line ' + pkey; }

  /** Shift names from the app's Shift configuration (any open frame of the MyOrbix app), else A/B/C. */
  function shiftNames() {
    var s = A.shell();
    var wins = s ? [s].concat([].slice.call(s.frames || [])) : [];
    for (var i = 0; i < wins.length; i++) {
      try { var n = wins[i].oxShiftNames && wins[i].oxShiftNames(); if (n && n.length) return n; } catch (e) { /* other site: skip */ }
    }
    return DEFAULT_SHIFTS;
  }

  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js)
  window.addEventListener('orbix-db-change', function (e) {
    if ((e.detail && e.detail.path || '').indexOf('/api/holidays') !== 0 || (A.dirty && A.dirty()) || document.querySelector('dialog[open]') || !document.getElementById('cal') || !st.data) return;
    load();
  });
  function load() {
    var cal = $('cal');
    cal.setAttribute('aria-busy', 'true');
    return A.api('GET', '/api/holidays?year=' + st.year + '&line=' + st.line).then(function (d) {
      st.data = d;
      drawControls();
      draw();
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { cal.removeAttribute('aria-busy'); });
  }

  function drawControls() {
    var d = st.data;
    $('hwDay').innerHTML = '<option value="">None</option>' + d.weekdays.map(function (w) {
      return '<option value="' + w + '"' + (w === d.weekly ? ' selected' : '') + '>' + w.charAt(0).toUpperCase() + w.slice(1) + '</option>';
    }).join('');
    $('hwSave').hidden = true;
    $('hlLineBox').hidden = (d.lines || []).length < 2; // as SandMan: the line choice shows only with more than one line
    $('hlLine').innerHTML = '<option value="0">All lines</option>' + (d.lines || []).map(function (l) {
      return '<option value="' + l.pkey + '"' + (l.pkey === st.line ? ' selected' : '') + '>' + esc(l.name) + '</option>';
    }).join('');
  }

  function eventsOn(date) {
    var list = st.data.holidays.filter(function (h) { return h.date === date; });
    var weekly = st.data.weekly && st.data.weekdays.indexOf(st.data.weekly) === weekdayOf(date);
    return { list: list, weekly: weekly && !list.length };
  }
  function evLabel(h) {
    var shifts = h.shifts.join(', ');
    var text = h.holiday + (shifts === 'All' ? '' : ' (' + shifts + ')');
    return st.line === 0 && h.linePkey ? text + ' · ' + lineName(h.linePkey) : text;
  }

  /** Holidays as a table: the whole year, or one month under the small phone calendar. */
  function table(list) {
    return '<table class="grid stack"><thead><tr><th>Holiday</th><th>Date</th><th>Day</th><th>Shifts</th><th>Line</th><th>Worked</th><th><span class="vh">Actions</span></th></tr></thead><tbody>' + list.map(function (h) {
      return '<tr><td><button type="button" class="rec" data-h="' + h.pkey + '">' + esc(h.holiday) + '</button></td><td class="nw">' + nice(h.date) + '</td><td class="lg">' + LONG[weekdayOf(h.date)] + '</td><td>' +
        esc(h.shifts.join(', ') === 'All' ? 'All shifts' : h.shifts.join(', ')) + '</td><td>' + esc(h.linePkey ? lineName(h.linePkey) : 'All lines') + '</td><td>' + (h.isWorked ? '<span class="st stop">Worked</span>' : '') +
        '</td><td class="do"><button type="button" class="btn ghost sm" data-h="' + h.pkey + '" aria-label="Edit ' + esc(h.holiday) + '">Edit</button></td></tr>';
    }).join('') + '</tbody></table>';
  }
  function draw() {
    var year = st.view === 'year';
    $('vMonth').setAttribute('aria-pressed', String(!year));
    $('vYear').setAttribute('aria-pressed', String(year));
    $('cal').hidden = $('hKey').hidden = year;
    if (!year) { drawCal(); return; }
    var list = st.data.holidays.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    $('calTitle').textContent = st.year;
    $('hList').className = '';
    $('hList').innerHTML = list.length ? table(list) : '<p class="empty">No holidays added for ' + st.year + ' yet.</p>';
  }

  function drawCal() {
    var y = st.year;
    var m = st.month;
    $('calTitle').textContent = MONTHS[m] + ' ' + y;
    var first = new Date(y, m, 1).getDay();
    var days = new Date(y, m + 1, 0).getDate();
    var today = todayIso();
    var html = DAYS.map(function (d) { return '<div class="wd" role="columnheader">' + d + '</div>'; }).join('');
    var cells = Math.ceil((first + days) / 7) * 7;
    for (var c = 0; c < cells; c++) {
      var dn = c - first + 1;
      if (dn < 1 || dn > days) { html += '<div class="d out" aria-hidden="true"></div>'; continue; }
      var date = iso(y, m, dn);
      var ev = eventsOn(date);
      var chips = ev.list.map(function (h) {
        return '<span class="ev' + (h.isWorked ? ' wrk' : '') + '" data-h="' + h.pkey + '" title="' + esc(evLabel(h)) + '">' + esc(evLabel(h)) + '</span>';
      }).join('') + (ev.weekly ? '<span class="ev wk">Weekly holiday</span>' : '');
      var label = nice(date) + (ev.list.length ? ', ' + ev.list.map(evLabel).join('; ') : ev.weekly ? ', weekly holiday' : '');
      html += '<button type="button" role="gridcell" class="d' + (date === today ? ' today' : '') + (ev.weekly ? ' rest' : '') + '" data-d="' + date + '" aria-label="' + esc(label) + '">' +
        '<span class="n">' + dn + '</span>' + chips + '</button>';
    }
    $('cal').innerHTML = html;
    var month = iso(y, m, 1).slice(0, 7);
    var list = st.data.holidays.filter(function (h) { return h.date.slice(0, 7) === month; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    $('hList').className = 'mlist'; // shown on a phone only, where the calendar cells are too small for names
    $('hList').innerHTML = list.length ? table(list) : '<p class="empty">No holidays in ' + MONTHS[m] + '.</p>';
  }

  function goMonth(delta) {
    var y = st.year;
    if (st.view === 'year') { st.year += delta; load(); return; }
    st.month += delta;
    if (st.month < 0) { st.month = 11; st.year--; }
    if (st.month > 11) { st.month = 0; st.year++; }
    if (st.year !== y) load(); else draw();
  }

  // ---- the Add / Update Holiday dialog ---------------------------------------------------------
  function drawShifts(chosen) {
    var all = !chosen || chosen.indexOf('All') >= 0;
    var names = shiftNames();
    (chosen || []).forEach(function (s) { if (s !== 'All' && names.indexOf(s) < 0) names = names.concat([s]); });
    $('hShifts').innerHTML = '<label class="tick"><input type="checkbox" value="All" id="hAllShifts"' + (all ? ' checked' : '') + '><span>All shifts</span></label>' +
      names.map(function (n) {
        return '<label class="tick"><input type="checkbox" value="' + esc(n) + '"' + (!all && chosen.indexOf(n) >= 0 ? ' checked' : '') + (all ? ' disabled' : '') + '><span>' + esc(n) + '</span></label>';
      }).join('');
  }

  function openDialog(date, h) {
    st.edit = h || null;
    st.date = date;
    var weeklyDay = st.data.weekly && st.data.weekdays.indexOf(st.data.weekly) === weekdayOf(date);
    $('hDlgT').textContent = h ? 'Edit holiday' : 'Add holiday';
    $('hDel').hidden = !h;
    $('hDate').value = date;
    $('hText').value = h ? h.holiday : '';
    $('hWorked').checked = Boolean(h && h.isWorked);
    $('hWorkedRow').hidden = !(h || weeklyDay); // as SandMan: only on the weekly holiday or when changing one
    $('hLineRow').hidden = (st.data.lines || []).length < 2;
    $('hLine').innerHTML = '<option value="0">All lines</option>' + (st.data.lines || []).map(function (l) { return '<option value="' + l.pkey + '">' + esc(l.name) + '</option>'; }).join('');
    $('hLine').value = String((h ? h.linePkey : st.line) || 0);
    A.check($('hForm'), []);
    drawShifts(h ? h.shifts : null);
    A.flash('', '', $('hMsg'));
    $('hDlg').showModal();
    $('hText').focus();
  }

  $('hShifts').addEventListener('change', function (e) {
    if (e.target.value !== 'All') return;
    [].forEach.call($('hShifts').querySelectorAll('input:not([value="All"])'), function (i) { i.disabled = e.target.checked; if (e.target.checked) i.checked = false; });
  });

  $('hForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = $('hText').value.trim();
    var date = $('hDate').value;
    var shifts = [].map.call($('hShifts').querySelectorAll('input:checked'), function (i) { return i.value; });
    var bad = [];
    if (!text) bad.push([$('hText'), 'Enter the holiday']);
    if (!date) bad.push([$('hDate'), 'Choose a date']);
    if (!A.check(e.target, bad)) return;
    if (!shifts.length) { A.flash('Tick at least one shift, or All shifts.', 'err', $('hMsg')); $('hAllShifts').focus(); return; }
    A.flash('', '', $('hMsg'));
    var h = st.edit;
    var body = { date: date, holiday: text, shifts: shifts, isWorked: !$('hWorkedRow').hidden && $('hWorked').checked, linePkey: Number($('hLine').value) || 0 };
    var btn = $('hSave');
    A.busy(btn, true);
    A.api('POST', '/api/holidays' + (h ? '/' + h.pkey : ''), body).then(function () {
      $('hDlg').close();
      A.flash(text + (h ? ' saved.' : ' added on ' + nice(date) + '.'));
      st.year = Number(date.slice(0, 4)); st.month = Number(date.slice(5, 7)) - 1;
      return load();
    }).catch(function (x) { A.flash(x.message, 'err', $('hMsg')); }).then(function () { A.busy(btn, false); });
  });

  $('hDel').addEventListener('click', function () {
    var h = st.edit;
    if (!h) return;
    $('hDlg').close();
    A.ask({ title: 'Delete ' + h.holiday + '?', text: nice(h.date) + ' becomes a normal day again.', yes: 'Delete', danger: true }).then(function (yes) {
      if (!yes) return;
      A.api('POST', '/api/holidays/' + h.pkey + '/delete', {}).then(function () { A.flash(h.holiday + ' deleted.'); return load(); })
        .catch(function (x) { A.flash(x.message, 'err'); });
    });
  });
  $('hCancel').addEventListener('click', function () { $('hDlg').close(); });

  // ---- page controls -----------------------------------------------------------------------------
  $('cal').addEventListener('click', function (e) {
    var chip = e.target.closest('[data-h]');
    var day = e.target.closest('[data-d]');
    if (!day) return;
    var h = chip ? st.data.holidays.filter(function (x) { return x.pkey === Number(chip.dataset.h); })[0] : null;
    openDialog(day.dataset.d, h);
  });
  $('hDate').addEventListener('change', function () { // a day that is the weekly holiday may be marked as worked
    var d = this.value;
    $('hWorkedRow').hidden = !(st.edit || (d && st.data.weekly && st.data.weekdays.indexOf(st.data.weekly) === weekdayOf(d)));
  });
  $('hList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-h]');
    var h = b && st.data.holidays.filter(function (x) { return x.pkey === Number(b.dataset.h); })[0];
    if (h) openDialog(h.date, h);
  });
  $('hAdd').addEventListener('click', function () {
    if (!st.data) return;
    var t = todayIso();
    openDialog(st.view === 'month' && t.slice(0, 7) !== iso(st.year, st.month, 1).slice(0, 7) ? iso(st.year, st.month, 1) : t, null);
  });
  ['month', 'year'].forEach(function (v) { $(v === 'year' ? 'vYear' : 'vMonth').addEventListener('click', function () { st.view = v; if (st.data) draw(); }); });
  $('hwDay').addEventListener('change', function () { $('hwSave').hidden = this.value === (st.data.weekly || ''); });
  $('hwForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var day = $('hwDay').value;
    var btn = e.target.querySelector('[type=submit]');
    A.busy(btn, true);
    A.api('POST', '/api/holidays/weekly', { weekday: day }).then(function () {
      A.flash(day ? 'Weekly holiday saved: every ' + day.charAt(0).toUpperCase() + day.slice(1) + '.' : 'Weekly holiday removed.');
      return load();
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { A.busy(btn, false); });
  });
  $('hlLine').addEventListener('change', function (e) { st.line = Number(e.target.value) || 0; load(); });
  $('calPrev').addEventListener('click', function () { goMonth(-1); });
  $('calNext').addEventListener('click', function () { goMonth(1); });
  $('calToday').addEventListener('click', function () {
    var t = new Date();
    var reload = t.getFullYear() !== st.year;
    st.year = t.getFullYear();
    st.month = t.getMonth();
    if (reload) load(); else draw();
  });

  A.page('holidays', {
    open: function () {
      var t = new Date();
      if (!st.year) { st.year = t.getFullYear(); st.month = t.getMonth(); }
      $('calTitle').textContent = MONTHS[st.month] + ' ' + st.year;
      load();
    }
  });
})();
