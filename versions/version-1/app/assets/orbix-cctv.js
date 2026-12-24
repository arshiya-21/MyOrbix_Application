/*! MyOrbix — CCTV cameras per process area
 *  Administration › CCTV cameras: add cameras, assign each to a process area (Area Box), several per area.
 *  Publish view: open an area (click it) → a "CCTV" button in the area bar → the live Digital Loop in the upper half,
 *  that area's camera feeds in the lower half. Each feed has a full-screen button. Esc closes the cameras.
 *  Streaming: foundry cameras / NVRs send RTSP, which browsers cannot play. A media relay on the MPM Gateway PC
 *  (go2rtc or MediaMTX) converts RTSP to WebRTC; MyOrbix only shows the relay's player page. Camera user names and
 *  passwords stay in the relay configuration on the gateway — they are never stored in ORBIX.
 *  A camera with no stream set plays a DEMO clip (clearly labelled) so the layout can be shown before the relay exists.
 *  Data (saved with the loop): DOC.cctv = { relay: { type: 'go2rtc' | 'mediamtx' | 'url', base }, cams: [...] }
 *    cam: { id, name, area (Area Box id), stream (relay stream / path name, or full player URL), on, demo } */
(function () {
  if (typeof DOC === 'undefined') return;
  const $q = s => document.querySelector(s);
  const H = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const zones = () => (typeof afZones === 'function' ? afZones() : DOC.blocks.filter(b => b.type === 'areaBox'));
  const zname = z => (typeof afName === 'function' ? afName(z) : z.name);

  function cfg() {
    const C = (DOC.cctv = DOC.cctv || {});
    C.relay = C.relay || { type: 'go2rtc', base: '' };
    const REAL = typeof ORBIX_REAL === 'string' && ORBIX_REAL;
    if (REAL) {
      // MyOrbix customer: only cameras they set up; demo cameras saved earlier are dropped
      C.cams = Array.isArray(C.cams) ? C.cams.filter(c => c.stream || !c.demo) : [];
      C.cams.forEach(c => delete c.demo);
      return C;
    }
    if (!Array.isArray(C.cams)) {
      C.cams = [];
      // demo set: cameras on the areas whose names match, playing the demo clips
      const Z = zones(),
        find = re => Z.find(z => re.test(zname(z)));
      const seed = [
        [/mould|mold/i, 'CAM-M1', 'Moulding line 1', 2],
        [/mould|mold/i, 'CAM-M2', 'Moulding line 2', 3],
        [/muller|mixer/i, 'CAM-S1', 'Sand muller', 1],
        [/prep/i, 'CAM-P1', 'Sand preparation', 1],
      ];
      seed.forEach(([re, id, nm, d], i) => {
        const z = find(re);
        if (z) C.cams.push({ id: 'cam' + (i + 1), name: id + ' · ' + nm, area: z.id, stream: '', on: true, demo: d });
      });
    }
    // demo: at least one camera on every process area
    if (C.seedV !== 2) {
      C.seedV = 2;
      zones().forEach((z, i) => {
        if (C.cams.some(c => c.area === z.id)) return;
        const nm = zname(z).replace(/^[A-Z]\s*·\s*/, '');
        C.cams.push({ id: 'camz' + z.id, name: 'CAM-' + (C.cams.length + 1) + ' · ' + nm.charAt(0) + nm.slice(1).toLowerCase(), area: z.id, stream: '', on: true, demo: (i % 3) + 1 });
      });
    }
    return C;
  }
  const camsOf = areaId => cfg().cams.filter(c => c.on !== false && c.area === areaId);
  function playerUrl(c) {
    const R = cfg().relay,
      s = String(c.stream || '').trim();
    if (!s) return null;
    if (/^https?:\/\//i.test(s)) return s; // full player URL
    const base = String(R.base || '').replace(/\/+$/, '');
    if (!base) return null;
    if (R.type === 'mediamtx') return `${base}/${encodeURIComponent(s)}/`;
    return `${base}/stream.html?src=${encodeURIComponent(s)}&mode=webrtc,mse`; // go2rtc
  }

  /* ---------- full screen: the same button (or double-click, or Esc) brings the tile back ---------- */
  const FS_IN = '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    FS_OUT = '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>';
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  function fsToggle(t) {
    if (!t) return;
    const cur = fsEl();
    // only leave full screen when a camera is the full-screen element (Publish itself may be full screen)
    if (cur && cur.classList && cur.classList.contains('cctv-t')) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (t.requestFullscreen || t.webkitRequestFullscreen || (() => {})).call(t);
  }
  // a camera tile leaving full screen must not end the Publish view (the studio leaves Publish when full screen ends)
  document.addEventListener(
    'fullscreenchange',
    e => {
      if (e.target && e.target.classList && e.target.classList.contains('cctv-t') && !fsEl()) {
        window.CCTV_FS_EXIT = true;
        setTimeout(() => (window.CCTV_FS_EXIT = false), 300);
      }
    },
    true,
  );
  function fsSync() {
    const on = fsEl();
    document.querySelectorAll('#cctvPane .cctv-fs').forEach(b => {
      const mine = on && on.contains(b);
      b.querySelector('svg').innerHTML = mine ? FS_OUT : FS_IN;
      b.title = mine ? 'Exit full screen (Esc)' : 'Full screen (or double-click the picture)';
    });
  }
  document.addEventListener('fullscreenchange', fsSync);
  document.addEventListener('webkitfullscreenchange', fsSync);

  /* demo clips: turned into blob URLs once (a 1 MB data: URL in every <video> is slow to parse and decode) */
  const BLOB = {};
  function demoSrc(d) {
    const D = window.CCTV_DEMO;
    if (!D || !D.length) return null;
    const i = ((d || 1) - 1) % D.length;
    if (!BLOB[i]) {
      try {
        const [head, b64] = D[i].split(',');
        const bin = atob(b64),
          u8 = new Uint8Array(bin.length);
        for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
        BLOB[i] = URL.createObjectURL(new Blob([u8], { type: head.slice(5).split(';')[0] }));
      } catch (e) {
        BLOB[i] = D[i];
      }
    }
    return BLOB[i];
  }
  // videos stop decoding while the tab is hidden
  document.addEventListener('visibilitychange', () => {
    document.querySelectorAll('#cctvPane video').forEach(v => (document.hidden ? v.pause() : v.play().catch(() => {})));
  });

  /* ---------- split view ---------- */
  let OPEN = null; // area id shown
  function pane() {
    let p = document.getElementById('cctvPane');
    const cw = document.getElementById('cwrap');
    if (!p && cw) {
      p = document.createElement('section');
      p.id = 'cctvPane';
      p.className = 'cctv-pane';
      cw.insertAdjacentElement('afterend', p);
      p.addEventListener('pointerdown', e => e.stopPropagation());
      p.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.fs) {
          const t = document.getElementById('cct_' + b.dataset.fs);
          fsToggle(t);
        }
        if (b.id === 'cctvX') close();
        if (b.dataset.lay && OPEN) {
          cfg().layout = b.dataset.lay;
          typeof save === 'function' && save();
          open(OPEN);
        }
      });
      p.addEventListener('dblclick', e => {
        const t = e.target.closest('.cctv-t');
        fsToggle(t);
      });
    }
    return p;
  }
  function tile(c) {
    const url = playerUrl(c),
      demo = !url && !(typeof ORBIX_REAL === 'string' && ORBIX_REAL) ? demoSrc(c.demo) : null;
    const body = url
      ? `<iframe src="${H(url)}" allow="autoplay; fullscreen" referrerpolicy="no-referrer" title="${H(c.name)}"></iframe>`
      : demo
        ? `<video src="${demo}" autoplay muted loop playsinline></video>`
        : `<div class="cctv-none">No stream set<br><small>Administration › CCTV cameras</small></div>`;
    return `<div class="cctv-t" id="cct_${H(c.id)}">${body}
 <span class="cctv-n">${H(c.name)}</span>
 <span class="cctv-r">${url ? '<span class="cctv-live">● LIVE</span>' : demo ? '<span class="cctv-demo">DEMO</span>' : ''}<button class="cctv-fs" data-fs="${H(c.id)}" title="Full screen (or double-click the picture)" aria-label="Full screen"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></span>
 <span class="cctv-clk" data-clk></span></div>`;
  }
  function open(areaId) {
    const z = DOC.blocks.find(b => b.id === areaId);
    const L = camsOf(areaId);
    const p = pane();
    if (!p || !z) return;
    OPEN = areaId;
    const LAY = ['side', 'below', 'strip', 'pip'].includes(cfg().layout) ? cfg().layout : 'side';
    const side = LAY !== 'below';
    const n = Math.max(1, L.length),
      cols = LAY === 'side' ? 1 : LAY === 'pip' ? Math.min(n, 2) : n <= 3 ? n : n === 4 ? 2 : 3;
    document.body.classList.remove('cctv-side', 'cctv-strip', 'cctv-pip');
    if (LAY !== 'below') document.body.classList.add('cctv-' + LAY);
    const LB = [['side', '◨', 'Beside the loop'], ['below', '⬓', 'Below the loop'], ['strip', '▭', 'Thin strip below'], ['pip', '⧉', 'Floating window over the loop']];
    const laySel = `<span class="cctv-seg">${LB.map(([k, i, t]) => `<button class="ib${k === LAY ? ' on' : ''}" data-lay="${k}" title="${t}">${i}</button>`).join('')}</span>`;
    p.innerHTML = `<div class="cctv-grip" id="cctvGrip" title="Drag to resize"></div><div class="cctv-hd"><b>📹 CCTV · ${H(zname(z))}</b><span>${L.length} camera${L.length === 1 ? '' : 's'}</span>${laySel}<button class="ib" id="cctvX" title="Close cameras (Esc)">✕ Close</button></div>
<div class="cctv-g${!side && L.length === 1 ? ' one' : ''}" style="${LAY === 'strip' ? '' : `grid-template-columns:${!side && L.length === 1 ? 'auto' : `repeat(${cols},minmax(0,1fr))`}`}">${L.map(tile).join('') || '<div class="cctv-none">No cameras assigned to this area.<br><small>Administration › CCTV cameras</small></div>'}</div>`;
    document.body.classList.add('cctv-on');
    grip();
    refit();
    btn();
  }
  function close() {
    OPEN = null;
    document.body.classList.remove('cctv-on', 'cctv-side', 'cctv-strip', 'cctv-pip');
    const p = document.getElementById('cctvPane');
    if (p) p.innerHTML = '';
    refit();
    btn();
  }
  window.cctvOpen = open;
  window.cctvCfg = cfg;
  window.cctvClose = close;
  function refit() {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        try {
          if (typeof afRefit === 'function' && afRefit()) return;
          if (typeof presentFit === 'function' && typeof PRESENT !== 'undefined' && PRESENT) presentFit();
        } catch (e) {}
      }),
    );
  }
  function grip() {
    const g = document.getElementById('cctvGrip');
    if (!g) return;
    g.onpointerdown = e => {
      e.preventDefault();
      const ctr = document.querySelector('.center').getBoundingClientRect();
      const side = document.body.classList.contains('cctv-side');
      const mv = ev => {
        if (side) {
          const w = Math.round(Math.min(ctr.width - 360, Math.max(260, ctr.right - ev.clientX)));
          document.documentElement.style.setProperty('--cctvW', w + 'px');
        } else {
          const h = Math.round(Math.min(ctr.height - 160, Math.max(160, ctr.bottom - ev.clientY)));
          document.documentElement.style.setProperty('--cctvH', h + 'px');
        }
      };
      const up = () => {
        removeEventListener('pointermove', mv);
        removeEventListener('pointerup', up);
        refit();
      };
      addEventListener('pointermove', mv);
      addEventListener('pointerup', up);
    };
  }
  // Esc (or the area bar's Back): close the cameras first, then leave the area as before
  if (typeof afClear === 'function') {
    const baseClear = afClear;
    window.afClear = afClear = function () {
      if (OPEN && !document.fullscreenElement) return close();
      return baseClear.apply(this, arguments);
    };
  }
  setInterval(() => {
    if (!OPEN) return;
    const t = new Date().toTimeString().slice(0, 8);
    document.querySelectorAll('#cctvPane [data-clk]').forEach(x => (x.textContent = t));
    // leaving the area or Publish closes the cameras
    if (typeof PRESENT !== 'undefined' && (!PRESENT || (typeof AF !== 'undefined' && AF.id !== OPEN))) close();
  }, 1000);

  /* CCTV button in the area bar (Publish › area) */
  function btn() {
    const bar = document.getElementById('afBar');
    if (!bar) return;
    let b = document.getElementById('afCctv');
    const id = typeof AF !== 'undefined' ? AF.id : null,
      n = id ? camsOf(id).length : 0;
    if (!b) {
      b = document.createElement('button');
      b.id = 'afCctv';
      b.className = 'af-cctv';
      b.addEventListener('click', e => {
        e.stopPropagation();
        if (OPEN) close();
        else if (AF.id) open(AF.id);
      });
      bar.appendChild(b);
    }
    b.hidden = !id || !n;
    b.classList.toggle('on', !!OPEN);
    b.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="14" height="10" rx="2"/><path d="M16 11l6-3v8l-6-3"/></svg> CCTV · ${n}`;
    b.title = OPEN ? 'Close the cameras' : `Show this area's ${n} camera${n === 1 ? '' : 's'} below the loop`;
  }
  if (typeof afUI === 'function') {
    const base = afUI;
    window.afUI = afUI = function () {
      const r = base.apply(this, arguments);
      try {
        btn();
      } catch (e) {}
      return r;
    };
  }

  /* ---------- CCTV icon on each area header (Publish view) ---------- */
  const NS = 'http://www.w3.org/2000/svg';
  function worldBox(el, vp) {
    try {
      const bb = el.getBBox(),
        m = vp.getCTM().inverse().multiply(el.getCTM());
      const pt = (x, y) => {
        const q = new DOMPoint(x, y).matrixTransform(m);
        return [q.x, q.y];
      };
      const [x1, y1] = pt(bb.x, bb.y),
        [x2, y2] = pt(bb.x + bb.width, bb.y + bb.height);
      return { x: Math.min(x1, x2), y: Math.min(y1, y2), r: Math.max(x1, x2), b: Math.max(y1, y2) };
    } catch (e) {
      return null;
    }
  }
  function icons() {
    const vp = document.getElementById('vp');
    let L = document.getElementById('Lcctv');
    const show = typeof PRESENT !== 'undefined' && PRESENT && vp;
    if (!show) {
      if (L) L.remove();
      return;
    }
    if (!L || L.parentNode !== vp) {
      if (L) L.remove();
      L = document.createElementNS(NS, 'g');
      L.id = 'Lcctv';
      vp.appendChild(L);
      L.addEventListener('pointerdown', e => e.stopPropagation());
      L.addEventListener('mousedown', e => e.stopPropagation());
      L.addEventListener('click', e => {
        const g = e.target.closest('.cc-ic');
        if (!g) return;
        e.stopPropagation();
        const id = g.dataset.area;
        if (typeof areaFocus === 'function' && (typeof AF === 'undefined' || AF.id !== id)) areaFocus(id);
        setTimeout(() => open(id), 350);
      });
    } else vp.appendChild(L); // keep on top
    const badges = [...document.querySelectorAll('#vp .pmbadge')];
    const html = [];
    for (const z of zones()) {
      const n = camsOf(z.id).length;
      if (!n) continue;
      const gz = document.getElementById('bk_' + z.id);
      const t = gz && gz.querySelector('.zone-t');
      if (!t) continue;
      const name = zname(z);
      const bd = badges.find(b => (b.querySelector('title')?.textContent || '').startsWith(name + ':'));
      const tb = worldBox(t, vp),
        ab = bd ? worldBox(bd.querySelector('rect') || bd, vp) : null;
      if (!tb) continue;
      const w = n > 1 ? 46 : 32,
        h = 20;
      let x = Math.max(tb.r, ab ? ab.r : 0) + 10,
        cy = ab ? (ab.y + ab.b) / 2 : (tb.y + tb.b) / 2;
      // a narrow area: if the process % pill is in the way, sit just under the area title instead
      const pb = [...document.querySelectorAll('#vp .pbadge')].find(b => (b.querySelector('title')?.textContent || '').toLowerCase().startsWith(name.toLowerCase()));
      const pbb = pb ? worldBox(pb, vp) : null;
      if (pbb && x + w > pbb.x - 4 && x < pbb.r) {
        x = tb.x;
        cy = Math.max(tb.b, pbb.b) + 6 + h / 2;
      }
      html.push(`<g class="cc-ic" data-area="${z.id}" transform="translate(${x.toFixed(1)},${(cy - h / 2).toFixed(1)})"><title>CCTV · ${H(name)} — ${n} camera${n === 1 ? '' : 's'}. Click to watch below the loop.</title><rect width="${w}" height="${h}" rx="10"/><g transform="translate(8,3) scale(.6)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="14" height="10" rx="2"/><path d="M16 11l6-3v8l-6-3"/></g><circle class="cc-rec" cx="${w - (n > 1 ? 21 : 7)}" cy="5" r="2.6"/>${n > 1 ? `<text x="${w - 10}" y="14.5" text-anchor="middle">${n}</text>` : ''}</g>`);
    }
    const sig = html.join('');
    if (L._sig !== sig) {
      L.innerHTML = sig;
      L._sig = sig;
    }
  }
  setInterval(() => {
    if (document.hidden) return;
    try {
      icons();
    } catch (e) {}
  }, 1500);

  /* ---------- performance: when one area is open, machines outside it stop animating ---------- */
  function afFreeze() {
    const id = typeof PRESENT !== 'undefined' && PRESENT && typeof AF !== 'undefined' ? AF.id : null;
    const z = id && DOC.blocks.find(b => b.id === id);
    let R = null;
    if (z) {
      try {
        const d = dims(z);
        R = { x1: z.x, y1: z.y, x2: z.x + d.W, y2: z.y + d.H };
      } catch (e) {}
    }
    for (const b of DOC.blocks) {
      if (b.type === 'areaBox') continue;
      const g = document.getElementById('bk_' + b.id);
      if (!g) continue;
      let off = false;
      if (R) {
        let W = 0,
          Hh = 0;
        try {
          const d = dims(b);
          W = d.W;
          Hh = d.H;
        } catch (e) {}
        const cx = b.x + W / 2,
          cy = b.y + Hh / 2;
        off = cx < R.x1 || cx > R.x2 || cy < R.y1 || cy > R.y2;
      }
      if (g.hasAttribute('data-afoff') !== off) off ? g.setAttribute('data-afoff', '') : g.removeAttribute('data-afoff');
    }
  }
  setInterval(() => {
    if (document.hidden) return;
    try {
      afFreeze();
    } catch (e) {}
  }, 1500);

  /* ---------- Administration › CCTV cameras ---------- */
  function adminHTML() {
    const C = cfg(),
      Z = zones();
    const zopt = sel => Z.map(z => `<option value="${z.id}" ${z.id === sel ? 'selected' : ''}>${H(zname(z))}</option>`).join('');
    const rows = C.cams
      .map(
        (c, i) => `<tr data-i="${i}"><td><input type="checkbox" data-k="on" ${c.on !== false ? 'checked' : ''}></td>
<td><input data-k="name" value="${H(c.name)}" placeholder="CAM-1 · Moulding line 1"></td>
<td><select data-k="area"><option value="">— choose area —</option>${zopt(c.area)}</select></td>
<td><input data-k="stream" value="${H(c.stream)}" placeholder="relay stream name, e.g. moulding_1"></td>
<td class="cc-st">${playerUrl(c) ? '<span class="cc-ok">relay</span>' : typeof ORBIX_REAL === 'string' && ORBIX_REAL ? '<span class="cc-dm">no stream yet</span>' : '<span class="cc-dm">demo</span>'}</td>
<td><button class="ib" data-del="${i}" title="Remove camera">✕</button></td></tr>`,
      )
      .join('');
    const per = Z.map(z => `<span class="cc-chip">${H(zname(z))} <b>${camsOf(z.id).length}</b></span>`).join('');
    return `<h3>CCTV cameras</h3>
<div class="note">Assign each camera to a process area (an area can have several). In the Live Cockpit, click the camera icon on an area's header to watch that area's cameras beside the live loop.</div>
<div class="cc-relay"><label>Media relay on the MPM Gateway<select id="ccType"><option value="go2rtc" ${C.relay.type === 'go2rtc' ? 'selected' : ''}>go2rtc</option><option value="mediamtx" ${C.relay.type === 'mediamtx' ? 'selected' : ''}>MediaMTX</option></select></label>
<label class="cc-base">Relay address<input id="ccBase" value="${H(C.relay.base)}" placeholder="https://gateway.plant.local:1984"></label></div>
<div class="note cc-sec">Camera passwords stay in the relay's configuration on the gateway, never in ORBIX. Example RTSP sources for the relay: Hikvision <code>rtsp://user:pass@IP:554/Streaming/Channels/102</code> · Dahua / CP Plus <code>rtsp://user:pass@IP:554/cam/realmonitor?channel=1&amp;subtype=1</code> (sub-stream, lighter for many tiles).</div>
<div class="cc-chips">${per}</div>
<div class="cc-scroll"><table class="cc-tb"><thead><tr><th>On</th><th>Camera</th><th>Process area</th><th>Stream</th><th></th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="note">No cameras yet.</td></tr>'}</tbody></table></div>
<div class="mact"><button class="ib" id="ccAdd">+ Add camera</button><span style="flex:1"></span><button class="ib pri" id="ccDone">Done</button></div>`;
  }
  function openAdmin() {
    if (typeof openModal !== 'function') return;
    openModal(adminHTML(), 'xl');
    bindAdmin();
  }
  window.cctvAdmin = openAdmin;
  window.cctvCfg = cfg; // for the CCTV page of Administration
  function bindAdmin() {
    const C = cfg(),
      box = $q('#mbox');
    const sv = () => typeof save === 'function' && save();
    box.querySelectorAll('tr[data-i] [data-k]').forEach(el => {
      el.onchange = () => {
        const c = C.cams[+el.closest('tr').dataset.i];
        const k = el.dataset.k;
        c[k] = el.type === 'checkbox' ? el.checked : el.value.trim();
        sv();
        if (k === 'area' || k === 'stream' || k === 'on') rerender();
      };
    });
    box.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = () => {
        C.cams.splice(+b.dataset.del, 1);
        sv();
        rerender();
      };
    });
    $q('#ccAdd').onclick = () => {
      const n = C.cams.length + 1;
      C.cams.push({ id: 'cam' + Date.now().toString(36), name: 'CAM-' + n, area: '', stream: '', on: true, demo: ((n - 1) % 3) + 1 });
      sv();
      rerender();
    };
    $q('#ccType').onchange = e => ((C.relay.type = e.target.value), sv(), rerender());
    $q('#ccBase').onchange = e => ((C.relay.base = e.target.value.trim()), sv(), rerender());
    $q('#ccDone').onclick = () => (typeof closeModal === 'function' ? closeModal() : null, btn());
  }
  function rerender() {
    const box = $q('#mbox');
    if (!box) return;
    const keep = box.querySelector('.mclose');
    box.innerHTML = '';
    if (keep) box.appendChild(keep);
    box.insertAdjacentHTML('beforeend', adminHTML());
    bindAdmin();
    btn();
  }

  /* ribbon: Administration › CCTV */
  function ribbon() {
    const p = document.querySelector('.rpanel[data-rp="admin"]');
    if (!p || document.getElementById('adCctv')) return;
    p.insertAdjacentHTML(
      'beforeend',
      `<div class="grp" role="group" aria-label="CCTV"><div class="gi"><button class="ib rbig" id="adCctv" title="CCTV cameras for each process area"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="14" height="10" rx="2"/><path d="M16 11l6-3v8l-6-3"/></svg><span class="rl">CCTV cameras</span></button></div><span class="gl">CCTV</span></div>`,
    );
    document.getElementById('adCctv').onclick = openAdmin;
  }
  ribbon();
  setInterval(ribbon, 3000);

  document.head.insertAdjacentHTML(
    'beforeend',
    `<style id="cctvCss">
#Lcctv .cc-ic{cursor:pointer}
#Lcctv .cc-ic > rect{fill:#152238;stroke:#fff;stroke-width:1.2}
#Lcctv .cc-ic:hover > rect{fill:#1f6feb}
#Lcctv .cc-ic text{fill:#fff;font:800 11px Inter,Segoe UI,Arial,sans-serif}
#Lcctv .cc-rec{fill:#ef4444}
/* machines outside the open area: still picture, no CSS animation */
.blk[data-afoff] .smw .smi-run{display:none!important}.blk[data-afoff] .smw .smi-still{display:inline!important}.blk[data-afoff] *{animation-play-state:paused!important}
body.cctv-on .center{grid-template-rows:minmax(0,1fr) var(--cctvH,48%) !important}
/* side layout: loop on the left at full height, cameras stacked on the right */
body.cctv-on.cctv-side .center{grid-template-rows:minmax(0,1fr) !important;grid-template-columns:minmax(0,1fr) var(--cctvW,30%) !important}
body.cctv-on.cctv-side #cwrap{grid-row:1;grid-column:1}
body.cctv-on.cctv-side .cctv-pane{grid-row:1;grid-column:2}
body.cctv-on.cctv-side .center > :not(#cwrap):not(.cctv-pane){grid-column:1/-1}
body.cctv-side .cctv-grip{left:-4px;right:auto;top:0;bottom:0;width:9px;height:auto;cursor:col-resize}
body.cctv-side .cctv-grip::after{left:3px;top:50%;width:4px;height:56px;margin:-28px 0 0}
body.cctv-side .cctv-g{grid-auto-rows:auto;overflow-y:auto;align-content:start}
body.cctv-side .cctv-t{aspect-ratio:16/9}
.cctv-seg{margin-left:auto;display:inline-flex;border:1px solid #334155;border-radius:7px;overflow:hidden}.cctv-hd .cctv-seg .ib{margin:0;border:0;border-radius:0;background:#1e293b;color:#cbd5e1;padding:3px 9px;font-size:14px}.cctv-hd .cctv-seg .ib.on{background:#1f6feb;color:#fff}.cctv-hd .cctv-seg + .ib{margin-left:0}
/* thin strip below: short row of 16:9 tiles */
body.cctv-on.cctv-strip .center{grid-template-rows:minmax(0,1fr) var(--cctvH,25%) !important}
body.cctv-strip .cctv-g{grid-auto-flow:column;grid-auto-columns:max-content;grid-auto-rows:100%;justify-content:start;overflow-x:auto}
body.cctv-strip .cctv-t{aspect-ratio:16/9;height:100%}
/* floating window over the loop */
body.cctv-on.cctv-pip .center{grid-template-rows:minmax(0,1fr) auto !important;position:relative}
body.cctv-pip .cctv-pane{position:absolute;right:16px;bottom:16px;width:var(--cctvP,min(46%,760px));z-index:40;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden}
body.cctv-pip .cctv-grip{display:none}
body.cctv-pip .cctv-g{grid-auto-rows:auto}
body.cctv-pip .cctv-t{aspect-ratio:16/9}
.cctv-pane{display:none;min-height:0;background:#0f172a;position:relative;flex-direction:column}
body.cctv-on .cctv-pane{display:flex}
.cctv-grip{position:absolute;left:0;right:0;top:-4px;height:9px;cursor:row-resize;z-index:3}
.cctv-grip::after{content:'';position:absolute;left:50%;top:3px;width:56px;height:4px;margin-left:-28px;border-radius:3px;background:#64748b}
.cctv-hd{display:flex;align-items:center;gap:10px;padding:8px 12px 6px;color:#e2e8f0;font-size:13px}
.cctv-hd b{font-size:14px}.cctv-hd span{color:#94a3b8}.cctv-hd .ib{margin-left:auto;background:#1e293b;color:#e2e8f0;border-color:#334155}
.cctv-g{flex:1;min-height:0;display:grid;gap:8px;padding:0 8px 8px;grid-auto-rows:minmax(0,1fr)}
.cctv-g.one{justify-content:center}.cctv-g.one .cctv-t{aspect-ratio:16/9;height:100%;max-width:100%}
.cctv-t{position:relative;background:#1e293b;border-radius:8px;overflow:hidden;min-height:0}
.cctv-t video,.cctv-t iframe{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border:0;background:#000}
.cctv-t:fullscreen video,.cctv-t:fullscreen iframe{object-fit:contain}
.cctv-n{position:absolute;left:8px;top:8px;color:#fff;font:700 12px Inter,Segoe UI,Arial;background:rgba(0,0,0,.55);padding:3px 8px;border-radius:5px}
.cctv-r{position:absolute;right:8px;top:8px;display:flex;gap:6px;align-items:center}
.cctv-live{color:#fff;font:800 10px Arial;background:#d93636;padding:3px 7px;border-radius:5px}
.cctv-demo{color:#1b1e12;font:800 10px Arial;background:#facc15;padding:3px 7px;border-radius:5px}
.cctv-fs{display:grid;place-items:center;width:28px;height:24px;border:0;border-radius:5px;background:rgba(0,0,0,.6);color:#fff;cursor:pointer}
.cctv-fs:hover{background:#1f6feb}
.cctv-clk{position:absolute;left:8px;bottom:6px;color:#e2e8f0;font:11px ui-monospace,monospace;text-shadow:0 1px 2px #000}
.cctv-none{display:flex;flex-direction:column;align-items:center;justify-content:center;color:#94a3b8;font:13px Arial;text-align:center;height:100%;grid-column:1/-1}
.af-cctv{display:inline-flex;align-items:center;gap:6px;margin-left:8px;background:#152238;color:#fff;border:0;border-radius:8px;padding:6px 12px;font:700 12.5px Inter,Segoe UI,Arial;cursor:pointer}
.af-cctv.on{background:#1f6feb}.af-cctv[hidden]{display:none}
.cc-relay{display:flex;gap:12px;margin:10px 0 6px}.cc-relay label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#5b6a80}.cc-base{flex:1}.cc-relay input{width:100%}
.cc-sec{font-size:11.5px}.cc-sec code{font-size:11px;background:#f1f5f9;padding:1px 4px;border-radius:3px}
.cc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.cc-chip{font-size:12px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:12px;padding:2px 9px}
.cc-scroll{max-height:46vh;overflow:auto}.cc-tb{width:100%;border-collapse:collapse;font-size:13px}.cc-tb th{text-align:left;font-weight:600;color:#5b6a80;padding:5px;border-bottom:1px solid #e2e8f0}.cc-tb td{padding:4px 5px;border-bottom:1px solid #f1f5f9}.cc-tb input:not([type=checkbox]),.cc-tb select{width:100%;box-sizing:border-box}
.cc-ok{font:700 11px Arial;color:#15803d}.cc-dm{font:700 11px Arial;color:#a16207}
</style>`,
  );
})();
