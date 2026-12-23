// Super admin dashboard, as SandMan's /smsa/admin/new_dashboard: one row per customer and line, showing
// whether its data is arriving. SandMan shows the From/To dates of prepared sand, rejection and consumption
// data; MyOrbix shows the last live reading, the line's database connections, its published Digital Loop
// and open alert tickets, read from each customer's own database. A customer whose database cannot be
// reached still gets its rows, marked as such.

export const LIVE_MINUTES = 15 // a reading newer than this counts as live
export const ENDING_DAYS = 30 // subscriptions ending within this many days need attention
const CLOSED_TICKETS = ['resolved', 'closed', 'cancelled'] // as the Digital Loop alert store
const CUSTOMER_TIMEOUT_MS = 4000

/** How fresh a line's data is: none | live | today | stale. */
export function freshness (lastReadingAt, now = new Date()) {
  if (!lastReadingAt) return 'none'
  const ageMin = (now - new Date(lastReadingAt)) / 60000
  if (ageMin <= LIVE_MINUTES) return 'live'
  return ageMin <= 24 * 60 ? 'today' : 'stale'
}

/** Things the super admin should look at, most important first. Each: { level: 'bad'|'warn', customerPkey, text }. */
export function attentionList (customers) {
  const out = []
  for (const c of customers) {
    if (!c.isActive) continue
    const name = c.name
    if (c.dbError) out.push({ level: 'bad', customerPkey: c.pkey, text: `${name}: its database cannot be reached (${c.dbError}).` })
    if (!c.admin) out.push({ level: 'warn', customerPkey: c.pkey, text: `${name}: no customer admin yet.` })
    if (c.subscription?.daysLeft != null && c.subscription.daysLeft < 0) {
      out.push({ level: 'bad', customerPkey: c.pkey, text: `${name}: subscription ended ${-c.subscription.daysLeft} days ago.` })
    } else if (c.subscription?.daysLeft != null && c.subscription.daysLeft <= ENDING_DAYS) {
      out.push({ level: 'warn', customerPkey: c.pkey, text: `${name}: subscription ends in ${c.subscription.daysLeft} days.` })
    } else if (!c.subscription) {
      out.push({ level: 'warn', customerPkey: c.pkey, text: `${name}: no active subscription.` })
    }
    for (const l of c.lines) {
      if (!l.isActive) continue
      if (l.connectionsFailing > 0) out.push({ level: 'bad', customerPkey: c.pkey, text: `${name} · ${l.name}: ${l.connectionsFailing} data connection(s) failed the last test.` })
      if (l.freshness === 'stale') out.push({ level: 'warn', customerPkey: c.pkey, text: `${name} · ${l.name}: no new reading for more than a day.` })
      if (l.openTickets > 0) out.push({ level: 'warn', customerPkey: c.pkey, text: `${name} · ${l.name}: ${l.openTickets} open alert ticket(s).` })
    }
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'bad' ? -1 : 1))
}

/** Totals for the tiles at the top. */
export function totals (customers) {
  const active = customers.filter((c) => c.isActive)
  const lines = active.flatMap((c) => c.lines.filter((l) => l.isActive))
  return {
    customers: customers.length,
    activeCustomers: active.length,
    lines: lines.length,
    liveLines: lines.filter((l) => l.freshness === 'live').length,
    linesNoData: lines.filter((l) => l.freshness === 'none' || l.freshness === 'stale').length,
    endingSoon: active.filter((c) => c.subscription?.daysLeft != null && c.subscription.daysLeft <= ENDING_DAYS).length,
    openTickets: lines.reduce((n, l) => n + l.openTickets, 0)
  }
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('no answer in time')), ms))])

/**
 * Per-line figures from one customer's own database (customer-schema.sql). The database holds one
 * customer only, so nothing is filtered by customer. Lines are production_line.id (= customer_line.line_pkey).
 */
async function customerLineStats (pool) {
  const q = (sql, params = []) => pool.query(sql, params).then(([rows]) => rows)
  const [readings, conns, loops, tickets] = await Promise.all([
    q(`SELECT pl.line_id AS line, MAX(v.read_at) AS last_at, COUNT(*) AS tags
         FROM tag_last_value v JOIN process_loop pl ON pl.id = v.loop_id GROUP BY pl.line_id`),
    q(`SELECT l.id AS line, COUNT(ds.id) AS n, SUM(ds.last_test_ok = 0) AS failing, MAX(ds.last_tested_at) AS tested_at
         FROM production_line l JOIN data_source ds ON ds.plant_id = l.plant_id OR ds.plant_id IS NULL GROUP BY l.id`),
    q(`SELECT pl.line_id AS line, MAX(v.version_no) AS version_no, MAX(v.created_at) AS published_on
         FROM process_loop pl JOIN process_loop_version v ON v.id = pl.published_version_id GROUP BY pl.line_id`),
    q(`SELECT pl.line_id AS line, COUNT(*) AS n
         FROM alert_ticket t JOIN process_loop pl ON pl.id = t.loop_id WHERE t.status NOT IN (?) GROUP BY pl.line_id`, [CLOSED_TICKETS])
  ])
  const byLine = (rows) => new Map(rows.map((r) => [r.line, r]))
  return { readings: byLine(readings), conns: byLine(conns), loops: byLine(loops), tickets: byLine(tickets) }
}

/**
 * Everything the dashboard shows.
 * @returns {Promise<{ generatedAt: string, customers: object[], totals: object, attention: object[] }>}
 */
export async function dashboardData (central, customerPools, now = new Date()) {
  const [[custRows], [lineRows], [subRows], [userRows]] = await Promise.all([
    central.query(`SELECT c.pkey, c.name, c.is_active, c.full_version, c.db_properties,
                          a.user_name AS admin_user_name
                     FROM customers c LEFT JOIN users a ON a.pkey = c.admin_pkey AND a.deleted = 0
                    WHERE c.deleted = 0 ORDER BY c.name`),
    central.query('SELECT customer_pkey, line_pkey, name, is_active, created_on FROM customer_line WHERE deleted = 0 ORDER BY name'),
    central.query(`SELECT customer_pkey, plan, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date, DATEDIFF(end_date, CURDATE()) AS days_left
                     FROM customer_subscription WHERE is_active = 1 AND deleted = 0`),
    central.query('SELECT customer_pkey, COUNT(*) AS n FROM users WHERE deleted = 0 GROUP BY customer_pkey')
  ])
  const subs = new Map(subRows.map((s) => [s.customer_pkey, s]))
  const users = new Map(userRows.map((u) => [u.customer_pkey, Number(u.n)]))

  const customers = await Promise.all(custRows.map(async (c) => {
    let stats = null
    let dbError = null
    try {
      stats = await withTimeout(customerLineStats(customerPools.get(c.pkey, c.db_properties)), CUSTOMER_TIMEOUT_MS)
    } catch (err) {
      dbError = err.code === 'ER_ACCESS_DENIED_ERROR' ? 'login refused' : err.code === 'ER_BAD_DB_ERROR' ? 'database missing' : (err.message || 'error').slice(0, 80)
    }
    const lines = lineRows.filter((l) => l.customer_pkey === c.pkey).map((l) => {
      const r = stats?.readings.get(l.line_pkey)
      const k = stats?.conns.get(l.line_pkey)
      const p = stats?.loops.get(l.line_pkey)
      const t = stats?.tickets.get(l.line_pkey)
      const lastReadingAt = r?.last_at ? new Date(r.last_at).toISOString() : null
      return {
        linePkey: l.line_pkey, name: l.name, isActive: l.is_active === 1, createdOn: l.created_on ? new Date(l.created_on).toISOString() : null,
        lastReadingAt, freshness: stats ? freshness(lastReadingAt, now) : 'unknown', tags: Number(r?.tags ?? 0),
        connections: Number(k?.n ?? 0), connectionsFailing: Number(k?.failing ?? 0),
        lastTestedAt: k?.tested_at ? new Date(k.tested_at).toISOString() : null,
        loopVersion: p?.version_no ?? null, loopPublishedOn: p?.published_on ? new Date(p.published_on).toISOString() : null,
        openTickets: Number(t?.n ?? 0)
      }
    })
    const s = subs.get(c.pkey)
    return {
      pkey: c.pkey, name: c.name, isActive: c.is_active === 1, fullVersion: c.full_version === 1,
      admin: c.admin_user_name ? { userName: c.admin_user_name } : null, users: users.get(c.pkey) ?? 0,
      subscription: s ? { plan: s.plan, endDate: s.end_date, daysLeft: s.days_left == null ? null : Number(s.days_left) } : null,
      dbError, lines
    }
  }))
  return { generatedAt: now.toISOString(), customers, totals: totals(customers), attention: attentionList(customers) }
}
