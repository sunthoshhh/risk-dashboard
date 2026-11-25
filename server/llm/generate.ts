import { z } from 'zod'
import { SUBCATEGORY_KEYS, subcategoryName, type RatingConfig } from '../domain.js'
import type { LlmClient } from './client.js'
import { renderPrompt } from './prompts.js'

export interface DocContext {
  name: string
  category: 'dsa' | 'findings' | 'prior'
  text: string
}

export interface SectionInput {
  subcategory: string
  entity: string
  year: number
  definition: string
  rating: RatingConfig
  docs: DocContext[]
  maxContextChars: number
}

export interface SectionOutput {
  example_scenario: string
  description: string
  existing_controls: string
  impact: number
  likelihood: number
  rationale: string
  sources: string[]
}

/** Schema for one generated section. Ratings must sit on the configured scales and every cited source must be a real uploaded document. */
export function sectionSchema(rating: RatingConfig, allowedSources: string[]) {
  const oneOf = (scale: { value: number }[]) =>
    z.number().int().refine((v) => scale.some((s) => s.value === v), { message: 'rating is not on the configured scale' })
  return z.object({
    example_scenario: z.string().trim().min(20).max(1500),
    description: z.string().trim().min(10).max(4000),
    existing_controls: z.string().trim().min(5).max(4000),
    impact: oneOf(rating.impact),
    likelihood: oneOf(rating.likelihood),
    rationale: z.string().trim().min(10).max(3000),
    sources: z
      .array(z.string())
      .min(1)
      .refine((arr) => arr.every((s) => allowedSources.includes(s)), { message: 'sources must be names of the provided documents' }),
  })
}

/** Pull a JSON object out of a model reply (tolerates ```json fences and surrounding prose). */
export function parseJsonReply(reply: string): unknown {
  const cleaned = reply.replace(/```(?:json)?/gi, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('No JSON object found in the model reply')
  return JSON.parse(cleaned.slice(start, end + 1))
}

/** Concatenate the documents of one category, each under a header, truncated to maxChars. */
export function buildContext(docs: DocContext[], category: DocContext['category'], maxChars: number): string {
  const parts = docs.filter((d) => d.category === category).map((d) => `### Document: ${d.name}\n${d.text}`)
  if (!parts.length) return '(none provided)'
  const joined = parts.join('\n\n')
  // PLACEHOLDER: very large inputs are simply truncated. Chunking / retrieval per subcategory can replace this later.
  return joined.length > maxChars ? `${joined.slice(0, maxChars)}\n[...truncated]` : joined
}

const scaleText = (s: { value: number; label: string }[]) => s.map((x) => `${x.value} = ${x.label}`).join('; ')

export type SectionResult = { ok: true; data: SectionOutput } | { ok: false; error: string }

/** One LLM call per subcategory. Validates the JSON against the schema; retries once; otherwise returns a clear per-section error. */
export async function generateSection(llm: LlmClient, input: SectionInput): Promise<SectionResult> {
  const allowedSources = input.docs.map((d) => d.name)
  const schema = sectionSchema(input.rating, allowedSources)
  const prompt = renderPrompt('section', {
    subcategory: subcategoryName(input.subcategory),
    entity: input.entity,
    year: String(input.year),
    definition: input.definition,
    impact_scale: scaleText(input.rating.impact),
    likelihood_scale: scaleText(input.rating.likelihood),
    allowed_sources: allowedSources.length ? allowedSources.map((s) => `- ${s}`).join('\n') : '(no documents)',
    dsa_context: buildContext(input.docs, 'dsa', input.maxContextChars),
    findings_context: buildContext(input.docs, 'findings', input.maxContextChars),
    prior_context: buildContext(input.docs, 'prior', input.maxContextChars),
  })
  const meta = {
    task: 'section' as const,
    subcategory: input.subcategory,
    entity: input.entity,
    year: input.year,
    sources: allowedSources,
    impactValues: input.rating.impact.map((s) => s.value),
    likelihoodValues: input.rating.likelihood.map((s) => s.value),
  }

  let lastError = 'Unknown error'
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = await llm.complete({
        ...prompt, meta,
        retryNote: attempt ? `Your previous reply was rejected: ${lastError}. Reply again with ONLY the JSON object, following the rules exactly.` : undefined,
      })
      const parsed = schema.safeParse(parseJsonReply(reply))
      if (parsed.success) return { ok: true, data: parsed.data }
      lastError = parsed.error.issues.map((i) => `${i.path.join('.') || 'reply'}: ${i.message}`).join('; ')
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
  }
  return { ok: false, error: `Could not generate this section (${lastError}). You can retry with "Regenerate this section".` }
}

// ---- Last year's BA, uploaded manually: extract ratings into a baseline ---------------------------------------------

const priorSchema = z.object({
  sections: z.record(
    z.string(),
    z.object({
      impact: z.number().int().min(1).max(10).nullable().optional(),
      likelihood: z.number().int().min(1).max(10).nullable().optional(),
      description: z.string().optional(),
      existing_controls: z.string().optional(),
    }),
  ),
})
export type PriorSections = Record<string, { impact: number | null; likelihood: number | null; description: string; existing_controls: string }>

export async function extractPriorSections(llm: LlmClient, priorText: string, maxChars: number): Promise<PriorSections | null> {
  const prompt = renderPrompt('extract_prior', {
    subcategory_keys: SUBCATEGORY_KEYS.join(', '),
    prior_text: priorText.length > maxChars ? priorText.slice(0, maxChars) : priorText,
  })
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const reply = await llm.complete({ ...prompt, meta: { task: 'extract_prior' } })
      const parsed = priorSchema.safeParse(parseJsonReply(reply))
      if (!parsed.success) continue
      const out: PriorSections = {}
      for (const key of SUBCATEGORY_KEYS) {
        const s = parsed.data.sections[key]
        if (s) out[key] = { impact: s.impact ?? null, likelihood: s.likelihood ?? null, description: s.description ?? '', existing_controls: s.existing_controls ?? '' }
      }
      return out
    } catch {
      /* retry once */
    }
  }
  return null
}
