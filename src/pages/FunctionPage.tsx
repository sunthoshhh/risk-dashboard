import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { StatusBadge, btnSecondary, fmtTime } from '../components/ba'
import { Card, NotFound, Title } from '../components/ui'
import { ApiError, api, type DocKind, type Overview, type OverviewRow } from '../lib/api'

const KIND_LABEL: Record<DocKind, string> = { dsa: 'DSA', findings: 'Audit findings' }
const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')

/** A function that has no BA yet because a document is missing. Upload the missing file(s) here; the BA is then generated. */
export default function FunctionPage() {
  const { entityId } = useParams()
  const [params] = useSearchParams()
  const year = Number(params.get('year')) || new Date().getFullYear()
  const [row, setRow] = useState<OverviewRow | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [uploading, setUploading] = useState<DocKind | null>(null)

  const load = useCallback(async () => {
    try {
      const o = await api.get<Overview>(`/api/ba-overview?year=${year}`)
      setRow(o.rows.find((r) => r.entityId === entityId) ?? null)
    } catch (e) {
      setError(errText(e))
    }
  }, [entityId, year])
  useEffect(() => { void load() }, [load])

  // after an upload the BA is generated in the background; keep checking until it exists
  const waiting = !!row && (row.generating || (!row.ba && row.missing.length === 0))
  useEffect(() => {
    if (!waiting) return
    const t = setInterval(() => void load(), 1200)
    return () => clearInterval(t)
  }, [waiting, load])

  const upload = async (kind: DocKind, file: File | undefined) => {
    if (!file || !row) return
    setUploading(kind)
    setError(null)
    try {
      const res = await api.upload<{ stored: { storageKey: string }; generating: boolean }>(`/api/entities/${row.entityId}/documents?year=${year}&kind=${kind}`, [file])
      setNotice(`${KIND_LABEL[kind]} saved to storage at ${res.stored.storageKey}.${res.generating ? ' Both documents are in, so the BA is being generated.' : ' Upload the other missing document to generate the BA.'}`)
      await load()
    } catch (e) {
      setError(errText(e))
    } finally {
      setUploading(null)
    }
  }

  if (row === undefined) return <div className="p-10 text-muted">{error ?? 'Loading…'}</div>
  if (row === null) return <NotFound />
  if (row.ba && !row.generating) return <Navigate to={`/ba/${row.ba.id}`} replace />

  return (
    <main className="mx-auto max-w-[900px] px-8 py-5">
      <Link to="/ba" className="mb-2 inline-block text-[13px] font-semibold text-navy hover:underline">‹ Back to BA Generation</Link>
      <Title sub={`${row.department ?? ''} | ${year} assessment`}>{row.name}</Title>
      <Card className="p-5">
        <div className="mb-3 flex items-center gap-3">
          <StatusBadge status={row.displayStatus} />
          <span className="text-[14px] text-[#44526A]">{row.generating ? 'Generating the BA from the stored documents…' : row.reason}</span>
        </div>
        <h2 className="m-0 mb-2 text-[16px] font-bold text-navy">Documents in storage</h2>
        <ul className="m-0 list-none space-y-2 p-0">
          {(['dsa', 'findings'] as DocKind[]).map((k) => {
            const d = row.docs[k]
            return (
              <li key={k} className="flex items-center justify-between gap-4 rounded-lg border border-line px-4 py-3 text-[14px]">
                <span>
                  <span className="font-semibold text-ink">{KIND_LABEL[k]}</span>
                  {d ? (
                    <span className="block text-[12px] text-[#1B5E3A]">✓ {d.name} <span className="text-muted">({d.storageKey}, {fmtTime(d.uploadedAt)})</span></span>
                  ) : (
                    <span className="block text-[12px] font-semibold text-[#B71C1C]">Missing</span>
                  )}
                </span>
                {!d && (
                  <label className={`${btnSecondary} shrink-0 text-[13px]`}>
                    {uploading === k ? 'Uploading…' : `Upload ${KIND_LABEL[k]}`}
                    <input type="file" accept=".docx,.xlsx,.pdf" className="hidden" disabled={!!uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void upload(k, f) }} />
                  </label>
                )}
              </li>
            )
          })}
        </ul>
        <p className="mb-0 mt-3 text-[12px] text-muted">Word, Excel or PDF. The file is stored with the other documents for this function and year, and the BA is generated as soon as both are present.</p>
        {error && <p role="alert" className="mb-0 mt-3 rounded-lg bg-[#FDEAEA] px-3 py-2 text-[13px] text-[#B71C1C]">{error}</p>}
        {notice && <p className="mb-0 mt-3 rounded-lg bg-[#DDF3E4] px-3 py-2 text-[13px] text-[#1B5E3A]">{notice}</p>}
      </Card>
    </main>
  )
}
