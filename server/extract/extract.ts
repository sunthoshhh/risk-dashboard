import path from 'node:path'
import ExcelJS from 'exceljs'
import mammoth from 'mammoth'
import { PDFParse } from 'pdf-parse'

export type FileKind = 'docx' | 'xlsx' | 'pdf'

export class UploadError extends Error {}

const KIND_BY_EXT: Record<string, FileKind> = { '.docx': 'docx', '.xlsx': 'xlsx', '.pdf': 'pdf' }

/** Strip path parts and unsafe characters; keep it short and predictable. */
export function sanitizeFilename(name: string): string {
  const base = path.basename(name.replace(/\\/g, '/'))
  const ext = path.extname(base).toLowerCase()
  const stem = base
    .slice(0, base.length - ext.length)
    .normalize('NFKD')
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 80)
  return `${stem || 'file'}${ext.replace(/[^.\w]/g, '')}`
}

function hasMagic(buf: Buffer, kind: FileKind): boolean {
  if (kind === 'pdf') return buf.subarray(0, 5).toString('latin1') === '%PDF-'
  return buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 3 || buf[2] === 5) // zip container (docx/xlsx)
}

/** Validate type (extension AND file signature) and size. Returns the detected kind. */
export function validateUpload(filename: string, buf: Buffer, maxBytes: number): FileKind {
  const kind = KIND_BY_EXT[path.extname(filename).toLowerCase()]
  if (!kind) throw new UploadError('Only Word (.docx), Excel (.xlsx) and PDF (.pdf) files are accepted.')
  if (buf.length === 0) throw new UploadError('The file is empty.')
  if (buf.length > maxBytes) throw new UploadError(`The file is larger than the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`)
  if (!hasMagic(buf, kind)) throw new UploadError('The file content does not match its extension.')
  return kind
}

const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }

/** Convert mammoth's HTML to plain text, keeping tables as "a | b | c" rows. */
export function htmlToText(html: string): string {
  return html
    .replace(/<\/p>\s*<\/(td|th)>/gi, '</$1>') // cell paragraphs must not break the row
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<\/(tr|p|h[1-6]|li)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (m) => entities[m] ?? m)
    .replace(/ \| \n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const cellText = (v: ExcelJS.CellValue): string => {
  if (v == null) return ''
  if (typeof v === 'object') {
    if ('result' in v) return String(v.result ?? '')
    if ('richText' in v) return v.richText.map((r) => r.text).join('')
    if ('text' in v) return String(v.text)
    if (v instanceof Date) return v.toISOString().slice(0, 10)
    return ''
  }
  return String(v)
}

async function extractXlsx(buf: Buffer): Promise<string> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf as unknown as ArrayBuffer)
  const out: string[] = []
  wb.eachSheet((ws) => {
    out.push(`## Sheet: ${ws.name}`)
    let rows = 0
    ws.eachRow((row) => {
      if (rows++ >= 2000) return // guard against huge sheets
      const cells = (row.values as ExcelJS.CellValue[]).slice(1).map(cellText)
      if (cells.some((c) => c.trim())) out.push(cells.join(' | '))
    })
  })
  return out.join('\n')
}

async function extractPdf(buf: Buffer): Promise<string> {
  const parser = new PDFParse({ data: new Uint8Array(buf) })
  try {
    return (await parser.getText()).text
  } finally {
    await parser.destroy()
  }
}

/** Extract text (with tables as pipe-separated rows) from a Word, Excel or PDF file. */
export async function extractText(buf: Buffer, kind: FileKind): Promise<string> {
  let text: string
  if (kind === 'docx') text = htmlToText((await mammoth.convertToHtml({ buffer: buf })).value)
  else if (kind === 'xlsx') text = await extractXlsx(buf)
  else text = await extractPdf(buf)
  return text.trim()
}
