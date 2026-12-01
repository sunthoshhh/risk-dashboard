import { type Rating } from './ratings'
import { projects, type Project } from './projects'

/** Audit cycle policy: the longest acceptable gap (in years) between audits for each rating. */
export const maxCycleYearsByRating: Record<Rating, number> = {
  'Very High': 1,
  High: 2,
  Medium: 3,
  'Low-Medium': 4,
  Low: 5,
}

/** Audit cycle each project was planned on (years between audits), as chosen at the last planning round. */
export const currentCycleYears: Record<string, number> = {
  'accounts-payable': 3,
  'custody-facilities': 3,
  'tax-reporting': 2,
  'finance-services': 3,
  'treasury-operations': 3,
  procurement: 3,
  payroll: 3,
  'budgetary-control': 3,
  'accounts-receivable': 3,
  'agd-returns': 4,
  'reserves-management': 3,
  'payment-systems': 2,
  'records-management': 4,
  'facilities-management': 3,
  'internal-communications': 5,
  'staff-welfare': 4,
}

/** The grade a cycle length corresponds to under the policy above (the strictest rating that allows that gap). */
export function gradeForCycle(years: number): Rating {
  const entries = Object.entries(maxCycleYearsByRating) as [Rating, number][]
  return (entries.filter(([, max]) => max >= years).sort((a, b) => a[1] - b[1])[0] ?? entries[entries.length - 1])[0]
}

export const cycleLabel = (years: number) => (years === 1 ? 'Every year' : `Every ${years} years`)

export interface CycleSuggestion {
  project: Project
  /** grade the current cycle was planned for */
  currentGrade: Rating
  currentYears: number
  /** the project's rating today */
  suggestedGrade: Rating
  suggestedYears: number
}

export function suggestedCycle(p: Project): CycleSuggestion {
  const currentYears = currentCycleYears[p.id]
  // Only ever suggest auditing sooner when the current rating needs it; a longer cycle is left to planners.
  return {
    project: p, currentGrade: gradeForCycle(currentYears), currentYears, suggestedGrade: p.rating,
    suggestedYears: Math.min(currentYears, maxCycleYearsByRating[p.rating]),
  }
}

/** Projects whose current cycle is longer than their rating allows, biggest shortening first. */
export function cycleChanges(): { changes: CycleSuggestion[]; unchanged: number } {
  const all = projects.map(suggestedCycle)
  const changes = all
    .filter((s) => s.suggestedYears < s.currentYears)
    .sort((a, b) => b.currentYears - b.suggestedYears - (a.currentYears - a.suggestedYears) || b.project.score - a.project.score)
  return { changes, unchanged: all.length - changes.length }
}

const cycleColors: Record<number, string> = { 1: '#E53935', 2: '#F57C1F', 3: '#1565C0', 4: '#1FAE9B', 5: '#A0A4AA' }

export interface CycleSlice {
  years: number
  label: string
  count: number
  percent: number
  color: string
}

/** How all audit projects split across the audit cycles currently planned (one slice per cycle length). */
export function cycleSplit(): CycleSlice[] {
  const counts = new Map<number, number>()
  for (const p of projects) counts.set(currentCycleYears[p.id], (counts.get(currentCycleYears[p.id]) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([years, count]) => ({
      years, label: cycleLabel(years), count, percent: Math.round((count / projects.length) * 100), color: cycleColors[years] ?? '#A0A4AA',
    }))
}
