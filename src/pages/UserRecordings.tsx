import { useState } from 'react'
import { useMyRecordings } from '../hooks/useRecordings'
import { api } from '../api/client'
import type { RecordingReviewStatus } from '../api/types'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents, formatDuration } from '../utils/money'

const statusOptions = [
  { value: '', label: 'All' }, { value: 'pending_review', label: 'Under review' },
  { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' },
]
const statusLabel: Record<RecordingReviewStatus, string> = { pending_review: 'Under review', approved: 'Approved', rejected: 'Rejected' }
const dateTime = (value?: string) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'
const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? (bytes / 1024).toFixed(0) + ' KB' : (bytes / (1024 * 1024)).toFixed(2) + ' MB'

export default function UserRecordings() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const query = useMyRecordings(page, status)
  if (query.error) return <main className="page-shell"><ErrorMessage message={query.error.message} /></main>
  const data = query.data
  return <main className="page-shell recordings-page">
    <div className="recordings-heading"><h1>My recordings</h1><span>{data?.total ?? 0} total</span></div>
    <div className="recording-summary">
      <span>Total <strong>{data?.counts?.total ?? data?.total ?? '—'}</strong></span><span>Approved <strong>{data?.counts?.approved ?? '—'}</strong></span>
      <span>Rejected <strong>{data?.counts?.rejected ?? '—'}</strong></span><span>Under review <strong>{data?.counts?.pendingReview ?? '—'}</strong></span>
    </div>
    <div className="recording-filter" aria-label="Filter recordings">{statusOptions.map(option => <button key={option.value} className={status === option.value ? 'active' : ''} onClick={() => { setPage(1); setStatus(option.value) }}>{option.label}</button>)}</div>
    <section className="user-recordings-list">
      {query.isPending && <Spinner label="Loading recordings…" />}
      {data?.recordings.map(recording => <article className="surface user-recording" key={recording.id}>
        <div className="user-recording-info">
          <span className={'status-pill status-' + recording.reviewStatus}>{statusLabel[recording.reviewStatus]}</span>
          <strong>{dateTime(recording.createdAt)}</strong>
          <span>{recording.partner || 'Conversation partner'} · {formatDuration(recording.durationSec)}</span>
          <b>{formatCents(recording.earningCents)}</b>
        </div>
        <div className="recording-file-meta"><strong>{recording.fileMetadata?.originalName ?? 'Audio recording'}</strong><span>{formatBytes(recording.sizeBytes)}</span><span>{recording.fileMetadata?.contentType ?? recording.mimeType ?? 'Audio'}</span><span>Started {dateTime(recording.startedAt)}</span><span>Ended {dateTime(recording.endedAt)}</span></div>
        <audio controls preload="metadata" crossOrigin="use-credentials" src={api.defaults.baseURL + recording.url} />
      </article>)}
      {data && data.recordings.length === 0 && <div className="surface empty-state">No recordings match this filter.</div>}
    </section>
    {data && <div className="pagination"><span>{data.total} results · Page {data.page} of {Math.max(Math.ceil(data.total / data.limit), 1)}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || query.isPending} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= Math.ceil(data.total / data.limit) || query.isPending} onClick={() => setPage(value => value + 1)}>Next</button></div></div>}
  </main>
}
