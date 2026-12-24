/* MyOrbix: Process & SOP check records for a signed-in customer, from the MyOrbix server
   (/api/loops/<line>/<process>/checks -> process_check_record), so every user sees the same history.
   A new record is saved under the signed-in user by the server; the browser cannot choose the name.
   Classic script, loaded after the Studio's scripts; fills the Studio's CPLOG and redraws Process & SOP. */
(function () {
  'use strict';
  const C = window.ORBIX_STUDIO;
  if (!(C && C.customer && C.line)) return;

  const proc = (new URLSearchParams(location.search).get('process') || 'sand').toLowerCase();
  const API = '/api/loops/' + C.line + '/' + encodeURIComponent(proc) + '/checks';
  const REFRESH_MS = 60 * 1000;

  async function call(method, body) {
    const r = await fetch(API, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = {};
    try { data = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) throw new Error(data.error || `The server answered ${r.status}.`);
    return data;
  }

  const toLog = r => ({ t: r.t, v: r.v, ok: r.ok, by: r.by, note: r.note || '', id: r.id });

  async function load() {
    try {
      const { records } = await call('GET');
      const log = {};
      records.forEach(r => (log[r.key] = log[r.key] || []).push(toLog(r)));
      CPLOG = log; // eslint-disable-line no-global-assign -- the Studio's check log (classic-script global)
      if (typeof cpAlerts === 'function') cpAlerts();
      if (typeof cpRefreshAll === 'function') cpRefreshAll();
    } catch (e) {
      /* not signed in any more, or the server is down: keep what is shown */
    }
  }

  /** Saves one check on the server; resolves with the record as the Studio keeps it. */
  window.orbixSaveCheck = async function (key, entry) {
    const { record } = await call('POST', { key, value: entry.v, ok: entry.ok, note: entry.note });
    return toLog(record);
  };

  load();
  setInterval(load, REFRESH_MS);
  // MyOrbix 24 Dec: a save by anyone in the company is announced at once (assets/orbix-db-store.js)
  window.addEventListener('orbix-db-change', function (e) { if (/\/checks$/.test(e.detail && e.detail.path || '')) load(); });
})();
