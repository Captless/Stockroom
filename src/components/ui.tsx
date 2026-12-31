import { Children, useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type MouseEvent, type ReactNode, type SelectHTMLAttributes } from 'react'
import { formatMoney } from '../domain/money'
import { pressEvent } from '../lib/feedback'

export const Chevron = () => <svg className="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>

export const Refresh = ({ spinning }: { spinning?: boolean }) => <svg className={spinning ? 'sync-icon is-spinning' : 'sync-icon'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'text'; loading?: boolean }
export function Button({ type = 'button', variant = 'primary', loading, className = '', children, disabled, onClick, ...rest }: ButtonProps) {
  const handleClick = onClick && type !== 'submit'
    ? (e: MouseEvent<HTMLButtonElement>) => pressEvent(e, () => onClick(e))
    : onClick
  return <button {...rest} type={type} disabled={disabled || loading} onClick={handleClick} className={`btn btn--${variant} ${className}`}>
    {loading ? 'Saving…' : children}
  </button>
}

export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return <div className="choice" role="group" aria-label={label}>{options.map(o =>
    <button key={o.value} type="button" aria-pressed={value === o.value} className={value === o.value ? 'is-active' : ''} onClick={e => pressEvent(e, () => onChange(o.value))}>{o.label}</button>
  )}</div>
}

export function Field({ label, htmlFor, error, children }: { label: string; htmlFor: string; error?: string; children: ReactNode }) {
  return <div className="field"><label htmlFor={htmlFor}>{label}</label>{children}{error && <p className="error" id={`${htmlFor}-error`} role="alert">{error}</p>}</div>
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }
export function Input({ label, error, id, ...rest }: InputProps) {
  const fieldId = id ?? `f-${label.toLowerCase().replace(/\W+/g, '-')}`
  return <Field label={label} htmlFor={fieldId} error={error}>
    <input {...rest} id={fieldId} aria-invalid={!!error} aria-describedby={error ? `${fieldId}-error` : undefined} className="control" />
  </Field>
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; children: ReactNode }
export function Select({ label, error, id, children, ...rest }: SelectProps) {
  const fieldId = id ?? `f-${label.toLowerCase().replace(/\W+/g, '-')}`
  return <Field label={label} htmlFor={fieldId} error={error}>
    <select {...rest} id={fieldId} aria-invalid={!!error} className="control">{children}</select>
  </Field>
}

export function ListRow({ primary, secondary, amount, onClick, trailing, tone }: { primary: ReactNode; secondary?: ReactNode; amount?: ReactNode; onClick?: () => void; trailing?: ReactNode; tone?: 'danger' }) {
  const inner = <><span className="row-text"><span className="truncate">{primary}</span>{secondary && <span className="caption">{secondary}</span>}</span>{amount && <span className="row-amount">{amount}</span>}{trailing && <span className="row-trailing">{trailing}</span>}</>
  const cls = onClick ? 'row row--button' : 'row'
  const btnCls = onClick && tone === 'danger' ? ' btn btn--danger' : ''
  return onClick
    ? <li><button type="button" className={cls + btnCls} onClick={e => pressEvent(e, onClick)}>{inner}</button></li>
    : <li className={cls}>{inner}</li>
}

export function List({ children, empty }: { children: ReactNode; empty: string }) {
  return Children.count(children) > 0 ? <ul className="list">{children}</ul> : <p className="empty">{empty}</p>
}

export function ListSection({ title, caption, empty, children }: { title: string; caption?: string; empty: string; children: ReactNode }) {
  return <section className="list-section"><div className="list-heading"><h2>{title}</h2>{caption && <p className="caption">{caption}</p>}</div><List empty={empty}>{children}</List></section>
}

export function Sheet({ open, onClose, title, meta, children }: { open: boolean; onClose: () => void; title: string; meta?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    ref.current?.focus()
    return () => document.removeEventListener('keydown', key)
  }, [open, onClose])
  if (!open) return null
  return <>
    <button type="button" className="backdrop" aria-label={`Close ${title}`} onClick={onClose} />
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
      <div className="sheet-head"><div className="sheet-title"><h2>{title}</h2>{meta && <span className="sheet-meta">{meta}</span>}</div><button type="button" className="btn btn--text" onClick={onClose}>Close</button></div>
      <div className="sheet-body">{children}</div>
    </div>
  </>
}

export function ConfirmSheet({ open, onClose, title, confirmLabel, onConfirm, loading, children }: {
  open: boolean
  onClose: () => void
  title: string
  confirmLabel: string
  onConfirm: () => void
  loading?: boolean
  children: ReactNode
}) {
  return <Sheet open={open} onClose={onClose} title={title}>
    <div className="form">
      <div className="confirm-body">{children}</div>
      <div className="form-actions">
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </div>
    </div>
  </Sheet>
}

export function Toast({ message }: { message: string | null }) {
  return <div className="toast" role="status" aria-live="polite">{message}</div>
}

export function Amount({ value, signed = false }: { value: number; signed?: boolean }) {
  const v = value === 0 ? 0 : value
  const cls = v > 0 ? 'positive' : v < 0 ? 'negative' : ''
  return <span className={`tabular ${cls}`}>{(signed && v > 0 ? '+' : v < 0 ? '-' : '') + formatMoney(Math.abs(v))}</span>
}
