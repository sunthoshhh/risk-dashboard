import { afterEach, describe, expect, it } from 'vitest'
import { ADMIN_PW, USER_PW, addUser, adminCookie, call, login, makeApp, readyBa } from './helpers.js'

let b: Awaited<ReturnType<typeof makeApp>>
afterEach(async () => b?.close())

describe('authentication', () => {
  it('rejects unauthenticated API access', async () => {
    b = await makeApp()
    for (const url of ['/api/bas', '/api/meta', '/api/settings', '/api/users', '/api/bas/1']) {
      expect((await call(b, null, 'GET', url)).statusCode).toBe(401)
    }
    expect((await call(b, null, 'GET', '/api/auth/me')).statusCode).toBe(401)
  })

  it('refuses a wrong password and does not reveal whether the user exists', async () => {
    b = await makeApp()
    const a = await b.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'nope' } })
    const c = await b.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ghost', password: 'nope' } })
    expect(a.statusCode).toBe(401)
    expect(c.statusCode).toBe(401)
    expect(a.json().error).toBe(c.json().error)
  })

  it('locks out after repeated failures', async () => {
    b = await makeApp()
    for (let i = 0; i < 5; i++) await b.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'bad' } })
    const r = await b.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: ADMIN_PW } })
    expect(r.statusCode).toBe(429)
  })

  it('stores only password hashes, and the seeded admin must change the password before doing anything else', async () => {
    b = await makeApp()
    const row = b.ctx.db.prepare("SELECT password_hash, must_change_password FROM users WHERE username = 'admin'").get() as { password_hash: string; must_change_password: number }
    expect(row.password_hash.startsWith('scrypt$')).toBe(true)
    expect(row.password_hash).not.toContain(ADMIN_PW)
    expect(row.must_change_password).toBe(1)

    const cookie = await login(b, 'admin', ADMIN_PW)
    const blocked = await call(b, cookie, 'GET', '/api/bas')
    expect(blocked.statusCode).toBe(403)
    expect(blocked.json().code).toBe('MUST_CHANGE_PASSWORD')

    expect((await call(b, cookie, 'POST', '/api/auth/change-password', { currentPassword: ADMIN_PW, newPassword: 'short' })).statusCode).toBe(400)
    expect((await call(b, cookie, 'POST', '/api/auth/change-password', { currentPassword: 'wrong', newPassword: 'Another-Passw0rd-1' })).statusCode).toBe(400)
    expect((await call(b, cookie, 'POST', '/api/auth/change-password', { currentPassword: ADMIN_PW, newPassword: 'Another-Passw0rd-1' })).statusCode).toBe(200)
    expect((await call(b, cookie, 'GET', '/api/bas')).statusCode).toBe(200)
  })

  it('sign-out ends the session', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    expect((await call(b, cookie, 'POST', '/api/auth/logout')).statusCode).toBe(200)
    expect((await call(b, cookie, 'GET', '/api/bas')).statusCode).toBe(401)
  })

  it('requires the custom header on state-changing requests (CSRF defence)', async () => {
    b = await makeApp()
    const cookie = await adminCookie(b)
    const r = await b.app.inject({ method: 'POST', url: '/api/bas', payload: { entityId: 'payroll', year: 2026 }, headers: { cookie } })
    expect(r.statusCode).toBe(403)
  })
})

describe('roles and ownership', () => {
  it('auditors cannot reach admin settings or user management', async () => {
    b = await makeApp()
    await addUser(b, 'amy')
    const amy = await login(b, 'amy', USER_PW)
    for (const [m, u] of [['GET', '/api/settings'], ['PUT', '/api/settings/rating'], ['PUT', '/api/settings/definitions'], ['GET', '/api/users'], ['POST', '/api/users'], ['POST', '/api/entities']] as const) {
      expect((await call(b, amy, m, u, {})).statusCode, `${m} ${u}`).toBe(403)
    }
  })

  it('admins can manage definitions, rating scales and users', async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    const defs = await call(b, admin, 'PUT', '/api/settings/definitions', { fraud: 'A custom definition of fraud risk for this organisation.' })
    expect(defs.statusCode).toBe(200)
    const created = await call(b, admin, 'POST', '/api/users', { username: 'bob', displayName: 'Bob', role: 'auditor', password: USER_PW })
    expect(created.statusCode).toBe(200)
    expect(created.json().mustChangePassword).toBe(true)
    // new BAs pick up the edited definition
    const id = (await call(b, admin, 'POST', '/api/bas', { entityId: 'payroll', year: 2026 })).json().id
    const ba = (await call(b, admin, 'GET', `/api/bas/${id}`)).json()
    expect(ba.sections.find((s: { subcategory: string }) => s.subcategory === 'fraud').definition).toContain('custom definition')
  })

  it('an auditor can read but not edit another auditor\'s BA; an admin can edit', async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    await addUser(b, 'amy')
    await addUser(b, 'bob')
    const amy = await login(b, 'amy', USER_PW)
    const bob = await login(b, 'bob', USER_PW)
    const id = await readyBa(b, amy)

    expect((await call(b, bob, 'GET', `/api/bas/${id}`)).json().canEdit).toBe(false)
    expect((await call(b, bob, 'PATCH', `/api/bas/${id}/sections/fraud`, { description: 'hijack' })).statusCode).toBe(403)
    expect((await call(b, bob, 'POST', `/api/bas/${id}/generate`)).statusCode).toBe(403)
    expect((await call(b, bob, 'POST', `/api/bas/${id}/finalise`, { confirm: true })).statusCode).toBe(403)
    expect((await call(b, admin, 'PATCH', `/api/bas/${id}/sections/fraud`, { description: 'admin edit' })).statusCode).toBe(200)
  })

  it('library search and filters', async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    await readyBa(b, admin, 'payroll', 2026)
    await readyBa(b, admin, 'procurement', 2025)
    const byYear = (await call(b, admin, 'GET', '/api/bas?year=2025')).json().items
    expect(byYear).toHaveLength(1)
    expect(byYear[0].entity_name).toBe('Procurement')
    expect((await call(b, admin, 'GET', '/api/bas?q=payr')).json().items).toHaveLength(1)
    expect((await call(b, admin, 'GET', '/api/bas?status=final')).json().items).toHaveLength(0)
    const all = (await call(b, admin, 'GET', '/api/bas')).json().items
    const p = all[0].priorities.fraud
    expect((await call(b, admin, 'GET', `/api/bas?subcategory=fraud&priority=${encodeURIComponent(p)}`)).json().items.length).toBeGreaterThan(0)
  })

  it('only one BA per entity and year', async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    expect((await call(b, admin, 'POST', '/api/bas', { entityId: 'payroll', year: 2026 })).statusCode).toBe(200)
    expect((await call(b, admin, 'POST', '/api/bas', { entityId: 'payroll', year: 2026 })).statusCode).toBe(409)
  })
})

describe('deleting a BA', () => {
  it('owner can delete a draft, which frees the entity/year to start again, and the audit trail keeps the record', async () => {
    b = await makeApp()
    await addUser(b, 'amy')
    const amy = await login(b, 'amy', USER_PW)
    const id = await readyBa(b, amy, 'payroll', 2026)
    expect((await call(b, amy, 'DELETE', `/api/bas/${id}`)).statusCode).toBe(200)
    expect((await call(b, amy, 'GET', `/api/bas/${id}`)).statusCode).toBe(404)
    expect(b.ctx.db.prepare('SELECT COUNT(*) AS n FROM ba_sections WHERE ba_id = ?').get(id)).toEqual({ n: 0 })
    expect((await call(b, amy, 'POST', '/api/bas', { entityId: 'payroll', year: 2026 })).statusCode).toBe(200)
    const log = b.ctx.db.prepare("SELECT username, detail_json FROM audit_log WHERE action = 'delete' AND ba_id = ?").get(id) as { username: string; detail_json: string }
    expect(log.username).toBe('amy')
    expect(JSON.parse(log.detail_json)).toMatchObject({ entity: 'Payroll', year: 2026 })
  })

  it("another auditor cannot delete someone else's BA; an admin can", async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    await addUser(b, 'amy')
    await addUser(b, 'bob')
    const amy = await login(b, 'amy', USER_PW)
    const bob = await login(b, 'bob', USER_PW)
    const id = await readyBa(b, amy)
    expect((await call(b, bob, 'DELETE', `/api/bas/${id}`)).statusCode).toBe(403)
    expect((await call(b, admin, 'DELETE', `/api/bas/${id}`)).statusCode).toBe(200)
  })

  it('a final BA can only be deleted by an admin, and its reference number is never reused', async () => {
    b = await makeApp()
    const admin = await adminCookie(b)
    await addUser(b, 'amy')
    const amy = await login(b, 'amy', USER_PW)
    const id = await readyBa(b, amy)
    const { reviewAll } = await import('./helpers.js')
    await reviewAll(b, amy, id)
    const ref = (await call(b, amy, 'POST', `/api/bas/${id}/finalise`, { confirm: true })).json().refNumber
    expect((await call(b, amy, 'DELETE', `/api/bas/${id}`)).statusCode).toBe(403)
    expect((await call(b, admin, 'DELETE', `/api/bas/${id}`)).statusCode).toBe(200)
    const again = await readyBa(b, admin)
    await reviewAll(b, admin, again)
    const ref2 = (await call(b, admin, 'POST', `/api/bas/${again}/finalise`, { confirm: true })).json().refNumber
    expect(ref2).not.toBe(ref)
  })
})
