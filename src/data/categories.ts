import { HISTORY_YEARS, projects } from './projects'
import { type Rating, RATING_ORDER, bestPair, ratingFromScore } from './ratings'

export interface CategoryDef {
  id: string
  name: string
  /** Risk title and description per BA year (FY2023, FY2024, FY2025). Identical titles mean "not reworded". */
  titles: [string, string, string]
  descriptions: [string, string, string]
}

export const categoryDefs: CategoryDef[] = [
  {
    id: 'process-management', name: 'Process Management',
    titles: ['Process approval workflow exceptions', 'Process management control weaknesses', 'Process management and workflow governance'],
    descriptions: [
      'Approval workflow exceptions were noted in sampled transactions, with some steps completed out of sequence.',
      'Control weaknesses in process execution and exception handling were identified across several business units.',
      'Workflow governance gaps persist, with manual overrides and inconsistent approval routing still in use.',
    ],
  },
  {
    id: 'fraud', name: 'Fraud',
    titles: ['Payment fraud exposure', 'Fraud detection and monitoring gaps', 'Fraud risk management framework gaps'],
    descriptions: [
      'Exposure to duplicate or unauthorised payments where independent checks were not consistently applied.',
      'Detection rules and monitoring reports did not cover all high-value or unusual transaction patterns.',
      'The fraud risk framework lacks a consolidated view of red flags, ownership and escalation thresholds.',
    ],
  },
  {
    id: 'data-management', name: 'Data Management',
    titles: ['Supplier data quality issues', 'Incomplete supplier reference data', 'Data management control weaknesses'],
    descriptions: [
      'Inaccurate and duplicate supplier information was found in master data used for downstream processing.',
      'Reference data fields were left incomplete, weakening validation and reconciliation checks.',
      'Master data ownership, change approval and periodic cleansing are not consistently operated.',
    ],
  },
  {
    id: 'information-security', name: 'Information Security',
    titles: ['User access review gaps', 'Privileged access monitoring weaknesses', 'Information security control weaknesses'],
    descriptions: [
      'User access reviews were not performed in a timely manner for key finance applications.',
      'Monitoring of privileged and shared accounts is limited, with logs not routinely reviewed.',
      'Access, logging and segregation-of-duties controls are not consistently enforced across systems.',
    ],
  },
  {
    id: 'third-party', name: 'Third Party',
    titles: ['Vendor oversight inconsistencies', 'Third-party performance monitoring gaps', 'Third-party risk governance weaknesses'],
    descriptions: [
      'Oversight of service providers varies by team, with uneven due diligence and contract review.',
      'Service-level performance and incident reporting from vendors are not tracked centrally.',
      'Third-party risk ownership, tiering and exit planning are not formalised for critical providers.',
    ],
  },
  {
    id: 'technology', name: 'Technology',
    titles: ['Application support dependency', 'System integration challenges', 'Technology resilience and support risks'],
    descriptions: [
      'Reliance on a small support team and legacy applications limits recovery from system faults.',
      'Interfaces between systems rely on manual workarounds, increasing the chance of failed transfers.',
      'Resilience, vendor support and change-management arrangements for core systems need strengthening.',
    ],
  },
  {
    id: 'legal-regulatory', name: 'Legal & Regulatory',
    titles: ['Regulatory reporting timeliness', 'Regulatory change tracking gaps', 'Legal and regulatory compliance monitoring'],
    descriptions: [
      'A number of regulatory submissions were completed close to their deadlines with limited review time.',
      'New regulatory requirements are not consistently logged, assigned or tracked to completion.',
      'Compliance monitoring is not yet risk-based and relies on periodic, manual self-assessments.',
    ],
  },
  {
    id: 'business-continuity', name: 'Business Continuity',
    titles: ['Continuity plan coverage', 'Recovery testing gaps', 'Business continuity recovery readiness'],
    descriptions: [
      'Continuity plans exist but do not cover all critical processes and their dependencies.',
      'Recovery procedures were not tested end to end, and test results were not formally signed off.',
      'Recovery time objectives are not validated against current processes and supporting systems.',
    ],
  },
  {
    id: 'human-resource', name: 'Human Resource',
    titles: ['Key-person dependency', 'Staffing and skills gaps', 'Human resource capacity and capability'],
    descriptions: [
      'Critical tasks depend on a few experienced staff with limited documented back-up arrangements.',
      'Vacancies and skills gaps affect timely completion of reviews and reconciliations.',
      'Capacity, succession and training plans do not fully match the growing workload of the team.',
    ],
  },
  {
    id: 'physical-security', name: 'Physical Security & Workplace Safety',
    titles: ['Physical access and workplace safety', 'Physical access and workplace safety', 'Physical access and workplace safety'],
    descriptions: [
      'Physical access to work areas and records is controlled, with minor housekeeping observations.',
      'Physical access to work areas and records is controlled, with minor housekeeping observations.',
      'Physical access to work areas and records is controlled, with minor housekeeping observations.',
    ],
  },
]

export const categoryName = (id: string) => categoryDefs.find((c) => c.id === id)?.name ?? id

/** Inherent scores for FY2023, FY2024, FY2025. `null` = not assessed that year. The first row is the project's top category. */
type Spec = [categoryId: string, scores: [number | null, number | null, number]]

const specs: Record<string, Spec[]> = {
  'accounts-payable': [
    ['process-management', [12, 16, 25]], ['fraud', [10, 12, 18]], ['data-management', [8, 10, 14]],
    ['information-security', [9, 11, 12]], ['third-party', [7, 9, 10]], ['technology', [8, 10, 9]],
    ['legal-regulatory', [5, 6, 8]], ['business-continuity', [null, null, 7]], ['human-resource', [6, 7, 6]],
    ['physical-security', [4, 4, 4]],
  ],
  'custody-facilities': [
    ['process-management', [10, 12, 16]], ['third-party', [8, 10, 12]], ['information-security', [9, 10, 12]],
    ['technology', [8, 9, 10]], ['fraud', [6, 8, 9]], ['data-management', [6, 8, 9]],
    ['legal-regulatory', [5, 5, 6]], ['business-continuity', [4, 5, 6]], ['human-resource', [5, 5, 5]],
  ],
  'tax-reporting': [
    ['legal-regulatory', [10, 12, 16]], ['data-management', [9, 10, 12]], ['process-management', [8, 10, 12]],
    ['technology', [6, 8, 10]], ['information-security', [6, 8, 9]], ['human-resource', [5, 6, 8]],
    ['third-party', [4, 5, 6]], ['fraud', [4, 4, 5]],
  ],
  'finance-services': [
    ['process-management', [9, 12, 15]], ['data-management', [8, 10, 12]], ['fraud', [6, 8, 10]],
    ['technology', [8, 9, 9]], ['information-security', [5, 6, 8]], ['human-resource', [6, 6, 6]],
    ['legal-regulatory', [4, 5, 6]], ['business-continuity', [null, 4, 5]],
  ],
  'treasury-operations': [
    ['fraud', [6, 8, 9]], ['technology', [6, 8, 9]], ['information-security', [4, 6, 8]],
    ['process-management', [6, 6, 8]], ['legal-regulatory', [4, 4, 6]], ['third-party', [3, 4, 5]],
    ['human-resource', [2, 3, 4]],
  ],
  procurement: [
    ['third-party', [6, 6, 8]], ['fraud', [4, 5, 6]], ['process-management', [4, 6, 6]],
    ['legal-regulatory', [3, 4, 5]], ['data-management', [3, 4, 4]], ['human-resource', [2, 3, 3]],
  ],
  payroll: [
    ['human-resource', [4, 5, 6]], ['data-management', [3, 4, 5]], ['information-security', [3, 4, 5]],
    ['process-management', [3, 3, 4]], ['legal-regulatory', [2, 3, 4]], ['fraud', [2, 3, 4]],
  ],
  'budgetary-control': [
    ['process-management', [3, 3, 4]], ['data-management', [2, 3, 3]], ['human-resource', [2, 2, 3]],
    ['legal-regulatory', [2, 2, 2]], ['technology', [1, 2, 2]],
  ],
  'accounts-receivable': [
    ['process-management', [3, 3, 4]], ['fraud', [2, 2, 3]], ['data-management', [2, 3, 3]],
    ['third-party', [2, 2, 2]], ['human-resource', [1, 2, 2]],
  ],
  'agd-returns': [
    ['legal-regulatory', [2, 2, 2]], ['data-management', [1, 2, 2]], ['process-management', [1, 1, 2]],
    ['human-resource', [1, 1, 1]],
  ],
  'reserves-management': [
    ['process-management', [12, 16, 20]], ['third-party', [9, 12, 15]], ['technology', [10, 12, 12]],
    ['information-security', [8, 10, 12]], ['legal-regulatory', [6, 8, 9]], ['human-resource', [5, 6, 8]],
    ['business-continuity', [null, 5, 6]],
  ],
  'payment-systems': [
    ['technology', [10, 12, 15]], ['legal-regulatory', [8, 10, 12]], ['third-party', [8, 9, 10]],
    ['information-security', [6, 8, 10]], ['process-management', [6, 8, 9]], ['business-continuity', [4, 5, 6]],
    ['human-resource', [4, 4, 5]],
  ],
  'records-management': [
    ['data-management', [2, 2, 2]], ['legal-regulatory', [1, 2, 2]], ['physical-security', [1, 1, 1]], ['human-resource', [1, 1, 1]],
  ],
  'facilities-management': [
    ['physical-security', [3, 3, 3]], ['third-party', [2, 2, 3]], ['business-continuity', [2, 2, 2]], ['human-resource', [1, 2, 2]],
  ],
  'internal-communications': [
    ['process-management', [1, 1, 1]], ['human-resource', [1, 1, 1]], ['information-security', [1, 1, 1]],
  ],
  'staff-welfare': [
    ['human-resource', [3, 4, 4]], ['legal-regulatory', [2, 2, 3]], ['process-management', [2, 2, 2]], ['data-management', [1, 2, 2]],
  ],
}

export interface CategoryYearRecord {
  projectId: string
  categoryId: string
  year: string
  assessed: boolean
  impact: number | null
  likelihood: number | null
  /** Inherent score = impact × likelihood (nearest in-band pair where the brief's score is not a product of two 1-5 values). */
  score: number | null
  rating: Rating | null
  /** Residual rating, FY2025 only: one band below inherent (minimum Low). */
  residualRating: Rating | null
  title: string
  description: string
}

const stepDown = (r: Rating): Rating => RATING_ORDER[Math.max(0, RATING_ORDER.indexOf(r) - 1)]

/** Flat table: one record per project-category-year. */
export const categoryRecords: CategoryYearRecord[] = projects.flatMap((project) =>
  (specs[project.id] ?? []).flatMap(([categoryId, scores], rowIndex) => {
    const def = categoryDefs.find((c) => c.id === categoryId)!
    return HISTORY_YEARS.map((year, y): CategoryYearRecord => {
      const score = scores[y]
      if (score === null) {
        return {
          projectId: project.id, categoryId, year, assessed: false, impact: null, likelihood: null,
          score: null, rating: null, residualRating: null, title: 'Not assessed',
          description: `This category was not in scope for the ${year} BA.`,
        }
      }
      const isTopCurrent = rowIndex === 0 && y === HISTORY_YEARS.length - 1
      const pair = isTopCurrent ? { impact: project.impact, likelihood: project.likelihood } : bestPair(score)
      const rating = ratingFromScore(score)
      return {
        projectId: project.id, categoryId, year, assessed: true, ...pair, score, rating,
        residualRating: y === HISTORY_YEARS.length - 1 ? stepDown(rating) : null,
        title: def.titles[y], description: def.descriptions[y],
      }
    })
  }),
)
