// The address a request came from, for the activity log.
// Opened as localhost, the browser connects over loopback (::1 or 127.0.0.1), which says nothing useful,
// so those are written as this computer's own network address (for example 192.168.1.11).
import { networkInterfaces } from 'node:os'

const LOOPBACK = new Set(['::1', '127.0.0.1'])
const VIRTUAL = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|docker|br-|veth|virbr|Loopback|tailscale|zerotier/i
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/

/** This computer's main IPv4 address: a private one on a real adapter first, else any external one. */
export function machineIp (interfaces = networkInterfaces()) {
  const list = Object.entries(interfaces).flatMap(([name, addrs]) =>
    (addrs ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, address: a.address })))
  const real = list.filter((a) => !VIRTUAL.test(a.name))
  const pick = real.find((a) => PRIVATE.test(a.address)) ?? real[0] ?? list[0]
  return pick?.address ?? null
}

const SELF = machineIp()

/** A loopback address becomes this computer's network address; anything else is returned as it is. */
export function showIp (v, self = SELF) {
  const s = String(v ?? '').replace(/^::ffff:/, '')
  return LOOPBACK.has(s) && self ? self : s
}

/** Where the request came from, ready to store. */
export const clientIp = (req) => showIp(req.socket.remoteAddress)
