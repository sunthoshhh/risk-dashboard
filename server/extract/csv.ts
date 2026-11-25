import type { Ctx } from '../context.js'

const COLUMNS = [
  'ba_id', 'ref_number', 'entity_id', 'entity_name', 'year', 'status', 'subcategory', 'impact', 'likelihood', 'score',
  'priority', 'priority_overridden', 'prior_year_score', 'change_vs_prior', 'reviewed', 'finalised_at', 'last_updated', 'owner',
] as const

const esc = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Flat CSV for the dashboard: one row per BA x subcategory. See docs/DATA_SCHEMA.md. */
export function buildRatingsCsv(ctx: Ctx, opts: { includeDrafts: boolean }): string {
  const rows = ctx.db
    .prepare(`SELECT * FROM v_ba_ratings ${opts.includeDrafts ? '' : "WHERE status = 'final'"} ORDER BY year DESC, entity_name, subcategory`)
    .all() as Record<string, unknown>[]
  const prior = (r: Record<string, unknown>) => {
    const p = ctx.db
      .prepare(
        `SELECT s.impact * s.likelihood AS score FROM bas b JOIN ba_sections s ON s.ba_id = b.id
         WHERE b.entity_id = ? AND b.year = ? AND b.status = 'final' AND s.subcategory = ?`,
      )
      .get(r.entity_id as string, (r.year as number) - 1, r.subcategory as string) as { score: number | null } | undefined
    return p?.score ?? null
  }
  const lines = [COLUMNS.join(',')]
  for (const r of rows) {
    const ps = prior(r)
    const cur = r.score as number | null
    const change = ps == null || cur == null ? 'n/a' : cur > ps ? 'up' : cur < ps ? 'down' : 'same'
    lines.push(COLUMNS.map((c) => esc(c === 'prior_year_score' ? ps : c === 'change_vs_prior' ? change : r[c])).join(','))
  }
  return lines.join('\n') + '\n'
}

/** "Regularly refreshed extract": rewritten to storage whenever a BA is finalised or reopened. */
export async function writeLatestExtract(ctx: Ctx) {
  await ctx.storage.put('extracts/ba_ratings_latest.csv', Buffer.from(buildRatingsCsv(ctx, { includeDrafts: false })), 'text/csv')
}
