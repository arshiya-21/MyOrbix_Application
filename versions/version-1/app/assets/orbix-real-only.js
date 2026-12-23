/* MyOrbix 23 Dec: a signed-in customer sees only real data.
   The Simulate ribbon tab (fault injection on sample values) is hidden, and the run button is called "Live":
   it shows values from the customer's own data sources only (empty until one is connected). */
(function () {
  if (!(typeof ORBIX_REAL === 'string' && ORBIX_REAL)) return
  function apply () {
    const tab = document.querySelector('.rtabs [data-rt="sim"]')
    if (tab) tab.hidden = true
    const run = document.getElementById('mMonitor')
    if (run && !run.dataset.oxLive) {
      run.dataset.oxLive = '1'
      run.title = 'Show live values from your data sources'
      const label = [...run.childNodes].find(n => n.nodeType === 3 && /Simulate/.test(n.textContent))
      if (label) label.textContent = 'Live'
    }
  }
  apply()
  document.addEventListener('DOMContentLoaded', apply)
})()
