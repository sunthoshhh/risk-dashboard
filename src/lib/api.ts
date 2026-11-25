export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  // Demo build (VITE_MOCK=true): an in-browser fake server, no network. Dead code in normal builds.
  if (import.meta.env.VITE_MOCK === 'true') {
    const { mockRequest } = await import('../mock/mockApi')
    return (await mockRequest(method, url, body as never)) as T
  }
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'x-requested-with': 'ba-app', ...(body && !isForm ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
  })
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const d = data as { error?: string; code?: string } | null
    throw new ApiError(res.status, d?.error ?? `Request failed (${res.status})`, d?.code)
  }
  return data as T
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  patch: <T>(url: string, body: unknown) => request<T>('PATCH', url, body),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  del: <T>(url: string) => request<T>('DELETE', url),
  upload: <T>(url: string, files: File[]) => {
    const fd = new FormData()
    for (const f of files) fd.append('file', f)
    return request<T>('POST', url, fd)
  },
}

// ---- Types shared with the server ------------------------------------------------------------------------------

export interface ScaleItem { value: number; label: string }
export interface RatingConfig { impact: ScaleItem[]; likelihood: ScaleItem[]; priorities: string[]; matrix: string[][] }
export type BaStatus = 'draft' | 'in_review' | 'final'
export type Direction = 'up' | 'down' | 'same' | 'na'

export interface Section {
  subcategory: string
  name: string
  definition: string
  exampleScenario: string
  description: string
  existingControls: string
  impact: number | null
  likelihood: number | null
  priority: string | null
  derivedPriority: string | null
  priorityOverridden: boolean
  rationale: string
  provenance: Record<string, 'ai' | 'edited'>
  reviewed: boolean
  genStatus: 'pending' | 'running' | 'done' | 'error'
  genError: string | null
  change: {
    direction: Direction
    priorImpact: number | null
    priorLikelihood: number | null
    priorPriority: string | null
    priorDescription: string
    priorControls: string
  }
}

export interface BaFile {
  id: number
  category: 'dsa' | 'findings' | 'prior'
  original_name: string
  size: number
  extracted_chars: number
  status: 'ingested' | 'failed'
  error: string | null
}

export interface Ba {
  id: number
  entity: { id: string; name: string; department: string | null }
  year: number
  status: BaStatus
  refNumber: string | null
  owner: { id: number; name: string }
  generationState: string
  createdAt: string
  updatedAt: string
  lastAutosaveAt: string | null
  finalisedAt: string | null
  finalisedBy: string | null
  canEdit: boolean
  prior: { source: 'library' | 'upload' | 'dms'; label: string; hasRatings: boolean } | null
  rating: RatingConfig
  sections: Section[]
  files: BaFile[]
}

export interface Me { id: number; username: string; displayName: string; role: 'admin' | 'auditor'; mustChangePassword: boolean }

export type DocKind = 'dsa' | 'findings'
export type DisplayStatus = 'created' | 'in_review' | 'finalised' | 'error'
export interface OverviewRow {
  entityId: string
  name: string
  department: string | null
  docs: Record<DocKind, { name: string; uploadedAt: string; storageKey: string } | null>
  missing: DocKind[]
  displayStatus: DisplayStatus
  reason: string | null
  generating: boolean
  ba: {
    id: number; status: string; refNumber: string | null; owner: string; updatedAt: string; modifiedBy: string | null
    sectionsDone: number; sectionsFailed: number; total: number; highestPriority: string | null; canEdit: boolean; canDelete: boolean
  } | null
}
export interface Overview {
  year: number
  currentYear: number
  priorities: string[]
  rows: OverviewRow[]
}

export interface BulkResult {
  file: string
  kind: DocKind | null
  entityId: string | null
  entityName: string | null
  status: 'stored' | 'unmatched' | 'skipped' | 'failed'
  reason: string | null
  storageKey: string | null
}
export interface BulkResponse {
  year: number
  results: BulkResult[]
  stored: number
  generating: number
}
