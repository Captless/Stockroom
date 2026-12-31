import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../data/useData'
import { markOrderDelivered, markOrderPacked, markOrderShipped, updateOrderTracking } from '../data/repository'
import { formatDate, formatDateTime, formatMoney, formatSignedMoney, formatTime } from '../domain/money'
import { coverImage, periodProfit, periodStart, type ProfitPeriod } from '../domain/inventory'
import { actionAriaLabel, actionLabel, dueStamp, isPaymentDone, nextOrderAction, orderNumber, orderRealizedProfit, orderStatusLabel, orderTotal, orderUnits, paymentDueAt, type OrderAction } from '../domain/orders'
import type { Order, OrderStatus, Product } from '../domain/types'
import { OrderRail } from '../components/OrderRail'
import { Button, Choice } from '../components/ui'
import { ImageLightbox } from '../components/ImageLightbox'
import { ImagePreview } from '../components/ImagePreview'
import { PhotoPlaceholder } from '../components/ProductThumb'
import { pressEvent, withFeedback } from '../lib/feedback'
import { Loading } from './common'

type OrderTab = 'open' | 'history'
type OutcomeFilter = 'all' | 'delivered' | 'returned' | 'lost' | 'cancelled'

const TABS: { value: OrderTab; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'history', label: 'History' },
]

const params = () => new URLSearchParams(location.search)
const readPeriod = (): ProfitPeriod => {
  const value = params().get('profit')
  return value === 'today' || value === '7d' || value === 'month' ? value : 'all'
}
const profitOptions: { value: ProfitPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: '7 days' },
  { value: 'month', label: 'Month' },
  { value: 'all', label: 'All time' },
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
  return <button type="button" className="btn--text copy-btn" aria-label={`Copy ${text}`} aria-live="polite" onClick={e => pressEvent(e, async () => { await copyText(text); setCopied(true); setTimeout(() => setCopied(false), 1600) })}>{copied ? 'Copied' : 'Copy'}</button>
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
  return status === 'to-ship' || status === 'shipped' ? 'open' : 'history'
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
  const timeline = [order.createdAt ? `Created ${formatDateTime(order.createdAt)}` : null,
    order.packedAt ? `Packed ${formatDateTime(order.packedAt)}` : null,
    order.shippedAt ? `Shipped ${formatDateTime(order.shippedAt)}` : null,
    order.deliveredAt ? `Delivered ${formatDateTime(order.deliveredAt)}` : null,
    order.cancelledAt ? `Cancelled ${formatDateTime(order.cancelledAt)}` : null]
    .filter(Boolean)
  const overdue = stamp?.startsWith('Overdue') ?? false
  const issueLabel = order.status === 'delivered' ? 'Return / refund' : 'Handle issue'
  const showIssue = order.status === 'to-ship' || order.status === 'shipped' || order.status === 'delivered'
  const ageLabel = order.status === 'shipped' ? 'Shipped' : order.status === 'to-ship' ? 'Opened' : 'Updated'
  const ageTs = order.status === 'shipped' ? order.shippedAt ?? order.updatedAt : order.status === 'to-ship' ? order.createdAt : order.updatedAt
  const ageDate = formatDate(ageTs)
  const ageTime = formatTime(ageTs)
  const primary = order.items[0]?.title ?? 'Order'
  const more = order.items.length - 1
  const [trackingEdit, setTrackingEdit] = useState(false)
  const [trackingDraft, setTrackingDraft] = useState(order.tracking ?? '')
  const missing: string[] = []
  if (!order.contact) missing.push('No contact')
  if (order.status === 'shipped' && !order.tracking) missing.push('No tracking')
  if (isPaymentDone(order) && !order.paymentProof) missing.push('No proof')
  const outcome = (order.status === 'returned' || order.status === 'lost') ? orderOutcomeTotals(order) : null
  const totalUnits = order.items.reduce((s, i) => s + i.qty, 0)
  const panelId = `order-panel-${order.id}`
  return <li id={`order-row-${order.id}`} className={`order-row-wrap${overdue ? ' is-overdue' : ''}`}>
    <div className="order-row">
      <div className="order-row-main">
        <div className="order-row-top">
          <span className="order-number">{orderNumber(order.number)}</span>
          <CopyBtn text={orderNumber(order.number)} />
          {stamp && <span className={`order-status order-status--${order.status}${overdue ? ' order-status--overdue' : stamp.startsWith('Due') ? ' order-status--unpaid' : ''}`}>{stamp}</span>}
        </div>
        <p className="caption">{ageLabel} {ageDate}</p>
        <p className="caption order-row-time">{ageTime}</p>
        {missing.length > 0 && <p className="caption order-row-missing">{missing.join(' · ')}</p>}
      </div>
      <div className="order-row-buyer">
        <p className="order-primary truncate">{primary}{more > 0 ? <span className="caption"> +{more} more</span> : ''}</p>
        <p className="caption truncate">{buyer || 'No buyer details'} · {orderUnits(order)} item{orderUnits(order) === 1 ? '' : 's'}</p>
        {order.items.length > 1 && <p className="caption order-row-item-count">{order.items.length} items · {order.items.length} SKUs</p>}
      </div>
      <div className="order-row-total">
        <strong>{formatMoney(orderTotal(order))}</strong>
      </div>
      <div className="order-row-actions">
        {action && <Button className={`btn--order-action btn--order-action--${action}`} onClick={() => onAction(action)} disabled={busy} aria-label={actionAriaLabel(action, order.number)}>{actionLabel(action)}</Button>}
        {showIssue && <Button variant="text" onClick={onResolve} disabled={busy}>{issueLabel}</Button>}
        <button type="button" className="order-expand-btn" onClick={e => pressEvent(e, onToggle)} aria-expanded={expanded} aria-controls={panelId} aria-label={`${expanded ? 'Hide' : 'Show'} details for order ${orderNumber(order.number)}`}>
          <svg className={`chevron order-expand-icon${expanded ? ' is-open' : ''}`} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9" /></svg>
        </button>
      </div>
    </div>
    <div className={`order-details-anim${expanded ? ' is-open' : ''}`}>
      <div id={panelId} className="order-details-panel" aria-hidden={!expanded}>
        <div className="order-details-grid">
          <section className="order-details-block">
            <h3>Items</h3>
            <table className="order-items" role="table" aria-label="Order items">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader" className="sr-only">Photo</th>
                  <th scope="col" role="columnheader">Item</th>
                  <th scope="col" role="columnheader" className="num col-qty">Qty</th>
                  <th scope="col" role="columnheader" className="num col-unit">Price</th>
                  <th scope="col" role="columnheader" className="num col-line-total">Total</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {order.items.map(item => {
                  const p = byId.get(item.productId)
                  const stock = p ? p.stock : 0
                  return <tr key={item.productId} role="row" className="order-item-row">
                    <td role="cell" className="col-thumb">
                      {p && coverImage(p)
                        ? <button type="button" className="order-item-thumb-btn" onClick={() => onPreviewProduct(p!)} aria-label={`Preview photo of ${item.title}`}><img src={coverImage(p)!} alt="" width={40} height={40} loading="lazy" decoding="async" /></button>
                        : <span className="order-item-thumb-btn" aria-hidden="true"><PhotoPlaceholder /></span>}
                    </td>
                    <td role="cell" className="col-title">
                      <p className="order-item-title">{item.title}</p>
                      <p className="caption order-item-stock">Stock {stock}</p>
                    </td>
                    <td role="cell" className="num col-qty">{item.qty}</td>
                    <td role="cell" className="num col-unit">{formatMoney(item.salePrice)}</td>
                    <td role="cell" className="num col-line-total">{formatMoney(item.qty * item.salePrice)}</td>
                  </tr>
                })}
                <tr role="row" className="order-items-total-row">
                  <td role="cell" colSpan={2} className="num" aria-hidden="true" />
                  <td role="cell" className="num col-qty">{totalUnits}</td>
                  <td role="cell" className="num" aria-hidden="true" />
                  <td role="cell" className="num col-total">{formatMoney(orderTotal(order))}</td>
                </tr>
              </tbody>
            </table>
          </section>
          <section className="order-details-block">
            <h3>Details</h3>
            {expanded && <OrderRail order={order} />}
            <dl className="detail-list">
              <div className="detail-row"><dt>Buyer</dt><dd>{order.customer || '—'}</dd></div>
              <div className="detail-row"><dt>Platform</dt><dd>{order.platform || '—'}</dd></div>
              <div className="detail-row"><dt>Contact</dt><dd>{order.contact || '—'}{order.contact ? <CopyBtn text={order.contact} /> : null}</dd></div>
              <div className="detail-row"><dt>Payment</dt><dd>{isPaymentDone(order) ? `Paid${order.paidAt ? ` · ${formatDateTime(order.paidAt)}` : ''}` : (dueStamp(order) ?? 'Unpaid')}</dd></div>
              <div className="detail-row"><dt>Tracking</dt><dd>
                {trackingEdit ? (
                  <span className="tracking-edit">
                    <input className="control" name="tracking" autoComplete="off" value={trackingDraft} onChange={e => setTrackingDraft(e.target.value)} aria-label={`Tracking for order ${orderNumber(order.number)}`} />
                    <span className="tracking-edit-actions">
                      <Button variant="text" onClick={() => { onSaveTracking(order, trackingDraft); setTrackingEdit(false) }}>Save</Button>
                      <Button variant="text" onClick={() => { setTrackingEdit(false); setTrackingDraft(order.tracking ?? '') }}>Cancel</Button>
                    </span>
                  </span>
                ) : (
                  <>
                    {order.tracking || '—'}
                    {!order.tracking && <button type="button" className="btn--text" onClick={e => pressEvent(e, () => { setTrackingEdit(true); setTrackingDraft('') })}>Add tracking</button>}
                    {order.tracking && <CopyBtn text={order.tracking} />}
                  </>
                )}
              </dd></div>
              <div className="detail-row"><dt>Proof of payment</dt><dd>
                {order.paymentProof
                  ? <button type="button" className="order-proof-thumb order-proof-thumb--lg" onClick={() => onPreviewProof(order.paymentProof!, `Payment proof · ${orderNumber(order.number)}`)} aria-label={`Preview payment proof for order ${orderNumber(order.number)}`}><img src={order.paymentProof} alt="Payment proof" width={56} height={56} /></button>
                  : '—'}
              </dd></div>
              <div className="detail-row"><dt>Timeline</dt><dd>{timeline.length > 0 ? timeline.map((t, i) => <p key={i} className="timeline-entry">{t}</p>) : '—'}</dd></div>
              {order.status === 'to-ship' && !isPaymentDone(order) && order.paymentDueAt ? <div className="detail-row"><dt>Payment due</dt><dd>{formatDateTime(order.paymentDueAt)}</dd></div> : null}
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
  const [tab, setTab] = useState<OrderTab>('open')
  const [outcome, setOutcome] = useState<OutcomeFilter>('all')

  function selectTab(value: OrderTab) {
    setTab(value)
    setOutcome('all')
  }
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null)
  const [previewProof, setPreviewProof] = useState<{ src: string; title: string } | null>(null)
  const [period, setPeriod] = useState<ProfitPeriod>(readPeriod)
  const consumedFocus = useRef<string | null>(null)
  const pendingScroll = useRef<string | null>(null)

  function syncPeriod(patch: Record<string, string>) {
    const p = params()
    Object.entries(patch).forEach(([k, v]) => v ? p.set(k, v) : p.delete(k))
    history.replaceState(null, '', `?${p.toString()}${location.hash}`)
  }

  useEffect(() => {
    const onPop = () => setPeriod(readPeriod())
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  function changePeriod(value: ProfitPeriod) {
    setPeriod(value)
    syncPeriod({ profit: value === 'all' ? '' : value })
  }

  useEffect(() => {
    if (!focusOrderId || !data || consumedFocus.current === focusOrderId) return
    consumedFocus.current = focusOrderId
    const order = data.orders.find(o => o.id === focusOrderId)
    if (!order) return
    setExpandedId(order.id)
    setTab(tabForOrderStatus(order.status))
    setOutcome('all')
    pendingScroll.current = order.id
  }, [focusOrderId, data])

  useEffect(() => {
    const id = pendingScroll.current
    if (!id) return
    pendingScroll.current = null
    const el = document.getElementById(`order-row-${id}`)
    el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  }, [expandedId])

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
  const openOrders = [...needsAction, ...inTransit]
  const historyOrders = orders
    .filter(o => o.status === 'delivered' || o.status === 'returned' || o.status === 'lost' || o.status === 'cancelled')
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const openCount = openOrders.length
  const overdueCount = needsAction.filter(o => !o.paidAt && paymentDueAt(o) < now).length

  const byTab: Record<OrderTab, Order[]> = {
    open: openOrders,
    history: historyOrders,
  }
  // Search spans both views — an order is found even when its tab is not active.
  const searching = query.trim().length > 0
  const filteredHistory = outcome === 'all' ? historyOrders : historyOrders.filter(o => o.status === outcome)
  const visible = (searching ? [...openOrders, ...historyOrders] : tab === 'history' ? filteredHistory : openOrders).filter(o => matchesQuery(o, query))
  const returnsLost = orders.filter(o => o.status === 'returned' || o.status === 'lost')
  const deliveredCount = orders.filter(o => o.status === 'delivered').length
  const cancelledCount = orders.filter(o => o.status === 'cancelled').length
  const refundedTotal = returnsLost.reduce((sum, o) => sum + (o.refund?.amount ?? 0), 0)
  const returnedCount = returnsLost.filter(o => o.status === 'returned').length
  const lostCount = returnsLost.filter(o => o.status === 'lost').length
  const outcomes: { value: OutcomeFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: historyOrders.length },
    { value: 'delivered', label: 'Delivered', count: deliveredCount },
    { value: 'returned', label: 'Returned', count: returnedCount },
    { value: 'lost', label: 'Lost', count: lostCount },
    { value: 'cancelled', label: 'Cancelled', count: cancelledCount },
  ]
  const context = searching
    ? `${visible.length} matching`
    : tab === 'open'
      ? overdueCount > 0 ? `${overdueCount} overdue` : null
      : refundedTotal > 0 ? `Refunded ${formatMoney(refundedTotal)}` : null
  const keptRefundsInPeriod = orders
    .filter(o => o.status === 'delivered' && o.refund?.refundedAt != null && o.refund.refundedAt >= periodStart(period, now) && o.refund.refundedAt <= now)
    .reduce((sum, o) => sum + (o.refund?.amount ?? 0), 0)
  const realized = periodProfit(products, period, now) - keptRefundsInPeriod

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
    <div className="page-head"><h1>Orders</h1><p className="caption">{openCount} open order{openCount === 1 ? '' : 's'}</p></div>

    <div className="section-toolbar">
      <div className="section-toolbar-row">
        <div className="field">
          <label className="sr-only" htmlFor="orders-search">Search</label>
          <input id="orders-search" name="q" className="control" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search" />
        </div>
        <div className="choice order-tabs" role="group" aria-label="Order category">
          {TABS.map(t => <button
            key={t.value}
            type="button"
            aria-pressed={tab === t.value}
            className={tab === t.value ? 'is-active' : ''}
            onClick={e => pressEvent(e, () => selectTab(t.value))}
          >
            {t.label}<span className="count-pill">{byTab[t.value].length}</span>
          </button>)}
        </div>
      </div>
      {tab === 'history' && !searching && (
        <div className="choice order-tabs" role="group" aria-label="History outcome">
          {outcomes.map(o => <button
            key={o.value}
            type="button"
            aria-pressed={outcome === o.value}
            className={outcome === o.value ? 'is-active' : ''}
            onClick={e => pressEvent(e, () => setOutcome(o.value))}
          >
            {o.label}<span className="count-pill">{o.count}</span>
          </button>)}
        </div>
      )}
      <div className="section-toolbar-meta">
        <p className="caption" aria-live="polite">{context ? `${context} · ` : ''}Realized <strong className={`profit-amount tabular${realized > 0 ? ' positive' : realized < 0 ? ' negative' : ''}`}>{formatSignedMoney(realized)}</strong></p>
        <Choice<ProfitPeriod> label="Profit period" value={period} options={profitOptions} onChange={changePeriod} />
      </div>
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
      <p className="empty">{query.trim() ? 'No matching orders.' : tab === 'open' ? 'No open orders.' : 'No orders in history.'}</p>
      {query.trim() && <Button variant="text" onClick={() => setQuery('')}>Clear search</Button>}
    </div>}
    <ImagePreview product={previewProduct} onClose={() => setPreviewProduct(null)} />
    <ImageLightbox src={previewProof?.src ?? null} title={previewProof?.title ?? 'Payment proof'} onClose={() => setPreviewProof(null)} />
  </div>
}
