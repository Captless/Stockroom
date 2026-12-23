import { describe, expect, it } from 'vitest'
import type { Product, SyncSnapshot } from '../domain/types'
import { mergeSnapshots } from './merge'

const product = (id: string, updatedAt: number, patch: Partial<Product> = {}): Product => ({
  id, title: id, description: '', costPrice: 10000, salePrice: 15000,
  stock: 2, createdAt: 1, updatedAt, ...patch,
})
const snapshot = (deviceId: string, products: Product[]): SyncSnapshot =>
  ({ format: 1, deviceId, savedAt: 0, products })

describe('mergeSnapshots', () => {
  it('keeps the newest version of a product', () => {
    const merged = mergeSnapshots(
      snapshot('a', [product('p1', 10, { salePrice: 15000 })]),
      [snapshot('b', [product('p1', 20, { salePrice: 18000 })])],
    )
    expect(merged.products).toHaveLength(1)
    expect(merged.products[0].salePrice).toBe(18000)
  })

  it('propagates deletions', () => {
    const merged = mergeSnapshots(
      snapshot('a', [product('p1', 10)]),
      [snapshot('b', [product('p1', 20, { deletedAt: 20 })])],
    )
    expect(merged.products[0].deletedAt).toBe(20)
  })

  it('keeps local-only products and stamps local device', () => {
    const merged = mergeSnapshots(
      snapshot('a', [product('p1', 10), product('p2', 10)]),
      [snapshot('b', [product('p1', 20, { stock: 0, soldAt: 20 })])],
    )
    expect(merged.deviceId).toBe('a')
    expect(merged.products.map(p => p.id)).toEqual(['p1', 'p2'])
    expect(merged.products[0].stock).toBe(0)
    expect(merged.products[0].soldAt).toBe(20)
  })
})
