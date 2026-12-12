import { useQuery } from '@tanstack/react-query'
import { getMyRecordings } from '../api/recordings.api'

export function useMyRecordings(page: number, status: string) {
  return useQuery({ queryKey: ['recordings', 'mine', page, status], queryFn: () => getMyRecordings(page, status || undefined) })
}
