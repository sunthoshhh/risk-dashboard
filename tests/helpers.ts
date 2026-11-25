import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx'
import { buildApp, type BuildOptions } from '../server/app.js'
import { createUser } from '../server/auth/auth.js'
import { loadConfig } from '../server/config.js'

export const ADMIN_PW = 'Admin-Passw0rd-123'
export const USER_PW = 'Auditor-Passw0rd-1'

export async function makeApp(opts: BuildOptions = {}) {
  const cfg = loadConfig({ APP_ENV: 'test', ADMIN_INITIAL_PASSWORD: ADMIN_PW, MAX_UPLOAD_MB: '1' } as NodeJS.ProcessEnv)
  const built = await buildApp({ cfg, logger: false, ...opts })
  return { ...built, close: () => built.app.close() }
}
type Built = Awaited<ReturnType<typeof makeApp>>

export async function addUser(b: Built, username: string, role: 'admin' | 'auditor' = 'auditor', mustChange = false) {
  return createUser(b.ctx.db, { username, displayName: username.toUpperCase(), password: USER_PW, role, mustChangePassword: mustChange })
}

export async function login(b: Built, username: string, password: string): Promise<string> {
  const res = await b.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username, password } })
  const c = res.cookies.find((x) => x.name === 'ba_session')
  if (!c) throw new Error(`login failed: ${res.statusCode} ${res.body}`)
  return `ba_session=${c.value}`
}

export async function adminCookie(b: Built) {
  // the seeded admin must change its password first; do it so tests can use the account normally
  const c = await login(b, 'admin', ADMIN_PW)
  const r = await call(b, c, 'POST', '/api/auth/change-password', { currentPassword: ADMIN_PW, newPassword: 'New-Admin-Passw0rd-9' })
  if (r.statusCode !== 200) throw new Error(r.body)
  return c
}

export function call(b: Built, cookie: string | null, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown) {
  return b.app.inject({
    method, url, payload: payload as object | undefined,
    headers: { ...(cookie ? { cookie } : {}), 'x-requested-with': 'ba-app' },
  })
}

export function multipart(files: { name: string; data: Buffer; type?: string }[]) {
  const boundary = '----testboundary' + Math.random().toString(16).slice(2)
  const parts: Buffer[] = []
  for (const f of files) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${f.name}"\r\nContent-Type: ${f.type ?? 'application/octet-stream'}\r\n\r\n`))
    parts.push(f.data, Buffer.from('\r\n'))
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`))
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}

export function upload(b: Built, cookie: string, baId: number, category: string, files: { name: string; data: Buffer }[]) {
  const m = multipart(files)
  return b.app.inject({ method: 'POST', url: `/api/bas/${baId}/files?category=${category}`, payload: m.payload, headers: { ...m.headers, cookie, 'x-requested-with': 'ba-app' } })
}

/** A real .docx with a paragraph and a 2-column table. */
export async function sampleDocx(text = 'Access reviews are performed quarterly.'): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ children: [new TextRun(text)] }),
          new Table({
            rows: [
              new TableRow({ children: ['Control', 'Owner'].map((t) => new TableCell({ children: [new Paragraph(t)] })) }),
              new TableRow({ children: ['Backup test', 'IT Ops'].map((t) => new TableCell({ children: [new Paragraph(t)] })) }),
            ],
          }),
        ],
      },
    ],
  })
  return Packer.toBuffer(doc)
}

/** Waits until generation finishes. */
export async function waitGenerated(b: Built, cookie: string, baId: number) {
  for (let i = 0; i < 100; i++) {
    const r = await call(b, cookie, 'GET', `/api/bas/${baId}`)
    const body = r.json()
    if (body.generationState !== 'running' && body.sections.every((s: { genStatus: string }) => s.genStatus !== 'running')) return body
    await new Promise((res) => setTimeout(res, 20))
  }
  throw new Error('generation did not finish')
}

/** Create a BA, upload a DSA, generate, and tick every section reviewed. */
export async function readyBa(b: Built, cookie: string, entityId = 'accounts-payable', year = 2026) {
  const created = await call(b, cookie, 'POST', '/api/bas', { entityId, year })
  const id = created.json().id as number
  await upload(b, cookie, id, 'dsa', [{ name: 'DSA 2026.docx', data: await sampleDocx() }])
  await call(b, cookie, 'POST', `/api/bas/${id}/generate`)
  await waitGenerated(b, cookie, id)
  return id
}
export async function reviewAll(b: Built, cookie: string, id: number) {
  const ba = (await call(b, cookie, 'GET', `/api/bas/${id}`)).json()
  for (const s of ba.sections) await call(b, cookie, 'PATCH', `/api/bas/${id}/sections/${s.subcategory}`, { reviewed: true })
}
