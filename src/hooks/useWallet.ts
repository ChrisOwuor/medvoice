import { useQuery } from '@tanstack/react-query'
import { getWallet } from '../api/wallet.api'
import { getMyWithdrawals } from '../api/withdrawals.api'

export function useWallet(page = 1) {
  return useQuery({ queryKey: ['wallet', page], queryFn: () => getWallet(page) })
}

export function useMyWithdrawals(page = 1) {
  return useQuery({ queryKey: ['withdrawals', page], queryFn: () => getMyWithdrawals(page) })
}
