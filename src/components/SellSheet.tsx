import { useEffect, useState } from 'react'
import { coverImage, isValidSellQty } from '../domain/inventory'
import { formatMoney } from '../domain/money'
import type { Product } from '../domain/types'
import { sellProduct } from '../data/repository'
import { syncNow } from '../sync/client'
import { Button, Sheet } from './ui'

export function SellSheet({ product, onClose, notify }: {
  product: Product | null
  onClose: () => void
  notify: (m: string) => void
}) {
  const [qty, setQty] = useState('1')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!product) return
    setQty('1')
    setError('')
  }, [product])

  if (!product) return null
  const count = Number(qty)
  const valid = isValidSellQty(count, product.stock)
  const left = valid ? product.stock - count : product.stock
  const thumb = coverImage(product)

  function adjust(delta: number) {
    const next = Math.min(product!.stock, Math.max(1, (Number(qty) || 1) + delta))
    setQty(String(next))
    setError('')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!isValidSellQty(count, product!.stock)) {
      setError(`Enter a quantity from 1 to ${product!.stock}…`)
      requestAnimationFrame(() => document.getElementById('sell-qty')?.focus())
      return
    }
    setSaving(true)
    try {
      await sellProduct(product!.id, count)
      notify(left === 0 ? 'Product sold…' : `Sold ${count} · ${left} left…`)
      onClose()
      void syncNow()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record sale.')
    } finally {
      setSaving(false)
    }
  }

  return <Sheet open={!!product} onClose={onClose} title="Sell units">
    <form className="form" onSubmit={submit} noValidate>
      <div className="sell-product">
        <div className="sell-thumb" aria-hidden="true">
          {thumb ? <img src={thumb} alt="" width={56} height={56} /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><polyline points="21 16 15 10 5 19"/></svg>}
        </div>
        <div className="sell-product-info">
          <p className="sell-product-title">{product.title}</p>
          <p className="caption">Stock {product.stock} · Sale {formatMoney(product.salePrice)} each</p>
        </div>
      </div>
      <div className="field">
        <label htmlFor="sell-qty">Quantity to sell</label>
        <div className="stepper">
          <button type="button" className="stepper-btn" onClick={() => adjust(-1)} disabled={count <= 1 || saving} aria-label="Decrease quantity">−</button>
          <input id="sell-qty" className="control stepper-input" type="number" inputMode="numeric" name="quantity" min={1} max={product.stock} value={qty} onChange={e => { setQty(e.target.value); setError('') }} aria-invalid={!!error} aria-describedby={error ? 'sell-qty-error' : undefined} />
          <button type="button" className="stepper-btn" onClick={() => adjust(1)} disabled={count >= product.stock || saving} aria-label="Increase quantity">+</button>
        </div>
        <button type="button" className="inline-new" onClick={() => { setQty(String(product.stock)); setError('') }} disabled={saving}>Sell all ({product.stock})</button>
        {error && <p className="error" id="sell-qty-error" role="alert">{error}</p>}
      </div>
      <div className="sell-summary caption" aria-live="polite">
        {valid ? <>
          <span>{count} × {formatMoney(product.salePrice)}</span>
          <strong className="tabular">{formatMoney(count * product.salePrice)}</strong>
          <span className="sell-note">{left === 0 ? 'Selling all remaining stock marks this product as Sold.' : `Stock left: ${left}`}</span>
        </> : <span>Enter a quantity from 1 to {product.stock}…</span>}
      </div>
      <div className="form-actions">
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={saving}>{valid ? `Sell ${count}` : 'Sell'}</Button>
      </div>
    </form>
  </Sheet>
}
