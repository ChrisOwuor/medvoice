import { api } from './client'
import type { WalletData } from './types'

export async function getWallet(page = 1): Promise<WalletData> {
  const response = await api.get<WalletData>('/wallet', { params: { page, limit: 20 } })
  return response.data
}
