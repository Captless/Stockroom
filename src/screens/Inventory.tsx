import { useEffect, useState } from 'react'
import { useData } from '../data/useData'
import { cancelOrder, undoSale } from '../data/repository'
import { coverImage, filterProducts, isSold, lastSaleEvent, periodProfit, periodStart, productProfit, saleEvents, soldQty, type ProfitPeriod } from '../domain/inventory'
import { formatDate, formatMoney, formatSignedMoney } from '../domain/money'
import { orderNumber, orderStatusLabel } from '../domain/orders'
import type { Product } from '../domain/types'
import { Button, Choice, ConfirmSheet } from '../components/ui'
import { CheckoutSheet } from '../components/CheckoutSheet'
import { ImagePreview } from '../components/ImagePreview'
import { PhotoPlaceholder, ProductThumb, SoldSeal } from '../components/ProductThumb'
import { ProductForm } from '../components/ProductForm'
import { withFeedback } from '../lib/feedback'
import { Loading } from './common'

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

export function Inventory({ notify, onOpenOrder }: { notify: (m: string) => void; onOpenOrder: (id: string) => void }) {
  const data = useData()
  const [query, setQuery] = useState('')
  const [period, setPeriod] = useState<ProfitPeriod>(readPeriod)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [checkoutProducts, setCheckoutProducts] = useState<Product[] | null>(null)
  const [undoing, setUndoing] = useState<Product | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [previewing, setPreviewing] = useState<Product | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  function sync(patch: Record<string, string>) {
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
    sync({ profit: value === 'all' ? '' : value })
  }

  async function confirmUndo() {
    if (!undoing) return
    setBusyId(undoing.id)
    try {
      const last = lastSaleEvent(undoing)
      if (last?.orderId) {
        const orderId = last.orderId
        await withFeedback(() => cancelOrder(orderId))
        notify('Order cancelled…')
      } else {
        await withFeedback(() => undoSale(undoing.id))
        notify('Sale undone…')
      }
      setUndoing(null)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not undo sale.')
    } finally {
      setBusyId(null)
    }
  }

  function toggleSelect(id: string) {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  function exitSelect() {
    setSelecting(false)
    setSelected([])
  }

  function handleSale(product: Product) {
    if (busyId) return
    if (isSold(product)) {
      const last = lastSaleEvent(product)
      const order = last?.orderId ? data?.orders.find(o => o.id === last.orderId) : undefined
      if (order && order.status !== 'to-ship') {
        notify('Order already shipped. No undo.')
        return
      }
      setUndoing(product)
    } else {
      setCheckoutProducts([product])
    }
  }

  if (!data) return <Loading />
  const { products, orders } = data
  const lastSaleAt = (p: Product) => lastSaleEvent(p)?.soldAt ?? p.soldAt ?? p.updatedAt
  const visible = filterProducts(products, query, 'all')
  const inStock = visible.filter(p => !isSold(p))
  const soldOut = visible.filter(isSold).sort((a, b) => lastSaleAt(b) - lastSaleAt(a))
  const activeCount = products.filter(p => !isSold(p)).length
  const soldCount = products.length - activeCount
  const hasFilters = !!query.trim()
  const empty = products.length === 0
    ? 'No products yet. Add one with + Product.'
    : hasFilters ? 'No matching products.' : 'No products yet.'
  const keptRefundsInPeriod = orders
    .filter(o => o.status === 'delivered' && o.refund?.refundedAt != null && o.refund.refundedAt >= periodStart(period, Date.now()) && o.refund.refundedAt <= Date.now())
    .reduce((sum, o) => sum + (o.refund?.amount ?? 0), 0)
  const profit = periodProfit(products, period) - keptRefundsInPeriod
  const periodLabel = profitOptions.find(o => o.value === period)?.label ?? 'All time'
  const undoEvents = undoing ? saleEvents(undoing) : []
  const undoLast = undoing ? lastSaleEvent(undoing) : undefined
  const undoOrder = undoLast?.orderId ? orders.find(o => o.id === undoLast.orderId) : undefined
  const undoQty = undoEvents[undoEvents.length - 1]?.qty ?? 1

  const totalUnits = visible.reduce((sum, p) => sum + p.stock, 0)
  const boughtValue = visible.reduce((sum, p) => sum + p.costPrice * p.stock, 0)
  const saleValue = visible.reduce((sum, p) => sum + p.salePrice * p.stock, 0)
  const stockMargin = visible.reduce((sum, p) => sum + (p.salePrice - p.costPrice) * p.stock, 0)
  const colSpan = selecting ? 7 : 6

  function row(p: Product) {
    const sold = isSold(p)
    const itemProfit = productProfit(p)
    const soldUnits = sold ? 0 : soldQty(p)
    const profitClass = `tabular ${itemProfit >= 0 ? 'positive' : 'negative'}`
    const thumb = coverImage(p)
    const checked = selected.includes(p.id)
    const sellButton = <Button className="btn--sell" variant={sold ? 'text' : 'primary'} onClick={() => handleSale(p)} disabled={busyId === p.id}>{sold ? 'Undo sale' : 'Sold'}</Button>
    const titleCell = selecting
      ? <span className="product-name-text">{p.title}</span>
      : <button type="button" className="product-name-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.title}`}>{p.title}</button>
    const lastEvent = lastSaleEvent(p)
    const linkedOrder = lastEvent?.orderId ? orders.find(o => o.id === lastEvent.orderId) : undefined
    const realized = saleEvents(p).reduce((s, e) => s + e.qty * (e.salePrice - e.costPrice), 0)
      - (linkedOrder?.status === 'delivered' ? (linkedOrder.refund?.amount ?? 0) : 0)
    return <tr key={p.id} role="row" className={sold ? 'is-sold' : undefined}>
      {selecting && <td role="cell" className="col-select">
        <input type="checkbox" checked={checked} onChange={() => toggleSelect(p.id)} disabled={sold} aria-label={`Select ${p.title}`} />
      </td>}
      <td role="cell" className="col-item">
        <div className="table-item">
          <span className="table-thumb-wrap">
            {thumb
              ? <button type="button" className="table-thumb" onClick={() => setPreviewing(p)} aria-label={`Preview photo of ${p.title}`}><img src={thumb} alt="" width={40} height={40} loading="lazy" decoding="async" /></button>
              : <span className="table-thumb" aria-hidden="true"><PhotoPlaceholder /></span>}
            {sold && <SoldSeal />}
          </span>
          <div className="table-item-info">
            {titleCell}
            <p className="caption product-desc">{p.description || 'No description'}</p>
            {sold && <p className="caption">Sold {formatDate(lastSaleAt(p))} · {soldQty(p)} sold · {formatSignedMoney(realized)}
              {linkedOrder ? <> · <button type="button" className="order-chip" onClick={() => onOpenOrder(linkedOrder.id)} aria-label={`View order ${orderNumber(linkedOrder.number)}`}>{orderNumber(linkedOrder.number)} · {orderStatusLabel(linkedOrder)}</button></> : ''}
            </p>}
          </div>
        </div>
      </td>
      <td role="cell" className="num col-stock tabular" data-label="Stock">{p.stock}{soldUnits > 0 && <span className="sold-count-pill table-sold-pill">Sold {soldUnits}</span>}</td>
      <td role="cell" className="num col-bought tabular" data-label="Bought">{formatMoney(p.costPrice)}</td>
      <td role="cell" className="num col-sale tabular" data-label="Sale">{formatMoney(p.salePrice)}</td>
      <td role="cell" className={`num col-margin ${profitClass}`} data-label="Margin">{formatSignedMoney(itemProfit)}</td>
      <td role="cell" className="col-action">{!selecting && sellButton}</td>
    </tr>
  }

  return <>
    <div className="page-head"><h1>Inventory</h1><Button onClick={() => setAdding(true)}>+ Product</Button></div>
    <div className="profit-row" aria-label="Profit tracker">
      <p className="caption" aria-live="polite">{periodLabel} realized profit <strong className={`profit-amount tabular${profit > 0 ? ' positive' : profit < 0 ? ' negative' : ''}`}>{profit > 0 ? '+' : profit < 0 ? '-' : ''}{formatMoney(Math.abs(profit))}</strong></p>
      <Choice<ProfitPeriod> label="Profit period" value={period} options={profitOptions} onChange={changePeriod} />
    </div>
    <div className="surface surface--filters">
      <div className="field search-field">
        <label htmlFor="inv-search">Search</label>
        <div className="search-wrap">
          <input id="inv-search" name="q" className="control" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search" />
          {query && <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">×</button>}
        </div>
      </div>
      <p className="caption inventory-meta" aria-live="polite">{activeCount} in stock · {soldCount} sold</p>
    </div>
    <section className="list-section">
      <div className="list-heading">
        <h2>Products · {visible.length}</h2>
        <div className="list-heading-actions">
          {selecting ? <>
            <Button variant="text" onClick={exitSelect}>Cancel</Button>
            <Button onClick={() => setCheckoutProducts(products.filter(p => selected.includes(p.id) && p.stock > 0))} disabled={!selected.length}>Sell selected</Button>
          </> : <Button variant="text" onClick={() => setSelecting(true)}>Select</Button>}
        </div>
      </div>
      {visible.length > 0 ? <div className="product-table-wrap">
        <div className="product-table-scroll" role="region" aria-label="Products table" tabIndex={0}>
          <table className="product-table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                {selecting && <th scope="col" role="columnheader" className="col-select"><span className="sr-only">Select</span></th>}
                <th scope="col" role="columnheader" className="col-item">Item</th>
                <th scope="col" role="columnheader" className="num col-stock">Stock</th>
                <th scope="col" role="columnheader" className="num col-bought">Bought</th>
                <th scope="col" role="columnheader" className="num col-sale">Sale</th>
                <th scope="col" role="columnheader" className="num col-margin">Margin</th>
                <th scope="col" role="columnheader" className="col-action"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {inStock.length > 0 && <>
                <tr className="table-group" role="row"><td role="cell" colSpan={colSpan}>In stock · {inStock.length}</td></tr>
                {inStock.map(row)}
              </>}
              {soldOut.length > 0 && <>
                <tr className="table-group" role="row"><td role="cell" colSpan={colSpan}>Sold out · {soldOut.length}</td></tr>
                {soldOut.map(row)}
              </>}
            </tbody>
            <tfoot role="rowgroup">
              <tr role="row">
                <td role="cell" colSpan={selecting ? 2 : 1}>Total · {visible.length} item{visible.length === 1 ? '' : 's'}</td>
                <td role="cell" className="num col-stock tabular" data-label="Stock">{totalUnits}</td>
                <td role="cell" className="num col-bought tabular" data-label="Bought">{formatMoney(boughtValue)}</td>
                <td role="cell" className="num col-sale tabular" data-label="Sale">{formatMoney(saleValue)}</td>
                <td role="cell" className={`num col-margin tabular ${stockMargin >= 0 ? 'positive' : 'negative'}`} data-label="Margin">{formatSignedMoney(stockMargin)}</td>
                <td role="cell" className="col-action" aria-hidden="true" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div> : <div className="inventory-empty">
        <p className="empty">{empty}</p>
        {hasFilters && <Button variant="text" onClick={() => setQuery('')}>Clear filters</Button>}
      </div>}
    </section>
    <ConfirmSheet open={!!undoing} onClose={() => setUndoing(null)} title="Undo sale" confirmLabel="Undo sale" onConfirm={() => void confirmUndo()} loading={!!undoing && busyId === undoing.id}>
      {undoing && <>
        <div className="sell-product">
          <ProductThumb product={undoing} />
          <div className="sell-product-info">
            <p className="sell-product-title">{undoing.title}</p>
            <p className="caption">Stock {undoing.stock} · Sold {soldQty(undoing)}</p>
          </div>
        </div>
        {undoOrder
          ? <p className="caption">This cancels order {orderNumber(undoOrder.number)} and restores all its items to stock.</p>
          : <p className="caption">This restores the last sale ({undoQty} unit{undoQty === 1 ? '' : 's'}) to stock and clears the sold status.</p>}
      </>}
    </ConfirmSheet>
    <CheckoutSheet products={checkoutProducts} onClose={() => { setCheckoutProducts(null); exitSelect() }} notify={notify} />
    <ImagePreview product={previewing} onClose={() => setPreviewing(null)} onEdit={() => { const p = previewing; setPreviewing(null); setEditing(p) }} />
    <ProductForm key={editing?.id ?? 'new'} open={adding || !!editing} onClose={() => { setAdding(false); setEditing(null) }} notify={notify} editing={editing ?? undefined} />
  </>
}
