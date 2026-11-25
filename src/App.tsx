import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, RequireAuth } from './auth/AuthContext'
import NavBar from './components/NavBar'
import { NotFound } from './components/ui'
import BaGeneration from './pages/BaGeneration'
import BaWorkflow from './pages/BaWorkflow'
import ChangePassword from './pages/ChangePassword'
import Dashboard from './pages/Dashboard'
import DocumentUpload from './pages/DocumentUpload'
import FunctionPage from './pages/FunctionPage'
import History from './pages/History'
import Login from './pages/Login'
import Project from './pages/Project'
import Risk from './pages/Risk'
import Settings from './pages/Settings'

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

/** The dashboard pages (home, project, risk, history), exported separately so scripts/check-routes can render them without a session. */
export function DashboardRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/project/:projectId" element={<Project />} />
      <Route path="/project/:projectId/risk/:categoryId" element={<Risk />} />
      <Route path="/project/:projectId/history" element={<History />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}

const Shell = ({ children, admin }: { children: ReactNode; admin?: boolean }) => (
  <RequireAuth admin={admin}>
    <NavBar />
    {children}
  </RequireAuth>
)

export default function App() {
  return (
    <AuthProvider>
      <ScrollTop />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/change-password" element={<RequireAuth><ChangePassword /></RequireAuth>} />
        <Route path="/ba" element={<Shell><BaGeneration /></Shell>} />
        <Route path="/documents" element={<Shell><DocumentUpload /></Shell>} />
        <Route path="/ba/function/:entityId" element={<Shell><FunctionPage /></Shell>} />
        <Route path="/ba/:baId" element={<Shell><BaWorkflow /></Shell>} />
        <Route path="/library" element={<Navigate to="/ba" replace />} />
        <Route path="/settings" element={<Shell admin><Settings /></Shell>} />
        <Route path="/*" element={<Shell><DashboardRoutes /></Shell>} />
      </Routes>
    </AuthProvider>
  )
}
