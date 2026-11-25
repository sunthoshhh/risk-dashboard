import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { ApiError, api } from '../lib/api'

export default function ChangePassword() {
  const { user, refresh, logout } = useAuth()
  const navigate = useNavigate()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next !== again) return setError('The new passwords do not match.')
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/auth/change-password', { currentPassword: current, newPassword: next })
      await refresh()
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the password.')
    } finally {
      setBusy(false)
    }
  }

  const field = 'mb-4 w-full rounded-lg border border-line px-3 py-2 text-[14px] outline-none focus:border-navy'
  return (
    <div className="flex min-h-screen items-center justify-center bg-page px-4">
      <form onSubmit={submit} className="card w-full max-w-[420px] p-8">
        <h1 className="m-0 text-[22px] font-bold text-navy">Change your password</h1>
        <p className="mb-5 mt-1 text-[13px] text-muted">
          {user?.mustChangePassword ? 'You must set a new password before continuing.' : 'Choose a new password.'} Use at least 12 characters with upper case, lower case and a number.
        </p>
        <label className="mb-1 block text-[13px] font-semibold">Current password</label>
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={field} />
        <label className="mb-1 block text-[13px] font-semibold">New password</label>
        <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={field} />
        <label className="mb-1 block text-[13px] font-semibold">Repeat new password</label>
        <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={field} />
        {error && <p role="alert" className="mb-4 mt-0 rounded-lg bg-[#FDEAEA] px-3 py-2 text-[13px] text-[#B71C1C]">{error}</p>}
        <button disabled={busy || !current || !next} type="submit" className="w-full cursor-pointer rounded-lg bg-navy py-2.5 text-[14px] font-semibold text-white disabled:opacity-50">
          {busy ? 'Saving…' : 'Change password'}
        </button>
        <button type="button" onClick={async () => { await logout(); navigate('/login') }} className="mt-3 w-full cursor-pointer text-[13px] text-muted underline">
          Sign out
        </button>
      </form>
    </div>
  )
}
