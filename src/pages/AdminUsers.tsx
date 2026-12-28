import { useState, type FormEvent } from 'react'
import { useAdminUsers, useCreateAdminUser, useResetAdminUserPassword, useUpdateAdminUser } from '../hooks/useAdmin'
import type { User } from '../api/types'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents } from '../utils/money'

export default function AdminUsers() {
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<User | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [notice, setNotice] = useState('')
  const [pageNotice, setPageNotice] = useState('')
  const { data, error, isPending } = useAdminUsers(page, search)
  const createUser = useCreateAdminUser()
  const update = useUpdateAdminUser()
  const reset = useResetAdminUserPassword()
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }
  function manage(user: User) { setSelected(user); setName(user.name); setEmail(user.email); setPassword(''); setNotice(''); update.reset(); reset.reset() }
  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    try { await update.mutateAsync({ id: selected.id, name, email }); setNotice('User details updated.') }
    catch (err) { setNotice(err instanceof Error ? err.message : 'Could not update user details.') }
  }
  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    try { await reset.mutateAsync({ id: selected.id, password }); setPassword(''); setNotice('Password reset successfully.') }
    catch (err) { setNotice(err instanceof Error ? err.message : 'Could not reset password.') }
  }
  async function saveNewUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      await createUser.mutateAsync({ name, email, password })
      setCreateOpen(false)
      setName('')
      setEmail('')
      setPassword('')
      setPageNotice('User created. They can now sign in with the temporary password.')
    } catch (err) {
      setPageNotice(err instanceof Error ? err.message : 'Could not create user.')
    }
  }
  if (error) return <main className="admin-content"><ErrorMessage message={error.message} /></main>
  return <main className="admin-content">
    <div className="page-heading"><div><span className="eyebrow">ADMINISTRATION</span><h1>User management</h1><p>Edit account details and reset passwords.</p></div><button className="button button-primary" onClick={() => { setName(''); setEmail(''); setPassword(''); setPageNotice(''); setCreateOpen(true) }}>Create user</button></div>
    {pageNotice && <p className={pageNotice.startsWith('Could not') ? 'user-page-notice user-page-error' : 'user-page-notice'} role="status">{pageNotice}</p>}
    <div className="table-toolbar"><form className="table-search" onSubmit={submitSearch}><input aria-label="Search users" placeholder="Search name or email" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><button className="button button-primary button-sm" type="submit">Search</button></form><span className="total-chip">{data?.total ?? 0} users</span></div>
    <section className="admin-table-card compact-table-card"><div className="table-scroll"><table><thead><tr><th>User</th><th>Role</th><th>Submitted</th><th>Pending balance</th><th>Available balance</th><th>Member since</th><th>Actions</th></tr></thead><tbody>
      {!isPending && data?.users.map((user) => {
        const name = typeof user.name === 'string' && user.name.trim() ? user.name.trim() : 'Unnamed user'
        const email = typeof user.email === 'string' ? user.email : 'No email available'
        const createdAt = user.createdAt && !Number.isNaN(new Date(user.createdAt).getTime())
          ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(user.createdAt))
          : '—'
        return <tr key={user.id || `${email}-${createdAt}`}><td><div className="table-person"><span className="avatar-small">{name.slice(0, 1).toUpperCase()}</span><div><strong>{name}</strong><small>{email}</small></div></div></td><td><span className="role-pill">{user.role ?? 'user'}</span></td><td>{user.submittedCount ?? 0}</td><td>{formatCents(user.balance?.pendingCents ?? 0)}</td><td>{formatCents(user.balance?.availableCents ?? 0)}</td><td>{createdAt}</td><td><button className="button button-secondary button-sm" onClick={() => manage(user)}>Manage</button></td></tr>
      })}
      {!isPending && data?.users.length === 0 && <tr><td colSpan={7} className="empty-cell">No users found.</td></tr>}
      {isPending && <tr><td colSpan={7} className="empty-cell"><Spinner label="Loading users…" /></td></tr>}
    </tbody></table></div></section>
    {data && <div className="pagination compact-pagination"><span>{data.total} users · Page {data.page} of {Math.max(data.totalPages, 1)}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || isPending} onClick={() => setPage((value) => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= data.totalPages || isPending} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
    {selected && <div className="user-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><section className="user-modal" role="dialog" aria-modal="true" aria-labelledby="user-modal-title"><button className="user-modal-close" onClick={() => setSelected(null)} aria-label="Close">×</button><span className="eyebrow">ACCOUNT</span><h2 id="user-modal-title">Manage user</h2><p className="muted">{selected.email}</p>
      <form className="user-management-form" onSubmit={saveDetails}><h3>Personal details</h3><label>Name<input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label><label>Email<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><button className="button button-primary" disabled={update.isPending}>{update.isPending ? 'Saving…' : 'Save details'}</button></form>
      <form className="user-management-form" onSubmit={savePassword}><h3>Reset password</h3><label>Temporary password<input type="password" required minLength={8} maxLength={200} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label><small>The user can sign in with this password. Share it with them through your usual secure channel.</small><button className="button button-secondary" disabled={reset.isPending}>{reset.isPending ? 'Resetting…' : 'Reset password'}</button></form>
      {notice && <p className={notice.includes('successfully') || notice.includes('updated') ? 'user-modal-notice' : 'user-modal-error'} role="status">{notice}</p>}
    </section></div>}
    {createOpen && <div className="user-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCreateOpen(false) }}><section className="user-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title"><button className="user-modal-close" onClick={() => setCreateOpen(false)} aria-label="Close">×</button><span className="eyebrow">ACCOUNT</span><h2 id="create-user-title">Create user</h2><p className="muted">The account will be created with the standard user role.</p><form className="user-management-form" onSubmit={saveNewUser}><label>Name<input autoFocus required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label><label>Email<input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label>Temporary password<input type="password" required minLength={8} maxLength={200} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label><small>Give the user this password securely. They can sign in with it immediately.</small><button className="button button-primary" disabled={createUser.isPending}>{createUser.isPending ? 'Creating…' : 'Create user'}</button></form></section></div>}
  </main>
}
