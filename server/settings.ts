import { z } from 'zod'
import { type Db, json, nowIso } from './db.js'
import {
  DEFAULT_DEFINITIONS, DEFAULT_RATING_CONFIG, DEFAULT_REFERENCE_FORMAT, SUBCATEGORY_KEYS,
  type RatingConfig, type SubcategoryKey,
} from './domain.js'

const KEYS = { rating: 'rating_config', definitions: 'definitions', reference: 'reference_format' } as const

function read<T>(db: Db, key: string, fallback: T): T {
  const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key) as { value_json: string } | undefined
  return json<T>(row?.value_json, fallback)
}

function write(db: Db, key: string, value: unknown, by: string) {
  db.prepare(
    `INSERT INTO settings (key, value_json, updated_at, updated_by) VALUES (?,?,?,?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
  ).run(key, JSON.stringify(value), nowIso(), by)
}

// ---- Rating scales and priority matrix -------------------------------------------------

const scaleSchema = z
  .array(z.object({ value: z.number().int(), label: z.string().min(1) }))
  .min(2)
  .max(10)

export const ratingConfigSchema = z
  .object({
    impact: scaleSchema,
    likelihood: scaleSchema,
    priorities: z.array(z.string().min(1)).min(2).max(8),
    matrix: z.array(z.array(z.string())),
  })
  .superRefine((cfg, ctx) => {
    const values = (s: { value: number }[]) => s.map((x) => x.value)
    for (const key of ['impact', 'likelihood'] as const) {
      const v = values(cfg[key])
      if (new Set(v).size !== v.length) ctx.addIssue({ code: 'custom', message: `${key} scale values must be unique` })
    }
    if (cfg.matrix.length !== cfg.impact.length || cfg.matrix.some((r) => r.length !== cfg.likelihood.length)) {
      ctx.addIssue({ code: 'custom', message: 'matrix must have one row per impact value and one column per likelihood value' })
    }
    for (const row of cfg.matrix) {
      for (const cell of row) {
        if (!cfg.priorities.includes(cell)) ctx.addIssue({ code: 'custom', message: `matrix cell "${cell}" is not in the priorities list` })
      }
    }
  })

export const getRatingConfig = (db: Db): RatingConfig => read(db, KEYS.rating, DEFAULT_RATING_CONFIG)

export function setRatingConfig(db: Db, cfg: unknown, by: string): RatingConfig {
  const parsed = ratingConfigSchema.parse(cfg)
  write(db, KEYS.rating, parsed, by)
  return parsed
}

/** Priority for an impact/likelihood pair according to the configured matrix; null if either is outside the scale. */
export function derivePriority(cfg: RatingConfig, impact: number | null, likelihood: number | null): string | null {
  if (impact == null || likelihood == null) return null
  const i = cfg.impact.findIndex((s) => s.value === impact)
  const l = cfg.likelihood.findIndex((s) => s.value === likelihood)
  if (i < 0 || l < 0) return null
  return cfg.matrix[i]?.[l] ?? null
}

export const isValidRating = (scale: { value: number }[], v: unknown): v is number =>
  typeof v === 'number' && scale.some((s) => s.value === v)

// ---- Definitions -------------------------------------------------------------------------

export const getDefinitions = (db: Db): Record<SubcategoryKey, string> => ({
  ...DEFAULT_DEFINITIONS,
  ...read<Partial<Record<SubcategoryKey, string>>>(db, KEYS.definitions, {}),
})

export function setDefinitions(db: Db, input: unknown, by: string) {
  const parsed = z.record(z.string(), z.string().min(10).max(2000)).parse(input)
  const next = { ...getDefinitions(db) }
  for (const [k, v] of Object.entries(parsed)) {
    if (!SUBCATEGORY_KEYS.includes(k as SubcategoryKey)) throw new Error(`Unknown subcategory ${k}`)
    next[k as SubcategoryKey] = v
  }
  write(db, KEYS.definitions, next, by)
  return next
}

// ---- Reference number format ---------------------------------------------------------------

export const getReferenceFormat = (db: Db): string => read(db, KEYS.reference, DEFAULT_REFERENCE_FORMAT)

export function setReferenceFormat(db: Db, format: unknown, by: string) {
  const f = z.string().min(3).max(60).parse(format)
  if (!/\{seq(:\d+)?\}/.test(f)) throw new Error('Reference format must contain {seq} or {seq:N}')
  write(db, KEYS.reference, f, by)
  return f
}

export function formatReference(format: string, year: number, seq: number): string {
  return format
    .replace(/\{year\}/g, String(year))
    .replace(/\{seq(?::(\d+))?\}/g, (_m, pad?: string) => String(seq).padStart(pad ? Number(pad) : 0, '0'))
}
