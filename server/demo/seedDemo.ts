import crypto from 'node:crypto'
import { createUser, getUser, type User } from '../auth/auth.js'
import { createBa, finaliseBa, patchSection, startGeneration } from '../bas.js'
import type { Ctx } from '../context.js'
import { nowIso } from '../db.js'
import { SUBCATEGORY_KEYS } from '../domain.js'
import { generateFromSource, storeSourceDocument } from '../sourceDocs.js'
import { sampleDsa, sampleFindings } from './sampleDocs.js'

/** Entities deliberately left with a gap in the document store, so the Incomplete side has something to show. */
const MISSING: Record<string, ('dsa' | 'findings')[]> = {
  procurement: ['dsa'],
  'facilities-management': ['dsa'],
  'staff-welfare': ['findings'],
  'internal-communications': ['findings'],
  'legal-services': ['dsa', 'findings'],
  'market-operations': ['findings'],
}

/**
 * Demo data, created once when there are no BAs and DEMO_DATA is on (default: development). No model is called.
 * 1. Final BAs for last year (the baselines the new BAs compare against).
 * 2. This year's DSA + audit findings stored for every entity except the gaps above (real files in object storage).
 * 3. A BA generated and auto-reviewed for every entity whose documents are complete.
 */
export async function seedDemo(ctx: Ctx) {
  const { db } = ctx
  if ((db.prepare('SELECT COUNT(*) AS n FROM bas').get() as { n: number }).n > 0) return
  const year = ctx.cfg.ASSESSMENT_YEAR ?? new Date().getFullYear()

  const mk = async (username: string, displayName: string): Promise<User> =>
    createUser(db, { username, displayName, password: `Aa1-${crypto.randomBytes(12).toString('base64url')}`, role: 'auditor', mustChangePassword: true })
  const priya = await mk('priya.nair', 'Priya Nair')
  const daniel = await mk('daniel.tan', 'Daniel Tan')
  const aisha = await mk('aisha.rahman', 'Aisha Rahman')
  const marcus = await mk('marcus.lim', 'Marcus Lim')
  const sofia = await mk('sofia.chen', 'Sofia Chen')
  const rajesh = await mk('rajesh.kumar', 'Rajesh Kumar')
  const admin = getUser(db, (db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get() as { id: number }).id)!

  // 1. last year's final BAs (documents for the past year are not kept in the store, only the BAs)
  const lastYear = async (user: User, entityId: string) => {
    const id = await createBa(ctx, user, entityId, year - 1)
    const ins = db.prepare(
      `INSERT INTO ba_files (ba_id, category, original_name, safe_name, storage_key, mime, size, extracted_text, extracted_chars, status, uploaded_by, uploaded_at)
       VALUES (?,?,?,?,?,?,?,?,?, 'ingested', ?, ?)`,
    )
    for (const [cat, name] of [['dsa', `DSA_${year - 1}.docx`], ['findings', `Audit_findings_${year - 1}.xlsx`]] as const) {
      ins.run(id, cat, name, name, 'demo/sample', 'application/octet-stream', 18432, 'Sample document text.', 21, user.id, nowIso())
    }
    await startGeneration(ctx, user, id)
    for (const k of SUBCATEGORY_KEYS) patchSection(ctx, user, id, k, { reviewed: true }, false)
    await finaliseBa(ctx, user, id, true)
  }
  await lastYear(priya, 'accounts-payable')
  await lastYear(daniel, 'payroll')
  await lastYear(priya, 'tax-reporting')
  await lastYear(daniel, 'procurement')

  // 2. this year's documents, stored for real
  const entities = db.prepare('SELECT id, name FROM entities ORDER BY name').all() as { id: string; name: string }[]
  for (const e of entities) {
    const gap = MISSING[e.id] ?? []
    if (!gap.includes('dsa')) await storeSourceDocument(ctx, admin, e.id, year, 'dsa', `DSA_${year}_${e.name}.docx`, await sampleDsa(e.name, year))
    if (!gap.includes('findings')) await storeSourceDocument(ctx, admin, e.id, year, 'findings', `Audit_findings_${year}_${e.name}.xlsx`, await sampleFindings(e.name, year))
  }

  // 3. generate every complete BA (reviewed automatically), then give the sample a spread of statuses:
  //    most stay "Created", some get an auditor's edit ("In review"), a few are finalised.
  const owners = [priya, daniel, aisha, admin, marcus, sofia, rajesh]
  const jobs: Promise<void>[] = []
  const made: { baId: number; owner: User }[] = []
  let i = 0
  for (const e of entities) {
    const owner = owners[i++ % owners.length]
    const started = await generateFromSource(ctx, owner, e.id, year)
    if (started) {
      jobs.push(started.done)
      made.push({ baId: started.baId, owner })
    }
  }
  await Promise.all(jobs)
  for (const [n, { baId, owner }] of made.entries()) {
    if (n % 6 === 2) await finaliseBa(ctx, owner, baId, true)
    else if (n % 3 === 1) {
      // some edits are made by the admin, so "Modified by" differs from "Owner" on a few rows
      const editor = n % 2 === 0 ? admin : owner
      const row = db.prepare("SELECT description FROM ba_sections WHERE ba_id = ? AND subcategory = 'process-management'").get(baId) as { description: string }
      patchSection(ctx, editor, baId, 'process-management', { description: `${row.description} Management confirmed two further manual hand-offs during the walkthrough.` }, false)
    }
  }
  ctx.log.info(`demo data created: ${jobs.length} generated BAs for ${year}, ${entities.length - jobs.length} incomplete`)
}
