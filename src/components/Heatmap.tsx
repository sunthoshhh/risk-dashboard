import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { heatmapCells, heatmapNavy } from '../data/portfolio'
import { projects, type Project } from '../data/projects'
import { BANDS, scale, scaleLabels } from '../data/ratings'
import { routes } from '../lib/queries'

const LEVELS = Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i)
const ROW_H = 58
const LEFT = 'w-[142px]'

function Dot({ list, open, onToggle }: { list: Project[]; open: boolean; onToggle: () => void }) {
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  const multi = list.length > 1

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onToggle()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onToggle()
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open, onToggle])

  return (
    <div ref={ref} className="group absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
      <button
        type="button"
        aria-label={list.map((p) => p.name).join(', ')}
        onClick={() => (multi ? onToggle() : navigate(routes.project(list[0].id)))}
        className="relative block h-[22px] w-[22px] cursor-pointer rounded-full ring-2 ring-white transition-transform hover:scale-110"
        style={{ background: heatmapNavy }}
      >
        {multi && (
          <span className="absolute -right-2.5 -top-2.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full border border-navy bg-white px-1 text-[10px] font-bold leading-none text-navy">
            {list.length}
          </span>
        )}
      </button>
      {!open && (
        <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-max max-w-[300px] -translate-x-1/2 rounded-lg bg-header px-3 py-2 text-[12px] leading-snug text-white shadow-lg group-hover:block">
          {list.map((p) => (
            <div key={p.id} className="py-0.5">
              <div className="font-semibold">{p.name}</div>
              <div className="text-white/80">
                {p.rating} · Impact {p.impact} · Likelihood {p.likelihood}
              </div>
            </div>
          ))}
        </div>
      )}
      {open && (
        <div className="absolute left-1/2 top-full z-40 mt-2 w-[290px] -translate-x-1/2 rounded-lg border border-line bg-white p-1 text-left shadow-xl">
          <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
            {list.length} projects in this cell
          </div>
          {list.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => navigate(routes.project(p.id))}
              className="block w-full cursor-pointer rounded-md px-3 py-2 text-left text-[13px] font-medium text-navy hover:bg-[#EEF3FB]"
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Heatmap() {
  const [openCell, setOpenCell] = useState<string | null>(null)
  return (
    <div>
      <div className="flex">
        <div className="flex w-6 items-center justify-center">
          <span className="-rotate-90 whitespace-nowrap text-[15px] font-bold text-header">Likelihood</span>
        </div>
        <div className="relative w-7">
          <div className="absolute bottom-3 left-3 top-3 w-px bg-header" />
          <div className="absolute left-[8px] top-[6px] h-0 w-0 border-x-[5px] border-b-[8px] border-x-transparent border-b-header" />
        </div>
        <div className="flex w-[84px] flex-col pr-4">
          {[...LEVELS].reverse().map((l) => (
            <div
              key={l}
              className="flex flex-col items-end justify-center text-right leading-tight text-ink"
              style={{ height: ROW_H }}
            >
              <span className="text-[14px]">{scaleLabels[l - 1]}</span>
              <span className="text-[12px] text-muted">({l})</span>
            </div>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-5 gap-px bg-white">
          {[...LEVELS].reverse().flatMap((l, r) =>
            LEVELS.map((i, c) => {
              const here = projects.filter((p) => p.likelihood === l && p.impact === i)
              const key = `${i}-${l}`
              return (
                <div
                  key={key}
                  className="relative"
                  style={{ height: ROW_H, background: heatmapCells[r][c], zIndex: openCell === key ? 20 : undefined }}
                >
                  {here.length > 0 && (
                    <Dot list={here} open={openCell === key} onToggle={() => setOpenCell(openCell === key ? null : key)} />
                  )}
                </div>
              )
            }),
          )}
        </div>
      </div>
      <div className="flex">
        <div className={LEFT} />
        <div className="grid flex-1 grid-cols-5 pt-2 text-center leading-tight">
          {LEVELS.map((i) => (
            <div key={i}>
              <div className="text-[14px] text-ink">{scaleLabels[i - 1]}</div>
              <div className="text-[12px] text-muted">({i})</div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center pt-3">
        <div className={LEFT} />
        <div className="flex flex-1 items-center gap-3">
          <div className="relative h-px flex-1 bg-header" />
          <span className="text-[16px] font-bold text-header">Impact</span>
          <div className="relative h-px flex-1 bg-header">
            <span className="absolute -right-px -top-[5px] h-0 w-0 border-y-[5px] border-l-[8px] border-y-transparent border-l-header" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function HeatmapLegend() {
  return (
    <div className="flex items-center gap-3 text-[11px] text-ink">
      {BANDS.map((b) => (
        <span key={b.rating} className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: b.color }} />
          {b.rating}
        </span>
      ))}
    </div>
  )
}
