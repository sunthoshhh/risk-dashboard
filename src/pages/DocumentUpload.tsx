import { useCallback, useEffect, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { StatusBadge } from '../components/ba'
import { Card, Title } from '../components/ui'
import { functionLink } from './BaGeneration'
import { ApiError, api, type BulkResponse, type BulkResult, type DocKind, type Overview } from '../lib/api'

const KIND_LABEL: Record<DocKind, string> = { dsa: 'DSA', findings: 'Audit findings' }
const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')

const STATUS: Record<BulkResult['status'], { label: string; cls: string }> = {
  stored: { label: 'Stored', cls: 'bg-[#DDF3E4] text-[#1B5E3A]' },
  unmatched: { label: 'Not stored', cls: 'bg-[#FDEAEA] text-[#B71C1C]' },
  skipped: { label: 'Not stored', cls: 'bg-[#FFF3CD] text-[#7A5B00]' },
  failed: { label: 'Not stored', cls: 'bg-[#FDEAEA] text-[#B71C1C]' },
}

/** Mass upload of DSAs and audit findings (for example at the start of a new year). Files are matched by file name. */
export default function DocumentUpload() {
  const [year, setYear] = useState<number | null>(null)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [last, setLast] = useState<BulkResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [showPath, setShowPath] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setOverview(await api.get<Overview>(`/api/ba-overview?year=${year ?? new Date().getFullYear()}`))
    } catch (e) {
      setError(errText(e))
    }
  }, [year])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (overview && year === null) setYear(overview.currentYear)
  }, [overview, year])

  const generating = !!overview?.rows.some((r) => r.generating)
  useEffect(() => {
    if (!generating) return
    const t = setInterval(() => void load(), 1200)
    return () => clearInterval(t)
  }, [generating, load])

  const upload = async (files: File[]) => {
    if (!files.length || !overview) return
    setBusy(true)
    setError(null)
    try {
      setLast(await api.upload<BulkResponse>(`/api/documents/bulk?year=${overview.year}`, files))
      await load()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    void upload([...e.dataTransfer.files])
  }

  const years = overview ? [...new Set([overview.currentYear + 1, overview.currentYear, overview.currentYear - 1, overview.year])].sort((a, b) => b - a) : []
  const stored = last?.results.filter((r) => r.status === 'stored').length ?? 0
  const rejected = (last?.results.length ?? 0) - stored
  const where = (r: BulkResult) => (r.status !== 'stored' ? '–' : showPath ? r.storageKey : `${r.entityName} › ${KIND_LABEL[r.kind!]}`)

  return (
    <main className="mx-auto max-w-[1300px] px-8 py-5">
      <Title sub="Upload many DSAs and audit findings at once. Each file is matched to a function and a document type by its file name, for example DSA_2027_Payroll.docx or Audit_findings_2027_Payroll.xlsx.">
        Document Upload
      </Title>

      <Card className="mb-4 p-5">
        <div className="flex flex-wrap items-start gap-4">
          <label className="text-[12px] font-semibold text-muted">
            Year these documents are for
            <select className="mt-1 block w-[120px] rounded-lg border border-line bg-white px-3 py-2 text-[14px] text-ink" value={overview?.year ?? ''} onChange={(e) => { setOverview(null); setLast(null); setYear(Number(e.target.value)) }}>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex min-h-[96px] flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-4 text-center ${dragging ? 'border-navy bg-[#EEF3FB]' : 'border-[#C9D3E3] bg-[#FAFBFD]'}`}
          >
            <span className="text-[14px] font-semibold text-navy">{busy ? 'Uploading and matching…' : 'Drop files here'}</span>
            <span className="text-[12px] text-muted">Word, Excel or PDF. Select as many as you like.</span>
            <label className="mt-2 cursor-pointer rounded-lg border border-line bg-white px-4 py-1.5 text-[13px] font-semibold text-navy hover:border-[#b9c6da]">
              Choose files…
              <input type="file" multiple accept=".docx,.xlsx,.pdf" disabled={busy || !overview} className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void upload(f) }} />
            </label>
          </div>
        </div>
        {error && <p role="alert" className="mb-0 mt-3 rounded-lg bg-[#FDEAEA] px-3 py-2 text-[13px] text-[#B71C1C]">{error}</p>}
      </Card>

      <div className="mb-3 flex items-center justify-between">
        <span className="text-[13px] text-muted">
          {last ? `${stored} of ${last.results.length} files stored${rejected ? `, ${rejected} not stored` : ''}. ${last.generating ? `${last.generating} BA${last.generating === 1 ? ' is' : 's are'} being generated.` : ''}` : ''}
        </span>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-[#44526A]">
          <input type="checkbox" checked={showPath} onChange={(e) => setShowPath(e.target.checked)} />
          Show full document path
        </label>
      </div>

      {last && (
        <Card className="mb-5 overflow-hidden">
          <div className="bg-[#EEF1F7] px-5 py-2.5 text-[14px] font-bold text-navy">This upload</div>
          <table className="w-full border-collapse text-[14px]">
            <thead>
              <tr className="bg-[#F6F8FB] text-left text-[13px] font-semibold text-header">
                <th className="px-4 py-2">File</th><th className="px-4 py-2">Document</th><th className="px-4 py-2">Belongs to</th>
                <th className="px-4 py-2">{showPath ? 'Full path' : 'Location'}</th><th className="px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {last.results.map((r, i) => (
                <tr key={i} className="border-t border-line align-top">
                  <td className="px-4 py-2.5 font-medium text-ink">{r.file}</td>
                  <td className="px-4 py-2.5">{r.kind ? KIND_LABEL[r.kind] : <span className="text-muted">Unknown</span>}</td>
                  <td className="px-4 py-2.5">{r.entityName ?? <span className="text-muted">No match</span>}</td>
                  <td className={`px-4 py-2.5 text-[13px] text-[#44526A] ${showPath ? 'break-all font-mono text-[12px]' : ''}`}>{where(r)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                    {r.reason && <div className="mt-1 max-w-[320px] text-[12px] text-muted">{r.reason}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Card className="mb-6 overflow-hidden">
        <div className="flex items-center justify-between bg-[#EEF1F7] px-5 py-2.5">
          <span className="text-[14px] font-bold text-navy">Stored documents for {overview?.year ?? ''}</span>
          <span className="text-[12px] text-muted">A BA is generated as soon as a function has both documents.</span>
        </div>
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr className="bg-[#F6F8FB] text-left text-[13px] font-semibold text-header">
              <th className="px-4 py-2">Function</th><th className="px-4 py-2">DSA</th><th className="px-4 py-2">Audit findings</th><th className="px-4 py-2">BA status</th>
            </tr>
          </thead>
          <tbody>
            {!overview && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted">Loading…</td></tr>}
            {overview && overview.rows.length === 0 && <tr><td colSpan={4} className="px-4 py-6 text-center text-muted">No documents stored for {overview.year} yet. Upload some above.</td></tr>}
            {overview?.rows.map((r) => (
              <tr key={r.entityId} className="border-t border-line align-top">
                <td className="px-4 py-2.5"><Link to={functionLink(r, overview.year)} className="font-semibold text-navy no-underline hover:underline">{r.name}</Link></td>
                {(['dsa', 'findings'] as DocKind[]).map((k) => (
                  <td key={k} className="px-4 py-2.5">
                    {r.docs[k] ? (
                      <span className={`text-[#1B5E3A] ${showPath ? 'break-all font-mono text-[12px]' : 'text-[13px]'}`}>✓ {showPath ? r.docs[k]!.storageKey : r.docs[k]!.name}</span>
                    ) : (
                      <span className="inline-flex rounded-full bg-[#FDEAEA] px-2.5 py-0.5 text-[12px] font-semibold text-[#B71C1C]">Missing</span>
                    )}
                  </td>
                ))}
                <td className="px-4 py-2.5"><StatusBadge status={r.displayStatus} title={r.reason ?? undefined} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </main>
  )
}
