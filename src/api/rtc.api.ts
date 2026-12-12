import { api } from './client'

export async function getRtcIceServers(): Promise<RTCIceServer[]> {
  const response = await api.get<{ iceServers: RTCIceServer[]; expiresInSeconds: number | null; provider: string }>('/rtc/ice-servers')
  return response.data.iceServers
}
