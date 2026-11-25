// Builds the dashboard's "AI commentary" bullets from the mock data (so they always agree with the numbers on screen).
// It is a deterministic, rule-based stand-in for a model-written summary: no LLM is called.
import { categoryName } from '../data/categories'
import { cycleChanges } from '../data/auditCycle'
import { findings } from '../data/findings'
import { incidents } from '../data/incidents'
import { CURRENT_YEAR, projects, trendRecords } from '../data/projects'
import { ratingFromScore, ratingIndex } from '../data/ratings'
import { getCategoryRows, getTotals } from './queries'

export interface Bullet {
  /** `**bold**` marks emphasis */
  text: string
  projectId?: string
}
export interface SummarySection {
  title: string
  tone: 'blue' | 'red' | 'amber' | 'green'
  bullets: Bullet[]
}

const list = (names: string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)
const money = (n: number) => `$${n.toLocaleString('en-US')}`

export function portfolioSummary(): SummarySection[] {
  const byId = (id: string) => projects.find((p) => p.id === id)!
  const stats = projects.map((p) => {
    const t = getTotals(p.id)
    const rows = getCategoryRows(p.id)
    const drivers = rows
      .map((r) => ({ name: r.name, delta: (r.byYear.FY2025.score ?? 0) - (r.byYear.FY2024?.assessed ? (r.byYear.FY2024.score ?? 0) : (r.byYear.FY2025.score ?? 0)) }))
      .sort((a, b) => b.delta - a.delta)
    return { p, now: t.FY2025, delta: t.FY2025 - t.FY2024, topDriver: drivers[0], bestDrop: [...drivers].reverse()[0] }
  })

  // ---- Main changes ------------------------------------------------------------------------------------------------
  const changes: Bullet[] = []
  const rising = [...stats].sort((a, b) => b.delta - a.delta).filter((s) => s.delta > 0).slice(0, 2)
  for (const s of rising) {
    changes.push({
      projectId: s.p.id,
      text: `**${s.p.name}** inherent score is up **${s.delta}** to ${s.now}, driven mainly by ${s.topDriver.name} (+${s.topDriver.delta}).`,
    })
  }
  const movedUp = projects.filter((p) => {
    const t = (y: string) => trendRecords.find((r) => r.projectId === p.id && r.year === y)!
    const score = (y: string) => t(y).impact * t(y).likelihood
    return ratingIndex(ratingFromScore(score(CURRENT_YEAR))) > ratingIndex(ratingFromScore(score('FY2024')))
  })
  if (movedUp.length) changes.push({ text: `**${movedUp.length}** projects moved up a rating band since last year: ${list(movedUp.map((p) => p.name))}.` })
  const { changes: cycle } = cycleChanges()
  if (cycle.length) changes.push({ text: `**${cycle.length}** projects need audits sooner than planned (see suggested audit cycle changes).` })

  // ---- High risk ---------------------------------------------------------------------------------------------------
  const highs = projects.filter((p) => p.rating === 'High' || p.rating === 'Very High').sort((a, b) => b.score - a.score)
  const high: Bullet[] = []
  const veryHigh = highs.filter((p) => p.rating === 'Very High')
  if (veryHigh.length) high.push({ projectId: veryHigh[0].id, text: `**${list(veryHigh.map((p) => p.name))}** ${veryHigh.length > 1 ? 'are' : 'is'} rated **Very High**.` })
  const rest = highs.filter((p) => p.rating === 'High')
  if (rest.length) high.push({ text: `${rest.length} more rated **High**: ${list(rest.map((p) => p.name))}.` })
  const weak = highs.filter((p) => p.controlEffectiveness === 'Needs Improvement')
  if (weak.length) high.push({ text: `Controls **need improvement** in ${list(weak.map((p) => p.name))}.` })

  // ---- Incidents ---------------------------------------------------------------------------------------------------
  const inc: Bullet[] = []
  const open = incidents.filter((i) => i.status === 'Under investigation').sort((a, b) => b.date.localeCompare(a.date))
  const loss = incidents.reduce((n, i) => n + i.loss, 0)
  inc.push({ text: `**${incidents.length}** incidents in the last 12 months across ${new Set(incidents.map((i) => i.projectId)).size} projects${loss ? `, with ${money(loss)} in recorded losses` : ' and no recorded financial loss'}.` })
  for (const i of open.slice(0, 2)) {
    inc.push({ projectId: i.projectId, text: `**${byId(i.projectId).name}** (${categoryName(i.categoryId)}): ${i.what.toLowerCase()} – still under investigation.` })
  }

  // ---- Stand-outs ------------------------------------------------------------------------------------------------------
  const stand: Bullet[] = []
  const top = projects
    .flatMap((p) => getCategoryRows(p.id).map((r) => ({ p, r })))
    .sort((a, b) => (b.r.current.score ?? 0) - (a.r.current.score ?? 0))[0]
  if (top) stand.push({ projectId: top.p.id, text: `Highest single risk: **${categoryName(top.r.categoryId)}** in **${top.p.name}** at ${top.r.current.score}.` })
  const highFindings = findings.filter((f) => f.severity === 'High' && f.status !== 'Closed')
  if (highFindings.length) {
    const ids = [...new Set(highFindings.map((f) => f.projectId))]
    stand.push({ text: `**${highFindings.length}** open high-severity audit findings across ${ids.length} projects, most in ${byId([...ids].sort((a, b) => highFindings.filter((f) => f.projectId === b).length - highFindings.filter((f) => f.projectId === a).length)[0]).name}.` })
  }

  // ---- What went well --------------------------------------------------------------------------------------------------
  const well: Bullet[] = []
  const falling = stats.filter((s) => s.delta < 0)
  if (falling.length) well.push({ text: `Inherent score fell in ${list(falling.map((s) => s.p.name))}.` })
  const improved = stats.filter((s) => s.bestDrop && s.bestDrop.delta < 0).sort((a, b) => a.bestDrop.delta - b.bestDrop.delta)[0]
  if (improved) well.push({ projectId: improved.p.id, text: `**${improved.p.name}**: ${improved.bestDrop.name} risk score fell by ${Math.abs(improved.bestDrop.delta)} since last year.` })
  const calm = projects.filter((p) => p.rating === 'Low' && p.controlEffectiveness === 'Effective')
  if (calm.length) well.push({ text: `**${calm.length}** low-risk projects have effective controls and need no change to their audit cycle.` })

  return [
    { title: 'Main changes', tone: 'blue', bullets: changes },
    { title: 'High risk', tone: 'red', bullets: high },
    { title: 'Incidents', tone: 'amber', bullets: inc },
    { title: 'Stand-outs', tone: 'amber', bullets: stand },
    { title: 'What went well', tone: 'green', bullets: well },
  ].filter((s) => s.bullets.length) as SummarySection[]
}
