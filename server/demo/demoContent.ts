// Hardcoded sample wording used by the mock LLM and the demo seed. No real model is involved.

export interface DemoSection {
  scenario: string
  /** `{e}` is replaced with the entity name */
  description: string
  controls: string
  rationale: string
  /** typical impact / likelihood (1-5) before per-entity variation */
  impact: number
  likelihood: number
}

export const DEMO_CONTENT: Record<string, DemoSection> = {
  'human-resource': {
    scenario: 'A long-serving specialist leaves at short notice and the remaining team cannot cover their duties, delaying month-end deliverables and increasing error rates.',
    description: '{e} relies on a small number of experienced staff for critical tasks. The DSA notes vacancies in key roles and limited documented back-up arrangements, and findings highlight uneven completion of mandatory training.',
    controls: 'Annual succession review, role-based procedure manuals, mandatory training tracking by line managers and quarterly headcount reporting to senior management.',
    rationale: 'Key-person dependency is described in the DSA, and the findings report training gaps. Ratings are moderate because workforce reporting exists and vacancies are being actively filled.',
    impact: 3, likelihood: 3,
  },
  'process-management': {
    scenario: 'A manual approval step is skipped during a busy period, so an error passes through without a second review and is only found when a downstream report fails to reconcile.',
    description: 'Core processes in {e} depend on manual hand-offs and spreadsheet-based checks. Audit findings note inconsistent approval routing and undocumented exception handling across teams.',
    controls: 'Documented procedures, maker-checker approvals for high-value items, monthly reconciliations and exception logs reviewed by team leads.',
    rationale: 'The findings report approval workflow gaps and informal exception handling. Impact is higher because errors affect reporting accuracy; likelihood reflects repeated observations across periods.',
    impact: 4, likelihood: 4,
  },
  'data-management': {
    scenario: 'Duplicate or outdated records in a master list lead to mismatched figures between two reports prepared from the same source.',
    description: '{e} maintains master and reference data across several files and systems. The DSA identifies no single data owner, and findings point to incomplete periodic data cleansing.',
    controls: 'Data entry validation rules, monthly reconciliation to source systems and restricted write access to master records.',
    rationale: 'Data ownership is unclear per the DSA and cleansing is irregular per the findings. Rated moderate because validation and reconciliation controls catch most issues before reporting.',
    impact: 3, likelihood: 3,
  },
  'information-security': {
    scenario: 'A departed employee retains access to a shared finance folder for several days because the leaver checklist is not completed promptly.',
    description: 'Access to {e} applications and shared folders is managed through requests approved by line managers. The findings note delays in quarterly user access reviews and limited monitoring of privileged accounts.',
    controls: 'Role-based access, manager approval for access requests, password policy, quarterly access reviews and annual security awareness training.',
    rationale: 'User access reviews were late according to the findings; the DSA confirms role-based access is in place. Likelihood is moderate, impact is driven by the sensitivity of the information held.',
    impact: 3, likelihood: 3,
  },
  technology: {
    scenario: 'An unplanned outage of a core application stops processing for half a day and teams fall back to manual workarounds that increase the chance of errors.',
    description: '{e} depends on a small number of core applications supported by a limited IT team. The DSA lists ageing components and manual interfaces; no major outages were recorded in the period.',
    controls: 'Vendor support contracts, scheduled backups with periodic restore tests, change approval process and system monitoring alerts.',
    rationale: 'The DSA describes ageing components and manual interfaces, while backup and change controls are documented. Rated moderate: failure would be disruptive but has been infrequent.',
    impact: 3, likelihood: 2,
  },
  'legal-regulatory': {
    scenario: 'A new regulatory requirement is published but not assigned to an owner, so the required change is implemented after the deadline.',
    description: '{e} must meet several reporting and compliance obligations. The findings note that new requirements are not consistently logged and that evidence of compliance checks is not always retained.',
    controls: 'Compliance calendar, designated compliance contact, periodic self-assessments and legal review of significant changes.',
    rationale: 'The findings show gaps in tracking new requirements. Impact is higher because of regulatory scrutiny; likelihood is limited by the compliance calendar and contact.',
    impact: 4, likelihood: 2,
  },
  'business-continuity': {
    scenario: 'The primary office is unavailable for several days and recovery steps for critical tasks have not been tested, extending the disruption.',
    description: 'Continuity plans for {e} exist but have not been refreshed for recent process changes. The DSA notes that recovery procedures were last tested more than a year ago.',
    controls: 'Business continuity plan, contact lists, remote-working capability and annual plan review.',
    rationale: 'The DSA reports that testing is overdue. Likelihood of a major disruption is low, but the impact on critical operations would be significant if recovery steps are unproven.',
    impact: 4, likelihood: 2,
  },
  'third-party': {
    scenario: 'A key service provider misses an agreed deadline and does not notify the entity, so a downstream deliverable is late.',
    description: '{e} uses external providers for specialised services. The DSA lists the providers, while findings note that performance against agreed service levels is not reported centrally.',
    controls: 'Contracts with service levels, initial due diligence, named relationship owners and annual provider reviews for critical suppliers.',
    rationale: 'Provider oversight exists but monitoring is uneven per the findings. Rated moderate: dependence is limited to a few providers with contracts in place.',
    impact: 3, likelihood: 3,
  },
  fraud: {
    scenario: 'A fictitious payee is added to a payment list and a small series of payments is released before the pattern is noticed.',
    description: '{e} handles payments and approvals that could be targeted for misappropriation. Findings note segregation-of-duties conflicts for a few approvers and limited monitoring of unusual transactions.',
    controls: 'Segregation of duties, dual approval above set limits, bank detail change verification and an anonymous reporting line.',
    rationale: 'Segregation-of-duties conflicts are reported in the findings; dual approval and verification controls are described in the DSA. Impact is high for a successful attempt, likelihood is reduced by the preventive controls.',
    impact: 4, likelihood: 2,
  },
  'physical-workplace-safety': {
    scenario: 'A visitor enters a restricted records area unescorted because the access log was not completed at reception.',
    description: 'Physical access to {e} work areas is controlled by badge access and reception procedures. Findings note minor housekeeping observations such as incomplete visitor logs.',
    controls: 'Badge access, visitor registration, clear-desk reminders, emergency evacuation drills and first-aid arrangements.',
    rationale: 'Only minor observations are reported in the findings and the DSA confirms standard access controls. Both impact and likelihood are low.',
    impact: 2, likelihood: 2,
  },
}

export const DEMO_FALLBACK: DemoSection = DEMO_CONTENT['process-management']
