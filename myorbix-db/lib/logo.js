// Customer logo kept in orbix_dev.customer_info.company_logo (LONGBLOB), as SandMan.
// The image type is worked out from the file's bytes, never from its name.
import { AuthError } from './auth.js'

export const MAX_LOGO_BYTES = 1024 * 1024

const startsWith = (buf, bytes, at = 0) => bytes.every((b, i) => buf[at + i] === b)

// SVG may carry scripts or load outside files; such files are refused instead of cleaned.
const SVG_START = /^\s*(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE\s+svg[^>[]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i
const SVG_UNSAFE = [
  /<script/i, /<foreignObject/i, /<iframe/i, /<embed/i, /<object/i, /<!ENTITY/i,
  /\son[a-z]+\s*=/i, /javascript:/i,
  /(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/(?:png|jpe?g|webp|gif);)/i,
  /url\(\s*["']?\s*(?!#|data:image\/)/i, /@import/i
]

/** 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml', or AuthError. */
export function detectLogoType (buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw new AuthError('Choose a logo file.')
  if (buf.length > MAX_LOGO_BYTES) throw new AuthError('The logo is larger than 1 MB.')
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(buf, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && startsWith(buf, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  const text = buf.toString('utf8').replace(/^\uFEFF/, '')
  if (SVG_START.test(text)) {
    if (SVG_UNSAFE.some((re) => re.test(text))) {
      throw new AuthError('This SVG has scripts or links to other files. Save it as plain SVG or PNG and try again.')
    }
    return 'image/svg+xml'
  }
  throw new AuthError('The logo must be a PNG, JPG, WebP or SVG image.')
}

/** File name without folders or odd characters, at most 255 characters. */
export function cleanLogoName (name) {
  let raw = String(name ?? '')
  try { raw = decodeURIComponent(raw) } catch { /* keep as sent */ }
  const base = raw.split(/[\\/]/).pop().replace(/[^\p{L}\p{N}_ .()-]+/gu, '_').trim().slice(0, 255)
  return base || 'logo'
}

/** Saves (or replaces) the logo; returns its type. */
export async function saveLogo (central, customerPkey, buf, fileName, actor) {
  const type = detectLogoType(buf)
  const name = cleanLogoName(fileName)
  const [[c]] = await central.query('SELECT pkey FROM customers WHERE pkey = ? AND deleted = 0', [customerPkey])
  if (!c) throw new AuthError('That customer does not exist.')
  await central.query(
    `INSERT INTO customer_info (customer_pkey, company_logo, logo_file_name, logo_content_type, logo_updated_on, created_by)
     VALUES (?, ?, ?, ?, NOW(), ?)
     ON DUPLICATE KEY UPDATE company_logo = ?, logo_file_name = ?, logo_content_type = ?,
       logo_updated_on = NOW(), last_updated_by = ?, version = version + 1`,
    [customerPkey, buf, name, type, actor, buf, name, type, actor])
  return type
}

export async function removeLogo (central, customerPkey, actor) {
  await central.query(
    `UPDATE customer_info SET company_logo = NULL, logo_file_name = NULL, logo_content_type = NULL,
            logo_updated_on = NOW(), last_updated_by = ?, version = version + 1
      WHERE customer_pkey = ?`, [actor, customerPkey])
}

/** { data, contentType, fileName } or null. */
export async function getLogo (central, customerPkey) {
  const [[r]] = await central.query(
    `SELECT i.company_logo, i.logo_content_type, i.logo_file_name
       FROM customer_info i JOIN customers c ON c.pkey = i.customer_pkey AND c.deleted = 0
      WHERE i.customer_pkey = ? AND i.deleted = 0`, [customerPkey])
  if (!r?.company_logo || !r.logo_content_type) return null
  return { data: r.company_logo, contentType: r.logo_content_type, fileName: r.logo_file_name ?? 'logo' }
}

/** A number that changes whenever the logo changes (for ?v= in its URL), or null when there is none. */
export async function logoVersion (central, customerPkey) {
  const [[r]] = await central.query(
    `SELECT UNIX_TIMESTAMP(logo_updated_on) AS v FROM customer_info
      WHERE customer_pkey = ? AND deleted = 0 AND company_logo IS NOT NULL`, [customerPkey])
  return r?.v != null ? Number(r.v) : null
}
