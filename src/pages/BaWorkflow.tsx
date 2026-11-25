import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import {
  DirectionBadge, PriorityBadge, ProvenanceTag, StatusBadge, WORKFLOW, btnPrimary, btnSecondary, fmtSize, fmtTime, inputCls,
} from '../components/ba'
import { Card, NotFound } from '../components/ui'
import { ApiError, api, type Ba, type BaFile, type Section } from '../lib/api'

const STEPS = WORKFLOW.split(' → ')

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')

// ---------------------------------------------------------------------------------------------------------------------
// One subcategory: inline editable fields with autosave, provenance tags, regenerate, reviewed tick
// ---------------------------------------------------------------------------------------------------------------------
type Draft = Partial<{ exampleScenario: string; description: string; existingControls: string; rationale: string }>
const SERVER_FIELD: Record<keyof Draft, string> = { exampleScenario: 'example_scenario', description: 'description', existingControls: 'existing_controls', rationale: 'rationale' }

function SectionEditor({ ba, s, showPrior, onSaved, onReload }: { ba: Ba; s: Section; showPrior: boolean; onSaved: (s: Section, at: string) => void; onReload: () => void }) {
  const [draft, setDraft] = useState<Draft>({})
  const draftRef = useRef<Draft>({})
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const disabled = !ba.canEdit

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const sent = draftRef.current
    const keys = Object.keys(sent) as (keyof Draft)[]
    if (!keys.length) return
    setSaving(true)
    try {
      const body = Object.fromEntries(keys.map((k) => [SERVER_FIELD[k], sent[k]]))
      const r = await api.patch<{ savedAt: string; section: Section }>(`/api/bas/${ba.id}/sections/${s.subcategory}`, body)
      // keep anything typed while the request was in flight
      const rest = { ...draftRef.current }
      for (const k of keys) if (rest[k] === sent[k]) delete rest[k]
      draftRef.current = rest
      setDraft(rest)
      setErr(null)
      onSaved(r.section, r.savedAt)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setSaving(false)
    }
  }, [ba.id, s.subcategory, onSaved])

  useEffect(() => () => { clearTimeout(timer.current) }, [])

  const type = (k: keyof Draft, v: string) => {
    draftRef.current = { ...draftRef.current, [k]: v }
    setDraft(draftRef.current)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 900) // autosave
  }
  const patchNow = async (body: Record<string, unknown>) => {
    await flush()
    try {
      const r = await api.patch<{ savedAt: string; section: Section }>(`/api/bas/${ba.id}/sections/${s.subcategory}`, body)
      setErr(null)
      onSaved(r.section, r.savedAt)
    } catch (e) {
      setErr(errText(e))
    }
  }
  const regenerate = async (force = false) => {
    try {
      await api.post(`/api/bas/${ba.id}/sections/${s.subcategory}/regenerate`, { force })
      draftRef.current = {}
      setDraft({})
      onReload()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'WOULD_OVERWRITE_EDITS') {
        if (window.confirm('This section contains your edits. Regenerating will overwrite them. Continue?')) await regenerate(true)
      } else setErr(errText(e))
    }
  }

  const val = <K extends keyof Draft>(k: K, base: string) => draft[k] ?? base
  const prov = (f: string) => <ProvenanceTag value={s.provenance[f]} />
  const text = (k: keyof Draft, label: string, field: string, base: string, rows = 4) => (
    <div className="mb-4">
      <div className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-ink">{label} {prov(field)}</div>
      <textarea value={val(k, base)} disabled={disabled} rows={rows} onChange={(e) => type(k, e.target.value)} onBlur={() => void flush()} className={`${inputCls} resize-y leading-snug`} />
    </div>
  )
  const scale = ba.rating
  const selectCls = `${inputCls} mt-1`

  if (s.genStatus === 'error') {
    return (
      <div className="rounded-lg bg-[#FDEAEA] p-4 text-[13px] text-[#B71C1C]">
        <p className="m-0 mb-3">{s.genError}</p>
        {ba.canEdit && <button type="button" className={btnSecondary} onClick={() => void regenerate(true)}>Regenerate this section</button>}
      </div>
    )
  }
  if (s.genStatus !== 'done') return <p className="m-0 text-[13px] text-muted">{s.genStatus === 'running' ? 'Generating…' : 'Not generated yet.'}</p>

  return (
    <div className={showPrior && ba.prior ? 'grid grid-cols-[1fr_320px] gap-6' : ''}>
      <div>
        <div className="mb-4 rounded-lg bg-[#F4F6FA] p-3 text-[13px] text-[#44526A]">
          <div className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-muted">Definition (standard template, managed by admins)</div>
          {s.definition}
        </div>
        {text('exampleScenario', 'Example scenario', 'example_scenario', s.exampleScenario)}
        {text('description', 'Description', 'description', s.description)}
        {text('existingControls', 'Existing controls', 'existing_controls', s.existingControls)}
        <div className="mb-4 grid grid-cols-3 gap-4">
          <label className="text-[13px] font-semibold">
            <span className="flex items-center gap-2">Impact {prov('impact')}</span>
            <select className={selectCls} disabled={disabled} value={s.impact ?? ''} onChange={(e) => void patchNow({ impact: Number(e.target.value) })}>
              {scale.impact.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-semibold">
            <span className="flex items-center gap-2">Likelihood {prov('likelihood')}</span>
            <select className={selectCls} disabled={disabled} value={s.likelihood ?? ''} onChange={(e) => void patchNow({ likelihood: Number(e.target.value) })}>
              {scale.likelihood.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="text-[13px] font-semibold">
            <span className="flex items-center gap-2">Priority {s.priorityOverridden ? <ProvenanceTag value="edited" /> : <span className="rounded bg-[#EEF1F7] px-1.5 py-0.5 text-[11px] font-semibold text-[#44526A]">From matrix</span>}</span>
            <select className={selectCls} disabled={disabled} value={s.priority ?? ''} onChange={(e) => void patchNow({ priority: e.target.value })}>
              {scale.priorities.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            {s.priorityOverridden && (
              <button type="button" disabled={disabled} onClick={() => void patchNow({ priority: null })} className="mt-1 cursor-pointer text-[12px] font-normal text-navy underline">
                Reset to matrix ({s.derivedPriority})
              </button>
            )}
          </label>
        </div>
        {text('rationale', 'Rationale', 'rationale', s.rationale, 3)}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          <label className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold text-navy">
            <input type="checkbox" className="h-4 w-4" disabled={disabled} checked={s.reviewed} onChange={(e) => void patchNow({ reviewed: e.target.checked })} />
            Reviewed
          </label>
          <div className="flex items-center gap-3 text-[12px] text-muted">
            {saving && 'Saving…'}
            {err && <span role="alert" className="text-[#B71C1C]">{err}</span>}
            {ba.canEdit && <button type="button" className={`${btnSecondary} text-[13px]`} onClick={() => void regenerate()}>Regenerate this section</button>}
          </div>
        </div>
      </div>
      {showPrior && ba.prior && (
        <aside className="rounded-lg border border-line bg-[#FAFBFD] p-4 text-[13px] text-[#44526A]">
          <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-muted">Last year's BA</div>
          <p className="m-0 mb-2 text-[12px] text-muted">{ba.prior.label}</p>
          <div className="mb-2">Impact: <b>{s.change.priorImpact ?? 'n/a'}</b> · Likelihood: <b>{s.change.priorLikelihood ?? 'n/a'}</b></div>
          <div className="mb-3">Priority: {s.change.priorPriority ? <PriorityBadge priority={s.change.priorPriority} list={ba.rating.priorities} /> : 'n/a'}</div>
          <div className="mb-1 font-semibold">Description</div>
          <p className="m-0 mb-3">{s.change.priorDescription || 'n/a'}</p>
          <div className="mb-1 font-semibold">Existing controls</div>
          <p className="m-0">{s.change.priorControls || 'n/a'}</p>
        </aside>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------------------------------
interface Version { version_no: number; reason: string; created_at: string; by: string | null }

export default function BaWorkflow() {
  const { baId } = useParams()
  const { user } = useAuth()
  const [ba, setBa] = useState<Ba | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [showPrior, setShowPrior] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dismissedInputs, setDismissedInputs] = useState(false)

  const load = useCallback(async () => {
    try {
      setBa(await api.get<Ba>(`/api/bas/${baId}`))
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true)
      else setError(errText(e))
    }
  }, [baId])
  useEffect(() => { void load() }, [load])

  const running = !!ba && (ba.generationState === 'running' || ba.sections.some((s) => s.genStatus === 'running'))
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => void load(), 1500)
    return () => clearInterval(t)
  }, [running, load])

  const onSaved = useCallback((section: Section, at: string) => {
    setBa((b) => (b ? { ...b, lastAutosaveAt: at, sections: b.sections.map((x) => (x.subcategory === section.subcategory ? section : x)) } : b))
  }, [])

  const stats = useMemo(() => {
    if (!ba) return null
    const done = ba.sections.filter((s) => s.genStatus === 'done').length
    return { done, reviewed: ba.sections.filter((s) => s.reviewed).length, total: ba.sections.length, errors: ba.sections.filter((s) => s.genStatus === 'error').length }
  }, [ba])

  if (notFound) return <NotFound />
  if (!ba || !stats) return <div className="p-10 text-muted">{error ?? 'Loading…'}</div>

  const hasContent = stats.done > 0 || stats.errors > 0
  const step = ba.status === 'final' ? 3 : running ? 1 : hasContent ? 2 : 0
  const inputsReady = ba.files.some((f) => f.status === 'ingested' && (f.category === 'dsa' || f.category === 'findings'))
  const hasEdits = ba.sections.some((s) => Object.values(s.provenance).some((v) => v === 'edited'))
  const allReviewed = stats.reviewed === stats.total && stats.done === stats.total
  const showInputs = !hasContent || !dismissedInputs

  const generate = async () => {
    if (hasContent && hasEdits && !window.confirm('Regenerating the whole BA will overwrite your edits in every section. Continue?')) return
    setError(null)
    try {
      await api.post(`/api/bas/${ba.id}/generate`)
      await load()
    } catch (e) {
      setError(errText(e))
    }
  }
  const saveDraft = async () => {
    try {
      const r = await api.post<{ savedAt: string }>(`/api/bas/${ba.id}/save-draft`)
      setNotice(`Draft saved at ${new Date(r.savedAt).toLocaleTimeString()}`)
      await load()
    } catch (e) { setError(errText(e)) }
  }
  const finalise = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.post(`/api/bas/${ba.id}/finalise`, { confirm: true })
      setConfirm(false)
      await load()
    } catch (e) { setError(errText(e)) } finally { setBusy(false) }
  }
  const reopen = async () => {
    if (!window.confirm('Reopen this final BA for editing? It will return to "In review". The reference number is kept.')) return
    try { await api.post(`/api/bas/${ba.id}/reopen`); await load() } catch (e) { setError(errText(e)) }
  }
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const dl = (fmt: 'docx' | 'xlsx', version?: number) => `/api/bas/${ba.id}/export?format=${fmt}${version ? `&version=${version}` : ''}`

  return (
    <main className="mx-auto max-w-[1700px] px-8 py-5">
      <Link to="/ba" className="mb-2 inline-block text-[13px] font-semibold text-navy hover:underline">‹ Back to BA Generation</Link>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 text-[28px] font-bold leading-tight text-navy">{ba.entity.name} – {ba.year}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-[13px] text-muted">
            <StatusBadge status={ba.status} />
            {ba.refNumber && <b className="text-ink">{ba.refNumber}</b>}
            <span>Owner: {ba.owner.name}</span>
            <span>Last saved: {fmtTime(ba.lastAutosaveAt ?? ba.updatedAt)}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {ba.status !== 'final' && hasContent && (
            <>
              <a className={`${btnSecondary} no-underline`} href={dl('docx')}>Download draft (Word)</a>
              <a className={`${btnSecondary} no-underline`} href={dl('xlsx')}>Download draft (Excel)</a>
            </>
          )}
          {ba.canEdit && hasContent && <button type="button" className={btnPrimary} onClick={saveDraft}>Save draft</button>}
        </div>
      </div>

      {/* Workflow */}
      <ol className="m-0 mb-4 flex list-none flex-wrap items-center gap-2 p-0 text-[13px]">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span className={`flex items-center gap-2 rounded-full px-3 py-1.5 font-semibold ${i === step ? 'bg-navy text-white' : i < step ? 'bg-[#DDF3E4] text-[#1B5E3A]' : 'bg-[#E8ECF2] text-[#6B7A90]'}`}>
              <span>{i < step ? '✓' : i + 1}</span>{label}
            </span>
            {i < STEPS.length - 1 && <span className="text-muted">→</span>}
          </li>
        ))}
      </ol>

      {error && <p role="alert" className="mb-4 mt-0 rounded-lg bg-[#FDEAEA] px-4 py-2 text-[13px] text-[#B71C1C]">{error}</p>}
      {notice && <p className="mb-4 mt-0 rounded-lg bg-[#DDF3E4] px-4 py-2 text-[13px] text-[#1B5E3A]">{notice}</p>}
      {!ba.canEdit && ba.status !== 'final' && <p className="mb-4 mt-0 rounded-lg bg-[#FFF3CD] px-4 py-2 text-[13px] text-[#7A5B00]">You can view this BA, but only its owner ({ba.owner.name}) or an admin can edit it.</p>}

      {/* Step 1: the stored documents this BA was generated from (read only) */}
      {ba.status !== 'final' && (
        <Card className="mb-4 p-5">
          <div className="flex items-center justify-between">
            <h2 className="m-0 text-[17px] font-bold text-navy">1. Documents this BA was generated from</h2>
            {hasContent && <button type="button" className="cursor-pointer text-[13px] text-navy underline" onClick={() => setDismissedInputs(!dismissedInputs)}>{dismissedInputs ? 'Show documents' : 'Hide documents'}</button>}
          </div>
          {showInputs && (
            <>
              <ul className="m-0 mt-3 list-none space-y-1.5 p-0">
                {ba.files.map((f) => (
                  <li key={f.id} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[13px]">
                    <span>
                      <span className="mr-2 rounded bg-[#EEF1F7] px-1.5 py-0.5 text-[11px] font-semibold uppercase text-muted">{f.category === 'dsa' ? 'DSA' : f.category === 'findings' ? 'Findings' : 'Prior'}</span>
                      {f.original_name}
                    </span>
                    <span className="text-[12px] text-[#1B5E3A]">Retrieved from storage ({f.extracted_chars.toLocaleString()} characters read)</span>
                  </li>
                ))}
                <li className="rounded-lg border border-line px-3 py-2 text-[13px]">
                  Last year's BA:{' '}
                  {ba.prior ? <span className="text-[#1B5E3A]">✓ {ba.prior.label}{!ba.prior.hasRatings && ' (text only, so change arrows show n/a)'}</span> : <span className="text-[#7A5B00]">none found for {ba.year - 1}, so there is no baseline to compare with</span>}
                </li>
              </ul>
              {ba.canEdit && (
                <div className="mt-4 flex items-center gap-3">
                  <button type="button" className={btnPrimary} disabled={!inputsReady || running} onClick={generate}>
                    {running ? 'Regenerating…' : 'Regenerate this BA from the stored documents'}
                  </button>
                  <span className="text-[12px] text-muted">Replaces the generated text and your edits in every section.</span>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {/* Step 2: progress */}
      {running && (
        <Card className="mb-4 p-5">
          <h2 className="m-0 mb-3 text-[17px] font-bold text-navy">2. Generating – {stats.done} of {stats.total} sections done</h2>
          <div className="grid grid-cols-5 gap-2">
            {ba.sections.map((s) => (
              <div key={s.subcategory} className="rounded-lg border border-line px-3 py-2 text-[12px]">
                <div className="truncate font-semibold text-ink">{s.name}</div>
                <div className={s.genStatus === 'done' ? 'text-[#1B5E3A]' : s.genStatus === 'error' ? 'text-[#B71C1C]' : 'text-muted'}>
                  {s.genStatus === 'done' ? '✓ Done' : s.genStatus === 'error' ? 'Failed' : s.genStatus === 'running' ? 'Working…' : 'Waiting'}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Step 3: review */}
      {hasContent && !running && (
        <>
          <Card className="mb-4 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="m-0 text-[17px] font-bold text-navy">3. Review and edit – {stats.reviewed} of {stats.total} reviewed</h2>
              <div className="flex items-center gap-4 text-[13px]">
                {ba.prior && (
                  <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={showPrior} onChange={(e) => setShowPrior(e.target.checked)} /> Show last year's BA alongside</label>
                )}
                <button type="button" className="cursor-pointer text-navy underline" onClick={() => setOpen(open.size ? new Set() : new Set(ba.sections.map((s) => s.subcategory)))}>
                  {open.size ? 'Collapse all' : 'Expand all'}
                </button>
              </div>
            </div>
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="bg-[#EEF1F7] text-left text-[13px] font-semibold">
                  <th className="px-3 py-2">Subcategory</th><th className="px-3 py-2">Impact</th><th className="px-3 py-2">Likelihood</th>
                  <th className="px-3 py-2">Priority</th><th className="px-3 py-2">Change vs last year</th><th className="px-3 py-2">Review status</th>
                </tr>
              </thead>
              <tbody>
                {ba.sections.map((s) => (
                  <tr key={s.subcategory} className="row-hover border-t border-line" onClick={() => { toggle(s.subcategory); document.getElementById(`sec-${s.subcategory}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}>
                    <td className="px-3 py-2 font-medium text-navy">{s.name}</td>
                    <td className="px-3 py-2">{s.impact ?? '–'}</td>
                    <td className="px-3 py-2">{s.likelihood ?? '–'}</td>
                    <td className="px-3 py-2"><PriorityBadge priority={s.priority} list={ba.rating.priorities} /></td>
                    <td className="px-3 py-2"><DirectionBadge direction={s.change.direction} /></td>
                    <td className="px-3 py-2 text-[13px]">
                      {s.genStatus === 'error' ? <span className="text-[#B71C1C]">Generation failed</span> : s.reviewed ? <span className="text-[#1B5E3A]">✓ Reviewed</span> : <span className="text-muted">Pending review</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="mb-4 space-y-3">
            {ba.sections.map((s, i) => (
              <Card key={s.subcategory} className="overflow-hidden">
                <button id={`sec-${s.subcategory}`} type="button" onClick={() => toggle(s.subcategory)} className="flex w-full cursor-pointer items-center justify-between bg-white px-5 py-3 text-left">
                  <span className="flex items-center gap-3">
                    <span className="text-[15px] font-bold text-navy">{i + 1}. {s.name}</span>
                    <PriorityBadge priority={s.priority} list={ba.rating.priorities} />
                    <DirectionBadge direction={s.change.direction} />
                  </span>
                  <span className="flex items-center gap-3 text-[13px] text-muted">
                    {s.reviewed && <span className="text-[#1B5E3A]">✓ Reviewed</span>}
                    <span>{open.has(s.subcategory) ? '▲' : '▼'}</span>
                  </span>
                </button>
                {open.has(s.subcategory) && (
                  <div className="border-t border-line px-5 py-4">
                    <SectionEditor ba={ba} s={s} showPrior={showPrior} onSaved={onSaved} onReload={load} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}

      {/* Step 4: finalise / download */}
      {hasContent && !running && (
        <Card className="mb-4 p-5">
          <h2 className="m-0 mb-3 text-[17px] font-bold text-navy">4. Finalise and download</h2>
          {ba.status === 'final' ? (
            <div>
              <p className="m-0 mb-3 text-[14px]">
                <b>{ba.refNumber}</b> – finalised by {ba.finalisedBy} on {fmtTime(ba.finalisedAt)}. This BA is locked.
              </p>
              <div className="flex gap-2">
                <a className={`${btnPrimary} no-underline`} href={dl('docx')}>Download Word</a>
                <a className={`${btnPrimary} no-underline`} href={dl('xlsx')}>Download Excel</a>
                {user?.role === 'admin' && <button type="button" className={btnSecondary} onClick={reopen}>Reopen (admin)</button>}
              </div>
            </div>
          ) : ba.canEdit ? (
            <div>
              {!allReviewed && <p className="m-0 mb-3 text-[13px] text-muted">All {stats.total} subcategories must be generated and ticked as reviewed before you can finalise ({stats.reviewed} of {stats.total} reviewed).</p>}
              <label className="flex cursor-pointer items-center gap-2 text-[14px]">
                <input type="checkbox" disabled={!allReviewed} checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
                I confirm this BA has been reviewed and is ready to finalise.
              </label>
              <button type="button" className={`${btnPrimary} mt-3`} disabled={!allReviewed || !confirm || busy} onClick={finalise}>{busy ? 'Finalising…' : 'Finalise BA'}</button>
            </div>
          ) : <p className="m-0 text-[13px] text-muted">Only the owner or an admin can finalise this BA.</p>}

          <details className="mt-4" onToggle={async (e) => { if ((e.target as HTMLDetailsElement).open && !versions) setVersions((await api.get<{ items: Version[] }>(`/api/bas/${ba.id}/versions`)).items) }}>
            <summary className="cursor-pointer text-[13px] font-semibold text-navy">Version history</summary>
            <table className="mt-2 w-full text-[13px]">
              <tbody>
                {(versions ?? []).map((v) => (
                  <tr key={v.version_no} className="border-t border-line">
                    <td className="py-1.5">v{v.version_no}</td><td>{v.reason}</td><td>{v.by ?? 'system'}</td><td>{fmtTime(v.created_at)}</td>
                    <td className="text-right"><a className="text-navy underline" href={dl('docx', v.version_no)}>Word</a> · <a className="text-navy underline" href={dl('xlsx', v.version_no)}>Excel</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Card>
      )}
    </main>
  )
}
