// Alerts of published loops, kept in the customer's own database (loop_alert): one row per time an alert fired,
// from start to back-to-normal. Rows are written by the server's alert check (lib/alert-engine.js) and by other
// systems through the alerts API (source 'api'). E-mails go to the central mail_outbox (lib/mailer.js sends them).
// The table is added to an existing customer database the first time it is needed (customer-schema.sql has it too).

export const ALERT_TABLE_SQL = `CREATE TABLE IF NOT EXISTS loop_alert (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  loop_id        BIGINT UNSIGNED NOT NULL,
  line_id        BIGINT UNSIGNED NOT NULL,
  process_key    VARCHAR(40)     NOT NULL,
  version_id     BIGINT UNSIGNED NULL      COMMENT 'process_loop_version.id that was live when it fired',
  alert_key      VARCHAR(200)    NOT NULL  COMMENT 'lim:<tag>, rule:<id>, eng:<rule id>, ext:<key from the API>',
  kind           VARCHAR(20)     NOT NULL  COMMENT 'limit, eng (calculated field alert), external',
  source         VARCHAR(12)     NOT NULL DEFAULT 'engine'  COMMENT 'engine (server check) or api (raised by another system)',
  severity       TINYINT UNSIGNED NOT NULL COMMENT '1 Advisory, 2 Warning, 3 Critical',
  peak_severity  TINYINT UNSIGNED NOT NULL,
  name           VARCHAR(200)    NULL,
  message        VARCHAR(500)    NOT NULL,
  tag_id         VARCHAR(200)    NULL,
  equipment      VARCHAR(200)    NULL,
  zone           VARCHAR(200)    NULL,
  value          DOUBLE          NULL      COMMENT 'value when it fired',
  status         VARCHAR(12)     NOT NULL DEFAULT 'active',
  started_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  cleared_at     DATETIME(3)     NULL,
  mails_sent     INT UNSIGNED    NOT NULL DEFAULT 0,
  last_mail_at   DATETIME(3)     NULL,
  raised_by      VARCHAR(160)    NULL      COMMENT 'user name, for alerts raised or cleared through the API',
  PRIMARY KEY (id),
  KEY idx_loop_alert_loop_status (loop_id, status),
  KEY idx_loop_alert_key (loop_id, alert_key, started_at),
  KEY idx_loop_alert_started (started_at),
  CONSTRAINT chk_loop_alert_status CHECK (status IN ('active', 'cleared')),
  CONSTRAINT fk_loop_alert_loop FOREIGN KEY (loop_id) REFERENCES process_loop (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Alerts of published loops: each row one alert from start to back to normal'`

const ready = new WeakSet()
/** Adds loop_alert to a customer database that does not have it yet (once per pool). */
export async function ensureAlertTable (pool) {
  if (ready.has(pool)) return
  await pool.query(ALERT_TABLE_SQL)
  ready.add(pool)
}

const cut = (s, n) => (s == null ? null : String(s).slice(0, n))
const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null)

/** The published loops of a customer's lines: [{ id, line_id, process_key, name, published_version_id }]. */
export async function publishedLoops (pool, linePkeys) {
  if (!linePkeys.length) return []
  const [rows] = await pool.query(
    `SELECT id, line_id, process_key, name, published_version_id FROM process_loop
      WHERE published_version_id IS NOT NULL AND line_id IN (?) ORDER BY line_id, process_key`, [linePkeys])
  return rows
}

export async function loopLayout (pool, versionId) {
  const [[r]] = await pool.query('SELECT layout FROM process_loop_version WHERE id = ?', [versionId])
  return r ? r.layout : null
}

/** Active alerts of a loop, by key. */
export async function activeAlerts (pool, loopId, source = null) {
  const [rows] = await pool.query(
    `SELECT * FROM loop_alert WHERE loop_id = ? AND status = 'active'${source ? ' AND source = ?' : ''}`, source ? [loopId, source] : [loopId])
  return new Map(rows.map((r) => [r.alert_key, r]))
}

/** When this alert was last e-mailed (any earlier row with the same key), or null. */
export async function lastMailed (pool, loopId, key) {
  const [[r]] = await pool.query('SELECT MAX(last_mail_at) AS t FROM loop_alert WHERE loop_id = ? AND alert_key = ?', [loopId, key])
  return r && r.t ? new Date(r.t).getTime() : null
}

export async function openAlert (pool, loop, a, place, extra = {}) {
  const [r] = await pool.query(
    `INSERT INTO loop_alert (loop_id, line_id, process_key, version_id, alert_key, kind, source, severity, peak_severity,
       name, message, tag_id, equipment, zone, value, raised_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [loop.id, loop.line_id, loop.process_key, loop.published_version_id ?? null, cut(a.key, 200), a.kind || 'limit', extra.source || 'engine',
      a.sev, a.sev, cut(place.name, 200), cut(a.msg || place.name || a.key, 500) || a.key, cut(a.tagId, 200), cut(place.equipment, 200),
      cut(place.zone, 200), num(a.val), cut(extra.by, 160)])
  return r.insertId
}

export async function updateAlert (pool, id, a) {
  await pool.query(
    `UPDATE loop_alert SET severity = ?, peak_severity = GREATEST(peak_severity, ?), message = ?, updated_at = CURRENT_TIMESTAMP(3)
      WHERE id = ? AND status = 'active'`, [a.sev, a.sev, cut(a.msg, 500) || 'Alert', id])
}

export async function clearAlert (pool, id, by = null) {
  const [r] = await pool.query(
    `UPDATE loop_alert SET status = 'cleared', cleared_at = CURRENT_TIMESTAMP(3), updated_at = CURRENT_TIMESTAMP(3),
       raised_by = COALESCE(?, raised_by) WHERE id = ? AND status = 'active'`, [cut(by, 160), id])
  return r.affectedRows === 1
}

export async function markMailed (pool, id) {
  await pool.query('UPDATE loop_alert SET mails_sent = mails_sent + 1, last_mail_at = CURRENT_TIMESTAMP(3) WHERE id = ?', [id])
}

/** Queues one e-mail per recipient in the central mail_outbox. */
export async function queueAlertMail (central, m) {
  if (!m || !m.to || !m.to.length) return 0
  const html = `<pre style="font:13px/1.5 Consolas,Menlo,monospace;white-space:pre-wrap">${m.text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</pre>`
  for (const to of m.to) {
    await central.query('INSERT INTO mail_outbox (to_email, subject, body, body_html) VALUES (?, ?, ?, ?)', [cut(to, 255), cut(m.subject, 255), m.text, html])
  }
  return m.to.length
}

/** Alerts for the API: newest first. status: 'active' | 'all'. */
export async function listAlerts (pool, { lineId, process = null, status = 'active', limit = 100, before = null }) {
  const where = ['line_id = ?']
  const args = [lineId]
  if (process) { where.push('process_key = ?'); args.push(process) }
  if (status === 'active') where.push("status = 'active'")
  if (before) { where.push('id < ?'); args.push(before) }
  const [rows] = await pool.query(
    `SELECT id, process_key, alert_key, kind, source, severity, peak_severity, name, message, tag_id, equipment, zone, value, status,
            started_at, updated_at, cleared_at, mails_sent, last_mail_at, raised_by
       FROM loop_alert WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`, [...args, Math.min(500, Math.max(1, limit))])
  return rows.map((r) => ({
    id: r.id,
    process: r.process_key,
    key: r.alert_key,
    kind: r.kind,
    source: r.source,
    severity: r.severity,
    peakSeverity: r.peak_severity,
    name: r.name,
    message: r.message,
    tag: r.tag_id,
    equipment: r.equipment,
    zone: r.zone,
    value: r.value,
    status: r.status,
    startedAt: r.started_at,
    updatedAt: r.updated_at,
    clearedAt: r.cleared_at,
    mailsSent: r.mails_sent,
    lastMailAt: r.last_mail_at,
    by: r.raised_by
  }))
}
