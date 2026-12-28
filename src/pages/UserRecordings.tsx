import { useEffect, useState } from 'react'
import { useMyRecordings } from '../hooks/useRecordings'
import { markRecordingFormUploaded, recordingAudioUrl } from '../api/recordings.api'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Recording, RecordingReviewStatus } from '../api/types'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents, formatDuration } from '../utils/money'
import './UserRecordings.css'

const statusOptions = [
  { value: '', label: 'All' }, { value: 'pending_review', label: 'Under review' },
  { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' },
]
const statusLabel: Record<RecordingReviewStatus, string> = { pending_review: 'Under review', approved: 'Approved', rejected: 'Rejected' }
const dateTime = (value?: string) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'
const formatBytes = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`

export default function UserRecordings() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [selectedRecording, setSelectedRecording] = useState<Recording | null>(null)
  const query = useMyRecordings(page, status)
  const client = useQueryClient()
  const markUploaded = useMutation({ mutationFn: markRecordingFormUploaded, onSuccess: () => client.invalidateQueries({ queryKey: ['recordings', 'mine'] }) })

  useEffect(() => {
    if (!selectedRecording) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setSelectedRecording(null) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [selectedRecording])

  if (query.error) return <main className="page-shell"><ErrorMessage message={query.error.message} /></main>
  const data = query.data
  return <main className="page-shell recordings-page">
    <div className="recordings-heading"><h1>My recordings</h1><span>{data?.total ?? 0} total</span></div>
    <div className="recording-summary">
      <span>Total <strong>{data?.counts?.total ?? data?.total ?? '—'}</strong></span><span>Approved <strong>{data?.counts?.approved ?? '—'}</strong></span>
      <span>Rejected <strong>{data?.counts?.rejected ?? '—'}</strong></span><span>Under review <strong>{data?.counts?.pendingReview ?? '—'}</strong></span>
    </div>
    <div className="recording-filter" aria-label="Filter recordings">{statusOptions.map(option => <button key={option.value} className={status === option.value ? 'active' : ''} onClick={() => { setPage(1); setStatus(option.value) }}>{option.label}</button>)}</div>
    <section className="recordings-table-wrap" aria-label="My recordings">
      <div className="recordings-table-head" aria-hidden="true"><span>Recording ID</span><span>Medical specialty</span><span>Topic</span><span>Actions</span></div>
      {query.isPending && <Spinner label="Loading recordings…" />}
      {data?.recordings.map(recording => <article className="recordings-table-row" key={recording.id}>
        <strong className="recording-id" data-label="Recording ID">{recording.recordingId || dateTime(recording.createdAt)}</strong>
        <span data-label="Medical specialty">{recording.specialty || '—'}</span>
        <span data-label="Topic">{recording.topic || '—'}</span>
        <div className="recording-row-actions" aria-label={`Actions for ${recording.recordingId}`}>
          <button className="button button-secondary button-sm" type="button" onClick={() => setSelectedRecording(recording)}>View</button>
          <a className="button button-secondary button-sm" href={recordingAudioUrl(recording.url, true)}>Download</a>
          {recording.formUploadStatus !== 'uploaded' && <button className="button button-primary button-sm" type="button" disabled={markUploaded.isPending} onClick={() => markUploaded.mutate(recording.id)}>{markUploaded.isPending ? 'Saving…' : 'Mark uploaded'}</button>}
        </div>
      </article>)}
      {markUploaded.error && <ErrorMessage message={markUploaded.error.message} />}
      {data && data.recordings.length === 0 && <div className="surface empty-state">No recordings match this filter.</div>}
    </section>
    {data && <div className="pagination"><span>{data.total} results · Page {data.page} of {Math.max(Math.ceil(data.total / data.limit), 1)}</span><div><button className="button button-secondary button-sm" disabled={page <= 1 || query.isPending} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= Math.ceil(data.total / data.limit) || query.isPending} onClick={() => setPage(value => value + 1)}>Next</button></div></div>}

    {selectedRecording && <div className="recording-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedRecording(null) }}>
      <section className="recording-modal" role="dialog" aria-modal="true" aria-labelledby="recording-modal-title">
        <button className="recording-modal-close" type="button" aria-label="Close recording details" onClick={() => setSelectedRecording(null)}>×</button>
        <span className={'status-pill status-' + selectedRecording.reviewStatus}>{statusLabel[selectedRecording.reviewStatus]}</span>
        <h2 id="recording-modal-title">Recording details</h2>
        <p className="recording-modal-id">{selectedRecording.recordingId}</p>
        <dl className="recording-details-grid">
          <div><dt>Medical specialty</dt><dd>{selectedRecording.specialty || '—'}</dd></div>
          <div><dt>Topic</dt><dd>{selectedRecording.topic || '—'}</dd></div>
          <div><dt>Pair</dt><dd>{selectedRecording.pairId || '—'}</dd></div>
          <div><dt>Conversation partner</dt><dd>{selectedRecording.partner || '—'}</dd></div>
          <div><dt>Duration</dt><dd>{formatDuration(selectedRecording.durationSec)}</dd></div>
          <div><dt>Earnings</dt><dd>{formatCents(selectedRecording.earningCents)}</dd></div>
          <div><dt>File</dt><dd>{selectedRecording.fileMetadata?.originalName ?? 'Audio recording'}</dd></div>
          <div><dt>File size</dt><dd>{formatBytes(selectedRecording.sizeBytes)}</dd></div>
          <div><dt>Format</dt><dd>{selectedRecording.fileMetadata?.contentType ?? selectedRecording.mimeType ?? 'Audio'}</dd></div>
          <div><dt>Started</dt><dd>{dateTime(selectedRecording.startedAt)}</dd></div>
          <div><dt>Ended</dt><dd>{dateTime(selectedRecording.endedAt)}</dd></div>
          <div><dt>Form upload</dt><dd>{selectedRecording.formUploadStatus === 'uploaded' ? `Uploaded ${dateTime(selectedRecording.formUploadedAt)}` : 'Not uploaded'}</dd></div>
        </dl>
        <audio className="recording-modal-audio" controls preload="metadata" src={recordingAudioUrl(selectedRecording.url)} />
        <div className="recording-modal-actions">
          <a className="button button-secondary" href={recordingAudioUrl(selectedRecording.url, true)}>Download audio</a>
          {selectedRecording.formUploadStatus !== 'uploaded' && <button className="button button-primary" type="button" disabled={markUploaded.isPending} onClick={() => markUploaded.mutate(selectedRecording.id)}>{markUploaded.isPending ? 'Saving…' : 'Mark uploaded to form'}</button>}
        </div>
      </section>
    </div>}
  </main>
}
