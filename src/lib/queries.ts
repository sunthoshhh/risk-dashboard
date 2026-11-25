import { categoryName, categoryRecords, type CategoryYearRecord } from '../data/categories'
import { categoryCommentary, overallCommentary, projectCommentary } from '../data/commentary'
import { findings } from '../data/findings'
import { incidents } from '../data/incidents'
import {
  CURRENT_YEAR, HISTORY_YEARS, forecastRecords, projects, trendRecords,
} from '../data/projects'
import { type Rating, ratingIndex } from '../data/ratings'

export const getProject = (id?: string) => projects.find((p) => p.id === id)
export const getTrend = (projectId: string) => trendRecords.filter((t) => t.projectId === projectId)
export const getForecast = (projectId: string) => forecastRecords.find((f) => f.projectId === projectId)!
export const getProjectCommentary = (projectId: string) => projectCommentary.find((c) => c.projectId === projectId)!
export const getOverallCommentary = (projectId: string) => overallCommentary.find((c) => c.projectId === projectId)!
export const getCategoryCommentary = (projectId: string, categoryId: string) =>
  categoryCommentary.find((c) => c.projectId === projectId && c.categoryId === categoryId)
export const getIncidents = (projectId: string, categoryId: string) =>
  incidents.filter((i) => i.projectId === projectId && i.categoryId === categoryId).sort((a, b) => b.date.localeCompare(a.date))
export const getFindings = (projectId: string, categoryId: string) =>
  findings.filter((f) => f.projectId === projectId && f.categoryId === categoryId)

export interface CategoryRow {
  categoryId: string
  name: string
  byYear: Record<string, CategoryYearRecord>
  current: CategoryYearRecord
}

/** All categories of a project, ordered by current-year inherent score (descending). */
export function getCategoryRows(projectId: string): CategoryRow[] {
  const ids = [...new Set(categoryRecords.filter((r) => r.projectId === projectId).map((r) => r.categoryId))]
  return ids
    .map((categoryId) => {
      const byYear = Object.fromEntries(
        categoryRecords.filter((r) => r.projectId === projectId && r.categoryId === categoryId).map((r) => [r.year, r]),
      )
      return { categoryId, name: categoryName(categoryId), byYear, current: byYear[CURRENT_YEAR] }
    })
    .filter((r) => r.current?.assessed)
    .sort((a, b) => b.current.score! - a.current.score!)
}

export const getCategoryRecord = (projectId: string, categoryId: string) =>
  categoryRecords.find((r) => r.projectId === projectId && r.categoryId === categoryId && r.year === CURRENT_YEAR && r.assessed)

export function getTotals(projectId: string): Record<string, number> {
  return Object.fromEntries(
    HISTORY_YEARS.map((y) => [
      y,
      categoryRecords.filter((r) => r.projectId === projectId && r.year === y && r.assessed).reduce((s, r) => s + r.score!, 0),
    ]),
  )
}

export type Direction = { kind: 'rising' | 'falling' | 'stable'; years: number }

export function getDirection(totals: Record<string, number>): Direction {
  const values = HISTORY_YEARS.map((y) => totals[y])
  const sign = Math.sign(values[values.length - 1] - values[values.length - 2])
  if (sign === 0) return { kind: 'stable', years: 0 }
  let years = 0
  for (let i = values.length - 1; i > 0 && Math.sign(values[i] - values[i - 1]) === sign; i--) years++
  return { kind: sign > 0 ? 'rising' : 'falling', years }
}

export const trendOf = (now: number, before: number | null | undefined): 'up' | 'down' | 'flat' =>
  before == null || now === before ? 'flat' : now > before ? 'up' : 'down'

/** Band steps moved vs the previous assessed year (positive = worse). */
export function bandChange(row: CategoryRow, year: string): number {
  const rec = row.byYear[year]
  if (!rec?.assessed) return 0
  const idx = HISTORY_YEARS.indexOf(year as (typeof HISTORY_YEARS)[number])
  for (let i = idx - 1; i >= 0; i--) {
    const prev = row.byYear[HISTORY_YEARS[i]]
    if (prev?.assessed) return ratingIndex(rec.rating as Rating) - ratingIndex(prev.rating as Rating)
  }
  return 0
}

/** True when the risk title differs from the previous assessed year (or this is its first assessment). */
export function titleChanged(row: CategoryRow, year: string): boolean {
  const rec = row.byYear[year]
  if (!rec?.assessed) return false
  const idx = HISTORY_YEARS.indexOf(year as (typeof HISTORY_YEARS)[number])
  for (let i = idx - 1; i >= 0; i--) {
    const prev = row.byYear[HISTORY_YEARS[i]]
    if (prev?.assessed) return prev.title !== rec.title
  }
  return true
}

export const projectsByRating = (test: (r: Rating) => boolean) =>
  projects.filter((p) => test(p.rating)).sort((a, b) => b.score - a.score)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`
}

export const formatLoss = (n: number) => `$${n.toLocaleString('en-US')}`

export const routes = {
  home: () => '/',
  project: (id: string) => `/project/${id}`,
  risk: (id: string, categoryId: string) => `/project/${id}/risk/${categoryId}`,
  history: (id: string, focus?: string) => `/project/${id}/history${focus ? `?focus=${focus}` : ''}`,
}
