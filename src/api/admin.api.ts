import { api } from './client'
import type { Recording, RecordingPage, UserPage } from './types'

export async function getAdminRecordings(options: { page: number; status?: string; search?: string }): Promise<RecordingPage> {
  const response = await api.get<Omit<RecordingPage, 'recordings'> & { recordings: Array<Omit<Recording, 'participants'> & { participants: Array<{ id?: string; _id?: string; name: string; email?: string }> }> }>('/admin/recordings', { params: options })
  return { ...response.data, recordings: response.data.recordings.map((recording) => ({ ...recording, participants: recording.participants.map((person) => ({ id: person.id ?? person._id ?? '', name: person.name, email: person.email })) })) }
}

export async function approveRecording(id: string): Promise<void> {
  await api.post(`/admin/recordings/${encodeURIComponent(id)}/approve`)
}

export async function getAdminUsers(options: { page: number; search: string }): Promise<UserPage> {
  const response = await api.get<UserPage>('/admin/users', { params: options })
  return response.data
}

export async function rejectRecording(id: string, reason: string): Promise<void> {
  await api.post(`/admin/recordings/${encodeURIComponent(id)}/reject`, { reason })
}

export async function getAdminWithdrawals(options: { page: number; status?: string; search?: string }) {
  const response = await api.get<import('./types').WithdrawalPage>('/admin/withdrawals', { params: options })
  return response.data
}
export async function approveWithdrawal(id: string) { await api.post('/admin/withdrawals/' + encodeURIComponent(id) + '/approve') }
export async function rejectWithdrawal(id: string, reason: string) { await api.post('/admin/withdrawals/' + encodeURIComponent(id) + '/reject', { reason }) }
export async function markWithdrawalPaid(id: string, paymentReference?: string) { await api.post('/admin/withdrawals/' + encodeURIComponent(id) + '/paid', { paymentReference }) }
