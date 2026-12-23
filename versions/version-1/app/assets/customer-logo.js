/* 21 Dec · The customer's own logo in the MyOrbix app (stored in the database, set by MPM or the company admin).
   - every user: logo + company name under the MyOrbix mark in the side menu (logo only when the menu is collapsed);
   - company admin only: a "Company logo" card at the top of Administration › Plant & Configuration to upload,
     replace or remove it. The server checks the role again; this only decides what is shown. */
(function () {
  'use strict';
  var C = window.ORBIX_CUSTOMER;
  if (!C) return;
  var MAX = 1024 * 1024;
  var TYPES = /^image\/(png|jpeg|webp|svg\+xml)$/;
  var EXT = /\.(png|jpe?g|webp|svg)$/i;
  var version = C.logoVersion;

  var css = document.createElement('style');
  css.textContent =
    '.cxl{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid #EEF0F3;min-height:52px;box-sizing:border-box}' +
    '.cxl img{max-height:34px;max-width:96px;object-fit:contain;flex:none}' +
    '.cxl span{font:600 12px/1.3 Inter,system-ui,sans-serif;color:#475467;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}' +
    'body.rc .cxl{justify-content:center;padding:8px 6px}body.rc .cxl span{display:none}body.rc .cxl img{max-width:44px;max-height:30px}' +
    '.cxa{grid-column:1/-1;display:flex;gap:18px;align-items:center;flex-wrap:wrap;background:#fff;border:1px solid #E4E7EC;border-radius:8px;padding:14px 16px;margin:0 0 18px}' +
    '.cxa .pv{width:150px;height:64px;display:flex;align-items:center;justify-content:center;border:1px dashed #D0D5DD;border-radius:6px;background:#F9FAFB;color:#667085;font-size:12px;flex:none}' +
    '.cxa .pv img{max-width:140px;max-height:54px;object-fit:contain}' +
    '.cxa h3{margin:0 0 2px;font:600 15px Inter,system-ui,sans-serif;color:#101828}.cxa p{margin:0 0 10px;font-size:13px;color:#667085}' +
    '.cxa button{font:600 13px Inter,system-ui,sans-serif;border-radius:6px;padding:7px 14px;cursor:pointer;margin-right:8px;border:1px solid #D0D5DD;background:#fff;color:#344054}' +
    '.cxa button.pri{background:#4D6B1F;border-color:#4D6B1F;color:#fff}.cxa button:disabled{opacity:.6;cursor:default}' +
    '.cxa .st{display:block;margin-top:8px;font-size:13px}.cxa .st.bad{color:#B42318}.cxa .st.ok{color:#3B6D11}';
  document.head.appendChild(css);

  function url() { return '/api/logo?v=' + version; }
  function img(alt) { var i = document.createElement('img'); i.src = url(); i.alt = alt; return i; }

  // ---- side menu strip ---------------------------------------------------------------------
  var strip = null;
  function drawStrip() {
    var head = document.querySelector('#oxRail .xh');
    if (!head) return false;
    if (!version) { if (strip) { strip.remove(); strip = null; } return true; }
    if (!strip) { strip = document.createElement('div'); strip.className = 'cxl'; head.parentNode.insertBefore(strip, head.nextSibling); }
    strip.textContent = '';
    strip.appendChild(img((C.customer || 'Company') + ' logo'));
    var n = document.createElement('span'); n.textContent = C.customer || ''; strip.appendChild(n);
    strip.title = C.customer || '';
    return true;
  }
  (function wait(tries) { if (!drawStrip() && tries > 0) setTimeout(function () { wait(tries - 1); }, 250); })(40);

  // ---- company admin card --------------------------------------------------------------------
  if (!C.isAdmin) return;
  var card, pv, st, up, del, file;
  function say(text, bad) { st.textContent = text || ''; st.className = 'st' + (text ? (bad ? ' bad' : ' ok') : ''); }
  function drawCard() {
    pv.textContent = '';
    if (version) pv.appendChild(img('Company logo')); else pv.textContent = 'No logo yet';
    up.textContent = version ? 'Replace logo' : 'Upload logo';
    del.hidden = !version;
  }
  function changed(v, message) { version = v; drawCard(); drawStrip(); say(message); }
  function busy(on) { up.disabled = on; del.disabled = on; }

  function send(path, opts) {
    return fetch(path, Object.assign({ method: 'POST', credentials: 'same-origin' }, opts)).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) throw new Error(b.error || 'That did not work. Try again.');
        return b;
      });
    });
  }
  function upload() {
    var f = file.files && file.files[0];
    if (!f) return;
    if (!TYPES.test(f.type) && !EXT.test(f.name)) { say('The logo must be a PNG, JPG, WebP or SVG image.', true); return; }
    if (f.size > MAX) { say('The logo is larger than 1 MB.', true); return; }
    busy(true); say('Uploading…');
    send('/api/logo', { body: f, headers: { 'Content-Type': TYPES.test(f.type) ? f.type : 'application/octet-stream', 'X-File-Name': encodeURIComponent(f.name) } })
      .then(function () { changed(Date.now(), 'Logo saved. Everyone in your company sees it from their next page load.'); },
        function (e) { say(e.message, true); })
      .then(function () { busy(false); });
  }
  function remove() {
    if (!window.confirm('Remove your company logo from MyOrbix?')) return;
    busy(true);
    send('/api/logo/remove', { body: '{}', headers: { 'Content-Type': 'application/json' } })
      .then(function () { changed(null, 'Logo removed.'); }, function (e) { say(e.message, true); })
      .then(function () { busy(false); });
  }
  function buildCard() {
    var adm = document.querySelector('#v-admin .adm');
    if (!adm) return false;
    card = document.createElement('div'); card.className = 'cxa';
    pv = document.createElement('div'); pv.className = 'pv';
    var t = document.createElement('div');
    var h = document.createElement('h3'); h.textContent = 'Company logo';
    var p = document.createElement('p'); p.textContent = 'Shown in the menu for everyone in your company. PNG, JPG, WebP or SVG, up to 1 MB.';
    file = document.createElement('input'); file.type = 'file'; file.hidden = true;
    file.accept = 'image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg';
    up = document.createElement('button'); up.type = 'button'; up.className = 'pri';
    del = document.createElement('button'); del.type = 'button'; del.textContent = 'Remove logo';
    st = document.createElement('span'); st.className = 'st'; st.setAttribute('role', 'status');
    up.addEventListener('click', function () { file.value = ''; file.click(); });
    file.addEventListener('change', upload);
    del.addEventListener('click', remove);
    t.appendChild(h); t.appendChild(p); t.appendChild(up); t.appendChild(del); t.appendChild(file); t.appendChild(st);
    card.appendChild(pv); card.appendChild(t);
    var after = adm.querySelector('.adh');
    adm.insertBefore(card, after ? after.nextSibling : adm.firstChild);
    drawCard();
    return true;
  }
  (function wait(tries) { if (!buildCard() && tries > 0) setTimeout(function () { wait(tries - 1); }, 250); })(40);
})();
