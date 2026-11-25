import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../server/config.js'
import { classifyFilename } from '../server/documentMatch.js'
import { ADMIN_PW, adminCookie, call, makeApp, multipart, sampleDocx } from './helpers.js'

const E = [
  { id: 'payroll', name: 'Payroll' },
  { id: 'accounts-payable', name: 'Accounts Payable' },
  { id: 'accounts-receivable', name: 'Accounts Receivable' },
  { id: 'custody-facilities', name: 'Custody & Other Facilities to Central Banks & International FIs' },
  { id: 'it-security', name: 'Information Security Office' },
  { id: 'tax-reporting', name: 'Tax Reporting' },
]
const m = (f: string) => classifyFilename(f, E)

describe('file name matching', () => {
  it('finds the document type and the function', () => {
    expect(m('DSA_2026_Payroll.docx')).toMatchObject({ kind: 'dsa', entity: { id: 'payroll' }, fileYear: 2026, reason: null })
    expect(m('Audit_findings_2026_Payroll.xlsx')).toMatchObject({ kind: 'findings', entity: { id: 'payroll' } })
    expect(m('payroll findings.pdf')).toMatchObject({ kind: 'findings', entity: { id: 'payroll' }, fileYear: null })
    expect(m('Accounts Payable - DSA.docx')).toMatchObject({ kind: 'dsa', entity: { id: 'accounts-payable' } })
    expect(m('2027 DSA tax reporting.docx')).toMatchObject({ kind: 'dsa', entity: { id: 'tax-reporting' }, fileYear: 2027 })
  })
  it('matches a short form of a long function name when it is unambiguous', () => {
    expect(m('DSA_2026_Custody.docx')).toMatchObject({ kind: 'dsa', entity: { id: 'custody-facilities' } })
    expect(m('DSA_Information_Security.docx')).toMatchObject({ entity: { id: 'it-security' } })
  })
  it('refuses ambiguous, unknown or typeless names with a reason', () => {
    expect(m('DSA_2026_Accounts.docx')).toMatchObject({ entity: null, reason: expect.stringMatching(/several functions/) })
    expect(m('DSA_2026_Banana.docx')).toMatchObject({ entity: null, reason: expect.stringMatching(/No function name/) })
    expect(m('Payroll_2026.docx')).toMatchObject({ entity: { id: 'payroll' }, kind: null, reason: expect.stringMatching(/DSA or audit findings/) })
  })
})

let b: Awaited<ReturnType<typeof makeApp>>
afterEach(async () => b?.close())

async function bulk(cookie: string, year: number, files: { name: string; data: Buffer }[]) {
  const mp = multipart(files)
  return b.app.inject({ method: 'POST', url: `/api/documents/bulk?year=${year}`, payload: mp.payload, headers: { ...mp.headers, cookie, 'x-requested-with': 'ba-app' } })
}
const demoApp = () => makeApp({ cfg: loadConfig({ APP_ENV: 'test', DEMO_DATA: 'true', ASSESSMENT_YEAR: '2026', ADMIN_INITIAL_PASSWORD: ADMIN_PW } as NodeJS.ProcessEnv) })

describe('mass document upload', () => {
  it('stores each matched file in the right place, reports the rest, and generates BAs for functions that become complete', async () => {
    b = await demoApp()
    const cookie = await adminCookie(b)
    const doc = await sampleDocx('Some readable content for the document')
    const res = await bulk(cookie, 2026, [
      { name: 'DSA_2026_Procurement.docx', data: doc },                    // completes Procurement
      { name: 'Audit_findings_2026_Staff_Welfare.docx', data: doc },        // completes Staff Welfare
      { name: 'DSA_2025_Payroll.docx', data: doc },                         // wrong year in the name
      { name: 'Quarterly_report.docx', data: doc },                         // no function
      { name: 'DSA_2026_Payroll.exe', data: Buffer.from('MZ') },           // matched but not an allowed file
    ])
    expect(res.statusCode).toBe(200)
    const body = res.json()
    const by = Object.fromEntries(body.results.map((r: { file: string }) => [r.file, r]))
    expect(by['DSA_2026_Procurement.docx']).toMatchObject({ status: 'stored', kind: 'dsa', entityId: 'procurement' })
    expect(by['DSA_2026_Procurement.docx'].storageKey).toMatch(/^documents\/2026\/procurement\/dsa\//)
    expect(await b.ctx.storage.exists(by['DSA_2026_Procurement.docx'].storageKey)).toBe(true)
    expect(by['Audit_findings_2026_Staff_Welfare.docx']).toMatchObject({ status: 'stored', kind: 'findings', entityId: 'staff-welfare' })
    expect(by['DSA_2025_Payroll.docx'].status).toBe('skipped')
    expect(by['Quarterly_report.docx']).toMatchObject({ status: 'unmatched', storageKey: null })
    expect(by['DSA_2026_Payroll.exe'].status).toBe('failed')
    expect(body).toMatchObject({ stored: 2, generating: 2 })
  })

  it('works for a new year: functions appear as their documents arrive and BAs generate once both are in', async () => {
    b = await demoApp()
    const cookie = await adminCookie(b)
    const doc = await sampleDocx('Some readable content for the document')
    const empty = (await call(b, cookie, 'GET', '/api/ba-overview?year=2027')).json().rows
    expect(empty).toHaveLength(0)
    await bulk(cookie, 2027, [{ name: 'DSA_2027_Payroll.docx', data: doc }])
    let rows = (await call(b, cookie, 'GET', '/api/ba-overview?year=2027')).json().rows
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ entityId: 'payroll', displayStatus: 'error', missing: ['findings'] })
    const second = await bulk(cookie, 2027, [{ name: 'Findings_2027_Payroll.docx', data: doc }])
    expect(second.json().generating).toBe(1)
    for (let i = 0; i < 100; i++) {
      rows = (await call(b, cookie, 'GET', '/api/ba-overview?year=2027')).json().rows
      if (!rows[0].generating) break
      await new Promise((r) => setTimeout(r, 25))
    }
    expect(rows[0].displayStatus).toBe('created')
  })

  it('requires sign-in', async () => {
    b = await makeApp()
    const mp = multipart([{ name: 'DSA_2026_Payroll.docx', data: await sampleDocx() }])
    const r = await b.app.inject({ method: 'POST', url: '/api/documents/bulk?year=2026', payload: mp.payload, headers: { ...mp.headers, 'x-requested-with': 'ba-app' } })
    expect(r.statusCode).toBe(401)
  })
})
