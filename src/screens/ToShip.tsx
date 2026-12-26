import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../data/useData'
import { markOrderDelivered, markOrderPacked, markOrderShipped } from '../data/repository'
import { formatDate, formatMoney } from '../domain/money'
import { coverImage } from '../domain/inventory'
import { actionAriaLabel, actionLabel, dueStamp, formatAge, isPaymentDone, nextOrderAction, orderNumber, orderStatusLabel, orderTotal, orderUnits, paymentDueAt, type OrderAction } from '../domain/orders'
import type { Order, OrderStatus, Product } from '../domain/types'
import { Button } from '../components/ui'
import { ImageLightbox } from '../components/ImageLightbox'
import { ImagePreview } from '../components/ImagePreview'
import { PhotoPlaceholder } from '../components/ProductThumb'
import { withFeedback } from '../lib/feedback'
import { Loading } from './common'

type OrderTab = 'needs' | 'transit' | 'delivered' | 'returns' | 'cancelled'

const TABS: { value: OrderTab; label: string }[] = [
  { value: 'needs', label: 'Needs action' },
  { value: 'transit', label: 'In transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'returns', label: 'Returns & losses' },
  { value: 'cancelled', label: 'Cancelled' },
]

function stampText(order: Order): string | null {
  if (order.status === 'delivered' || order.status === 'cancelled' || order.status === 'returned' || order.status === 'lost') {
    return orderStatusLabel(order)
  }
  if (order.status === 'shipped') return 'Shipped'
  const due = dueStamp(order)
  if (due) return due
  return order.packedAt ? 'Packed' : 'Paid'
}

function tabForOrderStatus(status: OrderStatus): OrderTab {
  if (status === 'shipped') return 'transit'
  if (status === 'delivered') return 'delivered'
  if (status === 'cancelled') return 'cancelled'
  if (status === 'returned' || status === 'lost') return 'returns'
  return 'needs'
}

function matchesQuery(order: Order, query: string): boolean {
  const q = query.trim().toLocaleLowerCase()
  if (!q) return true
  const haystack = [
    orderNumber(order.number),
    String(order.number),
    order.customer ?? '',
    order.platform ?? '',
    order.contact ?? '',
    order.tracking ?? '',
    ...order.items.map(i => i.title),
  ].join(' ').toLocaleLowerCase()
  return q.split(/\s+/).every(part => haystack.includes(part))
}

function OrderRow({ order, products, busy, expanded, onAction, onPreviewProof, onPreviewProduct, onResolve, onToggle }: {
  order: Order
  products: Product[]
  busy: boolean
  expanded: boolean
  onAction: (action: Exclude<OrderAction, null>) => void
  onPreviewProof: (src: string, title: string) => void
  onPreviewProduct: (product: Product) => void
  onResolve: () => void
  onToggle: () => void
}) {
  const action = nextOrderAction(order)
  const byId = useMemo(() => new Map(products.map(p => [p.id, p])), [products])
  const buyer = [order.customer, order.platform, order.contact].filter(Boolean).join(' · ')
  const stamp = stampText(order)
  const overdue = stamp?.startsWith('Overdue') ?? false
  const issueLabel = order.status === 'delivered' ? 'Return / refund' : 'Handle issue'
  const showIssue = order.status === 'to-ship' || order.status === 'shipped' || order.status === 'delivered'
  const age = order.status === 'shipped'
    ? `Shipped ${formatAge(order.shippedAt ?? order.updatedAt)} ago`
    : order.status === 'to-ship'
      ? `Open ${formatAge(order.createdAt)}`
      : `Updated ${formatAge(order.updatedAt)} ago`
  const primary = order.items[0]?.title ?? 'Order'
  const more = order.items.length - 1
  const panelId = `order-panel-${order.id}`
  return <li className={`order-row-wrap${overdue ? ' is-overdue' : ''}`}>
    <div className="order-row">
      <div className="order-row-main">
        <div className="order-row-top">
          <span className="order-number">{orderNumber(order.number)}</span>
          {stamp && <span className={`order-status order-status--${order.status}${overdue ? ' order-status--overdue' : stamp.startsWith('Unpaid') ? ' order-status--unpaid' : ''}`}>{stamp}</span>}
        </div>
        <p className="caption">{age}</p>
      </div>
      <div className="order-row-buyer">
        <p className="order-primary truncate">{primary}{more > 0 ? <span className="caption"> +{more} more</span> : ''}</p>
        <p className="caption truncate">{buyer || 'No buyer details'} · {orderUnits(order)} item{orderUnits(order) === 1 ? '' : 's'}</p>
      </div>
      <div className="order-row-total">
        <strong>{formatMoney(orderTotal(order))}</strong>
      </div>
      <div className="order-row-actions">
        {action && <Button className="btn--order-action" onClick={() => onAction(action)} disabled={busy} aria-label={actionAriaLabel(action, order.number)}>{actionLabel(action)}</Button>}
        {showIssue && <Button variant="text" onClick={onResolve} disabled={busy}>{issueLabel}</Button>}
        <button type="button" className="order-expand-btn" onClick={onToggle} aria-expanded={expanded} aria-controls={panelId} aria-label={`${expanded ? 'Hide' : 'Show'} details for order ${orderNumber(order.number)}`}>
          <svg className={`chevron order-expand-icon${expanded ? ' is-open' : ''}`} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
        </button>
      </div>
    </div>
    <div className={`order-details-anim${expanded ? ' is-open' : ''}`}>
      <div id={panelId} className="order-details-panel" aria-hidden={!expanded}>
        <div className="order-details-grid">
          <section className="order-details-block">
            <h3>Items</h3>
            <ul className="order-items">
              {order.items.map(item => {
                const p = byId.get(item.productId)
                const thumb = p ? coverImage(p) : undefined
                return <li key={item.productId} className="order-item">
                  {thumb
                    ? <button type="button" className="order-item-thumb-btn" onClick={() => onPreviewProduct(p!)} aria-label={`Preview photo of ${item.title}`}><img src={thumb} alt="" width={40} height={40} loading="lazy" decoding="async" /></button>
                    : <span className="order-item-thumb-btn" aria-hidden="true"><PhotoPlaceholder /></span>}
                  <div className="order-item-info">
                    <p className="order-item-title">{item.title}</p>
                    <p className="caption">{item.qty} × {formatMoney(item.salePrice)}</p>
                  </div>
                  <span className="tabular order-item-total">{formatMoney(item.qty * item.salePrice)}</span>
                </li>
              })}
            </ul>
          </section>
          <section className="order-details-block">
            <h3>Details</h3>
            <dl className="detail-list">
              <div className="detail-row"><dt>Buyer</dt><dd>{order.customer || '—'}</dd></div>
              <div className="detail-row"><dt>Platform</dt><dd>{order.platform || '—'}</dd></div>
              <div className="detail-row"><dt>Contact</dt><dd>{order.contact || '—'}</dd></div>
              <div className="detail-row"><dt>Payment</dt><dd>{isPaymentDone(order) ? `Paid${order.paidAt ? ` · ${formatDate(order.paidAt)}` : ''}` : (dueStamp(order) ?? 'Unpaid')}</dd></div>
              <div className="detail-row"><dt>Tracking</dt><dd>{order.tracking || '—'}</dd></div>
              <div className="detail-row"><dt>Proof of payment</dt><dd>
                {order.paymentProof
                  ? <button type="button" className="order-proof-thumb order-proof-thumb--lg" onClick={() => onPreviewProof(order.paymentProof!, `Payment proof · ${orderNumber(order.number)}`)} aria-label={`Preview payment proof for order ${orderNumber(order.number)}`}><img src={order.paymentProof} alt="Payment proof" width={56} height={56} /></button>
                  : '—'}
              </dd></div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  </li>
}

export function ToShip({ notify, onUploadProof, onResolveOrder, focusOrderId = null }: {
  notify: (m: string) => void
  onUploadProof: (order: Order) => void
  onResolveOrder: (order: Order) => void
  focusOrderId?: string | null
}) {
  const data = useData()
  const [tab, setTab] = useState<OrderTab>('needs')
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null)
  const [previewProof, setPreviewProof] = useState<{ src: string; title: string } | null>(null)
  const consumedFocus = useRef<string | null>(null)

  useEffect(() => {
    if (!focusOrderId || !data || consumedFocus.current === focusOrderId) return
    consumedFocus.current = focusOrderId
    const order = data.orders.find(o => o.id === focusOrderId)
    if (!order) return
    setExpandedId(order.id)
    setTab(tabForOrderStatus(order.status))
  }, [focusOrderId, data])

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
  const returnsLost = orders.filter(o => o.status === 'returned' || o.status === 'lost')
  const cancelled = orders.filter(o => o.status === 'cancelled')
  const openCount = needsAction.length + inTransit.length
  const overdueCount = needsAction.filter(o => !o.paidAt && paymentDueAt(o) < now).length

  const byTab: Record<OrderTab, Order[]> = {
    needs: needsAction,
    transit: inTransit,
    delivered,
    returns: returnsLost,
    cancelled,
  }
  const visible = byTab[tab].filter(o => matchesQuery(o, query))
  const refundedTotal = returnsLost.reduce((sum, o) => sum + (o.refund?.amount ?? 0), 0)
  const caption = tab === 'needs'
    ? overdueCount > 0 ? `${overdueCount} overdue — oldest first` : 'Oldest first'
    : tab === 'transit' ? 'Awaiting delivery confirmation'
    : tab === 'delivered' ? 'All delivered orders'
    : tab === 'returns' ? `Refunded ${formatMoney(refundedTotal)}`
    : 'Stock restored · ₱0 realized'

  async function run(order: Order, work: () => Promise<void>, message: string) {
    setBusyId(order.id)
    try {
      await withFeedback(work)
      notify(message)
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

  return <div className="orders-page">
    <div className="page-head"><h1>To ship</h1><p className="caption">{openCount} open order{openCount === 1 ? '' : 's'}</p></div>

    <div className="orders-toolbar">
      <div className="field">
        <label htmlFor="orders-search">Search</label>
        <input id="orders-search" name="q" className="control" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search" />
      </div>
      <div className="choice order-tabs" role="group" aria-label="Order category">
        {TABS.map(t => <button
          key={t.value}
          type="button"
          aria-pressed={tab === t.value}
          className={tab === t.value ? 'is-active' : ''}
          onClick={() => setTab(t.value)}
        >
          {t.label}<span className="order-tab-count">{byTab[t.value].length}</span>
        </button>)}
      </div>
      <p className="caption" aria-live="polite">{caption}{query.trim() ? ` · ${visible.length} matching` : ''}</p>
    </div>

    {visible.length > 0 ? <ul className="order-ledger">
      {visible.map(order => <OrderRow
        key={order.id}
        order={order}
        products={products}
        busy={busyId === order.id}
        expanded={expandedId === order.id}
        onAction={action => handleAction(order, action)}
        onPreviewProof={(src, title) => setPreviewProof({ src, title })}
        onPreviewProduct={setPreviewProduct}
        onResolve={() => onResolveOrder(order)}
        onToggle={() => setExpandedId(id => id === order.id ? null : order.id)}
      />)}
    </ul> : <div className="inventory-empty">
      <p className="empty">{query.trim() ? 'No matching orders.' : 'No orders in this category.'}</p>
      {query.trim() && <Button variant="text" onClick={() => setQuery('')}>Clear search</Button>}
    </div>}
    <ImagePreview product={previewProduct} onClose={() => setPreviewProduct(null)} />
    <ImageLightbox src={previewProof?.src ?? null} title={previewProof?.title ?? 'Payment proof'} onClose={() => setPreviewProof(null)} />
  </div>
}
