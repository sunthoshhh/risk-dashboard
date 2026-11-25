import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx'
import ExcelJS from 'exceljs'

/** Small but real Word / Excel files used to fill the demo's document store, so extraction and storage are exercised for real. */
export async function sampleDsa(entity: string, year: number): Promise<Buffer> {
  const p = (t: string) => new Paragraph({ children: [new TextRun(t)] })
  const row = (a: string, b: string) => new TableRow({ children: [a, b].map((t) => new TableCell({ children: [p(t)] })) })
  return Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            p(`Departmental self-assessment ${year}: ${entity}`),
            p(`${entity} relies on a small team, manual hand-offs between steps and a few external service providers. Key person dependency exists for month-end tasks.`),
            p('Access to core applications is role based and reviewed quarterly. Backups are taken daily; recovery has not been tested this year.'),
            new Table({ rows: [row('Control', 'Owner'), row('Maker-checker approval', 'Team lead'), row('Quarterly access review', 'IT security'), row('Annual continuity plan review', 'Head of unit')] }),
          ],
        },
      ],
    }),
  )
}

export async function sampleFindings(entity: string, year: number): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Findings')
  ws.addRows([
    ['ID', 'Finding', 'Severity', 'Status'],
    [`IA-${year}-01`, `Approval workflow not consistently enforced in ${entity}`, 'High', 'Open'],
    [`IA-${year}-02`, 'User access review completed late', 'Medium', 'In progress'],
    [`IA-${year}-03`, 'Visitor log incomplete for restricted area', 'Low', 'Open'],
  ])
  return Buffer.from(await wb.xlsx.writeBuffer())
}
