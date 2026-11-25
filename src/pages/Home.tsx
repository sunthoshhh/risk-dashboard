import { useState } from 'react'
import { Cell, Pie, PieChart } from 'recharts'
import { useNavigate } from 'react-router-dom'
import { Heatmap, HeatmapLegend } from '../components/Heatmap'
import { Badge, Card } from '../components/ui'
import { cycleChanges, cycleSplit } from '../data/auditCycle'
import { portfolioMeta } from '../data/portfolio'
import { routes } from '../lib/queries'
import { portfolioSummary } from '../lib/summary'

const RAD = Math.PI / 180
function SliceLabel(props: { cx?: number; cy?: number; midAngle?: number; innerRadius?: number; outerRadius?: number; value?: number }) {
  const { cx = 0, cy = 0, midAngle = 0, innerRadius = 0, outerRadius = 0, value } = props
  const r = (innerRadius + outerRadius) / 2
  return (
    <text
      x={cx + r * Math.cos(-midAngle * RAD)}
      y={cy + r * Math.sin(-midAngle * RAD)}
      fill="#fff"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={16}
      fontWeight={600}
    >
      {value}%
    </text>
  )
}

const TONE = {
  blue: { dot: '#1565C0', text: '#1B3A6B' },
  red: { dot: '#E53935', text: '#C62828' },
  amber: { dot: '#F57C1F', text: '#B85C00' },
  green: { dot: '#2E9E4F', text: '#1B6B3A' },
}

const bold = (text: string) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold text-header">{part}</strong> : part))

function AiCommentary() {
  const navigate = useNavigate()
  const sections = portfolioSummary()
  const [open, setOpen] = useState<Set<string>>(new Set())
  const toggle = (t: string) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(t)) n.delete(t)
      else n.add(t)
      return n
    })
  return (
    <Card className="px-6 pb-4 pt-5">
      <div className="flex items-center justify-between">
        <h2 className="m-0 text-[22px] font-bold text-header">AI Commentary</h2>
        <span className="rounded-full bg-[#F1ECFB] px-3 py-1 text-[12px] font-semibold text-[#5A3FB0]">Auto-generated summary</span>
      </div>
      <div className="mt-3">
        {sections.map((sec) => {
          const isOpen = open.has(sec.title)
          return (
            <div key={sec.title} className="border-t border-line">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(sec.title)}
                className="flex w-full cursor-pointer items-center justify-between py-3 text-left"
              >
                <span className="flex items-center gap-2.5 text-[15px] font-bold uppercase tracking-wide" style={{ color: TONE[sec.tone].text }}>
                  <span className="inline-block h-[9px] w-[9px] rounded-full" style={{ background: TONE[sec.tone].dot }} />
                  {sec.title}
                  <span className="rounded-full bg-[#EEF1F7] px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-muted">{sec.bullets.length}</span>
                </span>
                <span className={`text-[13px] text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}>▼</span>
              </button>
              {isOpen && (
                <ul className="m-0 mb-3 list-none space-y-1.5 p-0 pl-[19px]">
                  {sec.bullets.map((b, i) => (
                    <li
                      key={i}
                      onClick={b.projectId ? () => navigate(routes.project(b.projectId!)) : undefined}
                      className={`flex gap-2.5 text-[14px] leading-snug text-[#44526A] ${b.projectId ? 'cursor-pointer hover:text-header' : ''}`}
                    >
                      <span className="mt-[7px] inline-block h-[6px] w-[6px] shrink-0 rounded-full" style={{ background: TONE[sec.tone].dot }} />
                      <span>{bold(b.text)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

const COLS = 'grid-cols-[minmax(0,1.5fr)_88px_92px_88px_92px]'

/** Same height as the AI commentary beside it; the list scrolls if it is longer. */
function AuditCyclePanel() {
  const navigate = useNavigate()
  const { changes, unchanged } = cycleChanges()
  const head = 'text-[11px] font-semibold uppercase leading-tight tracking-wide text-muted'
  return (
    <Card className="relative min-h-[300px]">
      <div className="absolute inset-0 flex flex-col px-6 pb-4 pt-5">
        <h2 className="m-0 text-[22px] font-bold text-header">Suggested Audit Cycle Changes</h2>
        <div className={`mt-3 grid ${COLS} items-end gap-2 border-b border-line pb-1.5`}>
          <span className={head}>Project</span>
          <span className={`${head} text-center`}>Current grade</span>
          <span className={`${head} text-center`}>Current cycle (yrs)</span>
          <span className={`${head} text-center text-[#D32020]`}>Suggested grade</span>
          <span className={`${head} text-center text-[#D32020]`}>Suggested cycle (yrs)</span>
        </div>
        <div className="min-h-0 overflow-y-auto">
          {changes.map((c) => (
            <div
              key={c.project.id}
              role="link"
              tabIndex={0}
              onClick={() => navigate(routes.project(c.project.id))}
              onKeyDown={(e) => e.key === 'Enter' && navigate(routes.project(c.project.id))}
              className={`row-hover grid ${COLS} items-center gap-2 border-b border-line py-2.5 text-[13px]`}
            >
              <span className="font-medium leading-snug text-header">{c.project.name}</span>
              <span className="text-center"><Badge rating={c.currentGrade} size="sm" square className="!min-w-0 w-full px-1 !text-[11px]" /></span>
              <span className="text-center text-[#44526A]">{c.currentYears}</span>
              <span className="text-center"><Badge rating={c.suggestedGrade} size="sm" square className="!min-w-0 w-full px-1 !text-[11px]" /></span>
              <span className="text-center font-bold text-header">{c.suggestedYears}</span>
            </div>
          ))}
        </div>
        <p className="mb-0 mt-3 text-[12px] text-muted">{unchanged} other projects: no change needed.</p>
      </div>
    </Card>
  )
}

function CycleSplitCard() {
  const slices = cycleSplit()
  const total = slices.reduce((n, s) => n + s.count, 0)
  return (
    <Card className="px-6 pt-5">
      <h2 className="m-0 text-[22px] font-bold text-header">Audit Cycle Split</h2>
      <p className="mb-0 mt-1 text-[13px] text-muted">All {total} audit projects by their planned audit cycle.</p>
      <div className="flex items-center gap-4 pt-2">
        <div className="relative h-[330px] w-[330px] shrink-0">
          <PieChart width={330} height={330}>
            <Pie
              data={slices}
              dataKey="percent"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={85}
              outerRadius={160}
              startAngle={90}
              endAngle={-270}
              stroke="#fff"
              strokeWidth={2}
              isAnimationActive={false}
              label={SliceLabel}
              labelLine={false}
            >
              {slices.map((s) => (
                <Cell key={s.years} fill={s.color} />
              ))}
            </Pie>
          </PieChart>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-[19px] font-bold leading-snug text-header">
            AUDIT
            <br />
            CYCLE
          </div>
        </div>
        <ul className="m-0 flex-1 list-none space-y-[19px] p-0 text-[15px]">
          {slices.map((s) => (
            <li key={s.years} className="flex items-center gap-3 text-ink">
              <span className="inline-block h-[22px] w-[22px] rounded-full" style={{ background: s.color }} />
              <span className="flex-1">{s.label}</span>
              <span className="text-[13px] text-muted">
                {s.count} {s.count === 1 ? 'project' : 'projects'}
              </span>
              <span className="w-10 text-right font-bold">{s.percent}%</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}

export default function Home() {
  return (
    <div>
      <header className="flex items-center justify-between bg-header px-8 py-4 text-white">
        <h1 className="m-0 text-[32px] font-bold">{portfolioMeta.title}</h1>
        <div className="text-right text-[13px] leading-6 tracking-wide text-[#B8C6DC]">
          <div>{portfolioMeta.scope}</div>
          <div>{portfolioMeta.asAt}</div>
        </div>
      </header>

      <main className="mx-auto max-w-[1700px] space-y-5 px-8 py-5">
        <div className="grid grid-cols-[1.1fr_1fr] gap-5">
          <Card className="px-5 pb-4 pt-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="m-0 text-[22px] font-bold text-header">Project Risk Heatmap</h2>
              <HeatmapLegend />
            </div>
            <Heatmap />
          </Card>
          <CycleSplitCard />
        </div>

        <div className="grid grid-cols-[1.1fr_1fr] items-stretch gap-5 pb-4">
          <AiCommentary />
          <AuditCyclePanel />
        </div>
      </main>
    </div>
  )
}
