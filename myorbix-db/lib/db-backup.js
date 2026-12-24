// Full backup of one database with mysqldump, taken by the server BEFORE it changes an existing database
// (lib/schema-sync.js). If the backup cannot be made, the database is not changed.
//
// Settings in config/orbix.properties (both optional):
//   orbix.db.backup_dir = A:/Orbix-db-backups   folder for the backups (default: db-backups next to myorbix-db)
//   orbix.db.mysqldump  = C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqldump.exe   (default: found by itself)
// Files are named <database>-<date>_<time>-before-update.sql; the newest KEEP_BACKUPS per database are kept.
// The password is passed to mysqldump in its environment (MYSQL_PWD), never on the command line or in the log.
import { spawn } from 'node:child_process'
import { createWriteStream, existsSync, readdirSync } from 'node:fs'
import { mkdir, open, stat, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const KEEP_BACKUPS = 20
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DB_NAME_RE = /^[A-Za-z0-9_]{1,64}$/
const LOCAL = new Set(['localhost', '127.0.0.1', '::1'])

/** The mysqldump program: the setting, else MySQL's usual install folders, else whatever PATH gives. */
export function findMysqldump (setting) {
  if (setting) {
    if (!existsSync(setting)) throw new Error(`orbix.db.mysqldump points to ${setting}, which does not exist`)
    return setting
  }
  if (process.platform === 'win32') {
    for (const base of ['C:/Program Files/MySQL', 'C:/Program Files (x86)/MySQL']) {
      if (!existsSync(base)) continue
      const found = readdirSync(base).filter((d) => /^MySQL Server/i.test(d)).sort().reverse()
        .map((d) => join(base, d, 'bin', 'mysqldump.exe')).find((p) => existsSync(p))
      if (found) return found
    }
  }
  return 'mysqldump'
}

const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** The last bytes of a file, to check mysqldump finished. */
async function tail (file, bytes = 200) {
  const fh = await open(file, 'r')
  try {
    const { size } = await fh.stat()
    const buf = Buffer.alloc(Math.min(bytes, size))
    await fh.read(buf, 0, buf.length, Math.max(0, size - buf.length))
    return buf.toString('utf8')
  } finally { await fh.close() }
}

/** Keeps the newest KEEP_BACKUPS backups of one database; older ones are deleted. */
function prune (dir, database) {
  const mine = readdirSync(dir).filter((f) => f.startsWith(`${database}-`) && f.endsWith('-before-update.sql')).sort()
  return Promise.all(mine.slice(0, Math.max(0, mine.length - KEEP_BACKUPS)).map((f) => unlink(join(dir, f)).catch(() => {})))
}

/**
 * Returns backup(database) -> Promise<file path>, using the database login from the settings.
 * Throws (and leaves no half-written file) when mysqldump is missing or fails.
 */
export function makeBackup (cfg) {
  const dir = cfg.backupDir || join(ROOT, '..', 'db-backups')
  return async function backup (database) {
    if (!DB_NAME_RE.test(String(database ?? ''))) throw new Error(`"${database}" is not a valid database name`)
    const program = findMysqldump(cfg.mysqldump)
    await mkdir(dir, { recursive: true })
    const file = join(dir, `${database}-${stamp()}-before-update.sql`)
    const args = ['-h', cfg.host, '-P', String(cfg.port), '-u', cfg.user, '--single-transaction', '--routines', '--triggers',
      '--no-tablespaces', '--default-character-set=utf8mb4', ...(LOCAL.has(String(cfg.host).toLowerCase()) ? [] : ['--ssl-mode=REQUIRED']), database]
    const out = createWriteStream(file)
    let stderr = ''
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(program, args, { env: { ...process.env, MYSQL_PWD: cfg.password }, windowsHide: true })
        child.stdout.pipe(out)
        child.stderr.on('data', (d) => { stderr += d })
        child.on('error', (err) => reject(err.code === 'ENOENT'
          ? new Error('mysqldump was not found; set orbix.db.mysqldump in orbix.properties to its full path')
          : err))
        child.on('close', (code) => out.end(() => code === 0 ? resolve() : reject(new Error(`mysqldump stopped (code ${code}): ${stderr.trim().split('\n').pop()}`))))
      })
      if (!/-- Dump completed/.test(await tail(file))) throw new Error('mysqldump did not finish the backup')
    } catch (err) {
      out.destroy()
      await unlink(file).catch(() => {})
      throw err
    }
    await prune(dir, database)
    return { file, bytes: (await stat(file)).size }
  }
}
