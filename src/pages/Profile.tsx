import { useMe } from '../hooks/useAuth'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'

export default function Profile() {
  const { data: user, error, isPending } = useMe()
  if (isPending) return <Spinner />
  if (!user) return <main className="page-shell"><ErrorMessage message={error?.message ?? 'Your profile could not be loaded.'} /></main>
  const memberSince = user.createdAt && !Number.isNaN(new Date(user.createdAt).getTime())
    ? new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(user.createdAt))
    : '—'
  return <main className="page-shell">
    <div className="page-heading minimal-profile-heading"><div><span className="eyebrow">ACCOUNT</span><h1>Profile</h1></div></div>
    <div className="profile-grid">
      <section className="surface profile-card minimal-profile-card"><div className="avatar">{user.name?.trim().charAt(0).toUpperCase() || 'U'}</div><div><h2>{user.name || 'Member'}</h2><p className="muted">{user.email}</p></div><span className="role-pill">{user.role ?? 'user'}</span>
        <div className="detail-row"><span>Member since</span><strong>{memberSince}</strong></div>
      </section>
    </div>
  </main>
}
