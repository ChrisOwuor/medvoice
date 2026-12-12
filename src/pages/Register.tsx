import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import FormField from '../components/FormField'
import ErrorMessage from '../components/ErrorMessage'
import { useRegister } from '../hooks/useAuth'

export default function Register() {
  const mutation = useRegister()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [validationError, setValidationError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password.length < 8) { setValidationError('Use at least 8 characters for your password.'); return }
    if (password !== confirm) { setValidationError('Your passwords do not match.'); return }
    setValidationError('')
    mutation.mutate({ name, email, password })
  }
  return <main className="auth-layout">
    <section className="auth-aside"><Link className="brand" to="/register"><span className="brand-mark">M</span> Medvoice</Link><div><span className="eyebrow">A MORE HUMAN WAY TO CONNECT</span><h1>Make space for better conversations.</h1><p>Bring your care team together in one thoughtful place.</p></div><span className="aside-note">Care begins with connection.</span></section>
    <section className="auth-panel"><div className="auth-card">
      <div className="mobile-brand"><span className="brand-mark">M</span> Medvoice</div>
      <span className="eyebrow">GET STARTED</span><h2>Create your account</h2><p className="muted">A few details, then you’re ready.</p>
      <form onSubmit={submit}>
        <FormField label="Full name" name="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required />
        <FormField label="Email address" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <FormField label="Password" name="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
        <FormField label="Confirm password" name="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
        {validationError && <ErrorMessage message={validationError} />}
        {mutation.error && <ErrorMessage message={mutation.error.message} />}
        <button className="button button-primary button-wide" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="auth-footer">Already have an account? <Link to="/login">Sign in</Link></p>
    </div></section>
  </main>
}
