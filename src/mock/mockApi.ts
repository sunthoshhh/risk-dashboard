// Browser-only stand-in for the server, used when the app is built with VITE_MOCK=true (e.g. the Vercel demo).
// Everything lives in memory and is reset on page reload. No network calls, no LLM, nothing is stored on a server.
import { DEMO_CONTENT } from '../../server/demo/demoContent'
import { classifyFilename } from '../../server/documentMatch'
import { DEFAULT_DEFINITIONS, DEFAULT_RATING_CONFIG, DEFAULT_REFERENCE_FORMAT, SUBCATEGORIES } from '../../server/domain'
import { ApiError, type Ba, type BaFile, type BaStatus, type BulkResult, type DocKind, type Overview, type OverviewRow, type Me, type RatingConfig, type Section } from '../lib/api'

export const MOCK = import.meta.env.VITE_MOCK === 'true'

const ENTITIES = [
  ['accounts-payable', 'Accounts Payable', 'Finance Department'],
  ['custody-facilities', 'Custody & Other Facilities to Central Banks & International FIs', 'Banking Department'],
  ['tax-reporting', 'Tax Reporting', 'Finance Department'],
  ['finance-services', 'Finance Services', 'Finance Department'],
  ['treasury-operations', 'Treasury Operations', 'Treasury Department'],
  ['procurement', 'Procurement', 'Corporate Services'],
  ['payroll', 'Payroll', 'Human Resources'],
  ['budgetary-control', 'Budgetary Control', 'Finance Department'],
  ['accounts-receivable', 'Accounts Receivable', 'Finance Department'],
  ['agd-returns', 'Verification of AGD Returns', 'Finance Department'],
  ['reserves-management', 'Reserves Management', 'Treasury Department'],
  ['payment-systems', 'Payment Systems Oversight', 'Banking Department'],
  ['records-management', 'Records Management', 'Corporate Services'],
  ['facilities-management', 'Facilities Management', 'Corporate Services'],
  ['internal-communications', 'Internal Communications', 'Corporate Services'],
  ['staff-welfare', 'Staff Welfare Administration', 'Human Resources'],
  ['banking-supervision', 'Banking Supervision', 'Banking Department'],
  ['currency-management', 'Currency Management', 'Banking Department'],
  ['financial-stability', 'Financial Stability Review', 'Economics Department'],
  ['economic-research', 'Economic Research', 'Economics Department'],
  ['legal-services', 'Legal Services', 'Corporate Services'],
  ['it-operations', 'IT Operations', 'Technology Department'],
  ['it-security', 'Information Security Office', 'Technology Department'],
  ['risk-management', 'Enterprise Risk Management', 'Risk Department'],
  ['human-capital', 'Human Capital Planning', 'Human Resources'],
  ['corporate-planning', 'Corporate Planning', 'Corporate Services'],
  ['market-operations', 'Market Operations', 'Treasury Department'],
  ['internal-audit-support', 'Internal Audit Support', 'Audit Department'],
].map(([id, name, department]) => ({ id, name, department }))

const USERS: (Me & { password: string; active: boolean })[] = [
  { id: 1, username: 'admin', displayName: 'Sample Admin', role: 'admin', mustChangePassword: false, password: 'demo', active: true },
  { id: 2, username: 'priya.nair', displayName: 'Priya Nair', role: 'auditor', mustChangePassword: false, password: 'demo', active: true },
  { id: 3, username: 'daniel.tan', displayName: 'Daniel Tan', role: 'auditor', mustChangePassword: false, password: 'demo', active: true },
  { id: 4, username: 'aisha.rahman', displayName: 'Aisha Rahman', role: 'auditor', mustChangePassword: false, password: 'demo', active: true },
  { id: 5, username: 'marcus.lim', displayName: 'Marcus Lim', role: 'auditor', mustChangePassword: false, password: 'demo', active: true },
  { id: 6, username: 'sofia.chen', displayName: 'Sofia Chen', role: 'auditor', mustChangePassword: false, password: 'demo', active: true },
  { id: 7, username: 'rajesh.kumar', displayName: 'Rajesh Kumar', role: 'auditor', mustChangePassword: false, password: 'demo', active: true },
]

let rating: RatingConfig = structuredClone(DEFAULT_RATING_CONFIG) as RatingConfig
let definitions: Record<string, string> = { ...DEFAULT_DEFINITIONS }
let referenceFormat = DEFAULT_REFERENCE_FORMAT
let templates: { id: number; name: string; active: number; created_at: string }[] = []
const counters: Record<number, number> = {}

interface MBa {
  id: number
  entityId: string
  year: number
  status: BaStatus
  ownerId: number
  ref: string | null
  generationState: string
  createdAt: string
  updatedAt: string
  modifiedBy: string
  lastAutosaveAt: string | null
  finalisedAt: string | null
  finalisedBy: string | null
  sections: Section[]
  files: BaFile[]
  priorUpload: string | null
  versions: { version_no: number; reason: string; created_at: string; by: string | null }[]
}
const bas: MBa[] = []
let nextId = 1
let nextFileId = 1

const now = () => new Date().toISOString()
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
const nudge = (n: number) => [-1, 0, 0, 1][n % 4]
const entityName = (id: string) => ENTITIES.find((e) => e.id === id)?.name ?? id

export function derivePriority(impact: number | null, likelihood: number | null): string | null {
  if (impact == null || likelihood == null) return null
  const i = rating.impact.findIndex((s) => s.value === impact)
  const l = rating.likelihood.findIndex((s) => s.value === likelihood)
  return i < 0 || l < 0 ? null : (rating.matrix[i]?.[l] ?? null)
}

function newSection(key: string, name: string): Section {
  return {
    subcategory: key, name, definition: definitions[key] ?? '', exampleScenario: '', description: '', existingControls: '', impact: null, likelihood: null,
    priority: null, derivedPriority: null, priorityOverridden: false, rationale: '', provenance: {}, reviewed: false, genStatus: 'pending', genError: null,
    change: { direction: 'na', priorImpact: null, priorLikelihood: null, priorPriority: null, priorDescription: '', priorControls: '' },
  }
}

function fillSection(s: Section, ba: MBa) {
  const d = DEMO_CONTENT[s.subcategory]
  const name = entityName(ba.entityId)
  const h = hash(`${name}|${s.subcategory}|${ba.year}`)
  const clamp = (v: number) => Math.max(1, Math.min(5, v))
  s.exampleScenario = d.scenario
  s.description = d.description.replace(/\{e\}/g, name)
  s.existingControls = d.controls
  s.impact = clamp(d.impact + nudge(h >>> 2))
  s.likelihood = clamp(d.likelihood + nudge(h >>> 5))
  s.rationale = `${d.rationale} [${ba.files.find((f) => f.category === 'dsa')?.original_name ?? 'DSA'}]`
  s.priority = derivePriority(s.impact, s.likelihood)
  s.priorityOverridden = false
  s.provenance = { example_scenario: 'ai', description: 'ai', existing_controls: 'ai', impact: 'ai', likelihood: 'ai', priority: 'ai', rationale: 'ai', definition: 'ai' }
  s.reviewed = false
  s.genStatus = 'done'
  s.genError = null
}

function addFiles(ba: MBa) {
  for (const [category, name] of [['dsa', `DSA_${ba.year}.docx`], ['findings', `Audit_findings_${ba.year}.xlsx`]] as const) {
    ba.files.push({ id: nextFileId++, category, original_name: name, size: 18432, extracted_chars: 2400, status: 'ingested', error: null })
  }
}

function createBa(entityId: string, year: number, ownerId: number): MBa {
  const t = now()
  const ba: MBa = {
    id: nextId++, entityId, year, status: 'draft', ownerId, ref: null, generationState: 'idle', createdAt: t, updatedAt: t, modifiedBy: user(ownerId).displayName, lastAutosaveAt: null,
    finalisedAt: null, finalisedBy: null, sections: SUBCATEGORIES.map((s) => newSection(s.key, s.name)), files: [], priorUpload: null, versions: [],
  }
  bas.push(ba)
  return ba
}

const user = (id: number) => USERS.find((u) => u.id === id)!
const pushVersion = (ba: MBa, reason: string, by: string | null) => {
  ba.versions.unshift({ version_no: ba.versions.length + 1, reason, created_at: now(), by })
  if (by) {
    ba.modifiedBy = by
    ba.updatedAt = now()
  }
}

function generateNow(ba: MBa, keys?: string[]) {
  for (const s of ba.sections) if (!keys || keys.includes(s.subcategory)) fillSection(s, ba)
  if (ba.sections.every((s) => s.genStatus === 'done')) {
    ba.generationState = 'done'
  }
}

function finaliseNow(ba: MBa, byName: string) {
  if (!ba.ref) {
    counters[ba.year] = (counters[ba.year] ?? 0) + 1
    ba.ref = referenceFormat.replace(/\{year\}/g, String(ba.year)).replace(/\{seq(?::(\d+))?\}/g, (_m, n?: string) => String(counters[ba.year]).padStart(n ? Number(n) : 0, '0'))
  }
  ba.status = 'final'
  ba.finalisedAt = now()
  ba.finalisedBy = byName
  pushVersion(ba, 'finalise', byName)
}

// ---- Seed: the same sample BAs the real server creates in demo mode --------------------------------------------------
function seed() {
  const build = (ownerId: number, entityId: string, year: number, o: { generate: boolean; reviewed?: number; finalise?: boolean; edit?: boolean }) => {
    const ba = createBa(entityId, year, ownerId)
    addFiles(ba)
    if (!o.generate) return
    generateNow(ba)
    pushVersion(ba, 'generation', user(ownerId).displayName)
    if (o.edit) {
      const s = ba.sections.find((x) => x.subcategory === 'process-management')!
      s.description += ' Management confirmed two further manual hand-offs during the walkthrough.'
      s.provenance.description = 'edited'
    }
    ba.sections.slice(0, o.reviewed ?? 0).forEach((s) => (s.reviewed = true))
    if (o.finalise) finaliseNow(ba, user(ownerId).displayName)
  }
  build(2, 'accounts-payable', 2025, { generate: true, reviewed: 10, finalise: true })
  build(3, 'payroll', 2025, { generate: true, reviewed: 10, finalise: true })
  build(2, 'tax-reporting', 2025, { generate: true, reviewed: 10, finalise: true })
  build(3, 'procurement', 2025, { generate: true, reviewed: 10, finalise: true })
}

seed()

// ---- DTOs ------------------------------------------------------------------------------------------------------------------
const priorOf = (ba: MBa) => {
  const lib = bas.find((b) => b.entityId === ba.entityId && b.year === ba.year - 1 && b.status === 'final')
  if (lib) return { source: 'library' as const, label: `Last year's BA ${lib.ref}`, ba: lib }
  if (ba.priorUpload) return { source: 'upload' as const, label: `Last year's BA (${ba.priorUpload})`, ba: null }
  return null
}

function sectionDto(s: Section, ba: MBa): Section {
  const prior = priorOf(ba)?.ba?.sections.find((x) => x.subcategory === s.subcategory)
  const cur = s.impact != null && s.likelihood != null ? s.impact * s.likelihood : null
  const old = prior && prior.impact != null && prior.likelihood != null ? prior.impact * prior.likelihood : null
  return {
    ...s,
    derivedPriority: derivePriority(s.impact, s.likelihood),
    change: {
      direction: cur == null || old == null ? 'na' : cur > old ? 'up' : cur < old ? 'down' : 'same',
      priorImpact: prior?.impact ?? null, priorLikelihood: prior?.likelihood ?? null,
      priorPriority: prior ? derivePriority(prior.impact, prior.likelihood) : null,
      priorDescription: prior?.description ?? '', priorControls: prior?.existingControls ?? '',
    },
  }
}

const canEdit = (ba: MBa, me: Me) => ba.status !== 'final' && (me.role === 'admin' || ba.ownerId === me.id)

function baDto(ba: MBa, me: Me): Ba {
  const p = priorOf(ba)
  const e = ENTITIES.find((x) => x.id === ba.entityId)!
  return {
    id: ba.id, entity: { id: e.id, name: e.name, department: e.department }, year: ba.year, status: ba.status, refNumber: ba.ref,
    owner: { id: ba.ownerId, name: user(ba.ownerId).displayName }, generationState: ba.generationState, createdAt: ba.createdAt,
    updatedAt: ba.updatedAt, lastAutosaveAt: ba.lastAutosaveAt, finalisedAt: ba.finalisedAt, finalisedBy: ba.finalisedBy, canEdit: canEdit(ba, me),
    prior: p ? { source: p.source, label: p.label, hasRatings: p.source === 'library' } : null,
    rating, sections: ba.sections.map((s) => sectionDto(s, ba)), files: ba.files,
  }
}

// ---- Session ------------------------------------------------------------------------------------------------------------------
const KEY = 'demo_user'
const sessionUser = (): Me | null => {
  try {
    const id = Number(sessionStorage.getItem(KEY))
    const u = USERS.find((x) => x.id === id && x.active)
    return u ? { id: u.id, username: u.username, displayName: u.displayName, role: u.role, mustChangePassword: false } : null
  } catch {
    return null
  }
}
const need = (): Me => {
  const u = sessionUser()
  if (!u) throw new ApiError(401, 'Please sign in.')
  return u
}
const admin = () => {
  const u = need()
  if (u.role !== 'admin') throw new ApiError(403, 'Admin access required.', 'FORBIDDEN')
  return u
}
const getBa = (id: string) => {
  const ba = bas.find((b) => b.id === Number(id))
  if (!ba) throw new ApiError(404, 'BA not found')
  return ba
}
const editable = (ba: MBa, me: Me) => {
  if (ba.status === 'final') throw new ApiError(409, 'This BA is final and locked. An admin can reopen it.', 'LOCKED')
  if (!canEdit(ba, me)) throw new ApiError(403, 'Only the BA owner or an admin can edit this BA.', 'FORBIDDEN')
}

const hasEdits = (s: Section) => Object.entries(s.provenance).some(([k, v]) => k !== 'definition' && v === 'edited')


// ---- Source documents: the DSA + audit findings kept per entity and year (the "S3 bucket" of the demo) -----------------------
const ASSESSMENT_YEAR = 2026
/** Entities deliberately left with a gap so the Incomplete side has something to show. */
const MISSING: Record<string, DocKind[]> = {
  procurement: ['dsa'],
  'facilities-management': ['dsa'],
  'staff-welfare': ['findings'],
  'internal-communications': ['findings'],
  'legal-services': ['dsa', 'findings'],
  'market-operations': ['findings'],
}
interface MDoc { entityId: string; year: number; kind: DocKind; name: string; key: string; uploadedAt: string }
const srcDocs: MDoc[] = []
const safeName = (n: string) => n.replace(/[^\w.-]+/g, '_').replace(/_+/g, '_')
const latestDoc = (entityId: string, year: number, kind: DocKind) => [...srcDocs].reverse().find((d) => d.entityId === entityId && d.year === year && d.kind === kind)

function addDoc(entityId: string, year: number, kind: DocKind, rawName: string): MDoc {
  const name = safeName(rawName)
  const d = { entityId, year, kind, name, key: `documents/${year}/${entityId}/${kind}/${Date.now()}-${name}`, uploadedAt: now() }
  srcDocs.push(d)
  return d
}

/** Creates and generates the BA for an entity whose DSA and findings are both stored, then reviews it automatically. */
function startFromDocs(entityId: string, year: number, ownerId: number, staged: boolean) {
  const dsa = latestDoc(entityId, year, 'dsa')
  const findings = latestDoc(entityId, year, 'findings')
  if (!dsa || !findings || bas.some((b) => b.entityId === entityId && b.year === year)) return null
  const ba = createBa(entityId, year, ownerId)
  for (const d of [dsa, findings]) ba.files.push({ id: nextFileId++, category: d.kind, original_name: d.name, size: 18432, extracted_chars: 2400, status: 'ingested', error: null })
  const finish = () => {
    ba.generationState = 'done'
    pushVersion(ba, 'generation', user(ownerId).displayName)
    pushVersion(ba, 'auto review', user(ownerId).displayName)
  }
  if (!staged) {
    ba.sections.forEach((s) => { fillSection(s, ba); s.reviewed = true })
    finish()
    return ba
  }
  ba.generationState = 'running'
  ba.sections.forEach((s, j) => {
    s.genStatus = 'pending'
    setTimeout(() => {
      fillSection(s, ba)
      s.reviewed = true
      if (ba.sections.every((x) => x.genStatus === 'done')) finish()
    }, 400 + j * 260)
  })
  return ba
}

function seedSourceDocs() {
  const owners = [2, 3, 4, 1, 5, 6, 7]
  const made: { ba: MBa; owner: number }[] = []
  let i = 0
  for (const e of ENTITIES) {
    const gap = MISSING[e.id] ?? []
    if (!gap.includes('dsa')) addDoc(e.id, ASSESSMENT_YEAR, 'dsa', `DSA_${ASSESSMENT_YEAR}_${e.name}.docx`)
    if (!gap.includes('findings')) addDoc(e.id, ASSESSMENT_YEAR, 'findings', `Audit_findings_${ASSESSMENT_YEAR}_${e.name}.xlsx`)
    const owner = owners[i++ % owners.length]
    const ba = startFromDocs(e.id, ASSESSMENT_YEAR, owner, false)
    if (ba) made.push({ ba, owner })
  }
  // a spread of statuses: most stay "Created", some get an auditor's edit ("In review"), a few are finalised
  made.forEach(({ ba, owner }, n) => {
    if (n % 6 === 2) finaliseNow(ba, user(owner).displayName)
    else if (n % 3 === 1) {
      const s = ba.sections.find((x) => x.subcategory === 'process-management')!
      s.description += ' Management confirmed two further manual hand-offs during the walkthrough.'
      s.provenance.description = 'edited'
      s.reviewed = false
      ba.status = 'in_review'
      ba.modifiedBy = user(n % 2 === 0 ? 1 : owner).displayName // some edits come from the admin
      ba.updatedAt = now()
    }
  })
}
seedSourceDocs()

function overviewData(year: number, me: Me): Overview {
  const rows: OverviewRow[] = []
  for (const e of [...ENTITIES].sort((a, c) => a.name.localeCompare(c.name))) {
    const docs: Record<DocKind, MDoc | undefined> = { dsa: latestDoc(e.id, year, 'dsa'), findings: latestDoc(e.id, year, 'findings') }
    let ba = bas.find((b) => b.entityId === e.id && b.year === year)
    // self-healing: a complete entity with no BA (for example after it was deleted) is generated again
    if (!ba && year === ASSESSMENT_YEAR) ba = startFromDocs(e.id, year, me.id, true) ?? undefined
    const missing = (['dsa', 'findings'] as DocKind[]).filter((k) => !docs[k])
    if (!ba && missing.length === 2 && year !== ASSESSMENT_YEAR) continue
    const top = ba
      ? ba.sections.map((s) => s.priority).filter(Boolean).sort((a, c) => rating.priorities.indexOf(c!) - rating.priorities.indexOf(a!))[0] ?? null
      : null
    const failed = 0
    const done = ba ? ba.sections.filter((x) => x.genStatus === 'done').length : 0
    let displayStatus: OverviewRow['displayStatus']
    let reason: string | null = null
    if (!ba) {
      displayStatus = 'error'
      reason = `${missing.map((k) => (k === 'dsa' ? 'DSA' : 'Audit findings')).join(' and ')} missing, so the BA could not be generated`
    } else displayStatus = ba.status === 'final' ? 'finalised' : ba.status === 'in_review' ? 'in_review' : 'created'
    rows.push({
      entityId: e.id, name: e.name, department: e.department,
      docs: Object.fromEntries((['dsa', 'findings'] as DocKind[]).map((k) => [k, docs[k] ? { name: docs[k]!.name, uploadedAt: docs[k]!.uploadedAt, storageKey: docs[k]!.key } : null])) as OverviewRow['docs'],
      missing, displayStatus, reason, generating: !!ba && ba.generationState === 'running',
      ba: ba ? {
        id: ba.id, status: ba.status, refNumber: ba.ref, owner: user(ba.ownerId).displayName, updatedAt: ba.updatedAt, modifiedBy: ba.modifiedBy,
        sectionsDone: done, sectionsFailed: failed, total: ba.sections.length, highestPriority: top,
        canEdit: canEdit(ba, me), canDelete: me.role === 'admin' || (ba.status !== 'final' && ba.ownerId === me.id),
      } : null,
    })
  }
  return { year, currentYear: ASSESSMENT_YEAR, priorities: rating.priorities, rows }
}

// ---- Router -------------------------------------------------------------------------------------------------------------------
type Body = Record<string, unknown> | FormData | undefined

export async function mockRequest(method: string, rawUrl: string, body?: Body): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 120))
  const url = new URL(rawUrl, 'http://demo')
  const path = url.pathname
  const b = (body ?? {}) as Record<string, unknown>
  const m = (re: RegExp) => path.match(re)

  if (path === '/api/auth/me') {
    const u = sessionUser()
    if (!u) throw new ApiError(401, 'Not signed in.')
    return { user: u }
  }
  if (path === '/api/auth/login') {
    const u = USERS.find((x) => x.username === String(b.username).toLowerCase() && x.password === b.password && x.active)
    if (!u) throw new ApiError(401, 'Incorrect username or password.')
    sessionStorage.setItem(KEY, String(u.id))
    return { user: sessionUser() }
  }
  if (path === '/api/auth/logout') {
    sessionStorage.removeItem(KEY)
    return { ok: true }
  }
  if (path === '/api/auth/change-password') return { ok: true, user: need() }
  if (path === '/api/config') return { tableauEmbedUrl: null, llmMode: 'mock', maxUploadMb: 25 }

  const me = need()
  if (path === '/api/meta') return { subcategories: SUBCATEGORIES, entities: [...ENTITIES].sort((a, c) => a.name.localeCompare(c.name)), rating }

  if (path === '/api/ba-overview') return overviewData(Number(url.searchParams.get('year')), me)
  if (path === '/api/documents/bulk' && method === 'POST') {
    const year = Number(url.searchParams.get('year'))
    const refs = ENTITIES.map((e) => ({ id: e.id, name: e.name }))
    const touched = new Set<string>()
    const results: BulkResult[] = []
    for (const [, v] of (body as FormData).entries()) {
      const f = v as File
      const mt = classifyFilename(f.name, refs)
      const base: BulkResult = { file: f.name, kind: mt.kind, entityId: mt.entity?.id ?? null, entityName: mt.entity?.name ?? null, status: 'unmatched', reason: mt.reason, storageKey: null }
      if (mt.reason || !mt.kind || !mt.entity) { results.push(base); continue }
      if (mt.fileYear && mt.fileYear !== year) { results.push({ ...base, status: 'skipped', reason: `The file name says ${mt.fileYear} but you are uploading for ${year}.` }); continue }
      if (!/\.(docx|xlsx|pdf)$/i.test(f.name)) { results.push({ ...base, status: 'failed', reason: 'Only Word (.docx), Excel (.xlsx) and PDF (.pdf) files are accepted.' }); continue }
      if (f.size === 0) { results.push({ ...base, status: 'failed', reason: 'The file is empty.' }); continue }
      const d = addDoc(mt.entity.id, year, mt.kind, f.name)
      touched.add(mt.entity.id)
      results.push({ ...base, status: 'stored', reason: null, storageKey: d.key })
    }
    let generating = 0
    for (const id of touched) if (startFromDocs(id, year, me.id, true)) generating++
    return { year, results, stored: results.filter((r) => r.status === 'stored').length, generating }
  }
  let dm = m(/^\/api\/entities\/([\w-]+)\/documents$/)
  if (dm && method === 'POST') {
    const entityId = dm[1]
    const year = Number(url.searchParams.get('year'))
    const kind = url.searchParams.get('kind') as DocKind
    if (!ENTITIES.some((e) => e.id === entityId)) throw new ApiError(400, 'Unknown business unit / entity.')
    if (kind !== 'dsa' && kind !== 'findings') throw new ApiError(400, 'kind: Invalid option')
    const f = (body as FormData).get('file') as File | null
    if (!f) throw new ApiError(400, 'No file uploaded.')
    if (!/\.(docx|xlsx|pdf)$/i.test(f.name)) throw new ApiError(400, 'Only Word (.docx), Excel (.xlsx) and PDF (.pdf) files are accepted.')
    if (f.size === 0) throw new ApiError(400, 'The file is empty.')
    const d = addDoc(entityId, year, kind, f.name)
    const started = startFromDocs(entityId, year, me.id, true)
    return { stored: { kind, name: d.name, storageKey: d.key }, generating: !!started, baId: started?.id ?? null }
  }

  if (path === '/api/bas' && method === 'POST') {
    const entityId = String(b.entityId)
    const year = Number(b.year)
    if (!ENTITIES.some((e) => e.id === entityId)) throw new ApiError(400, 'Unknown business unit / entity.')
    if (bas.some((x) => x.entityId === entityId && x.year === year)) throw new ApiError(409, 'A BA already exists for this entity and year.', 'EXISTS')
    return { id: createBa(entityId, year, me.id).id }
  }
  if (path === '/api/bas') {
    const q = url.searchParams
    const items = bas
      .filter((x) => (!q.get('entityId') || x.entityId === q.get('entityId')) && (!q.get('year') || x.year === Number(q.get('year'))) && (!q.get('status') || x.status === q.get('status')))
      .filter((x) => !q.get('q') || `${entityName(x.entityId)} ${x.ref ?? ''} ${user(x.ownerId).displayName}`.toLowerCase().includes(q.get('q')!.toLowerCase()))
      .filter((x) => !q.get('priority') || x.sections.some((s) => s.priority === q.get('priority') && (!q.get('subcategory') || s.subcategory === q.get('subcategory'))))
      .sort((a, c) => c.updatedAt.localeCompare(a.updatedAt))
      .map((x) => ({
        id: x.id, entity_id: x.entityId, entity_name: entityName(x.entityId), year: x.year, status: x.status, ref_number: x.ref, owner: user(x.ownerId).displayName,
        owner_id: x.ownerId, updated_at: x.updatedAt, canEdit: canEdit(x, me),
        canDelete: me.role === 'admin' || (x.status !== 'final' && x.ownerId === me.id), priorities: Object.fromEntries(x.sections.map((s) => [s.subcategory, s.priority])),
      }))
    return { items }
  }

  let r = m(/^\/api\/bas\/(\d+)$/)
  if (r && method === 'DELETE') {
    const ba = getBa(r[1])
    if (!(me.role === 'admin' || (ba.status !== 'final' && ba.ownerId === me.id))) {
      throw new ApiError(403, ba.status === 'final' ? 'Only an admin can delete a final BA.' : 'Only the BA owner or an admin can delete this BA.', 'FORBIDDEN')
    }
    bas.splice(bas.indexOf(ba), 1)
    return { ok: true }
  }
  if (r) return baDto(getBa(r[1]), me)

  r = m(/^\/api\/bas\/(\d+)\/sections\/([\w-]+)\/regenerate$/)
  if (r) {
    const ba = getBa(r[1])
    editable(ba, me)
    const s = ba.sections.find((x) => x.subcategory === r![2])!
    if (hasEdits(s) && !b.force) throw new ApiError(409, 'This section contains your edits. Regenerating will overwrite them.', 'WOULD_OVERWRITE_EDITS')
    s.genStatus = 'running'
    ba.generationState = 'running'
    setTimeout(() => {
      generateNow(ba, [s.subcategory])
      pushVersion(ba, `regenerate ${s.subcategory}`, me.displayName)
    }, 1200)
    return { started: true }
  }

  r = m(/^\/api\/bas\/(\d+)\/sections\/([\w-]+)$/)
  if (r && method === 'PATCH') {
    const ba = getBa(r[1])
    editable(ba, me)
    const s = ba.sections.find((x) => x.subcategory === r![2])
    if (!s) throw new ApiError(404, 'Unknown subcategory')
    let content = false
    const text: [string, keyof Section][] = [['example_scenario', 'exampleScenario'], ['description', 'description'], ['existing_controls', 'existingControls'], ['rationale', 'rationale']]
    for (const [k, f] of text) if (typeof b[k] === 'string' && b[k] !== s[f]) { (s as unknown as Record<string, unknown>)[f] = b[k]; s.provenance[k] = 'edited'; content = true }
    for (const k of ['impact', 'likelihood'] as const) {
      if (b[k] === undefined) continue
      if (!rating[k].some((o) => o.value === b[k])) throw new ApiError(400, `${k} is not on the configured scale`)
      if (s[k] !== b[k]) { s[k] = b[k] as number; s.provenance[k] = 'edited'; content = true }
    }
    if (b.priority !== undefined) {
      content = true
      if (b.priority === null) { s.priorityOverridden = false; s.provenance.priority = 'ai' } else {
        s.priority = String(b.priority)
        s.priorityOverridden = s.priority !== derivePriority(s.impact, s.likelihood)
        s.provenance.priority = s.priorityOverridden ? 'edited' : 'ai'
      }
    }
    if (!s.priorityOverridden) s.priority = derivePriority(s.impact, s.likelihood)
    if (typeof b.reviewed === 'boolean') s.reviewed = b.reviewed
    else if (content) s.reviewed = false
    ba.updatedAt = ba.lastAutosaveAt = now()
    ba.modifiedBy = me.displayName
    if (ba.status === 'draft' && (content || typeof b.reviewed === 'boolean')) ba.status = 'in_review' // first auditor edit
    return { savedAt: ba.lastAutosaveAt, section: sectionDto(s, ba) }
  }

  r = m(/^\/api\/bas\/(\d+)\/(save-draft|generate|finalise|reopen|prior\/refresh|versions|files)$/)
  if (r) {
    const ba = getBa(r[1])
    const act = r[2]
    if (act === 'versions') return { items: ba.versions }
    if (act === 'save-draft') {
      editable(ba, me)
      pushVersion(ba, 'save draft', me.displayName)
      if (ba.status === 'draft') ba.status = 'in_review'
      ba.lastAutosaveAt = now()
      return { version: ba.versions.length, savedAt: ba.lastAutosaveAt }
    }
    if (act === 'generate') {
      editable(ba, me)
      if (!ba.files.some((f) => f.status === 'ingested' && f.category !== 'prior')) throw new ApiError(400, 'Upload at least one DSA or audit findings file before generating.', 'NO_FILES')
      ba.generationState = 'running'
      ba.sections.forEach((s, i) => { s.genStatus = i < 3 ? 'running' : 'pending' })
      // staged progress so the "generating" screen is visible in the demo
      ba.sections.forEach((s, i) => setTimeout(() => {
        fillSection(s, ba)
        if (ba.sections.every((x) => x.genStatus === 'done')) { generateNow(ba); pushVersion(ba, 'generation', me.displayName) }
        else { const nxt = ba.sections.find((x) => x.genStatus === 'pending'); if (nxt) nxt.genStatus = 'running' }
      }, 500 + i * 350))
      return { started: true }
    }
    if (act === 'finalise') {
      editable(ba, me)
      if (b.confirm !== true) throw new ApiError(400, 'Please confirm that the BA has been reviewed and is ready to finalise.', 'NOT_CONFIRMED')
      if (ba.sections.some((s) => s.genStatus !== 'done')) throw new ApiError(409, 'Every subcategory must be generated before finalising.', 'NOT_GENERATED')
      if (ba.sections.some((s) => !s.reviewed)) throw new ApiError(409, 'All 10 subcategories must be ticked as reviewed before finalising.', 'NOT_REVIEWED')
      finaliseNow(ba, me.displayName)
      return { refNumber: ba.ref, version: ba.versions.length }
    }
    if (act === 'reopen') {
      if (me.role !== 'admin') throw new ApiError(403, 'Only an admin can reopen a final BA.', 'FORBIDDEN')
      ba.status = 'in_review'
      pushVersion(ba, 'reopen', me.displayName)
      return { ok: true }
    }
    if (act === 'prior/refresh') return { found: !!priorOf(ba) }
    if (act === 'files' && method === 'POST') {
      editable(ba, me)
      const category = url.searchParams.get('category') as BaFile['category']
      const results: { name: string; status: string; error?: string }[] = []
      for (const [, v] of (body as FormData).entries()) {
        const f = v as File
        if (!/\.(docx|xlsx|pdf)$/i.test(f.name)) { results.push({ name: f.name, status: 'failed', error: 'Only Word (.docx), Excel (.xlsx) and PDF (.pdf) files are accepted.' }); continue }
        ba.files.push({ id: nextFileId++, category, original_name: f.name.replace(/[^\w.-]+/g, '_'), size: f.size, extracted_chars: Math.max(200, f.size / 3 | 0), status: 'ingested', error: null })
        if (category === 'prior') ba.priorUpload = f.name
        results.push({ name: f.name, status: 'ingested' })
      }
      return { results }
    }
  }

  r = m(/^\/api\/bas\/(\d+)\/files\/(\d+)$/)
  if (r && method === 'DELETE') {
    const ba = getBa(r[1])
    editable(ba, me)
    const f = ba.files.find((x) => x.id === Number(r![2]))
    ba.files = ba.files.filter((x) => x.id !== Number(r![2]))
    if (f?.category === 'prior' && !ba.files.some((x) => x.category === 'prior')) ba.priorUpload = null
    return { ok: true }
  }

  // ---- Admin ------------------------------------------------------------------------------------------------------------
  if (path === '/api/settings') {
    admin()
    return { rating, definitions, referenceFormat, templates, subcategories: SUBCATEGORIES }
  }
  if (path === '/api/settings/rating') { admin(); rating = b as unknown as RatingConfig; return rating }
  if (path === '/api/settings/definitions') { admin(); definitions = { ...definitions, ...(b as Record<string, string>) }; return definitions }
  if (path === '/api/settings/reference-format') { admin(); referenceFormat = String(b.format); return { format: referenceFormat } }
  if (path === '/api/settings/templates' && method === 'POST') {
    admin()
    const f = (body as FormData).get('file') as File
    templates = templates.map((t) => ({ ...t, active: 0 }))
    templates.unshift({ id: templates.length + 1, name: f.name, active: 1, created_at: now() })
    return { ok: true }
  }
  if (path === '/api/settings/templates/active') { admin(); templates = templates.map((t) => ({ ...t, active: 0 })); return { ok: true } }
  if (path === '/api/users' && method === 'GET') {
    admin()
    return { items: USERS.map((u) => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, active: u.active ? 1 : 0, mustChangePassword: 0 })) }
  }
  if (path === '/api/users' && method === 'POST') {
    admin()
    if (USERS.some((u) => u.username === b.username)) throw new ApiError(409, 'That username already exists.')
    USERS.push({ id: USERS.length + 1, username: String(b.username), displayName: String(b.displayName), role: b.role as Me['role'], mustChangePassword: false, password: String(b.password), active: true })
    return { ok: true }
  }
  r = m(/^\/api\/users\/(\d+)$/)
  if (r) {
    const a = admin()
    const u = USERS.find((x) => x.id === Number(r![1]))!
    if (u.id === a.id && (b.active === false || (b.role && b.role !== 'admin'))) throw new ApiError(400, 'You cannot deactivate or demote your own account.')
    if (b.role) u.role = b.role as Me['role']
    if (typeof b.active === 'boolean') u.active = b.active
    if (b.newPassword) u.password = String(b.newPassword)
    return { ok: true }
  }
  if (path === '/api/entities' && method === 'POST') {
    admin()
    const name = String(b.name)
    ENTITIES.push({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, department: String(b.department ?? '') })
    return { id: name }
  }
  throw new ApiError(404, 'Not found (demo)')
}

/** Demo downloads: builds a simple file in the browser (HTML opens in Word as .doc, CSV opens in Excel). */
export function mockDownload(href: string) {
  const u = new URL(href, 'http://demo')
  const m = u.pathname.match(/^\/api\/bas\/(\d+)\/export$/)
  const ba = m && bas.find((x) => x.id === Number(m[1]))
  if (!ba) return
  const fmt = u.searchParams.get('format')
  const draft = ba.status !== 'final'
  const name = `${ba.ref ?? 'BA'}_${ba.year}_${entityName(ba.entityId)}${draft ? '_DRAFT' : ''}`.replace(/[^\w.-]+/g, '_')
  const label = (scale: { value: number; label: string }[], v: number | null) => scale.find((s) => s.value === v)?.label ?? ''
  let blob: Blob
  if (fmt === 'xlsx') {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const rows = [['Subcategory', 'Impact', 'Likelihood', 'Priority', 'Description', 'Existing controls', 'Rationale']]
    for (const s of ba.sections) rows.push([s.name, label(rating.impact, s.impact), label(rating.likelihood, s.likelihood), s.priority ?? '', s.description, s.existingControls, s.rationale])
    blob = new Blob([(draft ? 'DRAFT - NOT FINAL\n' : '') + rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' })
  } else {
    const html = `<html><body>${draft ? '<h2 style="color:#C62828">DRAFT - NOT FINAL</h2>' : ''}<h1>Operational Risk Business Assessment</h1><p>Reference: ${ba.ref ?? '(not yet assigned)'}<br>Entity: ${entityName(ba.entityId)}<br>Year: ${ba.year}</p><p><i>Demo export: the real application fills the company Word template.</i></p>${ba.sections.map((s, i) => `<h2>${i + 1}. ${s.name}</h2><p><b>Definition</b><br>${s.definition}</p><p><b>Description</b><br>${s.description}</p><p><b>Existing controls</b><br>${s.existingControls}</p><p><b>Impact:</b> ${label(rating.impact, s.impact)} &nbsp; <b>Likelihood:</b> ${label(rating.likelihood, s.likelihood)} &nbsp; <b>Priority:</b> ${s.priority ?? ''}</p><p><b>Rationale</b><br>${s.rationale}</p>`).join('')}</body></html>`
    blob = new Blob([html], { type: 'application/msword' })
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${name}.${fmt === 'xlsx' ? 'csv' : 'doc'}`
  a.click()
  URL.revokeObjectURL(a.href)
}
