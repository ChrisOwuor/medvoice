import { api } from './client'
import type { Recording, RecordingPage, UserPage } from './types'

export async function getAdminRecordings(options: { page: number; status?: string; search?: string }): Promise<RecordingPage> {
  type Person = { id?: string; _id?: string; name?: string; email?: string }
  const response = await api.get<Omit<RecordingPage, 'recordings'> & { recordings: Array<Omit<Recording, 'participants' | 'defaultCreditedTo'> & { participants: Person[]; defaultCreditedTo?: Person[] }> }>('/admin/recordings', { params: options })
  const normalize = (item: Person) => ({ id: item.id ?? item._id ?? '', name: item.name ?? 'Unknown user', email: item.email })
  return { ...response.data, recordings: response.data.recordings.map((recording) => ({ ...recording, participants: recording.participants.map(normalize), defaultCreditedTo: (recording.defaultCreditedTo ?? []).map(normalize) })) }
}

export async function approveRecording(id: string): Promise<void> {
  await api.post(`/admin/recordings/${encodeURIComponent(id)}/approve`)
}

export async function getAdminUsers(options: { page: number; search: string }): Promise<UserPage> {
  const response = await api.get<UserPage>('/admin/users', { params: options })
  return response.data
}

export async function createAdminUser(input: { name: string; email: string; password: string }): Promise<void> {
  await api.post('/admin/users', input)
}

export async function updateAdminUser(id: string, input: { name: string; email: string }): Promise<void> {
  await api.patch(`/admin/users/${encodeURIComponent(id)}`, input)
}

export async function resetAdminUserPassword(id: string, password: string): Promise<void> {
  await api.post(`/admin/users/${encodeURIComponent(id)}/password-reset`, { password })
}

export interface AdminPair { id: string; pairId: string; lastRecordingNumber: number; members: Array<{ _id?: string; id?: string; name: string; email: string }> }
export async function getAdminPairs(): Promise<AdminPair[]> { return (await api.get<{ pairs: AdminPair[] }>('/admin/pairs')).data.pairs }
export async function createAdminPair(pairId: string): Promise<void> { await api.post('/admin/pairs', { pairId }) }
export async function addPairMember(pairId: string, userId: string): Promise<void> { await api.post(`/admin/pairs/${encodeURIComponent(pairId)}/members`, { userId }) }
export async function removePairMember(pairId: string, userId: string): Promise<void> { await api.delete(`/admin/pairs/${encodeURIComponent(pairId)}/members/${encodeURIComponent(userId)}`) }
export interface AdminSpecialty { id: string; name: string; examples: string[] }
export async function getAdminSpecialties(): Promise<AdminSpecialty[]> { return (await api.get<{ specialties: Array<{ _id: string; name: string; examples?: string[] }> }>('/admin/specialties')).data.specialties.map(item => ({ id: item._id, name: item.name, examples: item.examples ?? [] })) }
export async function createAdminSpecialty(input: { name: string; examples: string[] }): Promise<void> { await api.post('/admin/specialties', input) }
export async function deleteAdminSpecialty(id: string): Promise<void> { await api.delete(`/admin/specialties/${encodeURIComponent(id)}`) }
export async function markAdminRecordingFormUploaded(id: string): Promise<void> { await api.post(`/recordings/${encodeURIComponent(id)}/form-uploaded`) }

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
