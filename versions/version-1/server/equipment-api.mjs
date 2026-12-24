// The Digital Twin equipment library (central orbix.equipment_symbol), managed by the super admin.
//
//   GET  /api/equipment-library?process=<loop>   a signed-in customer's Studio: items to hide, super admin equipment
//   GET  /mosa/api/equipment                     the whole library, with the foundry processes
//   POST /mosa/api/equipment/item/<key>          name, category, customers (and processes), shown / hidden; left out = kept
//   GET  /mosa/api/equipment/item/<key>/definition   a super admin item, for the designer
//   DELETE /mosa/api/equipment/item/<key>        removes a super admin item (built-in items can only be hidden)
//   POST /mosa/api/equipment/custom              saves equipment from the designer { definition, svg }
//   POST /mosa/api/equipment/import              { format: 'sandman-equipment', items: [...] } (the Studio's export file)
//   GET  /mosa/api/equipment/export              the super admin items, in that format
//   GET|POST /mosa/api/customers/<pkey>/processes   the foundry processes a customer runs ([] = all)
//   POST /mosa/api/equipment/process/<key>/customers  { customers: [pkey] | ['*'] } the customers that get a process
import { readJson, sendJson } from './http-util.mjs'
import {
  processList, addProcess, listSymbols, validateSymbolChange, updateSymbol, validateCustomEquipment, saveCustomEquipment,
  getCustomEquipment, exportCustomEquipment, deleteCustomEquipment, customerProcesses, setCustomerProcesses, libraryFor, allCustomerProcesses, setProcessCustomers
} from '../../../myorbix-db/lib/equipment-symbols.js'
import { AuthError } from '../../../myorbix-db/lib/auth.js'

const ITEM_RE = /^\/mosa\/api\/equipment\/item\/([A-Za-z0-9_-]{1,80})(\/definition)?$/
const CUSTOMER_PROCESSES_RE = /^\/mosa\/api\/customers\/(\d{1,9})\/processes$/
const PROCESS_CUSTOMERS_RE = /^\/mosa\/api\/equipment\/process\/([a-z]{1,20})\/customers$/
const DEFINITION_BODY_MAX = 6 * 1024 * 1024
const IMPORT_BODY_MAX = 24 * 1024 * 1024
const PROCESS_RE = /^[A-Za-z0-9_-]{1,40}$/

/** @param {{ central, log }} deps */
export function createEquipmentApi ({ central, log }) {
  const ok = (res, body = { ok: true }) => sendJson(res, 200, body)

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
    const cp = CUSTOMER_PROCESSES_RE.exec(path)
    if (cp) {
      const pkey = Number(cp[1])
      if (method === 'GET') ok(res, { processes: processList(), runs: await customerProcesses(central, pkey) })
      else if (method === 'POST') {
        const runs = await setCustomerProcesses(central, pkey, (await readJson(req)).runs, admin.userName)
        log(`customer ${pkey} processes set to ${runs.length ? runs.join(',') : 'all'} by ${admin.userName}`)
        ok(res, { runs })
      } else sendJson(res, 405, { error: 'Not allowed.' })
      return true
    }
    if (!path.startsWith('/mosa/api/equipment')) return false

    if (path === '/mosa/api/equipment' && method === 'GET') {
      // 24 Dec: the customers an item can be offered to (the list page ticks customers instead of processes)
      const [customers] = await central.query('SELECT pkey, name FROM customers WHERE deleted = 0 ORDER BY name')
      const runs = await allCustomerProcesses(central) // each customer's foundry processes ([] = every one)
      ok(res, { processes: processList(), customers: customers.map((c) => ({ pkey: c.pkey, name: c.name, runs: runs.get(c.pkey) || [] })), items: await listSymbols(central) })
      return true
    }
    // 24 Dec: a new foundry process (Others › Equipment, "+ New process")
    if (path === '/mosa/api/equipment/process' && method === 'POST') {
      const p = await addProcess(central, (await readJson(req))?.name, admin.userName)
      log(`process "${p.name}" (${p.key}) added by ${admin.userName}`)
      ok(res, { process: p, processes: processList() })
      return true
    }
    // 24 Dec: which customers get a foundry process (the process list of Others › Equipment)
    const pc = PROCESS_CUSTOMERS_RE.exec(path)
    if (pc) {
      if (method !== 'POST') { sendJson(res, 405, { error: 'Not allowed.' }); return true }
      const body = await readJson(req)
      const r = await setProcessCustomers(central, pc[1], body?.customers, admin.userName)
      log(`process "${pc[1]}" given to ${Array.isArray(body?.customers) && body.customers.includes('*') ? 'every customer' : 'customers ' + (body?.customers || []).join(',')} (${r.changed} changed) by ${admin.userName}`)
      ok(res, r)
      return true
    }
    if (path === '/mosa/api/equipment/custom' && method === 'POST') {
      const body = await readJson(req, DEFINITION_BODY_MAX)
      const item = validateCustomEquipment(body)
      const r = await saveCustomEquipment(central, item, body.processes, admin.userName)
      log(`equipment "${item.key}" ${r.added ? 'added' : 'changed'} by super admin ${admin.userName}`)
      ok(res, r)
      return true
    }
    if (path === '/mosa/api/equipment/import' && method === 'POST') {
      const body = await readJson(req, IMPORT_BODY_MAX)
      if (body?.format !== 'sandman-equipment' || !Array.isArray(body.items)) throw new AuthError('This is not a Studio equipment library file.')
      const report = { added: 0, changed: 0, skipped: [] }
      for (const def of body.items.slice(0, 500)) {
        try {
          const r = await saveCustomEquipment(central, validateCustomEquipment({ definition: def }), body.processes, admin.userName)
          if (r.added) report.added++; else report.changed++
        } catch (err) {
          if (!(err instanceof AuthError)) throw err
          report.skipped.push({ id: String(def?.id ?? '').slice(0, 80), reason: err.message })
        }
      }
      log(`equipment import by ${admin.userName}: ${report.added} added, ${report.changed} changed, ${report.skipped.length} skipped`)
      ok(res, report)
      return true
    }
    if (path === '/mosa/api/equipment/export' && method === 'GET') {
      sendJson(res, 200, await exportCustomEquipment(central), { 'Content-Disposition': 'attachment; filename="myorbix-equipment.json"' })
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
          log(`equipment "${key}"${change.customers ? ` offered to customers ${change.customers}` : ''}${change.processes ? ` set to processes ${change.processes}` : ''}, ${change.active ? 'shown' : 'hidden'} by ${admin.userName}`)
          ok(res)
        }
        return true
      }
      if (method === 'DELETE') {
        if (!(await deleteCustomEquipment(central, key))) sendJson(res, 400, { error: 'Built-in equipment cannot be deleted. Hide it instead.' })
        else {
          log(`equipment "${key}" deleted by ${admin.userName}`)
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
