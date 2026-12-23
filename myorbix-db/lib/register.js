// Registration from an approved invite, as SandMan's /register/<uuid> (registerCustomerByInviteRequest):
// the person opens the link from the approval e-mail, chooses a user name and password, and that creates
// the customer (Full or Lite as approved), its own database with its first line, and its admin user.
// The link works once: its code is taken off the request before anything is created, and put back if it fails.
import { AuthError, validateAdminRequest, createCustomerAdmin } from './auth.js'
import { validateNewCustomer, createCustomer } from './customers.js'
import { TOKEN_RE, tokenHash } from './invite-mail.js'

export const FIRST_LINE = 'Line 1'
const NOT_VALID = 'This link is not valid, or the account was already set up.'

/** The approved invite behind a register code, or AuthError. */
export async function findInviteForRegister (central, token) {
  if (!TOKEN_RE.test(String(token ?? ''))) throw new AuthError(NOT_VALID)
  const [[r]] = await central.query(
    `SELECT pkey, reference, first_name, last_name, full_name, email, company, website, approved_full FROM site_request
      WHERE action_token = ? AND request_type = 'invite' AND status = 'approved' AND deleted = 0`, [tokenHash(token)])
  if (!r) throw new AuthError(NOT_VALID)
  return Object.freeze({
    pkey: r.pkey, reference: r.reference, firstName: r.first_name ?? '', lastName: r.last_name ?? '',
    fullName: r.full_name ?? '', email: r.email ?? '', company: r.company ?? '', website: r.website ?? '', full: r.approved_full === 1
  })
}

/** Takes the code off the request so the link cannot be used twice at once. False when someone else took it. */
async function claim (central, invite, token) {
  const [res] = await central.query('UPDATE site_request SET action_token = NULL WHERE pkey = ? AND action_token = ?',
    [invite.pkey, tokenHash(token)])
  return res.affectedRows === 1
}

/** Undoes a half-made registration: the customer rows and its database. */
async function removeCustomer (central, customerPkey, dbName) {
  for (const t of ['customer_line', 'customer_info']) await central.query(`DELETE FROM ${t} WHERE customer_pkey = ?`, [customerPkey])
  await central.query('DELETE FROM customers WHERE pkey = ?', [customerPkey])
  await central.query(`DROP DATABASE IF EXISTS \`${dbName}\``)
}

async function checkFree (central, invite, admin) {
  const [[byName]] = await central.query('SELECT pkey FROM customers WHERE name = ? AND deleted = 0', [invite.company])
  if (byName) throw new AuthError(`"${invite.company}" already has a MyOrbix account. Contact MPM.`)
  const [[byUser]] = await central.query('SELECT pkey FROM users WHERE user_name = ? AND deleted = 0', [admin.userName])
  if (byUser) throw new AuthError('That user name is already taken. Choose another.')
}

/**
 * Creates the customer, its database and its admin from the invite.
 * deps: { cfg, central, customerPools, schemaSql }; body: { userName, password, confirm }.
 * Returns { customerPkey, userName, company }.
 */
export async function registerFromInvite (deps, token, body) {
  const { central } = deps
  const invite = await findInviteForRegister(central, token)
  const admin = validateAdminRequest({
    userName: body?.userName, firstName: invite.firstName || invite.fullName, lastName: invite.lastName,
    email: invite.email, password: body?.password, confirm: body?.confirm
  })
  await checkFree(central, invite, admin)
  const customer = validateNewCustomer({
    name: invite.company, website: invite.website, fullVersion: invite.full, dbName: '', lineName: FIRST_LINE
  })
  if (!await claim(central, invite, token)) throw new AuthError(NOT_VALID)
  const actor = `register ${invite.reference}`
  let customerPkey = null
  try {
    customerPkey = await createCustomer(deps, customer, actor)
    await createCustomerAdmin(central, customerPkey, admin, actor)
    await central.query("UPDATE site_request SET last_updated_by = 'registration', version = version + 1 WHERE pkey = ?", [invite.pkey])
    return Object.freeze({ customerPkey, userName: admin.userName, company: invite.company })
  } catch (err) {
    if (customerPkey) {
      try {
        await removeCustomer(central, customerPkey, customer.dbName)
      } catch (cleanErr) {
        throw new Error(`${err.message} (and the half-made customer ${customerPkey} could not be removed: ${cleanErr.message})`)
      }
    }
    await central.query('UPDATE site_request SET action_token = ? WHERE pkey = ? AND action_token IS NULL',
      [tokenHash(token), invite.pkey])
    throw err
  }
}
