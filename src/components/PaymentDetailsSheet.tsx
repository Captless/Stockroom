import { useEffect, useState } from 'react'
import { getPaymentDetails, setPaymentDetails } from '../data/repository'
import { readProductImage } from '../domain/photo'
import { withFeedback } from '../lib/feedback'
import type { PaymentDetails } from '../domain/types'
import { Button, Input, Sheet } from './ui'

const empty: PaymentDetails = { qr: '', bankName: '', accountName: '', accountNumber: '' }

export function PaymentDetailsSheet({ open, onClose, notify }: {
  open: boolean
  onClose: () => void
  notify: (m: string) => void
}) {
  const [details, setDetails] = useState<PaymentDetails>(empty)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [processing, setProcessing] = useState(false)

  useEffect(() => {
    if (!open) return
    setError('')
    setSaving(false)
    void getPaymentDetails().then(value => setDetails({ ...empty, ...value })).catch(() => setDetails(empty))
  }, [open])

  async function pickQr(files: FileList | null) {
    if (!files?.length) return
    setProcessing(true)
    setError('')
    try {
      const qr = await readProductImage(files[0], 800)
      setDetails(prev => ({ ...prev, qr }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.')
    } finally {
      setProcessing(false)
    }
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      await withFeedback(() => setPaymentDetails(details))
      notify('Payment details saved…')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save payment details.')
    } finally {
      setSaving(false)
    }
  }

  return <Sheet open={open} onClose={onClose} title="Payment details">
    <div className="form">
      <p className="settings-lead">Shown when you ask a buyer to pay. QR and account info are optional.</p>
      <div className="field">
        <label htmlFor="payment-qr">Payment QR</label>
        <input id="payment-qr" className="control photo-input" type="file" accept="image/*" disabled={processing || saving} onChange={e => { void pickQr(e.target.files); e.target.value = '' }} />
        {details.qr && <div className="payment-qr-wrap">
          <img className="payment-qr" src={details.qr} alt="Payment QR preview" />
          <Button variant="text" onClick={() => setDetails(prev => ({ ...prev, qr: '' }))}>Remove QR</Button>
        </div>}
        {processing && <p className="caption">Processing image…</p>}
      </div>
      <Input label="Bank name" id="payment-bank" name="bankName" autoComplete="off" value={details.bankName ?? ''} onChange={e => setDetails(prev => ({ ...prev, bankName: e.target.value }))} placeholder="Bank name" />
      <Input label="Account name" id="payment-account-name" name="accountName" autoComplete="off" value={details.accountName ?? ''} onChange={e => setDetails(prev => ({ ...prev, accountName: e.target.value }))} placeholder="Account name" />
      <Input label="Account number" id="payment-account-number" name="accountNumber" inputMode="numeric" autoComplete="off" value={details.accountNumber ?? ''} onChange={e => setDetails(prev => ({ ...prev, accountNumber: e.target.value }))} placeholder="Account number" />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <Button variant="text" onClick={onClose}>Cancel</Button>
        <Button onClick={save} loading={saving} disabled={processing}>Save</Button>
      </div>
    </div>
  </Sheet>
}
