import { useMemo, useState } from 'react'
import { useData } from '../data/useData'
import { cancelOrder, markOrderDelivered, markOrderPacked, markOrderShipped } from '../data/repository'
import { formatMoney, formatSignedMoney } from '../domain/money'
import { actionLabel, canCancelOrder, dueStamp, formatAge, itemTotal, nextOrderAction, orderNumber, orderRealizedProfit, orderStatusLabel, orderTotal, orderUnits, paymentDueAt, type OrderAction } from '../domain/orders'
import type { Order, Product } from '../domain/types'
import { Button, ConfirmSheet } from '../components/ui'
import { OrderRail } from '../components/OrderRail'
import { ProductThumb } from '../components/ProductThumb'
import { Loading } from './common'

function OrderCard({ order, products, busy, onAction, onOpenDetail, onCancel, onResolve, history }: {
  order: Order
  products: Product[]
  busy: boolean
  onAction: (action: Exclude<OrderAction, null>) => void
  onOpenDetail: () => void
  onCancel: () => void
  onResolve: () => void
  history?: boolean
}) {
  const action = nextOrderAction(order)
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products])
  const buyer = [order.customer, order.platform, order.contact].filter(Boolean).join(' · ')
  const stamp = dueStamp(order)
  const issueLabel = order.status === 'delivered' ? 'Return / refund' : 'Handle issue'
  const showIssue = order.status === 'to-ship' || order.status === 'shipped' || order.status === 'delivered'
  return <li className={`order-card${history ? ' order-card--history' : ''}`}>
    <div className="order-head">
      <div className="order-head-text">
        <button type="button" className="order-number-btn" onClick={onOpenDetail} aria-label={`View order ${orderNumber(order.number)}`}>{orderNumber(order.number)}</button>
        <p className="caption">{history ? `Updated ${formatAge(order.updatedAt)}` : order.status === 'shipped' ? `Shipped ${formatAge(order.shippedAt ?? order.updatedAt)}` : `Waiting ${formatAge(order.createdAt)}`}</p>
      </div>
      {history && <span className={`order-status order-status--${order.status}`}>{orderStatusLabel(order)}</span>}
      {!history && stamp && <span className={`order-status ${stamp.startsWith('Overdue') ? 'order-status--overdue' : 'order-status--unpaid'}`}>{stamp}</span>}
    </div>
    {buyer && <p className="caption order-buyer">{buyer}</p>}
    {order.note && <p className="order-note">{order.note}</p>}
    <ul className="order-items">
      {order.items.map(item => <li key={item.productId} className="order-item">
        <ProductThumb product={byId.get(item.productId)} />
        <div className="order-item-info">
          <p className="order-item-title">{item.title}</p>
          <p className="caption">{item.qty} × {formatMoney(item.salePrice)}</p>
        </div>
        <span className="tabular order-item-total">{formatMoney(itemTotal(item))}</span>
      </li>)}
    </ul>
    <OrderRail order={order} />
    <div className="order-summary">
      <span className="caption">{orderUnits(order)} unit{orderUnits(order) === 1 ? '' : 's'} · profit {formatMoney(orderRealizedProfit(order))}</span>
      <strong className="tabular">{formatMoney(orderTotal(order))}</strong>
    </div>
    {order.refund && order.status === 'delivered' && <p className="caption order-tracking">Refunded {formatMoney(order.refund.amount)}{order.refund.method ? ` via ${order.refund.method}` : ''}</p>}
    {order.tracking && <p className="caption order-tracking">Tracking {order.tracking}</p>}
    {order.paymentProof && <button type="button" className="payment-proof-link" onClick={onOpenDetail} aria-label={`View payment proof for order ${orderNumber(order.number)}`}>
      <img className="payment-thumb" src={order.paymentProof} alt="" width={48} height={48} />
      <span className="caption">Payment proof · view</span>
    </button>}
    {(action || showIssue || (!history && canCancelOrder(order))) && <div className="order-actions">
      {action && <Button onClick={() => onAction(action)} disabled={busy}>{actionLabel(action)}</Button>}
      {showIssue && <Button variant="text" onClick={onResolve} disabled={busy}>{issueLabel}</Button>}
      {!history && canCancelOrder(order) && <Button variant="text" onClick={onCancel} disabled={busy}>Cancel order</Button>}
    </div>}
  </li>
}

export function ToShip({ notify, onOpenOrder, onUploadProof, onResolveOrder }: {
  notify: (m: string) => void
  onOpenOrder: (id: string) => void
  onUploadProof: (order: Order) => void
  onResolveOrder: (order: Order) => void
}) {
  const data = useData()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState<Order | null>(null)

  if (!data) return <Loading />
  const { products, orders } = data
  const now = Date.now()
  const needsAction = orders
    .filter(o => o.status === 'to-ship')
    .sort((a, b) => {
      const overdueA = paymentDueAt(a) < now && !a.paidAt ? 0 : 1
      const overdueB = paymentDueAt(b) < now && !b.paidAt ? 0 : 1
      return overdueA - overdueB || a.createdAt - b.createdAt
    })
  const inTransit = orders.filter(o => o.status === 'shipped').sort((a, b) => (a.shippedAt ?? a.updatedAt) - (b.shippedAt ?? b.updatedAt))
  const delivered = orders.filter(o => o.status === 'delivered')
  const cancelled = orders.filter(o => o.status === 'cancelled')
  const returnsLost = orders.filter(o => o.status === 'returned' || o.status === 'lost')
  const openCount = needsAction.length + inTransit.length
  const deliveredProfit = delivered.reduce((sum, o) => sum + orderRealizedProfit(o), 0)
  const refundedTotal = returnsLost.reduce((sum, o) => sum + (o.refund?.amount ?? 0), 0)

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

  function handleAction(order: Order, action: Exclude<OrderAction, null>) {
    if (action === 'payment') onUploadProof(order)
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
    onOpenDetail={() => onOpenOrder(order.id)}
    onCancel={() => setCancelling(order)}
    onResolve={() => onResolveOrder(order)}
  />

  return <div className="orders-page">
    <div className="page-head"><h1>To ship</h1><p className="caption">{openCount} open order{openCount === 1 ? '' : 's'}</p></div>

    <section className="orders-section">
      <div className="list-heading"><h2>Needs action · {needsAction.length}</h2></div>
      {needsAction.length ? <ul className="order-list">{needsAction.map(order => card(order))}</ul> : <p className="empty">No orders waiting. Sales start in Inventory.</p>}
    </section>

    {inTransit.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>In transit · {inTransit.length}</h2></div>
      <ul className="order-list">{inTransit.map(order => card(order))}</ul>
    </section>}

    {delivered.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>Delivered · {delivered.length}</h2><p className="caption">Realized profit {formatSignedMoney(deliveredProfit)}</p></div>
      <ul className="order-list">{delivered.map(order => card(order, true))}</ul>
    </section>}

    {returnsLost.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>Returns & losses · {returnsLost.length}</h2><p className="caption">Refunded {formatMoney(refundedTotal)}</p></div>
      <ul className="order-list">{returnsLost.map(order => card(order, true))}</ul>
    </section>}

    {cancelled.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>Cancelled · {cancelled.length}</h2><p className="caption">Stock restored · ₱0 realized</p></div>
      <ul className="order-list">{cancelled.map(order => card(order, true))}</ul>
    </section>}

    <ConfirmSheet open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel order" confirmLabel="Yes, cancel order" onConfirm={() => cancelling && void run(cancelling, () => cancelOrder(cancelling.id), `Order ${orderNumber(cancelling.number)} cancelled…`)} loading={!!cancelling && busyId === cancelling.id}>
      {cancelling && <>
        <p><strong>{orderNumber(cancelling.number)}</strong> · {orderUnits(cancelling)} unit{orderUnits(cancelling) === 1 ? '' : 's'} · {formatMoney(orderTotal(cancelling))}</p>
        <p className="caption">All items return to stock and the sale profit is removed. This cannot be undone.</p>
      </>}
    </ConfirmSheet>
  </div>
}
