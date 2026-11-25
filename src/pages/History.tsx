import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Badge, BackLink, Card, NotFound, Title } from '../components/ui'
import { CURRENT_YEAR, HISTORY_YEARS } from '../data/projects'
import {
  bandChange, getCategoryRows, getDirection, getOverallCommentary, getProject, getTotals, routes, titleChanged,
  type CategoryRow,
} from '../lib/queries'

const RED = '#E53935'
const GREEN = '#2E9E4F'

function Delta({ value }: { value: number }) {
  if (value === 0) return null
  const up = value > 0
  return (
    <span className="ml-2 text-[12px] font-semibold" style={{ color: up ? RED : GREEN }}>
      {up ? '▲ +' : '▼ −'}
      {Math.abs(value)}
    </span>
  )
}

function YearCell({ row, year }: { row: CategoryRow; year: string }) {
  const rec = row.byYear[year]
  if (!rec?.assessed) {
    return (
      <td className="border-l border-line p-2 align-top">
        <div className="rounded-sm px-2 py-1 text-[13px] text-muted">Not assessed</div>
        <p className="m-0 mt-1.5 px-2 text-[12px] leading-snug text-[#9AA5B5]">{rec?.description}</p>
      </td>
    )
  }
  const changed = titleChanged(row, year)
  return (
    <td className="border-l border-line p-2 align-top">
      <div
        className="rounded-sm px-2 py-1 text-[13px] text-ink"
        style={{ background: changed ? '#FBF0CF' : 'transparent' }}
      >
        {rec.title}
      </div>
      <div className="mt-2 flex items-center px-2">
        <Badge rating={rec.rating!} size="sm" />
        <Delta value={bandChange(row, year)} />
      </div>
      <p className="m-0 mt-1.5 px-2 text-[12px] leading-snug text-muted">{rec.description}</p>
    </td>
  )
}

export default function History() {
  const { projectId } = useParams()
  const [params] = useSearchParams()
  const focus = params.get('focus')
  const project = getProject(projectId)

  useEffect(() => {
    if (!focus) return
    const el = document.getElementById(`row-${focus}`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.add('flash')
    const t = setTimeout(() => el.classList.remove('flash'), 2600)
    return () => clearTimeout(t)
  }, [focus, projectId])

  if (!project) return <NotFound />
  const rows = getCategoryRows(project.id)
  const totals = getTotals(project.id)
  const direction = getDirection(totals)
  const [y1, y2, y3] = HISTORY_YEARS
  const delta = (a: number, b: number) => a - b
  const kpiDelta = (d: number) => (
    <span className="ml-2 font-semibold" style={{ color: d > 0 ? RED : d < 0 ? GREEN : '#9AA5B5' }}>
      {d > 0 ? '▲ +' : d < 0 ? '▼ −' : '▶ '}
      {Math.abs(d)}
    </span>
  )
  const dirText =
    direction.kind === 'stable'
      ? { text: 'Stable', color: '#6B7A90' }
      : {
          text: `${direction.kind === 'rising' ? 'Rising' : 'Falling'} for ${direction.years} year${direction.years === 1 ? '' : 's'}`,
          color: direction.kind === 'rising' ? RED : GREEN,
        }
  const kpis = [
    { label: y1, value: totals[y1], extra: null as React.ReactNode },
    { label: y2, value: totals[y2], extra: kpiDelta(delta(totals[y2], totals[y1])) },
    { label: `${y3} (current)`, value: totals[y3], extra: kpiDelta(delta(totals[y3], totals[y2])) },
  ]

  return (
    <main className="mx-auto max-w-[1700px] px-8 py-5">
      <BackLink to={routes.project(project.id)}>Back to project view</BackLink>
      <Title sub={`${project.name} | Current assessment (${CURRENT_YEAR}) side by side with previous BAs`}>
        Historical BA Comparison
      </Title>

      <div className="grid grid-cols-4 gap-4">
        {kpis.map((k) => (
          <Card key={k.label} className="px-5 py-3">
            <div className="text-[13px] text-muted">{k.label}</div>
            <div className="mt-1 text-[32px] font-bold leading-tight text-navy">{k.value}</div>
            <div className="text-[12px] text-muted">
              Total inherent score{k.extra}
            </div>
          </Card>
        ))}
        <Card className="px-5 py-3">
          <div className="text-[13px] text-muted">Direction</div>
          <div className="mt-3 text-[26px] font-bold leading-tight" style={{ color: dirText.color }}>
            {dirText.text}
          </div>
        </Card>
      </div>

      <Card className="mt-4 px-5 py-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="m-0 text-[17px] font-bold text-navy">Risk-by-risk change</h2>
          <span className="flex items-center gap-2 text-[12px] text-muted">
            <span className="rounded-sm px-2 py-0.5 text-ink" style={{ background: '#FBF0CF' }}>Highlight</span>
            = risk description reworded since previous BA
          </span>
        </div>
        <table className="w-full table-fixed border-collapse text-[14px]">
          <colgroup>
            <col className="w-[56px]" />
            <col className="w-[190px]" />
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr className="bg-[#EEF1F7] text-left text-[13px] font-semibold text-ink">
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Risk Category</th>
              {HISTORY_YEARS.map((y) => (
                <th key={y} className="px-3 py-2">
                  {y === CURRENT_YEAR ? `${y} (current)` : y}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.categoryId} id={`row-${r.categoryId}`} className="border-t border-line">
                <td className="px-3 py-2 align-middle text-muted">{i + 1}</td>
                <td className="px-3 py-2 align-middle font-semibold text-navy">{r.name}</td>
                {HISTORY_YEARS.map((y) => (
                  <YearCell key={y} row={r} year={y} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="mb-6 mt-4 px-5 py-4">
        <h2 className="m-0 mb-2 text-[17px] font-bold text-navy">Overall Commentary</h2>
        <p className="m-0 text-[13.5px] leading-relaxed text-[#44526A]">{getOverallCommentary(project.id).text}</p>
      </Card>
    </main>
  )
}
