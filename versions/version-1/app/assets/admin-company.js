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
    return /^https?:\/\//i.test(url) ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(url) + '</a>' : esc(url);
  }
  /* Line icons (24px grid, drawn with the current colour). */
  var ICON = {
    org: '<rect x="4" y="3" width="11" height="18" rx="1"/><path d="M15 9h4a1 1 0 0 1 1 1v11H15M8 7h1M11 7h1M8 11h1M11 11h1M8 15h1M11 15h1M9 21v-3h2v3"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    phone: '<path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    coins: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    link: '<path d="M10 14 21 3M15 3h6v6M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICON[name] + '</svg>';
  }
  function linkHtml(url) {
    return /^https?:\/\//i.test(url)
      ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer"><span class="u">' + esc(url) + '</span>' + icon('link') + '</a>'
      : esc(url);
  }
  function lead(ic, label, value, html) {
    return '<div class="lead"><span class="ib">' + icon(ic) + '</span><div><span>' + esc(label) + '</span><b>' + (html || esc(value) || '-') + '</b></div></div>';
  }
  function line(ic, label, value, html) {
    return '<div class="li"><span class="ib">' + icon(ic) + '</span><span class="lk">' + esc(label) + '</span><div>' + (html || esc(value) || '-') + '</div></div>';
  }
  function box(ic, title, body) {
    return '<section class="cbox"><h3><span class="ib">' + icon(ic) + '</span>' + esc(title) + '</h3><div class="cb">' + body + '</div></section>';
  }

  function drawView() {
    var c = info;
    var street = [c.address1, c.address2].filter(Boolean).join(', ');
    var place = [c.city, c.state, countryLabel(c.country)].filter(Boolean).join(', ');
    var addr = '<address><b>' + esc(c.name) + '</b>' + [street, place, c.zip].filter(Boolean).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</address>';
    var logo = c.logo ? '<img class="logo" src="/api/logo?v=' + encodeURIComponent(c.logo.version) + '" alt="Company logo">' : '';
    var currency = c.currency ? c.currency + (currencyName && currencyName.of(c.currency) ? ' - ' + currencyName.of(c.currency) : '') : '';
    var leads = lead('org', 'Director', c.managingDir) + lead('web', 'Website', c.website, c.website && linkHtml(c.website)) +
      (c.twitter ? lead('web', 'Twitter', '', linkHtml(c.twitter)) : '') + (c.linkedin ? lead('web', 'LinkedIn', '', linkHtml(c.linkedin)) : '');
    var details = line('phone', 'Phone', c.phone1) + (c.phone2 ? line('phone', 'Phone', c.phone2) : '') +
      (c.email1 ? line('mail', 'E-mail', c.email1) : '') + (c.email2 ? line('mail', 'E-mail', c.email2) : '') +
      line('clock', 'Time-Zone', cleanTz(c.timezone)) + line('coins', 'Currency', currency) + line('image', 'Company Logo', '', logo);
    $('ciView').innerHTML = '<div class="card leads">' + leads + '</div>' +
      '<div class="cgrid">' + box('pin', 'Contact Address', addr) + box('phone', 'Contact Details', details) + '</div>';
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
    return '<div class="row' + (o.full ? ' full' : '') + '"><label for="' + id + '">' + esc(label) + (o.req ? ' <i>*</i>' : '') + '</label><div>' +
      '<input id="' + id + '" name="' + id.slice(2) + '" value="' + esc(value) + '"' + (o.max ? ' maxlength="' + o.max + '"' : '') +
      (o.type ? ' type="' + o.type + '"' : '') + (o.req ? ' required' : '') + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + ' autocomplete="off">' +
      (o.hint ? '<small class="hint">' + esc(o.hint) + '</small>' : '') + '</div></div>';
  }
  function select(id, label, html) {
    return '<div class="row"><label for="' + id + '">' + esc(label) + '</label><select id="' + id + '" name="' + id.slice(2) + '">' + html + '</select></div>';
  }

  function drawForm() {
    var c = info;
    var tz = cleanTz(c.timezone);
    var tzs = supported('timeZone').map(function (z) { return [z, z.replace(/_/g, ' ')]; });
    var curs = supported('currency').map(function (k) { return [k, k + (currencyName && currencyName.of(k) ? ' - ' + currencyName.of(k) : '')]; });
    $('ciForm').innerHTML = '<div class="cif">' +
      field('f-managingDir', 'Director', c.managingDir, { max: 200 }) + field('f-website', 'Website', c.website, { max: 255, ph: 'https://' }) +
      field('f-twitter', 'Twitter', c.twitter, { max: 255, ph: 'https://' }) + field('f-linkedin', 'LinkedIn', c.linkedin, { max: 255, ph: 'https://' }) +
      '<hr>' +
      '<div class="row"><span class="lab">Company Name</span><div class="ro">' + esc(c.name) + '</div></div>' +
      field('f-shortName', 'Company Short Name', c.shortName, { max: 60, req: true, hint: 'Used in SMS and short labels' }) +
      field('f-address1', 'Address1', c.address1, { max: 255, req: true }) + field('f-phone1', 'Contact No.1', c.phone1, { max: 40, req: true }) +
      field('f-address2', 'Address2', c.address2, { max: 255 }) + field('f-phone2', 'Contact No.2', c.phone2, { max: 40 }) +
      field('f-city', 'City', c.city, { max: 120, req: true }) + field('f-email1', 'E-mail 1', c.email1, { max: 255, type: 'email' }) +
      field('f-state', 'State', c.state, { max: 120 }) + field('f-email2', 'E-mail 2', c.email2, { max: 255, type: 'email' }) +
      select('f-country', 'Country', opts(countryList(), countryCode(c.country), 'Choose a country')) + field('f-zip', 'Zip', c.zip, { max: 20 }) +
      select('f-timezone', 'Time-Zone', opts(tzs, tz, 'Choose a time zone')) + select('f-currency', 'Currency', opts(curs, c.currency, 'Choose a currency')) +
      '<div class="row full"><label for="f-logo">Company Logo</label><div><input id="f-logo" type="file" accept="' + LOGO_TYPES + '">' +
        '<small class="hint">' + (c.logo ? 'Now: ' + esc(c.logo.fileName) + '. ' : '') + 'PNG, JPEG, WebP or SVG, up to 1 MB. Leave empty to keep the current logo.</small></div></div>' +
      '<div class="acts"><button type="submit" class="btn">Save</button><button type="button" class="btn ghost" id="ciCancel">Cancel</button></div>' +
      '</div>';
    $('ciCancel').addEventListener('click', function () { show(false); });
  }

  function show(edit) {
    $('ciView').hidden = edit;
    $('ciForm').hidden = !edit;
    $('ciEdit').hidden = edit || !canEdit;
    if (edit) { drawForm(); $('f-managingDir').focus(); }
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
    var body = {};
    [].forEach.call(f.querySelectorAll('input[name],select[name]'), function (i) { body[i.name] = i.value.trim(); });
    var missing = [['shortName', 'Company Short Name'], ['address1', 'Address1'], ['phone1', 'Contact No.1'], ['city', 'City']]
      .filter(function (x) { return !body[x[0]]; });
    if (missing.length) { A.flash('Fill in: ' + missing.map(function (x) { return x[1]; }).join(', ') + '.', 'err'); return; }
    var btn = f.querySelector('[type=submit]');
    var file = $('f-logo').files[0];
    A.busy(btn, true);
    A.api('POST', '/api/company', body).then(function (saved) {
      info = saved;
      return uploadLogo(file).then(function () { return file ? A.api('GET', '/api/company').then(function (c) { info = c; }) : null; });
    }).then(function () {
      drawView();
      show(false);
      A.flash('Customer Information saved.');
      var s = A.shell();
      if (file && s && s.ORBIX_LOGO_REFRESH) s.ORBIX_LOGO_REFRESH();
    }).catch(function (x) { A.flash(x.message, 'err'); }).then(function () { A.busy(btn, false); });
  });

  A.page('info', {
    open: function () {
      show(false);
      $('ciView').innerHTML = '<p class="na">Loading…</p>';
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
