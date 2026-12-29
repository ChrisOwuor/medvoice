import { api } from './client'
import type { RecordingPage, UploadReceipt } from './types'

export async function getMyRecordings(page: number, status?: string, limit = 20): Promise<RecordingPage> {
  const response = await api.get<RecordingPage>('/recordings/mine', { params: { page, limit, status } })
  return response.data
}

export async function uploadRoomRecording(roomId: string, audio: Blob, onProgress: (percent: number) => void, recordingId?: string): Promise<UploadReceipt> {
  const mimeType = audio.type.startsWith('audio/webm') ? audio.type : audio.type === 'audio/mpeg' ? audio.type : 'audio/webm'
  let intent: { recordingId: string; uploadUrl: string; headers: Record<string, string> }
  try {
    const response = await api.post<{ recordingId: string; uploadUrl: string; headers: Record<string, string> }>(`/rooms/${encodeURIComponent(roomId)}/recording/upload-intent`, { mimeType, sizeBytes: audio.size })
    intent = response.data
  } catch (err) {
    if (!(err instanceof Error) || !('status' in err) || err.status !== 409 || !err.message.includes('Direct S3 upload is not enabled')) throw err
    const body = new FormData()
    body.append('audio', audio, `${recordingId || 'recording'}.${mimeType === 'audio/mpeg' ? 'mp3' : 'webm'}`)
    const response = await api.post<UploadReceipt>(`/rooms/${encodeURIComponent(roomId)}/recording`, body, {
      onUploadProgress: (event) => { if (event.total) onProgress(Math.round((event.loaded / event.total) * 100)) },
    })
    return response.data
  }
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', intent.uploadUrl)
    Object.entries(intent.headers).forEach(([name, value]) => request.setRequestHeader(name, value))
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)) }
    request.onload = () => request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(`S3 upload failed (${request.status})`))
    request.onerror = () => reject(new Error('S3 upload failed. Check the connection and retry.'))
    request.onabort = () => reject(new Error('S3 upload was cancelled.'))
    request.send(audio)
  })
  const response = await api.post<UploadReceipt>(`/rooms/${encodeURIComponent(roomId)}/recording/complete-upload`)
  return response.data
}

export async function markRecordingFormUploaded(id: string): Promise<void> {
  await api.post(`/recordings/${encodeURIComponent(id)}/form-uploaded`)
}

export function recordingAudioUrl(url: string, download = false): string {
  const base = api.defaults.baseURL ?? ''
  return `${base}${url}${download ? `${url.includes('?') ? '&' : '?'}download=1` : ''}`
}

