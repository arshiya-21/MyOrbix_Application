/*! MyOrbix — machine status (stopped / no data) on the loop
 *  A machine that is STOPPED (not running: stopped by the operator, idle for lack of feed, faulted, or its machine
 *  stopped) or sends NO DATA (no new value within the plant-wide time, or its PLC communication is lost) gets a red
 *  blinking background on the canvas — editor, simulation and publish view — and on its QR phone card.
 *  Settings: DOC.mstat = { sec: 60, on: true }  (Data › Machine status).
 *  No data:
 *    · live data: every reading of the machine that has ever received a live value (VAL[id].ts) is older than `sec`;
 *      a reading linked to a data source that never received a value counts from the moment the page opened;
 *    · simulation: "Simulate PLC communication loss" on its PLC, or "Simulate no data from this machine". */
(function () {
  if (typeof DOC === 'undefined') return;
  const T0 = Date.now();
  const SINCE = {}; // block id → { st, t }
  const cfg = () => {
    DOC.mstat = DOC.mstat || {};
    if (DOC.mstat.sec == null) DOC.mstat.sec = 60;
    if (DOC.mstat.on == null) DOC.mstat.on = true;
    return DOC.mstat;
  };
  // machines only: no status lamps, belts/pipes, valves, level sensors, beacons or other instruments
  const NOT_MACHINE = /^(statusLamp|belt|pipe|line|junction)$|valve|radar|level|beacon|sensor|gauge|cyclone|plough|lamp/i;
  const isEquip = b => b && typeof dmRole === 'function' && dmRole(b) === 'equip' && !(EQ[b.type] || {}).widget && !NOT_MACHINE.test(b.type) && (EQ[b.type] || {}).cat !== 26;
  // demo (no live value received anywhere yet): only the demo machine shows NO DATA — by default Moulding line 3
  let LIVE_C = { t: 0, v: false };
  function liveAny() {
    const now = Date.now();
    if (now - LIVE_C.t < 1000) return LIVE_C.v; // checked at most once a second
    let v = false;
    for (const k in VAL)
      if (VAL[k] && VAL[k].ts) {
        v = true;
        break;
      }
    LIVE_C = { t: now, v };
    return v;
  }
  function demoId() {
    if (typeof ORBIX_REAL === 'string' && ORBIX_REAL) return null; // MyOrbix customer: no demo machine
    const c = cfg();
    if (c.demo === '') return null;
    if (c.demo) return c.demo;
    const L = DOC.blocks.filter(b => /moulding_line/i.test(b.type));
    // demo: Moulding line 3 (DISA-3), else the last moulding line
    const m = L.find(b => /3\s*$/.test(b.name)) || L[L.length - 1] || DOC.blocks.find(b => /mould|mold|disa/i.test(b.type + ' ' + b.name));
    return m ? m.id : null;
  }

  function lostSet() {
    const out = new Set();
    if (typeof SIM_LOST === 'undefined' || !SIM_LOST.size) return out;
    let L = null;
    SIM_LOST.forEach(id => {
      out.add(id);
      if (/^PLC-/.test(id) && typeof dmPlcEquip === 'function') {
        try {
          L = L || dmLineLinks();
          dmPlcEquip(id, L).forEach(e => out.add(e));
        } catch (e) {}
      }
    });
    return out;
  }
  function noData(b, lost, now) {
    if (b.props.dmId && lost.has(b.props.dmId)) return true;
    if (!liveAny()) return b.id === demoId(); // demo: no live data source yet
    const sec = Math.max(1, +cfg().sec || 60) * 1000;
    let live = 0,
      fresh = 0;
    for (const t of b.tags || []) {
      const R = REG[t.id],
        V = VAL[t.id];
      if (!R) continue;
      const ts = V && V.ts ? V.ts : R.link ? T0 : null;
      if (ts == null) continue;
      live++;
      if (now - ts < sec) fresh++;
    }
    return live > 0 && fresh === 0;
  }
  /* 'run' | 'stop' | 'nodata' | null (not a machine) */
  window.mstState = function (b, lost = lostSet(), now = Date.now()) {
    if (!isEquip(b)) return null;
    if (noData(b, lost, now)) return 'nodata';
    if (typeof effRun === 'function' && !effRun(b)) return 'stop';
    return 'run';
  };
  window.mstSince = id => (SINCE[id] ? SINCE[id].t : null);
  const dur = ms => {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return s + ' s';
    const m = Math.floor(s / 60);
    if (m < 60) return m + ' min ' + (s % 60) + ' s';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  };
  const mins = ms => { const m = Math.floor(Math.max(0, ms) / 60000); return m < 1 ? '<1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  window.mstLabel = function (b) {
    const st = mstState(b);
    if (st !== 'stop' && st !== 'nodata') return '';
    const s = SINCE[b.id];
    // no blinking or red: the machine stands still and the label underneath says how long it has been stopped
    return 'Stopped' + (s ? ' · ' + mins(Date.now() - s.t) : '');
  };

  const NS = 'http://www.w3.org/2000/svg';
  function paint() {
    if (!DOC || !DOC.blocks) return;
    const on = cfg().on !== false,
      lost = lostSet(),
      now = Date.now();
    for (const b of DOC.blocks) {
      const g = document.getElementById('bk_' + b.id);
      const st = on ? mstState(b, lost, now) : null;
      const bad = st === 'stop' || st === 'nodata';
      if (st && (!SINCE[b.id] || SINCE[b.id].st !== st)) SINCE[b.id] = { st, t: now };
      if (!st) delete SINCE[b.id];
      if (!g) continue;
      let bg = g.querySelector(':scope > .mst-bg'),
        bd = g.querySelector(':scope > .mst-b');
      // a data attribute, not a class: the studio rewrites the block's class on every update
      const mv = st === 'stop' ? 'stop' : st === 'nodata' ? 'nd' : null;
      if ((g.getAttribute('data-mst') || null) !== mv) mv ? g.setAttribute('data-mst', mv) : g.removeAttribute('data-mst');
      if (!bad) {
        if (bg) bg.remove();
        if (bd) bd.remove();
        continue;
      }
      if (bg) bg.remove(); // older builds drew a red box; now only the machine itself blinks
      let W = 80,
        H = 60;
      try {
        const d = dims(b);
        W = d.W;
        H = d.H;
      } catch (e) {}
      const p = 8;
      const txt = mstLabel(b);
      if (!bd) {
        bd = document.createElementNS(NS, 'g');
        bd.setAttribute('class', 'mst-b');
        bd.setAttribute('pointer-events', 'none');
        bd.innerHTML = '<rect rx="9"></rect><text text-anchor="middle"></text>';
        g.appendChild(bd);
      }
      const fs = Math.max(8, Math.min(11, W / 13));
      const tw = txt.length * fs * 0.62 + fs * 1.4,
        th = fs * 1.7;
      const r = bd.firstChild,
        t = bd.lastChild;
      r.setAttribute('x', W / 2 - tw / 2);
      r.setAttribute('y', H + p + 4);
      r.setAttribute('width', tw);
      r.setAttribute('height', th);
      t.setAttribute('x', W / 2);
      t.setAttribute('y', H + p + 4 + th * 0.7);
      t.setAttribute('style', 'font-size:' + fs + 'px');
      const tx = (st === 'nodata' ? '⚠ ' : '■ ') + txt;
      if (t.textContent !== tx) t.textContent = tx;
    }
  }
  let PH = false;
  setInterval(() => {
    if (document.hidden) return;
    PH = !PH;
    document.body.classList.toggle('mst-ph', PH);
  }, 500);
  setInterval(() => {
    if (document.hidden) return;
    try {
      paint();
    } catch (e) {
      console.warn('mstat', e);
    }
  }, 1000);

  document.head.insertAdjacentHTML(
    'beforeend',
    `<style id="mstCss">
/* blink: the page toggles one class twice a second (no per-frame animation, lighter on slow PCs) */

/* stopped or no data: the machine picture stands still */
.blk[data-mst="stop"] .smw .smi-run,.blk[data-mst="nd"] .smw .smi-run{display:none!important}
.blk[data-mst="stop"] .smw .smi-still,.blk[data-mst="nd"] .smw .smi-still{display:inline!important}
.blk[data-mst="nd"] .smw .smi-fault{display:none!important}
.blk > .mst-b rect{fill:#d92d20}
.blk > .mst-b text{fill:#fff;font-weight:700;font-family:Inter,Segoe UI,Arial,sans-serif;letter-spacing:.02em}
@keyframes mcBlink{0%,49%{background:#d93636;color:#fff}50%,100%{background:#fde2e2;color:#b42318}}
.mc-st.mst{background:#d92d20;color:#fff}
.mc-h.mst{border-radius:12px}
@keyframes mcBlinkH{0%,49%{background:#fde2e2;box-shadow:0 0 0 3px #d93636 inset}50%,100%{background:#fff5f5;box-shadow:0 0 0 1px #f1a3a3 inset}}
.mstset input{width:64px}
</style>`,
  );

  /* phone card header: stopped / no data blink */
  if (typeof mcBody === 'function') {
    const base = mcBody;
    window.mcBody = mcBody = function (b, compact) {
      let html = base(b, compact);
      const lb = mstLabel(b);
      if (lb) {
        html = html.replace('<div class="mc-h">', '<div class="mc-h mst">').replace('<span class="mc-dot on">', '<span class="mc-dot" style="background:#98A2B3;box-shadow:0 0 0 4px #EAECF0">').replace('<span class="mc-dot ">', '<span class="mc-dot" style="background:#98A2B3;box-shadow:0 0 0 4px #EAECF0">').replace(/<span class="mc-st[^"]*">(RUNNING|STOPPED)<\/span>/, `<span class="mc-st mst">${lb}</span>`);
      }
      return html;
    };
  }

  /* right-click (Simulate / Publish): simulate no data from one machine */
  if (typeof blockMenuItems === 'function') {
    const base = blockMenuItems;
    window.blockMenuItems = blockMenuItems = function (b) {
      const items = base(b);
      if (isEquip(b) && MODE === 'monitor' && typeof SIM_LOST !== 'undefined' && typeof dmId === 'function') {
        const id = dmId(b),
          lost = SIM_LOST.has(id);
        items.splice(0, 0, {
          t: lost ? 'Restore data from this machine (simulation)' : 'Simulate no data from this machine',
          f: () => {
            lost ? SIM_LOST.delete(id) : SIM_LOST.add(id);
            toast(lost ? `${b.name}: data restored (simulation)` : `${b.name}: no data (simulation) — the machine blinks red`);
            paint();
          },
        });
      }
      return items;
    };
  }

  /* Data › Machine status: plant-wide "no data after" time and on / off */
  function ribbon() {
    const anchor = document.querySelector('.rpanel[data-rp="data"]');
    if (!anchor || document.getElementById('mstSec')) return;
    const c = cfg();
    anchor.insertAdjacentHTML(
      'beforeend',
      `<div class="grp mstset" role="group" aria-label="Machine status"><div class="gi"><div class="rcol"><label class="mlbl" title="A machine with no new value for this long blinks red as NO DATA">No data after (s)<input id="mstSec" type="number" min="5" step="5" value="${c.sec}"></label><label class="mlbl pchk"><input type="checkbox" id="mstOn" ${c.on !== false ? 'checked' : ''}> Blink stopped / no-data machines</label></div></div><span class="gl">Machine status</span></div>`,
    );
    document.getElementById('mstSec').onchange = e => {
      cfg().sec = Math.max(5, +e.target.value || 60);
      typeof save === 'function' && save();
      paint();
    };
    document.getElementById('mstOn').onchange = e => {
      cfg().on = e.target.checked;
      typeof save === 'function' && save();
      paint();
    };
  }
  ribbon();
  setInterval(ribbon, 3000); // the ribbon may be rebuilt
})();
