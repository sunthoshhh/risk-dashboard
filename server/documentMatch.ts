// Matches an uploaded file name to a document type (DSA / audit findings) and a function. Pure logic, no imports,
// so the browser demo build uses exactly the same rules as the server.

export type DocKind = 'dsa' | 'findings'
export interface EntityRef {
  id: string
  name: string
}
export interface FileMatch {
  kind: DocKind | null
  entity: EntityRef | null
  /** a 4-digit year found in the file name, if any */
  fileYear: number | null
  /** why the file could not be fully matched */
  reason: string | null
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const KIND_WORDS = /\b(dsa|self assessment|self-assessment|findings?|audit findings?|audit)\b/g
const STOP = new Set(['and', 'the', 'of', 'to', 'for', 'a', 'v1', 'v2', 'final', 'draft', 'copy'])

export function classifyFilename(filename: string, entities: EntityRef[]): FileMatch {
  const base = filename.replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]{1,5}$/, '')
  const n = norm(base)
  const fileYear = Number(n.match(/\b(20\d{2})\b/)?.[1]) || null
  const kind: DocKind | null = /\bfindings?\b/.test(n) ? 'findings' : /\b(dsa|self assessment)\b/.test(n) ? 'dsa' : null

  // 1. the function's full name (or id) appears in the file name: longest wins
  const padded = ` ${n} `
  const full = entities
    .flatMap((e) => [{ e, key: norm(e.name) }, { e, key: norm(e.id) }])
    .filter((x) => x.key && padded.includes(` ${x.key} `))
    .sort((a, b) => b.key.length - a.key.length)[0]?.e

  let entity: EntityRef | null = full ?? null
  let reason: string | null = null
  if (!entity) {
    // 2. what is left of the name (without type words, year, filler) must fit inside exactly one function's name
    const rest = n.replace(KIND_WORDS, ' ').replace(/\b20\d{2}\b/g, ' ').split(' ').filter((t) => t && !STOP.has(t))
    if (rest.length) {
      const hits = entities.filter((e) => {
        const words = new Set(norm(e.name).split(' '))
        return rest.every((t) => words.has(t))
      })
      if (hits.length === 1) entity = hits[0]
      else if (hits.length > 1) reason = `The name fits several functions (${hits.slice(0, 3).map((h) => h.name).join(', ')}${hits.length > 3 ? ', …' : ''}). Add more of the function name.`
    }
    if (!entity && !reason) reason = 'No function name found in the file name.'
  }
  if (!kind && !reason) reason = 'Could not tell if this is a DSA or audit findings. Put "DSA" or "findings" in the file name.'
  return { kind, entity, fileYear, reason }
}
