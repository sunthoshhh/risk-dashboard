import ExcelJS from 'exceljs'
import type { Snapshot } from '../bas.js'

const labelOf = (scale: { value: number; label: string }[], v: number | null) =>
  v == null ? '' : (scale.find((s) => s.value === v)?.label ?? String(v))
const CHANGE = { up: 'Up', down: 'Down', same: 'Unchanged', na: 'n/a' } as const

/**
 * Excel export: Summary + Detail sheets. Drafts carry a red DRAFT banner and a DRAFT print header.
 * PLACEHOLDER: applying a company Excel template is not implemented; only the Word template is configurable in this version.
 */
export async function renderXlsx(s: Snapshot): Promise<Buffer> {
  const draft = s.ba.status !== 'final'
  const wb = new ExcelJS.Workbook()
  wb.creator = s.ba.owner
  const summary = wb.addWorksheet('Summary')
  const detail = wb.addWorksheet('Detail')
  const banner = (ws: ExcelJS.Worksheet, width: number) => {
    if (!draft) return
    ws.mergeCells(1, 1, 1, width)
    const c = ws.getCell(1, 1)
    c.value = 'DRAFT - NOT FINAL'
    c.font = { bold: true, size: 16, color: { argb: 'FFC62828' } }
    c.alignment = { horizontal: 'center' }
    ws.headerFooter.oddHeader = '&C&"Arial,Bold"&16&KC62828DRAFT - NOT FINAL'
  }

  banner(summary, 6)
  let r = draft ? 3 : 1
  const meta: [string, string][] = [
    ['Reference', s.ba.refNumber ?? '(not yet assigned)'],
    ['Entity', s.ba.entity],
    ['Assessment year', String(s.ba.year)],
    ['Status', draft ? 'Draft' : 'Final'],
    ['Prepared by', s.ba.owner],
    ['Finalised', s.ba.finalisedAt ? `${s.ba.finalisedBy ?? ''} on ${s.ba.finalisedAt.slice(0, 10)}` : ''],
  ]
  for (const [k, v] of meta) {
    summary.getCell(r, 1).value = k
    summary.getCell(r, 1).font = { bold: true }
    summary.getCell(r, 2).value = v
    r++
  }
  r++
  const head = ['Subcategory', 'Impact', 'Likelihood', 'Priority', 'Change vs last year', 'Reviewed']
  head.forEach((h, i) => {
    const c = summary.getCell(r, i + 1)
    c.value = h
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B3A6B' } }
  })
  for (const x of s.sections) {
    r++
    ;[x.name, labelOf(s.rating.impact, x.impact), labelOf(s.rating.likelihood, x.likelihood), x.priority ?? '', CHANGE[x.change.direction], x.reviewed ? 'Yes' : 'No']
      .forEach((v, i) => (summary.getCell(r, i + 1).value = v))
  }
  summary.columns = [{ width: 34 }, { width: 22 }, { width: 22 }, { width: 14 }, { width: 22 }, { width: 12 }]

  banner(detail, 10)
  const hr = draft ? 3 : 1
  const cols = ['Subcategory', 'Definition', 'Example scenario', 'Description', 'Existing controls', 'Impact', 'Likelihood', 'Priority', 'Rationale', 'Priority set by auditor']
  cols.forEach((h, i) => {
    const c = detail.getCell(hr, i + 1)
    c.value = h
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B3A6B' } }
  })
  s.sections.forEach((x, n) => {
    ;[x.name, x.definition, x.exampleScenario, x.description, x.existingControls, labelOf(s.rating.impact, x.impact), labelOf(s.rating.likelihood, x.likelihood), x.priority ?? '', x.rationale, x.priorityOverridden ? 'Yes' : 'No']
      .forEach((v, i) => {
        const c = detail.getCell(hr + 1 + n, i + 1)
        c.value = v
        c.alignment = { wrapText: true, vertical: 'top' }
      })
  })
  detail.columns = [26, 40, 45, 50, 45, 18, 18, 12, 50, 14].map((width) => ({ width }))
  detail.views = [{ state: 'frozen', ySplit: hr, xSplit: 1 }]

  return Buffer.from(await wb.xlsx.writeBuffer())
}
