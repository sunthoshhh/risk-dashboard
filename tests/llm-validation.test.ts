import { describe, expect, it } from 'vitest'
import { DEFAULT_RATING_CONFIG } from '../server/domain.js'
import type { LlmClient, LlmRequest } from '../server/llm/client.js'
import { MockLlmClient } from '../server/llm/client.js'
import { generateSection, parseJsonReply, sectionSchema, type SectionInput } from '../server/llm/generate.js'

const good = {
  example_scenario: 'A generic scenario describing a lapse in a routine control over several weeks.',
  description: 'The entity relies on manual reviews according to the DSA.',
  existing_controls: 'Quarterly management review.',
  impact: 3,
  likelihood: 2,
  rationale: 'Findings show gaps in review [DSA.docx].',
  sources: ['DSA.docx'],
}

const input: SectionInput = {
  subcategory: 'technology', entity: 'Payroll', year: 2026, definition: 'Def', rating: DEFAULT_RATING_CONFIG, maxContextChars: 1000,
  docs: [{ name: 'DSA.docx', category: 'dsa', text: 'Some DSA text' }],
}

const scripted = (...replies: (string | Error)[]): LlmClient & { calls: LlmRequest[] } => {
  const calls: LlmRequest[] = []
  return {
    calls,
    async complete(req) {
      calls.push(req)
      const r = replies[Math.min(calls.length - 1, replies.length - 1)]
      if (r instanceof Error) throw r
      return r
    },
  }
}

describe('LLM output validation', () => {
  const schema = sectionSchema(DEFAULT_RATING_CONFIG, ['DSA.docx'])

  it('accepts a well-formed section', () => {
    expect(schema.safeParse(good).success).toBe(true)
  })
  it('rejects ratings that are off the configured scale', () => {
    expect(schema.safeParse({ ...good, impact: 9 }).success).toBe(false)
    expect(schema.safeParse({ ...good, likelihood: 2.5 }).success).toBe(false)
  })
  it('rejects citations of documents that were not uploaded', () => {
    expect(schema.safeParse({ ...good, sources: ['Made up.pdf'] }).success).toBe(false)
    expect(schema.safeParse({ ...good, sources: [] }).success).toBe(false)
  })
  it('rejects missing fields', () => {
    const { rationale: _r, ...rest } = good
    expect(schema.safeParse(rest).success).toBe(false)
  })
  it('extracts JSON from fenced or chatty replies', () => {
    expect(parseJsonReply('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(parseJsonReply('Sure! {"a":1} Hope that helps')).toEqual({ a: 1 })
    expect(() => parseJsonReply('no json here')).toThrow()
  })
})

describe('generateSection', () => {
  it('returns the data on a valid first reply', async () => {
    const llm = scripted(JSON.stringify(good))
    const r = await generateSection(llm, input)
    expect(r.ok).toBe(true)
    expect(llm.calls).toHaveLength(1)
  })

  it('retries once after an invalid reply and then succeeds', async () => {
    const llm = scripted('not json', JSON.stringify(good))
    const r = await generateSection(llm, input)
    expect(r.ok).toBe(true)
    expect(llm.calls).toHaveLength(2)
    expect(llm.calls[1].retryNote).toMatch(/rejected/)
  })

  it('gives a clear per-section error after the retry also fails (and never throws)', async () => {
    const llm = scripted(JSON.stringify({ ...good, impact: 99 }))
    const r = await generateSection(llm, input)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/Regenerate this section/)
    expect(llm.calls).toHaveLength(2)
  })

  it('treats network errors as a section error', async () => {
    const r = await generateSection(scripted(new Error('boom')), input)
    expect(r.ok).toBe(false)
  })

  it('sends the section prompt built from the editable template file', async () => {
    const llm = scripted(JSON.stringify(good))
    await generateSection(llm, input)
    expect(llm.calls[0].user).toContain('Draft the "Technology" section of the 2026 BA for the entity "Payroll"')
    expect(llm.calls[0].user).toContain('DSA.docx')
    expect(llm.calls[0].user).not.toContain('{{')
  })

  it('mock mode always yields valid output', async () => {
    const r = await generateSection(new MockLlmClient(), input)
    expect(r.ok).toBe(true)
  })
})
