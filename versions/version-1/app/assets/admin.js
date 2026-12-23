/* MyOrbix Administration pages (admin.html), as SandMan's Administration menu.
   Shared parts: which page is open (#users, #access/<user>, #info, #holidays), server calls and messages.
   Each page lives in its own file and registers itself with ADM.page(name, {open}).
   All text from the server is set with textContent or escaped. */
(function () {
  'use strict';
  var pages = {};
  var msgEl = null;
  var msgTimer = 0;

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }

  /** JSON call to the MyOrbix server; rejects with the server's message. */
  function api(method, url, body) {
    var opt = { method: method, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.status === 401) { top.location.replace((function(){try{sessionStorage.setItem('orbix_out','1')}catch(e){}return '/home'})()); throw new Error('Your session has ended. Sign in again.'); }
        if (!r.ok) throw new Error(b.error || 'Something went wrong (' + r.status + '). Try again.');
        return b;
      });
    });
  }

  /** Message at the top of the page: kind 'ok' fades after a while, 'err' stays until the next action. */
  function flash(text, kind, box) {
    var el = box || msgEl;
    clearTimeout(msgTimer);
    el.textContent = text || '';
    el.className = 'msg' + (text ? ' on ' + (kind || 'ok') : '');
    if (text && !box) el.scrollIntoView({ block: 'nearest' });
    if (text && kind !== 'err' && !box) msgTimer = setTimeout(function () { flash(''); }, 6000);
  }

  /** Busy state for a button while a call runs. */
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label || 'Saving…'; btn.disabled = true; }
    else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
  }

  /** The window of the MyOrbix app around this page (same site), or null. */
  function shell() { try { return window.parent !== window && parent.document ? parent : null; } catch (e) { return null; } }

  function route() {
    var h = (location.hash || '#users').slice(1).split('/');
    var name = pages[h[0]] ? h[0] : 'users';
    Object.keys(pages).forEach(function (k) { $('pg-' + k).hidden = k !== name; });
    flash('');
    var s = shell();
    if (s && s.ORBIX_ADM_SEEN) s.ORBIX_ADM_SEEN(name); // side panel highlight + title
    pages[name].open(h.slice(1));
    window.scrollTo(0, 0);
  }

  window.ADM = {
    esc: esc, $: $, api: api, flash: flash, busy: busy, shell: shell,
    page: function (name, def) { pages[name] = def; },
    go: function (hash) { if (location.hash === '#' + hash) route(); else location.hash = hash; },
    start: function () {
      msgEl = $('msg');
      window.addEventListener('hashchange', route);
      route();
    }
  };
})();
