import type { Ctx } from './context.js'
import { json, nowIso, tx, type Db } from './db.js'
import {
  EDITABLE_FIELDS, SUBCATEGORIES, SUBCATEGORY_KEYS, subcategoryName,
  type BaStatus, type EditableField, type Provenance, type RatingConfig,
} from './domain.js'
import { audit, type Actor } from './audit.js'
import type { User } from './auth/auth.js'
import { generateSection, type DocContext } from './llm/generate.js'
import { confirmReference, releaseReference, reserveReference } from './numbering.js'
import { priorAsText, readPrior, refreshPrior, type PriorBa } from './priors/priors.js'
import {
  derivePriority, getDefinitions, getRatingConfig, getReferenceFormat, isValidRating,
} from './settings.js'
import { renderDocx } from './exports/docx.js'
import { renderXlsx } from './exports/xlsx.js'
import { writeLatestExtract } from './extract/csv.js'

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

export interface BaRow {
  id: number
  entity_id: string
  year: number
  status: BaStatus
  owner_id: number
  ref_number: string | null
  prior_json: string | null
  generation_state: string
  created_at: string
  updated_at: string
  last_autosave_at: string | null
  finalised_by: number | null
  finalised_at: string | null
}

export interface SectionRow {
  ba_id: number
  subcategory: string
  definition: string
  example_scenario: string
  description: string
  existing_controls: string
  impact: number | null
  likelihood: number | null
  priority: string | null
  priority_overridden: number
  rationale: string
  provenance_json: string
  reviewed: number
  gen_status: string
  gen_error: string | null
  updated_at: string
}

export const actorOf = (u: User): Actor => ({ id: u.id, username: u.username })

// ---- Access rules ------------------------------------------------------------------------------------------------
// Auditors can see every BA (library) but only the owner or an admin can edit it.
// PLACEHOLDER: if the audit team wants shared editing, relax canEdit() here (one place).
export const canEdit = (u: User, ba: Pick<BaRow, 'owner_id' | 'status'>) =>
  ba.status !== 'final' && (u.role === 'admin' || ba.owner_id === u.id)

/** Owner or admin may delete a BA that is not final; only an admin may delete a final one. */
export const canDelete = (u: User, ba: Pick<BaRow, 'owner_id' | 'status'>) =>
  u.role === 'admin' || (ba.status !== 'final' && ba.owner_id === u.id)

export function getBaRow(db: Db, id: number): BaRow {
  const row = db.prepare('SELECT * FROM bas WHERE id = ?').get(id) as BaRow | undefined
  if (!row) throw new HttpError(404, 'BA not found')
  return row
}

const sectionRows = (db: Db, baId: number) => {
  const rows = db.prepare('SELECT * FROM ba_sections WHERE ba_id = ?').all(baId) as unknown as SectionRow[]
  return SUBCATEGORY_KEYS.map((k) => rows.find((r) => r.subcategory === k)).filter(Boolean) as SectionRow[]
}

function assertEditable(user: User, ba: BaRow) {
  if (ba.status === 'final') throw new HttpError(409, 'This BA is final and locked. An admin can reopen it.', 'LOCKED')
  if (!canEdit(user, ba)) throw new HttpError(403, 'Only the BA owner or an admin can edit this BA.', 'FORBIDDEN')
}

// ---- Create ----------------------------------------------------------------------------------------------------------

export async function createBa(ctx: Ctx, user: User, entityId: string, year: number): Promise<number> {
  const { db } = ctx
  const entity = db.prepare('SELECT id FROM entities WHERE id = ?').get(entityId)
  if (!entity) throw new HttpError(400, 'Unknown business unit / entity.')
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, 'Invalid assessment year.')
  const existing = db.prepare('SELECT id FROM bas WHERE entity_id = ? AND year = ?').get(entityId, year) as { id: number } | undefined
  if (existing) throw new HttpError(409, 'A BA already exists for this entity and year.', 'EXISTS')

  const definitions = getDefinitions(db)
  const id = tx(db, () => {
    const now = nowIso()
    const info = db
      .prepare('INSERT INTO bas (entity_id, year, status, owner_id, created_at, updated_at) VALUES (?,?,?,?,?,?)')
      .run(entityId, year, 'draft', user.id, now, now)
    const baId = Number(info.lastInsertRowid)
    const ins = db.prepare('INSERT INTO ba_sections (ba_id, subcategory, definition, updated_at) VALUES (?,?,?,?)')
    for (const s of SUBCATEGORIES) ins.run(baId, s.key, definitions[s.key], now)
    return baId
  })
  audit(db, actorOf(user), 'ba_create', id, { entityId, year })
  // Step 3 of the workflow: automatically retrieve last year's BA (library first).
  await refreshPrior(db, ctx.priors, { entityId, year, baId: id })
  return id
}

// ---- Read (DTO) ---------------------------------------------------------------------------------------------------------

export type Direction = 'up' | 'down' | 'same' | 'na'

export function compareScore(cur: { impact: number | null; likelihood: number | null }, prior?: { impact: number | null; likelihood: number | null }): Direction {
  if (!prior || cur.impact == null || cur.likelihood == null || prior.impact == null || prior.likelihood == null) return 'na'
  const a = cur.impact * cur.likelihood
  const b = prior.impact * prior.likelihood
  return a > b ? 'up' : a < b ? 'down' : 'same'
}

export function sectionDto(s: SectionRow, rating: RatingConfig, prior: PriorBa | null) {
  const p = prior?.sections[s.subcategory]
  const derived = derivePriority(rating, s.impact, s.likelihood)
  return {
    subcategory: s.subcategory,
    name: subcategoryName(s.subcategory),
    definition: s.definition,
    exampleScenario: s.example_scenario,
    description: s.description,
    existingControls: s.existing_controls,
    impact: s.impact,
    likelihood: s.likelihood,
    priority: s.priority,
    derivedPriority: derived,
    priorityOverridden: !!s.priority_overridden,
    rationale: s.rationale,
    provenance: json<Record<string, Provenance>>(s.provenance_json, {}),
    reviewed: !!s.reviewed,
    genStatus: s.gen_status,
    genError: s.gen_error,
    change: {
      direction: compareScore(s, p),
      priorImpact: p?.impact ?? null,
      priorLikelihood: p?.likelihood ?? null,
      priorPriority: p ? derivePriority(rating, p.impact, p.likelihood) : null,
      priorDescription: p?.description ?? '',
      priorControls: p?.existing_controls ?? '',
    },
  }
}

export function baDto(ctx: Ctx, user: User, id: number) {
  const { db } = ctx
  const ba = getBaRow(db, id)
  const rating = getRatingConfig(db)
  const prior = readPrior(db, id)
  const entity = db.prepare('SELECT id, name, department FROM entities WHERE id = ?').get(ba.entity_id)
  const owner = db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(ba.owner_id) as { id: number; display_name: string }
  const finaliser = ba.finalised_by ? (db.prepare('SELECT display_name FROM users WHERE id = ?').get(ba.finalised_by) as { display_name: string }) : null
  const files = db
    .prepare('SELECT id, category, original_name, safe_name, size, extracted_chars, status, error, uploaded_at FROM ba_files WHERE ba_id = ? ORDER BY id')
    .all(id)
  return {
    id: ba.id,
    entity,
    year: ba.year,
    status: ba.status,
    refNumber: ba.ref_number,
    owner: { id: owner.id, name: owner.display_name },
    generationState: ba.generation_state,
    createdAt: ba.created_at,
    updatedAt: ba.updated_at,
    lastAutosaveAt: ba.last_autosave_at,
    finalisedAt: ba.finalised_at,
    finalisedBy: finaliser?.display_name ?? null,
    canEdit: canEdit(user, ba),
    prior: prior ? { source: prior.source, label: prior.label, hasRatings: Object.keys(prior.sections).length > 0 } : null,
    rating,
    sections: sectionRows(db, id).map((s) => sectionDto(s, rating, prior)),
    files,
  }
}

// ---- Edit -------------------------------------------------------------------------------------------------------------

export interface SectionPatch {
  definition?: string
  example_scenario?: string
  description?: string
  existing_controls?: string
  rationale?: string
  impact?: number
  likelihood?: number
  /** a priority label overrides the matrix; null resets to the derived value */
  priority?: string | null
  reviewed?: boolean
}

const TEXT_FIELDS = ['definition', 'example_scenario', 'description', 'existing_controls', 'rationale'] as const

export function patchSection(ctx: Ctx, user: User, baId: number, key: string, patch: SectionPatch, autosave: boolean) {
  const { db } = ctx
  const ba = getBaRow(db, baId)
  assertEditable(user, ba)
  const row = sectionRows(db, baId).find((s) => s.subcategory === key)
  if (!row) throw new HttpError(404, 'Unknown subcategory')
  const rating = getRatingConfig(db)
  const prov = json<Record<string, Provenance>>(row.provenance_json, {})
  const next = { ...row }
  const changed: string[] = []
  let contentEdited = false

  for (const f of TEXT_FIELDS) {
    const v = patch[f]
    if (v === undefined) continue
    if (typeof v !== 'string' || v.length > 8000) throw new HttpError(400, `Invalid value for ${f}`)
    if (v !== row[f]) {
      next[f] = v
      prov[f] = 'edited'
      changed.push(f)
      contentEdited = true
    }
  }
  for (const f of ['impact', 'likelihood'] as const) {
    const v = patch[f]
    if (v === undefined) continue
    if (!isValidRating(rating[f], v)) throw new HttpError(400, `${f} is not on the configured scale`)
    if (v !== row[f]) {
      next[f] = v
      prov[f] = 'edited'
      changed.push(f)
      contentEdited = true
    }
  }
  if (patch.priority !== undefined) {
    if (patch.priority === null) {
      next.priority_overridden = 0
      prov.priority = 'ai'
    } else {
      if (!rating.priorities.includes(patch.priority)) throw new HttpError(400, 'Priority is not in the configured list')
      next.priority_overridden = patch.priority === derivePriority(rating, next.impact, next.likelihood) ? 0 : 1
      prov.priority = next.priority_overridden ? 'edited' : 'ai'
      next.priority = patch.priority
    }
    changed.push('priority')
    contentEdited = true
  }
  // Priority follows the matrix unless the auditor has overridden it.
  if (!next.priority_overridden) next.priority = derivePriority(rating, next.impact, next.likelihood)

  if (patch.reviewed !== undefined) next.reviewed = patch.reviewed ? 1 : 0
  // Editing content after it was reviewed means it needs to be reviewed again.
  if (contentEdited && patch.reviewed === undefined) next.reviewed = 0

  const now = nowIso()
  tx(db, () => {
    db.prepare(
      `UPDATE ba_sections SET definition=?, example_scenario=?, description=?, existing_controls=?, impact=?, likelihood=?,
         priority=?, priority_overridden=?, rationale=?, provenance_json=?, reviewed=?, updated_at=? WHERE ba_id=? AND subcategory=?`,
    ).run(
      next.definition, next.example_scenario, next.description, next.existing_controls, next.impact, next.likelihood,
      next.priority, next.priority_overridden, next.rationale, JSON.stringify(prov), next.reviewed, now, baId, key,
    )
    // First human edit or review tick moves a created BA to "in review".
    const touched = changed.length > 0 || (patch.reviewed !== undefined && patch.reviewed !== !!row.reviewed)
    db.prepare("UPDATE bas SET updated_at = ?, last_autosave_at = ?, status = CASE WHEN status = 'draft' AND ? THEN 'in_review' ELSE status END WHERE id = ?").run(now, now, touched ? 1 : 0, baId)
  })
  if (changed.length) audit(db, actorOf(user), 'edit', baId, { subcategory: key, fields: changed, autosave })
  if (patch.reviewed !== undefined && patch.reviewed !== !!row.reviewed) audit(db, actorOf(user), 'review_toggle', baId, { subcategory: key, reviewed: patch.reviewed })
  return now
}

// ---- Versions ------------------------------------------------------------------------------------------------------

export interface Snapshot {
  ba: {
    id: number; entity: string; entityId: string; year: number; status: BaStatus; refNumber: string | null
    owner: string; finalisedAt: string | null; finalisedBy: string | null
  }
  rating: RatingConfig
  prior: { label: string } | null
  sections: ReturnType<typeof sectionDto>[]
  takenAt: string
}

export function buildSnapshot(ctx: Ctx, baId: number, overrides: Partial<Snapshot['ba']> = {}): Snapshot {
  const { db } = ctx
  const ba = getBaRow(db, baId)
  const rating = getRatingConfig(db)
  const prior = readPrior(db, baId)
  const entity = db.prepare('SELECT name FROM entities WHERE id = ?').get(ba.entity_id) as { name: string }
  const owner = db.prepare('SELECT display_name FROM users WHERE id = ?').get(ba.owner_id) as { display_name: string }
  const finaliser = ba.finalised_by ? (db.prepare('SELECT display_name FROM users WHERE id = ?').get(ba.finalised_by) as { display_name: string }) : null
  return {
    ba: {
      id: ba.id, entity: entity.name, entityId: ba.entity_id, year: ba.year, status: ba.status, refNumber: ba.ref_number,
      owner: owner.display_name, finalisedAt: ba.finalised_at, finalisedBy: finaliser?.display_name ?? null, ...overrides,
    },
    rating,
    prior: prior ? { label: prior.label } : null,
    sections: sectionRows(db, baId).map((s) => sectionDto(s, rating, prior)),
    takenAt: nowIso(),
  }
}

const nextVersionNo = (db: Db, baId: number) =>
  ((db.prepare('SELECT MAX(version_no) AS m FROM ba_versions WHERE ba_id = ?').get(baId) as { m: number | null }).m ?? 0) + 1

/** Previous versions are kept, never overwritten. */
export function saveVersion(ctx: Ctx, baId: number, reason: string, userId: number | null): number {
  const no = nextVersionNo(ctx.db, baId)
  ctx.db
    .prepare('INSERT INTO ba_versions (ba_id, version_no, reason, created_by, created_at, snapshot_json) VALUES (?,?,?,?,?,?)')
    .run(baId, no, reason, userId, nowIso(), JSON.stringify(buildSnapshot(ctx, baId)))
  return no
}

// ---- Generation ----------------------------------------------------------------------------------------------------

const running = new Set<number>()
const CONCURRENCY = 3

function loadDocs(ctx: Ctx, baId: number): DocContext[] {
  const files = ctx.db
    .prepare("SELECT category, original_name, extracted_text FROM ba_files WHERE ba_id = ? AND status = 'ingested' ORDER BY id")
    .all(baId) as { category: DocContext['category']; original_name: string; extracted_text: string | null }[]
  const docs: DocContext[] = files.map((f) => ({ name: f.original_name, category: f.category, text: f.extracted_text ?? '' }))
  const prior = readPrior(ctx.db, baId)
  // A prior BA retrieved from the library has no uploaded file, so it is passed as a named document the model may cite.
  if (prior && prior.source !== 'upload') docs.push({ name: prior.label, category: 'prior', text: priorAsText(prior) })
  return docs
}

/** Starts generation (all 10 subcategories, or only `only`). Returns the job promise; routes do not await it. */
export function startGeneration(ctx: Ctx, user: User, baId: number, only?: string[], force = false): Promise<void> {
  const { db } = ctx
  const ba = getBaRow(db, baId)
  assertEditable(user, ba)
  if (running.has(baId)) throw new HttpError(409, 'Generation is already running for this BA.', 'RUNNING')
  const docs = loadDocs(ctx, baId)
  if (!docs.some((d) => d.category === 'dsa' || d.category === 'findings')) {
    throw new HttpError(400, 'Upload at least one DSA or audit findings file before generating.', 'NO_FILES')
  }
  const keys = (only ?? SUBCATEGORY_KEYS).filter((k) => SUBCATEGORY_KEYS.includes(k as never))
  if (only) {
    // Warn before overwriting auditor edits on a single-section regenerate.
    const row = sectionRows(db, baId).find((s) => s.subcategory === keys[0])!
    const prov = json<Record<string, Provenance>>(row.provenance_json, {})
    const hasEdits = EDITABLE_FIELDS.some((f) => f !== 'definition' && prov[f] === 'edited')
    if (hasEdits && !force) throw new HttpError(409, 'This section contains your edits. Regenerating will overwrite them.', 'WOULD_OVERWRITE_EDITS')
  }

  running.add(baId)
  const now = nowIso()
  db.prepare("UPDATE bas SET generation_state = 'running', updated_at = ? WHERE id = ?").run(now, baId)
  for (const k of keys) db.prepare("UPDATE ba_sections SET gen_status = 'running', gen_error = NULL WHERE ba_id = ? AND subcategory = ?").run(baId, k)
  audit(db, actorOf(user), only ? 'regenerate' : 'generate', baId, { subcategories: keys })

  const job = (async () => {
    const entity = db.prepare('SELECT e.name FROM bas b JOIN entities e ON e.id = b.entity_id WHERE b.id = ?').get(baId) as { name: string }
    const rating = getRatingConfig(db)
    const queue = [...keys]
    const worker = async () => {
      for (let k = queue.shift(); k; k = queue.shift()) {
        const row = sectionRows(db, baId).find((s) => s.subcategory === k)!
        try {
          const res = await generateSection(ctx.llm, {
            subcategory: k, entity: entity.name, year: ba.year, definition: row.definition, rating, docs, maxContextChars: ctx.cfg.MAX_CONTEXT_CHARS,
          })
          if (res.ok) {
            const d = res.data
            db.prepare(
              `UPDATE ba_sections SET example_scenario=?, description=?, existing_controls=?, impact=?, likelihood=?, priority=?, priority_overridden=0,
                 rationale=?, provenance_json=?, reviewed=0, gen_status='done', gen_error=NULL, updated_at=? WHERE ba_id=? AND subcategory=?`,
            ).run(
              d.example_scenario, d.description, d.existing_controls, d.impact, d.likelihood, derivePriority(rating, d.impact, d.likelihood),
              d.rationale,
              JSON.stringify({ example_scenario: 'ai', description: 'ai', existing_controls: 'ai', impact: 'ai', likelihood: 'ai', priority: 'ai', rationale: 'ai', definition: 'ai' }),
              nowIso(), baId, k,
            )
          } else {
            db.prepare("UPDATE ba_sections SET gen_status='error', gen_error=?, updated_at=? WHERE ba_id=? AND subcategory=?").run(res.error, nowIso(), baId, k)
            ctx.log.warn({ baId, subcategory: k, error: res.error }, 'section generation failed')
          }
        } catch (e) {
          ctx.log.error({ err: e, baId, subcategory: k }, 'section generation crashed')
          db.prepare("UPDATE ba_sections SET gen_status='error', gen_error=? WHERE ba_id=? AND subcategory=?").run('Unexpected error while generating this section.', baId, k)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, keys.length) }, worker))
    const left = sectionRows(db, baId).filter((s) => s.gen_status !== 'done').length
    // A generated BA stays "created" (draft) until an auditor edits or reviews something.
    db.prepare('UPDATE bas SET generation_state = ?, updated_at = ? WHERE id = ?').run(left === 0 ? 'done' : 'idle', nowIso(), baId)
    saveVersion(ctx, baId, only ? `regenerate ${keys[0]}` : 'generation', user.id)
  })()
    .catch((e) => ctx.log.error({ err: e, baId }, 'generation job failed'))
    .finally(() => running.delete(baId))
  return job
}

/** Call on boot: anything left "running" belongs to a process that no longer exists. */
export function recoverInterruptedJobs(db: Db) {
  db.exec("UPDATE ba_sections SET gen_status='error', gen_error='Generation was interrupted by a server restart. Use Regenerate this section.' WHERE gen_status='running'")
  db.exec("UPDATE bas SET generation_state='idle' WHERE generation_state='running'")
}

// ---- Finalise / reopen ---------------------------------------------------------------------------------------------

export class ExportError extends Error {}

export async function finaliseBa(ctx: Ctx, user: User, baId: number, confirm: boolean) {
  const { db } = ctx
  const ba = getBaRow(db, baId)
  assertEditable(user, ba)
  if (confirm !== true) throw new HttpError(400, 'Please confirm that the BA has been reviewed and is ready to finalise.', 'NOT_CONFIRMED')
  const sections = sectionRows(db, baId)
  if (sections.some((s) => s.gen_status !== 'done')) throw new HttpError(409, 'Every subcategory must be generated before finalising.', 'NOT_GENERATED')
  if (sections.some((s) => !s.reviewed)) throw new HttpError(409, 'All 10 subcategories must be ticked as reviewed before finalising.', 'NOT_REVIEWED')

  // 1. Take a reference number (kept if this BA was reopened) -- reserved, not yet final.
  const isNew = !ba.ref_number
  const ref = ba.ref_number ?? reserveReference(db, baId, ba.year, getReferenceFormat(db))
  const finalisedAt = nowIso()
  const version = nextVersionNo(db, baId)
  const keyBase = `exports/${baId}/${ref.replace(/[^\w-]+/g, '_')}-v${version}`
  try {
    // 2. Export first. If anything here fails nothing has been written to the BA record.
    const snapshot = buildSnapshot(ctx, baId, { status: 'final', refNumber: ref, finalisedAt, finalisedBy: user.displayName })
    const [docx, xlsx] = await Promise.all([renderDocx(ctx, snapshot), renderXlsx(snapshot)])
    await ctx.storage.put(`${keyBase}.docx`, docx, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    await ctx.storage.put(`${keyBase}.xlsx`, xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    // 3. Only now record the final state, version and exports -- one transaction.
    tx(db, () => {
      db.prepare("UPDATE bas SET status='final', ref_number=?, finalised_by=?, finalised_at=?, updated_at=? WHERE id=?").run(ref, user.id, finalisedAt, finalisedAt, baId)
      db.prepare('INSERT INTO ba_versions (ba_id, version_no, reason, created_by, created_at, snapshot_json) VALUES (?,?,?,?,?,?)')
        .run(baId, version, 'finalise', user.id, finalisedAt, JSON.stringify(snapshot))
      const ins = db.prepare('INSERT INTO ba_exports (ba_id, version_no, kind, storage_key, created_at) VALUES (?,?,?,?,?)')
      ins.run(baId, version, 'docx', `${keyBase}.docx`, finalisedAt)
      ins.run(baId, version, 'xlsx', `${keyBase}.xlsx`, finalisedAt)
      if (isNew) confirmReference(db, ref)
    })
  } catch (e) {
    if (isNew) releaseReference(db, ref)
    ctx.log.error({ err: e, baId }, 'finalise failed: export did not succeed, BA left unchanged')
    if (e instanceof HttpError) throw e
    throw new ExportError('The BA could not be exported, so it has not been finalised. Nothing was changed. Please try again or contact support.')
  }
  audit(db, actorOf(user), 'finalise', baId, { ref, version })
  // Refresh the extract the dashboard reads (best effort: the BA is already final and exported).
  await writeLatestExtract(ctx).catch((e) => ctx.log.warn({ err: e }, 'could not refresh dashboard extract'))
  return { refNumber: ref, version }
}

export async function reopenBa(ctx: Ctx, user: User, baId: number) {
  if (user.role !== 'admin') throw new HttpError(403, 'Only an admin can reopen a final BA.', 'FORBIDDEN')
  const ba = getBaRow(ctx.db, baId)
  if (ba.status !== 'final') throw new HttpError(409, 'This BA is not final.')
  ctx.db.prepare("UPDATE bas SET status='in_review', updated_at=? WHERE id=?").run(nowIso(), baId)
  saveVersion(ctx, baId, 'reopen', user.id)
  audit(ctx.db, actorOf(user), 'reopen', baId)
  await writeLatestExtract(ctx).catch((e) => ctx.log.warn({ err: e }, 'could not refresh dashboard extract'))
}

/**
 * Deletes a BA and everything attached to it so it can be started again from scratch (same entity and year).
 * The audit log entry is kept. A reference number that was already issued is not reused (its reservation stays).
 * Files already written to object storage are left in place (no delete in the storage interface by design: audit trail).
 */
export function deleteBa(ctx: Ctx, user: User, baId: number) {
  const { db } = ctx
  const ba = getBaRow(db, baId)
  if (!canDelete(user, ba)) {
    throw new HttpError(403, ba.status === 'final' ? 'Only an admin can delete a final BA.' : 'Only the BA owner or an admin can delete this BA.', 'FORBIDDEN')
  }
  if (running.has(baId)) throw new HttpError(409, 'Generation is running for this BA. Wait for it to finish, then delete it.', 'RUNNING')
  const entity = db.prepare('SELECT name FROM entities WHERE id = ?').get(ba.entity_id) as { name: string }
  tx(db, () => {
    for (const t of ['ba_exports', 'ba_versions', 'ba_files', 'ba_sections']) db.prepare(`DELETE FROM ${t} WHERE ba_id = ?`).run(baId)
    db.prepare('DELETE FROM bas WHERE id = ?').run(baId)
  })
  audit(db, actorOf(user), 'delete', baId, { entity: entity.name, year: ba.year, status: ba.status, refNumber: ba.ref_number })
  void writeLatestExtract(ctx).catch((e) => ctx.log.warn({ err: e }, 'could not refresh dashboard extract'))
}
