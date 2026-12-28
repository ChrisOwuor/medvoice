import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { approveRecording, createAdminUser, getAdminRecordings, getAdminUsers, markAdminRecordingFormUploaded, rejectRecording, resetAdminUserPassword, updateAdminUser } from '../api/admin.api'

export function useAdminUsers(page: number, search: string) {
  return useQuery({ queryKey: ['admin', 'users', page, search], queryFn: () => getAdminUsers({ page, search }) })
}

export function useCreateAdminUser() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: createAdminUser, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }) })
}

export function useUpdateAdminUser() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: ({ id, name, email }: { id: string; name: string; email: string }) => updateAdminUser(id, { name, email }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }) })
}

export function useResetAdminUserPassword() {
  return useMutation({ mutationFn: ({ id, password }: { id: string; password: string }) => resetAdminUserPassword(id, password) })
}

export function useMarkAdminRecordingFormUploaded() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: markAdminRecordingFormUploaded, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'recordings'] }) })
}

export function useAdminRecordings(page: number, status: string, search: string) {
  return useQuery({ queryKey: ['admin', 'recordings', page, status, search], queryFn: () => getAdminRecordings({ page, status: status || undefined, search: search || undefined }) })
}

export function useApproveRecording() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: approveRecording, onSuccess: () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin', 'recordings'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  ]) })
}

export function useRejectRecording() {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectRecording(id, reason), onSuccess: () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['admin', 'recordings'] }),
    queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  ]) })
}

import { approveWithdrawal, getAdminWithdrawals, markWithdrawalPaid, rejectWithdrawal } from '../api/admin.api'

export function useAdminWithdrawals(page: number, status: string, search: string) {
  return useQuery({ queryKey: ['admin', 'withdrawals', page, status, search], queryFn: () => getAdminWithdrawals({ page, status: status || undefined, search: search || undefined }) })
}
function invalidateWithdrawals(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([queryClient.invalidateQueries({ queryKey: ['admin', 'withdrawals'] }), queryClient.invalidateQueries({ queryKey: ['wallet'] }), queryClient.invalidateQueries({ queryKey: ['withdrawals'] }), queryClient.invalidateQueries({ queryKey: ['me'] })])
}
export function useApproveWithdrawal() { const qc = useQueryClient(); return useMutation({ mutationFn: approveWithdrawal, onSuccess: () => invalidateWithdrawals(qc) }) }
export function useRejectWithdrawal() { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => rejectWithdrawal(id, reason), onSuccess: () => invalidateWithdrawals(qc) }) }
export function useMarkWithdrawalPaid() { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, paymentReference }: { id: string; paymentReference?: string }) => markWithdrawalPaid(id, paymentReference), onSuccess: () => invalidateWithdrawals(qc) }) }
