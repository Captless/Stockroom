import type { Product, SaleEvent } from './types'

export type StockFilter = 'active' | 'sold' | 'all'
export type ProfitPeriod = 'today' | '7d' | 'month' | 'all'

export const isSold = (p: Product): boolean => p.stock === 0 || !!p.soldAt

export const productProfit = (p: Product): number => p.salePrice - p.costPrice

export function isValidProduct(p: Pick<Product, 'title' | 'costPrice' | 'salePrice' | 'stock'>): boolean {
  return !!p.title.trim()
    && Number.isInteger(p.costPrice) && p.costPrice > 0
    && Number.isInteger(p.salePrice) && p.salePrice > 0
    && Number.isInteger(p.stock) && p.stock >= 0
}

export const isValidSellQty = (qty: number, stock: number): boolean =>
  Number.isInteger(qty) && qty >= 1 && qty <= stock

// Legacy products pre-ledger carry only the last sale batch (or a soldAt stamp).
export function saleEvents(p: Product): SaleEvent[] {
  if (Array.isArray(p.sales)) return p.sales
  if (p.lastSaleQty && p.lastSaleQty > 0) {
    return [{ qty: p.lastSaleQty, salePrice: p.salePrice, costPrice: p.costPrice, soldAt: p.lastSaleAt ?? p.soldAt ?? p.updatedAt }]
  }
  if (p.stock === 0 && p.soldAt) {
    return [{ qty: 1, salePrice: p.salePrice, costPrice: p.costPrice, soldAt: p.soldAt }]
  }
  return []
}

export const soldQty = (p: Product): number => saleEvents(p).reduce((sum, e) => sum + e.qty, 0)

export function productImages(p: Product): string[] {
  if (Array.isArray(p.images)) return p.images
  return p.image ? [p.image] : []
}

export const coverImage = (p: Product): string | undefined => productImages(p)[0]

export function moveImage(images: string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= images.length || to >= images.length) return images
  const next = [...images]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export const hasSales = (p: Product): boolean => isSold(p) || soldQty(p) > 0

export function applySale(p: Product, qty: number, at = Date.now(), orderId?: string): Product {
  if (!isValidSellQty(qty, p.stock)) throw new Error('Enter a quantity between 1 and the current stock…')
  const stock = p.stock - qty
  const event: SaleEvent = { qty, salePrice: p.salePrice, costPrice: p.costPrice, soldAt: at, ...(orderId ? { orderId } : {}) }
  return {
    ...p,
    stock,
    soldAt: stock === 0 ? at : undefined,
    lastSaleQty: qty,
    lastSaleAt: at,
    sales: [...saleEvents(p), event],
    updatedAt: at,
  }
}

export const lastSaleEvent = (p: Product): SaleEvent | undefined => {
  const events = saleEvents(p)
  return events[events.length - 1]
}

// Cancelling an order removes its sale events and returns the units to stock.
export function applyOrderCancel(p: Product, orderId: string, at = Date.now()): Product {
  const events = saleEvents(p)
  const cancelled = events.filter(e => e.orderId === orderId)
  if (!cancelled.length) return p
  const qty = cancelled.reduce((sum, e) => sum + e.qty, 0)
  const remaining = events.filter(e => e.orderId !== orderId)
  const prev = remaining[remaining.length - 1]
  return {
    ...p,
    stock: p.stock + qty,
    soldAt: undefined,
    lastSaleQty: prev?.qty,
    lastSaleAt: prev?.soldAt,
    sales: remaining.length ? remaining : undefined,
    updatedAt: at,
  }
}

export function applyUndoSale(p: Product, at = Date.now()): Product {
  const events = saleEvents(p)
  const last = events[events.length - 1]
  const remaining = events.slice(0, -1)
  const prev = remaining[remaining.length - 1]
  const restore = last?.qty ?? (p.stock === 0 ? 1 : 0)
  const stock = p.stock === 0 ? Math.max(1, restore) : p.stock + restore
  return {
    ...p,
    stock,
    soldAt: undefined,
    lastSaleQty: prev?.qty,
    lastSaleAt: prev?.soldAt,
    sales: remaining.length ? remaining : undefined,
    updatedAt: at,
  }
}

// Reverses up to reverseQty of an order's sale events and restocks restockQty units.
// Used by returns/losses; cancelled orders use applyOrderCancel (full reversal).
export function applySettlement(p: Product, orderId: string, reverseQty: number, restockQty: number, at = Date.now()): Product {
  let remaining = Math.max(0, reverseQty)
  const events: SaleEvent[] = []
  for (const e of saleEvents(p)) {
    if (e.orderId === orderId && remaining > 0) {
      const take = Math.min(e.qty, remaining)
      remaining -= take
      if (e.qty - take > 0) events.push({ ...e, qty: e.qty - take })
    } else {
      events.push(e)
    }
  }
  const stock = p.stock + Math.max(0, restockQty)
  const last = events[events.length - 1]
  return {
    ...p,
    stock,
    soldAt: stock === 0 ? (last?.soldAt ?? at) : undefined,
    lastSaleQty: last?.qty,
    lastSaleAt: last?.soldAt,
    sales: events.length ? events : undefined,
    updatedAt: at,
  }
}

export function periodStart(period: ProfitPeriod, now: number): number {
  if (period === 'all') return -Infinity
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  if (period === 'today') return d.getTime()
  if (period === '7d') { d.setDate(d.getDate() - 6); return d.getTime() }
  d.setDate(1)
  return d.getTime()
}

export function periodProfit(products: Product[], period: ProfitPeriod, now = Date.now()): number {
  const start = periodStart(period, now)
  let total = 0
  for (const p of products) {
    if (p.deletedAt) continue
    for (const e of saleEvents(p)) {
      if (e.soldAt >= start && e.soldAt <= now) total += e.qty * (e.salePrice - e.costPrice)
    }
  }
  return total
}

export function filterProducts(products: Product[], query: string, filter: StockFilter = 'all'): Product[] {
  const q = query.trim().toLocaleLowerCase()
  return products.filter(p => !p.deletedAt
    && (!q || p.title.toLocaleLowerCase().includes(q) || p.description.toLocaleLowerCase().includes(q))
    && (filter === 'all' || (filter === 'active' ? !isSold(p) : isSold(p))))
}
