import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useWallet } from '../hooks/useWallet'
import { getMyWithdrawals, requestWithdrawal } from '../api/withdrawals.api'
import ErrorMessage from '../components/ErrorMessage'
import Spinner from '../components/Spinner'
import { formatCents } from '../utils/money'

const transactionLabels = { earning_pending: 'Earned · under review', earning_released: 'Released to available', earning_reversed: 'Reversed', pair_default: 'Pair default credit · not withdrawable' } as const
const withdrawalLabels = { pending_review: 'Pending review', approved: 'Approved · awaiting payout', rejected: 'Rejected', paid: 'Paid' } as const
const dateTime = (value: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

export default function Wallet() {
  const [page, setPage] = useState(1)
  const [amountUsd, setAmountUsd] = useState('')
  const [payoutMethod, setPayoutMethod] = useState('M-Pesa')
  const [payoutDetails, setPayoutDetails] = useState('')
  const queryClient = useQueryClient()
  const query = useWallet(page)
  const withdrawals = useQuery({ queryKey: ['withdrawals', 1], queryFn: () => getMyWithdrawals(1) })
  const request = useMutation({ mutationFn: requestWithdrawal, onSuccess: async () => { setAmountUsd(''); setPayoutDetails(''); await Promise.all([queryClient.invalidateQueries({ queryKey: ['wallet'] }), queryClient.invalidateQueries({ queryKey: ['withdrawals'] }), queryClient.invalidateQueries({ queryKey: ['me'] })]) } })
  if (query.isPending) return <main className="page-shell"><Spinner /></main>
  if (query.error) return <main className="page-shell"><ErrorMessage message={query.error.message} /></main>
  const wallet = query.data
  if (!wallet) return null
  const pageCount = Math.max(Math.ceil(wallet.total / wallet.limit), 1)
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); request.mutate({ amountUsd, payoutMethod, payoutDetails }) }
  return <main className="page-shell wallet-page">
    <h1>Wallet</h1>
    <section className="wallet-balance-cards wallet-balance-compact">
      <article className="surface"><span>Under review</span><strong>{formatCents(wallet.balance.pendingCents)}</strong></article>
      <article className="surface"><span>Available</span><strong>{formatCents(wallet.balance.availableCents)}</strong></article>
      <article className="surface"><span>Withdrawal reserved</span><strong>{formatCents(wallet.balance.withdrawalCents ?? 0)}</strong></article>
      <article className="surface wallet-default-credit"><span>Pair default credits · not withdrawable</span><strong>{formatCents(wallet.balance.defaultCents ?? 0)}</strong></article>
    </section>
    <div className="wallet-lower-grid">
      <section className="wallet-transactions earnings-panel"><h2>Earnings activity</h2>
        {wallet.transactions.length === 0 && <div className="surface empty-state">No earnings activity yet.</div>}
        {wallet.transactions.map(transaction => <article className="surface transaction-row" key={transaction.id}><div><strong>{transactionLabels[transaction.type]}</strong><span>{dateTime(transaction.createdAt)}</span></div><b className={transaction.type === 'earning_reversed' ? 'money-negative' : transaction.type === 'pair_default' ? '' : 'money-positive'}>{transaction.type === 'earning_reversed' ? '−' : '+'}{formatCents(transaction.amountCents)}</b></article>)}
      </section>
      <aside className="wallet-withdrawal-column">
        <section className="surface withdrawal-form-card"><h2>Request withdrawal</h2><p className="muted">Funds are reserved while your request is reviewed.</p>
          <form className="withdrawal-form" onSubmit={submit}>
            <label>Amount (USD)<input required inputMode="decimal" pattern="(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?" placeholder="10.00" value={amountUsd} onChange={event => setAmountUsd(event.target.value)} /></label>
            <label>Payout method<input required maxLength={50} value={payoutMethod} onChange={event => setPayoutMethod(event.target.value)} /></label>
            <label>Payout details<input required minLength={3} maxLength={500} placeholder="M-Pesa number or bank details" value={payoutDetails} onChange={event => setPayoutDetails(event.target.value)} /></label>
            <button className="button button-primary" type="submit" disabled={request.isPending}>{request.isPending ? 'Submitting…' : 'Submit request'}</button>
          </form>
          {request.error && <ErrorMessage message={request.error.message} />}
        </section>
        <section className="wallet-transactions withdrawal-history"><h2>Withdrawal requests</h2>
          {withdrawals.error && <ErrorMessage message={withdrawals.error.message} />}
          {withdrawals.isPending && <Spinner label="Loading requests…" />}
          {withdrawals.data?.withdrawals.length === 0 && <div className="surface empty-state">No withdrawal requests yet.</div>}
          {withdrawals.data?.withdrawals.map(item => <article className="surface transaction-row" key={item.id}><div><strong>{withdrawalLabels[item.status]}</strong><span>{item.payoutMethod} · {dateTime(item.createdAt)}{item.rejectReason ? ' · ' + item.rejectReason : ''}</span></div><b>{formatCents(item.amountCents)}</b></article>)}
        </section>
      </aside>
    </div>
    <div className="pagination"><span>{wallet.total} earnings transactions · Page {page} of {pageCount}</span><div><button className="button button-secondary button-sm" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><button className="button button-secondary button-sm" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>Next</button></div></div>
  </main>
}
