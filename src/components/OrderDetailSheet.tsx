import { useEffect, useMemo, useState } from 'react'
import { extendPaymentDue, getPaymentDetails, updateOrderDetails } from '../data/repository'
import { formatDate, formatMoney, formatSignedMoney } from '../domain/money'
import { dueStamp, formatAge, orderNumber, orderRealizedProfit, orderStatusLabel, orderTotal, orderUnits } from '../domain/orders'
import { withFeedback } from '../lib/feedback'
import type { Order, PaymentDetails, Product } from '../domain/types'
import { Button, Field, Sheet } from './ui'
import { OrderRail } from './OrderRail'
import { ProductThumb } from './ProductThumb'

export function OrderDetailSheet({ order, products, onClose, notify, onUploadProof, onResolve }: {
  order: Order | null
  products: Product[]
  onClose: () => void
  notify: (m: string) => void
  onUploadProof: (order: Order) => void
  onResolve: (order: Order) => void
}) {
  const [details, setDetails] = useState<PaymentDetails>({})
  const [customer, setCustomer] = useState('')
  const [platform, setPlatform] = useState('')
  const [contact, setContact] = useState('')
  const [note, setNote] = useState('')
  const [tracking, setTracking] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!order) return
    setCustomer(order.customer ?? '')
    setPlatform(order.platform ?? '')
    setContact(order.contact ?? '')
    setNote(order.note ?? '')
    setTracking(order.tracking ?? '')
    setSaving(false)
    void getPaymentDetails().then(value => setDetails(value ?? {})).catch(() => setDetails({}))
  }, [order?.id, order?.updatedAt])

  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products])

  if (!order) return null
  const hasDetails = !!(details.qr || details.bankName || details.accountName || details.accountNumber)
  const message = [
    details.bankName && `Bank: ${details.bankName}`,
    details.accountName && `Account name: ${details.accountName}`,
    details.accountNumber && `Account number: ${details.accountNumber}`,
  ].filter(Boolean).join('\n')
  const stamp = dueStamp(order)
  const dirty = customer !== (order.customer ?? '') || platform !== (order.platform ?? '') || contact !== (order.contact ?? '')
    || note !== (order.note ?? '') || tracking !== (order.tracking ?? '')
  const showIssue = order.status === 'to-ship' || order.status === 'shipped' || order.status === 'delivered'

  async function copyDetails() {
    if (!message) return
    try {
      await navigator.clipboard.writeText(message)
      notify('Payment details copied…')
    } catch {
      notify('Could not copy. Select the text manually.')
    }
  }

  async function saveDetails() {
    setSaving(true)
    try {
      await withFeedback(() => updateOrderDetails(order!.id, { customer, platform, contact, note, tracking }))
      notify('Order updated…')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update order.')
    } finally {
      setSaving(false)
    }
  }

  async function extend() {
    try {
      await withFeedback(() => extendPaymentDue(order!.id))
      notify('Payment due extended…')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not extend payment due.')
    }
  }

  return <Sheet open onClose={onClose} title={`Order ${orderNumber(order.number)}`} meta={orderStatusLabel(order)}>
    <div className="form">
      <OrderRail order={order} />
      <p className="caption">Created {formatAge(order.createdAt) === 'just now' ? 'just now' : `${formatAge(order.createdAt)} ago`} · Updated {formatAge(order.updatedAt) === 'just now' ? 'just now' : `${formatAge(order.updatedAt)} ago`}</p>

      <section className="settings-block detail-section">
        <h3>Buyer</h3>
        <div className="form-grid">
          <Field label="Handle" htmlFor="ticket-customer">
            <input id="ticket-customer" className="control" autoComplete="off" value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Handle" />
          </Field>
          <Field label="Platform" htmlFor="ticket-platform">
            <input id="ticket-platform" className="control" autoComplete="off" value={platform} onChange={e => setPlatform(e.target.value)} placeholder="Platform" />
          </Field>
        </div>
        <Field label="Contact" htmlFor="ticket-contact">
          <input id="ticket-contact" className="control" type="tel" inputMode="tel" autoComplete="off" value={contact} onChange={e => setContact(e.target.value)} placeholder="Contact" />
        </Field>
        <Field label="Note" htmlFor="ticket-note">
          <textarea id="ticket-note" className="control" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Note" />
        </Field>
      </section>

      <section className="settings-block detail-section">
        <h3>Items</h3>
        <ul className="order-items">
          {order.items.map(item => <li key={item.productId} className="order-item">
            <ProductThumb product={byId.get(item.productId)} />
            <div className="order-item-info">
              <p className="order-item-title">{item.title}</p>
              <p className="caption">{item.qty} × {formatMoney(item.salePrice)}</p>
            </div>
            <span className="tabular order-item-total">{formatMoney(item.qty * item.salePrice)}</span>
          </li>)}
        </ul>
        <div className="order-summary">
          <span className="caption">{orderUnits(order)} unit{orderUnits(order) === 1 ? '' : 's'}</span>
          <strong className="tabular">{formatMoney(orderTotal(order))}</strong>
        </div>
        {(order.refund || order.returns || order.status === 'cancelled') && <div className="order-summary">
          <span className="caption">Realized profit</span>
          <strong className="tabular">{formatSignedMoney(orderRealizedProfit(order))}</strong>
        </div>}
      </section>

      <section className="settings-block detail-section">
        <h3>Payment</h3>
        <p className={order.paidAt ? 'paid-note' : 'caption'}>
          {order.paidAt ? `Paid · confirmed ${formatDate(order.paidAt)}` : stamp ?? 'Not paid yet'}
        </p>
        {order.paymentProof && <img className="payment-proof-img" src={order.paymentProof} alt="Saved payment proof" />}
        {!order.paidAt && order.status === 'to-ship' && <>
          <div className="settings-actions"><Button onClick={() => onUploadProof(order)}>Add payment</Button></div>
          <div className="settings-actions"><Button variant="text" onClick={() => void extend()}>Extend payment due</Button></div>
        </>}
        {order.refund && <>
          <p>Refunded {formatMoney(order.refund.amount)}{order.refund.method ? ` via ${order.refund.method}` : ''}{order.refund.refundedAt ? ` · ${formatDate(order.refund.refundedAt)}` : ''}</p>
          {order.refund.proof && <img className="payment-proof-img" src={order.refund.proof} alt="Refund proof" />}
        </>}
      </section>

      {(order.resolution || order.returns) && <section className="settings-block detail-section">
        <h3>Resolution</h3>
        {order.resolution && <p className="caption">{order.resolution.reason}{order.resolution.note ? ` · ${order.resolution.note}` : ''}</p>}
        {order.returns && <dl className="detail-list">
          {order.items.map(item => {
            const outcome = order.returns?.find(r => r.productId === item.productId)
            if (!outcome) return null
            const parts = [
              outcome.restockedQty > 0 ? `${outcome.restockedQty} restocked` : '',
              outcome.writtenOffQty > 0 ? `${outcome.writtenOffQty} written off` : '',
              outcome.lostQty > 0 ? `${outcome.lostQty} lost` : '',
              outcome.keptQty > 0 ? `${outcome.keptQty} kept` : '',
            ].filter(Boolean).join(' · ')
            return <div key={item.productId} className="detail-row"><dt>{item.title}</dt><dd>{parts || '—'}</dd></div>
          })}
        </dl>}
      </section>}

      <section className="settings-block detail-section">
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

      <section className="settings-block detail-section">
        <h3>Fulfillment</h3>
        <dl className="detail-list">
          <div className="detail-row"><dt>Created</dt><dd>{formatDate(order.createdAt)}</dd></div>
          {order.packedAt && <div className="detail-row"><dt>Packed</dt><dd>{formatDate(order.packedAt)}</dd></div>}
          {order.shippedAt && <div className="detail-row"><dt>Shipped</dt><dd>{formatDate(order.shippedAt)}</dd></div>}
          {order.deliveredAt && <div className="detail-row"><dt>Delivered</dt><dd>{formatDate(order.deliveredAt)}</dd></div>}
          {order.cancelledAt && <div className="detail-row"><dt>Cancelled</dt><dd>{formatDate(order.cancelledAt)}</dd></div>}
        </dl>
        <Field label="Tracking" htmlFor="ticket-tracking">
          <input id="ticket-tracking" className="control" autoComplete="off" value={tracking} onChange={e => setTracking(e.target.value)} placeholder="Tracking" />
        </Field>
      </section>

      {dirty && <div className="form-actions"><Button onClick={() => void saveDetails()} loading={saving}>Save changes</Button></div>}
      <div className="form-actions">
        {showIssue && <Button variant="text" onClick={() => onResolve(order)}>{order.status === 'delivered' ? 'Return / refund' : 'Handle issue'}</Button>}
        <Button onClick={onClose}>Close</Button>
      </div>
    </div>
  </Sheet>
}
