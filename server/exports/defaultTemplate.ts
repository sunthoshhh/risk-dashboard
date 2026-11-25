import {
  AlignmentType, Document, Header, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx'

/**
 * Built-in Word template, used until an admin uploads the company template (Settings > Templates).
 * Company templates use the same {tags}; see docs/TEMPLATES.md for the full list.
 * Loops: {#sections}...{/sections}.  Watermark: put {watermark} in the header (it is "DRAFT" for drafts, empty when final).
 */
export async function buildDefaultTemplate(): Promise<Buffer> {
  const p = (text: string, opts: { bold?: boolean; size?: number } = {}) =>
    new Paragraph({ children: [new TextRun({ text, bold: opts.bold, size: opts.size })] })
  const cell = (text: string, bold = false) => new TableCell({ children: [p(text, { bold })], width: { size: 20, type: WidthType.PERCENTAGE } })

  const doc = new Document({
    sections: [
      {
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ text: '{watermark}', bold: true, color: 'C62828', size: 36 })],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Operational Risk Business Assessment')] }),
          p('Reference: {reference}'),
          p('Entity: {entity}'),
          p('Assessment year: {year}'),
          p('Status: {status}'),
          p('Prepared by: {owner}'),
          p('{finalisedLine}'),
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Summary')] }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: ['Subcategory', 'Impact', 'Likelihood', 'Priority', 'Change vs last year'].map((t) => cell(t, true)) }),
              new TableRow({
                children: [
                  cell('{#sections}{name}'), cell('{impact}'), cell('{likelihood}'), cell('{priority}'), cell('{change}{/sections}'),
                ],
              }),
            ],
          }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun('Detail')] }),
          p('{#sections}'),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun('{index}. {name}')] }),
          p('Definition', { bold: true }),
          p('{definition}'),
          p('Example scenario', { bold: true }),
          p('{exampleScenario}'),
          p('Description', { bold: true }),
          p('{description}'),
          p('Existing controls', { bold: true }),
          p('{existingControls}'),
          p('Ratings', { bold: true }),
          p('Impact: {impact}   Likelihood: {likelihood}   Priority: {priority}{priorityNote}'),
          p('Rationale', { bold: true }),
          p('{rationale}'),
          p('{/sections}'),
        ],
      },
    ],
  })
  return Packer.toBuffer(doc)
}
