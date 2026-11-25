import { afterEach, describe, expect, it } from 'vitest'
import { MemoryStorage } from '../server/storage/storage.js'
import { adminCookie, addUser, call, login, makeApp, readyBa, reviewAll, upload, sampleDocx, USER_PW } from './helpers.js'

let b: Awaited<ReturnType<typeof makeApp>>
afterEach(async () => b?.close())

describe('generation and review', () => {
  it('generates all 10 subcategories with derived priority and AI provenance', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
    expect(ba.sections).toHaveLength(10)
    expect(ba.status).toBe('draft') // generated BAs stay "created" until an auditor works on them
    for (const s of ba.sections) {
      expect(s.genStatus).toBe('done')
      expect(s.priority).toBe(s.derivedPriority)
      expect(s.provenance.description).toBe('ai')
      expect(s.definition.length).toBeGreaterThan(20)
    }
  })

  it('marks edited fields, recomputes priority, and lets the auditor override it', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    const key = 'fraud'
    const get = async () =>
      (await call(b, cookie, 'GET', `/api/bas/${id}`)).json().sections.find((x: { subcategory: string }) => x.subcategory === key)
    const before = await get()
    const impact = before.impact === 5 ? 4 : 5
    const likelihood = before.likelihood === 5 ? 4 : 5
    await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/${key}`, { impact, likelihood, description: 'Edited text' })
    let s = await get()
    expect(s.provenance.description).toBe('edited')
    expect(s.provenance.impact).toBe('edited')
    expect(s.provenance.likelihood).toBe('edited')
    expect(s.priority).toBe(s.derivedPriority)
    expect(s.priority).toBe(impact === 5 && likelihood === 5 ? 'Critical' : s.derivedPriority)
    expect(s.priorityOverridden).toBe(false)

    const derived = s.derivedPriority
    const other = derived === 'Low' ? 'High' : 'Low'
    await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/${key}`, { priority: other })
    s = await get()
    expect(s.priority).toBe(other)
    expect(s.priorityOverridden).toBe(true)
    expect(s.provenance.priority).toBe('edited')

    await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/${key}`, { priority: null })
    s = await get()
    expect(s.priority).toBe(derived)
    expect(s.priorityOverridden).toBe(false)
  })

  it('rejects ratings outside the configured scale', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    const r = await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/fraud`, { impact: 42 })
    expect(r.statusCode).toBe(400)
  })

  it('warns before regenerating a section that contains edits, and overwrites only when forced', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/technology`, { description: 'My careful edit' })
    const warn = await call(b, cookie, 'POST', `/api/bas/${id}/sections/technology/regenerate`, {})
    expect(warn.statusCode).toBe(409)
    expect(warn.json().code).toBe('WOULD_OVERWRITE_EDITS')
    const ok = await call(b, cookie, 'POST', `/api/bas/${id}/sections/technology/regenerate`, { force: true })
    expect(ok.statusCode).toBe(200)
    await new Promise((r) => setTimeout(r, 100))
    const s = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json().sections.find((x: { subcategory: string }) => x.subcategory === 'technology')
    expect(s.description).not.toBe('My careful edit')
  })

  it('a failing section does not break the others', async () => {
    let n = 0
    b = await makeApp({
      llm: {
        async complete(req) {
          if (req.meta.subcategory === 'fraud') throw new Error('LLM down')
          n++
          return JSON.stringify({
            example_scenario: 'A generic scenario that names nobody and nothing specific.', description: 'Desc of risk.', existing_controls: 'Some controls.',
            impact: 2, likelihood: 2, rationale: 'Because [DSA_2026.docx].', sources: ['DSA_2026.docx'],
          })
        },
      },
    })
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
    expect(ba.sections.filter((s: { genStatus: string }) => s.genStatus === 'done')).toHaveLength(9)
    expect(ba.sections.find((s: { subcategory: string }) => s.subcategory === 'fraud').genStatus).toBe('error')
    expect(n).toBe(9)
    // and the BA cannot be finalised while a section is in error
    await reviewAll(b, cookie, id)
    const fin = await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(fin.statusCode).toBe(409)
  })

  it('requires uploaded files before generating', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = (await call(b, cookie, 'POST', '/api/bas', { entityId: 'payroll', year: 2026 })).json().id
    const r = await call(b, cookie, 'POST', `/api/bas/${id}/generate`)
    expect(r.statusCode).toBe(400)
    expect(r.json().code).toBe('NO_FILES')
  })

  it('shows which files were ingested and rejects bad ones without failing the batch', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = (await call(b, cookie, 'POST', '/api/bas', { entityId: 'payroll', year: 2026 })).json().id
    const r = await upload(b, cookie, id, 'findings', [
      { name: 'findings.docx', data: await sampleDocx('Finding one') },
      { name: 'virus.exe', data: Buffer.from('MZ') },
    ])
    const results = r.json().results
    expect(results[0]).toMatchObject({ name: 'findings.docx', status: 'ingested' })
    expect(results[1]).toMatchObject({ name: 'virus.exe', status: 'failed' })
    const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
    expect(ba.files).toHaveLength(1)
    expect(ba.files[0].extracted_chars).toBeGreaterThan(5)
  })
})

describe("last year's BA", () => {
  it('is retrieved from the library when a final BA for the previous year exists, and drives the change indicator', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const last = await readyBa(b, cookie, 'accounts-payable', 2025)
    await reviewAll(b, cookie, last)
    const fin = await call(b, cookie, 'POST', `/api/bas/${last}/finalise`, { confirm: true })
    expect(fin.statusCode).toBe(200)

    const id = await readyBa(b, cookie, 'accounts-payable', 2026)
    const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
    expect(ba.prior).toMatchObject({ source: 'library', hasRatings: true })
    expect(ba.sections.every((s: { change: { direction: string } }) => ['up', 'down', 'same'].includes(s.change.direction))).toBe(true)
  })

  it('falls back to a manual upload when nothing is in the library', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = (await call(b, cookie, 'POST', '/api/bas', { entityId: 'tax-reporting', year: 2026 })).json().id
    expect((await call(b, cookie, 'GET', `/api/bas/${id}`)).json().prior).toBeNull()
    await upload(b, cookie, id, 'prior', [{ name: 'BA 2025.docx', data: await sampleDocx('Last year BA') }])
    expect((await call(b, cookie, 'GET', `/api/bas/${id}`)).json().prior).toMatchObject({ source: 'upload' })
  })
})

describe('finalisation', () => {
  it('needs all 10 sections reviewed and an explicit confirmation', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    const early = await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(early.statusCode).toBe(409)
    expect(early.json().code).toBe('NOT_REVIEWED')
    await reviewAll(b, cookie, id)
    const noConfirm = await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: false })
    expect(noConfirm.statusCode).toBe(400)
  })

  it('editing a reviewed section clears its reviewed tick', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/fraud`, { reviewed: true })
    await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/fraud`, { description: 'changed' })
    const s = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json().sections.find((x: { subcategory: string }) => x.subcategory === 'fraud')
    expect(s.reviewed).toBe(false)
  })

  it('assigns a reference, records who/when, stores exports, and locks the BA', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    await reviewAll(b, cookie, id)
    const fin = await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(fin.statusCode).toBe(200)
    expect(fin.json().refNumber).toBe('BA-0001/2026')

    const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
    expect(ba.status).toBe('final')
    expect(ba.finalisedBy).toBeTruthy()
    expect(ba.finalisedAt).toBeTruthy()
    expect(ba.canEdit).toBe(false)

    // locked: edits, uploads, regeneration and a second finalise are all refused
    expect((await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/fraud`, { description: 'x' })).statusCode).toBe(409)
    expect((await upload(b, cookie, id, 'dsa', [{ name: 'a.docx', data: await sampleDocx() }])).statusCode).toBe(409)
    expect((await call(b, cookie, 'POST', `/api/bas/${id}/generate`)).statusCode).toBe(409)
    expect((await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })).statusCode).toBe(409)

    // final exports are real Word / Excel files without a DRAFT watermark
    const docx = await call(b, cookie, 'GET', `/api/bas/${id}/export?format=docx`)
    expect(docx.statusCode).toBe(200)
    expect(docx.rawPayload.subarray(0, 2).toString()).toBe('PK')
    expect(docx.headers['content-disposition']).toContain('BA-0001_2026')
    expect(docx.headers['content-disposition']).not.toContain('DRAFT')
    const xlsx = await call(b, cookie, 'GET', `/api/bas/${id}/export?format=xlsx`)
    expect(xlsx.statusCode).toBe(200)
  })

  it('does not finalise (or consume the reference) when the export fails', async () => {
    const storage = new MemoryStorage()
    b = await makeApp({ storage })
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    await reviewAll(b, cookie, id)

    const realPut = storage.put.bind(storage)
    storage.put = async (key, data) => {
      if (key.startsWith('exports/')) throw new Error('disk full')
      return realPut(key, data)
    }
    const fail = await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(fail.statusCode).toBe(500)
    expect(fail.json().code).toBe('EXPORT_FAILED')

    const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
    expect(ba.status).not.toBe('final')
    expect(ba.refNumber).toBeNull()
    expect(ba.canEdit).toBe(true)
    expect(b.ctx.db.prepare("SELECT state FROM ref_reservations").all()).toEqual([{ state: 'voided' }])
    expect(b.ctx.db.prepare('SELECT COUNT(*) AS n FROM ba_exports').get()).toEqual({ n: 0 })

    storage.put = realPut
    const ok = await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().refNumber).not.toBe('BA-0001/2026') // the voided number is never reused
  })

  it('only an admin can reopen; the reference number is kept and every action is audited', async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    await addUser(b, 'amy')
    const amy = await login(b, 'amy', USER_PW)
    const id = await readyBa(b, amy)
    await reviewAll(b, amy, id)
    const fin = await call(b, amy, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(fin.statusCode).toBe(200)

    expect((await call(b, amy, 'POST', `/api/bas/${id}/reopen`)).statusCode).toBe(403)
    expect((await call(b, admin, 'POST', `/api/bas/${id}/reopen`)).statusCode).toBe(200)
    const ba = (await call(b, admin, 'GET', `/api/bas/${id}`)).json()
    expect(ba.status).toBe('in_review')
    expect(ba.refNumber).toBe('BA-0001/2026')

    await reviewAll(b, admin, id)
    const again = await call(b, admin, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    expect(again.json().refNumber).toBe('BA-0001/2026')

    const actions = (b.ctx.db.prepare('SELECT action FROM audit_log WHERE ba_id = ?').all(id) as { action: string }[]).map((r) => r.action)
    for (const a of ['ba_create', 'upload', 'generate', 'review_toggle', 'finalise', 'reopen']) expect(actions).toContain(a)
    // versions are kept, not overwritten
    const versions = (await call(b, admin, 'GET', `/api/bas/${id}/versions`)).json().items
    expect(versions.length).toBeGreaterThanOrEqual(3)
  })

  it('drafts download with a DRAFT watermark; old versions can be downloaded', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    const d = await call(b, cookie, 'GET', `/api/bas/${id}/export?format=docx`)
    expect(d.headers['content-disposition']).toContain('DRAFT')
    const { default: PizZip } = await import('pizzip')
    const zip = new PizZip(d.rawPayload)
    const header = Object.keys(zip.files).filter((f) => /word\/header\d*\.xml/.test(f)).map((f) => zip.file(f)!.asText()).join('')
    expect(header).toContain('DRAFT - NOT FINAL')
    const v = await call(b, cookie, 'GET', `/api/bas/${id}/export?format=xlsx&version=1`)
    expect(v.statusCode).toBe(200)
  })
})

describe('dashboard extract', () => {
  it('exposes final BAs as a flat CSV and accepts an API key', async () => {
    const { loadConfig } = await import('../server/config.js')
    b = await makeApp({ cfg: loadConfig({ APP_ENV: 'test', ADMIN_INITIAL_PASSWORD: 'Admin-Passw0rd-123', EXTRACT_API_KEY: 'k-123' } as NodeJS.ProcessEnv) })
    const cookie = await adminCookie(b)
    const id = await readyBa(b, cookie)
    await reviewAll(b, cookie, id)
    await call(b, cookie, 'POST', `/api/bas/${id}/finalise`, { confirm: true })
    const viaKey = await b.app.inject({ method: 'GET', url: '/api/extract/ba-ratings.csv', headers: { 'x-api-key': 'k-123' } })
    expect(viaKey.statusCode).toBe(200)
    const lines = viaKey.body.trim().split('\n')
    expect(lines[0]).toContain('entity_name,year,status,subcategory,impact,likelihood,score,priority')
    expect(lines).toHaveLength(11) // header + 10 subcategories
    expect((await b.app.inject({ method: 'GET', url: '/api/extract/ba-ratings.csv' })).statusCode).toBe(401)
    expect(await b.ctx.storage.exists('extracts/ba_ratings_latest.csv')).toBe(true)
  })
})
