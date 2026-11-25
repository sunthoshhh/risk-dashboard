// Dev helper: signs in to a RUNNING local server and creates one sample BA with mock generation.
// Usage: DEMO_USER=admin DEMO_PASSWORD=... npx tsx scripts/seed-demo-ba.ts [entityId] [year]
import { sampleDocx } from '../tests/helpers.js'

const base = process.env.API_URL ?? 'http://localhost:8080'
const h = { 'x-requested-with': 'ba-app' }
const login = await fetch(`${base}/api/auth/login`, {
  method: 'POST', headers: { ...h, 'content-type': 'application/json' },
  body: JSON.stringify({ username: process.env.DEMO_USER, password: process.env.DEMO_PASSWORD }),
})
if (!login.ok) throw new Error(`login failed ${login.status}`)
const cookie = login.headers.get('set-cookie')!.split(';')[0]
const j = async (r: Response) => ({ status: r.status, body: await r.json().catch(() => null) })

const entityId = process.argv[2] ?? 'payroll'
const year = Number(process.argv[3] ?? 2026)
const created = await j(await fetch(`${base}/api/bas`, { method: 'POST', headers: { ...h, cookie, 'content-type': 'application/json' }, body: JSON.stringify({ entityId, year }) }))
if (created.status !== 200) throw new Error(JSON.stringify(created))
const id = created.body.id
for (const [category, name] of [['dsa', 'DSA 2026.docx'], ['findings', 'Audit findings 2026.docx']] as const) {
  const fd = new FormData()
  fd.append('file', new Blob([new Uint8Array(await sampleDocx(`${name}: access reviews are quarterly; backups are tested annually.`))]), name)
  console.log(category, (await j(await fetch(`${base}/api/bas/${id}/files?category=${category}`, { method: 'POST', headers: { ...h, cookie }, body: fd }))).body)
}
console.log('generate', (await j(await fetch(`${base}/api/bas/${id}/generate`, { method: 'POST', headers: { ...h, cookie, 'content-type': 'application/json' }, body: '{}' }))).status)
console.log('BA id', id)
