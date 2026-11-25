import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { type Rating, bandOf } from '../data/ratings'

export function Badge({
  rating, size = 'md', square = false, className = '',
}: { rating: Rating; size?: 'sm' | 'md' | 'lg'; square?: boolean; className?: string }) {
  const band = bandOf(rating)
  const sizes = {
    sm: 'h-6 min-w-[64px] px-3 text-[12px]',
    md: 'h-8 min-w-[86px] px-4 text-[14px]',
    lg: 'h-10 min-w-[116px] px-6 text-[17px]',
  }
  return (
    <span
      className={`inline-flex items-center justify-center whitespace-nowrap font-semibold ${sizes[size]} ${square ? 'rounded-lg' : 'rounded-full'} ${className}`}
      style={{ background: band.color, color: band.textColor }}
    >
      {rating}
    </span>
  )
}

export function ScoreChip({ score, rating }: { score: number; rating: Rating }) {
  const band = bandOf(rating)
  return (
    <span
      className="inline-flex h-6 min-w-[48px] items-center justify-center rounded-full px-3 text-[13px] font-semibold"
      style={{ background: band.color, color: band.textColor }}
    >
      {score}
    </span>
  )
}

export function TrendArrow({ trend }: { trend: 'up' | 'down' | 'flat' }) {
  const map = { up: ['▲', '#E53935'], down: ['▼', '#2E9E4F'], flat: ['▶', '#9AA5B5'] } as const
  return <span style={{ color: map[trend][1] }} className="text-[12px]">{map[trend][0]}</span>
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="mb-2 inline-block text-[13px] font-semibold text-navy hover:underline">
      ‹ {children}
    </Link>
  )
}

export function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="m-0 text-[30px] font-bold leading-tight text-navy">{children}</h1>
      {sub && <p className="mt-1 text-[14px] text-muted">{sub}</p>}
    </div>
  )
}

export function Subtitle({ parts }: { parts: string[] }) {
  return <>{parts.join(' | ')}</>
}

export function Card({ children, className = '', style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return <section className={`card ${className}`} style={style}>{children}</section>
}

export function CardTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="m-0 text-[17px] font-bold text-navy">{children}</h2>
      {right}
    </div>
  )
}

export function IconDisc({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-white text-navy shadow-sm">
      {children}
    </span>
  )
}

export function PillLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="clickable inline-flex items-center rounded-lg border border-line bg-[#F1F4F9] px-4 py-2 text-[14px] font-semibold text-navy"
    >
      {children}
    </Link>
  )
}

export function NotFound() {
  return (
    <div className="p-10">
      <h1 className="text-2xl font-bold text-navy">Page not found</h1>
      <Link className="text-navy underline" to="/">Back to portfolio</Link>
    </div>
  )
}
