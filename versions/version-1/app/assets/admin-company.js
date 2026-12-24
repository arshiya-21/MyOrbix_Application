/* Customer Information, as SandMan /customer/info: details first, Edit opens the form (company admin only).
   Data: GET/POST /api/company; the logo uses the existing /api/logo upload (PNG, JPEG, WebP or SVG, up to 1 MB).
   Country, currency and time-zone lists come from the browser (Intl), so nothing has to be kept up to date here. */
(function () {
  'use strict';
  var A = window.ADM;
  var $ = A.$;
  var esc = A.esc;
  var info = null;
  var canEdit = false;
  var NOT_COUNTRIES = ['EU', 'EZ', 'UN', 'QO', 'XA', 'XB', 'ZZ'];
  var LOGO_TYPES = 'image/png,image/jpeg,image/webp,image/svg+xml';
  var LOGO_MAX = 1024 * 1024;

  var regionName = (function () { try { return new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }); } catch (e) { return null; } })();
  var currencyName = (function () { try { return new Intl.DisplayNames(['en'], { type: 'currency', fallback: 'none' }); } catch (e) { return null; } })();
  var countries = null;

  function countryList() {
    if (countries) return countries;
    countries = [];
    if (!regionName) return countries;
    var L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (var i = 0; i < 26; i++) {
      for (var j = 0; j < 26; j++) {
        var code = L[i] + L[j];
        var n = NOT_COUNTRIES.indexOf(code) < 0 && regionName.of(code);
        if (n && n !== code) countries.push([code, n]);
      }
    }
    countries.sort(function (a, b) { return a[1].localeCompare(b[1]); });
    return countries;
  }
  function supported(kind) { try { return Intl.supportedValuesOf(kind); } catch (e) { return []; } }
  /** Old rows may hold a country name ("India"); the form works with codes ("IN"). */
  function countryCode(v) {
    var s = String(v || '').trim();
    if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
    var hit = countryList().filter(function (c) { return c[1].toLowerCase() === s.toLowerCase(); })[0];
    return hit ? hit[0] : '';
  }
  function countryLabel(v) {
    var c = countryCode(v);
    return c && regionName ? (regionName.of(c) || v) : v;
  }
  function cleanTz(v) { return String(v || '').replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '').trim(); }

  function linkHtml(url) {
    return /^https?:\/\//i.test(url) ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(url.replace(/^https?:\/\//i, '').replace(/\/$/, '')) + '</a>' : esc(url);
  }
  function mailHtml(v) { return v ? '<a href="mailto:' + esc(v) + '">' + esc(v) + '</a>' : ''; }
  /** One list of label and value; empty rows are left out unless keep is set. */
  function rows(list) {
    return '<dl>' + list.filter(function (r) { return r[1] || r[2]; }).map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + (r[1] || '<span class="na">Not added</span>') + '</dd></div>'; }).join('') + '</dl>';
  }

  function drawView() {
    var c = info;
    var addr = [c.address1, c.address2, [c.city, c.state].filter(Boolean).join(', '), [countryLabel(c.country), c.zip].filter(Boolean).join(' ')].filter(Boolean).map(esc).join('<br>');
    var currency = c.currency ? c.currency + (currencyName && currencyName.of(c.currency) ? ' - ' + currencyName.of(c.currency) : '') : '';
    $('ciView').innerHTML = '<div class="card"><div class="co">' +
      (c.logo ? '<img class="logo" src="/api/logo?v=' + encodeURIComponent(c.logo.version) + '" alt="Company logo">' : '') +
      '<div><h2>' + esc(c.name) + '</h2>' + (c.shortName ? '<p class="sub">Short name: ' + esc(c.shortName) + '</p>' : '') + '</div></div>' +
      '<div class="cgrid"><section><h3>Company</h3>' + rows([['Director', esc(c.managingDir), 1], ['Address', addr, 1], ['Time zone', esc(cleanTz(c.timezone).replace(/_/g, ' ')), 1], ['Currency', esc(currency), 1], ['Logo', c.logo ? esc(c.logo.fileName) : '', 1]]) + '</section>' +
      '<section><h3>Contact</h3>' + rows([['Phone', esc(c.phone1), 1], ['Phone 2', esc(c.phone2)], ['E-mail', mailHtml(c.email1), 1], ['E-mail 2', mailHtml(c.email2)],
        ['Website', c.website && linkHtml(c.website), 1], ['LinkedIn', c.linkedin && linkHtml(c.linkedin)], ['Twitter', c.twitter && linkHtml(c.twitter)]]) + '</section></div></div>';
    $('ciEdit').hidden = !canEdit;
  }

  function opts(list, value, blank) {
    var has = !value || list.some(function (o) { return o[0] === value; });
    var all = has ? list : [[value, value]].concat(list);
    return '<option value="">' + esc(blank) + '</option>' + all.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (o[0] === value ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
  }
  function field(id, label, value, o) {
    o = o || {};
    return '<div class="f"><label for="' + id + '">' + esc(label) + (o.req ? ' <i>*</i>' : '') + '</label>' +
      '<input id="' + id + '" name="' + id.slice(2) + '" value="' + esc(value) + '"' + (o.max ? ' maxlength="' + o.max + '"' : '') +
      (o.type ? ' type="' + o.type + '"' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + ' autocomplete="off">' +
      (o.hint ? '<p class="hint">' + esc(o.hint) + '</p>' : '') + '</div>';
  }
  function select(id, label, html) {
    return '<div class="f"><label for="' + id + '">' + esc(label) + '</label><select id="' + id + '" name="' + id.slice(2) + '">' + html + '</select></div>';
  }

  function drawForm() {
    var c = info;
    var tz = cleanTz(c.timezone);
    var tzs = supported('timeZone').map(function (z) { return [z, z.replace(/_/g, ' ')]; });
    var curs = supported('currency').map(function (k) { return [k, k + (currencyName && currencyName.of(k) ? ' - ' + currencyName.of(k) : '')]; });
    $('ciForm').innerHTML = '<div class="cif"><h2>Company</h2>' +
      '<div class="f"><span class="lab">Company name</span><p>' + esc(c.name) + '</p><p class="hint">Set by MPM</p></div>' +
      field('f-shortName', 'Short name', c.shortName, { max: 60, req: true, hint: 'Used in SMS and short labels' }) +
      field('f-managingDir', 'Director', c.managingDir, { max: 200 }) +
      select('f-timezone', 'Time zone', opts(tzs, tz, 'Choose a time zone')) + select('f-currency', 'Currency', opts(curs, c.currency, 'Choose a currency')) +
      '<div class="f full"><span class="lab">Logo</span><div class="pick" id="logoBox">' + (c.logo ? '<img class="logo" src="/api/logo?v=' + encodeURIComponent(c.logo.version) + '" alt="Company logo">' : '') +
        '<input id="f-logo" type="file" accept="' + LOGO_TYPES + '"><label for="f-logo" class="btn ghost">' + (c.logo ? 'Change logo' : 'Choose logo') + '</label><span id="logoName" class="na"></span></div>' +
        '<p class="hint">PNG, JPEG, WebP or SVG, up to 1 MB</p></div>' +
      '<h2>Address</h2>' + field('f-address1', 'Address line 1', c.address1, { max: 255, req: true }) + field('f-address2', 'Address line 2', c.address2, { max: 255 }) +
      field('f-city', 'City', c.city, { max: 120, req: true }) + field('f-state', 'State', c.state, { max: 120 }) +
      select('f-country', 'Country', opts(countryList(), countryCode(c.country), 'Choose a country')) + field('f-zip', 'Postal code', c.zip, { max: 20 }) +
      '<h2>Contact</h2>' + field('f-phone1', 'Phone', c.phone1, { max: 40, req: true, type: 'tel' }) + field('f-phone2', 'Phone 2', c.phone2, { max: 40, type: 'tel' }) +
      field('f-email1', 'E-mail', c.email1, { max: 255, type: 'email' }) + field('f-email2', 'E-mail 2', c.email2, { max: 255, type: 'email' }) +
      field('f-website', 'Website', c.website, { max: 255, ph: 'https://' }) + field('f-linkedin', 'LinkedIn', c.linkedin, { max: 255, ph: 'https://' }) + field('f-twitter', 'Twitter', c.twitter, { max: 255, ph: 'https://' }) +
      '</div><div class="savebar"><span></span><button type="button" class="btn ghost" id="ciCancel">Cancel</button><button type="submit" class="btn">Save</button></div>';
    var start = JSON.stringify(values());
    A.dirty = function () { return !$('ciForm').hidden && (JSON.stringify(values()) !== start || $('f-logo').files.length > 0); };
    $('ciCancel').addEventListener('click', function () {
      if (!A.dirty()) { show(false); return; }
      A.ask({ title: 'Leave without saving?', text: 'Your changes are not saved yet.', yes: 'Leave', no: 'Stay', danger: true }).then(function (yes) { if (yes) show(false); });
    });
    $('f-logo').addEventListener('change', function () {
      var file = this.files[0];
      var old = $('logoBox').querySelector('img');
      $('logoName').textContent = file ? file.name : '';
      if (!file) return;
      var img = old || $('logoBox').insertBefore(new Image(), $('logoBox').firstChild);
      img.className = 'logo'; img.alt = 'New logo'; img.src = URL.createObjectURL(file);
    });
  }
  function values() {
    var body = {};
    [].forEach.call($('ciForm').querySelectorAll('input[name],select[name]'), function (i) { body[i.name] = i.value.trim(); });
    return body;
  }

  function show(edit) {
    $('ciView').hidden = edit;
    $('ciForm').hidden = !edit;
    $('ciEdit').hidden = edit || !canEdit;
    A.dirty = null;
    if (edit) { drawForm(); $('f-shortName').focus(); }
  }

  function uploadLogo(file) {
    if (!file) return Promise.resolve();
    if (file.size > LOGO_MAX) return Promise.reject(new Error('The logo is larger than 1 MB.'));
    return fetch('/api/logo', {
      method: 'POST', credentials: 'same-origin', body: file,
      headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name).slice(0, 200) }
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) { if (!r.ok) throw new Error(b.error || 'The logo could not be saved.'); });
    });
  }

  $('ciEdit').addEventListener('click', function () { show(true); });
  $('ciForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    var body = values();
    var bad = [['shortName', 'Enter the short name'], ['address1', 'Enter the address'], ['city', 'Enter the city'], ['phone1', 'Enter the phone number']]
      .filter(function (x) { return !body[x[0]]; }).map(function (x) { return [$('f-' + x[0]), x[1]]; });
    ['email1', 'email2'].forEach(function (k) { if (body[k] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body[k])) bad.push([$('f-' + k), 'This e-mail is not complete']); });
    ['website', 'linkedin', 'twitter'].forEach(function (k) { if (body[k] && !/^https?:\/\//i.test(body[k])) bad.push([$('f-' + k), 'Start with https://']); });
    if (!A.check(f, bad)) return;
    var btn = f.querySelector('[type=submit]');
    var file = $('f-logo').files[0];
    A.busy(btn, true);
    A.api('POST', '/api/company', body).then(function (saved) {
      info = saved;
      return uploadLogo(file).then(function () { return file ? A.api('GET', '/api/company').then(function (c) { info = c; }) : null; });
    }).then(function () {
      drawView();
      show(false);
      A.flash('Customer information saved.');
      var s = A.shell();
      if (file && s && s.ORBIX_LOGO_REFRESH) s.ORBIX_LOGO_REFRESH();
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { A.busy(btn, false); });
  });

  A.page('info', {
    open: function () {
      show(false);
      $('ciView').innerHTML = '<div class="card na">Loading…</div>';
      $('ciEdit').hidden = true;
      Promise.all([A.api('GET', '/api/company'), A.api('GET', '/api/me')]).then(function (r) {
        info = r[0];
        var me = r[1].user || r[1];
        canEdit = Boolean(me && me.isAdmin);
        drawView();
      }).catch(function (x) { $('ciView').innerHTML = ''; A.flash(x.message, 'err'); });
    }
  });
})();
