// Customer Information, as SandMan /customer/info: the customer admin sees and edits the company's own details
// (customer_info + customers.website). The company name, Full/Lite and the database stay with MPM (super admin console).
import { AuthError } from './auth.js'

/** Form key -> [customer_info column, max length]. Same columns the super admin console uses, plus Twitter and LinkedIn. */
export const COMPANY_FIELDS = Object.freeze({
  managingDir: ['managing_dir', 200], shortName: ['short_name', 60],
  address1: ['address_1', 255], address2: ['address_2', 255], city: ['city', 120], state: ['state', 120],
  country: ['country', 120], zip: ['zip', 20], phone1: ['phone_1', 40], phone2: ['phone_2', 40],
  email1: ['email_1', 255], email2: ['email_2', 255], timezone: ['timezone', 64], currency: ['currency', 10],
  twitter: ['twitter', 255], linkedin: ['linkedin', 255]
})
/** Required, as SandMan's form: Company Short Name, Address1, Contact No.1, City. */
const REQUIRED = Object.freeze({ shortName: 'Company Short Name', address1: 'Address1', phone1: 'Contact No.1', city: 'City' })
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const URL_RE = /^https?:\/\/[^\s<>"']+$/i
const TZ_RE = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$|^UTC$/
const CURRENCY_RE = /^[A-Z]{3}$/
const COUNTRY_RE = /^[A-Z]{2}$/

// trims, and drops invisible characters (one saved time zone holds a soft hyphen: "Asia/\u00ADKolkata")
const clean = (v) => String(v ?? '').replace(/[\u00AD\u200B-\u200D\uFEFF]/g, '').trim()

/** The company's details for the Customer Information page. Never returns database settings. */
export async function getCompany (central, customerPkey) {
  const cols = Object.values(COMPANY_FIELDS).map(([c]) => `i.${c}`).join(', ')
  const [[r]] = await central.query(
    `SELECT c.name, c.website, ${cols},
            IF(i.company_logo IS NULL, NULL, UNIX_TIMESTAMP(i.logo_updated_on)) AS logo_v, i.logo_file_name
       FROM customers c LEFT JOIN customer_info i ON i.customer_pkey = c.pkey AND i.deleted = 0
      WHERE c.pkey = ? AND c.deleted = 0`, [customerPkey])
  if (!r) throw new AuthError('Your company was not found. Contact MPM.')
  const info = Object.fromEntries(Object.entries(COMPANY_FIELDS).map(([k, [col]]) => [k, r[col] ?? '']))
  return {
    name: r.name, website: r.website ?? '', ...info,
    logo: r.logo_v != null ? { version: Number(r.logo_v), fileName: r.logo_file_name ?? 'logo' } : null
  }
}

/** Clean, frozen details from the edit form, or AuthError listing every problem. */
export function validateCompany (body) {
  const problems = []
  const d = { website: clean(body.website) }
  if (d.website.length > 255) problems.push('Website is longer than 255 characters.')
  for (const [k, [, max]] of Object.entries(COMPANY_FIELDS)) {
    d[k] = clean(body[k])
    if (d[k].length > max) problems.push(`${k} is longer than ${max} characters.`)
  }
  for (const [k, label] of Object.entries(REQUIRED)) if (!d[k]) problems.push(`${label} is required.`)
  for (const k of ['email1', 'email2']) if (d[k] && !EMAIL_RE.test(d[k])) problems.push(`E-mail "${d[k]}" is not valid.`)
  for (const [k, label] of [['website', 'Website'], ['twitter', 'Twitter'], ['linkedin', 'LinkedIn']]) {
    if (d[k] && !URL_RE.test(d[k])) problems.push(`${label} must start with http:// or https://.`)
  }
  d.country = d.country.toUpperCase()
  d.currency = d.currency.toUpperCase()
  if (d.country && !COUNTRY_RE.test(d.country)) problems.push('Choose a country from the list.')
  if (d.currency && !CURRENCY_RE.test(d.currency)) problems.push('Choose a currency from the list.')
  if (d.timezone && !TZ_RE.test(d.timezone)) problems.push('Choose a time zone from the list.')
  if (problems.length) throw new AuthError(problems.join(' '))
  return Object.freeze(d)
}

/** Saves the details (not the name, plan or logo; the logo has its own upload). */
export async function updateCompany (central, customerPkey, d, actor) {
  const conn = await central.getConnection()
  try {
    await conn.beginTransaction()
    const [res] = await conn.query(
      'UPDATE customers SET website = ?, last_updated_by = ? WHERE pkey = ? AND deleted = 0',
      [d.website || null, actor, customerPkey])
    if (!res.affectedRows) throw new AuthError('Your company was not found. Contact MPM.')
    const cols = Object.values(COMPANY_FIELDS).map(([c]) => c)
    const vals = Object.keys(COMPANY_FIELDS).map((k) => d[k] || null)
    await conn.query(
      `INSERT INTO customer_info (customer_pkey, ${cols.join(', ')}, created_by) VALUES (?, ${cols.map(() => '?').join(', ')}, ?)
       ON DUPLICATE KEY UPDATE ${cols.map((c) => `${c} = VALUES(${c})`).join(', ')}, last_updated_by = VALUES(created_by)`,
      [customerPkey, ...vals, actor])
    await conn.commit()
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}
