import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kindOf, readable, groupStatement, timeColumnOf, studioTables } from '../lib/plant-reader.js'
import { linkedReadings, createLiveCache, readAll } from '../lib/live-readings.js'

const table = (name, cols, extra = {}) => ({ schema: null, table: name, name, columns: new Map(cols), primary: [], ...extra })

test('kindOf sorts database types into number, text and time', () => {
  assert.equal(kindOf('decimal'), 'num')
  assert.equal(kindOf('double precision'), 'num')
  assert.equal(kindOf('varchar'), 'text')
  assert.equal(kindOf('nvarchar'), 'text')
  assert.equal(kindOf('datetime2'), 'time')
  assert.equal(kindOf('timestamp without time zone'), 'time')
  assert.equal(kindOf('blob'), 'other')
})

test('readable turns DECIMAL and BIGINT text into numbers, keeps codes as text', () => {
  assert.equal(readable('12.50'), 12.5)
  assert.equal(readable('-3'), -3)
  assert.equal(readable('0012'), 12) // all digits: a number
  assert.equal(readable('PT-1042'), 'PT-1042')
  assert.equal(readable(null), null)
  assert.equal(readable(true), 1)
})

test('groupStatement quotes names, binds the row filter and asks for one row (MySQL)', () => {
  const t = table('sand lab', [['moisture', 'num'], ['ts', 'time'], ['mixer', 'text']])
  const { sql, params } = groupStatement('mysql', t, ['moisture', 'moisture'], { column: 'mixer', op: '=', value: "M1'; DROP" }, 'ts')
  assert.equal(sql, 'SELECT `moisture`, `ts` FROM `sand lab` WHERE `mixer` = ? ORDER BY `ts` DESC LIMIT 1')
  assert.deepEqual(params, ["M1'; DROP"])
})

test('groupStatement for SQL Server uses TOP 1, [names] and @p1; schema-qualified table', () => {
  const t = table('plant.melt', [['temp', 'num'], ['at', 'time']], { schema: 'plant', table: 'melt' })
  const { sql } = groupStatement('sqlserver', t, ['temp'], { column: 'furnace', op: '>=', value: '2' }, 'at')
  assert.equal(sql, 'SELECT TOP 1 [temp], [at] FROM [plant].[melt] WHERE [furnace] >= @p1 ORDER BY [at] DESC')
})

test('groupStatement for PostgreSQL uses $1; an unknown operator falls back to =', () => {
  const t = table('melt', [['temp', 'num']])
  const { sql } = groupStatement('postgres', t, ['temp'], { column: 'f', op: 'LIKE', value: 'x' }, null)
  assert.equal(sql, 'SELECT "temp" FROM "melt" WHERE "f" = $1 LIMIT 1')
})

test('timeColumnOf takes the asked date/time column, else the best-named one', () => {
  const t = table('x', [['value', 'num'], ['created_at', 'time'], ['ts', 'time'], ['note', 'text']])
  assert.equal(timeColumnOf(t, 'created_at'), 'created_at')
  assert.equal(timeColumnOf(t, 'note'), 'ts') // not a date: the best guess instead
  assert.equal(timeColumnOf(table('y', [['v', 'num']]), null), null)
})

test('studioTables gives the Studio its table shape with a row-filter guess', () => {
  const [t] = studioTables({ tables: new Map([['sand', table('sand', [['ts', 'time'], ['mixer_id', 'text'], ['moisture', 'num']])]]) })
  assert.deepEqual(t, { name: 'sand', key: 'mixer_id', time: 'ts', cols: [{ n: 'ts', t: 'datetime' }, { n: 'mixer_id', t: 'varchar' }, { n: 'moisture', t: 'float' }] })
})

test('linkedReadings takes only readings linked to a Data Connection source, grouped by connection', () => {
  const A = 'cnx_' + 'a'.repeat(20)
  const B = 'cnx_' + 'b'.repeat(20)
  const layout = {
    REG: {
      'M1.MOIST': { link: { src: 'conn_' + A, table: 'sand', col: 'moisture', keyCol: 'mixer', keyVal: 'M1', tcol: 'ts', scale: 1, offset: 0 } },
      'M1.TEMP': { link: { src: 'conn_' + A, table: 'sand', col: 'temp' } },
      'F1.T': { link: { src: 'conn_' + B, table: 'melt', col: 'temp', scale: 0.1 } },
      'DEMO.X': { link: { src: 'src_db', table: 'equipment_status', col: 'x' } },
      'CUST.Y': { link: { src: 'customer', table: 't', col: 'y' } },
      'TALL.Z': { link: { src: 'conn_' + A, table: 'tags', tall: true, keyCol: 'tag', keyVal: 'Z1' } },
      'NOLINK': {},
      'BAD': { link: { src: 'conn_../x', table: 't', col: 'c' } }
    }
  }
  const out = linkedReadings(layout)
  assert.deepEqual([...out.keys()].sort(), [A, B])
  assert.deepEqual(out.get(A).map((r) => r.id), ['M1.MOIST', 'M1.TEMP', 'TALL.Z'])
  assert.deepEqual(out.get(A)[0], { id: 'M1.MOIST', table: 'sand', column: 'moisture', keyColumn: 'mixer', keyValue: 'M1', timeColumn: 'ts' })
  assert.deepEqual(out.get(A)[2], { id: 'TALL.Z', table: 'tags', column: 'value', keyColumn: 'tag', keyValue: 'Z1' })
  assert.equal(out.get(B)[0].scale, 0.1)
  assert.equal(linkedReadings(null).size, 0)
})

test('the live cache parses a layout only when the loop changed', async () => {
  const cache = createLiveCache()
  let loads = 0
  const load = async () => { loads++; return JSON.stringify({ REG: { a: { link: { src: 'conn_cnx_' + 'c'.repeat(20), table: 't', col: 'v' } } } }) }
  await cache.readingsFor('k', 's1', load)
  await cache.readingsFor('k', 's1', load)
  assert.equal(loads, 1)
  await cache.readingsFor('k', 's2', load)
  assert.equal(loads, 2)
})

test('the live cache reads once for screens asking together, and keeps the last answer when a read fails', async () => {
  const cache = createLiveCache()
  let reads = 0
  const read = async () => { reads++; await new Promise((r) => setTimeout(r, 20)); return { values: { a: { v: reads } }, errors: {} } }
  const [x, y] = await Promise.all([cache.valuesFor('k', 'sig', read), cache.valuesFor('k', 'sig', read)])
  assert.equal(reads, 1)
  assert.equal(x.values.a.v, 1)
  assert.equal(y.values.a.v, 1)
  const again = await cache.valuesFor('k', 'sig', read)
  assert.equal(again.cached, true)
  assert.equal(reads, 1)
  // a different signature (loop saved, connection edited) is a new read
  await cache.valuesFor('k', 'sig2', read)
  assert.equal(reads, 2)
})

test('readAll says per reading when its connection was deleted', async () => {
  const uid = 'cnx_' + 'd'.repeat(20)
  const out = await readAll(new Map([[uid, [{ id: 'r1', table: 't', column: 'c' }]]]), new Map(), {})
  assert.match(out.errors.r1, /deleted/)
  assert.equal(out.sources['conn_' + uid].ok, false)
})

import { safeStatement, newestShape, newestOfKeysStatement } from '../lib/plant-reader.js'

test('safeStatement allows one SELECT and refuses writes, several statements and waiting', () => {
  assert.equal(safeStatement('  SELECT 1 AS value;  '), 'SELECT 1 AS value')
  assert.equal(safeStatement('WITH x AS (SELECT 1 v) SELECT v AS value FROM x'), 'WITH x AS (SELECT 1 v) SELECT v AS value FROM x')
  assert.throws(() => safeStatement('UPDATE t SET a = 1'), /Only SELECT/)
  assert.throws(() => safeStatement('SELECT 1; DROP TABLE t'), /One statement/)
  assert.throws(() => safeStatement('SELECT SLEEP(10)'), /may not/)
  assert.throws(() => safeStatement('SELECT * FROM t INTO OUTFILE "/tmp/x"'), /may not/)
  assert.throws(() => safeStatement('SELECT a FROM t FOR UPDATE'), /may not/)
  assert.throws(() => safeStatement(''), /empty/)
})

test('newestShape recognises "newest row for one key" (the Digital Loop statements), and nothing riskier', () => {
  const s = "SELECT CASE WHEN CAST(string2 AS DECIMAL(10,2)) BETWEEN 0 AND 27648\n THEN ROUND(CAST(string2 AS DECIMAL(10,2)) / 27648 * 200, 1) END AS value,\n entered AS recorded_at\nFROM plant_data.sand_system\nWHERE address = 'IW148'\nORDER BY mmid DESC\nLIMIT 1"
  const shape = newestShape(s)
  assert.equal(shape.table, 'plant_data.sand_system')
  assert.equal(shape.keyColumn, 'address')
  assert.equal(shape.keyValue, 'IW148')
  assert.equal(shape.orderColumn, 'mmid')
  assert.equal(shape.time, 'entered')
  assert.match(shape.expr, /^CASE WHEN/)
  assert.equal(newestShape("SELECT (SELECT x FROM y) AS value, e AS recorded_at FROM t WHERE a = 'b' ORDER BY id DESC LIMIT 1"), null)
  assert.equal(newestShape("SELECT moist AS value, entered AS recorded_at FROM t WHERE TRIM(location) = 'Disa 1' ORDER BY entered DESC LIMIT 1"), null)
})

test('newestOfKeysStatement asks the newest row of every key at once, keys as parameters', () => {
  const shape = newestShape("SELECT string2 AS value, entered AS recorded_at FROM db.sand WHERE address = 'I5.6' ORDER BY mmid DESC LIMIT 1")
  const { sql, params } = newestOfKeysStatement('mysql', shape, ['I5.6', "I5.2'x"], ['string2', 'ROUND(string3, 1)'])
  assert.equal(sql, 'SELECT s.address AS __k, (string2) AS __e0, (ROUND(string3, 1)) AS __e1, s.entered AS __t FROM db.sand s JOIN (SELECT address AS __gk, MAX(mmid) AS __gm FROM db.sand WHERE address IN (?, ?) GROUP BY address) g ON s.address = g.__gk AND s.mmid = g.__gm')
  assert.deepEqual(params, ['I5.6', "I5.2'x"])
})

test('linkedReadings keeps a reading\'s own statement, and the second time column of a table reading', () => {
  const A = 'cnx_' + 'f'.repeat(20)
  const out = linkedReadings({ REG: {
    S: { link: { src: 'conn_' + A, db: 'd', table: 'prepared_sand', col: 'gcs', tcol: 'date', tcol2: 'time', sql: " SELECT moist AS value FROM sand_lab LIMIT 1;\n" } },
    T: { link: { src: 'conn_' + A, table: 'mixer', col: 'water', tcol: 'cycle_date', tcol2: 'cycle_time' } }
  } }).get(A)
  assert.deepEqual(out[0], { id: 'S', sql: 'SELECT moist AS value FROM sand_lab LIMIT 1;' })
  assert.deepEqual(out[1], { id: 'T', table: 'mixer', column: 'water', timeColumn: 'cycle_date', timeColumn2: 'cycle_time' })
})
