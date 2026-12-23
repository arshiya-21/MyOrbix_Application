/* MyOrbix: the Studio's Data sources for a signed-in customer, kept on the MyOrbix server (data_source in the
   customer's own database, /api/data-sources), not inside the drawing. A plant can have several (additives, PLC,
   lab ...). Passwords are typed here, sent once over the customer's session, stored encrypted on the server and
   never sent back. Test connection and the table / column lists ("Add reading") are real: the server connects.
   Classic script, loaded after the Studio's own scripts; it shares their global scope (openModal, esc, $, toast,
   REG, LW, lwRender, renderProps, renderHeader, SRC_TYPES). Only used when window.ORBIX_STUDIO has a customer. */
(function () {
  'use strict';
  if (!(window.ORBIX_STUDIO && window.ORBIX_STUDIO.customer)) return;

  const API = '/api/data-sources';
  const TYPES = [['mysql', 'MySQL / MariaDB'], ['mssql', 'SQL Server'], ['postgres', 'PostgreSQL']];
  const DEFAULT_PORT = { mysql: 3306, mssql: 1433, postgres: 5432 };
  const POLL_S = 5;
  const TIMEOUT_S = 10;

  let list = []; // the customer's sources, as the Studio uses them
  let canEdit = !!window.ORBIX_STUDIO.canEdit;
  let loadError = '';
  const catalogs = {}; // dsId -> tables [{ name, key, cols }]
  const catalogLoading = {};
  const catalogErrors = {};

  async function call(method, url, body) {
    const r = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) throw new Error(data.error || `The server answered ${r.status}.`);
    return data;
  }

  const toStudio = r => ({
    id: 'ds_' + r.id, dsId: r.id, name: r.name, type: r.type, engine: r.engine,
    host: r.host, port: r.port, db: r.database, user: r.user, useTls: r.useTls,
    hasPassword: r.hasPassword, lastTest: r.lastTest, poll: POLL_S, timeout: TIMEOUT_S, server: true,
  });

  async function load() {
    try {
      const d = await call('GET', API);
      list = d.sources.map(toStudio);
      canEdit = !!d.canEdit;
      loadError = '';
    } catch (e) {
      loadError = e.message;
    }
    try { if (typeof renderHeader === 'function') renderHeader(); } catch (e) { /* header not drawn yet */ }
  }

  /* ---- what the Studio calls ---- */
  window.orbixSources = () => list;

  /** Tables of a server source; loaded on first use, then the open screen is drawn again. */
  window.orbixCatalog = function (src) {
    const tables = catalogs[src.dsId];
    if (!tables && !catalogLoading[src.dsId] && !catalogErrors[src.dsId]) loadCatalog(src);
    return [{ name: src.db, label: 'Database', tables: (tables || []).map(t => ({ ...t, label: 'Table' })) }];
  };

  async function loadCatalog(src) {
    catalogLoading[src.dsId] = true;
    try {
      catalogs[src.dsId] = (await call('GET', `${API}/${src.dsId}/catalog`)).tables;
      delete catalogErrors[src.dsId];
    } catch (e) {
      catalogErrors[src.dsId] = e.message;
      toast(`${src.name}: ${e.message}`);
    } finally {
      delete catalogLoading[src.dsId];
    }
    redraw();
  }

  /** Draw the open link wizard or the properties panel again (their table lists come from orbixCatalog). */
  function redraw() {
    try {
      const open = document.getElementById('mbox') && document.getElementById('mbox').offsetParent !== null;
      if (typeof LW !== 'undefined' && LW && open && typeof lwRender === 'function') lwRender();
      else if (typeof renderProps === 'function') renderProps();
    } catch (e) { /* nothing open */ }
  }

  function resultHtml(r, ms) {
    if (!r.ok) return `<span class="tx3">✕ ${esc(r.error || 'Could not connect.')}</span>`;
    const n = r.tableCount == null ? 'tables not readable' : `${r.tableCount} table${r.tableCount === 1 ? '' : 's'}`;
    const warn = r.canWrite ? '<br><span class="tx2">⚠ This account can change data. Use a read-only account for MyOrbix.</span>' : '';
    return `<span class="tx0">✓ Connected · ${ms} ms · ${n}${r.version ? ' · ' + esc(r.version.slice(0, 60)) : ''}</span>${warn}`;
  }

  window.orbixTestSource = async function (s, el) {
    if (!s || !el) return;
    el.innerHTML = '<span class="tx1">Testing…</span>';
    const t0 = performance.now();
    try {
      const r = await call('POST', `${API}/${s.dsId}/test`);
      el.innerHTML = resultHtml(r, Math.round(performance.now() - t0));
      if (r.ok) { delete catalogs[s.dsId]; delete catalogErrors[s.dsId]; }
    } catch (e) {
      el.innerHTML = `<span class="tx3">✕ ${esc(e.message)}</span>`;
    }
  };

  window.orbixSourcesForm = function (back) {
    const cnt = id => Object.values(REG).filter(t => t.link && t.link.src === id).length;
    const last = s => (s.lastTest ? (s.lastTest.ok ? ' · last test OK' : ' · last test failed') : ' · not tested yet');
    const card = s => `<div class="src"><div class="src-h"><span class="src-i">${SRC_TYPES[s.type]?.icon || '🗄'}</span><div style="min-width:0"><b>${esc(s.name)}</b><div class="note mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(SRC_TYPES[s.type]?.n || s.type)} · ${esc(s.host)}:${esc(s.port)} · ${esc(s.db)}</div></div></div>
  <div class="note">${cnt(s.id)} tag(s) linked${last(s)}</div><div class="src-a">${canEdit ? `<button class="sb" data-se="${s.id}">Edit</button>` : ''}<button class="sb" data-st="${s.id}">Test connection</button>${canEdit ? `<button class="lb" data-sd="${s.id}" style="color:var(--crit);margin-left:auto">Delete</button>` : ''}</div><div class="note" id="tst_${s.id}"></div></div>`;
    openModal(
      `<div style="display:flex;align-items:center;gap:10px"><h3 style="margin:0">Data sources</h3><span class="note">Plant databases MyOrbix reads live values from.</span></div>
 ${loadError ? `<div class="note" style="color:var(--crit);margin-top:8px">${esc(loadError)}</div>` : ''}
 <div class="src-g">${list.map(card).join('')}${canEdit ? '<button class="src src-add" id="srcAdd">＋ Add data source</button>' : ''}</div>
 ${!list.length && !canEdit ? '<div class="note" style="margin-top:8px">No data sources yet. Your company admin can add them.</div>' : ''}
 <div class="note" style="margin-top:10px">Data sources belong to your company and are shared by every line. Passwords are stored encrypted on the MyOrbix server; they are never kept in the drawing or shown again. Use a read-only database account.</div>
 <div class="mact">${back ? '<button class="ib" id="srcBack">Back to linking</button>' : ''}<button class="ib pri" id="srcClose">Done</button></div>`,
      'xl',
    );
    $('#srcClose').onclick = () => { closeModal(); renderHeader(); };
    if (back) $('#srcBack').onclick = back;
    if ($('#srcAdd')) $('#srcAdd').onclick = () => orbixSourceEdit(null, back);
    $$('#mbox [data-se]').forEach(b => (b.onclick = () => orbixSourceEdit(b.dataset.se, back)));
    $$('#mbox [data-st]').forEach(b => (b.onclick = () => orbixTestSource(list.find(s => s.id === b.dataset.st), $('#tst_' + b.dataset.st))));
    $$('#mbox [data-sd]').forEach(b => (b.onclick = () => remove(list.find(s => s.id === b.dataset.sd), back)));
  };

  async function remove(s, back) {
    if (!s) return;
    const n = Object.values(REG).filter(t => t.link && t.link.src === s.id).length;
    if (!confirm(`Delete the data source "${s.name}" for your whole company?${n ? `\n${n} reading(s) in this drawing will be unlinked.` : ''}`)) return;
    try {
      await call('DELETE', `${API}/${s.dsId}`);
    } catch (e) {
      toast(e.message);
      return;
    }
    if (n) {
      pushUndo();
      Object.values(REG).forEach(t => { if (t.link && t.link.src === s.id) { delete t.link; t.src = 'Simulated'; } });
      save();
    }
    delete catalogs[s.dsId];
    toast(`Removed ${s.name}${n ? ` · ${n} tag(s) unlinked` : ''}`);
    await load();
    orbixSourcesForm(back);
  }

  window.orbixSourceEdit = function (id, back) {
    const old = id ? list.find(x => x.id === id) : null;
    const s = old
      ? { ...old, password: '' }
      : { name: 'New data source', type: 'mysql', host: '', port: DEFAULT_PORT.mysql, db: '', user: '', password: '', useTls: false };
    const read = () => {
      s.name = $('#sN').value.trim();
      s.type = $('#sT').value;
      s.host = $('#sH').value.trim();
      s.port = +$('#sP').value || DEFAULT_PORT[s.type];
      s.db = $('#sD').value.trim();
      s.user = $('#sU').value.trim();
      s.password = $('#sW').value;
      s.useTls = $('#sL').checked;
    };
    const body = () => ({
      id: old ? old.dsId : undefined, name: s.name, engine: s.type, host: s.host, port: s.port,
      database: s.db, user: s.user, password: s.password || undefined, useTls: s.useTls,
    });
    const draw = () => {
      openModal(`<h3>${old ? 'Edit' : 'Add'} data source</h3>
 <div class="row2" style="margin-top:10px"><div class="fld"><label>Name</label><input id="sN" value="${esc(s.name)}" maxlength="160" placeholder="e.g. Additives database"></div><div class="fld"><label>Type</label><select id="sT">${TYPES.map(([k, n]) => `<option value="${k}" ${s.type === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>
 <div class="row2"><div class="fld"><label>Host / server</label><input id="sH" class="mono" value="${esc(s.host)}" placeholder="192.168.1.20 or sql.plant.local"></div><div class="fld"><label>Port</label><input id="sP" type="number" min="1" max="65535" value="${esc(s.port)}"></div></div>
 <div class="row2"><div class="fld"><label>Database</label><input id="sD" class="mono" value="${esc(s.db)}" maxlength="64"></div><div class="fld"><label>User (read-only account)</label><input id="sU" value="${esc(s.user)}" maxlength="160" autocomplete="off"></div></div>
 <div class="row2"><div class="fld"><label>Password</label><input id="sW" type="password" value="" maxlength="200" autocomplete="new-password" placeholder="${old && old.hasPassword ? 'Saved - leave empty to keep it' : ''}"></div><div class="fld" style="display:flex;align-items:flex-end;padding-bottom:8px"><label style="display:inline-flex;align-items:center;gap:8px;margin:0;font-size:13px;white-space:nowrap;cursor:pointer"><input id="sL" type="checkbox" style="width:auto;height:auto;margin:0" ${s.useTls ? 'checked' : ''}>Use encryption (TLS)</label></div></div>
 <div class="note" id="sTest"></div>
 <div class="mact"><button class="ib" id="sB">Back</button><button class="ib" id="sX">Test connection</button><button class="ib pri" id="sS">Save source</button></div>`);
      $('#sT').onchange = () => { read(); s.port = DEFAULT_PORT[s.type]; draw(); };
      $('#sB').onclick = () => orbixSourcesForm(back);
      $('#sX').onclick = async () => {
        read();
        const el = $('#sTest');
        el.innerHTML = '<span class="tx1">Testing…</span>';
        const t0 = performance.now();
        try {
          el.innerHTML = resultHtml(await call('POST', `${API}/test`, body()), Math.round(performance.now() - t0));
        } catch (e) {
          el.innerHTML = `<span class="tx3">✕ ${esc(e.message)}</span>`;
        }
      };
      $('#sS').onclick = async () => {
        read();
        const btn = $('#sS');
        btn.disabled = true;
        try {
          if (old) await call('PUT', `${API}/${old.dsId}`, body());
          else await call('POST', API, body());
        } catch (e) {
          $('#sTest').innerHTML = `<span class="tx3">✕ ${esc(e.message)}</span>`;
          btn.disabled = false;
          return;
        }
        if (old) { delete catalogs[old.dsId]; delete catalogErrors[old.dsId]; }
        toast(`Saved ${s.name}`);
        await load();
        orbixSourcesForm(back);
      };
    };
    draw();
  };

  load();
})();
