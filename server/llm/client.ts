import type { Config } from '../config.js'
import { DEMO_CONTENT, DEMO_FALLBACK } from '../demo/demoContent.js'
import type { PromptPair } from './prompts.js'

export interface LlmRequest extends PromptPair {
  /** Hints used only by the mock client. */
  meta: { task: 'section' | 'extract_prior'; subcategory?: string; entity?: string; year?: number; sources?: string[]; impactValues?: number[]; likelihoodValues?: number[] }
  /** Extra instruction appended on a retry after a validation failure. */
  retryNote?: string
}

export interface LlmClient {
  complete(req: LlmRequest): Promise<string>
}

/**
 * Live client for an OpenAI-compatible chat completions API on the organisation's INTERNAL endpoint.
 * The URL comes only from LLM_ENDPOINT_URL; there is no default and no external fallback.
 */
export class InternalLlmClient implements LlmClient {
  constructor(private cfg: Config) {
    if (!cfg.LLM_ENDPOINT_URL || !cfg.LLM_MODEL) throw new Error('LLM_ENDPOINT_URL and LLM_MODEL must be set for LLM_MODE=live')
  }
  async complete(req: LlmRequest): Promise<string> {
    const url = `${this.cfg.LLM_ENDPOINT_URL!.replace(/\/+$/, '')}/chat/completions`
    const messages = [
      { role: 'system', content: req.system },
      { role: 'user', content: req.retryNote ? `${req.user}\n\n${req.retryNote}` : req.user },
    ]
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.cfg.LLM_API_KEY ? { authorization: `Bearer ${this.cfg.LLM_API_KEY}` } : {}),
      },
      body: JSON.stringify({ model: this.cfg.LLM_MODEL, messages, temperature: 0.2, response_format: { type: 'json_object' } }),
      signal: AbortSignal.timeout(this.cfg.LLM_TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`LLM endpoint returned HTTP ${res.status}`)
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] }
    const content = body.choices?.[0]?.message?.content
    if (!content) throw new Error('LLM endpoint returned no content')
    return content
  }
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)

/** Deterministic sample output so the app can be developed and demoed with no LLM access. */
export class MockLlmClient implements LlmClient {
  async complete(req: LlmRequest): Promise<string> {
    if (req.meta.task === 'extract_prior') {
      const sections: Record<string, unknown> = {}
      for (const key of (req.user.match(/Subcategory keys: (.*)/)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
        const h = hash(key)
        sections[key] = {
          impact: 2 + (h % 3), likelihood: 2 + ((h >>> 3) % 3),
          description: 'Sample baseline description extracted in mock mode.', existing_controls: 'Sample baseline controls.',
        }
      }
      return JSON.stringify({ sections })
    }
    const key = req.meta.subcategory ?? 'risk'
    const d = DEMO_CONTENT[key] ?? DEMO_FALLBACK
    const entity = req.meta.entity ?? 'the entity'
    const h = hash(`${entity}|${key}|${req.meta.year ?? ''}`)
    // hardcoded typical ratings, nudged by -1/0/+1 depending on entity and year so BAs and years differ
    const nudge = (n: number) => [-1, 0, 0, 1][n % 4]
    const clamp = (v: number, vals?: number[]) => {
      const lo = vals?.length ? Math.min(...vals) : 1
      const hi = vals?.length ? Math.max(...vals) : 5
      return Math.max(lo, Math.min(hi, v))
    }
    const src = req.meta.sources?.[0] ?? 'the uploaded documents'
    return JSON.stringify({
      example_scenario: d.scenario,
      description: d.description.replace(/\{e\}/g, entity),
      existing_controls: d.controls,
      impact: clamp(d.impact + nudge(h >>> 2), req.meta.impactValues),
      likelihood: clamp(d.likelihood + nudge(h >>> 5), req.meta.likelihoodValues),
      rationale: `${d.rationale} [${src}]`,
      sources: [src],
    })
  }
}

export function createLlmClient(cfg: Config): LlmClient {
  return cfg.LLM_MODE === 'live' ? new InternalLlmClient(cfg) : new MockLlmClient()
}
