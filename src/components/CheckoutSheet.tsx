import { useEffect, useState } from 'react'
import { coverImage, isValidSellQty } from '../domain/inventory'
import { formatMoney } from '../domain/money'
import { orderNumber } from '../domain/orders'
import type { Product } from '../domain/types'
import { checkout, type BuyerInput } from '../data/repository'
import { Button, Field, Sheet } from './ui'

const PLATFORMS = ['Shopee', 'TikTok Shop', 'Facebook', 'Instagram', 'Carousell', 'Walk-in']

const emptyBuyer: BuyerInput = { customer: '', platform: '', contact: '', note: '' }

export function CheckoutSheet({ products, onClose, notify }: {
  products: Product[] | null
  onClose: () => void
  notify: (m: string) => void
}) {
  const [qtys, setQtys] = useState<Record<string, string>>({})
  const [buyer, setBuyer] = useState<BuyerInput>(emptyBuyer)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!products) return
    setQtys(Object.fromEntries(products.map(p => [p.id, '1'])))
    setBuyer(emptyBuyer)
    setError('')
  }, [products])

  if (!products || products.length === 0) return null

  const rows = products.map(p => ({ product: p, qty: Number(qtys[p.id] ?? '1') }))
  const allValid = rows.every(r => isValidSellQty(r.qty, r.product.stock))
  const units = rows.reduce((sum, r) => sum + (isValidSellQty(r.qty, r.product.stock) ? r.qty : 0), 0)
  const revenue = rows.reduce((sum, r) => sum + (isValidSellQty(r.qty, r.product.stock) ? r.qty * r.product.salePrice : 0), 0)
  const profit = rows.reduce((sum, r) => sum + (isValidSellQty(r.qty, r.product.stock) ? r.qty * (r.product.salePrice - r.product.costPrice) : 0), 0)

  function setQty(id: string, value: string) {
    setQtys(prev => ({ ...prev, [id]: value }))
    setError('')
  }

  function adjust(p: Product, delta: number) {
    const current = Number(qtys[p.id] ?? '1') || 1
    setQty(p.id, String(Math.min(p.stock, Math.max(1, current + delta))))
  }

  function setBuyerField(key: keyof BuyerInput, value: string) {
    setBuyer(prev => ({ ...prev, [key]: value }))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const invalid = rows.find(r => !isValidSellQty(r.qty, r.product.stock))
    if (invalid) {
      setError(`${invalid.product.title}: enter a quantity from 1 to ${invalid.product.stock}…`)
      return
    }
    setSaving(true)
    try {
      const order = await checkout(rows.map(r => ({ productId: r.product.id, qty: r.qty })), buyer)
      notify(`Order ${orderNumber(order.number)} created…`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete sale.')
    } finally {
      setSaving(false)
    }
  }

  return <Sheet open onClose={onClose} title={rows.length === 1 ? 'Checkout item' : 'Checkout items'}>
    <form className="form" onSubmit={submit} noValidate>
      <ul className="bulk-list">
        {rows.map(({ product: p, qty }) => {
          const thumb = coverImage(p)
          const valid = isValidSellQty(qty, p.stock)
          return <li key={p.id} className="bulk-row">
            <div className="sell-thumb" aria-hidden="true">
              {thumb ? <img src={thumb} alt="" width={56} height={56} /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><polyline points="21 16 15 10 5 19"/></svg>}
            </div>
            <div className="bulk-info">
              <p className="sell-product-title">{p.title}</p>
              <p className={`caption${valid ? '' : ' error'}`}>Stock {p.stock} · {formatMoney(p.salePrice)} each</p>
            </div>
            <div className="stepper stepper--compact">
              <button type="button" className="stepper-btn" onClick={() => adjust(p, -1)} disabled={qty <= 1 || saving} aria-label={`Decrease quantity for ${p.title}`}>−</button>
              <input className="control stepper-input" type="number" inputMode="numeric" min={1} max={p.stock} value={qtys[p.id] ?? '1'} onChange={e => setQty(p.id, e.target.value)} aria-label={`Quantity for ${p.title}`} aria-invalid={!valid} />
              <button type="button" className="stepper-btn" onClick={() => adjust(p, 1)} disabled={qty >= p.stock || saving} aria-label={`Increase quantity for ${p.title}`}>+</button>
            </div>
          </li>
        })}
      </ul>

      <div className="checkout-buyer">
        <p className="caption">Buyer details · optional</p>
        <div className="form-grid">
          <Field label="Username / handle" htmlFor="checkout-customer">
            <input id="checkout-customer" className="control" autoComplete="off" value={buyer.customer ?? ''} onChange={e => setBuyerField('customer', e.target.value)} placeholder="e.g. @jane" />
          </Field>
          <Field label="Platform" htmlFor="checkout-platform">
            <input id="checkout-platform" className="control" autoComplete="off" list="platform-options" value={buyer.platform ?? ''} onChange={e => setBuyerField('platform', e.target.value)} placeholder="e.g. Shopee" />
            <datalist id="platform-options">{PLATFORMS.map(p => <option key={p} value={p} />)}</datalist>
          </Field>
        </div>
        <Field label="Contact number" htmlFor="checkout-contact">
          <input id="checkout-contact" className="control" type="tel" inputMode="tel" autoComplete="off" value={buyer.contact ?? ''} onChange={e => setBuyerField('contact', e.target.value)} placeholder="e.g. 0917 000 0000" />
        </Field>
        <Field label="Note" htmlFor="checkout-note">
          <textarea id="checkout-note" className="control" rows={2} value={buyer.note ?? ''} onChange={e => setBuyerField('note', e.target.value)} placeholder="Parcel notes, color, size…" />
        </Field>
      </div>

      <div className="sell-summary caption" aria-live="polite">
        {allValid ? <>
          <span>{units} unit{units === 1 ? '' : 's'} · profit {formatMoney(profit)}</span>
          <strong className="tabular">{formatMoney(revenue)}</strong>
          <span className="sell-note">Stock comes off now. The order waits in To ship.</span>
        </> : <span>Fix the quantities above to continue…</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={saving} disabled={!allValid}>Complete sale</Button>
      </div>
    </form>
  </Sheet>
}
