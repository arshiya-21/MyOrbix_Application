/* MyOrbix: subscription warning in the app, added by server/myorbix-server.mjs (window.ORBIX_CUSTOMER).
   Warn only, as SandMan: shown from 30 days before the end and after it; nothing is blocked.
   The user can close it for this browser tab. */
(function () {
  'use strict';
  var c = window.ORBIX_CUSTOMER;
  if (!c) return;
  var KEY = 'orbix.planBannerClosed';
  var notes = [];
  function fmt(d) {
    var p = String(d).split('-');
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p[1]) - 1];
    return Number(p[2]) + ' ' + m + ' ' + p[0];
  }
  function when(days, end) {
    if (days < 0) return 'ended on ' + fmt(end);
    if (days === 0) return 'ends today';
    return 'ends on ' + fmt(end) + ' (' + days + (days === 1 ? ' day' : ' days') + ' left)';
  }
  if (c.subscription && c.subscription.warn) notes.push('Your MyOrbix subscription ' + when(c.subscription.daysLeft, c.subscription.endDate) + '.');
  (c.lines || []).forEach(function (l) { notes.push('Line "' + l.name + '" subscription ' + when(l.daysLeft, l.endDate) + '.'); });
  if (!notes.length) return;
  var text = notes.join(' ') + ' Contact MPM to renew.';
  try { if (sessionStorage.getItem(KEY) === text) return; } catch (e) {}

  var bar = document.createElement('div');
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;max-width:min(720px,calc(100vw - 32px));' +
    'display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:8px;background:#FFF5DC;color:#5C4000;' +
    'border:1px solid #F0D58C;box-shadow:0 12px 30px -16px rgba(0,0,0,.4);font:14px/1.45 Inter,system-ui,"Segoe UI",sans-serif';
  var msg = document.createElement('span');
  msg.textContent = text;
  var x = document.createElement('button');
  x.type = 'button';
  x.textContent = 'Close';
  x.setAttribute('aria-label', 'Close the subscription message');
  x.style.cssText = 'flex:none;border:1px solid #E2C46F;background:#fff;color:#5C4000;border-radius:6px;padding:2px 10px;font:inherit;cursor:pointer';
  x.addEventListener('click', function () { bar.remove(); try { sessionStorage.setItem(KEY, text); } catch (e) {} });
  bar.appendChild(msg);
  bar.appendChild(x);
  document.body.appendChild(bar);
})();
