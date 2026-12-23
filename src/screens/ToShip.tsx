import { useMemo, useState } from 'react'
import { useData } from '../data/useData'
import { cancelOrder, markOrderDelivered, markOrderPacked, markOrderShipped } from '../data/repository'
import { coverImage } from '../domain/inventory'
import { formatMoney } from '../domain/money'
import { actionLabel, canCancelOrder, formatAge, itemTotal, nextOrderAction, orderNumber, orderProfit, orderStatusLabel, orderTotal, orderUnits, type OrderAction } from '../domain/orders'
import type { Order, Product } from '../domain/types'
import { Button, ConfirmSheet, Field, Sheet } from '../components/ui'
import { OrderRail } from '../components/OrderRail'
import { PaymentProofSheet } from '../components/PaymentProofSheet'
import { Loading } from './common'

function ItemThumb({ product }: { product?: Product }) {
  const thumb = product ? coverImage(product) : undefined
  return <div className="sell-thumb order-item-thumb" aria-hidden="true">
    {thumb ? <img src={thumb} alt="" width={48} height={48} /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><polyline points="21 16 15 10 5 19"/></svg>}
  </div>
}

function OrderCard({ order, products, busy, onAction, onPayment, onCancel, history }: {
  order: Order
  products: Product[]
  busy: boolean
  onAction: (action: Exclude<OrderAction, null>) => void
  onPayment: () => void
  onCancel: () => void
  history?: boolean
}) {
  const action = nextOrderAction(order)
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products])
  const buyer = [order.customer, order.platform, order.contact].filter(Boolean).join(' · ')
  return <li className={`order-card${history ? ' order-card--history' : ''}`}>
    <div className="order-head">
      <div className="order-head-text">
        <p className="order-number">{orderNumber(order.number)}</p>
        <p className="caption">{history ? `Updated ${formatAge(order.updatedAt)}` : order.status === 'shipped' ? `Shipped ${formatAge(order.shippedAt ?? order.updatedAt)}` : `Waiting ${formatAge(order.createdAt)}`}</p>
      </div>
      {history && <span className={`order-status order-status--${order.status}`}>{orderStatusLabel(order)}</span>}
      {!history && !order.paidAt && <span className="order-status order-status--unpaid">Unpaid</span>}
    </div>
    {buyer && <p className="caption order-buyer">{buyer}</p>}
    {order.note && <p className="order-note">{order.note}</p>}
    {!history && <ul className="order-items">
      {order.items.map(item => <li key={item.productId} className="order-item">
        <ItemThumb product={byId.get(item.productId)} />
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
    {order.paymentProof && <button type="button" className="payment-proof-link" onClick={onPayment}>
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
  const [paying, setPaying] = useState<Order | null>(null)
  const [cancelling, setCancelling] = useState<Order | null>(null)
  const [shipping, setShipping] = useState<Order | null>(null)
  const [tracking, setTracking] = useState('')

  if (!data) return <Loading />
  const { products, orders } = data
  const needsAction = orders.filter(o => o.status === 'to-ship')
  const inTransit = orders.filter(o => o.status === 'shipped')
  const history = orders.filter(o => o.status === 'delivered' || o.status === 'cancelled')
  const openCount = needsAction.length + inTransit.length

  async function run(order: Order, work: () => Promise<void>, message: string) {
    setBusyId(order.id)
    try {
      await work()
      notify(message)
      setCancelling(null)
      setShipping(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update order.')
    } finally {
      setBusyId(null)
    }
  }

  function openShip(order: Order) {
    setShipping(order)
    setTracking(order.tracking ?? '')
  }

  function handleAction(order: Order, action: Exclude<OrderAction, null>) {
    if (action === 'payment') setPaying(order)
    else if (action === 'pack') void run(order, () => markOrderPacked(order.id), `Order ${orderNumber(order.number)} packed…`)
    else if (action === 'ship') openShip(order)
    else void run(order, () => markOrderDelivered(order.id), `Order ${orderNumber(order.number)} delivered…`)
  }

  async function confirmShip(e: React.FormEvent) {
    e.preventDefault()
    if (!shipping) return
    await run(shipping, () => markOrderShipped(shipping.id, tracking), `Order ${orderNumber(shipping.number)} shipped…`)
  }

  const card = (order: Order, isHistory = false) => <OrderCard
    key={order.id}
    order={order}
    products={products}
    busy={busyId === order.id}
    history={isHistory}
    onAction={action => handleAction(order, action)}
    onPayment={() => setPaying(order)}
    onCancel={() => setCancelling(order)}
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

    {history.length > 0 && <section className="orders-section">
      <div className="list-heading"><h2>History · {history.length}</h2></div>
      <ul className="order-list">{history.map(order => card(order, true))}</ul>
    </section>}

    <PaymentProofSheet order={paying} onClose={() => setPaying(null)} notify={notify} />

    <ConfirmSheet open={!!cancelling} onClose={() => setCancelling(null)} title="Cancel order" confirmLabel="Yes, cancel order" onConfirm={() => cancelling && void run(cancelling, () => cancelOrder(cancelling.id), `Order ${orderNumber(cancelling.number)} cancelled…`)} loading={!!cancelling && busyId === cancelling.id}>
      {cancelling && <>
        <p><strong>{orderNumber(cancelling.number)}</strong> · {orderUnits(cancelling)} unit{orderUnits(cancelling) === 1 ? '' : 's'} · {formatMoney(orderTotal(cancelling))}</p>
        <p className="caption">All items return to stock and the sale profit is removed. This cannot be undone.</p>
      </>}
    </ConfirmSheet>

    <Sheet open={!!shipping} onClose={() => setShipping(null)} title={`Ship ${shipping ? orderNumber(shipping.number) : 'order'}`}>
      <form className="form" onSubmit={e => void confirmShip(e)}>
        <Field label="Tracking number (optional)" htmlFor="order-tracking">
          <input id="order-tracking" className="control" autoComplete="off" value={tracking} onChange={e => setTracking(e.target.value)} placeholder="Courier tracking no." />
        </Field>
        <p className="caption">Marking it shipped locks the order: no more cancel or undo.</p>
        <div className="form-actions">
          <Button variant="text" onClick={() => setShipping(null)}>Cancel</Button>
          <Button type="submit" loading={!!shipping && busyId === shipping.id}>Mark shipped</Button>
        </div>
      </form>
    </Sheet>
  </div>
}
