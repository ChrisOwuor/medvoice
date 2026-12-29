import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getMyRecordings } from '../api/recordings.api'
import type { Recording } from '../api/types'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import './DashboardActivity.css'

type PeriodView = 'week' | 'month'
interface DayActivity { date: Date; hours: number; recordings: number }
function startOfWeek(date: Date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7))
  return result
}
function sameCalendarDay(a: Date, b: Date) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate() }
function dateKey(date: Date) { return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` }
function formatHours(seconds: number) { const hours = seconds / 3600; return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h` }
async function getAllRecordings(): Promise<Recording[]> {
  const first = await getMyRecordings(1, undefined, 100)
  const pages = Math.ceil(first.total / 100)
  if (pages <= 1) return first.recordings
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, index) => getMyRecordings(index + 2, undefined, 100)))
  return [...first.recordings, ...rest.flatMap(page => page.recordings)]
}
export default function DashboardActivity() {
  const [view, setView] = useState<PeriodView>('week')
  const [anchor, setAnchor] = useState(() => new Date())
  const recordingsQuery = useQuery({ queryKey: ['dashboard', 'recording-activity'], queryFn: getAllRecordings })
  const periodStart = view === 'week' ? startOfWeek(anchor) : new Date(anchor.getFullYear(), Math.floor(anchor.getMonth() / 6) * 6, 1)
  const days = view === 'week' ? 7 : 6
  const now = new Date()
  const activity = useMemo(() => {
    const totals = new Map<string, { seconds: number; count: number }>()
    for (const recording of recordingsQuery.data ?? []) {
      const when = recording.startedAt ? new Date(recording.startedAt) : new Date(recording.createdAt)
      if (Number.isNaN(when.getTime())) continue
      const key = view === 'week' ? dateKey(when) : `${when.getFullYear()}-${when.getMonth()}`
      const total = totals.get(key) ?? { seconds: 0, count: 0 }
      total.seconds += recording.durationSec; total.count += 1; totals.set(key, total)
    }
    return Array.from({ length: days }, (_, index): DayActivity => {
      const date = view === 'week' ? new Date(periodStart.getFullYear(), periodStart.getMonth(), periodStart.getDate() + index) : new Date(periodStart.getFullYear(), periodStart.getMonth() + index, 1)
      const key = view === 'week' ? dateKey(date) : `${date.getFullYear()}-${date.getMonth()}`
      const total = totals.get(key) ?? { seconds: 0, count: 0 }
      return { date, hours: total.seconds / 3600, recordings: total.count }
    })
  }, [days, periodStart.getFullYear(), periodStart.getMonth(), periodStart.getDate(), recordingsQuery.data, view])
  const peakHours = Math.max(...activity.map(day => day.hours), 0)
  const totalSeconds = activity.reduce((sum, day) => sum + day.hours * 3600, 0)
  const totalRecordings = activity.reduce((sum, day) => sum + day.recordings, 0)
  const periodLabel = view === 'week'
    ? `${periodStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${new Date(periodStart.getFullYear(), periodStart.getMonth(), periodStart.getDate() + 6).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
    : `${periodStart.toLocaleDateString(undefined, { month: 'short' })} – ${new Date(periodStart.getFullYear(), periodStart.getMonth() + 5, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
  function movePeriod(direction: -1 | 1) {
    setAnchor(current => { const next = new Date(current); if (view === 'week') next.setDate(next.getDate() + direction * 7); else next.setMonth(Math.floor(next.getMonth() / 6) * 6 + direction * 6, 1); return next })
  }
  return <section className="surface dashboard-activity" aria-labelledby="activity-title">
    <div className="activity-heading"><div><span className="eyebrow">YOUR PROGRESS</span><h2 id="activity-title">Recording activity</h2><p>See how your recording time changes over time.</p></div>
      <div className="activity-view-toggle" role="group" aria-label="Activity period"><button type="button" className={view === 'week' ? 'active' : ''} aria-pressed={view === 'week'} onClick={() => setView('week')}>Week</button><button type="button" className={view === 'month' ? 'active' : ''} aria-pressed={view === 'month'} onClick={() => setView('month')}>6 months</button></div>
    </div>
    <div className="activity-period-controls"><button type="button" className="activity-arrow" aria-label={view === 'week' ? 'Previous week' : 'Previous six months'} onClick={() => movePeriod(-1)}>‹</button><strong aria-live="polite">{periodLabel}</strong><button type="button" className="activity-arrow" aria-label={view === 'week' ? 'Next week' : 'Next six months'} onClick={() => movePeriod(1)}>›</button></div>
    <div className="activity-summary"><span><strong>{formatHours(totalSeconds)}</strong> recorded</span><span><strong>{totalRecordings}</strong> recordings</span></div>
    {recordingsQuery.isPending ? <Spinner label="Loading recording activity…" /> : recordingsQuery.error ? <ErrorMessage message={recordingsQuery.error.message} /> : <div className={`activity-chart ${view === 'month' ? 'month-view' : ''}`} role="list" aria-label={`${view === 'week' ? 'Weekly' : 'Monthly'} recording activity`}>
      {activity.map(day => { const height = peakHours ? Math.max(day.hours ? 8 : 0, day.hours / peakHours * 100) : 0; const label = view === 'week' ? day.date.toLocaleDateString(undefined, { weekday: 'short' }) : day.date.toLocaleDateString(undefined, { month: 'short' }); const fullDate = view === 'week' ? day.date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : day.date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); const isCurrentPeriod = view === 'week' ? sameCalendarDay(day.date, now) : day.date.getFullYear() === now.getFullYear() && day.date.getMonth() === now.getMonth(); return <div className={`activity-day ${isCurrentPeriod ? 'today' : ''}`} role="listitem" key={dateKey(day.date)} aria-label={`${fullDate}: ${formatHours(day.hours * 3600)}, ${day.recordings} recordings`} title={`${fullDate} · ${formatHours(day.hours * 3600)} · ${day.recordings} recordings`}><span className="activity-day-hours">{day.hours ? formatHours(day.hours * 3600) : '—'}</span><div className="activity-bar-track"><div className="activity-bar" style={{ height: `${height}%` }} /></div><strong className="activity-day-label">{label}</strong><span className="activity-day-count">{day.recordings} {day.recordings === 1 ? 'recording' : 'recordings'}</span></div> })}
    </div>}
    <div className="activity-legend"><span><i /> Hours recorded</span><small>Uses each recording’s actual duration.</small></div>
  </section>
}
