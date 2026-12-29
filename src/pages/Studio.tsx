import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import AgoraRTC, { type IAgoraRTCClient, type IAgoraRTCRemoteUser, type IMicrophoneAudioTrack, type IRemoteAudioTrack } from 'agora-rtc-sdk-ng'
import { api } from '../api/client'
import { createRoom, getRoom, getRoomOptions, joinRoom, confirmRoomAudio, startRoom, endRoom, retryRoomUpload } from '../api/rooms.api'
import { uploadRoomRecording } from '../api/recordings.api'
import { useMe } from '../hooks/useAuth'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import Waveform from '../components/Waveform'
import './RoomAudioOptions.css'
import './StudioRoom.css'

function extractRoomId(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  try { return new URL(trimmed).pathname.split('/').filter(Boolean).at(-1) ?? '' }
  catch { return trimmed.replace(/^\/+|\/+$/g, '').split('/').at(-1) ?? '' }
}
type TokenResponse = { appId: string; channel: string; uid: number; token: string; expiresAt: number }
interface AudioDeviceOption { deviceId: string; label: string }
export default function Studio() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data: me } = useMe()
  const opts = useQuery({ queryKey: ['pairs', 'room-options'], queryFn: getRoomOptions, enabled: !id })
  const roomQuery = useQuery({ queryKey: ['room', id], queryFn: () => getRoom(id), enabled: Boolean(id), refetchInterval: 2000 })
  const [pairId, setPairId] = useState(''); const [specialty, setSpecialty] = useState(''); const [topic, setTopic] = useState(''); const [roomInput, setRoomInput] = useState('')
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(''); const [joined, setJoined] = useState(false); const [busy, setBusy] = useState(false); const [uploadPct, setUploadPct] = useState<number | null>(null)
  const [localReady, setLocalReady] = useState(false); const [remoteReady, setRemoteReady] = useState(false); const [remoteJoined, setRemoteJoined] = useState(false); const [audioInputs, setAudioInputs] = useState<AudioDeviceOption[]>([]); const [audioOutputs, setAudioOutputs] = useState<AudioDeviceOption[]>([]); const [selectedAudioInputId, setSelectedAudioInputId] = useState(''); const [selectedAudioOutputId, setSelectedAudioOutputId] = useState(''); const [audioDeviceError, setAudioDeviceError] = useState(''); const [localStream, setLocalStream] = useState<MediaStream | null>(null); const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null); const defaultAudioInputId = useRef(''); const client = useRef<IAgoraRTCClient | undefined>(undefined); const localTrack = useRef<IMicrophoneAudioTrack | undefined>(undefined); const remoteTrack = useRef<IRemoteAudioTrack | undefined>(undefined); const context = useRef<AudioContext | undefined>(undefined); const recorder = useRef<MediaRecorder | undefined>(undefined); const chunks = useRef<Blob[]>([]); const blob = useRef<Blob | undefined>(undefined); const recording = useRef(false)
  const room = roomQuery.data
  const isCreator = Boolean(room && me?.id === room.creatorId)
  const isRoomMember = Boolean(room && me && room.members.some(member => member.id === me.id))
  const shareUrl = id ? window.location.origin + '/studio/' + id : ''
  const [elapsed, setElapsed] = useState(0); const [showLimitWarning, setShowLimitWarning] = useState(false); const autoFinishStarted = useRef(false)
  useEffect(() => { if (!room?.startedAt || room.status !== 'recording') return; const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - Date.parse(room.startedAt!)) / 1000))); update(); const timer = window.setInterval(update, 1000); return () => window.clearInterval(timer) }, [room?.status, room?.startedAt])
  useEffect(() => { if (room?.status === 'recording' && elapsed >= 3300 && elapsed < 3600) setShowLimitWarning(true) }, [elapsed, room?.status])
  useEffect(() => { if (room?.status !== 'recording' || elapsed < 3600 || !isCreator || autoFinishStarted.current) return; autoFinishStarted.current = true; setShowLimitWarning(false); void finish() }, [elapsed, isCreator, room?.status])
  useEffect(() => {
    if (!id || !room || !me || isRoomMember) return
    let cancelled = false
    void joinRoom(id).then(() => { if (!cancelled) void qc.invalidateQueries({ queryKey: ['room', id] }) }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not join this Studio room.') })
    return () => { cancelled = true }
  }, [id, Boolean(room), isRoomMember, me?.id, qc])
  useEffect(() => {
    if (!id || !room || !me || !isRoomMember || client.current) return
    let cancelled = false
    void (async () => {
      try {
        const { data } = await api.get<TokenResponse>('/rtc/agora-token/' + encodeURIComponent(id))
        if (cancelled) return
        const rtc = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' })
        client.current = rtc
        rtc.on('user-joined', () => setRemoteJoined(true))
        rtc.on('user-left', () => {
          setRemoteJoined(false)
          setRemoteReady(false)
          setRemoteStream(null)
          remoteTrack.current = undefined
        })
        rtc.on('user-published', async (user: IAgoraRTCRemoteUser, mediaType) => {
          if (mediaType !== 'audio') return
          try {
            await rtc.subscribe(user, mediaType)
            if (!user.audioTrack || cancelled) return
            remoteTrack.current = user.audioTrack
            setRemoteStream(new MediaStream([user.audioTrack.getMediaStreamTrack()]))
            setRemoteJoined(true)
            setRemoteReady(true)
            user.audioTrack.play()
          } catch (e) {
            setError(e instanceof Error ? 'Could not subscribe to the other participant audio: ' + e.message : 'Could not subscribe to the other participant audio.')
          }
        })
        rtc.on('user-unpublished', user => {
          if (user.audioTrack === remoteTrack.current) {
            remoteTrack.current = undefined
            setRemoteStream(null)
            setRemoteReady(false)
          }
        })
        await rtc.join(data.appId, data.channel, data.token, data.uid)
        if (cancelled) { await rtc.leave(); return }
        const mic = await AgoraRTC.createMicrophoneAudioTrack({ microphoneId: selectedAudioInputId || undefined, AEC: true, ANS: false, AGC: false })
        defaultAudioInputId.current = mic.getMediaStreamTrack().getSettings().deviceId || ''; localTrack.current = mic
        await rtc.publish(mic)
        setLocalStream(new MediaStream([mic.getMediaStreamTrack()]))
        setLocalReady(true)
        setJoined(true)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Agora could not join this call.')
      }
    })()
    return () => {
      cancelled = true
      recording.current = false
      recorder.current?.stop()
      localTrack.current?.stop()
      localTrack.current?.close()
      setLocalStream(null)
      setRemoteStream(null)
      void client.current?.leave()
      void context.current?.close()
      client.current = undefined
    }
  }, [id, isRoomMember, me?.id])
  useEffect(() => {
    if (!localReady) return
    let cancelled = false
    const refresh = async () => {
      try {
        const [inputs, outputs] = await Promise.all([AgoraRTC.getMicrophones(true), AgoraRTC.getPlaybackDevices(true)])
        if (cancelled) return
        setAudioInputs(inputs.map((device, index) => ({ deviceId: device.deviceId, label: device.label || 'Microphone ' + (index + 1) })))
        setAudioOutputs(outputs.map((device, index) => ({ deviceId: device.deviceId, label: device.label || 'Output ' + (index + 1) })))
      } catch (e) {
        if (!cancelled) setAudioDeviceError(e instanceof Error ? e.message : 'Could not list audio devices.')
      }
    }
    void refresh()
    navigator.mediaDevices?.addEventListener('devicechange', refresh)
    return () => { cancelled = true; navigator.mediaDevices?.removeEventListener('devicechange', refresh) }
  }, [localReady])
  useEffect(() => {
    if (!selectedAudioOutputId || !remoteReady || !remoteTrack.current) return
    void remoteTrack.current.setPlaybackDevice(selectedAudioOutputId).catch(e => setAudioDeviceError(e instanceof Error ? 'Could not select this output device: ' + e.message : 'This browser cannot select an output device.'))
  }, [remoteReady, selectedAudioOutputId])
  useEffect(() => {
    if (!room || !isCreator || room.status !== 'recording' || recording.current || !localTrack.current || !remoteTrack.current) return
    const audioContext = new AudioContext(); context.current = audioContext
    const dest = audioContext.createMediaStreamDestination()
    for (const track of [localTrack.current.getMediaStreamTrack(), remoteTrack.current.getMediaStreamTrack()]) audioContext.createMediaStreamSource(new MediaStream([track])).connect(dest)
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type))
    if (!mimeType) { setError('This browser cannot record audio/webm. Use a supported desktop browser.'); return }
    chunks.current = []; const r = new MediaRecorder(dest.stream, { mimeType }); recorder.current = r
    r.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data) }
    r.onstop = () => { blob.current = new Blob(chunks.current, { type: mimeType }); recording.current = false; void audioContext.close() }
    r.start(1000); recording.current = true
  }, [room?.status, isCreator, localReady, remoteReady])
  async function create(event: React.FormEvent) { event.preventDefault(); setBusy(true); setError(''); try { const created = await createRoom({ pairId: pairId || opts.data?.pairs[0]?.pairId || '', specialty, topic: topic.trim(), rtcProvider: 'agora' }); navigate(`/studio/${created.id}`) } catch (e) { setError(e instanceof Error ? e.message : 'Could not create Studio room.') } finally { setBusy(false) } }
  async function joinFromStudio(event: React.FormEvent) {
    event.preventDefault()
    const target = extractRoomId(roomInput)
    if (!target) { setError('Enter the Studio invitation link or room ID.'); return }
    setBusy(true); setError('')
    try { await joinRoom(target); navigate('/studio/' + target) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not join this Studio room.') }
    finally { setBusy(false) }
  }
  async function copyInvitation() { try { await navigator.clipboard.writeText(window.location.origin + '/studio/' + id); setCopied(true) } catch { setError('Could not copy link.') } }
  async function selectAudioInput(deviceId: string) {
    if (!localTrack.current || room?.status === 'recording') return
    const targetId = deviceId || defaultAudioInputId.current
    if (!targetId) { setAudioDeviceError('The default microphone is not available. Rejoin the room and try again.'); return }
    try { await localTrack.current.setDevice(targetId); setSelectedAudioInputId(deviceId); setAudioDeviceError('') }
    catch (e) { setAudioDeviceError(e instanceof Error ? e.message : 'Could not switch microphones.') }
  }
  async function selectAudioOutput(deviceId: string) {
    setSelectedAudioOutputId(deviceId)
    setAudioDeviceError('')
    if (!deviceId || !remoteTrack.current) return
    try { await remoteTrack.current.setPlaybackDevice(deviceId) }
    catch (e) { setAudioDeviceError(e instanceof Error ? 'Could not select this output device: ' + e.message : 'Output selection is not supported in this browser.') }
  }  async function confirm() { try { await confirmRoomAudio(id, true); await qc.invalidateQueries({ queryKey: ['room', id] }) } catch (e) { setError(e instanceof Error ? e.message : 'Could not confirm audio.') } }
  async function start() { setBusy(true); setError(''); try { await startRoom(id); await qc.invalidateQueries({ queryKey: ['room', id] }) } catch (e) { setError(e instanceof Error ? e.message : 'Could not start recording.') } finally { setBusy(false) } }
  async function uploadCapturedAudio() { const audio = blob.current; if (!audio) throw new Error('Browser recording was not available to upload.'); setUploadPct(0); await uploadRoomRecording(id, audio, setUploadPct, room?.recordingId); await qc.invalidateQueries({ queryKey: ['room', id] }); await qc.invalidateQueries({ queryKey: ['me'] }); await qc.invalidateQueries({ queryKey: ['wallet'] }); await qc.invalidateQueries({ queryKey: ['recordings', 'mine'] }) }
  async function finish() { setBusy(true); setError(''); try { await endRoom(id); const activeRecorder = recorder.current; if (activeRecorder?.state === 'recording') { await new Promise<void>(resolve => { activeRecorder.addEventListener('stop', () => resolve(), { once: true }); activeRecorder.stop() }) } await uploadCapturedAudio() } catch (e) { setError(e instanceof Error ? e.message : 'Recording upload failed.') } finally { setBusy(false) } }
  async function retryUpload() { setBusy(true); setError(''); try { if (room?.status === 'failed') await retryRoomUpload(id); await uploadCapturedAudio() } catch (e) { setError(e instanceof Error ? e.message : 'Recording upload failed.') } finally { setBusy(false) } }
  if (!id) return <main className="page-shell">
    <div className="dashboard-grid">
      <section className="surface action-card">
        <div className="card-icon mint">+</div><span className="eyebrow">START A CONVERSATION</span><h1>Create a Studio room</h1>
        <p className="muted">Choose the project pair and recording details. Your partner can join with the link or room ID.</p>
        {opts.isPending ? <Spinner label="Loading pair options..." /> : <form className="join-form room-create-form" onSubmit={create}>
          <label htmlFor="studio-pair">Pair ID</label><select id="studio-pair" required value={pairId || opts.data?.pairs[0]?.pairId || ''} onChange={e => setPairId(e.target.value)}><option value="">Select a pair</option>{opts.data?.pairs.map(pair => <option key={pair.pairId} value={pair.pairId}>{pair.pairId}</option>)}</select>
          <label htmlFor="studio-specialty">Medical specialty</label><select id="studio-specialty" required value={specialty} onChange={e => { setSpecialty(e.target.value); setTopic('') }}><option value="">Choose a specialty</option>{opts.data?.specialties.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
          <label htmlFor="studio-topic">Your conversation topic</label><input id="studio-topic" required maxLength={120} value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Patient with a history of skin rash" />
          {specialty && <div className="topic-example-panel"><span>Example topics for {specialty}</span><div>{opts.data?.specialties.find(item => item.name === specialty)?.examples.map(example => <button type="button" key={example} onClick={() => setTopic(example)}>{example}</button>)}</div><small>Select an example to fill the topic, or write your own.</small></div>}
          <button className="button button-primary" type="submit" disabled={busy || !opts.data?.pairs.length || !opts.data?.specialties.length}>{busy ? 'Creating room...' : 'Create Studio room'}</button>
          {!opts.data?.pairs.length && <p className="muted">An admin needs to assign you to a pair before creating a room.</p>}
        </form>}
      </section>
      <section className="surface action-card">
        <div className="card-icon lavender">↗</div><span className="eyebrow">JOIN A CONVERSATION</span><h2>Join a Studio room</h2>
        <p className="muted">Paste the Studio link or enter the room ID shared by the host.</p>
        <form className="join-form" onSubmit={joinFromStudio}>
          <label htmlFor="studio-room-input">Studio link or room ID</label><input id="studio-room-input" required value={roomInput} onChange={e => setRoomInput(e.target.value)} placeholder="Paste the Studio invitation or room ID" />
          <button className="button button-secondary" type="submit" disabled={busy}>{busy ? 'Joining...' : 'Join Studio room'}</button>
        </form>
      </section>
    </div>
    {(error || opts.error) && <ErrorMessage message={error || opts.error?.message || 'Could not load Studio.'} />}
  </main>
  if (roomQuery.isPending) return <main className="room-page studio-room-page"><audio ref={remoteAudioRef} autoPlay playsInline className="visually-hidden-audio" /><Spinner label="Loading Studio room…" /></main>
  if (!room) return <main className="room-page studio-room-page"><audio ref={remoteAudioRef} autoPlay playsInline className="visually-hidden-audio" /><ErrorMessage message={roomQuery.error?.message || error || 'Room not found.'} /><Link className="button button-secondary" to="/studio">Back to Studio</Link></main>
  return <main className="room-page studio-room-page"><audio ref={remoteAudioRef} autoPlay playsInline className="visually-hidden-audio" /><header className="room-header"><div><span className="eyebrow">AGORA STUDIO</span><h1>Conversation room</h1></div><span className="room-id">{room.id}</span></header><section className="room-context"><div><span>PAIR</span><strong>{room.pairId}</strong></div><div><span>MEDICAL SPECIALTY</span><strong>{room.specialty}</strong></div><div><span>CONVERSATION TOPIC</span><strong>{room.topic}</strong></div></section>{error && <ErrorMessage message={error} />}{room.status === 'waiting' && isCreator && <section className="surface room-state-card"><h2>Waiting for your partner</h2><p>Share this link so your conversation partner can join Studio.</p><div className="room-share"><input aria-label="Studio invitation link" readOnly value={shareUrl} onFocus={e => e.currentTarget.select()} /><button className="button button-secondary" onClick={() => void copyInvitation()}>{copied ? 'Copied' : 'Copy link'}</button></div></section>}{['waiting','joined','audio_check'].includes(room.status) && <section className="surface room-state-card room-live-card"><span className="eyebrow">AUDIO CHECK</span><h2>{joined ? 'Agora call connected' : 'Connecting to Agora…'}</h2><p>Call: {joined ? 'connected' : 'connecting'} · Remote participant: {remoteJoined ? (remoteReady ? 'audio ready' : 'connecting audio') : 'waiting'}</p><div className="room-members">{room.members.map(member => <article className="room-member" key={member.id}><div className="member-name studio-member-name"><span className={member.id === me?.id ? (localReady ? "presence-dot online" : "presence-dot") : (remoteReady ? "presence-dot online" : "presence-dot")} /><strong>{member.name}</strong><small className={member.id === me?.id ? (localReady ? "studio-member-status online" : "studio-member-status pending") : (remoteReady ? "studio-member-status online" : "studio-member-status pending")}>{member.id === me?.id ? (localReady ? "Online" : "Connecting") : (remoteReady ? "Online" : (remoteJoined ? "Connecting" : "Waiting"))}</small></div><Waveform stream={member.id === me?.id ? localStream : remoteStream} label={member.id === me?.id ? "You" : "Other person"} /><span className="member-confirmation">{member.confirmed ? "Audio confirmed" : "Not confirmed yet"}</span></article>)}</div>{localReady && <div className="room-audio-device-settings"><label>Microphone / Bluetooth headset<select value={selectedAudioInputId} onChange={event => void selectAudioInput(event.target.value)} disabled={room.status === 'recording'}><option value="">System default microphone</option>{audioInputs.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label><label>Call audio output<select value={selectedAudioOutputId} onChange={event => void selectAudioOutput(event.target.value)}><option value="">System default output</option>{audioOutputs.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}</select></label>{audioDeviceError && <ErrorMessage message={audioDeviceError} />}</div>}{room.members.length === 2 && room.status !== 'audio_check' && !room.members.find(member => member.id === me?.id)?.confirmed && <><label className="room-consent"><input type="checkbox" checked={consentAccepted} onChange={e => setConsentAccepted(e.target.checked)} /><span>I confirm this is a fictional, consented recording and follows the project guidelines.</span></label><button className="button button-primary" onClick={confirm} disabled={!consentAccepted || !joined || room.members.length < 2}>Confirm consent and audio</button></>}{room.status === 'audio_check' && !remoteReady && <p className="room-wait-note">Waiting for the other participant audio before recording can start.</p>}{room.status === 'audio_check' && isCreator && <button className="button button-primary" onClick={start} disabled={busy || !remoteReady}>{busy ? 'Starting…' : 'Start browser recording'}</button>}{room.status === 'audio_check' && !isCreator && <p>Waiting for host to start recording.</p>}</section>}{room.status === 'recording' && showLimitWarning && <div className="studio-limit-backdrop" role="presentation"><section className="surface studio-limit-dialog" role="alertdialog" aria-modal="true" aria-labelledby="studio-limit-title"><h2 id="studio-limit-title">Recording time reminder</h2><p>You have recorded 55 minutes. Please finish and upload by 60 minutes. The recording will automatically end and upload at 60 minutes, with up to one extra minute allowed for the timer to finish.</p>{isCreator ? <div className="studio-limit-actions"><button className="button button-primary" onClick={() => { setShowLimitWarning(false); void finish() }} disabled={busy}>End and upload now</button><button className="button button-secondary" onClick={() => setShowLimitWarning(false)}>Continue until 60 minutes</button></div> : <button className="button button-secondary" onClick={() => setShowLimitWarning(false)}>Got it</button>}</section></div>}{room.status === 'recording' && <section className="surface room-state-card room-live-card"><span className="recording-badge"><i /> Recording in browser</span><p className="room-recording-reference">{room.pairId} · {room.recordingId}</p><div className="recording-clock">{Math.floor(elapsed / 60).toString().padStart(2, "0")}:{(elapsed % 60).toString().padStart(2, "0")}</div><p>Agora carries the call; your browser captures the mixed audio.</p><div className="room-members">{room.members.map(member => <article className="room-member" key={member.id}><div className="member-name studio-member-name"><span className={member.id === me?.id ? (localReady ? "presence-dot online" : "presence-dot") : (remoteReady ? "presence-dot online" : "presence-dot")} /><strong>{member.name}</strong><small className={member.id === me?.id ? (localReady ? "studio-member-status online" : "studio-member-status pending") : (remoteReady ? "studio-member-status online" : "studio-member-status pending")}>{member.id === me?.id ? (localReady ? "Online" : "Connecting") : (remoteReady ? "Online" : (remoteJoined ? "Connecting" : "Waiting"))}</small></div><Waveform stream={member.id === me?.id ? localStream : remoteStream} label={member.id === me?.id ? "You" : "Other person"} /><span className="member-confirmation">{member.confirmed ? "Audio confirmed" : "Not confirmed yet"}</span></article>)}</div>{isCreator && <button className="button button-danger" onClick={finish} disabled={busy}>{busy ? uploadPct === null ? 'Finalizing…' : `Uploading ${uploadPct}%` : 'End and upload to S3'}</button>}</section>}{room.status === 'processing' && <section className="surface room-state-card"><h2>{error ? 'Upload needs a retry' : 'Saving recording…'}</h2><p>{isCreator ? (uploadPct === null ? 'Preparing your recording...' : 'Uploading to S3: ' + uploadPct + '%') : 'The host is uploading the recording to S3.'}</p>{isCreator && uploadPct !== null && <div className="upload-progress studio-upload-progress" role="progressbar" aria-label="Uploading recording to S3" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadPct} aria-valuetext={uploadPct + '%'}><div style={{ width: uploadPct + '%' }} /><span>{uploadPct}%</span></div>}{isCreator && error && blob.current && <button className="button button-primary" onClick={retryUpload} disabled={busy}>{busy ? 'Retrying…' : 'Retry upload'}</button>}</section>}{room.status === 'submitted' && <section className="surface room-state-card"><h2>Recording saved</h2><p className="studio-earned-amount">You earned ${(room.recording?.earningCents ?? 0) / 100}</p><Link className="button button-primary" to="/recordings">View recording</Link></section>}{room.status === 'failed' && <section className="surface room-state-card"><h2>Recording upload failed</h2><p>{error || 'The room ended without a completed recording upload.'}</p>{isCreator && blob.current && <button className="button button-primary" onClick={retryUpload} disabled={busy}>Retry upload</button>}</section>}</main>
}


