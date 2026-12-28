import { Link, NavLink, Outlet } from 'react-router-dom'
import { useLogout, useMe } from '../hooks/useAuth'

export default function AdminLayout() {
  const { data: user } = useMe()
  const logout = useLogout()
  return <div className="admin-layout">
    <aside className="admin-sidebar">
      <NavLink className="brand" to="/admin/users"><span className="brand-mark">M</span> Medvoice</NavLink>
      <div className="sidebar-label">ADMINISTRATION</div>
      <nav aria-label="Admin navigation">
        <NavLink to="/admin/recordings">▤ <span>Recordings</span></NavLink>
        <NavLink to="/admin/users">◉ <span>Users</span></NavLink>
        <NavLink to="/admin/pairs">♧ <span>Pairs & specialties</span></NavLink>
        <NavLink to="/admin/withdrawals">＄ <span>Withdrawals</span></NavLink>
      </nav>
      <div className="sidebar-bottom">
        <Link to="/admin/profile" className="sidebar-user profile-sidebar-link"><span className="avatar-small">{user?.name?.slice(0, 1).toUpperCase() ?? 'A'}</span><div><strong>{user?.name ?? 'Admin'}</strong><small>Administrator profile</small></div></Link>
        <button className="button button-quiet" onClick={() => logout.mutate()} disabled={logout.isPending}>{logout.isPending ? 'Signing out…' : 'Log out'}</button>
      </div>
    </aside>
    <div className="admin-main"><header className="admin-topbar"><span>Administration</span><Link to="/admin/profile" className="admin-avatar profile-top-link" aria-label="Open profile">{user?.name?.slice(0, 1).toUpperCase() || 'A'}</Link></header><Outlet /></div>
  </div>
}
