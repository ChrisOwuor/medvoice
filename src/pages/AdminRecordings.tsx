import { useEffect, useState, type FormEvent } from 'react'
import { useAdminRecordings, useApproveRecording, useMarkAdminRecordingFormUploaded, useRejectRecording } from '../hooks/useAdmin'
import { recordingAudioUrl } from '../api/recordings.api'
import type { Recording } from '../api/types'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents, formatDuration } from '../utils/money'
import './AdminRecordings.css'

const filters = [
  { value: '', label: 'All' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

function dateTime(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`

export default function AdminRecordings() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [selectedRecording, setSelectedRecording] = useState<Recording | null>(null)
  const query = useAdminRecordings(page, status, search)
  const approve = useApproveRecording()
  const reject = useRejectRecording()
  const markFormUploaded = useMarkAdminRecordingFormUploaded()
  const data = query.data
  const pageCount = data ? Math.max(Math.ceil(data.total / data.limit), 1) : 1

  useEffect(() => {
    if (!selectedRecording) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedRecording(null) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [selectedRecording])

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
  const actionError = approve.error ?? reject.error ?? markFormUploaded.error
  return <main className="admin-content">
    <div className="recordings-toolbar"><div className="filter-tabs" aria-label="Filter recordings by status">{filters.map((item) => <button key={item.value} className={status === item.value ? 'active' : ''} onClick={() => { setStatus(item.value); setPage(1) }}>{item.label}</button>)}</div><form className="table-search" onSubmit={submitSearch}><input aria-label="Search recordings" placeholder="Search participant name or email" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><button className="button button-primary button-sm" type="submit">Search</button></form><span className="total-chip">{data?.total ?? 0} recordings</span></div>
    {actionError && <ErrorMessage message={actionError.message} />}
    <section className="admin-recordings-list" aria-label="Recordings">
      <div className="admin-recordings-head" aria-hidden="true"><span>Recording ID</span><span>Medical specialty</span><span>Topic</span><span>Actions</span></div>
      {data?.recordings.map(recording => <article className="admin-recordings-row" key={recording.id}>
        <strong className="admin-recording-id" data-label="Recording ID">{recording.recordingId || dateTime(recording.createdAt)}</strong>
        <span data-label="Medical specialty">{recording.specialty || '—'}</span>
        <span data-label="Topic">{recording.topic || '—'}</span>
        <div className="admin-recording-actions" aria-label={`Actions for ${recording.recordingId}`}>
          <button className="button button-secondary button-sm" type="button" onClick={() => setSelectedRecording(recording)}>View</button>
          <button className="button button-secondary button-sm" disabled={approve.isPending || recording.reviewStatus !== 'pending_review'} onClick={() => approve.mutate(recording.id)}>Approve</button>
          <button className="button button-danger button-sm" disabled={reject.isPending || recording.reviewStatus !== 'pending_review'} onClick={() => rejectItem(recording.id)}>Reject</button>
        </div>
      </article>)}
      {query.isPending && <div className="admin-recordings-empty"><Spinner label="Loading recordings…" /></div>}
      {data && data.recordings.length === 0 && <div className="admin-recordings-empty">No recordings match this filter.</div>}
    </section>
    {data && <div className="pagination compact-pagination"><span>{data.total} recordings · Page {page} of {pageCount}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || query.isPending} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= pageCount || query.isPending} onClick={() => setPage(value => value + 1)}>Next</button></div></div>}

    {selectedRecording && <div className="admin-recording-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedRecording(null) }}>
      <section className="admin-recording-modal" role="dialog" aria-modal="true" aria-labelledby="admin-recording-modal-title">
        <button className="admin-recording-modal-close" type="button" aria-label="Close recording details" onClick={() => setSelectedRecording(null)}>×</button>
        <span className={`status-pill status-${selectedRecording.reviewStatus}`}>{selectedRecording.reviewStatus.replace('_', ' ')}</span>
        <h2 id="admin-recording-modal-title">Recording details</h2>
        <p className="admin-recording-modal-id">{selectedRecording.recordingId}</p>
        <dl className="admin-recording-details-grid">
          <div><dt>Medical specialty</dt><dd>{selectedRecording.specialty || '—'}</dd></div>
          <div><dt>Topic</dt><dd>{selectedRecording.topic || '—'}</dd></div>
          <div><dt>Pair</dt><dd>{selectedRecording.pairId || 'Legacy pair'}</dd></div>
          <div><dt>Participants</dt><dd>{selectedRecording.participants.map(person => person.name).join(', ') || '—'}</dd></div>
          {selectedRecording.defaultCreditedTo?.length ? <div><dt>Default credit</dt><dd>{selectedRecording.defaultCreditedTo.map(person => person.name).join(', ')}</dd></div> : null}
          <div><dt>Duration</dt><dd>{formatDuration(selectedRecording.durationSec)}</dd></div>
          <div><dt>Earned each</dt><dd>{formatCents(selectedRecording.earningCents)}</dd></div>
          <div><dt>File</dt><dd>{selectedRecording.fileMetadata?.originalName ?? 'Audio recording'}</dd></div>
          <div><dt>File size</dt><dd>{formatBytes(selectedRecording.sizeBytes)}</dd></div>
          <div><dt>Format</dt><dd>{selectedRecording.fileMetadata?.contentType ?? selectedRecording.mimeType ?? 'Audio'}</dd></div>
          <div><dt>Started</dt><dd>{dateTime(selectedRecording.startedAt || selectedRecording.createdAt)}</dd></div>
          <div><dt>Ended</dt><dd>{dateTime(selectedRecording.endedAt)}</dd></div>
          <div><dt>Form upload</dt><dd>{selectedRecording.formUploadStatus === 'uploaded' ? `Uploaded ${dateTime(selectedRecording.formUploadedAt)}` : 'Not uploaded'}</dd></div>
        </dl>
        <audio className="admin-recording-modal-audio" controls preload="metadata" src={recordingAudioUrl(selectedRecording.url)} />
        <div className="admin-recording-modal-actions">
          <a className="button button-secondary" href={recordingAudioUrl(selectedRecording.url, true)}>Download audio</a>
          {selectedRecording.formUploadStatus !== 'uploaded' && <button className="button button-secondary" type="button" disabled={markFormUploaded.isPending} onClick={() => markFormUploaded.mutate(selectedRecording.id)}>{markFormUploaded.isPending ? 'Saving…' : 'Mark form done'}</button>}
          <button className="button button-primary" type="button" disabled={approve.isPending || selectedRecording.reviewStatus !== 'pending_review'} onClick={() => approve.mutate(selectedRecording.id)}>Approve</button>
          <button className="button button-danger" type="button" disabled={reject.isPending || selectedRecording.reviewStatus !== 'pending_review'} onClick={() => rejectItem(selectedRecording.id)}>Reject</button>
        </div>
      </section>
    </div>}
  </main>
}
