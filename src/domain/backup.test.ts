import { describe, expect, it } from 'vitest'
import { normalizeBackup } from './backup'
import type { Order, Product } from './types'

const product: Product = { id: 'p1', title: 'Jacket', description: '', costPrice: 100, salePrice: 200, stock: 1, createdAt: 1, updatedAt: 1 }
const order: Order = { id: 'o1', number: 1, status: 'to-ship', items: [], createdAt: 1, updatedAt: 1 }

describe('normalizeBackup', () => {
  it('imports v4 backups with no orders', () => {
    expect(normalizeBackup({ version: 4, exportedAt: 1, products: [product] })).toEqual({ products: [product], orders: [] })
  })

  it('keeps orders from v5 backups', () => {
    expect(normalizeBackup({ version: 5, exportedAt: 1, products: [product], orders: [order] })).toEqual({ products: [product], orders: [order] })
  })

  it('rejects unknown versions and missing products', () => {
    expect(() => normalizeBackup({ version: 3, products: [] })).toThrow()
    expect(() => normalizeBackup({ version: 5, orders: [] })).toThrow()
    expect(() => normalizeBackup(null)).toThrow()
  })
})
