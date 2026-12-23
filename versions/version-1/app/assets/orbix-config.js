/* MyOrbix deployment settings.
 * equationApi: URL of server/equation-api.js. Leave '' to use Claude built into claude.ai (works only when MyOrbix is opened inside Claude). */
window.ORBIX_CONFIG = {
  equationApi: '',
  // URL of server/trace-api.js. Leave '' to use the example Production Booking built into the page (demo replay).
  traceApi: '',     // e.g. 'https://orbix.your-plant.local:8788/api/trace'   // e.g. 'https://orbix.your-plant.local:8787/api/read-equation'
  // URL that sends MyOrbix alert emails (material available, material shortage). Leave '' to only record them in Master Data › Email log.
  // MyOrbix posts JSON { event, to: ['Name <mail>'], subject, body, wo } to it.
  mailApi: ''       // e.g. 'https://orbix.your-plant.local:8789/api/mail'
};
