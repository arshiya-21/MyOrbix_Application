/* MyOrbix: subscription renewal notice in the app, added by server/myorbix-server.mjs (window.ORBIX_CUSTOMER).
   Warn only, as SandMan: shown from 30 days before the end and after it; nothing is blocked.
   24 Dec: a plain notice card (bottom right; full width on phones): heading, what ends and when, Contact MPM /
   Remind me later. Only the small clock icon is coloured (amber, red once ended). Closed = hidden for this browser tab until the dates change. */
(function () {
  'use strict';
  var c = window.ORBIX_CUSTOMER;
  if (!c) return;
  var KEY = 'orbix.planBannerClosed';
  var CONTACT = c.supportMail || 'support@myorbix.ai'; // orbix.support.mail in orbix.properties (server)
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /** "2027-01-14" -> "Thu, 14 Jan 2027" (a calendar date: no time zone shift). */
  function fmt(d) {
    var p = String(d).split('-').map(Number);
    var day = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
    return DAYS[day] + ', ' + p[2] + ' ' + MONTHS[p[1] - 1] + ' ' + p[0];
  }

  var items = [];
  if (c.subscription && c.subscription.warn) items.push({ what: 'MyOrbix plan', name: c.subscription.plan, endDate: c.subscription.endDate, daysLeft: c.subscription.daysLeft });
  (c.lines || []).forEach(function (l) { items.push({ what: 'Line', name: l.name, endDate: l.endDate, daysLeft: l.daysLeft }); });
  if (!items.length) return;
  items.sort(function (a, b) { return a.daysLeft - b.daysLeft; }); // the most urgent first

  var stamp = items.map(function (i) { return i.what + i.name + i.endDate; }).join('|');
  try { if (sessionStorage.getItem(KEY) === stamp) return; } catch (e) { /* private mode */ }

  var top = items[0];
  var ended = top.daysLeft < 0;
  var heading = ended ? 'Subscription ended'
    : top.daysLeft === 0 ? 'Subscription ends today'
    : 'Renewal due in ' + top.daysLeft + (top.daysLeft === 1 ? ' day' : ' days');

  var css = document.createElement('style');
  css.textContent =
    '.oxren{position:fixed;right:20px;bottom:20px;z-index:9999;width:min(420px,calc(100vw - 40px));background:#fff;border:1px solid #D0D5DD;' +
      'border-radius:8px;box-shadow:0 8px 24px -12px rgba(16,24,40,.28);padding:14px 16px 14px 14px;box-sizing:border-box;' +
      'font:14px/1.45 Frutiger,Inter,system-ui,"Segoe UI",sans-serif;color:#344054}' +
    '.oxren .hd{display:flex;align-items:center;gap:8px;padding-right:24px}' +
    '.oxren .hd svg{flex:none;color:#B54708}.oxren.over .hd svg{color:#B42318}' +
    '.oxren h4{margin:0;font-size:14px;font-weight:600;color:#101828}' +
    '.oxren p{margin:6px 0 0 24px;font-size:13.5px;color:#475467}.oxren p b{font-weight:600;color:#344054}' +
    '.oxren .ac{display:flex;gap:16px;margin:10px 0 0 24px}' +
    '.oxren .ac a,.oxren .ac button{font:600 13px Frutiger,Inter,system-ui,sans-serif;color:#4D6B1F;background:none;border:0;padding:0;cursor:pointer;text-decoration:none}' +
    '.oxren .ac button{color:#667085}.oxren .ac a:hover,.oxren .ac button:hover{text-decoration:underline}' +
    '.oxren .x{position:absolute;top:10px;right:10px;width:24px;height:24px;border:0;border-radius:4px;background:none;color:#98A2B3;cursor:pointer;display:grid;place-items:center}' +
    '.oxren .x:hover{background:#F2F4F7;color:#344054}' +
    '.oxren a:focus-visible,.oxren button:focus-visible{outline:2px solid #7C9C24;outline-offset:2px}' +
    '@media (max-width:600px){.oxren{right:10px;left:10px;bottom:10px;width:auto}}';
  document.head.appendChild(css);

  function close() { box.remove(); try { sessionStorage.setItem(KEY, stamp); } catch (e) { /* private mode */ } }
  function when(i) {
    if (i.daysLeft < 0) return ' ended on ' + fmt(i.endDate) + '.';
    if (i.daysLeft === 0) return ' ends today, ' + fmt(i.endDate) + '.';
    // the heading already gives the days when there is only one
    return ' ends on ' + fmt(i.endDate) + (items.length > 1 ? ' (' + i.daysLeft + (i.daysLeft === 1 ? ' day' : ' days') + ' left).' : '.');
  }

  var box = document.createElement('section');
  box.className = 'oxren' + (ended ? ' over' : '');
  box.setAttribute('role', 'status');
  box.setAttribute('aria-label', heading);

  var hd = document.createElement('div'); hd.className = 'hd';
  hd.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  var h = document.createElement('h4'); h.textContent = heading; hd.appendChild(h);
  var bd = document.createElement('div');
  items.forEach(function (i) {
    var p = document.createElement('p');
    var b = document.createElement('b'); b.textContent = i.what + ' ' + i.name;
    p.appendChild(b); p.appendChild(document.createTextNode(when(i)));
    bd.appendChild(p);
  });
  var ac = document.createElement('div'); ac.className = 'ac';
  var go = document.createElement('a');
  go.href = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent('MyOrbix subscription renewal - ' + (c.customer || ''));
  go.textContent = 'Contact MPM to renew';
  var later = document.createElement('button'); later.type = 'button'; later.textContent = 'Remind me later';
  later.addEventListener('click', close);
  ac.appendChild(go); ac.appendChild(later);

  var x = document.createElement('button'); x.type = 'button'; x.className = 'x';
  x.setAttribute('aria-label', 'Close the renewal notice');
  x.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  x.addEventListener('click', close);

  box.appendChild(hd); box.appendChild(bd); box.appendChild(ac); box.appendChild(x);
  document.body.appendChild(box);
})();
