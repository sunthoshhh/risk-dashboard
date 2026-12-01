import { categoryRecords } from './categories'
import { CURRENT_YEAR } from './projects'

export type IncidentStatus = 'Under investigation' | 'Closed' | 'Remediation in progress'

export interface IncidentRecord {
  id: string
  projectId: string
  categoryId: string
  /** ISO date (within the 12 months to 31 Aug 2026) */
  date: string
  what: string
  loss: number
  status: IncidentStatus
}

/** Incidents texts for generated data: two per category. */
const bank: Record<string, [string, string]> = {
  'process-management': [
    'Manual override applied to a standard approval step without second-level sign-off',
    'Process hand-over between teams left a queued item unprocessed past its cut-off',
  ],
  fraud: [
    'Suspicious duplicate transaction detected during routine monitoring and held for review',
    'Unauthorised change request submitted using a lapsed approver delegation',
  ],
  'data-management': [
    'Incorrect reference data loaded after a bulk update was not reconciled',
    'Duplicate master records created, leading to a mismatched downstream report',
  ],
  'information-security': [
    'Leaver account remained active for several days after departure',
    'Shared credentials used on a finance application outside approved access procedures',
  ],
  'third-party': [
    'Service provider missed an agreed delivery deadline without prior notification',
    'Vendor performance report received late and without required attestations',
  ],
  technology: [
    'Unplanned outage on a core application delayed end-of-day processing',
    'Failed interface transfer required manual re-keying of data',
  ],
  'legal-regulatory': [
    'Regulatory return submitted one day after its internal deadline',
    'Updated regulatory notice not logged or assigned to an owner on receipt',
  ],
  'business-continuity': [
    'Scheduled failover exercise postponed because of a system dependency',
    'Contact list for the recovery team found out of date during a drill',
  ],
  'human-resource': [
    'Key reviewer unavailable at month-end with no trained back-up in place',
    'Mandatory training not completed by new joiners within the required period',
  ],
  'physical-security': [
    'Visitor access to a restricted area was not logged at reception',
    'Records cabinet found unlocked after working hours',
  ],
}

const DATES = ['2026-08-12', '2026-07-08', '2026-06-03', '2026-04-21', '2026-02-19', '2025-11-27']
const LOSSES = [0, 0, 4200, 0, 18500, 0]
const STATUSES: IncidentStatus[] = ['Closed', 'Under investigation', 'Closed', 'Remediation in progress']

const hash = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0)

const specified: IncidentRecord[] = [
  {
    id: 'INC-ap-pm-1', projectId: 'accounts-payable', categoryId: 'process-management', date: '2026-08-12',
    what: 'Critical payment workflow bypassed approval routing due to process configuration gap',
    loss: 0, status: 'Under investigation',
  },
  {
    id: 'INC-ap-pm-2', projectId: 'accounts-payable', categoryId: 'process-management', date: '2026-06-03',
    what: 'Duplicate payment request processed because maker-checker validation was not completed',
    loss: 0, status: 'Closed',
  },
  {
    id: 'INC-ap-pm-3', projectId: 'accounts-payable', categoryId: 'process-management', date: '2026-02-19',
    what: 'Supplier onboarding completed without required supporting documentation',
    loss: 0, status: 'Closed',
  },
]

const generated: IncidentRecord[] = categoryRecords
  .filter((r) => r.year === CURRENT_YEAR && r.assessed)
  .filter((r) => !(r.projectId === 'accounts-payable' && r.categoryId === 'process-management'))
  .flatMap((r) => {
    const h = hash(r.projectId + r.categoryId)
    const score = r.score!
    const n = score >= 20 ? 3 : score >= 15 ? 2 : score >= 10 ? (h % 2 ? 2 : 1) : score >= 7 ? h % 2 : h % 3 === 0 ? 1 : 0
    return Array.from({ length: n }, (_, i): IncidentRecord => ({
      id: `INC-${r.projectId}-${r.categoryId}-${i + 1}`,
      projectId: r.projectId,
      categoryId: r.categoryId,
      date: DATES[(h + i * 2) % DATES.length],
      what: bank[r.categoryId][i % 2],
      loss: LOSSES[(h + i) % LOSSES.length],
      status: STATUSES[(h + i) % STATUSES.length],
    })).sort((a, b) => b.date.localeCompare(a.date))
  })

/** Flat table: one record per incident. */
export const incidents: IncidentRecord[] = [...specified, ...generated]
