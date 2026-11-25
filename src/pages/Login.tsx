import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ApiError } from '../lib/api'

export default function Login() {
  const { user, login, loading } = useAuth()
  const navigate = useNavigate()
  const loc = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const from = (loc.state as { from?: string } | null)?.from ?? '/'

  if (!loading && user) return <Navigate to={user.mustChangePassword ? '/change-password' : from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const u = await login(username, password)
      navigate(u.mustChangePassword ? '/change-password' : from, { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-4">
      <form onSubmit={submit} className="card w-full max-w-[400px] p-8">
        <h1 className="m-0 text-[24px] font-bold text-navy">Audit Risk Intelligence</h1>
        <p className="mb-6 mt-1 text-[14px] text-muted">Sign in to continue</p>
        <label className="mb-1 block text-[13px] font-semibold text-ink" htmlFor="u">Username</label>
        <input id="u" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)}
          className="mb-4 w-full rounded-lg border border-line px-3 py-2 text-[14px] outline-none focus:border-navy" />
        <label className="mb-1 block text-[13px] font-semibold text-ink" htmlFor="p">Password</label>
        <input id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded-lg border border-line px-3 py-2 text-[14px] outline-none focus:border-navy" />
        {import.meta.env.VITE_MOCK === 'true' && (
          <p className="mb-4 mt-0 rounded-lg bg-[#EEF3FB] px-3 py-2 text-[12px] text-[#44526A]">
            Demo only (sample data, nothing is saved). Sign in as <b>admin</b> / <b>demo</b> (admin) or <b>priya.nair</b> / <b>demo</b> (auditor).
          </p>
        )}
        {error && <p role="alert" className="mb-4 mt-0 rounded-lg bg-[#FDEAEA] px-3 py-2 text-[13px] text-[#B71C1C]">{error}</p>}
        <button disabled={busy || !username || !password} type="submit"
          className="w-full cursor-pointer rounded-lg bg-navy py-2.5 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  )
}
