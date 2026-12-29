import { Link, NavLink, Outlet } from 'react-router-dom'
import { useLogout, useMe } from '../hooks/useAuth'

export default function UserLayout() {
  const { data: user } = useMe()
  const logout = useLogout()
  return <div className="admin-layout user-layout">
    <aside className="admin-sidebar">
      <NavLink className="brand" to="/dashboard"><span className="brand-mark">M</span> Medvoice</NavLink>
      <div className="sidebar-label">YOUR WORKSPACE</div>
      <nav aria-label="Main navigation">
        <NavLink to="/dashboard">⌂ <span>Dashboard</span></NavLink>
        <NavLink to="/studio">◉ <span>Studio (Agora)</span></NavLink>
        <NavLink to="/recordings">▤ <span>My recordings</span></NavLink>
        <NavLink to="/wallet">◇ <span>Wallet</span></NavLink>
      </nav>
      <div className="sidebar-bottom">
        <Link to="/profile" className="sidebar-user profile-sidebar-link" aria-label="Open profile">
          <span className="avatar-small">{user?.name?.slice(0, 1).toUpperCase() || 'U'}</span>
          <div><strong>{user?.name ?? 'Account'}</strong><small>View profile</small></div>
        </Link>
        <button className="button button-quiet" onClick={() => logout.mutate()} disabled={logout.isPending}>{logout.isPending ? 'Signing out…' : 'Log out'}</button>
      </div>
    </aside>
    <div className="admin-main"><header className="admin-topbar"><span>{user?.name ?? 'Medvoice'}</span><Link to="/profile" className="admin-avatar profile-top-link" aria-label="Open profile">{user?.name?.slice(0, 1).toUpperCase() || 'U'}</Link></header><Outlet /></div>
  </div>
}