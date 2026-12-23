/* MyOrbix super admin console: customer logo (SandMan customer_info.company_logo), stored in the database.
   Upload, replace and remove from the Details tab; shown in the customer header and the customer list. */
(function () {
  'use strict';
  var M = window.MOSA;
  var $ = function (id) { return document.getElementById(id); };
  var MAX = 1024 * 1024;
  var TYPES = /^image\/(png|jpeg|webp|svg\+xml)$/;
  var EXT = /\.(png|jpe?g|webp|svg)$/i;

  function logoUrl(c) { return '/mosa/api/customers/' + c.pkey + '/logo?v=' + c.logo.version; }
  function err(text) { M.show($('tab-details').querySelector('[data-err]'), text); }

  function render(c) {
    var prev = $('logoPrev'); prev.textContent = '';
    var head = $('cLogo');
    if (c.logo) {
      var img = document.createElement('img'); img.alt = c.name + ' logo'; img.src = logoUrl(c);
      prev.appendChild(img);
      head.src = logoUrl(c); head.alt = c.name + ' logo'; head.hidden = false;
      $('logoPick').textContent = 'Replace logo';
      $('logoDel').hidden = false;
      $('logoInfo').textContent = 'File: ' + c.logo.fileName + '. PNG, JPG, WebP or SVG, up to 1 MB. The customer admin can also change it.';
    } else {
      prev.textContent = 'No logo';
      head.hidden = true; head.removeAttribute('src');
      $('logoPick').textContent = 'Upload logo';
      $('logoDel').hidden = true;
      $('logoInfo').textContent = "PNG, JPG, WebP or SVG, up to 1 MB. Shown in the customer's app and in this console. The customer admin can also change it.";
    }
  }
  document.addEventListener('mosa:customer', function (e) { render(e.detail); });

  $('logoPick').addEventListener('click', function () { $('logoFile').value = ''; $('logoFile').click(); });
  $('logoFile').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    if (!TYPES.test(f.type) && !EXT.test(f.name)) { err('The logo must be a PNG, JPG, WebP or SVG image.'); return; }
    if (f.size > MAX) { err('The logo is larger than 1 MB.'); return; }
    var c = M.current(), btn = $('logoPick');
    M.run($('tab-details'), btn, 'Uploading…', function () {
      return fetch('/mosa/api/customers/' + c.pkey + '/logo', {
        method: 'POST', credentials: 'same-origin', body: f,
        headers: { 'Content-Type': TYPES.test(f.type) ? f.type : 'application/octet-stream', 'X-File-Name': encodeURIComponent(f.name) }
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (b) {
          if (!r.ok) throw Object.assign(new Error(b.error || 'The logo could not be saved.'), { status: r.status });
          return M.openCustomer(c.pkey, 'Logo saved for ' + c.name + '.');
        });
      });
    });
  });
  $('logoDel').addEventListener('click', function () {
    var c = M.current();
    if (!window.confirm('Remove the logo of ' + c.name + '? It disappears from their app too.')) return;
    M.run($('tab-details'), $('logoDel'), 'Removing…', function () {
      return M.api('POST', 'customers/' + c.pkey + '/logo/remove', {})
        .then(function () { return M.openCustomer(c.pkey, 'Logo removed for ' + c.name + '.'); });
    });
  });
})();
