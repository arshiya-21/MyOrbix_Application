// Reads the database settings the way SandMan does: an XML context file whose
// ${...} placeholders are filled from a .properties file.
import { readFileSync } from 'node:fs'

const XML_ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }

/** key=value lines; '#' or '!' starts a comment; the first '=' splits. */
export function parseProperties (text) {
  const props = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('!')) continue
    const at = line.indexOf('=')
    if (at < 1) throw new Error(`Bad line in properties file: "${line}"`)
    props[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return props
}

const unescapeXml = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m) => XML_ENTITIES[m])

/** { beanId: { propertyName: value } } from <bean id=".."><property name=".." value=".."/></bean>. */
export function parseContextXml (xml) {
  const noComments = xml.replace(/<!--[\s\S]*?-->/g, '')
  const beans = {}
  for (const bean of noComments.matchAll(/<bean\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/bean>/g)) {
    const props = {}
    for (const p of bean[2].matchAll(/<property\s+name="([^"]+)"\s+value="([^"]*)"\s*\/>/g)) {
      props[p[1]] = unescapeXml(p[2])
    }
    beans[bean[1]] = props
  }
  return beans
}

/** Replace ${key} with props[key]; a missing or empty key is an error, never a silent blank. */
export function resolvePlaceholders (value, props) {
  return value.replace(/\$\{([^}]+)\}/g, (_, key) => {
    const v = props[key]
    if (v === undefined || v === '') throw new Error(`Missing setting "${key}" in orbix.properties`)
    return v
  })
}

export function buildConfig (beans, props) {
  const ds = beans.orbixDataSource
  const cdb = beans.customerDatabase
  if (!ds || !cdb) throw new Error('orbix-context.xml needs the beans "orbixDataSource" and "customerDatabase"')
  const get = (bean, name) => {
    if (bean[name] === undefined) throw new Error(`orbix-context.xml: property "${name}" is missing`)
    return resolvePlaceholders(bean[name], props)
  }
  const port = Number(get(ds, 'port'))
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('orbix.db.port must be a port number')
  return Object.freeze({
    host: get(ds, 'host'),
    port,
    user: get(ds, 'username'),
    password: get(ds, 'password'),
    centralDb: get(ds, 'centralDatabase'),
    dbSuffix: get(cdb, 'nameSuffix'),
    schemaFile: get(cdb, 'schemaFile'),
    // optional: where the backups taken before database updates go, and the mysqldump program (lib/db-backup.js)
    backupDir: props['orbix.db.backup_dir'] || null,
    mysqldump: props['orbix.db.mysqldump'] || null
  })
}

export function loadConfig (xmlPath, propsPath) {
  let propsText
  try {
    propsText = readFileSync(propsPath, 'utf8')
  } catch {
    throw new Error(`Cannot read ${propsPath}. Copy orbix.properties.example to orbix.properties and fill it in.`)
  }
  return buildConfig(parseContextXml(readFileSync(xmlPath, 'utf8')), parseProperties(propsText))
}
