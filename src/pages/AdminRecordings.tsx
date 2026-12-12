import { useState, type FormEvent } from 'react'
import { useAdminRecordings, useApproveRecording, useRejectRecording } from '../hooks/useAdmin'
import { api } from '../api/client'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents, formatDuration } from '../utils/money'

const filters = [
  { value: '', label: 'All' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

export default function AdminRecordings() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const query = useAdminRecordings(page, status, search)
  const approve = useApproveRecording()
  const reject = useRejectRecording()
  const data = query.data
  const pageCount = data ? Math.max(Math.ceil(data.total / data.limit), 1) : 1
  if (query.error) return <main className="admin-content"><ErrorMessage message={query.error.message} /></main>
  function rejectItem(id: string) {
    const reason = window.prompt('Why are you rejecting this recording?')
    if (reason?.trim()) reject.mutate({ id, reason: reason.trim() })
  }
  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }
  return <main className="admin-content">
    <div className="recordings-toolbar"><div className="filter-tabs" aria-label="Filter recordings by status">{filters.map((item) => <button key={item.value} className={status === item.value ? 'active' : ''} onClick={() => { setStatus(item.value); setPage(1) }}>{item.label}</button>)}</div><form className="table-search" onSubmit={submitSearch}><input aria-label="Search recordings" placeholder="Search participant name or email" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><button className="button button-primary button-sm" type="submit">Search</button></form><span className="total-chip">{data?.total ?? 0} recordings</span></div>
    {(approve.error || reject.error) && <ErrorMessage message={(approve.error ?? reject.error)?.message ?? 'Review failed.'} />}
    <section className="admin-table-card compact-table-card"><div className="table-scroll"><table className="recording-table"><thead><tr><th>Date</th><th>Participants</th><th>Duration</th><th>Size</th><th>Earned each</th><th>Status</th><th>Audio</th><th>Decision</th></tr></thead><tbody>
      {data?.recordings.map((recording) => <tr key={recording.id}>
        <td>{new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(recording.createdAt))}</td>
        <td><div className="participant-list">{recording.participants.map((person, index) => <span key={person.id || `${person.name}-${index}`}>{person.name}</span>)}</div></td>
        <td>{formatDuration(recording.durationSec)}</td><td>{(recording.sizeBytes / (1024 * 1024)).toFixed(1)} MB</td><td>{formatCents(recording.earningCents)}</td>
        <td><span className={`status-pill status-${recording.reviewStatus}`}>{recording.reviewStatus.replace('_', ' ')}</span></td>
        <td><audio className="admin-audio" controls preload="none" crossOrigin="use-credentials" src={`${api.defaults.baseURL}${recording.url}`} /></td>
        <td><div className="review-actions"><button className="button button-secondary button-sm" disabled={approve.isPending || recording.reviewStatus !== 'pending_review'} onClick={() => approve.mutate(recording.id)}>Approve</button><button className="button button-danger button-sm" disabled={reject.isPending || recording.reviewStatus !== 'pending_review'} onClick={() => rejectItem(recording.id)}>Reject</button></div></td>
      </tr>)}
      {data && data.recordings.length === 0 && <tr><td colSpan={8} className="empty-cell">No recordings match this filter.</td></tr>}
      {query.isPending && <tr><td colSpan={8} className="empty-cell"><Spinner label="Loading recordings…" /></td></tr>}
    </tbody></table></div></section>
    {data && <div className="pagination compact-pagination"><span>{data.total} recordings · Page {page} of {pageCount}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || query.isPending} onClick={() => setPage((value) => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= pageCount || query.isPending} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
  </main>
}
