import { useEffect, useState } from 'react'
import { confirmOrderPayment, getPaymentDetails } from '../data/repository'
import { readProductImage } from '../domain/photo'
import { orderNumber } from '../domain/orders'
import type { Order, PaymentDetails } from '../domain/types'
import { Button, Sheet } from './ui'

export function PaymentProofSheet({ order, onClose, notify }: {
  order: Order | null
  onClose: () => void
  notify: (m: string) => void
}) {
  const [details, setDetails] = useState<PaymentDetails>({})
  const [proof, setProof] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [processing, setProcessing] = useState(false)

  useEffect(() => {
    if (!order) return
    setProof(order.paymentProof ?? '')
    setError('')
    setSaving(false)
    void getPaymentDetails().then(value => setDetails(value ?? {})).catch(() => setDetails({}))
  }, [order?.id])

  if (!order) return null
  const paid = !!order.paidAt
  const hasDetails = !!(details.qr || details.bankName || details.accountName || details.accountNumber)
  const message = [
    details.bankName && `Bank: ${details.bankName}`,
    details.accountName && `Account name: ${details.accountName}`,
    details.accountNumber && `Account number: ${details.accountNumber}`,
  ].filter(Boolean).join('\n')

  async function pickFile(files: FileList | null) {
    if (!files?.length) return
    setProcessing(true)
    setError('')
    try {
      setProof(await readProductImage(files[0], 1200))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.')
    } finally {
      setProcessing(false)
    }
  }

  async function copyDetails() {
    if (!message) return
    try {
      await navigator.clipboard.writeText(message)
      notify('Payment details copied…')
    } catch {
      setError('Could not copy. Select the text manually.')
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault()
    if (!proof) { setError('Attach a payment proof first…'); return }
    setSaving(true)
    setError('')
    try {
      await confirmOrderPayment(order!.id, proof)
      notify(`Payment confirmed for ${orderNumber(order!.number)}…`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm payment.')
    } finally {
      setSaving(false)
    }
  }

  return <Sheet open onClose={onClose} title={`Payment ${orderNumber(order.number)}`}>
    <div className="form">
      <section className="settings-block">
        <h3>Send to buyer</h3>
        {hasDetails ? <>
          {details.qr && <img className="payment-qr" src={details.qr} alt="Payment QR code" />}
          <div className="payment-details-text">
            {details.bankName && <p>{details.bankName}</p>}
            {details.accountName && <p className="caption">Account name · {details.accountName}</p>}
            {details.accountNumber && <p className="caption tabular">Account number · {details.accountNumber}</p>}
          </div>
          <div className="settings-actions"><Button variant="text" onClick={copyDetails}>Copy payment details</Button></div>
        </> : <p className="caption">No QR or bank details yet. Add them in Settings → Payment details.</p>}
      </section>

      <section className="settings-block">
        <h3>Payment proof</h3>
        {paid ? <>
          <p className="paid-note">Payment confirmed · {order.paymentProof ? 'proof saved' : 'no proof saved'}</p>
          {order.paymentProof && <img className="payment-proof-img" src={order.paymentProof} alt="Saved payment proof" />}
          <div className="form-actions"><Button onClick={onClose}>Close</Button></div>
        </> : <form className="payment-proof-form" onSubmit={e => void confirm(e)}>
          <div className="field">
            <label htmlFor="payment-proof">Proof screenshot</label>
            <input id="payment-proof" className="control photo-input" type="file" accept="image/*" disabled={processing || saving} onChange={e => { void pickFile(e.target.files); e.target.value = '' }} />
          </div>
          {proof && <img className="payment-proof-img" src={proof} alt="Payment proof preview" />}
          {processing && <p className="caption">Processing image…</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="form-actions">
            <Button variant="text" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={saving} disabled={!proof || processing}>Confirm payment</Button>
          </div>
        </form>}
      </section>
    </div>
  </Sheet>
}
