import { useState, type FormEvent } from 'react'
import { useAdminWithdrawals, useApproveWithdrawal, useMarkWithdrawalPaid, useRejectWithdrawal } from '../hooks/useAdmin'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents } from '../utils/money'

const filters = [{ value: '', label: 'All' }, { value: 'pending_review', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'paid', label: 'Paid' }]
export default function AdminWithdrawals() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('pending_review')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const query = useAdminWithdrawals(page, status, search)
  const approve = useApproveWithdrawal()
  const reject = useRejectWithdrawal()
  const paid = useMarkWithdrawalPaid()
  const data = query.data
  const pageCount = data ? Math.max(Math.ceil(data.total / data.limit), 1) : 1
  const errors = [query.error, approve.error, reject.error, paid.error].filter(Boolean)
  function rejectRequest(id: string) { const reason = window.prompt('Reason for rejecting this withdrawal?'); if (reason?.trim()) reject.mutate({ id, reason: reason.trim() }) }
  function markPaid(id: string) { const paymentReference = window.prompt('Payment reference (optional):') ?? ''; paid.mutate({ id, paymentReference: paymentReference.trim() || undefined }) }
  function submitSearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setPage(1); setSearch(searchInput.trim()) }
  return <main className="admin-content">
    {errors.map((error, index) => <ErrorMessage key={index} message={error!.message} />)}
    <div className="withdrawals-toolbar">
      <div className="filter-tabs" aria-label="Filter withdrawal requests">{filters.map(item => <button key={item.value} className={status === item.value ? 'active' : ''} onClick={() => { setPage(1); setStatus(item.value) }}>{item.label}</button>)}</div>
      <form className="table-search" onSubmit={submitSearch}><input aria-label="Search withdrawals" placeholder="Search user, method, or reference" value={searchInput} onChange={event => setSearchInput(event.target.value)} /><button className="button button-primary button-sm" type="submit">Search</button></form>
      <span className="total-chip">{data?.total ?? 0} withdrawals</span>
    </div>
    <section className="admin-table-card compact-table-card"><div className="table-scroll"><table><thead><tr><th>Requested</th><th>User</th><th>Amount</th><th>Method</th><th>Payout details</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {data?.withdrawals.map(item => <tr key={item.id}><td>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</td><td><div className="table-person"><div><strong>{item.user?.name ?? 'User'}</strong><small>{item.user?.email ?? ''}</small></div></div></td><td>{formatCents(item.amountCents)}</td><td>{item.payoutMethod}</td><td className="payout-detail-cell">{item.payoutDetails}</td><td><span className={'status-pill status-' + item.status}>{item.status.replace('_', ' ')}</span></td><td><div className="review-actions">
        {item.status === 'pending_review' && <><button className="button button-secondary button-sm" disabled={approve.isPending || reject.isPending} onClick={() => approve.mutate(item.id)}>Approve</button><button className="button button-danger button-sm" disabled={approve.isPending || reject.isPending} onClick={() => rejectRequest(item.id)}>Reject</button></>}
        {item.status === 'approved' && <button className="button button-primary button-sm" disabled={paid.isPending} onClick={() => markPaid(item.id)}>Mark paid</button>}
        {item.status === 'paid' && item.paymentReference && <small>{item.paymentReference}</small>}
        {item.status === 'rejected' && item.rejectReason && <small>{item.rejectReason}</small>}
      </div></td></tr>)}
      {query.isPending && <tr><td colSpan={7} className="empty-cell"><Spinner label="Loading withdrawals…" /></td></tr>}
      {data && data.withdrawals.length === 0 && <tr><td colSpan={7} className="empty-cell">No withdrawal requests match this search.</td></tr>}
    </tbody></table></div></section>
    {data && <div className="pagination compact-pagination"><span>{data.total} withdrawals · Page {page} of {pageCount}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || query.isPending} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= pageCount || query.isPending} onClick={() => setPage(value => value + 1)}>Next</button></div></div>}
  </main>
}
