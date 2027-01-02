import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { io, type Socket } from 'socket.io-client'
import { retryRoomUpload, setRoomPaused } from '../api/rooms.api'
import { uploadRoomRecording } from '../api/recordings.api'
import { getRtcIceServers } from '../api/rtc.api'
import type { Room, UploadReceipt } from '../api/types'

export type RecordingFormat = 'webm' | 'mp3'
export interface AudioDeviceOption { deviceId: string; label: string }

const webmRecordingSupported = typeof MediaRecorder !== 'undefined' &&
  typeof MediaRecorder.isTypeSupported === 'function' &&
  ['audio/webm;codecs=opus', 'audio/webm'].some(type => MediaRecorder.isTypeSupported(type))

export interface RoomSessionSnapshot {
  microphone: 'off' | 'requesting' | 'ready' | 'denied'
  microphoneError: string
  connection: string
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  onlineUserIds: string[]
  elapsedSeconds: number
  paused: boolean
  localCopyAvailable: boolean
  uploadProgress: number | null
  uploadError: string
  canRetryUpload: boolean
  receipt: UploadReceipt | null
  realtimeError: string
  recordingFormat: RecordingFormat
  audioInputs: AudioDeviceOption[]
  audioOutputs: AudioDeviceOption[]
  selectedAudioInputId: string
  selectedAudioOutputId: string
  audioOutputSelectionSupported: boolean
  audioDeviceError: string
  webmRecordingSupported: boolean
}

const initialSnapshot: RoomSessionSnapshot = {
  microphone: 'off', microphoneError: '', connection: 'new', localStream: null,
  remoteStream: null, onlineUserIds: [], elapsedSeconds: 0, paused: false, localCopyAvailable: false,
  uploadProgress: null, uploadError: '', canRetryUpload: false, receipt: null, realtimeError: '',
  recordingFormat: webmRecordingSupported ? 'webm' : 'mp3', audioInputs: [], audioOutputs: [], selectedAudioInputId: '',
  selectedAudioOutputId: '', audioOutputSelectionSupported: false, audioDeviceError: '',
  webmRecordingSupported,
}

function fallbackIceServers(): RTCIceServer[] {
  const configured = import.meta.env.VITE_ICE_SERVERS
  if (configured) {
    try {
      const parsed: unknown = JSON.parse(configured)
      if (Array.isArray(parsed)) return parsed as RTCIceServer[]
    } catch { /* use public STUN if the local fallback is invalid */ }
  }
  return [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }]
}

function hasTurnServer(servers: RTCIceServer[]) {
  return servers.some(server => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls]
    return urls.some(url => /^turns?:/i.test(url))
  })
}

function isSignal(value: unknown): value is { roomId: string; data: Record<string, unknown> } {
  return typeof value === 'object' && value !== null && 'roomId' in value && 'data' in value &&
    typeof value.roomId === 'string' && typeof value.data === 'object' && value.data !== null
}

export class RoomSession {
  private snapshot = initialSnapshot
  private listeners = new Set<() => void>()
  private socket?: Socket
  private peer?: RTCPeerConnection
  private iceServers = fallbackIceServers()
  private iceServersTask?: Promise<void>
  private relayFallbackAttempted = false
  private cacheStop?: () => void
  private room?: Room
  private active = false
  private offerSent = false
  private processingStarted = false
  private discardRequested = false
  private mp3Worker?: Worker
  private mp3StartTask?: Promise<void>
  private mp3FinishTask?: Promise<void>
  private mp3Error?: Error
  private finishMp3?: () => void
  private failMp3?: (error: Error) => void
  private encodedMp3Chunks: BlobPart[] = []
  private audioProcessor?: ScriptProcessorNode
  private encoderSource?: MediaStreamAudioSourceNode
  private silentGain?: GainNode
  private captureRunning = false
  private captureFormat: RecordingFormat = 'webm'
  private webmRecorder?: MediaRecorder
  private webmStartTask?: Promise<void>
  private webmFinishTask?: Promise<void>
  private webmError?: Error
  private finishWebm?: () => void
  private failWebm?: (error: Error) => void
  private encodedWebmChunks: BlobPart[] = []
  private retainedBlob?: Blob
  private chunkIndex = 0
  private uploadTask = false
  private retrying = false
  private recordContext?: AudioContext
  private destination?: MediaStreamAudioDestinationNode
  private mixedSources = new Set<MediaStream>()
  private queuedCandidates: RTCIceCandidateInit[] = []
  private countdownTimer?: ReturnType<typeof setInterval>
  private iceRecoveryTimer?: ReturnType<typeof setTimeout>
  private iceRecoveryInProgress = false
  private remoteAudio?: HTMLAudioElement
  private clockOffsetMs = 0
  private deviceChangeHandler?: () => void
  private beforeUnloadHandler = (event: BeforeUnloadEvent) => {
    if (!this.snapshot.localCopyAvailable || this.room?.status === 'submitted') return
    event.preventDefault()
    event.returnValue = ''
  }

  private readonly roomId: string
  private readonly queryClient: QueryClient

  constructor(roomId: string, queryClient: QueryClient) {
    this.roomId = roomId
    this.queryClient = queryClient
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  readonly getSnapshot = () => this.snapshot

  readonly remoteAudioRef = (element: HTMLAudioElement | null) => {
    this.remoteAudio = element ?? undefined
    if (element && this.snapshot.remoteStream) {
      element.srcObject = this.snapshot.remoteStream
      void element.play().catch(() => undefined)
    }
    if (element && this.snapshot.selectedAudioOutputId) {
      const audio = element as HTMLAudioElement & { setSinkId?: (deviceId: string) => Promise<void> }
      void audio.setSinkId?.(this.snapshot.selectedAudioOutputId).catch(() => undefined)
    }
  }

  readonly setRecordingFormat = (recordingFormat: RecordingFormat) => {
    if (this.room?.status === 'recording' || this.room?.status === 'processing') return
    this.publish({ recordingFormat })
  }

  readonly refreshAudioDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const audioInputs = devices.filter(device => device.kind === 'audioinput').map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Microphone ${index + 1}` }))
      const audioOutputs = devices.filter(device => device.kind === 'audiooutput').map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Speaker ${index + 1}` }))
      const audio = document.createElement('audio') as HTMLAudioElement & { setSinkId?: (deviceId: string) => Promise<void> }
      this.publish({ audioInputs, audioOutputs, audioOutputSelectionSupported: typeof audio.setSinkId === 'function' })
    } catch {
      this.publish({ audioDeviceError: 'Could not list available audio devices. The system default will still be used.' })
    }
  }

  readonly selectAudioInput = async (deviceId: string) => {
    if (!this.snapshot.localStream || this.room?.status === 'recording' || this.room?.status === 'processing') return
    this.publish({ audioDeviceError: '' })
    try {
      const constraints: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
      if (deviceId) constraints.deviceId = { exact: deviceId }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints })
      const nextTrack = stream.getAudioTracks()[0]
      if (!nextTrack) throw new Error('The selected microphone did not provide an audio track.')
      const previousTracks = this.snapshot.localStream.getAudioTracks()
      const sender = this.peer?.getSenders().find(item => item.track && previousTracks.includes(item.track))
      if (sender) await sender.replaceTrack(nextTrack)
      else if (this.peer) throw new Error('Could not switch the microphone on this call. Try reconnecting the room.')
      previousTracks.forEach(track => track.stop())
      this.publish({ localStream: stream, selectedAudioInputId: deviceId, audioDeviceError: '' })
      void this.refreshAudioDevices()
    } catch (error) {
      this.publish({ audioDeviceError: error instanceof Error ? error.message : 'Could not switch microphones.' })
    }
  }

  readonly selectAudioOutput = async (deviceId: string) => {
    const audio = this.remoteAudio as (HTMLAudioElement & { setSinkId?: (deviceId: string) => Promise<void> }) | undefined
    if (!audio?.setSinkId) {
      this.publish({ audioDeviceError: 'This browser cannot select an audio output here. Choose your Bluetooth earbuds as the system output device.' })
      return
    }
    try {
      await audio.setSinkId(deviceId)
      this.publish({ selectedAudioOutputId: deviceId, audioDeviceError: '' })
    } catch (error) {
      this.publish({ audioDeviceError: error instanceof Error ? error.message : 'Could not switch the audio output.' })
    }
  }

  private publish(update: Partial<RoomSessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...update }
    this.listeners.forEach((listener) => listener())
  }

  readonly connect = () => {
    if (this.active) return
    this.active = true
    window.addEventListener('beforeunload', this.beforeUnloadHandler)
    this.iceServersTask = this.loadIceServers()
    this.deviceChangeHandler = () => { void this.refreshAudioDevices() }
    navigator.mediaDevices?.addEventListener?.('devicechange', this.deviceChangeHandler)
    void this.refreshAudioDevices()
    this.cacheStop = this.queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return
      const key = event.query.queryKey as QueryKey
      if (key[0] === 'room' && key[1] === this.roomId) {
        const room = this.queryClient.getQueryData<Room>(key)
        if (room && room !== this.room) this.syncRoom(room)
      }
    })
    const existing = this.queryClient.getQueryData<Room>(['room', this.roomId])
    if (existing) this.syncRoom(existing)
    void this.readSavedChunks().then(chunks => { if (chunks.length) this.publish({ localCopyAvailable: true }) }).catch(() => undefined)
    const socketUrl = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/api\/?$/, '')
    const socket = io(socketUrl, { withCredentials: true })
    this.socket = socket
    socket.on('connect', () => {
      socket.emit('room:join', { roomId: this.roomId })
      this.publish({ realtimeError: '' })
      if (this.peer && this.snapshot.localStream) {
        window.setTimeout(() => { void this.requestIceRestart() }, 300)
      }
    })
    socket.on('connect_error', (error: Error) => this.publish({ realtimeError: error.message || 'Realtime connection unavailable.' }))
    socket.on('room:changed', (event: { roomId?: string }) => {
      if (!event.roomId || event.roomId === this.roomId) void this.queryClient.invalidateQueries({ queryKey: ['room', this.roomId] })
    })
    socket.on('room:cancelled', (event: { roomId?: string }) => {
      if (event.roomId !== this.roomId) return
      this.publish({ realtimeError: 'The room was cancelled by its host.' })
      void this.queryClient.invalidateQueries({ queryKey: ['room', this.roomId] })
    })
    socket.on('room:presence', (event: { roomId: string; userId: string; online: boolean }) => {
      if (event.roomId !== this.roomId) return
      const online = new Set(this.snapshot.onlineUserIds)
      if (event.online) online.add(event.userId)
      else online.delete(event.userId)
      this.publish({ onlineUserIds: [...online] })
      if (event.online) void this.tryCreateOffer()
    })
    socket.on('signal', (event: unknown) => { void this.handleSignal(event) })
    socket.on('room:error', (event: { error?: string }) => this.publish({ realtimeError: event.error ?? 'Realtime room error.' }))
  }

  readonly disconnect = () => {
    if (!this.active) return
    this.active = false
    window.removeEventListener('beforeunload', this.beforeUnloadHandler)
    if (this.deviceChangeHandler) navigator.mediaDevices?.removeEventListener?.('devicechange', this.deviceChangeHandler)
    this.deviceChangeHandler = undefined
    this.cacheStop?.()
    this.cacheStop = undefined
    this.socket?.disconnect()
    this.socket = undefined
    this.peer?.close()
    this.peer = undefined
    if (this.countdownTimer) clearInterval(this.countdownTimer)
    this.countdownTimer = undefined
    if (this.iceRecoveryTimer) clearTimeout(this.iceRecoveryTimer)
    this.iceRecoveryTimer = undefined
    this.mp3Worker?.terminate()
    this.mp3Worker = undefined
    this.audioProcessor?.disconnect()
    this.encoderSource?.disconnect()
    this.silentGain?.disconnect()
    this.audioProcessor = undefined
    this.encoderSource = undefined
    this.silentGain = undefined
    this.snapshot.localStream?.getTracks().forEach((track) => track.stop())
    this.publish({ localStream: null, remoteStream: null, connection: 'closed' })
    void this.recordContext?.close().catch(() => undefined)
    this.recordContext = undefined
    this.destination = undefined
    this.mixedSources.clear()
  }

  readonly enableMicrophone = async () => {
    if (this.snapshot.microphone === 'ready' || this.snapshot.microphone === 'requesting') return
    this.publish({ microphone: 'requesting', microphoneError: '' })
    try {
      const constraints: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
      if (this.snapshot.selectedAudioInputId) constraints.deviceId = { exact: this.snapshot.selectedAudioInputId }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: constraints })
      await this.iceServersTask
      this.publish({ microphone: 'ready', localStream: stream })
      void this.refreshAudioDevices()
      const peer = this.ensurePeer()
      stream.getAudioTracks().forEach((track) => peer.addTrack(track, stream))
      await this.mixStream(stream)
      await this.tryCreateOffer()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Microphone permission was not granted.'
      this.publish({ microphone: 'denied', microphoneError: message })
    }
  }

  readonly confirmHeard = async () => {
    await this.enableMicrophone()
  }

  readonly retryUpload = async () => {
    if (!this.retainedBlob || this.retrying || this.uploadTask) return
    this.retrying = true
    this.publish({ uploadError: '', uploadProgress: 0, canRetryUpload: true })
    try {
      if (this.room?.status === 'failed') {
        await retryRoomUpload(this.roomId)
        await this.queryClient.invalidateQueries({ queryKey: ['room', this.roomId] })
      } else if (this.room?.status !== 'processing') {
        throw new Error('The room is not ready to retry its recording upload.')
      }
      await this.uploadBlob()
    } catch (error) {
      this.publish({ uploadError: error instanceof Error ? error.message : 'Could not retry the upload.' })
    } finally { this.retrying = false }
  }

  readonly togglePause = async () => {
    if (!this.room || this.room.status !== 'recording') return
    await setRoomPaused(this.roomId, !this.snapshot.paused)
    await this.queryClient.invalidateQueries({ queryKey: ['room', this.roomId] })
  }

  readonly downloadLocalCopy = async () => {
    const chunks = await this.readSavedChunks()
    const inMemoryChunks = this.captureFormat === 'mp3' ? this.encodedMp3Chunks : this.encodedWebmChunks
    const blob = this.retainedBlob ?? new Blob(chunks.length ? chunks : inMemoryChunks, { type: this.captureFormat === 'mp3' ? 'audio/mpeg' : 'audio/webm' })
    if (!blob.size) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${this.room?.recordingId ?? this.roomId}-local.${this.captureFormat}`
    link.click()
    URL.revokeObjectURL(url)
  }

  readonly uploadProvidedCopy = async (file: File) => {
    if (this.room?.status !== 'processing' || this.room.creatorId !== this.currentUserId()) throw new Error('Only the host can upload a provided fallback copy.')
    this.retainedBlob = file
    await this.uploadBlob()
  }

  private async saveChunk(chunk: Blob) {
    if (!chunk.size) return
    this.publish({ localCopyAvailable: true })
    const index = this.chunkIndex++
    const db = await this.openChunkDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('chunks', 'readwrite')
      tx.objectStore('chunks').put({ key: `${this.roomId}:${index}`, roomId: this.roomId, index, blob: chunk })
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    }).catch(() => undefined)
  }

  private async readSavedChunks(): Promise<Blob[]> {
    if (this.retainedBlob) return [this.retainedBlob]
    const db = await this.openChunkDb()
    return new Promise((resolve) => {
      const request = db.transaction('chunks').objectStore('chunks').getAll()
      request.onsuccess = () => resolve((request.result as Array<{ roomId: string; index: number; blob: Blob }>)
        .filter(item => item.roomId === this.roomId).sort((a, b) => a.index - b.index).map(item => item.blob))
      request.onerror = () => resolve([])
    })
  }

  private openChunkDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('medvoice-recording-fallback', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('chunks', { keyPath: 'key' })
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  }

  private syncRoom(room: Room) {
    if (room === this.room) return
    const oldStatus = this.room?.status
    this.room = room
    this.clockOffsetMs = Date.parse(room.serverNow) - Date.now()
    this.publish({
      elapsedSeconds: room.startedAt ? Math.max(0, Math.floor((Date.now() + this.clockOffsetMs - Date.parse(room.startedAt) - (room.totalPausedMs ?? 0)) / 1000)) : 0,
      paused: Boolean(room.paused),
      receipt: this.snapshot.receipt ?? (room.recording ? { recordingId: room.recording.id, earningCents: room.recording.earningCents, durationSec: 0, url: '' } : null),
    })
    if (room.status === 'recording') this.startCountdown()
    else if (this.countdownTimer) { clearInterval(this.countdownTimer); this.countdownTimer = undefined }
    if (oldStatus === room.status) return
    void this.tryCreateOffer()
    if (room.status === 'recording') void this.startRecorder()
    if (room.status === 'recording') this.applyPausedState(Boolean(room.paused))
    if (room.status === 'processing' && !this.processingStarted) this.finishRecording()
    if (room.status === 'cancelled') this.discardRecording()
    if (room.status === 'submitted') {
      void Promise.all([
        this.queryClient.invalidateQueries({ queryKey: ['me'] }),
        this.queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        this.queryClient.invalidateQueries({ queryKey: ['recordings', 'mine'] }),
      ])
    }
  }

  private applyPausedState(paused: boolean) {
    const recorder = this.webmRecorder
    if (recorder && recorder.state !== 'inactive') {
      if (paused && recorder.state === 'recording') recorder.pause()
      else if (!paused && recorder.state === 'paused') recorder.resume()
    }
    if (this.captureFormat === 'mp3' && this.recordContext) {
      if (paused && this.recordContext.state === 'running') void this.recordContext.suspend()
      else if (!paused && this.recordContext.state === 'suspended') void this.recordContext.resume()
    }
  }

  private currentUserId() {
    return this.queryClient.getQueryData<{ id: string }>(['me'])?.id
  }

  private startCountdown() {
    if (this.countdownTimer || !this.room?.startedAt) return
    const updateElapsed = () => {
      if (!this.room?.startedAt) return
      if (this.snapshot.paused) return
      const elapsedSeconds = Math.max(0, Math.floor((Date.now() + this.clockOffsetMs - Date.parse(this.room.startedAt) - (this.room.totalPausedMs ?? 0)) / 1000))
      this.publish({ elapsedSeconds })
    }
    updateElapsed()
    this.countdownTimer = setInterval(() => {
      updateElapsed()
    }, 1000)
  }

  private async loadIceServers() {
    try {
      const servers = await getRtcIceServers()
      if (servers.length) this.iceServers = servers
    } catch {
      this.iceServers = fallbackIceServers()
      this.publish({ realtimeError: 'Could not load TURN settings. Trying the available direct connection.' })
    }
  }

  private ensurePeer() {
    if (this.peer) return this.peer
    const peer = new RTCPeerConnection({ iceServers: this.iceServers, iceTransportPolicy: 'all' })
    this.peer = peer
    peer.onicecandidate = (event) => {
      if (event.candidate) this.socket?.emit('signal', { roomId: this.roomId, data: { candidate: event.candidate.toJSON() } })
    }
    peer.ontrack = (event) => {
      const stream = event.streams[0]
      if (!stream) return
      this.publish({ remoteStream: stream })
      if (this.remoteAudio) {
        this.remoteAudio.srcObject = stream
        void this.remoteAudio.play().catch(() => undefined)
      }
      void this.mixStream(stream)
    }
    peer.onconnectionstatechange = () => this.publish({ connection: peer.connectionState })
    peer.oniceconnectionstatechange = () => {
      const state = peer.iceConnectionState
      this.publish({ connection: state === 'completed' ? 'connected' : state, ...(state === 'connected' || state === 'completed' ? { realtimeError: '' } : {}) })
      if (state === 'connected' || state === 'completed') {
        if (this.iceRecoveryTimer) clearTimeout(this.iceRecoveryTimer)
        this.iceRecoveryTimer = undefined
        this.iceRecoveryInProgress = false
      } else if (state === 'disconnected' || state === 'failed') {
        if (!this.iceRecoveryTimer) {
          this.iceRecoveryTimer = window.setTimeout(() => {
            this.iceRecoveryTimer = undefined
            if (peer !== this.peer || (peer.iceConnectionState !== 'disconnected' && peer.iceConnectionState !== 'failed')) return
            void this.retryThroughTurn(peer)
          }, state === 'failed' ? 0 : 2500)
        }
      }
    }
    return peer
  }

  private async retryThroughTurn(peer: RTCPeerConnection) {
    if (this.iceRecoveryInProgress || peer !== this.peer) return
    this.iceRecoveryInProgress = true
    const canUseTurn = !this.relayFallbackAttempted && hasTurnServer(this.iceServers)
    if (canUseTurn) this.relayFallbackAttempted = true
    this.publish({ realtimeError: canUseTurn ? 'Audio connection dropped. Reconnecting through the TURN relay…' : 'Audio connection dropped. Trying to reconnect…' })
    try {
      if (canUseTurn) peer.setConfiguration({ ...peer.getConfiguration(), iceTransportPolicy: 'relay' })
      peer.restartIce()
      await this.requestIceRestart()
    } catch {
      this.iceRecoveryInProgress = false
      this.publish({ realtimeError: 'Audio reconnection could not be started. Check the microphone and network, then rejoin the room.' })
    }
  }

  private async requestIceRestart() {
    if (!this.peer || !this.snapshot.localStream) return
    if (this.room?.creatorId === this.currentUserId()) await this.tryCreateOffer(true)
    else this.socket?.emit('signal', { roomId: this.roomId, data: { iceRestartRequest: true } })
  }

  private async tryCreateOffer(iceRestart = false) {
    const room = this.room
    const userId = this.currentUserId()
    if (!room || !userId || room.creatorId !== userId || (this.offerSent && !iceRestart) || !this.snapshot.localStream) return
    if (room.members.length < 2 || room.members.some((member) => !this.snapshot.onlineUserIds.includes(member.id))) return
    const peer = this.ensurePeer()
    const offer = await peer.createOffer(iceRestart ? { iceRestart: true } : undefined)
    await peer.setLocalDescription(offer)
    this.socket?.emit('signal', { roomId: this.roomId, data: { sdp: peer.localDescription } })
    this.offerSent = true
  }

  private async handleSignal(event: unknown) {
    if (!isSignal(event) || event.roomId !== this.roomId) return
    const data = event.data
    await this.iceServersTask
    if (data.iceRestartRequest === true) {
      if (this.room?.creatorId === this.currentUserId()) await this.tryCreateOffer(true)
      return
    }
    const peer = this.ensurePeer()
    if ('sdp' in data && typeof data.sdp === 'object' && data.sdp !== null && 'type' in data.sdp) {
      const description = data.sdp as RTCSessionDescriptionInit
      if (description.type === 'offer' && this.snapshot.microphone !== 'ready') await this.enableMicrophone()
      if (description.type === 'offer' && this.snapshot.microphone !== 'ready') return
      await peer.setRemoteDescription(description)
      await this.flushCandidates(peer)
      if (description.type === 'offer') {
        const answer = await peer.createAnswer()
        await peer.setLocalDescription(answer)
        this.socket?.emit('signal', { roomId: this.roomId, data: { sdp: peer.localDescription } })
      }
    } else if ('candidate' in data && typeof data.candidate === 'object' && data.candidate !== null) {
      const candidate = data.candidate as RTCIceCandidateInit
      if (peer.remoteDescription) await peer.addIceCandidate(candidate)
      else this.queuedCandidates.push(candidate)
    }
  }

  private async flushCandidates(peer: RTCPeerConnection) {
    const pending = this.queuedCandidates.splice(0)
    for (const candidate of pending) await peer.addIceCandidate(candidate)
  }

  private async mixStream(stream: MediaStream) {
    if (!this.recordContext || !this.destination || this.mixedSources.has(stream) || !stream.getAudioTracks().length) return
    const source = this.recordContext.createMediaStreamSource(stream)
    source.connect(this.destination)
    this.mixedSources.add(stream)
  }

  private async startRecorder() {
    if (this.captureRunning || this.processingStarted || !this.snapshot.localStream) return
    this.captureRunning = true
    this.captureFormat = this.snapshot.recordingFormat
    const startTask = this.captureFormat === 'mp3'
      ? (this.mp3StartTask = this.startMp3Capture())
      : (this.webmStartTask = this.startWebmCapture())
    try { await startTask }
    catch (error) {
      this.captureRunning = false
      this.mp3Worker?.terminate()
      this.mp3Worker = undefined
      this.webmRecorder = undefined
      void this.recordContext?.close().catch(() => undefined)
      this.recordContext = undefined
      this.destination = undefined
      this.mixedSources.clear()
      this.publish({ uploadError: error instanceof Error ? error.message : `Could not start ${this.captureFormat.toUpperCase()} recording.` })
    }
  }

  private async startWebmCapture() {
    this.recordContext = new AudioContext({ sampleRate: 48000 })
    await this.recordContext.resume()
    this.destination = this.recordContext.createMediaStreamDestination()
    await this.mixStream(this.snapshot.localStream!)
    if (this.snapshot.remoteStream) await this.mixStream(this.snapshot.remoteStream)

    const mimeType = ['audio/webm;codecs=opus', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type))
    const recorder = new MediaRecorder(this.destination.stream, mimeType ? { mimeType } : undefined)
    if (!recorder.mimeType.toLowerCase().startsWith('audio/webm')) throw new Error('This browser cannot record WebM audio. Choose MP3 for this conversation.')
    this.webmRecorder = recorder
    this.encodedWebmChunks = []
    this.webmError = undefined
    recorder.ondataavailable = event => { if (event.data.size) { this.encodedWebmChunks.push(event.data); void this.saveChunk(event.data) } }
    recorder.onerror = () => {
      const error = new Error('The WebM recorder stopped unexpectedly.')
      this.webmError = error
      this.publish({ uploadError: error.message })
      this.failWebm?.(error)
    }
    recorder.onstop = () => this.finishWebm?.()
    recorder.start(1000)
    this.applyPausedState(Boolean(this.room?.paused))
  }

  private async startMp3Capture() {
    this.recordContext = new AudioContext({ sampleRate: 48000 })
    await this.recordContext.resume()
    this.destination = this.recordContext.createMediaStreamDestination()
    await this.mixStream(this.snapshot.localStream!)
    if (this.snapshot.remoteStream) await this.mixStream(this.snapshot.remoteStream)

    const worker = new Worker(`${import.meta.env.BASE_URL}mp3Encoder.worker.js`, { name: 'medvoice-mp3-encoder' })
    this.mp3Worker = worker
    this.encodedMp3Chunks = []
    this.mp3Error = undefined
    await new Promise<void>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<{ type: string; chunk?: ArrayBuffer; message?: string }>) => {
        if (event.data.type === 'ready') { resolve(); return }
        if (event.data.type === 'data' && event.data.chunk) {
          this.encodedMp3Chunks.push(new Uint8Array(event.data.chunk))
          void this.saveChunk(new Blob([event.data.chunk], { type: 'audio/mpeg' }))
          return
        }
        if (event.data.type === 'done') { this.finishMp3?.(); return }
        if (event.data.type === 'error') {
          const error = new Error(event.data.message || 'MP3 encoding failed.')
          this.mp3Error = error
          this.publish({ uploadError: error.message })
          this.failMp3?.(error)
          reject(error)
        }
      }
      worker.onerror = () => {
        const error = new Error('The MP3 encoder worker stopped unexpectedly.')
        this.mp3Error = error
        this.publish({ uploadError: error.message })
        this.failMp3?.(error)
        reject(error)
      }
      worker.postMessage({ type: 'init', sampleRate: this.recordContext!.sampleRate })
    })

    const mixStream = this.destination.stream
    const source = this.recordContext.createMediaStreamSource(mixStream)
    const processor = this.recordContext.createScriptProcessor(4096, 1, 1)
    const silentGain = this.recordContext.createGain()
    silentGain.gain.value = 0
    source.connect(processor)
    processor.connect(silentGain)
    silentGain.connect(this.recordContext.destination)
    processor.onaudioprocess = (event) => {
      const samples = new Float32Array(event.inputBuffer.getChannelData(0))
      this.mp3Worker?.postMessage({ type: 'encode', samples: samples.buffer }, [samples.buffer])
    }
    this.encoderSource = source
    this.audioProcessor = processor
    this.silentGain = silentGain
  }

  private finishRecording() {
    if (this.processingStarted) return
    this.processingStarted = true
    if (this.captureFormat === 'mp3') void this.finishMp3Capture()
    else void this.finishWebmCapture()
  }

  private discardRecording() {
    this.discardRequested = true
    this.processingStarted = false
    this.finishRecording()
  }

  private async clearSavedChunks() {
    try {
      const db = await this.openChunkDb()
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('chunks', 'readwrite')
        const store = tx.objectStore('chunks')
        const request = store.getAll()
        request.onsuccess = () => {
          for (const item of request.result as Array<{ key: string; roomId: string }>) if (item.roomId === this.roomId) store.delete(item.key)
        }
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch { /* The in-memory copy is still cleared below. */ }
    this.encodedWebmChunks = []
    this.encodedMp3Chunks = []
    this.retainedBlob = undefined
    this.publish({ localCopyAvailable: false })
  }

  private async finishWebmCapture() {
    try {
      if (!this.webmStartTask && !this.webmRecorder) {
        if (this.discardRequested) { await this.clearSavedChunks(); return }
        if (this.retainedBlob) await this.uploadBlob()
        return
      }
      await this.webmStartTask
      if (this.webmError) throw this.webmError
      const recorder = this.webmRecorder
      if (!recorder) throw new Error('WebM recording was not started.')
      this.webmFinishTask = new Promise<void>((resolve, reject) => { this.finishWebm = resolve; this.failWebm = reject })
      if (recorder.state !== 'inactive') recorder.stop()
      else this.finishWebm?.()
      await this.webmFinishTask
      if (this.webmError) throw this.webmError
      this.retainedBlob = new Blob(this.encodedWebmChunks, { type: recorder.mimeType || 'audio/webm' })
      this.encodedWebmChunks = []
      this.captureRunning = false
      this.webmRecorder = undefined
      void this.recordContext?.close().catch(() => undefined)
      this.recordContext = undefined
      this.destination = undefined
      this.mixedSources.clear()
      if (this.discardRequested) { await this.clearSavedChunks(); return }
      this.publish({ uploadProgress: 0, uploadError: '', canRetryUpload: true })
      if (this.room?.status === 'processing' && this.room.creatorId === this.currentUserId()) await this.uploadBlob()
    } catch (error) {
      this.captureRunning = false
      this.webmRecorder = undefined
      this.encodedWebmChunks = []
      void this.recordContext?.close().catch(() => undefined)
      this.recordContext = undefined
      this.destination = undefined
      this.mixedSources.clear()
      this.publish({ uploadProgress: null, uploadError: error instanceof Error ? error.message : 'WebM recording failed.' })
    }
  }

  private async finishMp3Capture() {
    try {
      if (!this.mp3StartTask && !this.mp3Worker) {
        if (this.discardRequested) { await this.clearSavedChunks(); return }
        if (this.retainedBlob) await this.uploadBlob()
        return
      }
      await this.mp3StartTask
      if (this.mp3Error) throw this.mp3Error
      const worker = this.mp3Worker
      if (!worker) throw new Error('MP3 encoder was not started for this recording.')
      this.audioProcessor?.disconnect()
      this.encoderSource?.disconnect()
      this.silentGain?.disconnect()
      this.audioProcessor = undefined
      this.encoderSource = undefined
      this.silentGain = undefined
      this.mp3FinishTask = new Promise<void>((resolve, reject) => { this.finishMp3 = resolve; this.failMp3 = reject })
      worker.postMessage({ type: 'finish' })
      await this.mp3FinishTask
      if (this.mp3Error) throw this.mp3Error
      this.retainedBlob = new Blob(this.encodedMp3Chunks, { type: 'audio/mpeg' })
      this.encodedMp3Chunks = []
      this.captureRunning = false
      worker.terminate()
      this.mp3Worker = undefined
      void this.recordContext?.close().catch(() => undefined)
      this.recordContext = undefined
      this.destination = undefined
      this.mixedSources.clear()
      if (this.discardRequested) { await this.clearSavedChunks(); return }
      this.publish({ uploadProgress: 0, uploadError: '', canRetryUpload: true })
      if (this.room?.status === 'processing' && this.room.creatorId === this.currentUserId()) await this.uploadBlob()
    } catch (error) {
      this.captureRunning = false
      this.mp3Worker?.terminate()
      this.mp3Worker = undefined
      this.audioProcessor?.disconnect()
      this.encoderSource?.disconnect()
      this.silentGain?.disconnect()
      this.audioProcessor = undefined
      this.encoderSource = undefined
      this.silentGain = undefined
      void this.recordContext?.close().catch(() => undefined)
      this.recordContext = undefined
      this.destination = undefined
      this.mixedSources.clear()
      this.publish({ uploadProgress: null, uploadError: error instanceof Error ? error.message : 'MP3 encoding failed.' })
    }
  }

  private async uploadBlob() {
    if (!this.retainedBlob || this.uploadTask) return
    this.uploadTask = true
    this.publish({ uploadProgress: 0, uploadError: '' })
    try {
      const receipt = await uploadRoomRecording(this.roomId, this.retainedBlob, (uploadProgress) => this.publish({ uploadProgress }), this.room?.recordingId)
      this.publish({ receipt, uploadProgress: 100, uploadError: '', canRetryUpload: false })
      await Promise.all([
        this.queryClient.invalidateQueries({ queryKey: ['room', this.roomId] }),
        this.queryClient.invalidateQueries({ queryKey: ['me'] }),
        this.queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        this.queryClient.invalidateQueries({ queryKey: ['recordings', 'mine'] }),
      ])
    } catch (error) {
      this.publish({ uploadProgress: null, uploadError: error instanceof Error ? error.message : 'Upload failed. You can retry.' })
    } finally { this.uploadTask = false }
  }
}
