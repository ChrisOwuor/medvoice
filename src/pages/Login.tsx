import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import FormField from '../components/FormField'
import ErrorMessage from '../components/ErrorMessage'
import { useLogin } from '../hooks/useAuth'

export default function Login() {
  const mutation = useLogin()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    mutation.mutate({ email, password })
  }
  return <main className="auth-layout">
    <section className="auth-aside"><Link className="brand" to="/login"><span className="brand-mark">M</span> Medvoice</Link><div><span className="eyebrow">CARE, IN EVERY CONVERSATION</span><h1>Better care starts with being heard.</h1><p>A calm, secure space for meaningful clinical conversations.</p></div><span className="aside-note">Your voice matters.</span></section>
    <section className="auth-panel"><div className="auth-card">
      <div className="mobile-brand"><span className="brand-mark">M</span> Medvoice</div>
      <span className="eyebrow">WELCOME BACK</span><h2>Sign in to your account</h2><p className="muted">Pick up where you left off.</p>
      <form onSubmit={submit}>
        <FormField label="Email address" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <FormField label="Password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        {mutation.error && <ErrorMessage message={mutation.error.message} />}
        <button className="button button-primary button-wide" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="auth-footer">New to Medvoice? <Link to="/register">Create an account</Link></p>
    </div></section>
  </main>
}
