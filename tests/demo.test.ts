import { afterEach, expect, it } from 'vitest'
import { loadConfig } from '../server/config.js'
import { ADMIN_PW, adminCookie, call, makeApp, multipart, sampleDocx } from './helpers.js'

let b: Awaited<ReturnType<typeof makeApp>>
afterEach(async () => b?.close())

const demoApp = () =>
  makeApp({ cfg: loadConfig({ APP_ENV: 'test', DEMO_DATA: 'true', ASSESSMENT_YEAR: '2026', ADMIN_INITIAL_PASSWORD: ADMIN_PW } as NodeJS.ProcessEnv) })

type Row = { entityId: string; displayStatus: string; generating: boolean; reason: string | null; missing: string[]; docs: Record<string, { storageKey: string } | null>; ba: { id: number; sectionsDone: number; total: number; status: string; modifiedBy: string | null; owner: string; highestPriority: string | null } | null }
const rowsOf = async (cookie: string, year = 2026) => ((await call(b, cookie, 'GET', `/api/ba-overview?year=${year}`)).json().rows as Row[])

async function waitSettled(cookie: string) {
  for (let i = 0; i < 200; i++) {
    const rows = await rowsOf(cookie)
    if (!rows.some((r) => r.generating)) return rows
    await new Promise((r) => setTimeout(r, 25))
  }
  throw new Error('generation did not settle')
}

async function uploadDoc(cookie: string, entityId: string, kind: string, name: string, data: Buffer, year = 2026) {
  const m = multipart([{ name, data }])
  return b.app.inject({ method: 'POST', url: `/api/entities/${entityId}/documents?year=${year}&kind=${kind}`, payload: m.payload, headers: { ...m.headers, cookie, 'x-requested-with': 'ba-app' } })
}

it('pre-generates a BA for every function with both documents and shows Error for the rest', async () => {
  b = await demoApp()
  const cookie = await adminCookie(b)
  const rows = await rowsOf(cookie)
  expect(rows).toHaveLength(28)
  const errors = rows.filter((r) => r.displayStatus === 'error')
  expect(Object.fromEntries(errors.map((r) => [r.entityId, r.missing]))).toEqual({
    'facilities-management': ['dsa'], 'internal-communications': ['findings'], procurement: ['dsa'], 'staff-welfare': ['findings'],
    'legal-services': ['dsa', 'findings'], 'market-operations': ['findings'],
  })
  expect(errors.every((r) => r.ba === null && /missing/.test(r.reason ?? ''))).toBe(true)
  // a spread of statuses so every column of the board has content
  const by = (st: string) => rows.filter((r) => r.displayStatus === st).length
  expect(by('created')).toBeGreaterThan(0)
  expect(by('in_review')).toBeGreaterThan(0)
  expect(by('finalised')).toBeGreaterThan(0)
  expect(by('created') + by('in_review') + by('finalised') + by('error')).toBe(28)
  // every generated BA is fully generated and auto-reviewed, with its documents in object storage, and has a modifier
  for (const r of rows.filter((x) => x.ba)) {
    expect(r.ba).toMatchObject({ sectionsDone: 10, total: 10 })
    expect(r.ba!.modifiedBy).toBeTruthy()
    expect(await b.ctx.storage.exists(r.docs.dsa!.storageKey)).toBe(true)
    expect(await b.ctx.storage.exists(r.docs.findings!.storageKey)).toBe(true)
  }
  // last year's finals are the baseline: Accounts Payable shows year-on-year arrows
  const ap = rows.find((r) => r.entityId === 'accounts-payable')!
  const apBa = (await call(b, cookie, 'GET', `/api/bas/${ap.ba!.id}`)).json()
  expect(apBa.prior.source).toBe('library')
  expect(apBa.sections.some((s: { change: { direction: string } }) => ['up', 'down'].includes(s.change.direction))).toBe(true)
  expect(apBa.sections[0].description).toContain('Accounts Payable')
})

it('a created BA becomes "in review" on the first auditor edit, and "modified by" follows the editor', async () => {
  b = await demoApp()
  const cookie = await adminCookie(b)
  const rows = await waitSettled(cookie)
  const created = rows.find((r) => r.displayStatus === 'created' && r.ba!.owner === 'Sample Admin')!
  expect((await call(b, cookie, 'PATCH', `/api/bas/${created.ba!.id}/sections/fraud`, { description: 'Edited by the admin' })).statusCode).toBe(200)
  const after = (await rowsOf(cookie)).find((r) => r.entityId === created.entityId)!
  expect(after.displayStatus).toBe('in_review')
  expect(after.ba!.modifiedBy).toBe('Sample Admin')
})

it('uploading a missing file stores it in object storage and the BA is generated and moves to completed', async () => {
  b = await demoApp()
  const cookie = await adminCookie(b)
  await waitSettled(cookie)
  const res = await uploadDoc(cookie, 'procurement', 'dsa', 'Procurement DSA 2026.docx', await sampleDocx('Procurement self-assessment'))
  expect(res.statusCode).toBe(200)
  const body = res.json()
  expect(body.generating).toBe(true)
  expect(body.stored.storageKey).toMatch(/^documents\/2026\/procurement\/dsa\//)
  expect(await b.ctx.storage.exists(body.stored.storageKey)).toBe(true)

  const rows = await waitSettled(cookie)
  const row = rows.find((r) => r.entityId === 'procurement')!
  expect(row.displayStatus).toBe('created')
  expect(row.ba).toMatchObject({ sectionsDone: 10, total: 10 })
  expect(rows.filter((r) => r.displayStatus === 'error')).toHaveLength(5)
})

it('a second missing file keeps the entity incomplete until both are present; bad files are rejected', async () => {
  b = await demoApp()
  const cookie = await adminCookie(b)
  await waitSettled(cookie)
  expect((await uploadDoc(cookie, 'staff-welfare', 'findings', 'virus.exe', Buffer.from('MZ'))).statusCode).toBe(400)
  expect((await uploadDoc(cookie, 'nope', 'dsa', 'a.docx', await sampleDocx())).statusCode).toBe(400)
  expect((await uploadDoc(cookie, 'staff-welfare', 'bogus', 'a.docx', await sampleDocx())).statusCode).toBe(400)
  const row = (await rowsOf(cookie)).find((r) => r.entityId === 'staff-welfare')!
  expect(row.displayStatus).toBe('error')
})

it('deleting a completed BA regenerates a fresh one from the stored documents', async () => {
  b = await demoApp()
  const cookie = await adminCookie(b)
  const before = (await waitSettled(cookie)).find((r) => r.entityId === 'payroll')!
  expect((await call(b, cookie, 'DELETE', `/api/bas/${before.ba!.id}`)).statusCode).toBe(200)
  const after = (await waitSettled(cookie)).find((r) => r.entityId === 'payroll')!
  expect(after.displayStatus).toBe('created')
  expect(after.ba!.id).not.toBe(before.ba!.id)
})

it('past years only list BAs that exist (no incomplete chase)', async () => {
  b = await demoApp()
  const cookie = await adminCookie(b)
  const rows = await rowsOf(cookie, 2025)
  expect(rows.map((r) => r.entityId).sort()).toEqual(['accounts-payable', 'payroll', 'procurement', 'tax-reporting'])
  expect(rows.every((r) => r.displayStatus === 'finalised')).toBe(true)
})

it('demo data is off by default', async () => {
  b = await makeApp()
  const cookie = await adminCookie(b)
  expect((await call(b, cookie, 'GET', '/api/bas')).json().items).toHaveLength(0)
})
