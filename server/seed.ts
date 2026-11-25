import crypto from 'node:crypto'
import type { Config } from './config.js'
import type { Db } from './db.js'
import { createUser } from './auth/auth.js'

/** Mirrors the projects in src/data/projects.ts so the BA module and the dashboard share the same entity list. */
const ENTITIES: [string, string, string][] = [
  ['accounts-payable', 'Accounts Payable', 'Finance Department'],
  ['custody-facilities', 'Custody & Other Facilities to Central Banks & International FIs', 'Banking Department'],
  ['tax-reporting', 'Tax Reporting', 'Finance Department'],
  ['finance-services', 'Finance Services', 'Finance Department'],
  ['treasury-operations', 'Treasury Operations', 'Treasury Department'],
  ['procurement', 'Procurement', 'Corporate Services'],
  ['payroll', 'Payroll', 'Human Resources'],
  ['budgetary-control', 'Budgetary Control', 'Finance Department'],
  ['accounts-receivable', 'Accounts Receivable', 'Finance Department'],
  ['agd-returns', 'Verification of AGD Returns', 'Finance Department'],
  ['reserves-management', 'Reserves Management', 'Treasury Department'],
  ['payment-systems', 'Payment Systems Oversight', 'Banking Department'],
  ['records-management', 'Records Management', 'Corporate Services'],
  ['facilities-management', 'Facilities Management', 'Corporate Services'],
  ['internal-communications', 'Internal Communications', 'Corporate Services'],
  ['staff-welfare', 'Staff Welfare Administration', 'Human Resources'],
  ['banking-supervision', 'Banking Supervision', 'Banking Department'],
  ['currency-management', 'Currency Management', 'Banking Department'],
  ['financial-stability', 'Financial Stability Review', 'Economics Department'],
  ['economic-research', 'Economic Research', 'Economics Department'],
  ['legal-services', 'Legal Services', 'Corporate Services'],
  ['it-operations', 'IT Operations', 'Technology Department'],
  ['it-security', 'Information Security Office', 'Technology Department'],
  ['risk-management', 'Enterprise Risk Management', 'Risk Department'],
  ['human-capital', 'Human Capital Planning', 'Human Resources'],
  ['corporate-planning', 'Corporate Planning', 'Corporate Services'],
  ['market-operations', 'Market Operations', 'Treasury Department'],
  ['internal-audit-support', 'Internal Audit Support', 'Audit Department'],
]

export function seedEntities(db: Db) {
  const ins = db.prepare('INSERT OR IGNORE INTO entities (id, name, department) VALUES (?,?,?)')
  for (const e of ENTITIES) ins.run(...e)
}

/**
 * Creates the sample admin on first run. The password is taken from ADMIN_INITIAL_PASSWORD or generated at random
 * and printed once to the server log. It is never stored in source and must be changed at first login.
 */
export async function seedAdmin(db: Db, cfg: Config, log: { warn: (msg: string) => void }) {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
  if (count > 0) return
  const password = cfg.ADMIN_INITIAL_PASSWORD ?? `Aa1-${crypto.randomBytes(12).toString('base64url')}`
  await createUser(db, { username: cfg.ADMIN_USERNAME, displayName: 'Sample Admin', password, role: 'admin', mustChangePassword: true })
  if (!cfg.ADMIN_INITIAL_PASSWORD) {
    log.warn(`FIRST RUN: created admin user "${cfg.ADMIN_USERNAME}" with one-time password: ${password}  (you must change it at first login)`)
  } else {
    log.warn(`FIRST RUN: created admin user "${cfg.ADMIN_USERNAME}" using ADMIN_INITIAL_PASSWORD (must be changed at first login)`)
  }
}
