import { db, uid } from './db'
import type { Order, OrderItem, PaymentDetails, Product, SyncConfig, SyncSnapshot } from '../domain/types'
import { normalizeBackup, type BackupV5 } from '../domain/backup'
import { applyOrderCancel, applySale, applySettlement, applyUndoSale, isSold, isValidProduct, isValidSellQty } from '../domain/inventory'
import { PAYMENT_WINDOW_MS, paymentDueAt } from '../domain/orders'

const now = () => Date.now()
const clean = (value?: string) => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export const listProducts = async (): Promise<Product[]> =>
  (await db.products.toArray())
    .filter(p => !p.deletedAt)
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))

export const listOrders = async (): Promise<Order[]> =>
  (await db.orders.toArray())
    .filter(o => !o.deletedAt)
    .sort((a, b) => b.number - a.number)

export interface ProductInput {
  title: string
  description: string
  images?: string[]
  image?: string
  costPrice: number
  salePrice: number
  stock: number
}

export async function saveProduct(input: ProductInput, id?: string) {
  if (!isValidProduct(input)) throw new Error('Enter valid product details…')
  const cleanTitle = input.title.trim()
  const cleanDescription = input.description.trim()
  const images = input.images?.length ? input.images : input.image ? [input.image] : undefined
  const t = now()
  const existing = id ? await db.products.get(id) : undefined
  if (id && !existing) throw new Error('Product not found…')
  const restocked = !!existing && existing.stock === 0 && input.stock > 0
  const product: Product = {
    id: existing?.id ?? uid(),
    title: cleanTitle,
    description: cleanDescription,
    images,
    costPrice: input.costPrice,
    salePrice: input.salePrice,
    stock: input.stock,
    soldAt: restocked ? undefined : existing ? existing.soldAt : (input.stock === 0 ? t : undefined),
    lastSaleQty: restocked ? undefined : existing?.lastSaleQty,
    lastSaleAt: restocked ? undefined : existing?.lastSaleAt,
    sales: existing?.sales,
    createdAt: existing?.createdAt ?? t,
    updatedAt: t,
  }
  await db.products.put(product)
  return product
}

export interface CheckoutLine {
  productId: string
  qty: number
}

export interface BuyerInput {
  customer?: string
  platform?: string
  contact?: string
  note?: string
}

// One checkout creates one order and decrements stock immediately.
export async function checkout(lines: CheckoutLine[], buyer: BuyerInput = {}): Promise<Order> {
  const merged = new Map<string, number>()
  for (const line of lines) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.qty)
  if (!merged.size) throw new Error('Add at least one item…')

  return db.transaction('rw', db.products, db.orders, async () => {
    const t = now()
    const items: OrderItem[] = []
    for (const [productId, qty] of merged) {
      const product = await db.products.get(productId)
      if (!product || product.deletedAt) throw new Error('Product not found…')
      if (!isValidSellQty(qty, product.stock)) throw new Error(`${product.title}: enter a quantity from 1 to ${product.stock}…`)
      items.push({ productId, title: product.title, qty, salePrice: product.salePrice, costPrice: product.costPrice })
    }

    const highest = (await db.orders.toArray()).reduce((max, order) => Math.max(max, order.number), 0)
    const order: Order = {
      id: uid(),
      number: highest + 1,
      status: 'to-ship',
      items,
      customer: clean(buyer.customer),
      platform: clean(buyer.platform),
      contact: clean(buyer.contact),
      note: clean(buyer.note),
      paymentDueAt: t + PAYMENT_WINDOW_MS,
      createdAt: t,
      updatedAt: t,
    }

    for (const item of items) {
      const product = await db.products.get(item.productId)
      if (!product) throw new Error('Product not found…')
      await db.products.put(applySale(product, item.qty, t, order.id))
    }
    await db.orders.put(order)
    return order
  })
}

export async function markOrderPacked(id: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status !== 'to-ship') return
  const t = now()
  await db.orders.put({ ...order, packedAt: order.packedAt ?? t, updatedAt: t })
}

export async function markOrderShipped(id: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status !== 'to-ship') return
  const t = now()
  await db.orders.put({
    ...order,
    status: 'shipped',
    packedAt: order.packedAt ?? t,
    shippedAt: t,
    updatedAt: t,
  })
}

export async function markOrderDelivered(id: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status !== 'shipped') return
  const t = now()
  await db.orders.put({ ...order, status: 'delivered', deliveredAt: t, updatedAt: t })
}

// Cancel restores every item's stock and removes the order's sale events (and profit).
export async function cancelOrder(id: string) {
  await db.transaction('rw', db.products, db.orders, async () => {
    const order = await db.orders.get(id)
    if (!order || order.deletedAt || order.status === 'cancelled') return
    if (order.status !== 'to-ship') throw new Error('Shipped orders cannot be cancelled…')
    const t = now()
    for (const item of order.items) {
      const product = await db.products.get(item.productId)
      if (!product) continue
      await db.products.put(applyOrderCancel(product, order.id, t))
    }
    await db.orders.put({ ...order, status: 'cancelled', cancelledAt: t, updatedAt: t })
  })
}

export async function confirmOrderPayment(id: string, paymentProof: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status === 'cancelled') return
  if (!paymentProof) throw new Error('Attach a payment proof first…')
  const t = now()
  await db.orders.put({ ...order, paymentProof, paidAt: order.paidAt ?? t, updatedAt: t })
}

export interface OrderDetailsInput {
  customer?: string
  platform?: string
  contact?: string
  note?: string
  tracking?: string
}

export async function updateOrderDetails(id: string, input: OrderDetailsInput) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt) return
  await db.orders.put({
    ...order,
    customer: clean(input.customer),
    platform: clean(input.platform),
    contact: clean(input.contact),
    note: clean(input.note),
    tracking: clean(input.tracking) ?? order.tracking,
    updatedAt: now(),
  })
}

// Set or clear the tracking number (clean: trims; empty clears).
export async function updateOrderTracking(id: string, tracking?: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt) return
  await db.orders.put({ ...order, tracking: clean(tracking), updatedAt: now() })
}

export async function extendPaymentDue(id: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status !== 'to-ship') return
  const t = now()
  await db.orders.put({ ...order, paymentDueAt: Math.max(t, paymentDueAt(order)) + PAYMENT_WINDOW_MS, updatedAt: t })
}

export interface ItemResolutionInput {
  productId: string
  reverseQty: number
  restockQty: number
}

export interface ResolveOrderInput {
  status: 'cancelled' | 'returned' | 'lost'
  reason: string
  note?: string
  refund?: { amount: number; method?: string; proof?: string }
  items: ItemResolutionInput[]
}

// Applies an exception outcome atomically: reverses sale quantities (profit follows),
// restocks only resellable units, and records refund/resolution on the order.
export async function resolveOrder(id: string, input: ResolveOrderInput) {
  await db.transaction('rw', db.products, db.orders, async () => {
    const order = await db.orders.get(id)
    if (!order || order.deletedAt) throw new Error('Order not found…')
    if (order.status === 'cancelled' || order.status === 'returned' || order.status === 'lost') {
      throw new Error('Order is already closed…')
    }
    if (input.status === 'cancelled' && order.status !== 'to-ship') throw new Error('Shipped orders cannot be cancelled…')
    if (input.status === 'returned' && order.status !== 'delivered') throw new Error('Only delivered orders can be returned…')
    if (input.status === 'lost' && order.status !== 'shipped' && order.status !== 'delivered') {
      throw new Error('Only shipped orders can be marked lost…')
    }
    const t = now()
    const byProduct = new Map(input.items.map(i => [i.productId, i]))
    for (const item of order.items) {
      const resolution = byProduct.get(item.productId)
      if (!resolution || resolution.reverseQty <= 0) continue
      const product = await db.products.get(item.productId)
      if (!product) continue
      await db.products.put(applySettlement(product, order.id, resolution.reverseQty, resolution.restockQty, t))
    }
    const returns = input.status === 'cancelled' ? order.returns : order.items.map(item => {
      const r = byProduct.get(item.productId)
      const reverseQty = r?.reverseQty ?? 0
      const restockedQty = r?.restockQty ?? 0
      return {
        productId: item.productId,
        qty: item.qty,
        restockedQty,
        writtenOffQty: input.status === 'lost' ? 0 : Math.max(0, reverseQty - restockedQty),
        lostQty: input.status === 'lost' ? reverseQty : 0,
        keptQty: Math.max(0, item.qty - reverseQty),
      }
    })
    await db.orders.put({
      ...order,
      status: input.status,
      cancelledAt: input.status === 'cancelled' ? t : order.cancelledAt,
      refund: input.refund && input.refund.amount > 0
        ? { amount: input.refund.amount, method: clean(input.refund.method), proof: input.refund.proof, refundedAt: t, note: clean(input.note) }
        : order.refund,
      resolution: { reason: input.reason, note: clean(input.note) },
      returns,
      updatedAt: t,
    })
  })
}

// Kept-item refund: sale stays delivered, refund recorded as a profit adjustment.
export async function recordOrderRefund(id: string, refund: { amount: number; method?: string; proof?: string; reason: string; note?: string }) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status !== 'delivered') throw new Error('Only delivered orders can be refunded…')
  const t = now()
  await db.orders.put({
    ...order,
    refund: { amount: refund.amount, method: clean(refund.method), proof: refund.proof, refundedAt: t, note: clean(refund.note) },
    resolution: { reason: refund.reason, note: clean(refund.note) },
    updatedAt: t,
  })
}

export async function undoSale(id: string) {
  const product = await db.products.get(id)
  if (!product || product.deletedAt || !isSold(product)) return
  await db.products.put(applyUndoSale(product))
}

export async function deleteProduct(id: string) {
  const t = now()
  await db.products.update(id, { deletedAt: t, updatedAt: t })
}

export async function exportData(): Promise<BackupV5> {
  const [products, orders] = await Promise.all([db.products.toArray(), db.orders.toArray()])
  return { version: 5, exportedAt: now(), products, orders }
}

export async function clearAllData() {
  await db.transaction('rw', db.products, db.orders, async () => {
    await db.products.clear()
    await db.orders.clear()
  })
}

export async function importData(backup: unknown, mode: 'merge' | 'replace') {
  const { products, orders } = normalizeBackup(backup)
  await db.transaction('rw', db.products, db.orders, async () => {
    if (mode === 'replace') {
      await db.products.clear()
      await db.orders.clear()
    }
    await db.products.bulkPut(products)
    await db.orders.bulkPut(orders)
  })
}

export const getSetting = async <T,>(key: string): Promise<T | undefined> =>
  ((await db.settings.get(key))?.value as T | undefined)

export const setSetting = async <T,>(key: string, value: T) => {
  await db.settings.put({ key, value })
}

export const deleteSetting = async (key: string) => {
  await db.settings.delete(key)
}

export const getSyncConfig = () => getSetting<SyncConfig>('sync')
export const setSyncConfig = (config: SyncConfig) => setSetting('sync', config)
export const deleteSyncConfig = () => deleteSetting('sync')

export const getPaymentDetails = () => getSetting<PaymentDetails>('payment')
export const setPaymentDetails = (details: PaymentDetails) => setSetting('payment', details)

export async function getSyncSnapshot(deviceId: string, deviceLabel?: string): Promise<SyncSnapshot> {
  const [products, orders] = await Promise.all([db.products.toArray(), db.orders.toArray()])
  return { format: 2, deviceId, savedAt: now(), products, orders, deviceLabel }
}

export async function applySyncSnapshot(snapshot: SyncSnapshot) {
  if ((snapshot?.format !== 1 && snapshot?.format !== 2) || !Array.isArray(snapshot.products)) {
    throw new Error('Invalid sync data…')
  }
  const orders = snapshot.format === 2 && Array.isArray(snapshot.orders) ? snapshot.orders : []
  await db.transaction('rw', db.products, db.orders, async () => {
    await db.products.clear()
    await db.products.bulkPut(snapshot.products)
    await db.orders.clear()
    await db.orders.bulkPut(orders)
  })
}
