import { Link } from 'react-router-dom'

export default function NotFound() {
  return <main className="simple-state"><span className="eyebrow">404 · PAGE NOT FOUND</span><h1>This page isn’t here.</h1><p className="muted">The link may be out of date or the page may have moved.</p><Link className="button button-primary" to="/dashboard">Back to dashboard</Link></main>
}
