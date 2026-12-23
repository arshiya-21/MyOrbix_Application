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
  function kv(label, value, html) { return '<div class="kv"><span>' + esc(label) + '</span><div>' + (html || esc(value) || '-') + '</div></div>'; }

  function drawView() {
    var c = info;
    var place = [c.city, c.state, countryLabel(c.country)].filter(Boolean).join(', ');
    var addr = [esc(c.name), esc([c.address1, c.address2].filter(Boolean).join(', ')), esc(place), esc(c.zip)].filter(Boolean).join('<br>');
    var logo = c.logo
      ? '<img class="logo" src="/api/logo?v=' + encodeURIComponent(c.logo.version) + '" alt="Company logo"><small class="hint">' + esc(c.logo.fileName) + '</small>'
      : '';
    $('ciView').innerHTML = '<div class="civ">' +
      '<div>' + kv('Director', c.managingDir) + kv('Website', c.website, c.website && linkHtml(c.website)) + '</div>' +
      '<div>' + (c.twitter ? kv('Twitter', '', linkHtml(c.twitter)) : '') + (c.linkedin ? kv('LinkedIn', '', linkHtml(c.linkedin)) : '') + '</div>' +
      '<h3>Contact</h3>' +
      '<div><address>' + addr + '</address></div>' +
      '<div>' + kv('Phone', c.phone1) + (c.phone2 ? kv('Phone', c.phone2) : '') + (c.email1 ? kv('E-mail', c.email1) : '') +
        (c.email2 ? kv('E-mail', c.email2) : '') + kv('Time-Zone', cleanTz(c.timezone)) +
        kv('Currency', c.currency ? c.currency + (currencyName && currencyName.of(c.currency) ? ' - ' + currencyName.of(c.currency) : '') : '') +
        kv('Company Logo', '', logo) + '</div>' +
      '</div>';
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
