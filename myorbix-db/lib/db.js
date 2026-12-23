// Database connections: one pool for the central orbix_dev, and one pool per
// customer database, opened from customers.db_properties (as SandMan's
// MasterService.getDataSourceForCustomer).
import mysql from 'mysql2/promise'

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1'])

/**
 * Extra mysql2 options for a host. MySQL 8 (caching_sha2_password) needs the server's public key
 * for a full sign-in when its password cache is empty (after a MySQL restart); mysql2 refuses that
 * by default. Allowed only for this machine, where the key cannot be swapped in transit.
 */
export function secureOptions (host) {
  return LOOPBACK.has(String(host).toLowerCase()) ? { allowPublicKeyRetrieval: true } : {}
}

const CENTRAL_POOL_SIZE = 10
const CUSTOMER_POOL_SIZE = 5

export function createCentralPool (cfg) {
  return mysql.createPool({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password,
    database: cfg.centralDb, connectionLimit: CENTRAL_POOL_SIZE, ...secureOptions(cfg.host)
  })
}

/** "jdbc:mysql://127.0.0.1:3306/demo_orbix" -> { host, port, database } */
export function parseJdbcUrl (url) {
  const m = /^jdbc:mysql:\/\/([^:/?#]+)(?::(\d{1,5}))?\/([A-Za-z0-9_]{1,64})(?:[?#].*)?$/.exec(String(url ?? ''))
  if (!m) throw new Error('customer database address is not valid')
  return Object.freeze({ host: m[1], port: m[2] ? Number(m[2]) : 3306, database: m[3] })
}

/** Pools per customer, created on first use and kept for the life of the server. */
export function createCustomerPools () {
  const pools = new Map()
  return Object.freeze({
    get (customerPkey, dbProperties) {
      if (pools.has(customerPkey)) return pools.get(customerPkey)
      const props = typeof dbProperties === 'string' ? JSON.parse(dbProperties) : dbProperties
      if (!props?.url) throw new Error('customer has no database set up')
      const { host, port, database } = parseJdbcUrl(props.url)
      const pool = mysql.createPool({
        host, port, database, user: props.username, password: props.password, connectionLimit: CUSTOMER_POOL_SIZE,
        ...secureOptions(host)
      })
      pools.set(customerPkey, pool)
      return pool
    },
    /** Closes and drops a customer's pool (after its db_properties change). */
    async forget (customerPkey) {
      const pool = pools.get(customerPkey)
      pools.delete(customerPkey)
      if (pool) await pool.end()
    },
    async closeAll () {
      await Promise.all([...pools.values()].map((p) => p.end()))
      pools.clear()
    }
  })
}
