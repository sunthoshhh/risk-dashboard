// Shared domain constants for the BA module.

export const SUBCATEGORIES = [
  { key: 'human-resource', name: 'Human Resource' },
  { key: 'process-management', name: 'Process Management' },
  { key: 'data-management', name: 'Data Management' },
  { key: 'information-security', name: 'Information Security' },
  { key: 'technology', name: 'Technology' },
  { key: 'legal-regulatory', name: 'Legal and Regulatory' },
  { key: 'business-continuity', name: 'Business Continuity' },
  { key: 'third-party', name: 'Third Party' },
  { key: 'fraud', name: 'Fraud' },
  { key: 'physical-workplace-safety', name: 'Physical and Workplace Safety' },
] as const

export type SubcategoryKey = (typeof SUBCATEGORIES)[number]['key']
export const SUBCATEGORY_KEYS = SUBCATEGORIES.map((s) => s.key) as SubcategoryKey[]
export const subcategoryName = (key: string) => SUBCATEGORIES.find((s) => s.key === key)?.name ?? key

export const DEFAULT_DEFINITIONS: Record<SubcategoryKey, string> = {
  'human-resource':
    'Risk of loss from inadequate staffing, skills gaps, key person dependency, poor conduct or ineffective people management.',
  'process-management':
    'Risk of loss from failed, inefficient or poorly designed processes, including errors in execution and weak process controls.',
  'data-management':
    'Risk of loss from inaccurate, incomplete, poorly governed or improperly retained data.',
  'information-security':
    'Risk of loss from unauthorised access, disclosure, modification or destruction of information.',
  technology: 'Risk of loss from failures, outages or inadequate performance of IT systems and infrastructure.',
  'legal-regulatory':
    'Risk of loss from non-compliance with laws, regulations, contractual obligations or regulatory expectations.',
  'business-continuity':
    'Risk of loss from disruption to critical operations and inability to recover within acceptable timeframes.',
  'third-party':
    'Risk of loss from the failure or poor performance of vendors, outsourced service providers or other external parties.',
  fraud:
    'Risk of loss from intentional acts by internal or external parties to deceive, misappropriate assets or circumvent controls.',
  'physical-workplace-safety':
    'Risk of loss from damage to physical assets, unsafe working conditions or harm to staff and visitors.',
}

/** Editable text/rating fields of a section, used for provenance tracking. */
export const EDITABLE_FIELDS = [
  'definition', // admin-managed template text; auditors may still tailor it per BA
  'example_scenario',
  'description',
  'existing_controls',
  'impact',
  'likelihood',
  'priority',
  'rationale',
] as const
export type EditableField = (typeof EDITABLE_FIELDS)[number]

export type Provenance = 'ai' | 'edited'
export type BaStatus = 'draft' | 'in_review' | 'final'
export type Role = 'admin' | 'auditor'
export type FileCategory = 'dsa' | 'findings' | 'prior'

/** Rating scales and priority matrix: defaults only, the live values are stored in settings. */
export interface ScaleItem {
  value: number
  label: string
}
export interface RatingConfig {
  impact: ScaleItem[]
  likelihood: ScaleItem[]
  priorities: string[] // ordered lowest -> highest
  /** matrix[impactIndex][likelihoodIndex] = priority label, indexes follow the order of the scale arrays */
  matrix: string[][]
}

export const DEFAULT_RATING_CONFIG: RatingConfig = {
  impact: [
    { value: 1, label: '1 - Insignificant' },
    { value: 2, label: '2 - Minor' },
    { value: 3, label: '3 - Moderate' },
    { value: 4, label: '4 - Major' },
    { value: 5, label: '5 - Severe' },
  ],
  likelihood: [
    { value: 1, label: '1 - Rare' },
    { value: 2, label: '2 - Unlikely' },
    { value: 3, label: '3 - Possible' },
    { value: 4, label: '4 - Likely' },
    { value: 5, label: '5 - Almost certain' },
  ],
  priorities: ['Low', 'Medium', 'High', 'Critical'],
  // rows = impact 1..5, columns = likelihood 1..5
  matrix: [
    ['Low', 'Low', 'Low', 'Medium', 'Medium'],
    ['Low', 'Low', 'Medium', 'Medium', 'High'],
    ['Low', 'Medium', 'Medium', 'High', 'High'],
    ['Medium', 'Medium', 'High', 'High', 'Critical'],
    ['Medium', 'High', 'High', 'Critical', 'Critical'],
  ],
}

/** Reference number format. Tokens: {year}, {seq:N} (zero-padded to N digits). */
export const DEFAULT_REFERENCE_FORMAT = 'BA-{seq:4}/{year}'

export const FILE_LIMITS = {
  extensions: ['.docx', '.xlsx', '.pdf'] as const,
}
