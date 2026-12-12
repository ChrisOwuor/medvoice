import { api } from './client'
import type { WithdrawalPage } from './types'

export async function requestWithdrawal(input: { amountUsd: string; payoutMethod: string; payoutDetails: string }) {
  const response = await api.post<{ withdrawal: { id: string; amountCents: number; amountUsd: number; status: string; createdAt: string } }>('/withdrawals', input)
  return response.data.withdrawal
}

export async function getMyWithdrawals(page = 1): Promise<WithdrawalPage> {
  const response = await api.get<WithdrawalPage>('/withdrawals/mine', { params: { page, limit: 20 } })
  return response.data
}
