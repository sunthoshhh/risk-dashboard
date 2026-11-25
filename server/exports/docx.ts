import Docxtemplater from 'docxtemplater'
import PizZip from 'pizzip'
import type { Ctx } from '../context.js'
import type { Snapshot } from '../bas.js'
import { buildDefaultTemplate } from './defaultTemplate.js'

const labelOf = (scale: { value: number; label: string }[], v: number | null) =>
  v == null ? '' : (scale.find((s) => s.value === v)?.label ?? String(v))

const CHANGE_TEXT = { up: 'Up', down: 'Down', same: 'Unchanged', na: 'n/a' } as const

/** Data passed to the Word template. Keep in sync with docs/TEMPLATES.md. */
export function templateData(s: Snapshot) {
  const draft = s.ba.status !== 'final'
  return {
    watermark: draft ? 'DRAFT - NOT FINAL' : '',
    reference: s.ba.refNumber ?? '(not yet assigned)',
    entity: s.ba.entity,
    year: String(s.ba.year),
    status: draft ? 'Draft' : 'Final',
    owner: s.ba.owner,
    finalisedLine: s.ba.finalisedAt ? `Finalised by ${s.ba.finalisedBy ?? ''} on ${s.ba.finalisedAt.slice(0, 10)}` : '',
    sections: s.sections.map((x, i) => ({
      index: String(i + 1),
      name: x.name,
      definition: x.definition,
      exampleScenario: x.exampleScenario,
      description: x.description,
      existingControls: x.existingControls,
      impact: labelOf(s.rating.impact, x.impact),
      likelihood: labelOf(s.rating.likelihood, x.likelihood),
      priority: x.priority ?? '',
      priorityNote: x.priorityOverridden ? ' (set by auditor)' : '',
      rationale: x.rationale,
      change: CHANGE_TEXT[x.change.direction],
      reviewed: x.reviewed ? 'Yes' : 'No',
    })),
  }
}

async function loadTemplate(ctx: Ctx): Promise<Buffer> {
  const row = ctx.db.prepare("SELECT storage_key FROM templates WHERE kind = 'word' AND active = 1 ORDER BY id DESC LIMIT 1").get() as
    | { storage_key: string }
    | undefined
  return row ? ctx.storage.get(row.storage_key) : buildDefaultTemplate()
}

/** Fill the (company or built-in) Word template in place so the template's own formatting is preserved. */
export async function renderDocx(ctx: Ctx, snapshot: Snapshot): Promise<Buffer> {
  const zip = new PizZip(await loadTemplate(ctx))
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true, nullGetter: () => '' })
  doc.render(templateData(snapshot))
  return doc.getZip().generate({ type: 'nodebuffer', compression: 'DEFLATE' })
}
