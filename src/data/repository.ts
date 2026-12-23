import { db, uid } from './db'
import type { Product, SyncConfig, SyncSnapshot } from '../domain/types'
import { applySale, applyUndoSale, isSold, isValidProduct } from '../domain/inventory'

const now = () => Date.now()

export const listProducts = async (): Promise<Product[]> =>
  (await db.products.toArray())
    .filter(p => !p.deletedAt)
    .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))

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

export async function sellProduct(id: string, qty: number) {
  const product = await db.products.get(id)
  if (!product || product.deletedAt) return
  await db.products.put(applySale(product, qty))
}

export async function sellProducts(items: { id: string; qty: number }[]): Promise<number> {
  let count = 0
  await db.transaction('rw', db.products, async () => {
    const t = now()
    for (const item of items) {
      const product = await db.products.get(item.id)
      if (!product || product.deletedAt) throw new Error('Product not found…')
      await db.products.put(applySale(product, item.qty, t))
      count++
    }
  })
  return count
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

export interface Backup {
  version: 4
  exportedAt: number
  products: Product[]
}

export async function exportData(): Promise<Backup> {
  const products = await db.products.toArray()
  return { version: 4, exportedAt: now(), products }
}

export async function clearAllData() {
  await db.transaction('rw', db.products, async () => {
    await db.products.clear()
  })
}

export async function importData(backup: Backup, mode: 'merge' | 'replace') {
  if (!backup || backup.version !== 4 || !Array.isArray(backup.products)) throw new Error('Invalid backup file…')
  await db.transaction('rw', db.products, async () => {
    if (mode === 'replace') await db.products.clear()
    await db.products.bulkPut(backup.products)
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
