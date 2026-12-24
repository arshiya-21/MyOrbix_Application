/* MyOrbix 22 Dec · Foundry line of the app shell. Loops (Process View, Factory View loop cards, process loops) belong to
   one customer AND one line, kept in the customer's database. The chosen line is remembered per user in this browser
   ('orbix-line#c<customer>#u<user>'); the Studio reads the same key through /api/studio-context.js.
   One line: its name is shown, no dropdown. Several lines: a dropdown of the line names (no "Line" label); changing it
   reopens the Studio and the Factory View for that line.
   Order: line, greeting, language, then the licence pill (SandMan's side-panel licence, menubar.jsp): days left (end date on hover) for the chosen line's subscription,
   or the customer's plan when the line has no dates of its own. Ring with the days left inside (Orbix green), red "Expired". */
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
    // 24 Dec: pills in the top bar, in this order: line, licence, then the greeting and language (index.html)
    css.textContent =
      '.oxline{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 14px 0 12px;border:1px solid #EAECF0;border-radius:999px;background:#F2F4F7;' +
        'font:600 13.5px Inter,system-ui,sans-serif;color:#101828;white-space:nowrap;position:relative;box-sizing:border-box}' +
      '.oxline .fi{flex:none;color:#667085}.oxline b{font-weight:600}' +
      '.oxline select{appearance:none;-webkit-appearance:none;border:0;background:transparent;font:inherit;color:inherit;padding:0 22px 0 0;cursor:pointer;max-width:180px;height:36px}' +
      '.oxline .cv{position:absolute;right:12px;pointer-events:none;color:#475467}' +
      '.oxline:focus-within{outline:2px solid #7C9C24;outline-offset:1px}' +
      '.oxlic{display:inline-flex;align-items:center;gap:9px;height:40px;padding:0 14px 0 4px;margin-left:4px;border:1px solid #E4E7EC;border-radius:999px;background:#fff;' +
        'font:600 13.5px Inter,system-ui,sans-serif;color:#101828;white-space:nowrap;box-sizing:border-box}' +
      '.oxlic .rg{position:relative;width:32px;height:32px;flex:none}.oxlic svg{display:block}' +
      '.oxlic .nm{position:absolute;inset:0;display:grid;place-items:center;font:600 12px/1 Inter,system-ui,sans-serif;color:#3F5A17;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.oxlic .nm.sm{font-size:10.5px}' +
      '.oxlic b{font-weight:600}.oxlic .bk{fill:none;stroke:#EAECF0;stroke-width:2.5}.oxlic .pg{fill:none;stroke:#7C9C24;stroke-width:2.5;stroke-linecap:round}' +
      '.oxlic.over .pg{stroke:#D92D20}.oxlic.over .nm{color:#B42318}.oxlic.over b{color:#B42318}' +
      '@media (max-width:700px){.oxline .fi{display:none}.oxline{padding:0 10px;min-width:0}.oxline select,.oxline b{max-width:96px;overflow:hidden;text-overflow:ellipsis}.oxlic{padding:0 10px 0 4px;gap:6px}}';
    document.head.appendChild(css);
    var FACTORY = '<svg class="fi" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V10l5 3V10l5 3V10l5 3V4h3v17z"/><path d="M7 17h2M11 17h2M15 17h2"/></svg>';
    var CHEVRON = '<svg class="cv" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    var box = document.createElement('label');
    box.className = 'oxline'; box.id = 'oxLine';
    if (LINES.length === 1) {
      box.innerHTML = FACTORY + '<b></b>';
      box.querySelector('b').textContent = LINES[0].name;
    } else {
      box.innerHTML = FACTORY + '<select aria-label="Foundry line"></select>' + CHEVRON;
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

  var RING_R = 14.5;
  var RING_LEN = 2 * Math.PI * RING_R;
  function dayMs(ymd) { var p = String(ymd).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  /** The licence of the chosen line, else the customer's plan, else null. */
  function licence() {
    var v = current();
    var line = (C.lineLicences || []).filter(function (l) { return l.linePkey === v; })[0];
    if (line) return { what: 'Line ' + line.name, startDate: line.startDate, endDate: line.endDate, daysLeft: line.daysLeft };
    var s = C.subscription;
    return s && s.endDate ? { what: 'Plan ' + s.plan, startDate: s.startDate, endDate: s.endDate, daysLeft: s.daysLeft } : null;
  }
  function fmt(ymd) { var p = String(ymd).split('-'); return +p[2] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+p[1] - 1] + ' ' + p[0]; }
  /** Days left in a ring that shows the share of the licence period left (Orbix green); red once ended. */
  function drawLicence(el) {
    var l = licence();
    el.hidden = !l;
    if (!l) return;
    var left = Math.max(0, Number(l.daysLeft) || 0);
    var over = Number(l.daysLeft) < 0;
    var total = Math.max(1, Math.round((dayMs(l.endDate) - dayMs(l.startDate)) / 864e5));
    var share = over ? 1 : Math.min(1, left / total);
    el.className = 'oxlic' + (over ? ' over' : '');
    el.querySelector('.pg').setAttribute('stroke-dasharray', Math.max(2, share * RING_LEN).toFixed(1) + ' ' + RING_LEN.toFixed(1));
    var num = el.querySelector('.nm');
    num.textContent = over ? '0' : String(left);
    num.className = 'nm' + (left > 99 ? ' sm' : ''); // three digits still fit inside the ring
    el.querySelector('b').textContent = over ? 'Expired' : left === 1 ? 'Day Left' : 'Days Left';
    el.setAttribute('aria-label', over ? 'Subscription expired' : left + (left === 1 ? ' day' : ' days') + ' left');
    el.title = l.what + ' subscription ' + (over ? 'ended on ' : 'ends on ') + fmt(l.endDate) + '. Contact MPM to renew.';
  }
  /** Order: line, greeting, language, then the licence. */
  function placeLicence(host, el) {
    var lang = host.querySelector(':scope > .oxl');
    if (lang && lang.nextSibling !== el) host.insertBefore(el, lang.nextSibling);
  }
  function mountLicence(host, box) {
    if (document.getElementById('oxLic')) return;
    var el = document.createElement('div');
    el.id = 'oxLic';
    el.setAttribute('role', 'status');
    el.innerHTML = '<span class="rg" aria-hidden="true"><svg width="32" height="32" viewBox="0 0 32 32"><circle class="bk" cx="16" cy="16" r="' + RING_R + '"></circle>' +
      '<circle class="pg" cx="16" cy="16" r="' + RING_R + '" transform="rotate(-90 16 16)"></circle></svg><span class="nm"></span></span><b></b>';
    host.insertBefore(el, box.nextSibling);
    placeLicence(host, el);
    // the language picker is added later (i18n.js): keep the licence last, after it
    try { new MutationObserver(function () { placeLicence(host, el); }).observe(host, { childList: true }); } catch (e) { /* old browser: stays after the line */ }
    drawLicence(el);
    window.addEventListener('orbix-line-changed', function () { drawLicence(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); });
  else setTimeout(mount, 0);
  addEventListener('load', mount);
})();
