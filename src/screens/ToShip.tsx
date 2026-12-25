import { useMemo, useRef, useState } from 'react'
import { useData } from '../data/useData'
import { cancelOrder, markOrderDelivered, markOrderPacked, markOrderShipped } from '../data/repository'
import { formatMoney } from '../domain/money'
import { readProofImage } from '../domain/photo'
import { actionLabel, canCancelOrder, formatAge, itemTotal, nextOrderAction, orderNumber, orderProfit, orderStatusLabel, orderTotal, orderUnits, type OrderAction } from '../domain/orders'
import type { Order, Product } from '../domain/types'
import { Button, ConfirmSheet } from '../components/ui'
import { OrderDetailSheet } from '../components/OrderDetailSheet'
import { OrderRail } from '../components/OrderRail'
import { PaymentProofSheet } from '../components/PaymentProofSheet'
import { ProductThumb } from '../components/ProductThumb'
import { Loading } from './common'

function OrderCard({ order, products, busy, onAction, onOpenDetail, onCancel, history }: {
  order: Order
  products: Product[]
  busy: boolean
  onAction: (action: Exclude<OrderAction, null>) => void
  onOpenDetail: () => void
  onCancel: () => void
  history?: boolean
}) {
  const action = nextOrderAction(order)
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products])
  const buyer = [order.customer, order.platform, order.contact].filter(Boolean).join(' · ')
  return <li className={`order-card${history ? ' order-card--history' : ''}`}>
    <div className="order-head">
      <div className="order-head-text">
        <button type="button" className="order-number-btn" onClick={onOpenDetail} aria-label={`View order ${orderNumber(order.number)}`}>{orderNumber(order.number)}</button>
        <p className="caption">{history ? `Updated ${formatAge(order.updatedAt)}` : order.status === 'shipped' ? `Shipped ${formatAge(order.shippedAt ?? order.updatedAt)}` : `Waiting ${formatAge(order.createdAt)}`}</p>
      </div>
      {history && <span className={`order-status order-status--${order.status}`}>{orderStatusLabel(order)}</span>}
      {!history && !order.paidAt && <span className="order-status order-status--unpaid">Unpaid</span>}
    </div>
    {buyer && <p className="caption order-buyer">{buyer}</p>}
    {order.note && <p className="order-note">{order.note}</p>}
    {!history && <ul className="order-items">
      {order.items.map(item => <li key={item.productId} className="order-item">
        <ProductThumb product={byId.get(item.productId)} />
        <div className="order-item-info">
          <p className="order-item-title">{item.title}</p>
          <p className="caption">{item.qty} × {formatMoney(item.salePrice)}</p>
        </div>
        <span className="tabular order-item-total">{formatMoney(itemTotal(item))}</span>
      </li>)}
    </ul>}
    {!history && <OrderRail order={order} />}
    <div className="order-summary">
      <span className="caption">{orderUnits(order)} unit{orderUnits(order) === 1 ? '' : 's'} · profit {formatMoney(orderProfit(order))}</span>
      <strong className="tabular">{formatMoney(orderTotal(order))}</strong>
    </div>
    {order.tracking && <p className="caption order-tracking">Tracking {order.tracking}</p>}
    {order.paymentProof && <button type="button" className="payment-proof-link" onClick={onOpenDetail} aria-label={`View payment proof for order ${orderNumber(order.number)}`}>
      <img className="payment-thumb" src={order.paymentProof} alt="" width={48} height={48} />
      <span className="caption">Payment proof · view</span>
    </button>}
    {(action || (!history && canCancelOrder(order))) && <div className="order-actions">
      {action && <Button onClick={() => onAction(action)} disabled={busy}>{actionLabel(action)}</Button>}
      {!history && canCancelOrder(order) && <Button variant="text" onClick={onCancel} disabled={busy}>Cancel order</Button>}
    </div>}
  </li>
}

export function ToShip({ notify }: { notify: (m: string) => void }) {
  const data = useData()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Order | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [paying, setPaying] = useState<Order | null>(null)
  const [pickedProof, setPickedProof] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetRef = useRef<Order | null>(null)

  if (!data) return <Loading />
  const { products, orders } = data
  const needsAction = orders.filter(o => o.status === 'to-ship')
  const inTransit = orders.filter(o => o.status === 'shipped')
  const history = orders.filter(o => o.status === 'delivered' || o.status === 'cancelled')
  const openCount = needsAction.length + inTransit.length
  const detailOrder = detailId ? orders.find(o => o.id === detailId) ?? null : null

  async function run(order: Order, work: () => Promise<void>, message: string) {
    setBusyId(order.id)
    try {
      await work()
      notify(message)
      setCancelling(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update order.')
    } finally {
      setBusyId(null)
    }
  }

  function triggerUpload(order: Order) {
    setDetailId(null)
    setPaying(null)
    uploadTargetRef.current = order
    fileInputRef.current?.click()
  }

  async function onProofPicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const target = uploadTargetRef.current
    e.target.value = ''
    if (!file || !target) return
    try {
      setPickedProof(await readProofImage(file))
      setPaying(target)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load image.')
    }
  }

  function handleAction(order: Order, action: Exclude<OrderAction, null>) {
    if (action === 'payment') triggerUpload(order)
    else if (action === 'pack') void run(order, () => markOrderPacked(order.id), `Order ${orderNumber(order.number)} packed…`)
    else if (action === 'ship') void run(order, () => markOrderShipped(order.id), `Order ${orderNumber(order.number)} shipped…`)
    else void run(order, () => markOrderDelivered(order.id), `Order ${orderNumber(order.number)} delivered…`)
  }

  const card = (order: Order, isHistory = false) => <OrderCard
    key={order.id}
    order={order}
    products={products}
    busy={busyId === order.id}
    history={isHistory}
    onAction={action => handleAction(order, action)}
    onOpenDetail={() => setDetailId(order.id)}
    onCancel={() => setCancelling(order)}
  />

  return <div className="orders-page">
    <div className="page-head"><h1>To ship</h1><p className="caption">{openCount} open order{openCount === 1 ? '' : 's'}</p></div>

    <input
      ref={fileInputRef}
      className="sr-only"
      type="file"
      accept="image/*"
      tabIndex={-1}
      aria-label="Payment proof upload"
      onChange={e => void onProofPicked(e)}
    />

    <section className="orders-section">
      <div className="list-heading"><h2>Needs action · {needsAction.length}</h2></div>
      {needsAction.length ? <ul className="order-list">{needsAction.map(order => card(order))}</ul> : <p className="empty">No orders waiting. Sales start in Inventory.</p>}
    </section>

    {inTransit.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>In transit · {inTransit.length}</h2></div>
      <ul className="order-list">{inTransit.map(order => card(order))}</ul>
    </section>}

    {history.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>History · {history.length}</h2></div>
      <ul className="order-list">{history.map(order => card(order, true))}</ul>
    </section>}

    <OrderDetailSheet
      order={detailOrder}
      products={products}
      onClose={() => setDetailId(null)}
      notify={notify}
      onUploadProof={order => triggerUpload(order)}
    />

    <PaymentProofSheet
      order={paying}
      proof={pickedProof}
      onClose={() => setPaying(null)}
      notify={notify}
      onRetake={() => { if (paying) triggerUpload(paying) }}
    />

    <ConfirmSheet open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel order" confirmLabel="Yes, cancel order" onConfirm={() => cancelling && void run(cancelling, () => cancelOrder(cancelling.id), `Order ${orderNumber(cancelling.number)} cancelled…`)} loading={!!cancelling && busyId === cancelling.id}>
      {cancelling && <>
        <p><strong>{orderNumber(cancelling.number)}</strong> · {orderUnits(cancelling)} unit{orderUnits(cancelling) === 1 ? '' : 's'} · {formatMoney(orderTotal(cancelling))}</p>
        <p className="caption">All items return to stock and the sale profit is removed. This cannot be undone.</p>
      </>}
    </ConfirmSheet>
  </div>
}
