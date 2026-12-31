import { useEffect, useRef, useState } from 'react'
import { recordOrderRefund, resolveOrder } from '../data/repository'
import { formatMoney, parseMoney } from '../domain/money'
import { orderNumber, orderProfit, orderTotal } from '../domain/orders'
import { readProofImage } from '../domain/photo'
import { pressEvent, withFeedback } from '../lib/feedback'
import type { Order, OrderItem, Product } from '../domain/types'
import { Button, Field, Sheet } from './ui'
import { ProductThumb } from './ProductThumb'

const REASONS = ['Buyer cancelled', 'Never paid', 'Changed mind', 'Return requested', 'Item lost', 'Item damaged', 'Wrong item/size', 'Payment problem', 'Duplicate / error']
const METHODS = ['Bank', 'GCash', 'Cash', 'Platform', 'Other']

interface RowState {
  qty: string
  condition: 'resellable' | 'damaged'
  disposition: 'restock' | 'writeoff'
}

const initRows = (order: Order): Record<string, RowState> =>
  Object.fromEntries(order.items.map(item => [item.productId, { qty: String(item.qty), condition: 'resellable', disposition: 'restock' }]))

export function OrderIssueSheet({ order, products, onClose, notify }: {
  order: Order | null
  products: Product[]
  onClose: () => void
  notify: (m: string) => void
}) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [mode, setMode] = useState<'return' | 'refund-only'>('return')
  const [rows, setRows] = useState<Record<string, RowState>>({})
  const [refundOn, setRefundOn] = useState(false)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Bank')
  const [proof, setProof] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!order) return
    setReason('')
    setNote('')
    setMode('return')
    setRows(initRows(order))
    setRefundOn(order.status === 'delivered' || !!order.paidAt)
    setAmount((orderTotal(order) / 100).toFixed(2))
    setMethod('Bank')
    setProof('')
    setError('')
    setSaving(false)
  }, [order?.id])

  if (!order) return null
  const kind = order.status === 'to-ship' ? 'cancel' : order.status === 'shipped' ? 'lost' : 'delivered'
  const byId = new Map(products.map(p => [p.id, p]))
  const title = kind === 'cancel' ? `Cancel sale ${orderNumber(order.number)}`
    : kind === 'lost' ? `Report problem ${orderNumber(order.number)}`
    : `Return / refund ${orderNumber(order.number)}`
  const showRefund = refundOn && (kind !== 'cancel' || !!order.paidAt || order.status === 'delivered')
  const refundAmount = parseMoney(amount)

  function setRow(productId: string, patch: Partial<RowState>) {
    setRows(prev => ({ ...prev, [productId]: { ...prev[productId], ...patch } }))
    setError('')
  }

  function rowQty(item: OrderItem): number {
    return Math.max(0, Math.min(item.qty, Number(rows[item.productId]?.qty) || 0))
  }

  const review = (() => {
    if (kind === 'delivered' && mode === 'refund-only') {
      return { stock: 'Stock unchanged', profit: refundAmount != null ? `−${formatMoney(refundAmount)} refund adjustment` : '—' }
    }
    if (kind === 'cancel') {
      const restock = order.items.reduce((s, i) => s + ((rows[i.productId]?.disposition ?? 'restock') === 'restock' ? i.qty : 0), 0)
      return { stock: `+${restock} to stock`, profit: `−${formatMoney(orderProfit(order))}` }
    }
    if (kind === 'lost') {
      const lost = order.items.reduce((s, i) => s + rowQty(i), 0)
      const lostProfit = order.items.reduce((s, i) => s + rowQty(i) * (i.salePrice - i.costPrice), 0)
      return { stock: `${lost} written off as lost`, profit: `−${formatMoney(lostProfit)}` }
    }
    const restock = order.items.reduce((s, i) => s + ((rows[i.productId]?.condition ?? 'resellable') === 'resellable' ? rowQty(i) : 0), 0)
    const reversed = order.items.reduce((s, i) => s + rowQty(i) * (i.salePrice - i.costPrice), 0)
    return { stock: `+${restock} to stock`, profit: `−${formatMoney(reversed)}` }
  })()

  async function pickProof(files: FileList | null) {
    if (!files?.length) return
    setError('')
    try {
      setProof(await readProofImage(files[0]))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.')
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!reason) { setError('Choose a reason…'); return }
    const refundPayload = showRefund
      ? (() => { if (refundAmount == null || refundAmount <= 0) throw new Error('Enter the refund amount…'); return { amount: refundAmount, method, proof: proof || undefined } })()
      : undefined
    try {
      setSaving(true)
      setError('')
      if (kind === 'delivered' && mode === 'refund-only') {
        if (!refundPayload) throw new Error('Enter the refund amount…')
        await withFeedback(() => recordOrderRefund(order!.id, { ...refundPayload, reason, note: note || undefined }))
        notify(`Refund recorded for ${orderNumber(order!.number)}…`)
      } else if (kind === 'cancel') {
        await withFeedback(() => resolveOrder(order!.id, {
          status: 'cancelled', reason, note: note || undefined, refund: refundPayload,
          items: order!.items.map(i => ({ productId: i.productId, reverseQty: i.qty, restockQty: (rows[i.productId]?.disposition ?? 'restock') === 'restock' ? i.qty : 0 })),
        }))
        notify(`Order ${orderNumber(order!.number)} cancelled…`)
      } else if (kind === 'lost') {
        await withFeedback(() => resolveOrder(order!.id, {
          status: 'lost', reason, note: note || undefined, refund: refundPayload,
          items: order!.items.map(i => ({ productId: i.productId, reverseQty: rowQty(i), restockQty: 0 })),
        }))
        notify(`Order ${orderNumber(order!.number)} marked lost…`)
      } else {
        if (!order!.items.some(i => rowQty(i) > 0)) throw new Error('Enter at least one returned quantity…')
        await withFeedback(() => resolveOrder(order!.id, {
          status: 'returned', reason, note: note || undefined, refund: refundPayload,
          items: order!.items.map(i => ({
            productId: i.productId,
            reverseQty: rowQty(i),
            restockQty: (rows[i.productId]?.condition ?? 'resellable') === 'resellable' ? rowQty(i) : 0,
          })),
        }))
        notify(`Return processed for ${orderNumber(order!.number)}…`)
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process this issue.')
    } finally {
      setSaving(false)
    }
  }

  const itemRow = (item: OrderItem) => {
    const row = rows[item.productId] ?? { qty: String(item.qty), condition: 'resellable' as const, disposition: 'restock' as const }
    const qty = Number(row.qty) || 0
    return <li key={item.productId} className="bulk-row issue-row">
      <ProductThumb product={byId.get(item.productId)} />
      <div className="bulk-info">
        <p className="sell-product-title">{item.title}</p>
        <p className="caption">{item.qty} ordered · {formatMoney(item.salePrice)} each</p>
      </div>
      {kind === 'cancel' ? (
        <select className="control issue-select" value={row.disposition} onChange={e => setRow(item.productId, { disposition: e.target.value as RowState['disposition'] })} aria-label={`Disposition for ${item.title}`}>
          <option value="restock">Restock</option>
          <option value="writeoff">Write off</option>
        </select>
      ) : (
        <div className="issue-qty">
          <div className="stepper stepper--compact">
            <button type="button" className="stepper-btn" disabled={qty <= 0 || saving} onClick={() => setRow(item.productId, { qty: String(Math.max(0, qty - 1)) })} aria-label={`Decrease quantity for ${item.title}`}>−</button>
            <input className="control stepper-input" type="number" inputMode="numeric" min={0} max={item.qty} value={row.qty} onChange={e => setRow(item.productId, { qty: e.target.value })} aria-label={`Quantity for ${item.title}`} />
            <button type="button" className="stepper-btn" disabled={qty >= item.qty || saving} onClick={() => setRow(item.productId, { qty: String(Math.min(item.qty, qty + 1)) })} aria-label={`Increase quantity for ${item.title}`}>+</button>
          </div>
          {kind === 'delivered' && <select className="control issue-select" value={row.condition} onChange={e => setRow(item.productId, { condition: e.target.value as RowState['condition'] })} aria-label={`Condition of returned ${item.title}`}>
            <option value="resellable">Resellable</option>
            <option value="damaged">Damaged</option>
          </select>}
        </div>
      )}
    </li>
  }

  return <Sheet open onClose={onClose} title={title} meta={`Total ${formatMoney(orderTotal(order))}`}>
    <form className="form" onSubmit={e => void submit(e)}>
      {kind === 'delivered' && <div className="choice" role="group" aria-label="Return mode">
        <button type="button" aria-pressed={mode === 'return'} className={mode === 'return' ? 'is-active' : ''} onClick={e => pressEvent(e, () => setMode('return'))}>Item returned</button>
        <button type="button" aria-pressed={mode === 'refund-only'} className={mode === 'refund-only' ? 'is-active' : ''} onClick={e => pressEvent(e, () => setMode('refund-only'))}>Item kept — refund only</button>
      </div>}

      <div className="field">
        <label id="issue-reason-label">Reason</label>
        <div className="reason-chips" role="group" aria-labelledby="issue-reason-label">
          {REASONS.map(r => <button key={r} type="button" className="reason-chip" aria-pressed={reason === r} onClick={e => pressEvent(e, () => { setReason(r); setError('') })}>{r}</button>)}
        </div>
      </div>

      {!(kind === 'delivered' && mode === 'refund-only') && <ul className="bulk-list">{order.items.map(itemRow)}</ul>}

      {(kind !== 'cancel' || !!order.paidAt) && <section className="settings-block">
        <label className="issue-check">
          <input type="checkbox" checked={refundOn} onChange={e => setRefundOn(e.target.checked)} />
          <span>Refund the buyer</span>
        </label>
        {showRefund && <>
          <div className="form-grid">
            <Field label="Refund amount (₱)" htmlFor="issue-amount">
              <input id="issue-amount" name="amount" className="control" inputMode="decimal" autoComplete="off" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Amount" />
            </Field>
            <Field label="Method" htmlFor="issue-method">
              <select id="issue-method" name="method" className="control" value={method} onChange={e => setMethod(e.target.value)}>
                {METHODS.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <div className="field">
            <label htmlFor="issue-proof">Refund proof</label>
            <input id="issue-proof" ref={fileRef} className="sr-only" type="file" accept="image/*" tabIndex={-1} onChange={e => { void pickProof(e.target.files); e.target.value = '' }} />
            {proof ? <div className="payment-qr-wrap">
              <img className="payment-proof-img issue-proof-img" src={proof} alt="Refund proof preview" />
              <Button variant="text" onClick={() => setProof('')}>Remove proof</Button>
            </div> : <Button variant="text" onClick={() => fileRef.current?.click()}>Add refund proof</Button>}
          </div>
        </>}
      </section>}

      <Field label="Note" htmlFor="issue-note">
        <textarea id="issue-note" name="note" className="control" autoComplete="off" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Note" />
      </Field>

      <div className="sell-summary caption" aria-live="polite">
        <span>Stock effect</span><strong className="tabular">{review.stock}</strong>
        <span>Profit effect</span><strong className="tabular">{review.profit}</strong>
        {showRefund && refundAmount != null && <><span>Refund</span><strong className="tabular">{formatMoney(refundAmount)} via {method}</strong></>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={saving}>
          {kind === 'cancel' ? 'Cancel sale' : kind === 'lost' ? 'Mark lost' : mode === 'refund-only' ? 'Record refund' : 'Process return'}
        </Button>
      </div>
    </form>
  </Sheet>
}
