/* Holidays, as SandMan /customer/holidays: one weekly holiday, a foundry-line filter, and a month calendar.
   Click a day to add a holiday, or a holiday to change or delete it. Data: /api/holidays (see server/admin-api.mjs).
   Shift names come from Administration › Shift configuration (kept in the browser); "All" means every shift. */
(function () {
  'use strict';
  var A = window.ADM;
  var $ = A.$;
  var esc = A.esc;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var DEFAULT_SHIFTS = ['Shift A', 'Shift B', 'Shift C'];
  var st = { year: 0, month: 0, line: 0, data: null, edit: null, date: '' };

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
    if ((e.detail && e.detail.path || '').indexOf('/api/holidays') !== 0 || document.querySelector('dialog[open]') || !document.getElementById('cal')) return;
    load();
  });
  function load() {
    var cal = $('cal');
    cal.setAttribute('aria-busy', 'true');
    return A.api('GET', '/api/holidays?year=' + st.year + '&line=' + st.line).then(function (d) {
      st.data = d;
      drawControls();
      drawCal();
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { cal.removeAttribute('aria-busy'); });
  }

  function drawControls() {
    var d = st.data;
    $('hwDay').innerHTML = '<option value="">None</option>' + d.weekdays.map(function (w) {
      return '<option value="' + w + '"' + (w === d.weekly ? ' selected' : '') + '>' + w.charAt(0).toUpperCase() + w.slice(1) + '</option>';
    }).join('');
    $('hlLineBox').hidden = (d.lines || []).length < 2; // as SandMan: the line choice shows only with more than one line
    $('hlLine').innerHTML = '<option value="0">All</option>' + (d.lines || []).map(function (l) {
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
    var text = (shifts === 'All' ? '' : '(' + shifts + ') ') + h.holiday;
    return st.line === 0 && h.linePkey ? text + ' · ' + lineName(h.linePkey) : text;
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
      html += '<button type="button" role="gridcell" class="d' + (date === today ? ' today' : '') + '" data-d="' + date + '" aria-label="' + esc(label) + '">' +
        '<span class="n">' + dn + '</span>' + chips + '</button>';
    }
    $('cal').innerHTML = html;
  }

  function goMonth(delta) {
    var y = st.year;
    st.month += delta;
    if (st.month < 0) { st.month = 11; st.year--; }
    if (st.month > 11) { st.month = 0; st.year++; }
    if (st.year !== y) load(); else drawCal();
  }

  // ---- the Add / Update Holiday dialog ---------------------------------------------------------
  function drawShifts(chosen) {
    var all = !chosen || chosen.indexOf('All') >= 0;
    var names = shiftNames();
    (chosen || []).forEach(function (s) { if (s !== 'All' && names.indexOf(s) < 0) names = names.concat([s]); });
    $('hShifts').innerHTML = '<label class="tick"><input type="checkbox" value="All"' + (all ? ' checked' : '') + '> All</label>' +
      names.map(function (n) {
        return '<label class="tick"><input type="checkbox" value="' + esc(n) + '"' + (!all && chosen.indexOf(n) >= 0 ? ' checked' : '') + (all ? ' disabled' : '') + '> ' + esc(n) + '</label>';
      }).join('');
  }

  function openDialog(date, h) {
    st.edit = h || null;
    st.date = date;
    var weeklyDay = st.data.weekly && st.data.weekdays.indexOf(st.data.weekly) === weekdayOf(date);
    $('hDlgT').textContent = h || weeklyDay ? 'Update Holiday' : 'Add Holiday';
    $('hSave').textContent = h ? 'Update' : 'Save';
    $('hDel').hidden = !h;
    $('hDate').value = nice(date);
    $('hText').value = h ? h.holiday : '';
    $('hWorked').checked = Boolean(h && h.isWorked);
    $('hWorkedRow').hidden = !(h || weeklyDay); // as SandMan: only on the weekly holiday or when changing one
    var line = h ? h.linePkey : st.line;
    $('hLineRow').hidden = (st.data.lines || []).length < 2;
    $('hLine').textContent = line ? lineName(line) : 'All lines';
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
    if (!text) { A.flash('Type the holiday, for example "Pongal".', 'err', $('hMsg')); return; }
    var shifts = [].filter.call($('hShifts').querySelectorAll('input:checked'), function (i) { return true; }).map(function (i) { return i.value; });
    var h = st.edit;
    var body = { date: st.date, holiday: text, shifts: shifts.length ? shifts : ['All'], isWorked: $('hWorked').checked, linePkey: h ? h.linePkey : st.line };
    var btn = $('hSave');
    A.busy(btn, true);
    A.api('POST', '/api/holidays' + (h ? '/' + h.pkey : ''), body).then(function () {
      $('hDlg').close();
      A.flash(h ? 'Holiday updated.' : 'Holiday added.');
      return load();
    }).catch(function (x) { A.flash(x.message, 'err', $('hMsg')); }).then(function () { A.busy(btn, false); });
  });

  $('hDel').addEventListener('click', function () {
    var h = st.edit;
    if (!h || !window.confirm('Delete the holiday "' + h.holiday + '" on ' + nice(h.date) + '?')) return;
    A.api('POST', '/api/holidays/' + h.pkey + '/delete', {}).then(function () {
      $('hDlg').close();
      A.flash('Holiday deleted.');
      return load();
    }).catch(function (x) { A.flash(x.message, 'err', $('hMsg')); });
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
    if (reload) load(); else drawCal();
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
