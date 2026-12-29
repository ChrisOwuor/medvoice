import { createBrowserRouter, Navigate } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import GuestRoute from './components/GuestRoute'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import Register from './pages/Register'
import Dashboard from './pages/Dashboard'
import Profile from './pages/Profile'
import Room from './pages/Room'
import NotFound from './pages/NotFound'
import AdminUsers from './pages/AdminUsers'
import AdminRecordings from './pages/AdminRecordings'
import AdminWithdrawals from './pages/AdminWithdrawals'
import AdminPairs from './pages/AdminPairs'
import UserRecordings from './pages/UserRecordings'
import Wallet from './pages/Wallet'
import Spinner from './components/Spinner'
const Studio = lazy(() => import('./pages/Studio'))
import AdminLayout from './components/AdminLayout'
import UserLayout from './components/UserLayout'

export const router = createBrowserRouter([
  { element: <GuestRoute />, children: [
    { path: '/login', element: <Login /> },
    { path: '/register', element: <Register /> },
  ] },
  { element: <ProtectedRoute />, children: [
    { element: <UserLayout />, children: [
      { path: '/dashboard', element: <Dashboard /> },
      { path: '/profile', element: <Profile /> },
      { path: '/recordings', element: <UserRecordings /> },
      { path: '/wallet', element: <Wallet /> },
      { path: '/room/:id', element: <Room /> },
      { path: '/studio', element: <Suspense fallback={<Spinner label="Loading Studio…" />}><Studio /></Suspense> },
      { path: '/studio/join', element: <Navigate to="/studio" replace /> },
      { path: '/studio/:id', element: <Suspense fallback={<Spinner label="Loading Studio…" />}><Studio /></Suspense> },
    ] },
    { element: <AdminLayout />, children: [
      { path: '/admin', element: <Navigate to="/admin/users" replace /> },
      { path: '/admin/users', element: <AdminUsers /> },
      { path: '/admin/pairs', element: <AdminPairs /> },
      { path: '/admin/recordings', element: <AdminRecordings /> },
      { path: '/admin/withdrawals', element: <AdminWithdrawals /> },
      { path: '/admin/profile', element: <Profile /> },
    ] },
  ] },
  { path: '/', element: <Navigate to="/dashboard" replace /> },
  { path: '*', element: <NotFound /> },
])