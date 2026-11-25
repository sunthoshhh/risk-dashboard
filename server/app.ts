import fs from 'node:fs'
import path from 'node:path'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { ZodError, z } from 'zod'
import { audit } from './audit.js'
import {
  LocalAuthProvider, createSession, createUser, destroySession, destroyUserSessions, getUser, setPassword,
  userFromSession, validatePasswordStrength, verifyUserPassword, type AuthProvider, type User,
} from './auth/auth.js'
import {
  ExportError, HttpError, actorOf, baDto, canDelete, createBa, deleteBa, finaliseBa, getBaRow, patchSection, recoverInterruptedJobs,
  reopenBa, saveVersion, startGeneration, canEdit, type Snapshot, type SectionPatch,
} from './bas.js'
import { loadConfig, type Config } from './config.js'
import { classifyFilename } from './documentMatch.js'
import type { Ctx } from './context.js'
import { json, nowIso, openDb, type Db } from './db.js'
import { SUBCATEGORIES, type FileCategory } from './domain.js'
import { renderDocx } from './exports/docx.js'
import { renderXlsx } from './exports/xlsx.js'
import { buildRatingsCsv } from './extract/csv.js'
import { UploadError, extractText, sanitizeFilename, validateUpload } from './extract/extract.js'
import { createLlmClient, type LlmClient } from './llm/client.js'
import { buildPriorProviders, refreshPrior } from './priors/priors.js'
import { seedDemo } from './demo/seedDemo.js'
import { seedAdmin, seedEntities } from './seed.js'
import { generateFromSource, overview, storeSourceDocument, type DocKind } from './sourceDocs.js'
import {
  getDefinitions, getRatingConfig, getReferenceFormat, setDefinitions, setRatingConfig, setReferenceFormat,
} from './settings.js'
import { createStorage, type StorageProvider } from './storage/storage.js'

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null
  }
}

const COOKIE = 'ba_session'

export interface BuildOptions {
  cfg?: Config
  llm?: LlmClient
  storage?: StorageProvider
  db?: Db
  auth?: (db: Db) => AuthProvider
  logger?: boolean
}

export async function buildApp(opts: BuildOptions = {}): Promise<{ app: FastifyInstance; ctx: Ctx }> {
  const cfg = opts.cfg ?? loadConfig()
  const app = Fastify({ logger: opts.logger ?? cfg.APP_ENV !== 'test', bodyLimit: 2 * 1024 * 1024 })
  const db = opts.db ?? openDb(cfg.dbPath)
  const storage = opts.storage ?? (await createStorage(cfg))
  const llm = opts.llm ?? createLlmClient(cfg)
  const ctx: Ctx = { cfg, db, storage, llm, priors: buildPriorProviders(db, llm, cfg.MAX_CONTEXT_CHARS), log: app.log }
  // AUTH SEAM: swap LocalAuthProvider for an SSO-backed provider here (see server/auth/auth.ts).
  const authProvider = (opts.auth ?? ((d: Db) => new LocalAuthProvider(d)))(db)

  seedEntities(db)
  await seedAdmin(db, cfg, app.log)
  recoverInterruptedJobs(db)
  if (cfg.demoData) await seedDemo(ctx).catch((e) => app.log.error({ err: e }, 'demo data could not be created'))

  await app.register(cookie)
  await app.register(multipart, { limits: { fileSize: cfg.MAX_UPLOAD_MB * 1024 * 1024, files: 300 } })

  // ---- Auth hook ----------------------------------------------------------------------------------------------
  app.decorateRequest('user', null)
  app.addHook('onRequest', async (req) => {
    req.user = userFromSession(db, req.cookies[COOKIE])
  })
  const OPEN = new Set(['/api/health', '/api/auth/login', '/api/auth/me'])
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return
    const p = req.url.split('?')[0]
    // CSRF defence in depth (cookie is SameSite=Lax): state-changing calls must carry a custom header a cross-site form cannot set.
    if (req.method !== 'GET' && req.method !== 'HEAD' && p !== '/api/auth/login' && req.headers['x-requested-with'] !== 'ba-app') {
      return reply.code(403).send({ error: 'Missing request header.' })
    }
    if (OPEN.has(p)) return
    if (p === '/api/extract/ba-ratings.csv' && cfg.EXTRACT_API_KEY && req.headers['x-api-key'] === cfg.EXTRACT_API_KEY) return
    if (!req.user) return reply.code(401).send({ error: 'Please sign in.' })
    if (req.user.mustChangePassword && p !== '/api/auth/change-password' && p !== '/api/auth/logout') {
      return reply.code(403).send({ error: 'You must change your password first.', code: 'MUST_CHANGE_PASSWORD' })
    }
  })

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message, code: err.code })
    if (err instanceof ZodError) return reply.code(400).send({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`.replace(/^: /, '')).join('; ') })
    if (err instanceof UploadError) return reply.code(400).send({ error: err.message })
    if (err instanceof ExportError) return reply.code(500).send({ error: err.message, code: 'EXPORT_FAILED' })
    if (err.code === 'FST_REQ_FILE_TOO_LARGE') return reply.code(413).send({ error: `The file is larger than the ${cfg.MAX_UPLOAD_MB} MB limit.` })
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message })
    req.log.error({ err }, 'unhandled error')
    return reply.code(500).send({ error: 'Something went wrong. Please try again; if it keeps happening contact support.' })
  })

  const me = (req: FastifyRequest): User => {
    if (!req.user) throw new HttpError(401, 'Please sign in.')
    return req.user
  }
  const adminOnly = (req: FastifyRequest): User => {
    const u = me(req)
    if (u.role !== 'admin') throw new HttpError(403, 'Admin access required.', 'FORBIDDEN')
    return u
  }
  const idParam = (req: FastifyRequest) => {
    const id = Number((req.params as { id: string }).id)
    if (!Number.isInteger(id)) throw new HttpError(404, 'Not found')
    return id
  }
  const setCookie = (reply: FastifyReply, token: string, expires: Date) =>
    reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: cfg.COOKIE_SECURE, path: '/', expires })

  // ---- Auth ---------------------------------------------------------------------------------------------------
  const failures = new Map<string, { n: number; until: number }>()
  app.post('/api/auth/login', async (req, reply) => {
    const body = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200) }).parse(req.body)
    const key = `${req.ip}|${body.username.toLowerCase()}`
    const f = failures.get(key)
    if (f && f.n >= 5 && f.until > Date.now()) return reply.code(429).send({ error: 'Too many failed attempts. Try again in a few minutes.' })
    const user = await authProvider.authenticate(body.username, body.password)
    if (!user) {
      failures.set(key, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 15 * 60_000 })
      audit(db, { id: null, username: body.username }, 'login_failed', null)
      return reply.code(401).send({ error: 'Incorrect username or password.' })
    }
    failures.delete(key)
    const { token, expiresAt } = createSession(db, user.id, cfg.SESSION_TTL_HOURS)
    setCookie(reply, token, expiresAt)
    audit(db, actorOf(user), 'login', null)
    return { user }
  })

  app.get('/api/auth/me', async (req, reply) => (req.user ? { user: req.user } : reply.code(401).send({ error: 'Not signed in.' })))

  app.post('/api/auth/logout', async (req, reply) => {
    const u = me(req)
    const token = req.cookies[COOKIE]
    if (token) destroySession(db, token)
    reply.clearCookie(COOKIE, { path: '/' })
    audit(db, actorOf(u), 'logout', null)
    return { ok: true }
  })

  app.post('/api/auth/change-password', async (req) => {
    const u = me(req)
    const body = z.object({ currentPassword: z.string(), newPassword: z.string() }).parse(req.body)
    if (!(await verifyUserPassword(db, u.id, body.currentPassword))) throw new HttpError(400, 'Current password is incorrect.')
    const weak = validatePasswordStrength(body.newPassword)
    if (weak) throw new HttpError(400, weak)
    if (body.newPassword === body.currentPassword) throw new HttpError(400, 'Choose a different password from the current one.')
    await setPassword(db, u.id, body.newPassword, false)
    audit(db, actorOf(u), 'password_change', null)
    return { ok: true, user: getUser(db, u.id) }
  })

  // ---- Config / meta ---------------------------------------------------------------------------------------------
  app.get('/api/health', async () => ({ ok: true }))
  app.get('/api/config', async () => ({ tableauEmbedUrl: cfg.TABLEAU_EMBED_URL || null, llmMode: cfg.LLM_MODE, maxUploadMb: cfg.MAX_UPLOAD_MB }))
  app.get('/api/meta', async () => ({
    subcategories: SUBCATEGORIES,
    entities: db.prepare('SELECT id, name, department FROM entities ORDER BY name').all(),
    rating: getRatingConfig(db),
  }))

  // ---- BAs ---------------------------------------------------------------------------------------------------------
  app.post('/api/bas', async (req) => {
    const u = me(req)
    const body = z.object({ entityId: z.string(), year: z.number().int() }).parse(req.body)
    return { id: await createBa(ctx, u, body.entityId, body.year) }
  })

  app.get('/api/bas', async (req) => {
    me(req)
    const q = z
      .object({ q: z.string().optional(), entityId: z.string().optional(), year: z.coerce.number().optional(), status: z.string().optional(), subcategory: z.string().optional(), priority: z.string().optional() })
      .parse(req.query)
    const where: string[] = []
    const args: (string | number)[] = []
    if (q.entityId) { where.push('b.entity_id = ?'); args.push(q.entityId) }
    if (q.year) { where.push('b.year = ?'); args.push(q.year) }
    if (q.status) { where.push('b.status = ?'); args.push(q.status) }
    if (q.q) {
      where.push('(e.name LIKE ? OR b.ref_number LIKE ? OR u.display_name LIKE ?)')
      args.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`)
    }
    if (q.priority) {
      where.push('EXISTS (SELECT 1 FROM ba_sections s WHERE s.ba_id = b.id AND s.priority = ?' + (q.subcategory ? ' AND s.subcategory = ?' : '') + ')')
      args.push(q.priority)
      if (q.subcategory) args.push(q.subcategory)
    }
    const rows = db
      .prepare(
        `SELECT b.id, b.entity_id, e.name AS entity_name, b.year, b.status, b.ref_number, u.display_name AS owner, b.owner_id, b.updated_at
         FROM bas b JOIN entities e ON e.id = b.entity_id JOIN users u ON u.id = b.owner_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.updated_at DESC LIMIT 500`,
      )
      .all(...args) as { id: number; owner_id: number }[]
    const pr = db.prepare('SELECT subcategory, priority FROM ba_sections WHERE ba_id = ?')
    const user = me(req)
    return {
      items: rows.map((r) => ({
        ...r,
        canEdit: canEdit(user, { owner_id: r.owner_id, status: (r as unknown as { status: 'draft' | 'in_review' | 'final' }).status }),
        canDelete: canDelete(user, { owner_id: r.owner_id, status: (r as unknown as { status: 'draft' | 'in_review' | 'final' }).status }),
        priorities: Object.fromEntries((pr.all(r.id) as { subcategory: string; priority: string | null }[]).map((s) => [s.subcategory, s.priority])),
      })),
    }
  })

  // ---- BA Generation page: BAs are generated automatically from the stored DSA + audit findings -------------------------------
  const yearOf = (v: unknown) => z.coerce.number().int().min(2000).max(2100).parse(v)
  app.get('/api/ba-overview', async (req) => overview(ctx, me(req), yearOf((req.query as { year?: string }).year)))

  /** Uploading a missing DSA / audit findings file: stored in object storage, and the BA is generated once both exist. */
  app.post('/api/entities/:entityId/documents', async (req) => {
    const u = me(req)
    const { entityId } = req.params as { entityId: string }
    const q = z.object({ year: z.coerce.number().int().min(2000).max(2100), kind: z.enum(['dsa', 'findings']) }).parse(req.query)
    const part = await req.file()
    if (!part) throw new HttpError(400, 'No file uploaded.')
    let buf: Buffer
    try {
      buf = await part.toBuffer()
    } catch (e) {
      if ((e as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE') throw new UploadError(`The file is larger than the ${cfg.MAX_UPLOAD_MB} MB limit.`)
      throw e
    }
    const doc = await storeSourceDocument(ctx, u, entityId, q.year, q.kind as DocKind, part.filename, buf, part.mimetype)
    const started = await generateFromSource(ctx, u, entityId, q.year)
    return { stored: { kind: doc.kind, name: doc.name, storageKey: doc.storageKey }, generating: !!started, baId: started?.baId ?? null }
  })

  /**
   * Mass document upload: many files at once. Each file is matched to a function and a document type by its file name,
   * stored under documents/<year>/<function>/<dsa|findings>/, and any function that now has both documents gets its BA generated.
   */
  app.post('/api/documents/bulk', async (req) => {
    const u = me(req)
    const year = yearOf((req.query as { year?: string }).year)
    const entities = db.prepare('SELECT id, name FROM entities').all() as { id: string; name: string }[]
    type R = { file: string; kind: DocKind | null; entityId: string | null; entityName: string | null; status: 'stored' | 'unmatched' | 'skipped' | 'failed'; reason: string | null; storageKey: string | null }
    const results: R[] = []
    const touched = new Set<string>()
    for await (const part of req.files()) {
      const m = classifyFilename(part.filename, entities)
      const base: R = { file: part.filename, kind: m.kind, entityId: m.entity?.id ?? null, entityName: m.entity?.name ?? null, status: 'unmatched', reason: m.reason, storageKey: null }
      try {
        const buf = await part.toBuffer()
        if (m.reason || !m.kind || !m.entity) { results.push(base); continue }
        if (m.fileYear && m.fileYear !== year) {
          results.push({ ...base, status: 'skipped', reason: `The file name says ${m.fileYear} but you are uploading for ${year}.` })
          continue
        }
        const doc = await storeSourceDocument(ctx, u, m.entity.id, year, m.kind, part.filename, buf, part.mimetype)
        touched.add(m.entity.id)
        results.push({ ...base, status: 'stored', reason: null, storageKey: doc.storageKey })
      } catch (e) {
        const tooBig = (e as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE'
        if (!(e instanceof UploadError) && !tooBig) req.log.error({ err: e }, 'bulk upload failed')
        results.push({ ...base, status: 'failed', reason: e instanceof UploadError ? e.message : tooBig ? `The file is larger than the ${cfg.MAX_UPLOAD_MB} MB limit.` : 'The file could not be saved.' })
      }
    }
    let generating = 0
    for (const entityId of touched) if (await generateFromSource(ctx, u, entityId, year)) generating++
    return { year, results, stored: results.filter((r) => r.status === 'stored').length, generating }
  })

  app.get('/api/bas/:id', async (req) => baDto(ctx, me(req), idParam(req)))

  app.delete('/api/bas/:id', async (req) => {
    deleteBa(ctx, me(req), idParam(req))
    return { ok: true }
  })

  app.patch('/api/bas/:id/sections/:key', async (req) => {
    const u = me(req)
    const { key } = req.params as { key: string }
    const body = z
      .object({
        example_scenario: z.string().optional(), description: z.string().optional(),
        existing_controls: z.string().optional(), rationale: z.string().optional(),
        impact: z.number().int().optional(), likelihood: z.number().int().optional(),
        priority: z.string().nullable().optional(), reviewed: z.boolean().optional(),
      })
      .strict()
      .parse(req.body) as SectionPatch
    const id = idParam(req)
    const savedAt = patchSection(ctx, u, id, key, body, true)
    return { savedAt, section: baDto(ctx, u, id).sections.find((s) => s.subcategory === key) }
  })

  /** Explicit "Save draft": same data as autosave, but also keeps a restorable version. */
  app.post('/api/bas/:id/save-draft', async (req) => {
    const u = me(req)
    const id = idParam(req)
    const ba = getBaRow(db, id)
    if (!canEdit(u, ba)) throw new HttpError(403, 'You cannot edit this BA.', 'FORBIDDEN')
    const version = saveVersion(ctx, id, 'save draft', u.id)
    db.prepare("UPDATE bas SET last_autosave_at = ?, status = CASE WHEN status = 'draft' THEN 'in_review' ELSE status END WHERE id = ?").run(nowIso(), id)
    return { version, savedAt: nowIso() }
  })

  app.post('/api/bas/:id/generate', async (req) => {
    void startGeneration(ctx, me(req), idParam(req))
    return { started: true }
  })

  app.post('/api/bas/:id/sections/:key/regenerate', async (req) => {
    const { key } = req.params as { key: string }
    const body = z.object({ force: z.boolean().optional() }).parse(req.body ?? {})
    void startGeneration(ctx, me(req), idParam(req), [key], body.force)
    return { started: true }
  })

  app.post('/api/bas/:id/finalise', async (req) => {
    const body = z.object({ confirm: z.boolean() }).parse(req.body)
    return finaliseBa(ctx, me(req), idParam(req), body.confirm)
  })

  app.post('/api/bas/:id/reopen', async (req) => {
    await reopenBa(ctx, me(req), idParam(req))
    return { ok: true }
  })

  app.get('/api/bas/:id/versions', async (req) => {
    me(req)
    return {
      items: db
        .prepare('SELECT v.version_no, v.reason, v.created_at, u.display_name AS by FROM ba_versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.ba_id = ? ORDER BY v.version_no DESC')
        .all(idParam(req)),
    }
  })

  app.get('/api/bas/:id/audit', async (req) => {
    adminOnly(req)
    return { items: db.prepare('SELECT ts, username, action, detail_json FROM audit_log WHERE ba_id = ? ORDER BY id DESC LIMIT 500').all(idParam(req)) }
  })

  // ---- Uploads ---------------------------------------------------------------------------------------------------
  app.post('/api/bas/:id/files', async (req) => {
    const u = me(req)
    const id = idParam(req)
    const ba = getBaRow(db, id)
    if (ba.status === 'final') throw new HttpError(409, 'This BA is final and locked.', 'LOCKED')
    if (!canEdit(u, ba)) throw new HttpError(403, 'You cannot edit this BA.', 'FORBIDDEN')
    const category = z.enum(['dsa', 'findings', 'prior']).parse((req.query as { category?: string }).category) as FileCategory
    const results: { name: string; status: 'ingested' | 'failed'; error?: string }[] = []
    for await (const part of req.files()) {
      const original = part.filename
      try {
        const buf = await part.toBuffer()
        if (part.file.truncated) throw new UploadError(`The file is larger than the ${cfg.MAX_UPLOAD_MB} MB limit.`)
        const kind = validateUpload(original, buf, cfg.MAX_UPLOAD_MB * 1024 * 1024)
        const safe = sanitizeFilename(original)
        const key = `uploads/${id}/${Date.now()}-${safe}`
        await storage.put(key, buf, part.mimetype)
        let text = ''
        let status: 'ingested' | 'failed' = 'ingested'
        let error: string | null = null
        try {
          text = await extractText(buf, kind)
          if (!text) throw new Error('No readable text found (scanned or empty document?)')
        } catch (e) {
          status = 'failed'
          error = `Could not read this file: ${e instanceof Error ? e.message : 'unknown error'}`
        }
        db.prepare(
          `INSERT INTO ba_files (ba_id, category, original_name, safe_name, storage_key, mime, size, extracted_text, extracted_chars, status, error, uploaded_by, uploaded_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(id, category, safe, safe, key, part.mimetype, buf.length, text, text.length, status, error, u.id, nowIso())
        results.push({ name: safe, status, error: error ?? undefined })
        audit(db, actorOf(u), 'upload', id, { category, file: safe, status })
      } catch (e) {
        const tooBig = (e as { code?: string }).code === 'FST_REQ_FILE_TOO_LARGE'
        if (!(e instanceof UploadError) && !tooBig) req.log.error({ err: e }, 'upload failed')
        results.push({
          name: sanitizeFilename(original), status: 'failed',
          error: e instanceof UploadError ? e.message : tooBig ? `The file is larger than the ${cfg.MAX_UPLOAD_MB} MB limit.` : 'The file could not be saved.',
        })
      }
    }
    if (category === 'prior') await refreshPrior(db, ctx.priors, { entityId: ba.entity_id, year: ba.year, baId: id })
    db.prepare('UPDATE bas SET updated_at = ? WHERE id = ?').run(nowIso(), id)
    return { results }
  })

  app.delete('/api/bas/:id/files/:fileId', async (req) => {
    const u = me(req)
    const id = idParam(req)
    const ba = getBaRow(db, id)
    if (!canEdit(u, ba)) throw new HttpError(403, 'You cannot edit this BA.', 'FORBIDDEN')
    const fileId = Number((req.params as { fileId: string }).fileId)
    const f = db.prepare('SELECT category FROM ba_files WHERE id = ? AND ba_id = ?').get(fileId, id) as { category: string } | undefined
    if (!f) throw new HttpError(404, 'File not found')
    // The stored object is kept (audit trail); only the BA's reference to it is removed.
    db.prepare('DELETE FROM ba_files WHERE id = ?').run(fileId)
    if (f.category === 'prior') await refreshPrior(db, ctx.priors, { entityId: ba.entity_id, year: ba.year, baId: id })
    return { ok: true }
  })

  app.post('/api/bas/:id/prior/refresh', async (req) => {
    const u = me(req)
    const id = idParam(req)
    const ba = getBaRow(db, id)
    if (!canEdit(u, ba)) throw new HttpError(403, 'You cannot edit this BA.', 'FORBIDDEN')
    const p = await refreshPrior(db, ctx.priors, { entityId: ba.entity_id, year: ba.year, baId: id })
    return { found: !!p }
  })

  // ---- Downloads ---------------------------------------------------------------------------------------------------
  app.get('/api/bas/:id/export', async (req, reply) => {
    const u = me(req)
    const id = idParam(req)
    const q = z.object({ format: z.enum(['docx', 'xlsx']), version: z.coerce.number().int().optional() }).parse(req.query)
    const ba = getBaRow(db, id)
    let buf: Buffer
    let snap: Snapshot
    if (q.version) {
      const v = db.prepare('SELECT snapshot_json FROM ba_versions WHERE ba_id = ? AND version_no = ?').get(id, q.version) as { snapshot_json: string } | undefined
      if (!v) throw new HttpError(404, 'Version not found')
      snap = json<Snapshot>(v.snapshot_json, null as never)
      buf = q.format === 'docx' ? await renderDocx(ctx, snap) : await renderXlsx(snap)
    } else if (ba.status === 'final') {
      const ex = db.prepare('SELECT storage_key FROM ba_exports WHERE ba_id = ? AND kind = ? ORDER BY id DESC LIMIT 1').get(id, q.format) as { storage_key: string } | undefined
      if (!ex) throw new HttpError(404, 'Export not found')
      buf = await storage.get(ex.storage_key)
      snap = { ba: { entity: '', year: ba.year, refNumber: ba.ref_number } } as Snapshot
    } else {
      // Drafts are rendered on demand and watermarked DRAFT.
      const { buildSnapshot } = await import('./bas.js')
      snap = buildSnapshot(ctx, id)
      buf = q.format === 'docx' ? await renderDocx(ctx, snap) : await renderXlsx(snap)
    }
    const entity = (db.prepare('SELECT name FROM entities WHERE id = ?').get(ba.entity_id) as { name: string }).name
    const isFinalOutput = q.version ? snap.ba.status === 'final' : ba.status === 'final'
    const base = [ba.ref_number ?? 'BA', ba.year, entity, isFinalOutput ? '' : 'DRAFT'].filter(Boolean).join('_').replace(/[^\w.-]+/g, '_')
    audit(db, actorOf(u), 'download', id, { format: q.format, version: q.version ?? null })
    reply
      .header('content-type', q.format === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('content-disposition', `attachment; filename="${base}.${q.format}"`)
    return reply.send(buf)
  })

  // ---- Dashboard extract -------------------------------------------------------------------------------------------
  app.get('/api/extract/ba-ratings.csv', async (req, reply) => {
    const all = (req.query as { status?: string }).status === 'all'
    reply.header('content-type', 'text/csv; charset=utf-8')
    return buildRatingsCsv(ctx, { includeDrafts: all })
  })

  // ---- Admin: settings, templates, users ---------------------------------------------------------------------------
  app.get('/api/settings', async (req) => {
    adminOnly(req)
    return {
      rating: getRatingConfig(db),
      definitions: getDefinitions(db),
      referenceFormat: getReferenceFormat(db),
      templates: db.prepare('SELECT id, kind, name, active, created_at FROM templates ORDER BY id DESC').all(),
      subcategories: SUBCATEGORIES,
    }
  })
  app.put('/api/settings/rating', async (req) => {
    const u = adminOnly(req)
    const v = setRatingConfig(db, req.body, u.username)
    audit(db, actorOf(u), 'settings_change', null, { what: 'rating_config' })
    return v
  })
  app.put('/api/settings/definitions', async (req) => {
    const u = adminOnly(req)
    const v = setDefinitions(db, req.body, u.username)
    audit(db, actorOf(u), 'settings_change', null, { what: 'definitions' })
    return v
  })
  app.put('/api/settings/reference-format', async (req) => {
    const u = adminOnly(req)
    const f = setReferenceFormat(db, (req.body as { format?: string })?.format, u.username)
    audit(db, actorOf(u), 'settings_change', null, { what: 'reference_format', format: f })
    return { format: f }
  })
  app.post('/api/settings/templates', async (req) => {
    const u = adminOnly(req)
    const part = await req.file()
    if (!part) throw new HttpError(400, 'No file uploaded.')
    const buf = await part.toBuffer()
    if (!part.filename.toLowerCase().endsWith('.docx')) throw new HttpError(400, 'The company template must be a Word (.docx) file.')
    validateUpload(part.filename, buf, cfg.MAX_UPLOAD_MB * 1024 * 1024)
    // Dry run: the template must render with sample data before it can be activated.
    const sample = { ba: { id: 0, entity: 'Sample', entityId: 's', year: 2026, status: 'draft', refNumber: null, owner: 'Sample', finalisedAt: null, finalisedBy: null }, rating: getRatingConfig(db), prior: null, sections: [], takenAt: nowIso() } as unknown as Snapshot
    const key = `templates/${Date.now()}-${sanitizeFilename(part.filename)}`
    await storage.put(key, buf)
    const tmpId = db.prepare('INSERT INTO templates (kind, name, storage_key, active, uploaded_by, created_at) VALUES (?,?,?,0,?,?)')
      .run('word', sanitizeFilename(part.filename), key, u.id, nowIso()).lastInsertRowid
    try {
      db.prepare('UPDATE templates SET active = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE kind = ?').run(tmpId, 'word')
      await renderDocx(ctx, sample)
    } catch (e) {
      const prev = db.prepare("SELECT id FROM templates WHERE kind='word' AND id <> ? ORDER BY id DESC LIMIT 1").get(tmpId) as { id: number } | undefined
      db.prepare('DELETE FROM templates WHERE id = ?').run(tmpId)
      if (prev) db.prepare('UPDATE templates SET active = 1 WHERE id = ?').run(prev.id)
      throw new HttpError(400, `This template could not be used: ${e instanceof Error ? e.message.slice(0, 200) : 'invalid tags'}. See docs/TEMPLATES.md.`)
    }
    audit(db, actorOf(u), 'settings_change', null, { what: 'word_template', file: part.filename })
    return { ok: true }
  })
  app.delete('/api/settings/templates/active', async (req) => {
    const u = adminOnly(req)
    db.prepare("UPDATE templates SET active = 0 WHERE kind = 'word'").run()
    audit(db, actorOf(u), 'settings_change', null, { what: 'word_template_reset_to_default' })
    return { ok: true }
  })

  app.get('/api/users', async (req) => {
    adminOnly(req)
    return { items: db.prepare('SELECT id, username, display_name AS displayName, role, active, must_change_password AS mustChangePassword FROM users ORDER BY username').all() }
  })
  app.post('/api/users', async (req) => {
    const admin = adminOnly(req)
    const body = z.object({ username: z.string().min(3).max(60).regex(/^[\w.@-]+$/), displayName: z.string().min(1).max(100), role: z.enum(['admin', 'auditor']), password: z.string() }).parse(req.body)
    const weak = validatePasswordStrength(body.password)
    if (weak) throw new HttpError(400, weak)
    try {
      const user = await createUser(db, { ...body, mustChangePassword: true })
      audit(db, actorOf(admin), 'user_create', null, { username: body.username, role: body.role })
      return user
    } catch {
      throw new HttpError(409, 'That username already exists.')
    }
  })
  app.patch('/api/users/:id', async (req) => {
    const admin = adminOnly(req)
    const id = idParam(req)
    const body = z.object({ role: z.enum(['admin', 'auditor']).optional(), active: z.boolean().optional(), newPassword: z.string().optional() }).parse(req.body)
    if (id === admin.id && (body.active === false || (body.role && body.role !== 'admin'))) throw new HttpError(400, 'You cannot deactivate or demote your own account.')
    if (!getUser(db, id)) throw new HttpError(404, 'User not found')
    if (body.role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(body.role, id)
    if (body.active !== undefined) {
      db.prepare('UPDATE users SET active = ? WHERE id = ?').run(body.active ? 1 : 0, id)
      if (!body.active) destroyUserSessions(db, id)
    }
    if (body.newPassword) {
      const weak = validatePasswordStrength(body.newPassword)
      if (weak) throw new HttpError(400, weak)
      await setPassword(db, id, body.newPassword, true) // admin-set passwords are temporary
      destroyUserSessions(db, id)
    }
    audit(db, actorOf(admin), 'user_update', null, { userId: id, role: body.role, active: body.active, passwordReset: !!body.newPassword })
    return getUser(db, id)
  })
  app.post('/api/entities', async (req) => {
    const u = adminOnly(req)
    const body = z.object({ name: z.string().min(2).max(200), department: z.string().max(200).optional() }).parse(req.body)
    const id = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
    try {
      db.prepare('INSERT INTO entities (id, name, department) VALUES (?,?,?)').run(id, body.name, body.department ?? null)
    } catch {
      throw new HttpError(409, 'That entity already exists.')
    }
    audit(db, actorOf(u), 'settings_change', null, { what: 'entity_added', id })
    return { id }
  })

  // ---- Static front end (production) -------------------------------------------------------------------------------
  const webDir = path.resolve(process.cwd(), 'dist')
  if (fs.existsSync(webDir)) {
    await app.register(fastifyStatic, { root: webDir, index: false, wildcard: false })
    // Every page request without a session goes to the login page; with one, the single-page app is served.
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'Not found' })
      const p = req.url.split('?')[0]
      if (!req.user && p !== '/login') return reply.redirect('/login')
      return reply.type('text/html').send(fs.readFileSync(path.join(webDir, 'index.html')))
    })
  }

  return { app, ctx }
}
