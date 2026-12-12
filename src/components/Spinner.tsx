export default function Spinner({ label = 'Loading…' }: { label?: string }) {
  return <div className="spinner-wrap" role="status"><span className="spinner" />{label}</div>
}
