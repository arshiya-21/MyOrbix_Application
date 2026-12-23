/* MyOrbix 22 Dec · Foundry line of the app shell. Loops (Process View, Factory View loop cards, process loops) belong to
   one customer AND one line, kept in the customer's database. The chosen line is remembered per user in this browser
   ('orbix-line#c<customer>#u<user>'); the Studio reads the same key through /api/studio-context.js.
   One line: its name is shown, no dropdown. Several lines: a "Line" dropdown in the top bar; changing it reopens the
   Studio and the Factory View for that line. */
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
      '.oxline select:focus-visible{outline:2px solid #7C9C24;outline-offset:1px}@media (max-width:700px){.oxline>span{display:none}}';
    document.head.appendChild(css);
    var box = document.createElement('label');
    box.className = 'oxline'; box.id = 'oxLine';
    if (LINES.length === 1) {
      box.innerHTML = '<span>Line</span><b></b>';
      box.querySelector('b').textContent = LINES[0].name;
    } else {
      box.innerHTML = '<span>Line</span><select aria-label="Foundry line"></select>';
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
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 0); });
  else setTimeout(mount, 0);
  addEventListener('load', mount);
})();
