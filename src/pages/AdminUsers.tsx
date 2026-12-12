import { useState, type FormEvent } from 'react'
import { useAdminUsers } from '../hooks/useAdmin'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents } from '../utils/money'

export default function AdminUsers() {
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const { data, error, isPending } = useAdminUsers(page, search)
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }
  if (error) return <main className="admin-content"><ErrorMessage message={error.message} /></main>
  return <main className="admin-content">
    <div className="table-toolbar"><form className="table-search" onSubmit={submitSearch}><input aria-label="Search users" placeholder="Search name or email" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><button className="button button-primary button-sm" type="submit">Search</button></form><span className="total-chip">{data?.total ?? 0} users</span></div>
    <section className="admin-table-card compact-table-card"><div className="table-scroll"><table><thead><tr><th>User</th><th>Role</th><th>Submitted</th><th>Pending balance</th><th>Available balance</th><th>Member since</th></tr></thead><tbody>
      {!isPending && data?.users.map((user) => {
        const name = typeof user.name === 'string' && user.name.trim() ? user.name.trim() : 'Unnamed user'
        const email = typeof user.email === 'string' ? user.email : 'No email available'
        const createdAt = user.createdAt && !Number.isNaN(new Date(user.createdAt).getTime())
          ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(user.createdAt))
          : '—'
        return <tr key={user.id || `${email}-${createdAt}`}><td><div className="table-person"><span className="avatar-small">{name.slice(0, 1).toUpperCase()}</span><div><strong>{name}</strong><small>{email}</small></div></div></td><td><span className="role-pill">{user.role ?? 'user'}</span></td><td>{user.submittedCount ?? 0}</td><td>{formatCents(user.balance?.pendingCents ?? 0)}</td><td>{formatCents(user.balance?.availableCents ?? 0)}</td><td>{createdAt}</td></tr>
      })}
      {!isPending && data?.users.length === 0 && <tr><td colSpan={6} className="empty-cell">No users found.</td></tr>}
      {isPending && <tr><td colSpan={6} className="empty-cell"><Spinner label="Loading users…" /></td></tr>}
    </tbody></table></div></section>
    {data && <div className="pagination compact-pagination"><span>{data.total} users · Page {data.page} of {Math.max(data.totalPages, 1)}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || isPending} onClick={() => setPage((value) => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= data.totalPages || isPending} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
  </main>
}
