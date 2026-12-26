import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../data/useData'
import { markOrderDelivered, markOrderPacked, markOrderShipped, updateOrderTracking } from '../data/repository'
import { formatDate, formatMoney } from '../domain/money'
import { coverImage } from '../domain/inventory'
import { actionAriaLabel, actionLabel, dueStamp, formatAge, isPaymentDone, nextOrderAction, orderNumber, orderRealizedProfit, orderStatusLabel, orderTotal, orderUnits, paymentDueAt, type OrderAction } from '../domain/orders'
import type { Order, OrderStatus, Product } from '../domain/types'
import { OrderRail } from '../components/OrderRail'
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

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return <button type="button" className="btn--text copy-btn" aria-label={`Copy ${text}`} onClick={async () => { await copyText(text); setCopied(true); setTimeout(() => setCopied(false), 1600) }}>{copied ? 'Copied' : 'Copy'}</button>
}

function orderOutcomeTotals(order: Order) {
  let kept = 0
  let restocked = 0
  let writtenOff = 0
  let lost = 0
  for (const item of order.items) {
    const outcome = order.returns?.find(r => r.productId === item.productId)
    if (outcome) {
      kept += outcome.keptQty
      restocked += outcome.restockedQty
      writtenOff += outcome.writtenOffQty
      lost += outcome.lostQty
    } else {
      kept += item.qty
    }
  }
  return { kept, restocked, writtenOff, lost }
}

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

function OrderRow({ order, products, busy, expanded, onAction, onPreviewProof, onPreviewProduct, onResolve, onToggle, onSaveTracking }: {
  order: Order
  products: Product[]
  busy: boolean
  expanded: boolean
  onAction: (action: Exclude<OrderAction, null>) => void
  onPreviewProof: (src: string, title: string) => void
  onPreviewProduct: (product: Product) => void
  onResolve: () => void
  onToggle: () => void
  onSaveTracking: (order: Order, tracking: string) => void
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
  const [trackingEdit, setTrackingEdit] = useState(false)
  const [trackingDraft, setTrackingDraft] = useState(order.tracking ?? '')
  const missing: string[] = []
  if (!order.contact) missing.push('No contact')
  if (order.status === 'shipped' && !order.tracking) missing.push('No tracking')
  if (isPaymentDone(order) && !order.paymentProof) missing.push('No proof')
  const outcome = (order.status === 'returned' || order.status === 'lost') ? orderOutcomeTotals(order) : null
  const panelId = `order-panel-${order.id}`
  return <li className={`order-row-wrap${overdue ? ' is-overdue' : ''}`}>
    <div className="order-row">
      <div className="order-row-main">
        <div className="order-row-top">
          <span className="order-number">{orderNumber(order.number)}</span>
          <CopyBtn text={orderNumber(order.number)} />
          {stamp && <span className={`order-status order-status--${order.status}${overdue ? ' order-status--overdue' : stamp.startsWith('Unpaid') ? ' order-status--unpaid' : ''}`}>{stamp}</span>}
        </div>
        <p className="caption">{age}</p>
        {missing.length > 0 && <p className="caption order-row-missing">{missing.join(' · ')}</p>}
      </div>
      <div className="order-row-buyer">
        <p className="order-primary truncate">{primary}{more > 0 ? <span className="caption"> +{more} more</span> : ''}</p>
        <p className="caption truncate">{buyer || 'No buyer details'} · {orderUnits(order)} item{orderUnits(order) === 1 ? '' : 's'}</p>
        {order.items.length > 1 && <p className="caption order-row-item-count">{order.items.length} items · {order.items.length} SKUs</p>}
        {order.items.length > 1 && (
          <p className="caption order-row-item-chips">
            {order.items.slice(0, 2).map(item => <span key={item.productId} className="order-item-chip"><span className="order-item-chip-qty">{item.qty} ×</span> {item.title}</span>)}
            {more > 0 ? <span className="caption"> +{more} more</span> : ''}
          </p>
        )}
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
            {expanded && <OrderRail order={order} />}
            <dl className="detail-list">
              <div className="detail-row"><dt>Buyer</dt><dd>{order.customer || '—'}</dd></div>
              <div className="detail-row"><dt>Platform</dt><dd>{order.platform || '—'}</dd></div>
              <div className="detail-row"><dt>Contact</dt><dd>{order.contact || '—'}{order.contact ? <CopyBtn text={order.contact} /> : null}</dd></div>
              <div className="detail-row"><dt>Payment</dt><dd>{isPaymentDone(order) ? `Paid${order.paidAt ? ` · ${formatDate(order.paidAt)}` : ''}` : (dueStamp(order) ?? 'Unpaid')}</dd></div>
              <div className="detail-row"><dt>Tracking</dt><dd>
                {trackingEdit ? (
                  <span className="tracking-edit">
                    <input className="control" value={trackingDraft} onChange={e => setTrackingDraft(e.target.value)} aria-label={`Tracking for order ${orderNumber(order.number)}`} />
                    <span className="tracking-edit-actions">
                      <Button variant="text" onClick={() => { onSaveTracking(order, trackingDraft); setTrackingEdit(false) }}>Save</Button>
                      <Button variant="text" onClick={() => { setTrackingEdit(false); setTrackingDraft(order.tracking ?? '') }}>Cancel</Button>
                    </span>
                  </span>
                ) : (
                  <>
                    {order.tracking || '—'}
                    {!order.tracking && <button type="button" className="btn--text" onClick={() => { setTrackingEdit(true); setTrackingDraft('') }}>Add tracking</button>}
                    {order.tracking && <CopyBtn text={order.tracking} />}
                  </>
                )}
              </dd></div>
              <div className="detail-row"><dt>Proof of payment</dt><dd>
                {order.paymentProof
                  ? <button type="button" className="order-proof-thumb order-proof-thumb--lg" onClick={() => onPreviewProof(order.paymentProof!, `Payment proof · ${orderNumber(order.number)}`)} aria-label={`Preview payment proof for order ${orderNumber(order.number)}`}><img src={order.paymentProof} alt="Payment proof" width={56} height={56} /></button>
                  : '—'}
              </dd></div>
              <div className="detail-row"><dt>Created</dt><dd>{formatDate(order.createdAt)}</dd></div>
              {order.packedAt ? <div className="detail-row"><dt>Packed</dt><dd>{formatDate(order.packedAt)}</dd></div> : null}
              {order.shippedAt ? <div className="detail-row"><dt>Shipped</dt><dd>{formatDate(order.shippedAt)}</dd></div> : null}
              {order.deliveredAt ? <div className="detail-row"><dt>Delivered</dt><dd>{formatDate(order.deliveredAt)}</dd></div> : null}
              {order.cancelledAt ? <div className="detail-row"><dt>Cancelled</dt><dd>{formatDate(order.cancelledAt)}</dd></div> : null}
              {order.status === 'to-ship' && !isPaymentDone(order) && order.paymentDueAt ? <div className="detail-row"><dt>Payment due</dt><dd>{formatDate(order.paymentDueAt)}</dd></div> : null}
              {order.note ? <div className="detail-row"><dt>Note</dt><dd>{order.note}</dd></div> : null}
              {outcome ? (
                <>
                  <div className="detail-row"><dt>Kept</dt><dd>{outcome.kept} units</dd></div>
                  <div className="detail-row"><dt>Restocked</dt><dd>{outcome.restocked} units</dd></div>
                  <div className="detail-row"><dt>Written off</dt><dd>{outcome.writtenOff} units</dd></div>
                  <div className="detail-row"><dt>Lost</dt><dd>{outcome.lost} units</dd></div>
                  <div className="detail-row"><dt>Realized</dt><dd>{formatMoney(orderRealizedProfit(order))}</dd></div>
                </>
              ) : null}
              {order.refund ? <div className="detail-row"><dt>Refund</dt><dd>{formatMoney(order.refund.amount)}{order.refund.method ? ` · ${order.refund.method}` : ''}</dd></div> : null}
              {order.resolution ? <div className="detail-row"><dt>Reason</dt><dd>{order.resolution.reason}{order.resolution.note ? ` · ${order.resolution.note}` : ''}</dd></div> : null}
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
  const returnedCount = returnsLost.filter(o => o.status === 'returned').length
  const lostCount = returnsLost.filter(o => o.status === 'lost').length
  const caption = tab === 'needs'
    ? overdueCount > 0 ? `${overdueCount} overdue — oldest first` : 'Oldest first'
    : tab === 'transit' ? 'Awaiting delivery confirmation'
    : tab === 'delivered' ? 'All delivered orders'
    : tab === 'returns' ? `Returned ${returnedCount} · Lost ${lostCount}${refundedTotal > 0 ? ` · Refunded ${formatMoney(refundedTotal)}` : ''}`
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

  function saveTracking(order: Order, tracking: string) {
    void run(order, () => updateOrderTracking(order.id, tracking), `Order ${orderNumber(order.number)} tracking saved…`)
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
        onSaveTracking={saveTracking}
      />)}
    </ul> : <div className="inventory-empty">
      <p className="empty">{query.trim() ? 'No matching orders.' : 'No orders in this category.'}</p>
      {query.trim() && <Button variant="text" onClick={() => setQuery('')}>Clear search</Button>}
    </div>}
    <ImagePreview product={previewProduct} onClose={() => setPreviewProduct(null)} />
    <ImageLightbox src={previewProof?.src ?? null} title={previewProof?.title ?? 'Payment proof'} onClose={() => setPreviewProof(null)} />
  </div>
}
