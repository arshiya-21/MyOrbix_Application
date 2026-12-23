/* reCAPTCHA v2 "I'm not a robot" box for the website request forms (as SandMan's invite / request demo pages).
   The server adds this file, with window.ORBIX_CAPTCHA_KEY, only when keys are set in orbix.properties.
   Boxes: above Submit on the invite and demo forms; under the "Get updates" e-mail box once it is used.
   Sends through window.ORBIX_LEAD_SUBMIT(type, data), which the page's forms already call. */
(function () {
  'use strict';
  var KEY = window.ORBIX_CAPTCHA_KEY, URL = window.ORBIX_LEAD_URL;
  if (!KEY || !URL) return;
  var FULL_W = 304; // width of Google's normal box
  var spots = {}, ids = {}, ready = false;

  var css = document.createElement('style');
  css.textContent = '.oxcap{margin:22px 0 0;min-height:78px}.oxcap.cmp{min-height:144px}.panel form .oxcap{order:3}' +
    '.oxcap-nl{margin:12px 0 0;display:none}.oxcap-nl.on{display:block}';
  document.head.appendChild(css);

  /** Dark page behind the box? Then Google's dark box. */
  function isDark(el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
      var m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
      if (m && (m.length < 4 || Number(m[3]) > 0.5)) return (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) < 128;
    }
    return false;
  }

  function spot(type, holder, before) {
    var d = document.createElement('div');
    d.className = 'oxcap' + (type === 'updates' ? ' oxcap-nl' : '');
    holder.insertBefore(d, before || null);
    spots[type] = d;
  }

  document.querySelectorAll('form[data-type]').forEach(function (fm) {
    var sub = fm.querySelector('.ferr') || fm.querySelector('.fsub') || fm.querySelector('button[type=submit]');
    if (sub) spot(fm.dataset.type, sub.parentNode, sub);
  });
  var nl = document.getElementById('nlf');
  if (nl) {
    spot('updates', nl.parentNode, nl.nextSibling);
    var show = function () { spots.updates.classList.add('on'); render('updates'); };
    nl.addEventListener('focusin', show);
    nl.addEventListener('submit', show, true);
  }

  function render(type) {
    var d = spots[type];
    if (!ready || !d || ids[type] !== undefined || !d.offsetParent) return;
    var compact = d.parentNode.clientWidth < FULL_W;
    d.classList.toggle('cmp', compact);
    ids[type] = window.grecaptcha.render(d, {
      sitekey: KEY, theme: isDark(d) ? 'dark' : 'light', size: compact ? 'compact' : 'normal'
    });
  }
  function renderAll() { Object.keys(spots).forEach(function (t) { if (t !== 'updates' || spots.updates.classList.contains('on')) render(t); }); }

  window.oxCaptchaReady = function () { ready = true; renderAll(); };
  // the demo form starts hidden: draw its box when it is opened
  document.addEventListener('click', function () { setTimeout(renderAll, 0); });

  function fail(msg) { return Promise.reject(new Error(msg)); }

  window.ORBIX_LEAD_SUBMIT = function (type, data) {
    if (!ready || !window.grecaptcha) return fail('The "I\'m not a robot" box did not load. Check your connection and reload the page.');
    if (ids[type] === undefined) { render(type); return fail('Tick "I\'m not a robot", then send again.'); }
    var token = window.grecaptcha.getResponse(ids[type]);
    if (!token) return fail('Tick "I\'m not a robot", then send again.');
    return fetch(URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: type, data: data, captcha: token })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || 'The server could not save your request (error ' + r.status + '). Please try again.');
        return j;
      });
    }).then(function (j) { window.grecaptcha.reset(ids[type]); return j; },
      function (e) { window.grecaptcha.reset(ids[type]); return fail(e.message); });
  };

  var s = document.createElement('script');
  s.src = 'https://www.google.com/recaptcha/api.js?onload=oxCaptchaReady&render=explicit&hl=en';
  s.async = true; s.defer = true;
  s.onerror = function () { ready = false; };
  document.head.appendChild(s);
})();
