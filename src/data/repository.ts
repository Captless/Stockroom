import { db, uid } from './db'
import type { Order, OrderItem, PaymentDetails, Product, SyncConfig, SyncSnapshot } from '../domain/types'
import { normalizeBackup, type BackupV5 } from '../domain/backup'
import { applyOrderCancel, applySale, applyUndoSale, isSold, isValidProduct, isValidSellQty } from '../domain/inventory'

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

export async function markOrderShipped(id: string, tracking?: string) {
  const order = await db.orders.get(id)
  if (!order || order.deletedAt || order.status !== 'to-ship') return
  const t = now()
  await db.orders.put({
    ...order,
    status: 'shipped',
    packedAt: order.packedAt ?? t,
    shippedAt: t,
    tracking: clean(tracking) ?? order.tracking,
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

export async function getSyncSnapshot(deviceId: string): Promise<SyncSnapshot> {
  const products = await db.products.toArray()
  return { format: 1, deviceId, savedAt: now(), products }
}

export async function applySyncSnapshot(snapshot: SyncSnapshot) {
  if (snapshot?.format !== 1 || !Array.isArray(snapshot.products)) {
    throw new Error('Invalid sync data…')
  }
  await db.transaction('rw', db.products, async () => {
    await db.products.clear()
    await db.products.bulkPut(snapshot.products)
  })
}
