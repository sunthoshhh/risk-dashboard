import { BarChart3, FileText, Settings, Target } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { Badge, BackLink, Card, IconDisc, NotFound, PillLink, Title } from '../components/ui'
import { categoryName } from '../data/categories'
import { CURRENT_YEAR } from '../data/projects'
import { severityColors } from '../data/findings'
import {
  formatDate, formatLoss, getCategoryCommentary, getCategoryRecord, getFindings, getIncidents, getProject, routes,
} from '../lib/queries'

export default function Risk() {
  const { projectId, categoryId } = useParams()
  const project = getProject(projectId)
  const rec = project && categoryId ? getCategoryRecord(project.id, categoryId) : undefined
  const commentary = project && categoryId ? getCategoryCommentary(project.id, categoryId) : undefined
  if (!project || !categoryId || !rec || !commentary) return <NotFound />

  const name = categoryName(categoryId)
  const incidents = getIncidents(project.id, categoryId)
  const findings = getFindings(project.id, categoryId)
  const rows: [typeof FileText, string, string][] = [
    [FileText, 'Overview', commentary.overview],
    [Settings, 'Key Assessment Drivers', commentary.drivers],
    [BarChart3, 'Reason for Rating', commentary.reason],
    [Target, 'Management Action Focus', commentary.action],
  ]

  return (
    <main className="mx-auto max-w-[1700px] px-8 py-5">
      <BackLink to={routes.project(project.id)}>Back to project view</BackLink>
      <Title sub={`${project.name} | ${name} | ${CURRENT_YEAR} assessment`}>{name}</Title>

      <Card className="flex items-center justify-between px-5 py-3">
        <div className="flex items-center gap-8 text-[14px] text-muted">
          <span className="flex items-center gap-3">
            Impact <b className="text-[30px] font-bold text-navy">{rec.impact}</b>
          </span>
          <span className="flex items-center gap-3">
            Likelihood <b className="text-[30px] font-bold text-navy">{rec.likelihood}</b>
          </span>
          <span className="h-9 w-px bg-line" />
          <span className="flex items-center gap-3">
            Inherent <Badge rating={rec.rating!} size="lg" />
          </span>
          <span className="h-9 w-px bg-line" />
          <span className="flex items-center gap-3">
            Residual <Badge rating={rec.residualRating!} size="lg" />
          </span>
        </div>
        <PillLink to={routes.history(project.id, categoryId)}>Compare with previous BAs ›</PillLink>
      </Card>

      <div className="mt-4 grid grid-cols-[1.45fr_1fr] gap-4">
        <Card className="px-5 py-4">
          <h2 className="m-0 mb-3 text-[17px] font-bold text-navy">Incidents (last 12 months) · {incidents.length}</h2>
          {incidents.length === 0 ? (
            <p className="m-0 py-6 text-center text-[13px] text-muted">No incidents recorded in the last 12 months.</p>
          ) : (
            <table className="w-full border-collapse text-[14px]">
              <thead>
                <tr className="bg-[#EEF1F7] text-left text-[13px] font-semibold text-ink">
                  <th className="w-[130px] px-3 py-2">Date</th>
                  <th className="px-3 py-2">What happened</th>
                  <th className="w-[80px] px-3 py-2">Loss</th>
                  <th className="w-[170px] px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((i) => (
                  <tr key={i.id} className="border-t border-line align-top">
                    <td className="px-3 py-3 text-[#44526A]">{formatDate(i.date)}</td>
                    <td className="px-3 py-3 leading-snug text-[#44526A]">{i.what}</td>
                    <td className="px-3 py-3 text-[#44526A]">{formatLoss(i.loss)}</td>
                    <td className="px-3 py-3 text-[#44526A]">{i.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="px-5 py-4">
          <h2 className="m-0 mb-3 text-[17px] font-bold text-navy">Audit findings · {findings.length}</h2>
          {findings.length === 0 ? (
            <p className="m-0 py-6 text-center text-[13px] text-muted">No open audit findings for this category.</p>
          ) : (
            <div className="space-y-3">
              {findings.map((f) => {
                const sev = severityColors[f.severity]
                return (
                  <div key={f.id} className="border-l-4 py-1 pl-4" style={{ borderColor: sev.color }}>
                    <div className="flex items-center gap-3">
                      <span className="text-[14px] font-semibold text-navy">{f.id}</span>
                      <span
                        className="inline-flex h-6 items-center rounded-full px-3 text-[12px] font-semibold"
                        style={{ background: sev.color, color: sev.text }}
                      >
                        {f.severity}
                      </span>
                    </div>
                    <p className="m-0 mt-1.5 text-[13px] leading-snug text-[#44526A]">{f.description}</p>
                    <p className="m-0 mt-1 text-[12px] text-muted">
                      {f.status}
                      {f.status === 'Open' && f.dueDate ? ` · due ${formatDate(f.dueDate)}` : ''}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      </div>

      <Card className="mb-6 mt-4 px-5 py-4">
        <h2 className="m-0 mb-3 text-[17px] font-bold text-navy">Assessment Commentary</h2>
        <div className="space-y-4">
          {rows.map(([Icon, label, text]) => (
            <div key={label} className="flex items-start gap-4">
              <IconDisc>
                <Icon size={20} />
              </IconDisc>
              <div className="w-[200px] shrink-0 pt-2.5 text-[14px] font-bold text-navy">{label}</div>
              <p className="m-0 pt-2 text-[13.5px] leading-snug text-[#44526A]">{text}</p>
            </div>
          ))}
        </div>
      </Card>
    </main>
  )
}
