/* MyOrbix 22 Dec · Foundry line of the app shell. Loops (Process View, Factory View loop cards, process loops) belong to
   one customer AND one line, kept in the customer's database. The chosen line is remembered per user in this browser
   ('orbix-line#c<customer>#u<user>'); the Studio reads the same key through /api/studio-context.js.
   One line: its name is shown, no dropdown. Several lines: a dropdown of the line names (no "Line" label); changing it
   reopens the Studio and the Factory View for that line.
   Licence ring beside it, as SandMan's side-panel licence (menubar.jsp): days left for the chosen line's subscription,
   or the customer's plan when the line has no dates of its own. Green, amber from 30 days left, red "Expired". */
(function () {
  'use strict';
  var C = window.ORBIX_CUSTOMER;
  if (!C || !Array.isArray(C.foundryLines)) return;
  var LINES = C.foundryLines;
  var KEY = 'orbix-line#c' + C.customerPkey + '#u' + C.userPkey;

  function valid(v) { v = Number(v); return LINES.some(function (l) { return l.pkey === v; }) ? v : 0; }
  function current() {
    var saved = 0;
    try { saved = valid(localStorage.getItem(KEY)); } catch (e) { /* private mode */ }
    return saved || (LINES[0] ? LINES[0].pkey : 0);
  }
  window.ORBIX_LINE = current;
  window.ORBIX_LINE_NAME = function () { var v = current(); return (LINES.filter(function (l) { return l.pkey === v; })[0] || {}).name || ''; };

  /** Reopens every frame that shows a loop, so it loads the chosen line's loop. */
  function reopenLoops() {
    ['app', 'plS', 'plF'].forEach(function (id) {
      var f = document.getElementById(id);
      if (!f || !f.getAttribute('src')) return;
      try { f.contentWindow.location.reload(); } catch (e) { f.setAttribute('src', f.getAttribute('src')); }
    });
  }

  function mount() {
    var host = document.querySelector('header.hb .r');
    if (!host || document.getElementById('oxLine') || !LINES.length) return;
    var css = document.createElement('style');
    css.textContent = '.oxline{display:inline-flex;align-items:center;gap:6px;font:500 13px Inter,system-ui,sans-serif;color:#475467;margin-right:6px;white-space:nowrap}' +
      '.oxline b{color:#101828;font-weight:600}.oxline select{font:600 13px Inter,system-ui,sans-serif;color:#101828;border:1px solid #D0D5DD;border-radius:6px;padding:5px 26px 5px 10px;background:#fff;cursor:pointer;max-width:200px}' +
      '.oxline select:focus-visible{outline:2px solid #7C9C24;outline-offset:1px}' +
      '.oxlic{display:inline-flex;align-items:center;gap:7px;margin-right:10px;font:500 12px/1.1 Inter,system-ui,sans-serif;color:#475467;white-space:nowrap}' +
      '.oxlic svg{flex:none;transform:rotate(-90deg)}.oxlic .bk{fill:none;stroke:#EAECF0;stroke-width:4}.oxlic .pg{fill:none;stroke:#7C9C24;stroke-width:4;stroke-linecap:round}' +
      '.oxlic b,.oxlic span{display:block}.oxlic b{color:#101828;font-weight:700;font-size:13px}.oxlic.warn .pg{stroke:#DC8A00}.oxlic.warn b{color:#B54708}' +
      '.oxlic.over .pg{stroke:#D92D20}.oxlic.over b{color:#D92D20}@media (max-width:700px){.oxlic span{display:none}}';
    document.head.appendChild(css);
    var box = document.createElement('label');
    box.className = 'oxline'; box.id = 'oxLine';
    if (LINES.length === 1) {
      box.innerHTML = '<b></b>';
      box.querySelector('b').textContent = LINES[0].name;
    } else {
      box.innerHTML = '<select aria-label="Foundry line"></select>';
      var sel = box.querySelector('select');
      LINES.forEach(function (l) { var o = document.createElement('option'); o.value = String(l.pkey); o.textContent = l.name; sel.appendChild(o); });
      sel.value = String(current());
      sel.onchange = function () {
        try { localStorage.setItem(KEY, sel.value); } catch (e) { /* private mode: stays for this page only */ }
        reopenLoops();
        try { window.dispatchEvent(new Event('orbix-line-changed')); } catch (e) { /* old browser */ }
      };
    }
    host.insertBefore(box, host.firstChild);
    mountLicence(host, box);
  }

  var WARN_DAYS = 30;
  var RING_R = 11;
  var RING_LEN = 2 * Math.PI * RING_R;
  /** The licence of the chosen line, else the customer's plan, else null. */
  function licence() {
    var v = current();
    var line = (C.lineLicences || []).filter(function (l) { return l.linePkey === v; })[0];
    if (line) return { what: 'Line ' + line.name, startDate: line.startDate, endDate: line.endDate, daysLeft: line.daysLeft };
    var s = C.subscription;
    return s && s.endDate ? { what: 'Plan ' + s.plan, startDate: s.startDate, endDate: s.endDate, daysLeft: s.daysLeft } : null;
  }
  function dayMs(ymd) { var p = String(ymd).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fmt(ymd) { var p = String(ymd).split('-'); return +p[2] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1] + ' ' + p[0]; }
  /** Fills the ring: share of the licence period used, as SandMan's progress circle. */
  function drawLicence(el) {
    var l = licence();
    el.hidden = !l;
    if (!l) return;
    var total = Math.max(1, Math.round((dayMs(l.endDate) - dayMs(l.startDate)) / 864e5));
    var left = Math.max(0, Number(l.daysLeft) || 0);
    var over = Number(l.daysLeft) < 0;
    var used = over ? 1 : Math.min(1, Math.max(0, (total - left) / total));
    el.className = 'oxlic' + (over ? ' over' : left <= WARN_DAYS ? ' warn' : '');
    el.querySelector('.pg').setAttribute('stroke-dasharray', (used * RING_LEN).toFixed(1) + ' ' + RING_LEN.toFixed(1));
    el.querySelector('b').textContent = over ? 'Expired' : left + (left === 1 ? ' Day Left' : ' Days Left');
    el.querySelector('span').textContent = over ? 'Ended ' + fmt(l.endDate) : 'Renew by ' + fmt(l.endDate);
    el.title = l.what + ' subscription ' + (over ? 'ended on ' : 'ends on ') + fmt(l.endDate) + '. Contact MPM to renew.';
  }
  function mountLicence(host, box) {
    if (document.getElementById('oxLic')) return;
    var el = document.createElement('div');
    el.id = 'oxLic';
    el.setAttribute('role', 'status');
    el.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><circle class="bk" cx="14" cy="14" r="' + RING_R + '"></circle>' +
      '<circle class="pg" cx="14" cy="14" r="' + RING_R + '"></circle></svg><div><b></b><span></span></div>';
    host.insertBefore(el, box);
    drawLicence(el);
    window.addEventListener('orbix-line-changed', function () { drawLicence(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); });
  else setTimeout(mount, 0);
  addEventListener('load', mount);
})();
