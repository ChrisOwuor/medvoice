import { Link } from 'react-router-dom'
import type { User } from '../api/types'
import { useLogout } from '../hooks/useAuth'

export default function Navbar({ user: _user }: { user: User }) {
  const logout = useLogout()
  return <header className="navbar">
    <Link className="brand" to="/dashboard"><span className="brand-mark">M</span> Medvoice</Link>
    <nav aria-label="Main navigation">
      <Link to="/dashboard">Dashboard</Link>
      <Link to="/profile">Profile</Link>
      <Link to="/recordings">Recordings</Link>
      <Link to="/wallet">Wallet</Link>
      <button className="button button-quiet nav-logout" onClick={() => logout.mutate()} disabled={logout.isPending}>
        {logout.isPending ? 'Signing out…' : 'Logout'}
      </button>
    </nav>
  </header>
}
