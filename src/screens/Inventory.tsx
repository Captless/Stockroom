import { useEffect, useState } from 'react'
import { useData } from '../data/useData'
import { cancelOrder, undoSale } from '../data/repository'
import { coverImage, filterProducts, isSold, lastSaleEvent, periodProfit, productProfit, saleEvents, soldQty, type ProfitPeriod, type StockFilter } from '../domain/inventory'
import { formatMoney, formatSignedMoney } from '../domain/money'
import { orderNumber } from '../domain/orders'
import type { Product } from '../domain/types'
import { Button, Choice, ConfirmSheet } from '../components/ui'
import { CheckoutSheet } from '../components/CheckoutSheet'
import { ImagePreview } from '../components/ImagePreview'
import { PhotoPlaceholder, ProductThumb } from '../components/ProductThumb'
import { ProductForm } from '../components/ProductForm'
import { Loading } from './common'

type ViewMode = 'grid' | 'table'
const VIEW_KEY = 'stockroom.inventory-view'
const LEGACY_VIEW_KEY = 'solidtipid.inventory-view'
const readView = (): ViewMode => {
  try {
    const stored = localStorage.getItem(VIEW_KEY) ?? localStorage.getItem(LEGACY_VIEW_KEY)
    return stored === 'table' || stored === 'list' ? 'table' : 'grid'
  } catch { return 'grid' }
}

function ProductPoster({ product, onPreview, select }: {
  product: Product
  onPreview: () => void
  select?: { checked: boolean; onToggle: () => void } | null
}) {
  const thumb = coverImage(product)
  const soldOut = isSold(product)
  const inner = <>
    {thumb
      ? <img className="product-poster-img" src={thumb} alt="" width={320} height={240} loading="lazy" decoding="async" />
      : <span className="product-poster-empty" aria-hidden="true"><PhotoPlaceholder /></span>}
    {soldOut && <span className="sold-badge">SOLD</span>}
  </>
  if (select !== undefined) return <button type="button" className={`product-poster${select?.checked ? ' is-checked' : ''}`} onClick={select?.onToggle} disabled={!select} aria-pressed={select?.checked} aria-label={`Select ${product.title}`}>
    {inner}
    {select && <span className="select-mark" aria-hidden="true">{select.checked && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}</span>}
  </button>
  return thumb
    ? <button type="button" className="product-poster" onClick={onPreview} aria-label={`Preview photo of ${product.title}`}>{inner}</button>
    : <div className="product-poster product-poster--static">{inner}</div>
}

const params = () => new URLSearchParams(location.search)
const readFilter = (): StockFilter => params().get('status') === 'sold' ? 'sold' : 'active'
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

export function Inventory({ notify }: { notify: (m: string) => void }) {
  const data = useData()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<StockFilter>(readFilter)
  const [period, setPeriod] = useState<ProfitPeriod>(readPeriod)
  const [view, setView] = useState<ViewMode>(readView)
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
    const onPop = () => {
      setFilter(readFilter())
      setPeriod(readPeriod())
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  function changeQuery(value: string) {
    setQuery(value)
  }

  function changeFilter(value: StockFilter) {
    setFilter(value)
    if (value === 'sold') exitSelect()
    sync({ status: value === 'active' ? '' : value })
  }

  function changePeriod(value: ProfitPeriod) {
    setPeriod(value)
    sync({ profit: value === 'all' ? '' : value })
  }

  function changeView(value: ViewMode) {
    setView(value)
    try { localStorage.setItem(VIEW_KEY, value) } catch { /* storage unavailable */ }
  }

  async function confirmUndo() {
    if (!undoing) return
    setBusyId(undoing.id)
    try {
      const last = lastSaleEvent(undoing)
      if (last?.orderId) {
        await cancelOrder(last.orderId)
        notify('Order cancelled…')
      } else {
        await undoSale(undoing.id)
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
  const visible = filterProducts(products, query, filter)
  const activeCount = products.filter(p => !isSold(p)).length
  const soldCount = products.length - activeCount
  const hasFilters = !!query.trim() || filter !== 'active'
  const empty = products.length === 0
    ? 'No products yet. Add one with + Product.'
    : hasFilters ? 'No matching products.' : 'No products yet.'
  const profit = periodProfit(products, period)
  const periodLabel = profitOptions.find(o => o.value === period)?.label ?? 'All time'
  const undoEvents = undoing ? saleEvents(undoing) : []
  const undoLast = undoing ? lastSaleEvent(undoing) : undefined
  const undoOrder = undoLast?.orderId ? orders.find(o => o.id === undoLast.orderId) : undefined
  const undoQty = undoEvents[undoEvents.length - 1]?.qty ?? 1

  return <>
    <div className="page-head"><h1>Inventory</h1><Button onClick={() => setAdding(true)}>+ Product</Button></div>
    <div className="profit-row" aria-label="Profit tracker">
      <p className="caption" aria-live="polite">{periodLabel} profit <strong className={`profit-amount tabular${profit > 0 ? ' positive' : profit < 0 ? ' negative' : ''}`}>{profit > 0 ? '+' : profit < 0 ? '-' : ''}{formatMoney(Math.abs(profit))}</strong></p>
      <Choice<ProfitPeriod> label="Profit period" value={period} options={profitOptions} onChange={changePeriod} />
    </div>
    <div className="surface surface--filters">
      <div className="field search-field">
        <label htmlFor="inv-search">Search</label>
        <div className="search-wrap">
          <input id="inv-search" name="q" className="control" autoComplete="off" value={query} onChange={e => changeQuery(e.target.value)} placeholder="Search titles…" />
          {query && <button type="button" className="search-clear" onClick={() => changeQuery('')} aria-label="Clear search">×</button>}
        </div>
      </div>
      <Choice<StockFilter> label="Stock filter" value={filter} options={[
        { value: 'active', label: 'In stock' },
        { value: 'sold', label: 'Sold' },
      ]} onChange={changeFilter} />
      <p className="caption inventory-meta" aria-live="polite">{activeCount} in stock · {soldCount} sold</p>
    </div>
    <section className="list-section">
      <div className="list-heading">
        <h2>Products · {visible.length}</h2>
        <div className="list-heading-actions">
          {selecting ? <>
            <Button variant="text" onClick={exitSelect}>Cancel</Button>
            <Button onClick={() => setCheckoutProducts(products.filter(p => selected.includes(p.id) && p.stock > 0))} disabled={!selected.length}>Sell selected</Button>
          </> : <>
            <Choice<ViewMode> label="Product view" value={view} options={[
              { value: 'grid', label: 'Grid' },
              { value: 'table', label: 'Table' },
            ]} onChange={changeView} />
            {filter === 'active' && <Button variant="text" onClick={() => setSelecting(true)}>Select</Button>}
          </>}
        </div>
      </div>
      {visible.length > 0 ? (view === 'grid' ? <ul className="product-grid">
        {visible.map(p => {
          const soldOut = isSold(p)
          const itemProfit = productProfit(p)
          const soldUnits = soldOut ? 0 : soldQty(p)
          const profitClass = `tabular ${itemProfit >= 0 ? 'positive' : 'negative'}`
          const profitText = formatSignedMoney(itemProfit)
          const sellButton = <Button className="btn--sell" variant={soldOut ? 'text' : 'primary'} onClick={() => handleSale(p)} disabled={busyId === p.id}>{soldOut ? 'Undo sale' : 'SOLD'}</Button>
          const checked = selected.includes(p.id)
          const selectProps = selecting ? (soldOut ? null : { checked, onToggle: () => toggleSelect(p.id) }) : undefined
          const titleButton = selecting
            ? <span className="product-name-text">{p.title}</span>
            : <button type="button" className="product-name-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.title}`}>{p.title}</button>
          return <li key={p.id} className={`product-card${soldOut ? ' product-card--sold' : ''}${checked ? ' is-selected' : ''}${selecting ? ' is-selecting' : ''}`}>
            <ProductPoster product={p} onPreview={() => setPreviewing(p)} select={selectProps} />
            <div className="product-card-body">
              <h3 className="product-name">{titleButton}</h3>
              <p className="caption product-desc">{p.description || 'No description'}</p>
              <div className="product-lines">
                <div className="product-line"><span>Bought</span><strong className="tabular">{formatMoney(p.costPrice)}</strong></div>
                <div className="product-line"><span>Sale</span><strong className="tabular">{formatMoney(p.salePrice)}</strong></div>
                <div className="product-line"><span>Profit</span><strong className={profitClass}>{profitText}</strong></div>
              </div>
              <div className="product-card-foot">
                <div className="product-badges">
                  {soldUnits > 0 && <span className="sold-count-pill">Sold {soldUnits}</span>}
                  <span className="stock-pill">Stock {p.stock}</span>
                </div>
                {!selecting && sellButton}
              </div>
            </div>
          </li>
        })}
      </ul> : <div className="product-table-wrap" role="region" aria-label="Products table" tabIndex={0}>
        <table className="product-table">
          <thead>
            <tr>
              {selecting && <th scope="col"><span className="sr-only">Select</span></th>}
              <th scope="col">Item</th>
              <th scope="col" className="num">Stock</th>
              <th scope="col" className="num col-bought">Bought</th>
              <th scope="col" className="num">Sale</th>
              <th scope="col" className="num">Profit</th>
              <th scope="col"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map(p => {
              const soldOut = isSold(p)
              const itemProfit = productProfit(p)
              const soldUnits = soldOut ? 0 : soldQty(p)
              const profitClass = `tabular ${itemProfit >= 0 ? 'positive' : 'negative'}`
              const profitText = formatSignedMoney(itemProfit)
              const sellButton = <Button className="btn--sell" variant={soldOut ? 'text' : 'primary'} onClick={() => handleSale(p)} disabled={busyId === p.id}>{soldOut ? 'Undo sale' : 'SOLD'}</Button>
              const checked = selected.includes(p.id)
              const thumb = coverImage(p)
              const titleCell = selecting
                ? <span className="product-name-text">{p.title}</span>
                : <button type="button" className="product-name-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.title}`}>{p.title}</button>
              return <tr key={p.id} className={soldOut ? 'is-sold' : undefined}>
                {selecting && <td className="col-select">
                  <input type="checkbox" checked={checked} onChange={() => toggleSelect(p.id)} disabled={soldOut} aria-label={`Select ${p.title}`} />
                </td>}
                <td>
                  <div className="table-item">
                    {thumb
                      ? <button type="button" className="table-thumb" onClick={() => setPreviewing(p)} aria-label={`Preview photo of ${p.title}`}><img src={thumb} alt="" width={44} height={44} loading="lazy" decoding="async" /></button>
                      : <span className="table-thumb" aria-hidden="true"><PhotoPlaceholder /></span>}
                    <div className="table-item-info">
                      {titleCell}
                      <p className="caption product-desc">{p.description || 'No description'}</p>
                    </div>
                  </div>
                </td>
                <td className="num tabular">{p.stock}{soldUnits > 0 && <span className="sold-count-pill table-sold-pill">Sold {soldUnits}</span>}</td>
                <td className="num col-bought tabular">{formatMoney(p.costPrice)}</td>
                <td className="num tabular">{formatMoney(p.salePrice)}</td>
                <td className={`num ${profitClass}`}>{profitText}</td>
                <td className="col-action">{!selecting && sellButton}</td>
              </tr>
            })}
          </tbody>
        </table>
      </div>) : <div className="inventory-empty">
        <p className="empty">{empty}</p>
        {hasFilters && <Button variant="text" onClick={() => { changeQuery(''); changeFilter('active') }}>Clear filters</Button>}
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
