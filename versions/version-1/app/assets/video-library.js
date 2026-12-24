/* MyOrbix 24 Dec: Library, the training videos the super admin publishes (Others › Video Library), for every customer.
   Opened from the menu (Library › Videos, its own module above Administration) through window.ORBIX_LIBRARY_OPEN(). Read only here: videos are
   added, changed and removed by the super admin. A video is a YouTube link or a file kept on the MyOrbix server. */
(function () {
  'use strict';
  var view = null, data = null, query = '';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function css() {
    if (document.getElementById('vl-css')) return;
    var s = document.createElement('style'); s.id = 'vl-css';
    s.textContent =
      '#v-library .ph{max-width:none}#v-library .vlh{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:18px}' +
      '#v-library .vlh>div:first-child{flex:1;min-width:260px}#v-library .vlh small{display:block;font:600 12px Inter,system-ui,sans-serif;color:#667085;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px}' +
      '#v-library .vlh p{margin:4px 0 0;color:#5B6678}' +
      '.vl-q{display:flex;align-items:center;gap:8px;height:38px;min-width:280px;padding:0 12px;border:1px solid #D0D5DD;border-radius:8px;background:#fff}' +
      '.vl-q input{border:0;outline:0;flex:1;font:14px Inter,system-ui,sans-serif;background:none}' +
      '.vl-sec{margin:0 0 26px}.vl-sec h3{display:flex;align-items:center;gap:10px;margin:0 0 12px;font:600 16px Inter,system-ui,sans-serif;color:#101828}' +
      '.vl-sec h3 span{font:500 12px Inter,system-ui,sans-serif;color:#667085;background:#F2F4F7;border-radius:999px;padding:2px 8px}' +
      '.vl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}' +
      '.vl-card{display:flex;flex-direction:column;text-align:left;padding:0;border:1px solid #E4E7EC;border-radius:10px;background:#fff;overflow:hidden;cursor:pointer;font:inherit;color:inherit;transition:box-shadow .15s,border-color .15s}' +
      '.vl-card:hover,.vl-card:focus-visible{border-color:#98A2B3;box-shadow:0 6px 18px -10px rgba(16,24,40,.35);outline:0}' +
      '.vl-th{position:relative;aspect-ratio:16/9;background:#101828 center/cover no-repeat;display:flex;align-items:center;justify-content:center}' +
      '.vl-th i{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.92);display:flex;align-items:center;justify-content:center;box-shadow:0 2px 10px rgba(0,0,0,.3)}' +
      '.vl-th i::after{content:"";margin-left:4px;border-left:14px solid #101828;border-top:9px solid transparent;border-bottom:9px solid transparent}' +
      '.vl-th em{position:absolute;right:8px;bottom:8px;font:600 11px Inter,system-ui,sans-serif;font-style:normal;color:#fff;background:rgba(0,0,0,.55);border-radius:4px;padding:2px 6px}' +
      '.vl-th em.vl-adm{right:auto;left:8px;background:#B54708}' +
      '.vl-body{padding:10px 12px 12px}.vl-body b{display:block;font:600 14px Inter,system-ui,sans-serif;color:#101828}' +
      '.vl-body span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:4px;font-size:13px;color:#667085;line-height:1.4}' +
      '.vl-empty{padding:40px 16px;text-align:center;color:#667085;background:#fff;border:1px dashed #D0D5DD;border-radius:10px}' +
      '.vl-play{position:fixed;inset:0;z-index:400;background:rgba(10,14,22,.78);display:flex;align-items:center;justify-content:center;padding:24px}' +
      '.vl-box{width:min(1100px,100%);background:#0B0F17;border-radius:12px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.5)}' +
      '.vl-box .vl-bar{display:flex;align-items:center;gap:12px;padding:10px 14px;color:#fff}.vl-box .vl-bar b{flex:1;font:600 15px Inter,system-ui,sans-serif}' +
      '.vl-box .vl-bar button{border:0;background:rgba(255,255,255,.12);color:#fff;width:32px;height:32px;border-radius:8px;cursor:pointer;font-size:16px}' +
      '.vl-box .vl-media{aspect-ratio:16/9;background:#000}.vl-box iframe,.vl-box video{width:100%;height:100%;border:0;display:block;background:#000}' +
      '.vl-box p{margin:0;padding:10px 14px 14px;color:#D0D5DD;font-size:13.5px;line-height:1.5}';
    document.head.appendChild(s);
  }

  function build() {
    if (view) return view;
    css();
    view = document.createElement('section');
    view.className = 'view'; view.id = 'v-library';
    view.innerHTML = '<div class="ph"><div class="vlh"><div><small>Library</small><h2>Videos</h2>' +
      '<p>Short videos that show you how to use MyOrbix, step by step. New videos are added here as soon as they are ready.</p></div>' +
      '<label class="vl-q"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#667085" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/></svg>' +
      '<input type="search" placeholder="Search videos" aria-label="Search videos"></label></div><div class="vl-list" aria-live="polite"></div></div>';
    var anchor = document.getElementById('v-admin');
    (anchor ? anchor.parentNode : document.body).insertBefore(view, anchor);
    view.querySelector('input').addEventListener('input', function () { query = this.value.trim().toLowerCase(); render(); });
    view.querySelector('.vl-list').addEventListener('click', function (e) {
      var b = e.target.closest('[data-vid]'); if (b) play(Number(b.dataset.vid));
    });
    return view;
  }

  function allVideos() {
    if (!data) return [];
    return data.sections.reduce(function (a, s) { return a.concat(s.videos); }, []).concat(data.loose);
  }
  function matches(v) { return !query || (v.title + ' ' + v.caption).toLowerCase().indexOf(query) >= 0; }
  function card(v) {
    var thumb = v.source === 'youtube' ? ' style="background-image:url(https://i.ytimg.com/vi/' + esc(v.youtubeId) + '/hqdefault.jpg)"' : '';
    return '<button type="button" class="vl-card" data-vid="' + v.id + '" aria-label="Play ' + esc(v.title) + '"><div class="vl-th"' + thumb + '><i></i>' +
      (v.source === 'file' ? '<em>Video</em>' : '') + (v.audience === 'admin' ? '<em class="vl-adm" title="Only your company admin sees this video">Admin only</em>' : '') + '</div><div class="vl-body"><b>' + esc(v.title) + '</b>' + (v.caption ? '<span>' + esc(v.caption) + '</span>' : '') + '</div></button>';
  }
  function render() {
    var list = view.querySelector('.vl-list');
    if (!data) { list.innerHTML = '<div class="vl-empty">Loading the library…</div>'; return; }
    var groups = data.sections.map(function (s) { return { title: s.title, videos: s.videos.filter(matches) }; });
    var loose = data.loose.filter(matches);
    if (loose.length) groups.push({ title: data.sections.length ? 'More videos' : 'Videos', videos: loose });
    groups = groups.filter(function (g) { return g.videos.length; });
    if (!groups.length) {
      list.innerHTML = '<div class="vl-empty">' + (allVideos().length ? 'No video matches “' + esc(query) + '”.' : 'No videos yet. How-to videos for MyOrbix will show up here once they are added.') + '</div>';
      return;
    }
    list.innerHTML = groups.map(function (g) {
      return '<div class="vl-sec"><h3>' + esc(g.title) + '<span>' + g.videos.length + '</span></h3><div class="vl-grid">' + g.videos.map(card).join('') + '</div></div>';
    }).join('');
  }

  function play(id) {
    var v = allVideos().filter(function (x) { return x.id === id; })[0]; if (!v) return;
    var media = v.source === 'youtube'
      ? '<iframe src="https://www.youtube-nocookie.com/embed/' + esc(v.youtubeId) + '?autoplay=1&rel=0" title="' + esc(v.title) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>'
      : '<video controls autoplay preload="metadata" src="/api/library/videos/' + v.id + '/file"></video>';
    var o = document.createElement('div'); o.className = 'vl-play'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', v.title);
    o.innerHTML = '<div class="vl-box"><div class="vl-bar"><b>' + esc(v.title) + '</b><button type="button" aria-label="Close" title="Close (Esc)">✕</button></div>' +
      '<div class="vl-media">' + media + '</div>' + (v.caption ? '<p>' + esc(v.caption) + '</p>' : '') + '</div>';
    function close() { document.removeEventListener('keydown', key); o.remove(); }
    function key(e) { if (e.key === 'Escape') close(); }
    o.addEventListener('click', function (e) { if (e.target === o) close(); });
    o.querySelector('.vl-bar button').onclick = close;
    document.addEventListener('keydown', key);
    document.body.appendChild(o);
    o.querySelector('.vl-bar button').focus();
  }

  function load() {
    render();
    fetch('/api/library', { credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 401) { location.href = '/home?next=' + encodeURIComponent(location.pathname.replace(/^\//, '')); throw new Error('Sign in first.'); }
        return r.json().then(function (b) { if (!r.ok) throw new Error(b.error || 'The library could not be loaded.'); return b; });
      })
      .then(function (b) { data = b; render(); })
      .catch(function (e) { view.querySelector('.vl-list').innerHTML = '<div class="vl-empty">' + esc(e.message) + '</div>'; });
  }

  window.ORBIX_LIBRARY_OPEN = function () {
    build();
    if (window.show) window.show('library');
    load();
    return true;
  };
})();
