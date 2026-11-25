import { describe, expect, it } from 'vitest'
import { DEFAULT_RATING_CONFIG } from '../server/domain.js'
import { openDb } from '../server/db.js'
import { confirmReference, releaseReference, reserveReference } from '../server/numbering.js'
import { derivePriority, formatReference, ratingConfigSchema } from '../server/settings.js'

describe('priority matrix', () => {
  const cfg = DEFAULT_RATING_CONFIG
  it('derives priority from impact and likelihood using the configured matrix', () => {
    expect(derivePriority(cfg, 1, 1)).toBe('Low')
    expect(derivePriority(cfg, 3, 3)).toBe('Medium')
    expect(derivePriority(cfg, 4, 4)).toBe('High')
    expect(derivePriority(cfg, 5, 5)).toBe('Critical')
  })
  it('returns null for missing or off-scale ratings', () => {
    expect(derivePriority(cfg, null, 3)).toBeNull()
    expect(derivePriority(cfg, 9, 3)).toBeNull()
  })
  it('works with a different scale (Low/Medium/High)', () => {
    const lmh = {
      impact: [{ value: 1, label: 'Low' }, { value: 2, label: 'Medium' }, { value: 3, label: 'High' }],
      likelihood: [{ value: 1, label: 'Low' }, { value: 2, label: 'Medium' }, { value: 3, label: 'High' }],
      priorities: ['Low', 'High'],
      matrix: [['Low', 'Low', 'High'], ['Low', 'High', 'High'], ['High', 'High', 'High']],
    }
    expect(ratingConfigSchema.safeParse(lmh).success).toBe(true)
    expect(derivePriority(lmh, 2, 1)).toBe('Low')
    expect(derivePriority(lmh, 3, 1)).toBe('High')
  })
  it('rejects an inconsistent matrix', () => {
    expect(ratingConfigSchema.safeParse({ ...cfg, matrix: cfg.matrix.slice(1) }).success).toBe(false)
    expect(ratingConfigSchema.safeParse({ ...cfg, matrix: cfg.matrix.map((r) => r.map(() => 'Nope')) }).success).toBe(false)
    expect(ratingConfigSchema.safeParse({ ...cfg, impact: [cfg.impact[0], cfg.impact[0]] }).success).toBe(false)
  })
})

describe('reference numbering', () => {
  const db = () => {
    const d = openDb(':memory:')
    d.exec("INSERT INTO entities VALUES ('e','E',NULL); INSERT INTO users (username, display_name, password_hash, role, created_at) VALUES ('u','U','x','admin','now');")
    return d
  }

  it('formats references from a configurable pattern', () => {
    expect(formatReference('BA-{seq:4}/{year}', 2026, 1)).toBe('BA-0001/2026')
    expect(formatReference('{year}-BA{seq}', 2027, 12)).toBe('2027-BA12')
  })

  it('hands out sequential numbers per year', () => {
    const d = db()
    expect(reserveReference(d, 1, 2026, 'BA-{seq:4}/{year}')).toBe('BA-0001/2026')
    expect(reserveReference(d, 2, 2026, 'BA-{seq:4}/{year}')).toBe('BA-0002/2026')
    expect(reserveReference(d, 3, 2027, 'BA-{seq:4}/{year}')).toBe('BA-0001/2027')
  })

  it('never reuses a number, even after a release', () => {
    const d = db()
    const a = reserveReference(d, 1, 2026, 'BA-{seq:4}/{year}')
    releaseReference(d, a)
    const b = reserveReference(d, 2, 2026, 'BA-{seq:4}/{year}')
    confirmReference(d, b)
    expect(a).not.toBe(b)
    const states = d.prepare('SELECT ref_number, state FROM ref_reservations ORDER BY ref_number').all()
    expect(states).toEqual([{ ref_number: a, state: 'voided' }, { ref_number: b, state: 'used' }])
  })

  it('produces no duplicates across many concurrent-style calls', () => {
    const d = db()
    const refs = Array.from({ length: 200 }, (_, i) => reserveReference(d, i, 2026, 'BA-{seq:4}/{year}'))
    expect(new Set(refs).size).toBe(200)
  })

  it('a format without a year would collide across years, and the database refuses the duplicate', () => {
    const d = db()
    reserveReference(d, 1, 2026, 'BA-{seq:4}')
    expect(() => reserveReference(d, 2, 2027, 'BA-{seq:4}')).toThrow()
  })
})
