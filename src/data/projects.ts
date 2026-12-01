import { type Rating, ratingFromScore } from './ratings'

export const CURRENT_YEAR = 'FY2025'
export const TREND_YEARS = ['FY2022', 'FY2023', 'FY2024', 'FY2025'] as const
export const HISTORY_YEARS = ['FY2023', 'FY2024', 'FY2025'] as const
export const FORECAST_YEAR = 'FY2026F'
export const DATASET_LABEL = 'Approved BA/ITI dataset'

export type ControlEffectiveness = 'Effective' | 'Partially Effective' | 'Needs Improvement'
export const controlColors: Record<ControlEffectiveness, string> = {
  Effective: '#2E9E4F',
  'Partially Effective': '#C98A00',
  'Needs Improvement': '#F57C1F',
}

interface ProjectSeed {
  id: string
  name: string
  department: string
  impact: number
  likelihood: number
  controlEffectiveness: ControlEffectiveness
  /** [Impact, Likelihood] for FY2022..FY2025 */
  trend: [number, number][]
  forecastImpact: number
  forecastLikelihood: number
  bandLow: number
  bandHigh: number
  outlookCondition: string
}

const seeds: ProjectSeed[] = [
  {
    id: 'accounts-payable', name: 'Accounts Payable', department: 'Finance Department',
    impact: 5, likelihood: 5, controlEffectiveness: 'Needs Improvement',
    trend: [[3, 3], [3, 4], [4, 4], [5, 5]], forecastImpact: 5, forecastLikelihood: 4, bandLow: 4, bandHigh: 5,
    outlookCondition: 'payment-control actions close',
  },
  {
    id: 'custody-facilities', name: 'Custody & Other Facilities to Central Banks & International FIs',
    department: 'Banking Department', impact: 4, likelihood: 4, controlEffectiveness: 'Needs Improvement',
    trend: [[3, 3], [3, 3], [4, 3], [4, 4]], forecastImpact: 4, forecastLikelihood: 3.5, bandLow: 3.5, bandHigh: 4,
    outlookCondition: 'custody reconciliation actions close',
  },
  {
    id: 'tax-reporting', name: 'Tax Reporting', department: 'Finance Department',
    impact: 4, likelihood: 4, controlEffectiveness: 'Partially Effective',
    trend: [[3, 3], [4, 3], [4, 4], [4, 4]], forecastImpact: 4, forecastLikelihood: 4.5, bandLow: 4, bandHigh: 4.5,
    outlookCondition: 'filing-control actions close',
  },
  {
    id: 'finance-services', name: 'Finance Services', department: 'Finance Department',
    impact: 5, likelihood: 3, controlEffectiveness: 'Partially Effective',
    trend: [[4, 2], [4, 3], [5, 3], [5, 3]], forecastImpact: 4.5, forecastLikelihood: 3.5, bandLow: 3.5, bandHigh: 4.5,
    outlookCondition: 'service-level controls are strengthened',
  },
  {
    id: 'treasury-operations', name: 'Treasury Operations', department: 'Treasury Department',
    impact: 3, likelihood: 3, controlEffectiveness: 'Partially Effective',
    trend: [[3, 2], [3, 3], [3, 3], [3, 3]], forecastImpact: 3, forecastLikelihood: 2.5, bandLow: 2.5, bandHigh: 3,
    outlookCondition: 'limit-monitoring actions close',
  },
  {
    id: 'procurement', name: 'Procurement', department: 'Corporate Services',
    impact: 2, likelihood: 4, controlEffectiveness: 'Partially Effective',
    trend: [[2, 3], [2, 3], [2, 4], [2, 4]], forecastImpact: 2, forecastLikelihood: 3.5, bandLow: 2, bandHigh: 3.5,
    outlookCondition: 'vendor-selection controls are embedded',
  },
  {
    id: 'payroll', name: 'Payroll', department: 'Human Resources',
    impact: 3, likelihood: 2, controlEffectiveness: 'Effective',
    trend: [[3, 3], [3, 3], [3, 2], [3, 2]], forecastImpact: 3, forecastLikelihood: 2, bandLow: 2, bandHigh: 3,
    outlookCondition: 'access reviews stay on schedule',
  },
  {
    id: 'budgetary-control', name: 'Budgetary Control', department: 'Finance Department',
    impact: 2, likelihood: 2, controlEffectiveness: 'Effective',
    trend: [[2, 3], [2, 2], [2, 2], [2, 2]], forecastImpact: 2, forecastLikelihood: 1.5, bandLow: 1.5, bandHigh: 2,
    outlookCondition: 'budget review controls continue to operate',
  },
  {
    id: 'accounts-receivable', name: 'Accounts Receivable', department: 'Finance Department',
    impact: 2, likelihood: 2, controlEffectiveness: 'Effective',
    trend: [[2, 2], [2, 2], [2, 2], [2, 2]], forecastImpact: 2, forecastLikelihood: 2.5, bandLow: 2, bandHigh: 2.5,
    outlookCondition: 'collection controls continue to operate',
  },
  {
    id: 'agd-returns', name: 'Verification of AGD Returns', department: 'Finance Department',
    impact: 1, likelihood: 2, controlEffectiveness: 'Effective',
    trend: [[1, 2], [1, 2], [1, 2], [1, 2]], forecastImpact: 1, forecastLikelihood: 1.5, bandLow: 1, bandHigh: 1.5,
    outlookCondition: 'verification procedures continue unchanged',
  },
  {
    id: 'reserves-management', name: 'Reserves Management', department: 'Treasury Department',
    impact: 5, likelihood: 4, controlEffectiveness: 'Needs Improvement',
    trend: [[4, 3], [4, 3], [5, 3], [5, 4]], forecastImpact: 5, forecastLikelihood: 4.5, bandLow: 4.5, bandHigh: 5,
    outlookCondition: 'reserve limit monitoring actions close',
  },
  {
    id: 'payment-systems', name: 'Payment Systems Oversight', department: 'Banking Department',
    impact: 3, likelihood: 5, controlEffectiveness: 'Partially Effective',
    trend: [[3, 3], [3, 4], [3, 4], [3, 5]], forecastImpact: 3.5, forecastLikelihood: 4.5, bandLow: 3.5, bandHigh: 4.5,
    outlookCondition: 'oversight findings are closed',
  },
  {
    id: 'records-management', name: 'Records Management', department: 'Corporate Services',
    impact: 2, likelihood: 1, controlEffectiveness: 'Effective',
    trend: [[2, 2], [2, 1], [2, 1], [2, 1]], forecastImpact: 2, forecastLikelihood: 1, bandLow: 1, bandHigh: 2,
    outlookCondition: 'retention reviews continue',
  },
  {
    id: 'facilities-management', name: 'Facilities Management', department: 'Corporate Services',
    impact: 1, likelihood: 3, controlEffectiveness: 'Effective',
    trend: [[1, 3], [1, 3], [1, 3], [1, 3]], forecastImpact: 1, forecastLikelihood: 2.5, bandLow: 1, bandHigh: 2.5,
    outlookCondition: 'maintenance schedules are met',
  },
  {
    id: 'internal-communications', name: 'Internal Communications', department: 'Corporate Services',
    impact: 1, likelihood: 1, controlEffectiveness: 'Effective',
    trend: [[1, 2], [1, 1], [1, 1], [1, 1]], forecastImpact: 1, forecastLikelihood: 1, bandLow: 1, bandHigh: 1.5,
    outlookCondition: 'approval steps continue to operate',
  },
  {
    id: 'staff-welfare', name: 'Staff Welfare Administration', department: 'Human Resources',
    impact: 1, likelihood: 4, controlEffectiveness: 'Effective',
    trend: [[1, 3], [1, 4], [1, 4], [1, 4]], forecastImpact: 1, forecastLikelihood: 3.5, bandLow: 1, bandHigh: 3.5,
    outlookCondition: 'claims reviews stay on schedule',
  },
]

export interface Project {
  id: string
  name: string
  department: string
  impact: number
  likelihood: number
  score: number
  rating: Rating
  controlEffectiveness: ControlEffectiveness
}

/** Flat table: one record per project. Score and rating are always derived, never typed in. */
export const projects: Project[] = seeds.map((s) => {
  const score = s.impact * s.likelihood
  return {
    id: s.id, name: s.name, department: s.department, impact: s.impact, likelihood: s.likelihood,
    score, rating: ratingFromScore(score), controlEffectiveness: s.controlEffectiveness,
  }
})

export interface TrendRecord { projectId: string; year: string; impact: number; likelihood: number }
/** Flat table: one record per project-year. */
export const trendRecords: TrendRecord[] = seeds.flatMap((s) =>
  TREND_YEARS.map((year, i) => ({ projectId: s.id, year, impact: s.trend[i][0], likelihood: s.trend[i][1] })),
)

export interface ForecastRecord {
  projectId: string
  year: string
  impact: number
  likelihood: number
  bandLow: number
  bandHigh: number
  outlook: string
}
/** Flat table: one forecast record per project. */
export const forecastRecords: ForecastRecord[] = seeds.map((s) => ({
  projectId: s.id,
  year: FORECAST_YEAR,
  impact: s.forecastImpact,
  likelihood: s.forecastLikelihood,
  bandLow: s.bandLow,
  bandHigh: s.bandHigh,
  outlook: `Outlook FY2026: stays ${ratingFromScore(s.impact * s.likelihood)} unless ${s.outlookCondition}; range ${s.bandLow}–${s.bandHigh} on both scales.`,
}))
