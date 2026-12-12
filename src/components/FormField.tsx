import type { InputHTMLAttributes } from 'react'

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
}

export default function FormField({ label, error, id, ...props }: Props) {
  const inputId = id ?? props.name
  return <div className="field">
    <label htmlFor={inputId}>{label}</label>
    <input id={inputId} aria-invalid={Boolean(error)} aria-describedby={error ? `${inputId}-error` : undefined} {...props} />
    {error && <span className="field-error" id={`${inputId}-error`}>{error}</span>}
  </div>
}
