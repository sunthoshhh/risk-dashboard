import { useCallback, useEffect, useState } from 'react'
import { btnPrimary, btnSecondary, inputCls } from '../components/ba'
import { Card, Title } from '../components/ui'
import { ApiError, api, type RatingConfig } from '../lib/api'

interface SettingsData {
  rating: RatingConfig
  definitions: Record<string, string>
  referenceFormat: string
  templates: { id: number; name: string; active: number; created_at: string }[]
  subcategories: { key: string; name: string }[]
}
interface UserRow { id: number; username: string; displayName: string; role: 'admin' | 'auditor'; active: number; mustChangePassword: number }

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong.')
const TABS = ['Definitions', 'Rating scales & matrix', 'Reference numbers', 'Word template', 'Users', 'Functions'] as const

function Msg({ m }: { m: { ok: boolean; text: string } | null }) {
  if (!m) return null
  return <p role={m.ok ? 'status' : 'alert'} className={`mb-0 mt-3 text-[13px] ${m.ok ? 'text-[#1B5E3A]' : 'text-[#B71C1C]'}`}>{m.text}</p>
}

export default function Settings() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Definitions')
  const [data, setData] = useState<SettingsData | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(async () => setData(await api.get<SettingsData>('/api/settings')), [])
  useEffect(() => { void load() }, [load])
  useEffect(() => setMsg(null), [tab])
  if (!data) return <div className="p-10 text-muted">Loading…</div>

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setMsg({ ok: true, text: ok }); await load() } catch (e) { setMsg({ ok: false, text: errText(e) }) }
  }

  return (
    <main className="mx-auto max-w-[1100px] px-8 py-5">
      <Title sub="Admin only">Settings</Title>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`cursor-pointer rounded-full px-4 py-1.5 text-[13px] font-semibold ${tab === t ? 'bg-navy text-white' : 'bg-[#E8ECF2] text-[#44526A]'}`}>{t}</button>
        ))}
      </div>
      <Card className="p-5">
        {tab === 'Definitions' && <Definitions data={data} run={run} />}
        {tab === 'Rating scales & matrix' && <RatingEditor data={data} run={run} />}
        {tab === 'Reference numbers' && <Reference data={data} run={run} />}
        {tab === 'Word template' && <Templates data={data} run={run} />}
        {tab === 'Users' && <Users />}
        {tab === 'Functions' && <Entities run={run} />}
        <Msg m={msg} />
      </Card>
    </main>
  )
}

type Run = (fn: () => Promise<unknown>, ok: string) => Promise<void>

function Definitions({ data, run }: { data: SettingsData; run: Run }) {
  const [defs, setDefs] = useState(data.definitions)
  return (
    <div>
      <p className="mt-0 text-[13px] text-muted">Standard definitions pre-filled in every new BA. Changes apply to BAs started afterwards.</p>
      {data.subcategories.map((s) => (
        <label key={s.key} className="mb-3 block text-[13px] font-semibold">
          {s.name}
          <textarea rows={2} className={`${inputCls} mt-1 resize-y font-normal`} value={defs[s.key] ?? ''} onChange={(e) => setDefs({ ...defs, [s.key]: e.target.value })} />
        </label>
      ))}
      <button type="button" className={btnPrimary} onClick={() => run(() => api.put('/api/settings/definitions', defs), 'Definitions saved.')}>Save definitions</button>
    </div>
  )
}

function RatingEditor({ data, run }: { data: SettingsData; run: Run }) {
  const [cfg, setCfg] = useState<RatingConfig>(data.rating)
  const setScale = (k: 'impact' | 'likelihood', i: number, label: string) => setCfg({ ...cfg, [k]: cfg[k].map((s, n) => (n === i ? { ...s, label } : s)) })
  const addLevel = (k: 'impact' | 'likelihood') => {
    const next = Math.max(...cfg[k].map((s) => s.value)) + 1
    const top = cfg.priorities[cfg.priorities.length - 1]
    setCfg({
      ...cfg,
      [k]: [...cfg[k], { value: next, label: `${next}` }],
      matrix: k === 'impact' ? [...cfg.matrix, cfg.likelihood.map(() => top)] : cfg.matrix.map((r) => [...r, top]),
    })
  }
  const removeLevel = (k: 'impact' | 'likelihood') => {
    if (cfg[k].length <= 2) return
    setCfg({ ...cfg, [k]: cfg[k].slice(0, -1), matrix: k === 'impact' ? cfg.matrix.slice(0, -1) : cfg.matrix.map((r) => r.slice(0, -1)) })
  }
  const setPriorities = (text: string) => {
    const list = text.split(',').map((s) => s.trim()).filter(Boolean)
    setCfg({ ...cfg, priorities: list, matrix: cfg.matrix.map((r) => r.map((c) => (list.includes(c) ? c : list[0] ?? c))) })
  }
  return (
    <div>
      <p className="mt-0 text-[13px] text-muted">
        Rating scales and the priority matrix are used everywhere: generation, dropdowns, derived priority and exports. Existing BAs keep their stored ratings; changing the number of levels does not rewrite them.
      </p>
      <div className="grid grid-cols-2 gap-6">
        {(['impact', 'likelihood'] as const).map((k) => (
          <div key={k}>
            <div className="mb-2 flex items-center justify-between text-[14px] font-bold capitalize text-navy">
              {k} scale
              <span className="flex gap-2"><button type="button" className={`${btnSecondary} px-2 py-0.5 text-[12px]`} onClick={() => addLevel(k)}>+ level</button><button type="button" className={`${btnSecondary} px-2 py-0.5 text-[12px]`} onClick={() => removeLevel(k)}>− level</button></span>
            </div>
            {cfg[k].map((s, i) => (
              <div key={s.value} className="mb-1.5 flex items-center gap-2"><span className="w-6 text-[13px] text-muted">{s.value}</span><input className={inputCls} value={s.label} onChange={(e) => setScale(k, i, e.target.value)} /></div>
            ))}
          </div>
        ))}
      </div>
      <label className="mt-5 block text-[13px] font-semibold">
        Priorities, lowest to highest (comma separated)
        <input className={`${inputCls} mt-1 font-normal`} defaultValue={cfg.priorities.join(', ')} onBlur={(e) => setPriorities(e.target.value)} />
      </label>
      <div className="mt-5 text-[14px] font-bold text-navy">Priority matrix (rows = impact, columns = likelihood)</div>
      <table className="mt-2 border-collapse text-[12px]">
        <thead>
          <tr><th className="p-1" />{cfg.likelihood.map((l) => <th key={l.value} className="p-1 text-left font-semibold">{l.label}</th>)}</tr>
        </thead>
        <tbody>
          {cfg.matrix.map((row, i) => (
            <tr key={i}>
              <th className="p-1 pr-3 text-left font-semibold">{cfg.impact[i]?.label}</th>
              {row.map((cell, j) => (
                <td key={j} className="p-1">
                  <select className={`${inputCls} py-1`} value={cell} onChange={(e) => setCfg({ ...cfg, matrix: cfg.matrix.map((r, a) => r.map((c, b) => (a === i && b === j ? e.target.value : c))) })}>
                    {cfg.priorities.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-5 flex gap-2">
        <button type="button" className={btnPrimary} onClick={() => run(() => api.put('/api/settings/rating', cfg), 'Rating scales and matrix saved.')}>Save scales and matrix</button>
        <button type="button" className={btnSecondary} onClick={() => setCfg(data.rating)}>Discard changes</button>
      </div>
    </div>
  )
}

function Reference({ data, run }: { data: SettingsData; run: Run }) {
  const [fmt, setFmt] = useState(data.referenceFormat)
  const example = fmt.replace(/\{year\}/g, '2026').replace(/\{seq(?::(\d+))?\}/g, (_m, n?: string) => '1'.padStart(n ? Number(n) : 0, '0'))
  return (
    <div>
      <p className="mt-0 text-[13px] text-muted">Tokens: <code>{'{year}'}</code> and <code>{'{seq:4}'}</code> (sequence, zero-padded to 4). Include <code>{'{year}'}</code> so numbers restart each year without clashing. Numbers are assigned when a BA is finalised and are never reused.</p>
      <input className={`${inputCls} max-w-[320px]`} value={fmt} onChange={(e) => setFmt(e.target.value)} />
      <p className="mb-3 mt-2 text-[13px]">Example: <b>{example}</b></p>
      <button type="button" className={btnPrimary} onClick={() => run(() => api.put('/api/settings/reference-format', { format: fmt }), 'Reference format saved.')}>Save</button>
    </div>
  )
}

function Templates({ data, run }: { data: SettingsData; run: Run }) {
  return (
    <div>
      <p className="mt-0 text-[13px] text-muted">
        Upload the company Word template (.docx). It is filled in place, so its formatting is kept. Use the tags listed in <code>docs/TEMPLATES.md</code>. Until one is uploaded the built-in template is used.
      </p>
      <label className={`${btnSecondary} inline-block`}>
        Upload Word template…
        <input type="file" accept=".docx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(() => api.upload('/api/settings/templates', [f]), 'Template uploaded and activated.') }} />
      </label>
      {data.templates.some((t) => t.active) && (
        <button type="button" className={`${btnSecondary} ml-2`} onClick={() => run(() => api.del('/api/settings/templates/active'), 'Back to the built-in template.')}>Use built-in template</button>
      )}
      <ul className="mt-4 list-none p-0 text-[13px]">
        {data.templates.map((t) => <li key={t.id} className="border-t border-line py-1.5">{t.name} {t.active ? <b className="text-[#1B5E3A]">(active)</b> : ''} <span className="text-muted">{new Date(t.created_at).toLocaleString()}</span></li>)}
        {data.templates.length === 0 && <li className="text-muted">Using the built-in template.</li>}
      </ul>
    </div>
  )
}

function Users() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [form, setForm] = useState({ username: '', displayName: '', role: 'auditor', password: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(async () => setUsers((await api.get<{ items: UserRow[] }>('/api/users')).items), [])
  useEffect(() => { void load() }, [load])
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); setMsg({ ok: true, text: ok }); await load() } catch (e) { setMsg({ ok: false, text: errText(e) }) } }
  return (
    <div>
      <table className="w-full border-collapse text-[13px]">
        <thead><tr className="bg-[#EEF1F7] text-left font-semibold"><th className="px-3 py-2">Username</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Status</th><th className="px-3 py-2" /></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="border-t border-line">
              <td className="px-3 py-2">{u.username}</td><td className="px-3 py-2">{u.displayName}</td>
              <td className="px-3 py-2">
                <select className={`${inputCls} py-1`} value={u.role} onChange={(e) => act(() => api.patch(`/api/users/${u.id}`, { role: e.target.value }), 'Role updated.')}><option value="auditor">Auditor</option><option value="admin">Admin</option></select>
              </td>
              <td className="px-3 py-2">{u.active ? 'Active' : 'Deactivated'}{u.mustChangePassword ? ' · must change password' : ''}</td>
              <td className="px-3 py-2 text-right">
                <button type="button" className="mr-3 cursor-pointer text-navy underline" onClick={() => { const p = window.prompt(`Temporary password for ${u.username} (12+ characters, upper, lower, number). They must change it at next sign-in.`); if (p) void act(() => api.patch(`/api/users/${u.id}`, { newPassword: p }), 'Temporary password set.') }}>Reset password</button>
                <button type="button" className="cursor-pointer text-navy underline" onClick={() => act(() => api.patch(`/api/users/${u.id}`, { active: !u.active }), u.active ? 'User deactivated.' : 'User reactivated.')}>{u.active ? 'Deactivate' : 'Reactivate'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-5 text-[14px] font-bold text-navy">Add user</div>
      <div className="mt-2 grid grid-cols-5 gap-2">
        <input className={inputCls} placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
        <input className={inputCls} placeholder="Display name" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="auditor">Auditor</option><option value="admin">Admin</option></select>
        <input className={inputCls} type="password" placeholder="Temporary password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <button type="button" className={btnPrimary} onClick={() => act(async () => { await api.post('/api/users', form); setForm({ username: '', displayName: '', role: 'auditor', password: '' }) }, 'User created. They must change the password at first sign-in.')}>Add</button>
      </div>
      <Msg m={msg} />
    </div>
  )
}

function Entities({ run }: { run: Run }) {
  const [name, setName] = useState('')
  const [dept, setDept] = useState('')
  return (
    <div>
      <p className="mt-0 text-[13px] text-muted">The dashboard projects and other sample functions are pre-loaded. Add any other function here.</p>
      <div className="flex gap-2">
        <input className={inputCls} placeholder="Function name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className={inputCls} placeholder="Department (optional)" value={dept} onChange={(e) => setDept(e.target.value)} />
        <button type="button" className={btnPrimary} disabled={name.length < 2} onClick={() => run(async () => { await api.post('/api/entities', { name, department: dept || undefined }); setName(''); setDept('') }, 'Function added.')}>Add</button>
      </div>
    </div>
  )
}
