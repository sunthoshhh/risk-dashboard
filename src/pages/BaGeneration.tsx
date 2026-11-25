import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { STATUS_ORDER, STATUS_STYLE, StatusBadge, WORKFLOW, fmtTime, inputCls } from '../components/ba'
import { Card, Title } from '../components/ui'
import { ApiError, api, type DisplayStatus, type Overview, type OverviewRow } from '../lib/api'

type SortKey = 'name' | 'owner' | 'status' | 'modified' | 'modifiedBy'
type Recency = 'any' | 'today' | '7' | '30' | 'custom'
type View = 'table' | 'board'

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
const DAY = 86_400_000
/** Board columns left to right: problems first. */
const BOARD_ORDER: DisplayStatus[] = ['error', 'created', 'in_review', 'finalised']

/** Where a function's name leads: its BA, or (when documents are missing and there is no BA yet) the page to upload them. */
export const functionLink = (r: OverviewRow, year: number) => (r.ba ? `/ba/${r.ba.id}` : `/ba/function/${r.entityId}?year=${year}`)

export default function BaGeneration() {
  const [year, setYear] = useState<number | null>(null)
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem('ba_view') === 'board' ? 'board' : 'table'
    } catch {
      return 'table'
    }
  })
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<DisplayStatus | ''>('')
  const [owner, setOwner] = useState('')
  const [modifiedBy, setModifiedBy] = useState('')
  const [recency, setRecency] = useState<Recency>('any')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'modified', dir: -1 })

  const load = useCallback(async () => {
    try {
      setData(await api.get<Overview>(`/api/ba-overview?year=${year ?? new Date().getFullYear()}`))
      setError(null)
    } catch (e) {
      setError(errText(e))
    }
  }, [year])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (data && year === null) setYear(data.currentYear)
  }, [data, year])

  const generating = !!data?.rows.some((r) => r.generating)
  useEffect(() => {
    if (!generating) return
    const t = setInterval(() => void load(), 1200)
    return () => clearInterval(t)
  }, [generating, load])

  const setViewPersist = (v: View) => {
    setView(v)
    try {
      localStorage.setItem('ba_view', v)
    } catch { /* preference only */ }
  }

  const rows = data?.rows ?? []
  const options = useMemo(() => {
    const uniq = (f: (r: OverviewRow) => string | null | undefined) => [...new Set(rows.map(f).filter((x): x is string => !!x))].sort()
    return { owners: uniq((r) => r.ba?.owner), modifiers: uniq((r) => r.ba?.modifiedBy) }
  }, [rows])

  const counts = useMemo(() => {
    const c: Record<DisplayStatus, number> = { created: 0, in_review: 0, finalised: 0, error: 0 }
    for (const r of rows) c[r.displayStatus]++
    return c
  }, [rows])

  const filtered = useMemo(() => {
    const now = Date.now()
    const start = new Date(new Date().setHours(0, 0, 0, 0)).getTime()
    const inRange = (iso: string | null) => {
      if (recency === 'any') return true
      if (!iso) return false
      const t = new Date(iso).getTime()
      if (recency === 'today') return t >= start
      if (recency === '7') return t >= now - 7 * DAY
      if (recency === '30') return t >= now - 30 * DAY
      const lo = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity
      const hi = to ? new Date(`${to}T23:59:59`).getTime() : Infinity
      return t >= lo && t <= hi
    }
    return rows.filter(
      (r) =>
        (!q || r.name.toLowerCase().includes(q.toLowerCase())) &&
        (!status || r.displayStatus === status) &&
        (!owner || r.ba?.owner === owner) &&
        (!modifiedBy || r.ba?.modifiedBy === modifiedBy) &&
        inRange(r.ba?.updatedAt ?? null),
    )
  }, [rows, q, status, owner, modifiedBy, recency, from, to])

  const sorted = useMemo(() => {
    const val = (r: OverviewRow): string | number => {
      switch (sort.key) {
        case 'name': return r.name.toLowerCase()
        case 'owner': return r.ba?.owner.toLowerCase() ?? '￿'
        case 'status': return STATUS_ORDER.indexOf(r.displayStatus)
        case 'modifiedBy': return r.ba?.modifiedBy?.toLowerCase() ?? '￿'
        default: return r.ba ? new Date(r.ba.updatedAt).getTime() : -1
      }
    }
    return [...filtered].sort((a, b) => (val(a) < val(b) ? -1 : val(a) > val(b) ? 1 : 0) * sort.dir)
  }, [filtered, sort])

  const toggleStatus = (s: DisplayStatus) => setStatus((cur) => (cur === s ? '' : s))
  const anyFilter = !!(q || status || owner || modifiedBy || recency !== 'any')
  const clear = () => { setQ(''); setStatus(''); setOwner(''); setModifiedBy(''); setRecency('any'); setFrom(''); setTo('') }
  const years = data ? [...new Set([data.currentYear + 1, data.currentYear, data.currentYear - 1, data.year])].sort((a, b) => b - a) : []
  const href = (r: OverviewRow) => functionLink(r, data!.year)

  const Th = ({ k, children, className = '' }: { k: SortKey; children: string; className?: string }) => (
    <th className={`px-4 py-2 ${className}`}>
      <button type="button" className="inline-flex cursor-pointer items-center gap-1 font-semibold" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}>
        {children}
        <span className="text-[10px] text-muted">{sort.key === k ? (sort.dir === 1 ? '▲' : '▼') : ''}</span>
      </button>
    </th>
  )
  const when = (r: OverviewRow) => (r.ba ? fmtTime(r.ba.updatedAt) : '–')

  return (
    <main className="mx-auto max-w-[1700px] px-8 py-5">
      <div className="flex items-start justify-between gap-4">
        <Title sub={WORKFLOW}>BA Generation</Title>
        <div className="mt-1 inline-flex overflow-hidden rounded-lg border border-line text-[13px] font-semibold" role="group" aria-label="View">
          {(['table', 'board'] as View[]).map((v) => (
            <button key={v} type="button" onClick={() => setViewPersist(v)} aria-pressed={view === v}
              className={`cursor-pointer px-3.5 py-1.5 ${view === v ? 'bg-navy text-white' : 'bg-white text-[#44526A] hover:bg-[#F1F4F9]'}`}>
              {v === 'table' ? 'Table' : 'Board'}
            </button>
          ))}
        </div>
      </div>

      {/* Stats: how many BAs in each status (click to filter) */}
      <div className="mb-4 grid grid-cols-5 gap-3">
        <div className="card px-4 py-3">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">All functions</div>
          <div className="text-[28px] font-bold leading-tight text-navy">{rows.length}</div>
        </div>
        {STATUS_ORDER.map((s) => (
          <button key={s} type="button" onClick={() => toggleStatus(s)} aria-pressed={status === s}
            className={`card clickable cursor-pointer px-4 py-3 text-left ${status === s ? 'ring-2 ring-navy' : ''}`} style={{ borderTop: `3px solid ${STATUS_STYLE[s].accent}` }}>
            <div className="text-[12px] font-semibold uppercase tracking-wide text-muted">{STATUS_STYLE[s].label}</div>
            <div className="text-[28px] font-bold leading-tight" style={{ color: STATUS_STYLE[s].fg }}>{counts[s]}</div>
          </button>
        ))}
      </div>

      {/* Filters, in the same order as the table columns (year first) */}
      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[12px] font-semibold text-muted">
            Year
            <select className={`${inputCls} mt-1 w-[100px]`} value={data?.year ?? ''} onChange={(e) => { setData(null); setYear(Number(e.target.value)) }}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <label className="text-[12px] font-semibold text-muted">
            Function
            <input className={`${inputCls} mt-1 w-[220px]`} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <label className="text-[12px] font-semibold text-muted">
            Owner
            <select className={`${inputCls} mt-1 w-[160px]`} value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">Anyone</option>{options.owners.map((o) => <option key={o}>{o}</option>)}
            </select>
          </label>
          <label className="text-[12px] font-semibold text-muted">
            Status
            <select className={`${inputCls} mt-1 w-[150px]`} value={status} onChange={(e) => setStatus(e.target.value as DisplayStatus | '')}>
              <option value="">Any status</option>{STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_STYLE[s].label}</option>)}
            </select>
          </label>
          <label className="text-[12px] font-semibold text-muted">
            Last modified
            <select className={`${inputCls} mt-1 w-[150px]`} value={recency} onChange={(e) => setRecency(e.target.value as Recency)}>
              <option value="any">Any time</option><option value="today">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="custom">Custom range…</option>
            </select>
          </label>
          {recency === 'custom' && (
            <>
              <label className="text-[12px] font-semibold text-muted">From<input type="date" className={`${inputCls} mt-1 w-[150px]`} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="text-[12px] font-semibold text-muted">To<input type="date" className={`${inputCls} mt-1 w-[150px]`} value={to} onChange={(e) => setTo(e.target.value)} /></label>
            </>
          )}
          <label className="text-[12px] font-semibold text-muted">
            Modified by
            <select className={`${inputCls} mt-1 w-[160px]`} value={modifiedBy} onChange={(e) => setModifiedBy(e.target.value)}>
              <option value="">Anyone</option>{options.modifiers.map((o) => <option key={o}>{o}</option>)}
            </select>
          </label>
          <span className="ml-auto flex items-center gap-3 pb-2 text-[12px] text-muted">
            Showing {sorted.length} of {rows.length}
            {anyFilter && <button type="button" className="cursor-pointer font-semibold text-navy underline" onClick={clear}>Clear filters</button>}
          </span>
        </div>
      </Card>

      {error && <p role="alert" className="mb-4 mt-0 rounded-lg bg-[#FDEAEA] px-4 py-2 text-[13px] text-[#B71C1C]">{error}</p>}

      {!data ? (
        <p className="text-muted">Loading…</p>
      ) : view === 'table' ? (
        <Card className="mb-6 overflow-hidden">
          <table className="w-full border-collapse text-[14px]">
            <thead>
              <tr className="bg-[#EEF1F7] text-left text-[13px] text-header">
                <Th k="name">Function</Th>
                <Th k="owner">Owner</Th>
                <Th k="status">Status</Th>
                <Th k="modified">Last modified</Th>
                <Th k="modifiedBy">Modified by</Th>
              </tr>
            </thead>
            <tbody>
              {sorted.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">No functions match these filters.</td></tr>}
              {sorted.map((r) => (
                <tr key={r.entityId} className="row-hover border-t border-line">
                  <td className="px-4 py-2.5"><Link to={href(r)} className="font-semibold text-navy no-underline hover:underline">{r.name}</Link></td>
                  <td className="px-4 py-2.5 text-[#44526A]">{r.ba?.owner ?? '–'}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={r.displayStatus} title={r.reason ?? (r.generating ? 'Generating…' : undefined)} />
                  </td>
                  <td className="px-4 py-2.5 text-[13px] text-muted">{when(r)}</td>
                  <td className="px-4 py-2.5 text-[#44526A]">{r.ba?.modifiedBy ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <div className="mb-6 grid grid-cols-4 items-start gap-4">
          {BOARD_ORDER.map((s) => {
            const col = sorted.filter((r) => r.displayStatus === s)
            return (
              <div key={s} className="rounded-xl bg-[#EBEFF5] p-3" style={{ borderTop: `3px solid ${STATUS_STYLE[s].accent}` }}>
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-[13px] font-bold uppercase tracking-wide" style={{ color: STATUS_STYLE[s].fg }}>{STATUS_STYLE[s].label}</span>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-semibold text-[#44526A]">{col.length}</span>
                </div>
                <div className="max-h-[68vh] space-y-2 overflow-y-auto pr-0.5">
                  {col.length === 0 && <p className="m-0 px-1 py-4 text-center text-[12px] text-muted">Nothing here</p>}
                  {col.map((r) => (
                    <Link key={r.entityId} to={href(r)} className="clickable block rounded-lg border border-line bg-white px-3.5 py-3 no-underline">
                      <div className="text-[14px] font-semibold leading-snug text-navy">{r.name}</div>
                      {r.ba ? (
                        <>
                          <div className="mt-1.5 text-[12px] text-[#44526A]">Owner: {r.ba.owner}</div>
                          <div className="mt-0.5 text-[12px] text-muted">{fmtTime(r.ba.updatedAt)} by {r.ba.modifiedBy}</div>
                        </>
                      ) : (
                        <div className="mt-1.5 text-[12px] text-[#B71C1C]">{r.reason}</div>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </main>
  )
}
