import fs from 'node:fs'
import path from 'node:path'

/** Prompt templates live in editable files (server/prompts/*.md), not in code. Override the folder with PROMPTS_DIR. */
const dir = () => process.env.PROMPTS_DIR ?? path.resolve(process.cwd(), 'server/prompts')

export interface PromptPair {
  system: string
  user: string
}

export function renderPrompt(name: string, vars: Record<string, string>): PromptPair {
  const raw = fs.readFileSync(path.join(dir(), `${name}.md`), 'utf8')
  const [system, user = ''] = raw.split(/^---USER---\s*$/m)
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => vars[k] ?? `{{${k}}}`)
  return { system: fill(system).trim(), user: fill(user).trim() }
}
