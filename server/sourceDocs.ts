import { audit } from './audit.js'
import type { User } from './auth/auth.js'
import { actorOf, createBa, saveVersion, startGeneration, canDelete, canEdit, type BaRow } from './bas.js'
import type { Ctx } from './context.js'
import { nowIso } from './db.js'
import { UploadError, extractText, sanitizeFilename, validateUpload } from './extract/extract.js'
import { getRatingConfig } from './settings.js'

/**
 * Source documents: the DSA and audit findings of each business unit, kept per assessment year in object storage
 * (S3-compatible when STORAGE_PROVIDER=s3) under  documents/<year>/<entity>/<dsa|findings>/<file>.
 * A BA is generated automatically as soon as an entity has both. Uploading a missing file is how an incomplete entity completes.
 */
export type DocKind = 'dsa' | 'findings'
export const DOC_KINDS: DocKind[] = ['dsa', 'findings']
export const kindLabel = (k: DocKind) => (k === 'dsa' ? 'DSA' : 'Audit findings')

export interface SourceDoc {
  id: number
  entityId: string
  year: number
  kind: DocKind
  name: string
  storageKey: string
  uploadedAt: string
  text: string
}

interface DocRow {
  id: number
  entity_id: string
  year: number
  kind: DocKind
  original_name: string
  storage_key: string
  uploaded_at: string
  extracted_text: string
}
const toDoc = (r: DocRow): SourceDoc => ({
  id: r.id, entityId: r.entity_id, year: r.year, kind: r.kind, name: r.original_name, storageKey: r.storage_key, uploadedAt: r.uploaded_at, text: r.extracted_text,
})

/** The most recent upload of each kind for an entity and year. */
export function latestDocs(ctx: Ctx, entityId: string, year: number): Record<DocKind, SourceDoc | null> {
  const out: Record<DocKind, SourceDoc | null> = { dsa: null, findings: null }
  for (const kind of DOC_KINDS) {
    const r = ctx.db
      .prepare('SELECT * FROM source_documents WHERE entity_id = ? AND year = ? AND kind = ? ORDER BY id DESC LIMIT 1')
      .get(entityId, year, kind) as DocRow | undefined
    out[kind] = r ? toDoc(r) : null
  }
  return out
}

export const isComplete = (d: Record<DocKind, SourceDoc | null>) => !!d.dsa && !!d.findings

/** Validates, reads, stores in object storage and records one source document. */
export async function storeSourceDocument(
  ctx: Ctx, user: User | null, entityId: string, year: number, kind: DocKind, filename: string, buf: Buffer, mime = 'application/octet-stream',
): Promise<SourceDoc> {
  if (!ctx.db.prepare('SELECT 1 FROM entities WHERE id = ?').get(entityId)) throw new UploadError('Unknown business unit / entity.')
  const detected = validateUpload(filename, buf, ctx.cfg.MAX_UPLOAD_MB * 1024 * 1024)
  const text = await extractText(buf, detected).catch(() => '')
  if (!text) throw new UploadError('No readable text was found in this file (scanned or empty document?).')
  const safe = sanitizeFilename(filename)
  const key = `documents/${year}/${entityId}/${kind}/${Date.now()}-${safe}`
  await ctx.storage.put(key, buf, mime)
  const info = ctx.db
    .prepare('INSERT INTO source_documents (entity_id, year, kind, original_name, storage_key, size, extracted_text, uploaded_by, uploaded_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(entityId, year, kind, safe, key, buf.length, text, user?.id ?? null, nowIso())
  audit(ctx.db, user ? actorOf(user) : { id: null, username: 'system' }, 'upload', null, { entityId, year, kind, file: safe, storageKey: key })
  return { id: Number(info.lastInsertRowid), entityId, year, kind, name: safe, storageKey: key, uploadedAt: nowIso(), text }
}

/** Marks every generated section reviewed (no manual ticking) and keeps a version. */
function autoReview(ctx: Ctx, user: User, baId: number) {
  ctx.db.prepare("UPDATE ba_sections SET reviewed = 1 WHERE ba_id = ? AND gen_status = 'done'").run(baId)
  ctx.db.prepare('UPDATE bas SET updated_at = ? WHERE id = ?').run(nowIso(), baId)
  audit(ctx.db, actorOf(user), 'review_toggle', baId, { auto: true, reason: 'generated from stored documents' })
  saveVersion(ctx, baId, 'auto review', user.id)
}

const inFlight = new Set<string>()

/**
 * Creates and generates the BA for an entity from its stored documents, then reviews it automatically.
 * Does nothing if the documents are not complete or a BA already exists. `done` resolves when generation has finished.
 */
export async function generateFromSource(ctx: Ctx, user: User, entityId: string, year: number): Promise<{ baId: number; done: Promise<void> } | null> {
  const k = `${entityId}/${year}`
  if (inFlight.has(k)) return null
  const docs = latestDocs(ctx, entityId, year)
  if (!isComplete(docs)) return null
  if (ctx.db.prepare('SELECT 1 FROM bas WHERE entity_id = ? AND year = ?').get(entityId, year)) return null
  inFlight.add(k)
  try {
    const baId = await createBa(ctx, user, entityId, year)
    const ins = ctx.db.prepare(
      `INSERT INTO ba_files (ba_id, category, original_name, safe_name, storage_key, mime, size, extracted_text, extracted_chars, status, uploaded_by, uploaded_at)
       VALUES (?,?,?,?,?,?,?,?,?, 'ingested', ?, ?)`,
    )
    for (const kind of DOC_KINDS) {
      const d = docs[kind]!
      ins.run(baId, kind, d.name, d.name, d.storageKey, 'application/octet-stream', d.text.length, d.text, d.text.length, user.id, nowIso())
    }
    const done = startGeneration(ctx, user, baId).then(() => autoReview(ctx, user, baId))
    void done.catch((e) => ctx.log.error({ err: e, baId }, 'generation from stored documents failed'))
    void done.finally(() => inFlight.delete(k))
    return { baId, done }
  } catch (e) {
    inFlight.delete(k)
    throw e
  }
}

/** What the auditor sees: Created (generated, untouched), In review (an auditor has worked on it), Finalised, or Error. */
export type DisplayStatus = 'created' | 'in_review' | 'finalised' | 'error'

export interface OverviewRow {
  entityId: string
  name: string
  department: string | null
  docs: Record<DocKind, { name: string; uploadedAt: string; storageKey: string } | null>
  missing: DocKind[]
  displayStatus: DisplayStatus
  /** why the row is in Error (missing documents, failed sections) */
  reason: string | null
  generating: boolean
  ba: {
    id: number; status: string; refNumber: string | null; owner: string; updatedAt: string; modifiedBy: string | null
    sectionsDone: number; sectionsFailed: number; total: number; highestPriority: string | null; canEdit: boolean; canDelete: boolean
  } | null
}

/** Everything the BA Generation page needs for one year. Complete entities that have no BA yet are generated here (self-healing). */
export async function overview(ctx: Ctx, user: User, year: number) {
  const { db } = ctx
  const currentYear = ctx.cfg.ASSESSMENT_YEAR ?? new Date().getFullYear()
  const rating = getRatingConfig(db)
  const entities = db.prepare('SELECT id, name, department FROM entities ORDER BY name').all() as { id: string; name: string; department: string | null }[]
  const rows: OverviewRow[] = []
  for (const e of entities) {
    const docs = latestDocs(ctx, e.id, year)
    let ba = db.prepare('SELECT * FROM bas WHERE entity_id = ? AND year = ?').get(e.id, year) as BaRow | undefined
    if (!ba && year === currentYear && isComplete(docs)) {
      await generateFromSource(ctx, user, e.id, year).catch(() => null)
      ba = db.prepare('SELECT * FROM bas WHERE entity_id = ? AND year = ?').get(e.id, year) as BaRow | undefined
    }
    const missing = DOC_KINDS.filter((k) => !docs[k])
    // Other years only list functions that have a BA or at least one stored document; the current year lists every function.
    if (!ba && missing.length && year !== currentYear && missing.length === DOC_KINDS.length) continue
    let info: OverviewRow['ba'] = null
    if (ba) {
      const secs = db.prepare('SELECT gen_status, priority FROM ba_sections WHERE ba_id = ?').all(ba.id) as { gen_status: string; priority: string | null }[]
      const highest = secs.map((s) => s.priority).filter(Boolean).sort((a, b) => rating.priorities.indexOf(b!) - rating.priorities.indexOf(a!))[0] ?? null
      const owner = db.prepare('SELECT display_name FROM users WHERE id = ?').get(ba.owner_id) as { display_name: string }
      // "Modified by" comes from the audit trail: the user behind the most recent change to this BA.
      const last = db
        .prepare(
          `SELECT COALESCE(u.display_name, a.username) AS name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
           WHERE a.ba_id = ? AND a.action IN ('ba_create','upload','generate','regenerate','edit','review_toggle','finalise','reopen') ORDER BY a.id DESC LIMIT 1`,
        )
        .get(ba.id) as { name: string | null } | undefined
      info = {
        id: ba.id, status: ba.status, refNumber: ba.ref_number, owner: owner.display_name, updatedAt: ba.updated_at, modifiedBy: last?.name ?? owner.display_name,
        sectionsDone: secs.filter((s) => s.gen_status === 'done').length, sectionsFailed: secs.filter((s) => s.gen_status === 'error').length, total: secs.length,
        highestPriority: highest, canEdit: canEdit(user, ba), canDelete: canDelete(user, ba),
      }
    }
    const generating = !!ba && (ba.generation_state === 'running' || (info!.sectionsDone + info!.sectionsFailed < info!.total && ba.status === 'draft'))
    let displayStatus: DisplayStatus
    let reason: string | null = null
    if (!ba) {
      displayStatus = 'error'
      reason = `${missing.map(kindLabel).join(' and ')} missing, so the BA could not be generated`
    } else if (info!.sectionsFailed > 0 && ba.status !== 'final') {
      displayStatus = 'error'
      reason = `${info!.sectionsFailed} section${info!.sectionsFailed === 1 ? '' : 's'} failed to generate`
    } else {
      displayStatus = ba.status === 'final' ? 'finalised' : ba.status === 'in_review' ? 'in_review' : 'created'
    }
    rows.push({
      entityId: e.id, name: e.name, department: e.department,
      docs: Object.fromEntries(DOC_KINDS.map((k) => [k, docs[k] ? { name: docs[k]!.name, uploadedAt: docs[k]!.uploadedAt, storageKey: docs[k]!.storageKey } : null])) as OverviewRow['docs'],
      missing, displayStatus, reason, generating, ba: info,
    })
  }
  return { year, currentYear, priorities: rating.priorities, rows }
}
