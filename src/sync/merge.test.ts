import { describe, expect, it } from 'vitest'
import type { Order, Product, SyncSnapshot } from '../domain/types'
import { mergeSnapshots } from './merge'

const product = (id: string, updatedAt: number, patch: Partial<Product> = {}): Product => ({
  id, title: id, description: '', costPrice: 10000, salePrice: 15000,
  stock: 2, createdAt: 1, updatedAt, ...patch,
})
const order = (id: string, updatedAt: number, patch: Partial<Order> = {}): Order => ({
  id, number: 1, status: 'to-ship', items: [], createdAt: 1, updatedAt, ...patch,
})
const snapshot = (deviceId: string, products: Product[], orders?: Order[]): SyncSnapshot =>
  ({ format: orders ? 2 : 1, deviceId, savedAt: 0, products, orders })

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

  it('merges orders newest-wins and propagates order deletions', () => {
    const merged = mergeSnapshots(
      snapshot('a', [], [order('o1', 10, { status: 'to-ship' })]),
      [snapshot('b', [], [order('o1', 20, { status: 'delivered', deletedAt: 20 }), order('o2', 15)])],
    )
    expect(merged.format).toBe(2)
    expect(merged.orders?.map(o => o.id)).toEqual(['o1', 'o2'])
    expect(merged.orders?.[0].status).toBe('delivered')
    expect(merged.orders?.[0].deletedAt).toBe(20)
  })

  it('keeps local orders when merging a legacy products-only remote', () => {
    const merged = mergeSnapshots(
      snapshot('a', [product('p1', 10)], [order('o1', 10)]),
      [snapshot('b', [product('p1', 20, { stock: 5 })])],
    )
    expect(merged.products[0].stock).toBe(5)
    expect(merged.orders?.map(o => o.id)).toEqual(['o1'])
  })
})
