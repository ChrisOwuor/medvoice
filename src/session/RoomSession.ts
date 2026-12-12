import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { io, type Socket } from 'socket.io-client'
import { retryRoomUpload } from '../api/rooms.api'
import { uploadRoomRecording } from '../api/recordings.api'
import { getRtcIceServers } from '../api/rtc.api'
import type { Room, UploadReceipt } from '../api/types'

export interface RoomSessionSnapshot {
  microphone: 'off' | 'requesting' | 'ready' | 'denied'
  microphoneError: string
  connection: string
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  onlineUserIds: string[]
  remainingSeconds: number
  uploadProgress: number | null
  uploadError: string
  receipt: UploadReceipt | null
  realtimeError: string
}

const initialSnapshot: RoomSessionSnapshot = {
  microphone: 'off', microphoneError: '', connection: 'new', localStream: null,
  remoteStream: null, onlineUserIds: [], remainingSeconds: 900,
  uploadProgress: null, uploadError: '', receipt: null, realtimeError: '',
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
  private recorder?: MediaRecorder
  private chunks: Blob[] = []
  private retainedBlob?: Blob
  private uploadTask = false
  private retrying = false
  private recordContext?: AudioContext
  private destination?: MediaStreamAudioDestinationNode
  private mixedSources = new Set<MediaStream>()
  private queuedCandidates: RTCIceCandidateInit[] = []
  private countdownTimer?: ReturnType<typeof setInterval>
  private remoteAudio?: HTMLAudioElement
  private clockOffsetMs = 0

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
  }

  private publish(update: Partial<RoomSessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...update }
    this.listeners.forEach((listener) => listener())
  }

  readonly connect = () => {
    if (this.active) return
    this.active = true
    this.iceServersTask = this.loadIceServers()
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
    const socketUrl = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/api\/?$/, '')
    const socket = io(socketUrl, { withCredentials: true })
    this.socket = socket
    socket.on('connect', () => {
      socket.emit('room:join', { roomId: this.roomId })
      this.publish({ realtimeError: '' })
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
    this.cacheStop?.()
    this.cacheStop = undefined
    this.socket?.disconnect()
    this.socket = undefined
    this.peer?.close()
    this.peer = undefined
    if (this.countdownTimer) clearInterval(this.countdownTimer)
    this.countdownTimer = undefined
    this.recorder?.stop()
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
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })
      await this.iceServersTask
      this.publish({ microphone: 'ready', localStream: stream })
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
    this.publish({ uploadError: '', uploadProgress: 0 })
    try {
      await retryRoomUpload(this.roomId)
      this.retrying = false
      await this.queryClient.invalidateQueries({ queryKey: ['room', this.roomId] })
      await this.uploadBlob()
    } catch (error) {
      this.retrying = false
      this.publish({ uploadError: error instanceof Error ? error.message : 'Could not retry the upload.' })
    }
  }

  private syncRoom(room: Room) {
    if (room === this.room) return
    const oldStatus = this.room?.status
    this.room = room
    this.clockOffsetMs = Date.parse(room.serverNow) - Date.now()
    const maxSec = room.maxSec || 900
    this.publish({
      remainingSeconds: room.startedAt ? Math.max(0, maxSec - Math.floor((Date.now() + this.clockOffsetMs - Date.parse(room.startedAt)) / 1000)) : maxSec,
      receipt: this.snapshot.receipt ?? (room.recording ? { recordingId: room.recording.id, earningCents: room.recording.earningCents, durationSec: 0, url: '' } : null),
    })
    if (room.status === 'recording') this.startCountdown()
    else if (this.countdownTimer) { clearInterval(this.countdownTimer); this.countdownTimer = undefined }
    if (oldStatus === room.status) return
    void this.tryCreateOffer()
    if (room.status === 'recording' && room.creatorId === this.currentUserId()) void this.startRecorder()
    if (room.status === 'processing' && room.creatorId === this.currentUserId() && !this.retrying) this.finishRecording()
    if (room.status === 'submitted') {
      void Promise.all([
        this.queryClient.invalidateQueries({ queryKey: ['me'] }),
        this.queryClient.invalidateQueries({ queryKey: ['wallet'] }),
        this.queryClient.invalidateQueries({ queryKey: ['recordings', 'mine'] }),
      ])
    }
  }

  private currentUserId() {
    return this.queryClient.getQueryData<{ id: string }>(['me'])?.id
  }

  private startCountdown() {
    if (this.countdownTimer || !this.room?.startedAt) return
    this.countdownTimer = setInterval(() => {
      if (!this.room?.startedAt) return
      const remainingSeconds = Math.max(0, (this.room.maxSec || 900) - Math.floor((Date.now() + this.clockOffsetMs - Date.parse(this.room.startedAt)) / 1000))
      this.publish({ remainingSeconds })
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
      if (state === 'failed') void this.retryThroughTurn(peer)
    }
    return peer
  }

  private async retryThroughTurn(peer: RTCPeerConnection) {
    if (this.relayFallbackAttempted || peer !== this.peer || !hasTurnServer(this.iceServers)) return
    this.relayFallbackAttempted = true
    this.publish({ realtimeError: 'Direct connection failed. Retrying through the TURN relay…' })
    try {
      peer.setConfiguration({ ...peer.getConfiguration(), iceTransportPolicy: 'relay' })
      peer.restartIce()
      if (this.room?.creatorId === this.currentUserId()) await this.tryCreateOffer(true)
      else this.socket?.emit('signal', { roomId: this.roomId, data: { iceRestartRequest: true } })
    } catch {
      this.publish({ realtimeError: 'TURN fallback could not be started. Check the TURN credentials and network access.' })
    }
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
    if (this.recorder?.state === 'recording' || this.processingStarted || !this.snapshot.localStream) return
    try {
      this.recordContext = new AudioContext()
      await this.recordContext.resume()
      this.destination = this.recordContext.createMediaStreamDestination()
      await this.mixStream(this.snapshot.localStream)
      if (this.snapshot.remoteStream) await this.mixStream(this.snapshot.remoteStream)
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
      const recorder = new MediaRecorder(this.destination.stream, { mimeType })
      this.recorder = recorder
      this.chunks = []
      recorder.ondataavailable = (event) => { if (event.data.size > 0) this.chunks.push(event.data) }
      recorder.onstop = () => {
        this.retainedBlob = new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' })
        this.chunks = []
        this.publish({ uploadProgress: 0 })
        void this.recordContext?.close().catch(() => undefined)
        this.recordContext = undefined
        this.destination = undefined
        this.mixedSources.clear()
        if (this.room?.status === 'processing') void this.uploadBlob()
      }
      recorder.onerror = () => this.publish({ uploadError: 'The recording could not be captured.' })
      recorder.start(3000)
    } catch (error) {
      this.publish({ uploadError: error instanceof Error ? error.message : 'Could not start audio recording.' })
    }
  }

  private finishRecording() {
    if (this.processingStarted) return
    this.processingStarted = true
    if (this.recorder?.state === 'recording') this.recorder.stop()
    else if (this.retainedBlob) void this.uploadBlob()
  }

  private async uploadBlob() {
    if (!this.retainedBlob || this.uploadTask) return
    this.uploadTask = true
    this.publish({ uploadProgress: 0, uploadError: '' })
    try {
      const receipt = await uploadRoomRecording(this.roomId, this.retainedBlob, (uploadProgress) => this.publish({ uploadProgress }))
      this.publish({ receipt, uploadProgress: 100, uploadError: '' })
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
