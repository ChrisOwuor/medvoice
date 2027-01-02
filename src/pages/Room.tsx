import { useCallback, useMemo, useState, useSyncExternalStore, type RefCallback } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getRoom } from '../api/rooms.api'
import { useMe } from '../hooks/useAuth'
import { useCancelRecording, useCancelRoom, useConfirmRoomAudio, useEndRoom, useStartRoom } from '../hooks/useRooms'
import { RoomSession } from '../session/RoomSession'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import Waveform from '../components/Waveform'
import { formatCents, formatDuration } from '../utils/money'
import './RoomAudioOptions.css'

export default function RoomPage() {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: user } = useMe()
  const [copied, setCopied] = useState(false)
  const [consentAccepted, setConsentAccepted] = useState(false)
  const roomQuery = useQuery({ queryKey: ['room', id], queryFn: () => getRoom(id), enabled: Boolean(id), refetchInterval: 3000 })
  const session = useMemo(() => new RoomSession(id, queryClient), [id, queryClient])
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot)
  const confirm = useConfirmRoomAudio()
  const start = useStartRoom()
  const end = useEndRoom()
  const cancelRecording = useCancelRecording()
  const cancel = useCancelRoom()
  const mountRef = useCallback<RefCallback<HTMLDivElement>>((node) => {
    if (!node) return
    session.connect()
    return () => session.disconnect()
  }, [session])

  if (roomQuery.isPending) return <main className="room-page"><Spinner label="Joining room…" /></main>
  if (roomQuery.error || !roomQuery.data) return <main className="room-page"><ErrorMessage message={state.realtimeError || roomQuery.error?.message || 'Could not load this room.'} /><Link className="button button-secondary" to="/dashboard">Back home</Link></main>

  const room = roomQuery.data
  const isCreator = Boolean(user?.id && user.id === room.creatorId)
  const shareUrl = `${window.location.origin}/room/${room.id}`
  const isOnline = (memberId: string) => state.onlineUserIds.includes(memberId)
  const actionError = confirm.error ?? start.error ?? end.error ?? cancelRecording.error ?? cancel.error

  async function copyShareLink() {
    try { await navigator.clipboard.writeText(shareUrl); setCopied(true) }
    catch { setCopied(false) }
  }

  async function confirmAudio() {
    await session.confirmHeard()
    if (session.getSnapshot().microphone !== 'ready') return
    confirm.mutate({ id, consentConfirmed: true }, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['room', id] }) })
  }

  function cancelCurrentRoom() {
    if (!window.confirm('Cancel and remove this room? Anyone who joined will be returned to the dashboard.')) return
    cancel.mutate(id, { onSuccess: () => navigate('/dashboard') })
  }

  function discardCurrentRecording() {
    if (!window.confirm('Cancel this recording for both participants? The room will close and the recording will not be uploaded.')) return
    cancelRecording.mutate(id, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['room', id] }) })
  }

  const localAudioEnabled = state.microphone === 'ready'
  const earnedCents = state.receipt?.earningCents ?? room.recording?.earningCents ?? 0

  return <main className="room-page" ref={mountRef}>
    <audio ref={session.remoteAudioRef} autoPlay playsInline className="visually-hidden-audio" />
    <header className="room-header"><div><span className="eyebrow">PRIVATE ROOM</span><h1>Conversation room</h1></div><span className="room-id">{room.id}</span></header>
    <section className="room-context" aria-label="Recording details">
      <div><span>PAIR</span><strong>{room.pairId || '—'}</strong></div>
      <div><span>MEDICAL SPECIALTY</span><strong>{room.specialty || '—'}</strong></div>
      <div><span>CONVERSATION TOPIC</span><strong>{room.topic || '—'}</strong></div>
    </section>
    {actionError && <ErrorMessage message={actionError.message} />}
    {state.realtimeError && <ErrorMessage message={state.realtimeError} />}

    {room.status === 'waiting' && <section className="surface room-state-card"><span className="room-state-icon">◌</span><h2>Waiting for the other person</h2><p>Share this link so your conversation partner can join.</p><div className="room-share"><input aria-label="Shareable room link" readOnly value={shareUrl} /><button className="button button-secondary" onClick={copyShareLink}>{copied ? 'Copied' : 'Copy link'}</button></div>{isCreator && <button className="button button-danger cancel-room-button" onClick={cancelCurrentRoom} disabled={cancel.isPending}>{cancel.isPending ? 'Cancelling…' : 'Cancel room'}</button>}</section>}

    {(room.status === 'joined' || room.status === 'audio_check') && <section className="surface room-state-card room-live-card">
      <span className="eyebrow">AUDIO CHECK</span><h2>{room.status === 'audio_check' ? 'You’re both connected' : 'Get ready to talk'}</h2>
      <p className="headphones-note">For the clearest recording, please wear headphones and stay somewhere quiet.</p>
      <div className="room-members">{room.members.map((member) => <article className="room-member" key={member.id}><div className="member-name"><span className={`presence-dot ${isOnline(member.id) ? 'online' : ''}`} /><strong>{member.name}</strong><small>{isOnline(member.id) ? 'Online' : 'Offline'}</small></div><Waveform stream={member.id === user?.id ? state.localStream : state.remoteStream} label={member.id === user?.id ? 'You' : 'Other person'} /><span className="member-confirmation">{member.confirmed ? 'Audio confirmed' : 'Not confirmed yet'}</span></article>)}</div>
      <div className="room-connection"><span className={`connection-dot ${state.connection === 'connected' ? 'online' : ''}`} /> Connection: {state.connection}</div>
      {!localAudioEnabled && <button className="button button-secondary" onClick={() => void session.enableMicrophone()} disabled={state.microphone === 'requesting'}>{state.microphone === 'requesting' ? 'Requesting microphone…' : state.microphone === 'denied' ? 'Try microphone again' : 'Enable microphone'}</button>}
      {state.microphoneError && <ErrorMessage message={state.microphoneError} />}
      {localAudioEnabled && <div className="room-audio-device-settings">
        <label>Microphone / Bluetooth headset<select value={state.selectedAudioInputId} onChange={event => void session.selectAudioInput(event.target.value)}><option value="">System default microphone</option>{state.audioInputs.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>
        <label>Call audio output<select value={state.selectedAudioOutputId} onChange={event => void session.selectAudioOutput(event.target.value)} disabled={!state.audioOutputSelectionSupported}><option value="">System default output</option>{state.audioOutputs.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>
        {!state.audioOutputSelectionSupported && <small>Choose Bluetooth earbuds as the system output device in your browser or device settings.</small>}
        {state.audioDeviceError && <ErrorMessage message={state.audioDeviceError} />}
      </div>}
      {localAudioEnabled && !state.remoteStream && <p className="room-wait-note">Connecting to your conversation partner’s audio…</p>}
      {!room.members.find((member) => member.id === user?.id)?.confirmed && <><label className="room-consent"><input type="checkbox" checked={consentAccepted} onChange={event => setConsentAccepted(event.target.checked)} /><span>I confirm this is a fictional, consented recording and follows the project guidelines.</span></label><button className="button button-primary" onClick={() => void confirmAudio()} disabled={!consentAccepted || !localAudioEnabled || !state.remoteStream || confirm.isPending}>{confirm.isPending ? 'Confirming…' : 'Confirm consent and audio'}</button></>}
      {room.status === 'audio_check' && isCreator && <fieldset className="room-recording-format"><legend>Recording format</legend><label className={!state.webmRecordingSupported ? 'format-unavailable' : ''}><input type="radio" name="recording-format" value="webm" checked={state.recordingFormat === 'webm'} disabled={!state.webmRecordingSupported} onChange={() => session.setRecordingFormat('webm')} /><span><strong>WebM</strong><small>{state.webmRecordingSupported ? 'Recommended · upload now, encode later' : 'Not supported by this browser'}</small></span></label><label><input type="radio" name="recording-format" value="mp3" checked={state.recordingFormat === 'mp3'} onChange={() => session.setRecordingFormat('mp3')} /><span><strong>MP3</strong><small>Encode in the browser while recording</small></span></label></fieldset>}
      {room.status === 'audio_check' && isCreator && <button className="button button-primary start-room-button" onClick={() => start.mutate(id, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['room', id] }) })} disabled={start.isPending || !localAudioEnabled || !state.remoteStream}>{start.isPending ? 'Starting…' : 'START recording'}</button>}
      {room.status === 'audio_check' && !isCreator && <p className="room-wait-note">The host will start the recording when you’re both ready.</p>}
      {isCreator && <button className="button button-danger cancel-room-button" onClick={cancelCurrentRoom} disabled={cancel.isPending}>{cancel.isPending ? 'Cancelling…' : 'Cancel room'}</button>}
    </section>}

    {room.status === 'recording' && <section className="surface room-state-card room-live-card">
      <span className={`recording-badge ${state.paused ? 'paused' : ''}`}><i /> {state.paused ? 'Paused' : 'Recording'}</span><p className="room-recording-reference">{room.pairId} · {room.recordingId}</p><div className="recording-clock">{formatDuration(state.elapsedSeconds)}</div>
      <p>{state.paused ? 'Recording is paused for both participants.' : 'Both devices are keeping a local copy of this conversation.'}</p>
      {state.uploadError && <ErrorMessage message={state.uploadError} />}
      <div className="room-members recording-members">{room.members.map((member) => <article className="room-member" key={member.id}><div className="member-name"><span className={`presence-dot ${isOnline(member.id) ? 'online' : ''}`} /><strong>{member.name}</strong><small>{isOnline(member.id) ? 'Online' : 'Offline'}</small></div><Waveform stream={member.id === user?.id ? state.localStream : state.remoteStream} label={member.id === user?.id ? 'You' : 'Other person'} /></article>)}</div>
      <div className="room-recording-actions">
        <button className="button button-secondary" onClick={() => void session.togglePause()}>{state.paused ? 'Resume recording' : 'Pause recording'}</button>
        <button className="button button-secondary" onClick={() => void session.downloadLocalCopy()} disabled={!state.localCopyAvailable}>Download my copy</button>
        <button className="button button-danger end-room-button" onClick={() => end.mutate(id, { onSuccess: () => queryClient.invalidateQueries({ queryKey: ['room', id] }) })} disabled={end.isPending}>{end.isPending ? 'Ending…' : 'END recording'}</button>
        <button className="button button-danger" onClick={discardCurrentRecording} disabled={cancelRecording.isPending}>{cancelRecording.isPending ? 'Cancelling…' : 'Cancel recording'}</button>
      </div>
    </section>}

    {room.status === 'processing' && <section className="surface room-state-card"><span className="room-state-icon">◌</span><h2>Saving your conversation…</h2>{isCreator ? <><p>Your recording is ready to upload. If you recovered a copy from your partner, choose it here.</p><label className="button button-secondary">Choose partner’s recording<input type="file" accept="audio/webm,audio/mpeg,.webm,.mp3" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void session.uploadProvidedCopy(file) }} /></label>{state.uploadProgress !== null && <div className="upload-progress"><div style={{ width: `${state.uploadProgress}%` }} /><span>{state.uploadProgress}%</span></div>}{state.uploadError && <ErrorMessage message={state.uploadError} />}{state.uploadError && state.canRetryUpload && <button className="button button-primary" onClick={() => void session.retryUpload()}>Retry upload</button>}</> : <><p>The host is saving the recording. You can download your local copy.</p><button className="button button-secondary" onClick={() => void session.downloadLocalCopy()} disabled={!state.localCopyAvailable}>Download my copy</button></>}<button className="button button-danger" onClick={discardCurrentRecording} disabled={cancelRecording.isPending}>{cancelRecording.isPending ? 'Cancelling…' : 'Cancel recording'}</button></section>}

    {room.status === 'cancelled' && <section className="surface room-state-card"><span className="room-state-icon failed">×</span><h2>Recording cancelled</h2><p>The room was closed. Nothing was uploaded.</p><Link className="button button-primary" to="/dashboard">Back to dashboard</Link></section>}

    {room.status === 'submitted' && <section className="surface room-state-card"><span className="room-state-icon success">✓</span><h2>Saved!</h2><p>You earned <strong>{formatCents(earnedCents)}</strong> (under review).</p><Link className="button button-primary" to="/recordings">View my recordings</Link></section>}

    {room.status === 'failed' && <section className="surface room-state-card"><span className="room-state-icon failed">!</span><h2>Recording could not be saved</h2><p>{state.uploadError || 'This room ended without a completed recording upload.'}</p>{isCreator && state.uploadError && <button className="button button-primary" onClick={() => void session.retryUpload()}>Retry upload</button>}<Link className="button button-secondary" to="/dashboard">Back to dashboard</Link></section>}
  </main>
}
