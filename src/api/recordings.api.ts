import { api } from './client'
import type { RecordingPage, UploadReceipt } from './types'

export async function getMyRecordings(page: number, status?: string): Promise<RecordingPage> {
  const response = await api.get<RecordingPage>('/recordings/mine', { params: { page, limit: 20, status } })
  return response.data
}

export async function uploadRoomRecording(roomId: string, audio: Blob, onProgress: (percent: number) => void): Promise<UploadReceipt> {
  const body = new FormData()
  body.append('audio', audio, 'medvoice-recording.webm')
  const response = await api.post<UploadReceipt>(`/rooms/${encodeURIComponent(roomId)}/recording`, body, {
    onUploadProgress: (event) => {
      if (event.total) onProgress(Math.round((event.loaded / event.total) * 100))
    },
  })
  return response.data
}
