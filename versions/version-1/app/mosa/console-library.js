/* MyOrbix super admin console 24 Dec: Others › Video Library. Sections (one per module) and videos customers watch in
   Library › Videos: a YouTube link, or a video file uploaded to the MyOrbix server. Each video is for the company admin
   and users, or for the company admin only. Uses window.MOSA. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var el = M.el, chip = M.chip;
  var lib = null; // { sections, loose, maxMb }
  var editing = null; // the video being changed, or null for a new one
  var errBox = function () { return $('vlibView').querySelector('.form [data-err]'); };

  function open() {
    M.showOnly('vlibView');
    M.show($('okMsg'), ''); M.show($('pageErr'), '');
    M.shut('vlForm');
    load();
  }
  function load(message) {
    return M.api('GET', 'library').then(function (b) {
      lib = b; renderSections(); renderVideos();
      if (message) M.okMsg(message);
    }, function (x) { M.show(errBox(), x.message); });
  }
  function videos() { return lib.sections.reduce(function (a, s) { return a.concat(s.videos); }, []).concat(lib.loose); }
  function sectionName(id) { var s = lib.sections.filter(function (x) { return x.id === id; })[0]; return s ? s.title : '—'; }

  // ---- sections ---------------------------------------------------------------------------------------------------
  function renderSections() {
    var box = $('vlSections'); box.textContent = '';
    if (!lib.sections.length) { box.appendChild(el('p', 'hint', 'No sections yet. Videos can also stand without one.')); return; }
    lib.sections.forEach(function (s) {
      var row = el('div', 'vl-sec');
      row.appendChild(el('b', null, s.title)); row.appendChild(el('span', null, s.videos.length + (s.videos.length === 1 ? ' video' : ' videos')));
      var ren = el('button', 'btn ghost small', 'Rename'); ren.type = 'button';
      ren.addEventListener('click', function () {
        var t = window.prompt('Section title', s.title); if (t == null || !t.trim() || t.trim() === s.title) return;
        M.run($('vlibView'), ren, '…', function () { return M.api('POST', 'library/sections/' + s.id, { title: t.trim(), sortOrder: s.sortOrder }).then(function () { return load('Section renamed.'); }); });
      });
      var del = el('button', 'btn danger small', 'Delete'); del.type = 'button';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete the section "' + s.title + '"? Its videos stay, without a section.')) return;
        M.run($('vlibView'), del, '…', function () { return M.api('DELETE', 'library/sections/' + s.id).then(function () { return load('Section deleted.'); }); });
      });
      row.appendChild(ren); row.appendChild(del); box.appendChild(row);
    });
  }
  $('vlModules').addEventListener('click', function () {
    M.run($('vlibView'), $('vlModules'), 'Adding…', function () {
      return M.api('POST', 'library/sections/modules', {}).then(function (r) {
        return load(r.added ? r.added + ' module section' + (r.added === 1 ? '' : 's') + ' added.' : 'Every module already has a section.');
      });
    });
  });
  $('vlSecForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = $('vlSecTitle').value.trim(); if (!t) return;
    M.run($('vlibView'), $('vlSecForm').querySelector('button'), 'Adding…', function () {
      return M.api('POST', 'library/sections', { title: t, sortOrder: lib.sections.length }).then(function () { $('vlSecTitle').value = ''; return load('Section "' + t + '" added.'); });
    });
  });

  // ---- videos -----------------------------------------------------------------------------------------------------
  function renderVideos() {
    var tb = $('vlRows'); tb.textContent = '';
    var all = videos().sort(function (a, b) { return (a.sectionId || 0) - (b.sectionId || 0) || a.sortOrder - b.sortOrder || a.title.localeCompare(b.title); });
    if (!all.length) { var tr0 = el('tr'), td0 = el('td', 'empty', 'No videos yet. Add a YouTube link or upload a file.'); td0.colSpan = 6; tr0.appendChild(td0); tb.appendChild(tr0); return; }
    all.forEach(function (v) {
      var tr = el('tr');
      var t = el('td'); t.appendChild(el('b', null, v.title)); if (v.caption) t.appendChild(el('small', 'hint', v.caption.slice(0, 120))); tr.appendChild(t);
      tr.appendChild(el('td', null, sectionName(v.sectionId)));
      var aud = el('td'); aud.appendChild(v.audience === 'admin' ? chip('warn', 'Company admin only') : chip('on', 'Admin and users')); tr.appendChild(aud);
      var src = el('td');
      if (v.source === 'youtube') src.appendChild(chip('on', 'YouTube'));
      else src.appendChild(v.hasFile ? chip('on', 'File · ' + Math.max(1, Math.round(v.fileSize / 1048576)) + ' MB') : chip('warn', 'File not uploaded'));
      tr.appendChild(src);
      tr.appendChild(el('td', 'mono', String(v.sortOrder)));
      var act = el('td', 'eq-act');
      var ed = el('button', 'btn ghost small', 'Edit'); ed.type = 'button'; ed.addEventListener('click', function () { form(v); }); act.appendChild(ed);
      var del = el('button', 'btn danger small', 'Delete'); del.type = 'button';
      del.addEventListener('click', function () {
        if (!window.confirm('Delete "' + v.title + '"? Customers no longer see it' + (v.hasFile ? ', and its file is removed from the server' : '') + '.')) return;
        M.run($('vlibView'), del, '…', function () { return M.api('DELETE', 'library/videos/' + v.id).then(function () { return load('"' + v.title + '" deleted.'); }); });
      });
      act.appendChild(del); tr.appendChild(act); tb.appendChild(tr);
    });
  }

  function sourceShown() {
    var file = $('vlSource').value === 'file';
    $('vlYtRow').hidden = file; $('vlFileRow').hidden = !file;
  }
  function form(v) {
    editing = v || null;
    $('vlFormTitle').textContent = v ? 'Change video' : 'Add video';
    var sel = $('vlSection'); sel.textContent = '';
    [[ '', 'No section' ]].concat(lib.sections.map(function (s) { return [String(s.id), s.title]; })).forEach(function (o) { var opt = el('option', null, o[1]); opt.value = o[0]; sel.appendChild(opt); });
    $('vlTitle').value = v ? v.title : ''; $('vlCaption').value = v ? v.caption : '';
    sel.value = v && v.sectionId ? String(v.sectionId) : (lib.sections[0] && !v ? String(lib.sections[0].id) : '');
    $('vlSource').value = v ? v.source : 'youtube';
    $('vlYt').value = v && v.youtubeId ? 'https://www.youtube.com/watch?v=' + v.youtubeId : '';
    $('vlOrder').value = v ? v.sortOrder : videos().length;
    $('vlFile').value = ''; $('vlProg').hidden = true;
    $('vlFileHint').textContent = (v && v.hasFile ? 'A file is uploaded (' + Math.round(v.fileSize / 1048576) + ' MB). Choose another only to replace it. ' : '') + 'MP4, WebM, OGG or MOV, up to ' + (lib.maxMb || 1024) + ' MB. MP4 (H.264) plays in every browser.';
    M.show($('vlForm').querySelector('[data-err]'), '');
    sourceShown();
    M.open('vlForm'); $('vlTitle').focus(); // 24 Dec: the form is a side panel of the new console
  }
  $('vlSource').addEventListener('change', sourceShown);
  $('vlAdd').addEventListener('click', function () { form(null); });

  function upload(id, file) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('PUT', '/mosa/api/library/videos/' + id + '/file');
      x.withCredentials = true;
      x.setRequestHeader('Content-Type', file.type || 'video/mp4');
      var bar = $('vlProg'); bar.hidden = false; bar.value = 0;
      x.upload.onprogress = function (e) { if (e.lengthComputable) bar.value = Math.round(e.loaded * 100 / e.total); };
      x.onload = function () {
        var b = {}; try { b = JSON.parse(x.responseText); } catch (e) {}
        if (x.status >= 200 && x.status < 300) resolve(b); else reject(new Error(b.error || 'The upload failed (' + x.status + ').'));
      };
      x.onerror = function () { reject(new Error('The upload failed: the connection dropped.')); };
      x.send(file);
    });
  }

  $('vlForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var file = $('vlSource').value === 'file' ? $('vlFile').files[0] : null;
    if ($('vlSource').value === 'file' && !file && !(editing && editing.hasFile && editing.source === 'file')) {
      M.show($('vlForm').querySelector('[data-err]'), 'Choose the video file to upload.'); return;
    }
    if (file && lib.maxMb && file.size > lib.maxMb * 1048576) { M.show($('vlForm').querySelector('[data-err]'), 'The video is larger than ' + lib.maxMb + ' MB.'); return; }
    var body = { title: $('vlTitle').value, caption: $('vlCaption').value, source: $('vlSource').value, youtube: $('vlYt').value,
      sectionId: $('vlSection').value, sortOrder: Number($('vlOrder').value) || 0 };
    M.run($('vlForm'), $('vlSave'), file ? 'Uploading…' : 'Saving…', function () {
      var save = editing ? M.api('POST', 'library/videos/' + editing.id, body).then(function () { return editing.id; })
        : M.api('POST', 'library/videos', body).then(function (r) { return r.id; });
      return save.then(function (id) {
        if (!editing) editing = { id: id, source: body.source }; // a failed upload can be retried without a second video
        return file ? upload(id, file) : null;
      }).then(function () {
        M.shut('vlForm');
        return load('"' + body.title + '" saved. ' + (/^\s*administration\s*$/i.test(($('vlSection').selectedOptions[0] || {}).text || '') ? 'Company admins' : 'Company admins and their users') + ' see it in Library › Videos.');
      });
    });
  });

  $('vlibBtn').addEventListener('click', open);
})();
