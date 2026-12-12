export type UserRole = 'user' | 'admin'
export type RoomStatus = 'waiting' | 'joined' | 'audio_check' | 'recording' | 'processing' | 'submitted' | 'failed'
export type RecordingReviewStatus = 'pending_review' | 'approved' | 'rejected'
export type TransactionType = 'earning_pending' | 'earning_released' | 'earning_reversed'
export type WithdrawalStatus = 'pending_review' | 'approved' | 'rejected' | 'paid'

export interface User {
  id: string
  name: string
  email: string
  role?: UserRole
  submittedCount: number
  balance?: { pendingCents: number; availableCents: number; withdrawalCents?: number }
  createdAt: string
}
export interface RoomMember { id: string; name: string; confirmed: boolean }
export interface RoomRecording { id: string; earningCents: number }
export interface Room {
  id: string; creatorId: string; status: RoomStatus; startedAt?: string; endedAt?: string
  serverNow: string; maxSec: number; members: RoomMember[]; recording?: RoomRecording
}
export interface Recording {
  id: string
  participants: Array<{ id: string; name: string; email?: string }>
  durationSec: number
  sizeBytes: number
  fileMetadata?: { originalName: string; format: 'webm' | 'mp3'; contentType: string; sizeBytes: number }
  mimeType?: string
  startedAt?: string
  endedAt?: string
  earningCents: number
  earningUsd?: number
  reviewStatus: RecordingReviewStatus
  url: string
  createdAt: string
  partner?: string
}
export interface RecordingPage {
  page: number; limit: number; total: number
  counts?: { total: number; pendingReview: number; approved: number; rejected: number }
  recordings: Recording[]
}
export interface UserPage { page: number; limit: number; total: number; totalPages: number; users: User[] }
export interface WalletTransaction {
  id: string; type: TransactionType; amountCents: number; recordingId: string; createdAt: string
}
export interface WalletData {
  balance: { pendingCents: number; availableCents: number; withdrawalCents?: number }
  page: number; limit: number; total: number; transactions: WalletTransaction[]
}
export interface Withdrawal {
  id: string
  user?: { id?: string; _id?: string; name: string; email: string }
  amountCents: number
  amountUsd: number
  payoutMethod: string
  payoutDetails?: string
  status: WithdrawalStatus
  createdAt: string
  reviewedAt?: string
  rejectReason?: string
  paidAt?: string
  paymentReference?: string
}
export interface WithdrawalPage { page: number; limit: number; total: number; withdrawals: Withdrawal[] }
export interface UploadReceipt { recordingId: string; url: string; durationSec: number; earningCents: number; earningUsd?: number }
export interface AuthResponse { user: User }
export interface ApiError extends Error { status: number }
export interface Credentials { email: string; password: string }
export interface Registration extends Credentials { name: string }
