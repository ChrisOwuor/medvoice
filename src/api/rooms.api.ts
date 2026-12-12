import { api } from './client'
import type { Room, RoomStatus } from './types'

export async function createRoom(): Promise<{ id: string }> {
  const response = await api.post<{ id: string }>('/rooms')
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

export async function confirmRoomAudio(id: string): Promise<{ id: string; status: RoomStatus; confirmed: number }> {
  const response = await api.post<{ id: string; status: RoomStatus; confirmed: number }>(`/rooms/${encodeURIComponent(id)}/confirm-audio`)
  return response.data
}

export async function startRoom(id: string): Promise<{ id: string; status: RoomStatus; startedAt: string; maxSec: number }> {
  const response = await api.post<{ id: string; status: RoomStatus; startedAt: string; maxSec: number }>(`/rooms/${encodeURIComponent(id)}/start`)
  return response.data
}

export async function endRoom(id: string): Promise<{ id: string; status: RoomStatus; endedAt?: string }> {
  const response = await api.post<{ id: string; status: RoomStatus; endedAt?: string }>(`/rooms/${encodeURIComponent(id)}/end`)
  return response.data
}

export async function retryRoomUpload(id: string): Promise<{ id: string; status: 'processing' }> {
  const response = await api.post<{ id: string; status: 'processing' }>(`/rooms/${encodeURIComponent(id)}/retry-upload`)
  return response.data
}

export async function cancelRoom(id: string): Promise<{ id: string; cancelled: true }> {
  const response = await api.delete<{ id: string; cancelled: true }>(`/rooms/${encodeURIComponent(id)}`)
  return response.data
}
