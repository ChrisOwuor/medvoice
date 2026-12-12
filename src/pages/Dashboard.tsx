import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMe } from '../hooks/useAuth'
import { useCreateRoom, useJoinRoom } from '../hooks/useRooms'
import { useWallet } from '../hooks/useWallet'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents } from '../utils/money'

function extractRoomId(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    const url = new URL(trimmed)
    const parts = url.pathname.split('/').filter(Boolean)
    return parts.at(-1) ?? ''
  } catch {
    return trimmed.replace(/^\/+|\/+$/g, '').split('/').at(-1) ?? ''
  }
}

export default function Dashboard() {
  const { data: user, isPending } = useMe()
  const create = useCreateRoom()
  const join = useJoinRoom()
  const wallet = useWallet(1)
  const navigate = useNavigate()
  const [roomInput, setRoomInput] = useState('')
  const [roomError, setRoomError] = useState('')
  if (isPending || !user) return <Spinner />
  function handleCreate() {
    setRoomError('')
    create.mutate(undefined, { onSuccess: (room) => navigate(`/room/${room.id}`) })
  }
  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = extractRoomId(roomInput)
    if (!id) { setRoomError('Enter a room link or room ID.'); return }
    setRoomError('')
    join.mutate(id, { onSuccess: (room) => navigate(`/room/${room.id}`) })
  }
  return <main className="page-shell">
    <section className="welcome-banner"><div><span className="eyebrow">HOME</span><h1>Welcome, {user.name.split(' ')[0]}.</h1><p>Create a room or join with a link or ID.</p></div><div className="welcome-decoration" aria-hidden="true">✳</div></section>
    <section className="user-stats" aria-label="Your account summary">
      <article className="surface user-stat"><span>Under review</span><strong>{wallet.data ? formatCents(wallet.data.balance.pendingCents) : '—'}</strong></article>
      <article className="surface user-stat"><span>Available</span><strong>{wallet.data ? formatCents(wallet.data.balance.availableCents) : '—'}</strong></article>
      <article className="surface user-stat"><span>Recordings submitted</span><strong>{user.submittedCount}</strong></article>
    </section>
    {wallet.error && <ErrorMessage message={wallet.error.message} />}
    <div className="dashboard-grid">
      <section className="surface action-card"><div className="card-icon mint">＋</div><span className="eyebrow">START A CONVERSATION</span><h2>Create a room</h2><p className="muted">Start a private room and invite someone to join you.</p>
        <button className="button button-primary" onClick={handleCreate} disabled={create.isPending}>{create.isPending ? 'Creating room…' : 'Create room'} <span aria-hidden="true">→</span></button>
        {create.error && <ErrorMessage message={create.error.message} />}
      </section>
      <section className="surface action-card"><div className="card-icon lavender">↗</div><span className="eyebrow">JOIN A CONVERSATION</span><h2>Join a room</h2><p className="muted">Paste a room link or enter its ID to join.</p>
        <form className="join-form" onSubmit={handleJoin}><label htmlFor="room-input">Room link or ID</label><input id="room-input" value={roomInput} onChange={(event) => setRoomInput(event.target.value)} placeholder="Paste a link or room ID" /><button className="button button-secondary" type="submit" disabled={join.isPending}>{join.isPending ? 'Joining…' : 'Join room'} <span aria-hidden="true">→</span></button></form>
        {(roomError || join.error) && <ErrorMessage message={roomError || join.error?.message || 'Could not join room.'} />}
      </section>
    </div>
  </main>
}
