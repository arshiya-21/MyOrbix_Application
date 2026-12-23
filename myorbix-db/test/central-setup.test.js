import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { centralSchemaFor, ensureCentralDb, CENTRAL_SCHEMA_FILES } from '../lib/central-setup.js'

const SQL = CENTRAL_SCHEMA_FILES.map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n')

/** A fake MySQL connection: records every query; tableCount is what information_schema says. */
function fakeConn (tableCount) {
  const queries = []
  return {
    queries,
    async query (sql) {
      queries.push(sql)
      if (/information_schema\.tables/i.test(sql)) return [[{ n: tableCount }]]
      return [[]]
    }
  }
}

test('schema: the database lines are taken out, so it runs in the configured database', () => {
  const sql = centralSchemaFor(SQL)
  assert.doesNotMatch(sql, /^\s*CREATE DATABASE/im)
  assert.doesNotMatch(sql, /^\s*USE\s/im)
  assert.match(sql, /CREATE TABLE super_admin_user/)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS mail_outbox/)
  assert.match(sql, /CREATE TABLE IF NOT EXISTS login_history/)
  assert.match(sql, /INSERT INTO platform_setting/)
  assert.doesNotMatch(sql, /CREATE TABLE IF NOT EXISTS customer_user/)
})

test('new server: database created, every table built in it', async () => {
  const conn = fakeConn(0)
  const r = await ensureCentralDb(conn, 'orbix_dev', SQL)
  assert.equal(r.created, true)
  assert.match(conn.queries[0], /^CREATE DATABASE IF NOT EXISTS `orbix_dev`/)
  assert.ok(conn.queries.includes('USE `orbix_dev`'))
  assert.ok(conn.queries.some((q) => /CREATE TABLE customers/.test(q)))
})

test('other database name: built under that name', async () => {
  const conn = fakeConn(0)
  await ensureCentralDb(conn, 'orbix_live', SQL)
  assert.match(conn.queries[0], /`orbix_live`/)
  assert.ok(conn.queries.includes('USE `orbix_live`'))
})

test('existing database with tables: nothing is changed', async () => {
  const conn = fakeConn(19)
  const r = await ensureCentralDb(conn, 'orbix_dev', SQL)
  assert.equal(r.created, false)
  assert.equal(r.tables, 19)
  assert.ok(!conn.queries.some((q) => /CREATE TABLE/.test(q)))
})

test('bad database name is refused before any query', async () => {
  const conn = fakeConn(0)
  await assert.rejects(ensureCentralDb(conn, 'orbix`; DROP', SQL), /not a valid database name/)
  assert.equal(conn.queries.length, 0)
})

test('schema files: the old central design first, then the tables taken from orbix-schema.sql', () => {
  assert.deepEqual(CENTRAL_SCHEMA_FILES, ['orbix_dev_central.sql', 'schema/central-extra.sql'])
})
