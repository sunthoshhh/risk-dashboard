import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { UploadError, extractText, htmlToText, sanitizeFilename, validateUpload } from '../server/extract/extract.js'
import { sampleDocx } from './helpers.js'

const MB = 1024 * 1024

describe('filename sanitising', () => {
  it('removes paths and unsafe characters', () => {
    expect(sanitizeFilename('../../etc/passwd.docx')).toBe('passwd.docx')
    expect(sanitizeFilename('C:\\Users\\me\\My DSA (final) <v2>.docx')).toBe('My_DSA_final_v2_.docx')
    expect(sanitizeFilename('.hidden.pdf')).toBe('hidden.pdf')
  })
})

describe('upload validation', () => {
  const zip = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0])
  it('accepts docx/xlsx/pdf by extension and signature', () => {
    expect(validateUpload('a.docx', zip, MB)).toBe('docx')
    expect(validateUpload('a.xlsx', zip, MB)).toBe('xlsx')
    expect(validateUpload('a.pdf', Buffer.from('%PDF-1.4 x'), MB)).toBe('pdf')
  })
  it('rejects wrong type, mismatched content, empty and oversized files', () => {
    expect(() => validateUpload('a.exe', zip, MB)).toThrow(UploadError)
    expect(() => validateUpload('a.docx', Buffer.from('not a zip at all'), MB)).toThrow(/does not match/)
    expect(() => validateUpload('a.pdf', Buffer.alloc(0), MB)).toThrow(/empty/)
    expect(() => validateUpload('a.pdf', Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(2 * MB)]), MB)).toThrow(/larger/)
  })
})

describe('text extraction', () => {
  it('reads paragraphs and tables from Word', async () => {
    const text = await extractText(await sampleDocx('Hello world'), 'docx')
    expect(text).toContain('Hello world')
    expect(text).toContain('Control | Owner')
    expect(text).toContain('Backup test | IT Ops')
  })

  it('reads every sheet of an Excel file', async () => {
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('Findings').addRows([['ID', 'Issue'], ['F1', 'Weak approvals']])
    wb.addWorksheet('Other').addRow(['x', 'y'])
    const text = await extractText(Buffer.from(await wb.xlsx.writeBuffer()), 'xlsx')
    expect(text).toContain('## Sheet: Findings')
    expect(text).toContain('F1 | Weak approvals')
    expect(text).toContain('## Sheet: Other')
  })

  it('reads text from a PDF', async () => {
    const pdf = minimalPdf('Vendor oversight is weak')
    expect(await extractText(pdf, 'pdf')).toContain('Vendor oversight is weak')
  })

  it('htmlToText keeps table rows on one line', () => {
    expect(htmlToText('<table><tr><td>a</td><td>b</td></tr></table><p>x &amp; y</p>')).toBe('a | b\nx & y')
  })
})

/** Smallest valid single-page PDF containing `text`. */
function minimalPdf(text: string): Buffer {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${`BT /F1 14 Tf 20 100 Td (${text}) Tj ET`.length} >>\nstream\nBT /F1 14 Tf 20 100 Td (${text}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(out, 'latin1')
}
