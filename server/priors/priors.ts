import { type Db, json } from '../db.js'
import { SUBCATEGORY_KEYS } from '../domain.js'
import { extractPriorSections, type PriorSections } from '../llm/generate.js'
import type { LlmClient } from '../llm/client.js'

export interface PriorBa {
  source: 'library' | 'upload' | 'dms'
  label: string // shown to the auditor and cited as a source, e.g. "Last year's BA BA-0003/2025"
  baId?: number
  refNumber?: string | null
  sections: PriorSections
}

export interface PriorLookup {
  entityId: string
  year: number // the CURRENT assessment year; providers look for year - 1
  baId: number // the BA being created (uploaded prior files hang off it)
}

/** Single retrieval interface for last year's BA. Add a provider to add a source; the rest of the app only sees PriorBa. */
export interface PriorBaProvider {
  readonly name: string
  find(q: PriorLookup): Promise<PriorBa | null>
}

/** 1. The application's own BA library: the final BA for the same entity in the previous year. */
export class LibraryPriorProvider implements PriorBaProvider {
  readonly name = 'library'
  constructor(private db: Db) {}
  async find(q: PriorLookup): Promise<PriorBa | null> {
    const ba = this.db
      .prepare("SELECT id, ref_number FROM bas WHERE entity_id = ? AND year = ? AND status = 'final'")
      .get(q.entityId, q.year - 1) as { id: number; ref_number: string | null } | undefined
    if (!ba) return null
    const rows = this.db
      .prepare('SELECT subcategory, impact, likelihood, description, existing_controls FROM ba_sections WHERE ba_id = ?')
      .all(ba.id) as { subcategory: string; impact: number | null; likelihood: number | null; description: string; existing_controls: string }[]
    const sections: PriorSections = {}
    for (const r of rows) sections[r.subcategory] = { impact: r.impact, likelihood: r.likelihood, description: r.description, existing_controls: r.existing_controls }
    return { source: 'library', baId: ba.id, refNumber: ba.ref_number, label: `Last year's BA ${ba.ref_number ?? `#${ba.id}`}`, sections }
  }
}

/** 2. Manual upload (Word / Excel / PDF): text already extracted into ba_files (category 'prior'); an LLM call turns it into ratings. */
export class UploadedPriorProvider implements PriorBaProvider {
  readonly name = 'upload'
  constructor(private db: Db, private llm: LlmClient, private maxChars: number) {}
  async find(q: PriorLookup): Promise<PriorBa | null> {
    const files = this.db
      .prepare("SELECT original_name, extracted_text FROM ba_files WHERE ba_id = ? AND category = 'prior' AND status = 'ingested' ORDER BY id")
      .all(q.baId) as { original_name: string; extracted_text: string | null }[]
    if (!files.length) return null
    const text = files.map((f) => `### ${f.original_name}\n${f.extracted_text ?? ''}`).join('\n\n')
    const sections = await extractPriorSections(this.llm, text, this.maxChars)
    // If ratings cannot be extracted the uploaded text is still used as generation context; comparison arrows show "n/a".
    return { source: 'upload', label: `Last year's BA (${files.map((f) => f.original_name).join(', ')})`, sections: sections ?? {} }
  }
}

/**
 * 3. FUTURE CONNECTOR - document management system. NOT IMPLEMENTED.
 * Implement find() to fetch the previous year's BA for q.entityId from the DMS, map it to PriorBa, and register it in
 * buildPriorProviders() below. It must return null (not throw) when nothing is found.
 */
export class DmsPriorProvider implements PriorBaProvider {
  readonly name = 'dms'
  async find(_q: PriorLookup): Promise<PriorBa | null> {
    return null
  }
}

export function buildPriorProviders(db: Db, llm: LlmClient, maxChars: number): PriorBaProvider[] {
  return [new LibraryPriorProvider(db), new UploadedPriorProvider(db, llm, maxChars), new DmsPriorProvider()]
}

/** Resolve last year's BA through the provider chain (first hit wins) and store it on the BA. */
export async function refreshPrior(db: Db, providers: PriorBaProvider[], q: PriorLookup): Promise<PriorBa | null> {
  for (const p of providers) {
    const found = await p.find(q)
    if (found) {
      db.prepare('UPDATE bas SET prior_json = ? WHERE id = ?').run(JSON.stringify(found), q.baId)
      return found
    }
  }
  db.prepare('UPDATE bas SET prior_json = NULL WHERE id = ?').run(q.baId)
  return null
}

export const readPrior = (db: Db, baId: number): PriorBa | null => {
  const row = db.prepare('SELECT prior_json FROM bas WHERE id = ?').get(baId) as { prior_json: string | null } | undefined
  return json<PriorBa | null>(row?.prior_json, null)
}

/** Text form of a prior BA for use as prompt context (library source; uploaded files are passed as documents). */
export function priorAsText(prior: PriorBa): string {
  return SUBCATEGORY_KEYS.filter((k) => prior.sections[k])
    .map((k) => {
      const s = prior.sections[k]
      return `- ${k}: impact ${s.impact ?? 'n/a'}, likelihood ${s.likelihood ?? 'n/a'}. ${s.description} Controls: ${s.existing_controls}`
    })
    .join('\n')
}
