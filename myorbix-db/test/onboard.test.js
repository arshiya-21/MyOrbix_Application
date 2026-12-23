import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseProperties, parseContextXml, resolvePlaceholders, buildConfig } from '../lib/config.js'
import { defaultDbName, validateRequest, dbProperties } from '../lib/onboard.js'

const XML = readFileSync(new URL('../config/orbix-context.xml', import.meta.url), 'utf8')
const PROPS = {
  'orbix.db.host': '127.0.0.1', 'orbix.db.port': '3306', 'orbix.db.username': 'orbix_admin',
  'orbix.db.password': 'p@ss=word', 'orbix.db.central': 'orbix_dev'
}

test('properties: comments skipped, value may contain =', () => {
  const p = parseProperties('# note\n\na.b = 1\nc=x=y\r\n! also a note')
  assert.deepEqual(p, { 'a.b': '1', c: 'x=y' })
})

test('properties: a line without = is an error', () => {
  assert.throws(() => parseProperties('justtext'), /Bad line/)
})

test('context xml: beans and properties are read, comments ignored', () => {
  const beans = parseContextXml(XML)
  assert.equal(beans.orbixDataSource.host, '${orbix.db.host}')
  assert.equal(beans.customerDatabase.nameSuffix, '_orbix')
})

test('placeholders: filled from properties, missing or empty is an error', () => {
  assert.equal(resolvePlaceholders('${a}:${b}', { a: 'x', b: 'y' }), 'x:y')
  assert.throws(() => resolvePlaceholders('${a}', {}), /Missing setting "a"/)
  assert.throws(() => resolvePlaceholders('${a}', { a: '' }), /Missing setting "a"/)
})

test('config: built from the real context xml', () => {
  const cfg = buildConfig(parseContextXml(XML), PROPS)
  assert.equal(cfg.port, 3306)
  assert.equal(cfg.centralDb, 'orbix_dev')
  assert.equal(cfg.schemaFile, 'schema/customer-schema.sql')
  assert.ok(Object.isFrozen(cfg))
})

test('config: a bad port is rejected', () => {
  assert.throws(() => buildConfig(parseContextXml(XML), { ...PROPS, 'orbix.db.port': 'abc' }), /port/)
})

test('default database name is <customername>_orbix', () => {
  assert.equal(defaultDbName('MPM Demo', '_orbix'), 'mpm_demo_orbix')
  assert.equal(defaultDbName('  Acme--Cement Ltd. ', '_orbix'), 'acme_cement_ltd_orbix')
})

test('request: given db name kept, lines trimmed and de-duplicated', () => {
  const r = validateRequest({ name: ' MPM Demo ', dbName: 'demo_orbix', lines: ['Line 1', ' Line 1 ', ''] }, '_orbix')
  assert.deepEqual({ ...r, lines: [...r.lines] }, { name: 'MPM Demo', dbName: 'demo_orbix', lines: ['Line 1'], fullVersion: false })
})

test('request: every problem is reported together', () => {
  assert.throws(() => validateRequest({ name: '', lines: [] }, '_orbix'), (e) =>
    /--name is required/.test(e.message) && /at least one --line/.test(e.message))
})

test('request: database names that could carry SQL are refused', () => {
  assert.throws(() => validateRequest({ name: 'X', dbName: 'a`; DROP', lines: ['L'] }, '_orbix'), /letters, digits/)
})

test('db_properties has url, username, password, as SandMan', () => {
  const cfg = buildConfig(parseContextXml(XML), PROPS)
  assert.deepEqual(dbProperties(cfg, 'demo_orbix'),
    { url: 'jdbc:mysql://127.0.0.1:3306/demo_orbix', username: 'orbix_admin', password: 'p@ss=word' })
})
