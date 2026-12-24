/* Real sign-in for /login, added by server/myorbix-server.mjs.
   Sets the login page's hooks to ask the server: sign-in (user name + password) and "Forgot password?" (reset link).
   If something already set the hook (e.g. the website copy), it is left alone. */
(function () {
  if (window.ORBIX_LOGIN_SUBMIT) return;
  function next() {
    var n = new URLSearchParams(location.search).get('next') || '';
    // a page file, or an app page /user/... (/user/dashboard is the home, as SandMan); anything else -> /user/dashboard
    return (/^[\w\-./]*\.html([?#].*)?$/.test(n) || /^\/?user(\/[a-z0-9-]+){1,4}\/?([?#].*)?$/.test(n)) && n.indexOf('//') < 0 ? '/' + n.replace(/^\/+/, '') : '/user/dashboard';
  }
  window.ORBIX_LOGIN_SUBMIT = function (c) {
    return fetch('/api/login', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userName: c.email, password: c.password, remember: !!c.remember })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) throw new Error(b.error || 'Sign-in failed. Please try again.');
        return { redirect: next(), user: { email: b.user.userName, name: b.user.name } };
      });
    });
  };
  // 24 Dec: the server e-mails a reset link (same answer whether or not the account exists)
  window.ORBIX_FORGOT = function (who) {
    return fetch('/api/forgot', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ who: who })
    }).then(function (r) {
      if (r.ok) return;
      return r.json().catch(function () { return {}; }).then(function (b) { throw new Error(b.error || 'Could not send the reset email. Please try again.'); });
    });
  };
})();
