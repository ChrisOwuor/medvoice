import { api } from './client'
import type { Room, RoomOptions, RoomStatus } from './types'

export async function getRoomOptions(): Promise<RoomOptions> {
  const [pairs, specialties] = await Promise.all([
    api.get<{ pairs: RoomOptions['pairs'] }>('/pairs/mine'),
    api.get<{ specialties: RoomOptions['specialties'] }>('/pairs/specialties'),
  ])
  return { pairs: pairs.data.pairs, specialties: specialties.data.specialties }
}

export async function createRoom(input: { pairId: string; specialty: string; topic: string; rtcProvider?: 'webrtc' | 'agora' }): Promise<{ id: string }> {
  const response = await api.post<{ id: string }>('/rooms', input)
  return response.data
}

export async function joinRoom(id: string): Promise<{ id: string; status: RoomStatus }> {
  const response = await api.post<{ id: string; status: RoomStatus }>(`/rooms/${encodeURIComponent(id)}/join`)
  return response.data
}

export async function getRoom(id: string): Promise<Room> {
  const response = await api.get<Room>(`/rooms/${encodeURIComponent(id)}`)
  return response.data
}

export async function confirmRoomAudio(id: string, consentConfirmed: true): Promise<{ id: string; status: RoomStatus; confirmed: number }> {
  const response = await api.post<{ id: string; status: RoomStatus; confirmed: number }>(`/rooms/${encodeURIComponent(id)}/confirm-audio`, { consentConfirmed })
  return response.data
}

export async function startRoom(id: string): Promise<{ id: string; status: RoomStatus; startedAt: string; pairId?: string; recordingId?: string }> {
  const response = await api.post<{ id: string; status: RoomStatus; startedAt: string; pairId?: string; recordingId?: string }>(`/rooms/${encodeURIComponent(id)}/start`)
  return response.data
}

export async function endRoom(id: string): Promise<{ id: string; status: RoomStatus; endedAt?: string }> {
  const response = await api.post<{ id: string; status: RoomStatus; endedAt?: string }>(`/rooms/${encodeURIComponent(id)}/end`)
  return response.data
}

export async function setRoomPaused(id: string, paused: boolean): Promise<void> {
  await api.post(`/rooms/${encodeURIComponent(id)}/pause`, { paused })
}

export async function cancelRecording(id: string): Promise<void> {
  await api.post(`/rooms/${encodeURIComponent(id)}/cancel-recording`)
}

export async function retryRoomUpload(id: string): Promise<{ id: string; status: 'processing' }> {
  const response = await api.post<{ id: string; status: 'processing' }>(`/rooms/${encodeURIComponent(id)}/retry-upload`)
  return response.data
}

export async function cancelRoom(id: string): Promise<{ id: string; cancelled: true }> {
  const response = await api.delete<{ id: string; cancelled: true }>(`/rooms/${encodeURIComponent(id)}`)
  return response.data
}
