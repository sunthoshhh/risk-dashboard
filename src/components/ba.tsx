import { BANDS } from '../data/ratings'
import type { BaStatus, DisplayStatus, Direction } from '../lib/api'

/** Colour for a priority label by its position in the configured (ordered) priority list. */
export function priorityColors(priority: string | null, list: string[]) {
  if (!priority) return { bg: '#E8ECF2', fg: '#44526A' }
  const idx = Math.max(0, list.indexOf(priority))
  const band = BANDS[Math.round((idx / Math.max(1, list.length - 1)) * (BANDS.length - 1))]
  return { bg: band.color, fg: band.textColor }
}

export function PriorityBadge({ priority, list }: { priority: string | null; list: string[] }) {
  const c = priorityColors(priority, list)
  return (
    <span className="inline-flex h-6 min-w-[64px] items-center justify-center rounded-full px-3 text-[12px] font-semibold" style={{ background: c.bg, color: c.fg }}>
      {priority ?? '–'}
    </span>
  )
}

export const STATUS_STYLE: Record<DisplayStatus, { label: string; bg: string; fg: string; accent: string }> = {
  created: { label: 'Created', bg: '#E8ECF2', fg: '#44526A', accent: '#8A97AB' },
  in_review: { label: 'In review', bg: '#FFF3CD', fg: '#7A5B00', accent: '#F4C430' },
  finalised: { label: 'Finalised', bg: '#DDF3E4', fg: '#1B5E3A', accent: '#2E9E4F' },
  error: { label: 'Error', bg: '#FDEAEA', fg: '#B71C1C', accent: '#E53935' },
}
export const STATUS_ORDER: DisplayStatus[] = ['created', 'in_review', 'finalised', 'error']
const fromBa = (s: BaStatus | DisplayStatus): DisplayStatus => (s === 'final' ? 'finalised' : s === 'draft' ? 'created' : s)

export function StatusBadge({ status, title }: { status: BaStatus | DisplayStatus; title?: string }) {
  const s = STATUS_STYLE[fromBa(status)]
  return <span title={title} className="inline-flex h-6 items-center rounded-full px-3 text-[12px] font-semibold" style={{ background: s.bg, color: s.fg }}>{s.label}</span>
}

export function ProvenanceTag({ value }: { value?: 'ai' | 'edited' }) {
  if (value === 'edited') return <span className="rounded bg-[#E6F0FF] px-1.5 py-0.5 text-[11px] font-semibold text-[#1B4FA8]">Edited by auditor</span>
  return <span className="rounded bg-[#F1ECFB] px-1.5 py-0.5 text-[11px] font-semibold text-[#5A3FB0]">AI generated</span>
}

export function DirectionBadge({ direction }: { direction: Direction }) {
  const map = {
    up: { t: '▲ Up', c: '#E53935' },
    down: { t: '▼ Down', c: '#2E9E4F' },
    same: { t: '= Unchanged', c: '#6B7A90' },
    na: { t: 'n/a', c: '#9AA5B5' },
  }[direction]
  return <span className="text-[12px] font-semibold" style={{ color: map.c }}>{map.t}</span>
}

export const fmtTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–'

export const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

export const inputCls = 'w-full rounded-lg border border-line bg-white px-3 py-2 text-[14px] outline-none focus:border-navy'
export const btnPrimary = 'cursor-pointer rounded-lg bg-navy px-4 py-2 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
export const btnSecondary = 'cursor-pointer rounded-lg border border-line bg-[#F1F4F9] px-4 py-2 text-[14px] font-semibold text-navy hover:border-[#b9c6da] disabled:cursor-not-allowed disabled:opacity-50'

export const WORKFLOW = 'Documents collected → BA generated automatically → Review and edit → Finalise and download'
