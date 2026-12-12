import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useMe } from '../hooks/useAuth'
import Spinner from './Spinner'
import { clearUnauthorizedSession } from '../api/client'

export default function ProtectedRoute() {
  const { data: user, isPending, error } = useMe()
  const location = useLocation()
  if (isPending) return <Spinner label="Checking your session…" />
  if ((error || !user) && location.pathname !== '/login') clearUnauthorizedSession()
  if (error || !user) return <Navigate to="/login" replace />
  if (user.role === 'admin' && !location.pathname.startsWith('/admin')) return <Navigate to="/admin/users" replace />
  if (user.role !== 'admin' && location.pathname.startsWith('/admin')) return <Navigate to="/dashboard" replace />
  return <Outlet />
}
