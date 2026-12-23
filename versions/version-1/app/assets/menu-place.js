/* Header Platform menu (#prod): open it under the Platform button, starting at the button's left edge,
   instead of centred on the page. If it would run past the right edge of the window, it shifts left to stay on screen. */
(function () {
  var GAP = 16, MIN_W = 620;
  function place() {
    var menu = document.getElementById('prod'), btn = document.querySelector('.hdr .npb');
    if (!menu || !btn || menu.hidden) return;
    var host = menu.offsetParent || document.body, hr = host.getBoundingClientRect(), br = btn.getBoundingClientRect();
    menu.style.right = 'auto'; menu.style.margin = '0';
    var left = br.left - hr.left - 12, room = document.documentElement.clientWidth - hr.left - left - GAP;
    menu.style.width = Math.min(760, Math.max(MIN_W, room), document.documentElement.clientWidth - GAP * 2) + 'px';
    var w = menu.offsetWidth,
        maxLeft = Math.min(hr.width, document.documentElement.clientWidth - hr.left) - w - GAP;
    menu.style.left = Math.max(GAP, Math.min(left, maxLeft)) + 'px';
  }
  function init() {
    var menu = document.getElementById('prod'); if (!menu) return;
    new MutationObserver(place).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
    addEventListener('resize', place);
    place();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
