import { useEffect, useMemo, useState } from 'react'
import { getPaymentDetails } from '../data/repository'
import { formatDate, formatMoney } from '../domain/money'
import { formatAge, orderNumber, orderProfit, orderStatusLabel, orderTotal, orderUnits } from '../domain/orders'
import type { Order, PaymentDetails, Product } from '../domain/types'
import { Button, Sheet } from './ui'
import { OrderRail } from './OrderRail'
import { ProductThumb } from './ProductThumb'

function DetailRow({ label, value, tabular }: { label: string; value?: string; tabular?: boolean }) {
  return <div className="detail-row">
    <dt>{label}</dt>
    <dd className={tabular ? 'tabular' : undefined}>{value || <span className="caption">Not provided</span>}</dd>
  </div>
}

export function OrderDetailSheet({ order, products, onClose, notify, onUploadProof }: {
  order: Order | null
  products: Product[]
  onClose: () => void
  notify: (m: string) => void
  onUploadProof: (order: Order) => void
}) {
  const [details, setDetails] = useState<PaymentDetails>({})

  useEffect(() => {
    if (!order) return
    void getPaymentDetails().then(value => setDetails(value ?? {})).catch(() => setDetails({}))
  }, [order?.id])

  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products])

  if (!order) return null
  const hasDetails = !!(details.qr || details.bankName || details.accountName || details.accountNumber)
  const message = [
    details.bankName && `Bank: ${details.bankName}`,
    details.accountName && `Account name: ${details.accountName}`,
    details.accountNumber && `Account number: ${details.accountNumber}`,
  ].filter(Boolean).join('\n')

  async function copyDetails() {
    if (!message) return
    try {
      await navigator.clipboard.writeText(message)
      notify('Payment details copied…')
    } catch {
      notify('Could not copy. Select the text manually.')
    }
  }

  return <Sheet open onClose={onClose} title={`Order ${orderNumber(order.number)}`} meta={orderStatusLabel(order)}>
    <div className="form">
      <OrderRail order={order} />
      <p className="caption">Created {formatAge(order.createdAt) === 'just now' ? 'just now' : `${formatAge(order.createdAt)} ago`} · Updated {formatAge(order.updatedAt) === 'just now' ? 'just now' : `${formatAge(order.updatedAt)} ago`}</p>

      <section className="settings-block detail-section">
        <h3>Buyer</h3>
        <dl className="detail-list">
          <DetailRow label="Handle" value={order.customer} />
          <DetailRow label="Platform" value={order.platform} />
          <DetailRow label="Contact" value={order.contact} tabular />
          <DetailRow label="Note" value={order.note} />
        </dl>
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
          <span className="caption">{orderUnits(order)} unit{orderUnits(order) === 1 ? '' : 's'} · profit {formatMoney(orderProfit(order))}</span>
          <strong className="tabular">{formatMoney(orderTotal(order))}</strong>
        </div>
      </section>

      <section className="settings-block detail-section">
        <h3>Payment</h3>
        <p className={order.paidAt ? 'paid-note' : 'caption'}>
          {order.paidAt ? `Paid · confirmed ${formatDate(order.paidAt)}` : 'Not paid yet'}
        </p>
        {order.paymentProof && <img className="payment-proof-img" src={order.paymentProof} alt="Saved payment proof" />}
        {!order.paidAt && order.status === 'to-ship' &&
          <div className="settings-actions"><Button onClick={() => onUploadProof(order)}>Add payment proof</Button></div>}
      </section>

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
          <DetailRow label="Created" value={formatDate(order.createdAt)} />
          {order.packedAt && <DetailRow label="Packed" value={formatDate(order.packedAt)} />}
          {order.shippedAt && <DetailRow label="Shipped" value={formatDate(order.shippedAt)} />}
          {order.deliveredAt && <DetailRow label="Delivered" value={formatDate(order.deliveredAt)} />}
          {order.cancelledAt && <DetailRow label="Cancelled" value={formatDate(order.cancelledAt)} />}
          {order.tracking && <DetailRow label="Tracking" value={order.tracking} tabular />}
        </dl>
      </section>

      <div className="form-actions"><Button onClick={onClose}>Close</Button></div>
    </div>
  </Sheet>
}
