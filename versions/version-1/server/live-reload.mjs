// Live reload while developing (24 Dec 2026): a change saved in app/ shows in every open MyOrbix tab at once,
// without pressing refresh. A stylesheet change is swapped in place (the page keeps its state); any other change
// reloads the tab. Pages shown in frames inside the app reload with the tab that holds them.
//
// Off unless the server is started with MYORBIX_LIVE_RELOAD=1 (24 Dec: it was on by default, and every saved file
// or server restart reloaded the app in everyone's open tabs while they were using it). Never on with NODE_ENV=production.
// Server code (server/*.mjs, myorbix-db/lib) is not hot-swapped: start the server with  node --watch myorbix-server.mjs
// and it restarts itself on such changes; open tabs notice the restart and reload once it is back.
import { watch } from 'node:fs'
import { randomBytes } from 'node:crypto'

const PATH = '/__live-reload'
const DEBOUNCE_MS = 150
const PING_MS = 25000
// editor and system leftovers that are not part of the app
const IGNORE = /(^|[\\/])(\.git|node_modules)([\\/]|$)|~$|\.(swp|swx|tmp|crdownload)$|(^|[\\/])\.#/i

export const liveReloadEnabled = () => process.env.NODE_ENV !== 'production' && process.env.MYORBIX_LIVE_RELOAD === '1'

// Runs in the top window only. "hello" carries the server's start id: a new id after a reconnect = the server
// restarted, so the tab reloads. "css" swaps stylesheets in the tab and in its same-site frames.
const CLIENT = `<script>/* MyOrbix live reload (development only) */(function(){
if(window.top!==window||!window.EventSource)return;
var boot=null,es=new EventSource('${PATH}');
es.addEventListener('hello',function(e){if(boot&&boot!==e.data)location.reload();boot=e.data});
es.addEventListener('reload',function(){location.reload()});
es.addEventListener('css',function(){var t='lr='+Date.now();
 function swap(d){try{[].forEach.call(d.querySelectorAll('link[rel="stylesheet"]'),function(l){var u=new URL(l.href,d.baseURI);if(u.origin!==location.origin)return;u.searchParams.set('lr',t.slice(3));l.href=u.href});
  [].forEach.call(d.querySelectorAll('iframe'),function(f){try{if(f.contentDocument)swap(f.contentDocument)}catch(x){}})}catch(x){}}
 swap(document)});
})();</script>`

/** @param {{ root: string, log: (msg: string) => void }} deps */
export function createLiveReload ({ root, log }) {
  const boot = randomBytes(6).toString('hex')
  const clients = new Set()
  let pending = new Set()
  let timer = null

  const sendAll = (event, data = '1') => {
    for (const res of clients) res.write(`event: ${event}\ndata: ${data}\n\n`)
  }
  const flush = () => {
    timer = null
    const files = [...pending]
    pending = new Set()
    if (!files.length || !clients.size) return
    const cssOnly = files.every((f) => /\.css$/i.test(f))
    sendAll(cssOnly ? 'css' : 'reload')
    log(`live reload: ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''} changed, ${clients.size} tab${clients.size === 1 ? '' : 's'} ${cssOnly ? 'restyled' : 'reloaded'}`)
  }

  try {
    const watcher = watch(root, { recursive: true }, (_type, name) => {
      // no extension = a folder (Windows reports the folder of a changed file too); files only
      if (!name || IGNORE.test(name) || !/\.[a-z0-9]+$/i.test(name)) return
      pending.add(String(name).replace(/\\/g, '/'))
      clearTimeout(timer)
      timer = setTimeout(flush, DEBOUNCE_MS)
    })
    watcher.on('error', (err) => log(`live reload: stopped watching (${err.message})`))
  } catch (err) {
    log(`live reload: cannot watch ${root} (${err.message})`)
  }
  setInterval(() => { for (const res of clients) res.write(': ping\n\n') }, PING_MS).unref()

  return {
    /** The event stream the tabs listen to; returns true when the request was for it. */
    handle (req, res, path) {
      if (path !== PATH) return false
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
      res.write(`retry: 1000\nevent: hello\ndata: ${boot}\n\n`)
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return true
    },
    /** Adds the listener to a page's HTML (before </body>, or at the end). */
    inject (html) {
      const at = html.lastIndexOf('</body>')
      return at < 0 ? html + CLIENT : html.slice(0, at) + CLIENT + '\n' + html.slice(at)
    },
    /** True for a page opened in the tab itself (not in a frame, not fetched by a script). */
    isTopPage (req) {
      const dest = req.headers['sec-fetch-dest']
      return dest === 'document' || (!dest && /text\/html/.test(req.headers.accept || ''))
    }
  }
}
