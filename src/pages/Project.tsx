import { FileText, Search, Settings, Shield, Target } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceArea, ResponsiveContainer, XAxis, YAxis,
} from 'recharts'
import { Badge, BackLink, Card, IconDisc, NotFound, ScoreChip, Title, TrendArrow } from '../components/ui'
import {
  CURRENT_YEAR, DATASET_LABEL, FORECAST_YEAR, HISTORY_YEARS, TREND_YEARS, controlColors,
} from '../data/projects'
import { bandOf, scale } from '../data/ratings'
import {
  getCategoryRows, getForecast, getProject, getProjectCommentary, getTotals, getTrend, routes, trendOf,
} from '../lib/queries'

const BLUE = '#3B6FD0'
const ORANGE = '#F57C1F'
const RED = '#E53935'

function Kpi({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Card className="px-5 py-3">
      <div className="text-[13px] text-muted">{label}</div>
      <div className="mt-2 flex h-9 items-center text-[30px] font-bold leading-none text-navy">{children}</div>
    </Card>
  )
}

function TrendChart({ projectId }: { projectId: string }) {
  const trend = getTrend(projectId)
  const fc = getForecast(projectId)
  const last = trend.find((t) => t.year === CURRENT_YEAR)!
  const data: { year: string; impact?: number; likelihood?: number; forecastImpact?: number; forecastLikelihood?: number }[] = [
    ...TREND_YEARS.map((year) => {
      const t = trend.find((x) => x.year === year)!
      return {
        year, impact: t.impact, likelihood: t.likelihood,
        // each forecast line starts from its own latest actual value
        forecastImpact: year === CURRENT_YEAR ? last.impact : undefined,
        forecastLikelihood: year === CURRENT_YEAR ? last.likelihood : undefined,
      }
    }),
    { year: FORECAST_YEAR, forecastImpact: fc.impact, forecastLikelihood: fc.likelihood },
  ]
  const ticks = Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i)

  return (
    <>
      <div className="h-[270px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 22, right: 40, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="#E3E8EF" vertical={false} />
            <XAxis dataKey="year" tick={{ fontSize: 12, fill: '#6B7A90' }} axisLine={{ stroke: '#CBD3DF' }} tickLine={false} padding={{ left: 20, right: 20 }} />
            <YAxis
              domain={[scale.min, scale.max]} ticks={ticks} tick={{ fontSize: 12, fill: '#6B7A90' }}
              axisLine={false} tickLine={false} width={34}
              label={{ value: 'Score (1–5)', angle: -90, position: 'insideLeft', fontSize: 11, fill: '#6B7A90', offset: 12 }}
            />
            <ReferenceArea
              x1={CURRENT_YEAR} x2={FORECAST_YEAR} y1={fc.bandLow} y2={fc.bandHigh}
              fill={RED} fillOpacity={0.14} stroke={RED} strokeOpacity={0.25}
              label={{ value: `Forecast ${fc.bandLow}–${fc.bandHigh}`, position: 'top', fill: RED, fontSize: 12 }}
            />
            <Line
              dataKey="impact" stroke={BLUE} strokeWidth={2} isAnimationActive={false}
              dot={{ r: 5, fill: BLUE, stroke: BLUE }} activeDot={{ r: 6 }}
            />
            <Line
              dataKey="likelihood" stroke={ORANGE} strokeWidth={2} isAnimationActive={false}
              dot={(p: { cx?: number; cy?: number; index?: number; payload?: { likelihood?: number } }) =>
                p.payload?.likelihood == null ? (
                  <g key={p.index} />
                ) : (
                  <rect key={p.index} x={(p.cx ?? 0) - 5} y={(p.cy ?? 0) - 5} width={10} height={10} fill={ORANGE} />
                )}
            />
            <Line
              dataKey="forecastImpact" stroke={BLUE} strokeWidth={2} strokeDasharray="6 5" isAnimationActive={false}
              dot={(p: { cx?: number; cy?: number; index?: number; payload?: { year: string } }) =>
                p.payload?.year === FORECAST_YEAR ? (
                  <circle key={p.index} cx={p.cx} cy={p.cy} r={6} fill="#fff" stroke={BLUE} strokeWidth={2} />
                ) : (
                  <g key={p.index} />
                )
              }
            />
            <Line
              dataKey="forecastLikelihood" stroke={ORANGE} strokeWidth={2} strokeDasharray="6 5" isAnimationActive={false}
              dot={(p: { cx?: number; cy?: number; index?: number; payload?: { year: string } }) =>
                p.payload?.year === FORECAST_YEAR ? (
                  <rect key={p.index} x={(p.cx ?? 0) - 5} y={(p.cy ?? 0) - 5} width={10} height={10} fill="#fff" stroke={ORANGE} strokeWidth={2} />
                ) : (
                  <g key={p.index} />
                )
              }
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 pt-2 text-[12px] text-muted">
        <span className="flex items-center gap-2">
          <svg width="26" height="10"><line x1="0" x2="26" y1="5" y2="5" stroke={BLUE} strokeWidth="2" /><circle cx="13" cy="5" r="4" fill={BLUE} /></svg>
          Impact
        </span>
        <span className="flex items-center gap-2">
          <svg width="26" height="10"><line x1="0" x2="26" y1="5" y2="5" stroke={ORANGE} strokeWidth="2" /><rect x="8" y="1" width="8" height="8" fill={ORANGE} /></svg>
          Likelihood
        </span>
        <span className="flex items-center gap-2">
          <svg width="26" height="10"><line x1="0" x2="26" y1="5" y2="5" stroke={BLUE} strokeWidth="2" strokeDasharray="5 3" /></svg>
          Impact forecast
        </span>
        <span className="flex items-center gap-2">
          <svg width="26" height="10"><line x1="0" x2="26" y1="5" y2="5" stroke={ORANGE} strokeWidth="2" strokeDasharray="5 3" /></svg>
          Likelihood forecast
        </span>
      </div>
      <p className="mb-0 mt-2 text-[12.5px] text-muted">{fc.outlook}</p>
    </>
  )
}

function wrap(text: string, max = 26): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) {
      lines.push(cur)
      cur = w
    } else cur = (cur + ' ' + w).trim()
  }
  return [...lines, cur]
}

function CategoryTick(props: { x?: number | string; y?: number | string; payload?: { value: string } }) {
  const x = Number(props.x ?? 0)
  const y = Number(props.y ?? 0)
  const payload = props.payload
  const lines = wrap(payload?.value ?? '')
  return (
    <text x={x - 8} y={y - ((lines.length - 1) * 7)} textAnchor="end" fontSize={12} fill="#44526A">
      {lines.map((l, i) => (
        <tspan key={i} x={x - 8} dy={i === 0 ? 4 : 13}>{l}</tspan>
      ))}
    </text>
  )
}

function ContributionChart({ projectId }: { projectId: string }) {
  const navigate = useNavigate()
  const rows = getCategoryRows(projectId).map((r) => ({
    categoryId: r.categoryId, name: r.name, score: r.current.score!, color: bandOf(r.current.rating!).color,
  }))
  const max = Math.max(...rows.map((r) => r.score))
  return (
    <>
      <div className="h-[345px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 6, right: 34, bottom: 0, left: 0 }} barCategoryGap={5}>
            <XAxis type="number" hide domain={[0, max]} />
            <YAxis type="category" dataKey="name" width={175} tick={CategoryTick} axisLine={false} tickLine={false} interval={0} />
            <Bar
              dataKey="score" radius={[0, 4, 4, 0]} isAnimationActive={false}
              onClick={(d: { categoryId?: string; payload?: { categoryId: string } }) =>
                navigate(routes.risk(projectId, d.categoryId ?? d.payload!.categoryId))
              }
            >
              {rows.map((r) => (
                <Cell key={r.categoryId} fill={r.color} style={{ cursor: 'pointer' }} />
              ))}
              <LabelList dataKey="score" position="right" fontSize={12} fontWeight={600} fill="#1f2a3d" />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="m-0 text-right text-[12px] text-muted">Inherent score (Impact × Likelihood)</p>
    </>
  )
}

export default function Project() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const project = getProject(projectId)
  if (!project) return <NotFound />

  const rows = getCategoryRows(project.id)
  const totals = getTotals(project.id)
  const c = getProjectCommentary(project.id)
  const commentary: [typeof FileText, string, string][] = [
    [FileText, 'Project Overview', c.overview],
    [Settings, 'Key Assessment Drivers', c.drivers],
    [Shield, 'Control Environment', c.control],
    [Search, 'Audit Considerations', c.audit],
    [Target, 'Management Action Focus', c.action],
  ]
  const [, y2, y3] = HISTORY_YEARS

  return (
    <main className="mx-auto max-w-[1700px] px-8 py-5">
      <BackLink to={routes.home()}>Back to portfolio</BackLink>
      <Title sub={`${project.department} | Assessment year ${CURRENT_YEAR} | ${DATASET_LABEL}`}>
        Project Risk Profile – {project.name}
      </Title>

      <div className="grid grid-cols-5 gap-4">
        <Kpi label="Risk Rating"><Badge rating={project.rating} size="lg" /></Kpi>
        <Kpi label="Impact">{project.impact}</Kpi>
        <Kpi label="Likelihood">{project.likelihood}</Kpi>
        <Kpi label="Control Effectiveness">
          <span className="text-[20px]" style={{ color: controlColors[project.controlEffectiveness] }}>
            {project.controlEffectiveness}
          </span>
        </Kpi>
        <Kpi label="Risks Assessed">{rows.length}</Kpi>
      </div>

      <div className="mt-4 grid grid-cols-[1.35fr_1fr] gap-4">
        <Card className="px-5 py-4">
          <h2 className="m-0 mb-1 text-[17px] font-bold text-navy">Risk Forecast &amp; Trend by Assessment Year</h2>
          <TrendChart projectId={project.id} />
        </Card>
        <Card className="px-5 py-4">
          <h2 className="m-0 mb-2 text-[17px] font-bold text-navy">Risk Contribution by Category</h2>
          <ContributionChart projectId={project.id} />
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-[1.2fr_1fr] gap-4 pb-6">
        <Card className="px-5 py-4">
          <h2 className="m-0 mb-3 text-[17px] font-bold text-navy">Project Commentary &amp; Assessment Overview</h2>
          <div className="space-y-4">
            {commentary.map(([Icon, label, text]) => (
              <div key={label} className="flex items-start gap-4">
                <IconDisc><Icon size={20} /></IconDisc>
                <div>
                  <div className="text-[14px] font-bold text-navy">{label}</div>
                  <p className="m-0 mt-0.5 text-[13px] leading-snug text-[#44526A]">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="px-5 py-4">
          <Link
            to={routes.history(project.id)}
            className="clickable -mx-2 mb-3 flex items-center justify-between rounded-lg border border-transparent px-2 py-1 no-underline"
            aria-label="Open Historical BA Comparison"
          >
            <h2 className="m-0 text-[17px] font-bold text-navy">Historical BA Comparison</h2>
            <span className="rounded-lg border border-line bg-[#F1F4F9] px-3 py-1.5 text-[13px] font-semibold text-navy">
              View full history ›
            </span>
          </Link>
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-[#EEF1F7] text-[13px] text-ink">
                <th className="w-8 px-2 py-2 text-left font-semibold">#</th>
                <th className="px-2 py-2 text-left font-semibold">Risk Category</th>
                {HISTORY_YEARS.map((y) => (
                  <th key={y} className="border-l border-line px-2 py-2 text-center font-semibold">{y}</th>
                ))}
                <th className="w-12 border-l border-line px-2 py-2 text-center font-semibold">YoY</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr
                  key={r.categoryId}
                  className="row-hover border-t border-line"
                  onClick={() => navigate(routes.risk(project.id, r.categoryId))}
                >
                  <td className="px-2 py-1.5 text-muted">{i + 1}</td>
                  <td className="px-2 py-1.5 font-medium text-navy">{r.name}</td>
                  {HISTORY_YEARS.map((y) => {
                    const rec = r.byYear[y]
                    return (
                      <td key={y} className="border-l border-line px-2 py-1.5 text-center">
                        {rec?.assessed ? <ScoreChip score={rec.score!} rating={rec.rating!} /> : <span className="text-muted">–</span>}
                      </td>
                    )
                  })}
                  <td className="border-l border-line px-2 py-1.5 text-center">
                    <TrendArrow trend={trendOf(r.byYear[y3].score!, r.byYear[y2]?.score)} />
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-line font-bold text-navy">
                <td />
                <td className="px-2 py-2">Total Inherent Score</td>
                {HISTORY_YEARS.map((y) => (
                  <td key={y} className="border-l border-line px-2 py-2 text-center">{totals[y]}</td>
                ))}
                <td className="border-l border-line px-2 py-2 text-center">
                  <TrendArrow trend={trendOf(totals[y3], totals[y2])} />
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>
    </main>
  )
}
