import { categoryDefs, categoryName, categoryRecords } from './categories'
import { HISTORY_YEARS, CURRENT_YEAR, projects } from './projects'

export interface ProjectCommentary {
  projectId: string
  overview: string
  drivers: string
  control: string
  audit: string
  action: string
}

export interface CategoryCommentary {
  projectId: string
  categoryId: string
  overview: string
  drivers: string
  reason: string
  action: string
}

export interface OverallCommentary {
  projectId: string
  text: string
}

const current = (projectId: string) =>
  categoryRecords
    .filter((r) => r.projectId === projectId && r.year === CURRENT_YEAR && r.assessed)
    .sort((a, b) => b.score! - a.score!)

const totalFor = (projectId: string, year: string) =>
  categoryRecords
    .filter((r) => r.projectId === projectId && r.year === year && r.assessed)
    .reduce((sum, r) => sum + r.score!, 0)

const lc = (s: string) => s.toLowerCase()
const list = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

const apProject: ProjectCommentary = {
  projectId: 'accounts-payable',
  overview:
    'Accounts Payable covers invoice processing, vendor payments, payment approvals and related reporting for the organisation.',
  drivers:
    'The rating remains Very High due to a concentration of control weaknesses across process management, data management, information security and technology.',
  control:
    'Key preventive controls exist, but several controls remain manual and depend on periodic review and monitoring processes.',
  audit:
    'Targeted monitoring is recommended for payment authorisation, supplier master data maintenance and access to payment systems.',
  action:
    'Prioritise standardised workflows, improve automated validations and strengthen oversight of third-party payment providers.',
}

const apOverall: OverallCommentary = {
  projectId: 'accounts-payable',
  text:
    'Accounts Payable has moved from a Medium to a Very High position over the last two assessments. Most of the increase comes from Process Management, followed by Fraud and Data Management, where control weaknesses have been reworded and escalated each year. Information Security and Technology remain Medium but are now assessed in the context of the same payment workflow. Business Continuity was assessed for the first time in FY2025. Management actions on payment controls should be tracked closely through the FY2026 cycle.',
}

const apCategory: CategoryCommentary = {
  projectId: 'accounts-payable',
  categoryId: 'process-management',
  overview:
    'Process Management is the largest contributor to Accounts Payable inherent risk in FY2025, reflecting the volume and value of payments that depend on workflow controls.',
  drivers:
    'Weaknesses in approval workflow design, manual intervention points, inconsistent exception handling and limited process monitoring across business units.',
  reason:
    'Given the Impact 5 and Likelihood 5 assessment, the risk remains Very High until process standardisation, automated controls and monitoring are fully implemented. Residual remains High despite existing controls, due to continued dependence on manual review and incomplete management action closure.',
  action:
    'Standardise approval workflows, automate maker-checker validation, document exception handling and track closure of open audit findings to agreed dates.',
}

function buildProject(projectId: string): ProjectCommentary {
  if (projectId === apProject.projectId) return apProject
  const p = projects.find((x) => x.id === projectId)!
  const top = current(projectId)
  const names = top.slice(0, 3).map((r) => categoryName(r.categoryId))
  const t = totalFor(projectId, CURRENT_YEAR)
  const prev = totalFor(projectId, 'FY2024')
  const trend = t > prev ? 'higher than' : t < prev ? 'lower than' : 'in line with'
  return {
    projectId,
    overview: `${p.name} sits within the ${p.department} and supports the organisation's day-to-day operations and reporting.`,
    drivers: `The ${p.rating} rating is driven mainly by ${list(names.map(lc))} risk, with a total inherent score of ${t}, ${trend} the previous assessment.`,
    control: `Key controls are in place and rated ${lc(p.controlEffectiveness)}, with some steps still relying on manual review.`,
    audit: `Targeted monitoring is recommended for ${lc(names[0])} and ${lc(names[1] ?? names[0])} controls during the next audit cycle.`,
    action: `Close open audit findings on schedule and strengthen ${lc(names[0])} controls ahead of the next BA.`,
  }
}

function buildCategory(projectId: string, categoryId: string): CategoryCommentary {
  if (projectId === apCategory.projectId && categoryId === apCategory.categoryId) return apCategory
  const p = projects.find((x) => x.id === projectId)!
  const rec = current(projectId).find((r) => r.categoryId === categoryId)!
  const name = categoryName(categoryId)
  const rank = current(projectId).findIndex((r) => r.categoryId === categoryId) + 1
  const def = categoryDefs.find((c) => c.id === categoryId)!
  return {
    projectId,
    categoryId,
    overview: `${name} ranks ${rank} of ${current(projectId).length} contributors to ${p.name} inherent risk in ${CURRENT_YEAR}.`,
    drivers: def.descriptions[2],
    reason: `Given the Impact ${rec.impact} and Likelihood ${rec.likelihood} assessment, the inherent rating is ${rec.rating}. Residual risk is ${rec.residualRating} after considering the existing control environment.`,
    action: `Complete open audit actions, evidence control operation and report progress on ${lc(name)} to management each quarter.`,
  }
}

function buildOverall(projectId: string): OverallCommentary {
  if (projectId === apOverall.projectId) return apOverall
  const p = projects.find((x) => x.id === projectId)!
  const [a, b, c] = HISTORY_YEARS.map((y) => totalFor(projectId, y))
  const top = current(projectId)[0]
  const move = c > a ? 'risen' : c < a ? 'fallen' : 'remained stable'
  return {
    projectId,
    text: `${p.name} total inherent score has ${move}, from ${a} in FY2023 to ${b} in FY2024 and ${c} in FY2025. ${categoryName(top.categoryId)} is the largest contributor in the current assessment. Wording of risk descriptions has been refined between BAs where scope or control understanding changed. Management actions should be tracked through the next assessment cycle.`,
  }
}

/** Flat tables: commentary per project, per project-category, and overall per project. */
export const projectCommentary: ProjectCommentary[] = projects.map((p) => buildProject(p.id))

export const categoryCommentary: CategoryCommentary[] = categoryRecords
  .filter((r) => r.year === CURRENT_YEAR && r.assessed)
  .map((r) => buildCategory(r.projectId, r.categoryId))

export const overallCommentary: OverallCommentary[] = projects.map((p) => buildOverall(p.id))
