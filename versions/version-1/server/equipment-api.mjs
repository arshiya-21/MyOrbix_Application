// The Digital Twin equipment library (central orbix.equipment_symbol), managed by the super admin.
//
//   GET  /api/equipment-library?process=<loop>   a signed-in customer's Studio: items to hide, super admin equipment
//   GET  /mosa/api/equipment                     the whole library, with the foundry processes
//   POST /mosa/api/equipment/item/<key>          name, category, customers (and processes), shown / hidden; left out = kept
//   GET  /mosa/api/equipment/item/<key>/definition   a super admin item, for the designer
//   DELETE /mosa/api/equipment/item/<key>        deletes an item (a built-in one is marked deleted and hidden)
//   DELETE /mosa/api/equipment/category/<key>    deletes a category (its equipment must be in another one too)
//   DELETE /mosa/api/equipment/process/<key>     deletes a process without categories; ?all=1 also its categories and their equipment
//   POST /mosa/api/equipment/custom              saves equipment from the designer { definition, svg }
//   POST /mosa/api/equipment/import              { format: 'sandman-equipment', items: [...] } (the Studio's export file)
//   GET  /mosa/api/equipment/export              the super admin items, in that format
//   GET|POST /mosa/api/customers/<pkey>/processes   the foundry processes a customer runs ([] = all)
//   POST /mosa/api/equipment/process/<key>/customers  { customers: [pkey] | ['*'] } the customers that get a process
import { readJson, sendJson } from './http-util.mjs'
import {
  processList, categoryList, addProcess, addCategory, renameCategory, checkCategoryName, setCategoryItems, replaceBuiltinEquipment, setCategoryCustomers, listSymbols, validateSymbolChange, updateSymbol, validateCustomEquipment, saveCustomEquipment,
  getCustomEquipment, exportCustomEquipment, deleteCustomEquipment, customerProcesses, setCustomerProcesses, libraryFor, allCustomerProcesses, setProcessCustomers,
  saveThumb, MAX_THUMB_BYTES, deleteEquipment, deleteCategory, deleteProcess
} from '../../../myorbix-db/lib/equipment-symbols.js'
import { AuthError } from '../../../myorbix-db/lib/auth.js'
import { listLibraryChanges } from '../../../myorbix-db/lib/activity.js'

const THUMB_RE = /^\/mosa\/api\/equipment\/thumb\/([A-Za-z0-9_-]{1,80})$/
const ITEM_RE = /^\/mosa\/api\/equipment\/item\/([A-Za-z0-9_-]{1,80})(\/definition)?$/
const CUSTOMER_PROCESSES_RE = /^\/mosa\/api\/customers\/(\d{1,9})\/processes$/
const PROCESS_CUSTOMERS_RE = /^\/mosa\/api\/equipment\/process\/([a-z]{1,20})\/customers$/
const PROCESS_ONE_RE = /^\/mosa\/api\/equipment\/process\/([a-z]{1,20})$/
const CATEGORY_RE = /^\/mosa\/api\/equipment\/category\/([a-z]{1,20})$/
const CATEGORY_CUSTOMERS_RE = /^\/mosa\/api\/equipment\/category\/([a-z]{1,20})\/customers$/
const DEFINITION_BODY_MAX = 6 * 1024 * 1024
const IMPORT_BODY_MAX = 24 * 1024 * 1024
const PROCESS_RE = /^[A-Za-z0-9_-]{1,40}$/

const PROCESS_CATEGORIES_RE = /^\/mosa\/api\/equipment\/processes\/([a-z]{1,20})\/categories$/
const PREVIEW = 14 // pictures per category on the categories page

// an item's categories are its process tags; '*' = every category
const everyCategory = (it) => !it.processes?.length || it.processes.includes('*')
const inCategories = (it, keys) => everyCategory(it) || it.processes.some((k) => keys.includes(k))
const ownCategory = (it, key) => !everyCategory(it) && it.processes.includes(key)
const categoriesOf = (processKey) => categoryList().filter((c) => c.process === processKey)

/** @param {{ central, log }} deps */
export function createEquipmentApi ({ central, log, activity = null }) {
  const ok = (res, body = { ok: true }) => sendJson(res, 200, body)
  // the library, without the Studio's stand-in for a missing drawing ("Equipment not found in Library")
  const libraryItems = async () => (await listSymbols(central)).filter((it) => it.key !== 'unmapped')

  /** The customer's Studio library for one loop. */
  async function forUser (req, res, path, method, url, user) {
    if (path !== '/api/equipment-library') return false
    if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
    if (!user) { sendJson(res, 401, { error: 'Sign in first.' }); return true }
    const process = String(url.searchParams.get('process') || 'sand')
    if (!PROCESS_RE.test(process)) { sendJson(res, 400, { error: 'Unknown process.' }); return true }
    ok(res, await libraryFor(central, user.customerPkey, process))
    return true
  }

  /** Super admin routes; the caller has checked the super admin is signed in. */
  async function forAdmin (req, res, path, method, admin) {
    // 24 Dec: every library change goes to the server log and to Activity (no customer, or the customer it was about)
    const note = (action, customerPkey, line) => {
      log(line)
      const summary = line.replace(/ by (?:super admin )?\S+(?=: |$)/, '')
      activity?.change(req, { by: { type: 'super_admin', pkey: admin.pkey }, customerPkey, action, summary: summary.charAt(0).toUpperCase() + summary.slice(1) })
    }
    if (path === '/mosa/api/equipment/history' && method === 'GET') {
      ok(res, { changes: await listLibraryChanges(central, 'equipment.', 300) })
      return true
    }
    const cp = CUSTOMER_PROCESSES_RE.exec(path)
    if (cp) {
      const pkey = Number(cp[1])
      if (method === 'GET') ok(res, { processes: categoryList(), runs: await customerProcesses(central, pkey) })
      else if (method === 'POST') {
        const runs = await setCustomerProcesses(central, pkey, (await readJson(req)).runs, admin.userName)
        note('equipment.customer_processes', pkey, `customer ${pkey} processes set to ${runs.length ? runs.join(',') : 'all'} by ${admin.userName}`)
        ok(res, { runs })
      } else sendJson(res, 405, { error: 'Not allowed.' })
      return true
    }
    if (!path.startsWith('/mosa/api/equipment')) return false

    /* 24 Dec: Others › Equipment reads each level with its own call:
         GET equipment/processes                    the processes, their categories and who gets each
         GET equipment/processes/<p>/categories     one process's categories, counts and a few pictures each
         GET equipment/items?process=&category=     the equipment of a process, or of one of its categories */
    if (path === '/mosa/api/equipment/processes' && method === 'GET') {
      const [customers] = await central.query('SELECT pkey, name FROM customers WHERE deleted = 0 ORDER BY name')
      const [runs, items] = await Promise.all([allCustomerProcesses(central), libraryItems()])
      ok(res, {
        processes: processList().map((p) => {
          const cats = categoriesOf(p.key), keys = cats.map((c) => c.key)
          return { key: p.key, name: p.name, categories: cats.map((c) => ({ key: c.key, name: c.name })), equipment: items.filter((it) => inCategories(it, keys)).length }
        }),
        customers: customers.map((c) => ({ pkey: c.pkey, name: c.name, runs: runs.get(c.pkey) || [] }))
      })
      return true
    }
    const pcat = PROCESS_CATEGORIES_RE.exec(path)
    if (pcat && method === 'GET') {
      const p = processList().find((x) => x.key === pcat[1])
      if (!p) { sendJson(res, 404, { error: 'Unknown process.' }); return true }
      const items = await libraryItems()
      ok(res, {
        process: p,
        categories: categoriesOf(p.key).map((c) => {
          const own = items.filter((it) => ownCategory(it, c.key))
            .sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name))
          return { key: c.key, name: c.name, equipment: own.length, hidden: own.filter((it) => !it.active).length,
            preview: own.slice(0, PREVIEW).map((it) => ({ key: it.key, name: it.name, active: it.active, updatedOn: it.updatedOn })) }
        })
      })
      return true
    }
    if (path === '/mosa/api/equipment/items' && method === 'GET') {
      const q = new URL(req.url, 'http://local').searchParams
      const c = categoryList().find((x) => x.key === q.get('category'))
      const p = processList().find((x) => x.key === (c ? c.process : q.get('process')))
      if (q.get('category') && !c) { sendJson(res, 404, { error: 'Unknown category.' }); return true }
      if (q.get('process') && !p) { sendJson(res, 404, { error: 'Unknown process.' }); return true }
      const cats = p ? categoriesOf(p.key) : categoryList()
      const keys = cats.map((x) => x.key)
      const items = (await libraryItems()).filter((it) => (c ? ownCategory(it, c.key) : p ? inCategories(it, keys) : true))
      ok(res, {
        process: p || null, category: c ? { key: c.key, name: c.name } : null,
        categories: cats.map((x) => ({ key: x.key, name: x.name })),
        types: [...new Set(items.map((it) => it.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
        items
      })
      return true
    }
    // 24 Dec: a list picture (PNG) the console made of a drawing, kept so lists show at once (GET /api/symbols/<key>.thumb.png)
    const th = THUMB_RE.exec(path)
    if (th) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const body = await readJson(req, Math.ceil(MAX_THUMB_BYTES * 1.4) + 1024)
      const b64 = String(body?.png || '').replace(/^data:image\/png;base64,/, '')
      await saveThumb(central, th[1], body?.version, Buffer.from(b64, 'base64'))
      ok(res, { ok: true })
      return true
    }
    // 24 Dec: a new foundry process (Others › Equipment, "+ New process")
    if (path === '/mosa/api/equipment/process' && method === 'POST') {
      const p = await addProcess(central, (await readJson(req))?.name, admin.userName)
      note('equipment.process_add', null, `process "${p.name}" (${p.key}) added by ${admin.userName}`)
      ok(res, { process: p, processes: processList() })
      return true
    }
    // 24 Dec: a new category of a process (its categories page, "+ New category")
    if (path === '/mosa/api/equipment/category' && method === 'POST') {
      const body = await readJson(req)
      const c = await addCategory(central, body?.process, body?.name, admin.userName)
      note('equipment.category_add', null, `category "${c.name}" (${c.key}) added to process ${c.process} by ${admin.userName}`)
      ok(res, { category: c, categories: categoryList() })
      return true
    }
    // 24 Dec: Edit of a category: its name and its equipment ({ name, add: [item keys], remove: [item keys] })
    const cr = CATEGORY_RE.exec(path)
    if (cr) {
      if (method === 'DELETE') {
        const all = new URL(req.url, 'http://x').searchParams.get('all') === '1' // 24 Dec: with the equipment that is only in it
        const d = await deleteCategory(central, cr[1], admin.userName, { withEquipment: all })
        note('equipment.category_delete', null, `category ${d.key} "${d.name}" deleted (${d.equipment} equipment left it, ${d.deletedEquipment} deleted with it) by ${admin.userName}`)
        ok(res, { deleted: d, categories: categoryList() })
        return true
      }
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const body = await readJson(req, IMPORT_BODY_MAX)
      await checkCategoryName(central, cr[1], body?.name) // a bad name changes nothing
      const items = await setCategoryItems(central, cr[1], body?.add, body?.remove, admin.userName)
      const c = await renameCategory(central, cr[1], body?.name, admin.userName)
      note('equipment.category_save', null, `category ${c.key} saved as "${c.name}" (${items.added} equipment added, ${items.removed} taken out) by ${admin.userName}`)
      ok(res, { category: c, categories: categoryList(), ...items })
      return true
    }
    // 24 Dec: Delete of a process (only once it has no categories)
    const po = PROCESS_ONE_RE.exec(path)
    if (po) {
      if (method !== 'DELETE') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const all = new URL(req.url, 'http://x').searchParams.get('all') === '1' // 24 Dec: with its categories and their equipment
      const d = await deleteProcess(central, po[1], { withCategories: all, by: admin.userName })
      note('equipment.process_delete', null, `process ${d.key} "${d.name}" deleted (${d.deletedCategories} categories, ${d.deletedEquipment} equipment with it) by ${admin.userName}`)
      ok(res, { deleted: d, processes: processList() })
      return true
    }
    // 24 Dec: which customers get one category
    const cc = CATEGORY_CUSTOMERS_RE.exec(path)
    if (cc) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const body = await readJson(req)
      const r = await setCategoryCustomers(central, cc[1], body?.customers, admin.userName)
      note('equipment.category_customers', null, `category "${cc[1]}" given to ${Array.isArray(body?.customers) && body.customers.includes('*') ? 'every customer' : 'customers ' + (body?.customers || []).join(',')} (${r.changed} changed) by ${admin.userName}`)
      ok(res, r)
      return true
    }
    // 24 Dec: which customers get a process (all its categories)
    const pc = PROCESS_CUSTOMERS_RE.exec(path)
    if (pc) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const body = await readJson(req)
      const r = await setProcessCustomers(central, pc[1], body?.customers, admin.userName)
      note('equipment.process_customers', null, `process "${pc[1]}" given to ${Array.isArray(body?.customers) && body.customers.includes('*') ? 'every customer' : 'customers ' + (body?.customers || []).join(',')} (${r.changed} changed) by ${admin.userName}`)
      ok(res, r)
      return true
    }
    if (path === '/mosa/api/equipment/custom' && method === 'POST') {
      const body = await readJson(req, DEFINITION_BODY_MAX)
      const item = validateCustomEquipment(body)
      const r = body.replaces // 24 Dec: Edit of a built-in item: the edited drawing takes its place
        ? await replaceBuiltinEquipment(central, item, String(body.replaces), admin.userName)
        : await saveCustomEquipment(central, item, body.processes, admin.userName)
      note('equipment.save', null, `equipment "${item.key}" ${r.added ? 'added' : 'changed'}${r.replaced ? ` in place of "${r.replaced}"` : ''} by super admin ${admin.userName}`)
      ok(res, r)
      return true
    }
    if (path === '/mosa/api/equipment/import' && method === 'POST') {
      const body = await readJson(req, IMPORT_BODY_MAX)
      if (body?.format !== 'sandman-equipment' || !Array.isArray(body.items)) throw new AuthError('This is not a Studio equipment library file.')
      const report = { added: 0, changed: 0, skipped: [], ids: [] }
      for (const def of body.items.slice(0, 500)) {
        try {
          const pic = body.pictures && typeof body.pictures === 'object' ? body.pictures[def?.id] : '' // 24 Dec: the library picture from the file
          const r = await saveCustomEquipment(central, validateCustomEquipment({ definition: def, svg: typeof pic === 'string' ? pic : '' }), body.processes, admin.userName)
          if (def?.id) report.ids.push(String(def.id))
          if (r.added) report.added++; else report.changed++
        } catch (err) {
          if (!(err instanceof AuthError)) throw err
          report.skipped.push({ id: String(def?.id ?? '').slice(0, 80), reason: err.message })
        }
      }
      note('equipment.import', null, `equipment import by ${admin.userName}: ${report.added} added, ${report.changed} changed, ${report.skipped.length} skipped`)
      ok(res, report)
      return true
    }
    if (path === '/mosa/api/equipment/export' && method === 'GET') {
      const cat = String(new URL(req.url, 'http://x').searchParams.get('category') || '').toLowerCase()
      if (cat && !/^[a-z]{1,20}$/.test(cat)) throw new AuthError('Unknown category.')
      sendJson(res, 200, await exportCustomEquipment(central, cat), { 'Content-Disposition': `attachment; filename="myorbix-equipment${cat ? '-' + cat : ''}.json"` })
      return true
    }
    const m = ITEM_RE.exec(path)
    if (m) {
      const [, key, definition] = m
      if (definition) {
        if (method !== 'GET') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
        const def = await getCustomEquipment(central, key)
        if (!def) sendJson(res, 404, { error: 'Only equipment made here can be edited in the designer.' })
        else ok(res, { definition: def })
        return true
      }
      if (method === 'POST') {
        const change = validateSymbolChange(await readJson(req))
        if (!(await updateSymbol(central, key, change, admin.userName))) sendJson(res, 404, { error: 'There is no such equipment.' })
        else {
          note('equipment.change', null, `equipment "${key}"${change.customers ? ` offered to customers ${change.customers}` : ''}${change.processes ? ` set to processes ${change.processes}` : ''}, ${change.active ? 'shown' : 'hidden'} by ${admin.userName}`)
          ok(res)
        }
        return true
      }
      if (method === 'DELETE') {
        if (!(await deleteEquipment(central, key, admin.userName))) sendJson(res, 404, { error: 'That equipment is not in the library.' })
        else {
          note('equipment.delete', null, `equipment "${key}" deleted by ${admin.userName}`)
          ok(res)
        }
        return true
      }
      sendJson(res, 405, { error: 'Not allowed.' })
      return true
    }
    return false
  }

  return { forUser, forAdmin }
}
