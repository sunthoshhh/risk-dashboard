import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'

const link = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-4 text-[14px] font-semibold border-b-2 transition-colors ${
    isActive ? 'border-white text-white' : 'border-transparent text-[#B8C6DC] hover:text-white'
  }`

export default function NavBar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const onDashboard = !['/ba', '/documents', '/settings'].some((p) => pathname === p || pathname.startsWith(`${p}/`))
  return (
    <nav className="flex items-center justify-between bg-[#0B2038] px-8 text-white">
      <div className="flex items-center gap-6">
        <span className="py-4 text-[15px] font-bold tracking-wide">Audit Risk Intelligence</span>
        <div className="flex items-center">
          <NavLink to="/" className={() => link({ isActive: onDashboard })}>
            Dashboard
          </NavLink>
          <NavLink to="/ba" className={link}>BA Generation</NavLink>
          <NavLink to="/documents" className={link}>Document Upload</NavLink>
          {/* Admin-only extra (not in the three required links): templates, rating scales, users. */}
          {user?.role === 'admin' && <NavLink to="/settings" className={link}>Settings</NavLink>}
        </div>
      </div>
      <div className="flex items-center gap-4 text-[13px]">
        <span className="text-[#B8C6DC]">
          {user?.displayName}
          {user?.role === 'admin' && <span className="ml-2 rounded bg-white/15 px-1.5 py-0.5 text-[11px] text-white">Admin</span>}
        </span>
        <button
          type="button"
          onClick={async () => {
            await logout()
            navigate('/login', { replace: true })
          }}
          className="cursor-pointer text-[#B8C6DC] underline-offset-2 hover:text-white hover:underline"
        >
          Sign out
        </button>
      </div>
    </nav>
  )
}
