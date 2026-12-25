import { useEffect, useState } from 'react'
import { confirmOrderPayment } from '../data/repository'
import { formatMoney } from '../domain/money'
import { orderNumber, orderTotal } from '../domain/orders'
import { withFeedback } from '../lib/feedback'
import type { Order } from '../domain/types'
import { Button, Sheet } from './ui'

export function PaymentProofSheet({ order, proof, onClose, notify, onRetake }: {
  order: Order | null
  proof: string
  onClose: () => void
  notify: (m: string) => void
  onRetake: () => void
}) {
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setError('')
    setSaving(false)
  }, [order?.id, proof])

  if (!order) return null

  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    if (!proof) { setError('Attach a payment proof first…'); return }
    setSaving(true)
    setError('')
    try {
      await withFeedback(() => confirmOrderPayment(order!.id, proof))
      notify(`Payment confirmed for ${orderNumber(order!.number)}…`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm payment.')
    } finally {
      setSaving(false)
    }
  }

  return <Sheet open onClose={onClose} title={`Confirm payment ${orderNumber(order.number)}`}>
    <form className="form" onSubmit={e => void confirm(e)}>
      <p className="settings-lead">Check the proof, then confirm. The order can be packed after this.</p>
      {proof
        ? <img className="payment-proof-img" src={proof} alt="Payment proof preview" />
        : <p className="caption">No proof attached yet.</p>}
      <div className="order-summary">
        <span className="caption">Amount paid</span>
        <strong className="tabular">{formatMoney(orderTotal(order))}</strong>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <Button variant="text" onClick={onRetake} disabled={saving}>Retake</Button>
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={saving} disabled={!proof}>Confirm payment</Button>
      </div>
    </form>
  </Sheet>
}
