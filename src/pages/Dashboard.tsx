import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useMe } from '../hooks/useAuth'
import { useCreateRoom, useJoinRoom } from '../hooks/useRooms'
import { getRoomOptions } from '../api/rooms.api'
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
  const options = useQuery({ queryKey: ['pairs', 'room-options'], queryFn: getRoomOptions })
  const join = useJoinRoom()
  const wallet = useWallet(1)
  const navigate = useNavigate()
  const [roomInput, setRoomInput] = useState('')
  const [roomError, setRoomError] = useState('')
  const [selectedPair, setSelectedPair] = useState('')
  const [specialty, setSpecialty] = useState('')
  const [topic, setTopic] = useState('')
  if (isPending || !user) return <Spinner />
  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRoomError('')
    const pairId = selectedPair || options.data?.pairs[0]?.pairId || ''
    if (!pairId) { setRoomError('Ask an admin to assign you to a pair before creating a room.'); return }
    if (!options.data?.specialties.some(item => item.name === specialty)) { setRoomError('Choose a medical specialty from the available list.'); return }
    if (!topic.trim()) { setRoomError('Enter the conversation topic for this recording.'); return }
    create.mutate({ pairId, specialty, topic: topic.trim() }, { onSuccess: (room) => navigate(`/room/${room.id}`) })
  }
  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const id = extractRoomId(roomInput)
    if (!id) { setRoomError('Enter a room link or room ID.'); return }
    setRoomError('')
    join.mutate(id, { onSuccess: (room) => navigate(`/room/${room.id}`) })
  }
  return <main className="page-shell">
    <section className="user-stats" aria-label="Your account summary">
      <article className="surface user-stat"><span>Under review</span><strong>{wallet.data ? formatCents(wallet.data.balance.pendingCents) : '—'}</strong></article>
      <article className="surface user-stat"><span>Available</span><strong>{wallet.data ? formatCents(wallet.data.balance.availableCents) : '—'}</strong></article>
      <article className="surface user-stat"><span>Recordings submitted</span><strong>{user.submittedCount}</strong></article>
    </section>
    {wallet.error && <ErrorMessage message={wallet.error.message} />}
    <div className="dashboard-grid">
      <section className="surface action-card"><div className="card-icon mint">＋</div><span className="eyebrow">START A CONVERSATION</span><h2>Create a room</h2><p className="muted">Choose the project pair and recording details. Your partner can be any Medvoice user.</p>
        {options.isPending ? <Spinner label="Loading pair options…" /> : <form className="join-form room-create-form" onSubmit={handleCreate}>
          <label htmlFor="room-pair">Pair ID</label><select id="room-pair" required value={selectedPair || options.data?.pairs[0]?.pairId || ''} onChange={event => setSelectedPair(event.target.value)}><option value="">Select a pair</option>{options.data?.pairs.map(pair => <option key={pair.pairId} value={pair.pairId}>{pair.pairId}</option>)}</select>
          <label htmlFor="room-specialty">Medical specialty</label><select id="room-specialty" required value={specialty} onChange={event => { setSpecialty(event.target.value); setTopic('') }}><option value="">Choose a specialty</option>{options.data?.specialties.map(item => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
          <label htmlFor="room-topic">Your conversation topic</label><input id="room-topic" required maxLength={120} value={topic} onChange={event => setTopic(event.target.value)} placeholder="e.g. Patient with a history of skin rash" />
          {specialty && <div className="topic-example-panel"><span>Example topics for {specialty}</span><div>{options.data?.specialties.find(item => item.name === specialty)?.examples.map(example => <button type="button" key={example} onClick={() => setTopic(example)}>{example}</button>)}</div><small>Select an example to use it, or write your own topic above.</small></div>}
          <button className="button button-primary" type="submit" disabled={create.isPending || !options.data?.pairs.length || !options.data?.specialties.length}>{create.isPending ? 'Creating room…' : 'Create room'} <span aria-hidden="true">→</span></button>
          {!options.data?.pairs.length && <p className="muted">An admin needs to assign you to a pair before you can create a room.</p>}
          {!options.data?.specialties.length && <p className="muted">An admin needs to add medical specialties first.</p>}
        </form>}
        {(roomError || create.error || options.error) && <ErrorMessage message={roomError || create.error?.message || options.error?.message || 'Could not create room.'} />}
      </section>
      <section className="surface action-card"><div className="card-icon lavender">↗</div><span className="eyebrow">JOIN A CONVERSATION</span><h2>Join a room</h2><p className="muted">Paste a room link or enter its ID to join.</p>
        <form className="join-form" onSubmit={handleJoin}><label htmlFor="room-input">Room link or ID</label><input id="room-input" value={roomInput} onChange={(event) => setRoomInput(event.target.value)} placeholder="Paste a link or room ID" /><button className="button button-secondary" type="submit" disabled={join.isPending}>{join.isPending ? 'Joining…' : 'Join room'} <span aria-hidden="true">→</span></button></form>
        {(roomError || join.error) && <ErrorMessage message={roomError || join.error?.message || 'Could not join room.'} />}
      </section>
    </div>
  </main>
}
