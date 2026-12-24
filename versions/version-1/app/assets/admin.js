/* MyOrbix Administration pages (admin.html), as SandMan's Administration menu.
   Shared parts: which page is open (#users, #user/<id>, #roles, #info, #holidays), server calls and messages.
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

  /** Yes / no question in the page's own style; resolves true or false. */
  function ask(o) {
    var d = $('askDlg');
    $('askT').textContent = o.title; $('askP').textContent = o.text; $('askYes').textContent = o.yes;
    $('askYes').className = 'btn' + (o.danger ? ' red' : ''); $('askNo').textContent = o.no || 'Cancel';
    return new Promise(function (ok) {
      d.returnValue = '';
      d.addEventListener('close', function () { ok(d.returnValue === 'yes'); }, { once: true });
      d.showModal(); $('askNo').focus();
    });
  }

  /** Puts messages under the fields: list of [element, message]; returns true when there are none. */
  function check(form, list) {
    [].forEach.call(form.querySelectorAll('.bad'), function (e) { e.remove(); });
    [].forEach.call(form.querySelectorAll('[aria-invalid]'), function (e) { e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby'); });
    list.forEach(function (x) {
      var s = document.createElement('small'); s.className = 'bad'; s.id = x[0].id + '-bad'; s.textContent = x[1];
      x[0].setAttribute('aria-invalid', 'true'); x[0].setAttribute('aria-describedby', s.id); x[0].insertAdjacentElement('afterend', s);
    });
    if (list.length) list[0][0].focus();
    return !list.length;
  }

  /** A page with unsaved ticks sets ADM.dirty = function () { return true or false }. */
  function isDirty() { return Boolean(window.ADM.dirty && window.ADM.dirty()); }
  var now = '', last = '', shownView = '';

  function route() {
    if (location.hash === now && isDirty()) return;
    if (now && isDirty()) {
      var next = location.hash;
      history.replaceState(null, '', now);
      ask({ title: 'Leave without saving?', text: 'Your changes on this page are not saved yet.', yes: 'Leave', no: 'Stay', danger: true }).then(function (yes) {
        if (!yes) return;
        window.ADM.dirty = null;
        location.hash = next;
      });
      return;
    }
    window.ADM.dirty = null;
    var h = (location.hash || '#users').slice(1).split('/');
    if (h[0] === 'access') h = ['user', h[1], 'access']; // the address used before
    var name = pages[h[0]] ? h[0] : 'users';
    now = location.hash || '#users';
    // a page with a view opens on top of that other page, so the page under it stays as it is
    var view = pages[name].view || name, same = view === shownView;
    if (pages[last] && pages[last].close && last !== name) pages[last].close(name);
    last = name; shownView = view;
    Object.keys(pages).forEach(function (k) { if (!pages[k].view) $('pg-' + k).hidden = k !== view; });
    flash('');
    var s = shell();
    if (s && s.ORBIX_ADM_SEEN) s.ORBIX_ADM_SEEN(pages[name].menu || name); // side panel highlight + title
    pages[name].open(h.slice(1));
    if (!same) window.scrollTo(0, 0);
  }

  window.ADM = {
    esc: esc, $: $, api: api, flash: flash, busy: busy, shell: shell, ask: ask, check: check, dirty: null,
    page: function (name, def) { pages[name] = def; },
    go: function (hash) { if (location.hash === '#' + hash) route(); else location.hash = hash; },
    start: function () {
      msgEl = $('msg');
      window.addEventListener('hashchange', route);
      window.addEventListener('beforeunload', function (e) { if (isDirty()) e.preventDefault(); });
      route();
    }
  };
})();
