import { categoryRecords } from './categories'
import { CURRENT_YEAR } from './projects'

export type Severity = 'High' | 'Medium' | 'Low'
export type FindingStatus = 'Open' | 'In progress' | 'Closed'

export interface FindingRecord {
  id: string
  projectId: string
  categoryId: string
  severity: Severity
  description: string
  status: FindingStatus
  /** ISO due date, shown for Open findings */
  dueDate: string | null
}

export const severityColors: Record<Severity, { color: string; text: string }> = {
  High: { color: '#F57C1F', text: '#ffffff' },
  Medium: { color: '#F4C430', text: '#1f2a3d' },
  Low: { color: '#2E9E4F', text: '#ffffff' },
}

const bank: Record<string, [string, string]> = {
  'process-management': [
    'Approval workflow is not consistently enforced across teams and processing stages.',
    'Exception handling steps are not formally documented, reviewed or escalated.',
  ],
  fraud: [
    'Fraud red-flag indicators are not consistently monitored or escalated to management.',
    'Segregation of duties conflicts were noted for a small number of high-value approvers.',
  ],
  'data-management': [
    'Master data changes are not independently reviewed before they take effect.',
    'Periodic data cleansing and reconciliation is not performed to a defined schedule.',
  ],
  'information-security': [
    'Quarterly user access reviews were not completed for all in-scope applications.',
    'Privileged account activity is not logged and reviewed on a regular basis.',
  ],
  'third-party': [
    'Due diligence on critical service providers is not refreshed at the required frequency.',
    'Service-level performance against contract terms is not reported to management.',
  ],
  technology: [
    'Recovery and failover procedures for key applications have not been tested this cycle.',
    'Emergency changes were not retrospectively approved within the required timeframe.',
  ],
  'legal-regulatory': [
    'Regulatory obligations are not mapped to control owners in a central register.',
    'Compliance self-assessment evidence was not retained for all periods tested.',
  ],
  'business-continuity': [
    'Business impact analysis has not been refreshed for recent process changes.',
    'Recovery plan test results were not formally reported to senior management.',
  ],
  'human-resource': [
    'Back-up arrangements for key roles are not documented or tested.',
    'Training completion is not tracked against mandatory requirements.',
  ],
  'physical-security': [
    'Visitor and contractor access logs are not retained consistently.',
    'Clear-desk checks are performed informally and without a recorded outcome.',
  ],
}

const DUE_DATES = ['2026-10-31', '2026-11-30', '2026-12-15', '2027-01-31']
const hash = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0)

const specified: FindingRecord[] = [
  {
    id: 'IA-2026-014', projectId: 'accounts-payable', categoryId: 'process-management', severity: 'High',
    description: 'End-to-end payment approval workflow not consistently enforced across business units.',
    status: 'Open', dueDate: '2026-10-31',
  },
  {
    id: 'IA-2025-031', projectId: 'accounts-payable', categoryId: 'process-management', severity: 'Medium',
    description: 'Exception handling procedures are not formally documented and monitored.',
    status: 'In progress', dueDate: null,
  },
]

let seq = 100
const generated: FindingRecord[] = categoryRecords
  .filter((r) => r.year === CURRENT_YEAR && r.assessed)
  .filter((r) => !(r.projectId === 'accounts-payable' && r.categoryId === 'process-management'))
  .flatMap((r) => {
    const h = hash(r.categoryId + r.projectId)
    const score = r.score!
    const n = score >= 15 ? 2 : score >= 8 ? (h % 2 ? 2 : 1) : score >= 5 ? 1 : h % 2
    const severity: Severity = score >= 15 ? 'High' : score >= 8 ? 'Medium' : 'Low'
    return Array.from({ length: n }, (_, i): FindingRecord => {
      seq += 1
      const status: FindingStatus = i === 0 ? 'Open' : h % 2 ? 'In progress' : 'Closed'
      return {
        id: `IA-${i === 0 ? 2026 : 2025}-${String(seq).padStart(3, '0')}`,
        projectId: r.projectId,
        categoryId: r.categoryId,
        severity: i === 0 ? severity : severity === 'High' ? 'Medium' : 'Low',
        description: bank[r.categoryId][i],
        status,
        dueDate: status === 'Open' ? DUE_DATES[(h + i) % DUE_DATES.length] : null,
      }
    })
  })

/** Flat table: one record per audit finding. */
export const findings: FindingRecord[] = [...specified, ...generated]
