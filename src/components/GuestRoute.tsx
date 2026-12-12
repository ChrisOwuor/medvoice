import { Navigate, Outlet } from 'react-router-dom'
import { useMe } from '../hooks/useAuth'
import Spinner from './Spinner'

export default function GuestRoute() {
  const { data: user, isPending } = useMe()
  if (isPending) return <Spinner label="Checking your session…" />
  if (user) return <Navigate to="/dashboard" replace />
  return <Outlet />
}
