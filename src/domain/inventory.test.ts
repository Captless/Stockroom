import { describe, expect, it } from 'vitest'
import type { Product } from './types'
import { applyOrderCancel, applySale, applySettlement, applyUndoSale, coverImage, filterProducts, hasSales, isSold, isValidProduct, isValidSellQty, lastSaleEvent, moveImage, periodProfit, productImages, productProfit, saleEvents, soldQty } from './inventory'

const product = (id: string, patch: Partial<Product> = {}): Product => ({
  id, title: id, description: '', costPrice: 10000, salePrice: 15000,
  stock: 2, createdAt: 1, updatedAt: 1, ...patch,
})

describe('inventory', () => {
  it('validates product fields', () => {
    expect(isValidProduct(product('p'))).toBe(true)
    expect(isValidProduct({ ...product('p'), title: '  ' })).toBe(false)
    expect(isValidProduct({ ...product('p'), costPrice: 0 })).toBe(false)
    expect(isValidProduct({ ...product('p'), salePrice: -1 })).toBe(false)
    expect(isValidProduct({ ...product('p'), stock: 1.5 })).toBe(false)
    expect(isValidProduct({ ...product('p'), stock: 0 })).toBe(true)
    expect(isValidProduct({ ...product('p'), salePrice: 5000 })).toBe(true)
  })

  it('derives sold status and profit', () => {
    expect(isSold(product('p'))).toBe(false)
    expect(isSold(product('p', { stock: 0 }))).toBe(true)
    expect(isSold(product('p', { soldAt: 5 }))).toBe(true)
    expect(productProfit(product('p'))).toBe(5000)
    expect(productProfit(product('p', { salePrice: 7000 }))).toBe(-3000)
  })

  it('validates sale quantities and decrements stock, marking sold only at zero', () => {
    expect(isValidSellQty(0, 3)).toBe(false)
    expect(isValidSellQty(4, 3)).toBe(false)
    expect(isValidSellQty(1.5, 3)).toBe(false)
    expect(isValidSellQty(2, 3)).toBe(true)
    const partial = applySale(product('p', { stock: 3 }), 2, 10)
    expect(partial.stock).toBe(1)
    expect(isSold(partial)).toBe(false)
    expect(partial.lastSaleQty).toBe(2)
    const final = applySale(partial, 1, 20)
    expect(final.stock).toBe(0)
    expect(isSold(final)).toBe(true)
    expect(final.soldAt).toBe(20)
    expect(() => applySale(final, 1, 30)).toThrow()
  })

  it('accumulates sold units and undoes only the last sale batch', () => {
    let p = product('p', { stock: 12 })
    p = applySale(p, 1, 10)
    expect(soldQty(p)).toBe(1)
    expect(p.stock).toBe(11)
    p = applySale(p, 3, 20)
    expect(soldQty(p)).toBe(4)
    expect(p.stock).toBe(8)
    const undone = applyUndoSale(p, 30)
    expect(undone.stock).toBe(11)
    expect(soldQty(undone)).toBe(1)
    const undoneAll = applyUndoSale(undone, 40)
    expect(undoneAll.stock).toBe(12)
    expect(soldQty(undoneAll)).toBe(0)
    expect(undoneAll.sales).toBeUndefined()
  })

  it('restores stock for legacy last-sale products', () => {
    const legacy = product('legacy', { stock: 0, soldAt: 5, lastSaleQty: 4, lastSaleAt: 5 })
    expect(soldQty(legacy)).toBe(4)
    expect(applyUndoSale(legacy, 20).stock).toBe(4)
    const old = product('old', { stock: 0, soldAt: 5 })
    expect(soldQty(old)).toBe(1)
    expect(applyUndoSale(old, 20).stock).toBe(1)
    const marked = product('marked', { stock: 3, soldAt: 5 })
    expect(saleEvents(marked)).toEqual([])
    expect(applyUndoSale(marked, 20).stock).toBe(3)
  })

  it('tags order sales and restores stock when the order is cancelled', () => {
    let p = product('p', { stock: 5 })
    p = applySale(p, 2, 10, 'order-a')
    expect(lastSaleEvent(p)?.orderId).toBe('order-a')
    p = applySale(p, 1, 20, 'order-b')
    p = applySale(p, 1, 30, 'order-a')
    expect(p.stock).toBe(1)
    const cancelled = applyOrderCancel(p, 'order-a', 40)
    expect(cancelled.stock).toBe(4)
    expect(soldQty(cancelled)).toBe(1)
    expect(saleEvents(cancelled).map(e => e.orderId)).toEqual(['order-b'])
    expect(lastSaleEvent(cancelled)?.qty).toBe(1)
    expect(applyOrderCancel(cancelled, 'missing', 50)).toBe(cancelled)
  })

  it('settles partial returns per order without touching other sales', () => {
    let p = product('p', { stock: 5 })
    p = applySale(p, 2, 10, 'order-a')
    p = applySale(p, 1, 20, 'order-b')
    const returned = applySettlement(p, 'order-a', 1, 1, 30)
    expect(returned.stock).toBe(3)
    expect(saleEvents(returned).map(e => `${e.orderId}:${e.qty}`)).toEqual(['order-a:1', 'order-b:1'])
    const lost = applySettlement(returned, 'order-b', 1, 0, 40)
    expect(lost.stock).toBe(3)
    expect(saleEvents(lost).map(e => e.orderId)).toEqual(['order-a'])
    expect(lastSaleEvent(lost)?.qty).toBe(1)
  })

  it('computes period profit from recorded sale prices and timestamps', () => {
    const now = new Date(2026, 11, 23, 15, 0, 0).getTime()
    const day = 86_400_000
    const a = applySale(product('a', { stock: 4 }), 1, now - 2 * day)           // +5000
    const b = applySale(product('b', { stock: 4 }), 2, now - 10 * day)          // +10000
    const c = applySale(product('c', { stock: 4 }), 1, now - 40 * day)          // +5000
    // Editing prices later must not rewrite history.
    const edited: Product = { ...a, salePrice: 30000, costPrice: 10000 }
    const items = [edited, b, c, { ...product('gone', { deletedAt: 1 }), sales: [{ qty: 9, salePrice: 50000, costPrice: 0, soldAt: now }] }]
    expect(periodProfit(items, 'today', now)).toBe(0)
    expect(periodProfit(items, '7d', now)).toBe(5000)
    expect(periodProfit(items, 'month', now)).toBe(15000)
    expect(periodProfit(items, 'all', now)).toBe(20000)
    const loss = applySale(product('loss', { stock: 2, salePrice: 7000 }), 1, now)
    expect(periodProfit([loss], 'today', now)).toBe(-3000)
  })

  it('filters by title or description and sold status only', () => {
    const products = [
      product('a', { title: 'Denim Jacket', description: 'blue vintage' }),
      product('b', { title: 'Canvas Tote', description: 'denim straps', stock: 0 }),
      product('c', { title: 'Leather Boots', description: 'size 9', soldAt: 9 }),
      product('d', { title: 'Hidden', deletedAt: 9 }),
    ]
    expect(filterProducts(products, 'DENIM').map(p => p.id)).toEqual(['a', 'b'])
    expect(filterProducts(products, 'DENIM', 'active').map(p => p.id)).toEqual(['a'])
    expect(filterProducts(products, '', 'active').map(p => p.id)).toEqual(['a'])
    expect(filterProducts(products, '', 'sold').map(p => p.id)).toEqual(['b', 'c'])
    expect(filterProducts(products, 'none').map(p => p.id)).toEqual([])
  })

  it('reorders images without mutating the original list', () => {
    const images = ['a', 'b', 'c']
    expect(moveImage(images, 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moveImage(images, 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moveImage(images, 1, 1)).toBe(images)
    expect(moveImage(images, -1, 0)).toBe(images)
    expect(moveImage(images, 0, 3)).toBe(images)
    expect(images).toEqual(['a', 'b', 'c'])
  })

  it('treats partially sold products as sold for filtering but not for badges', () => {
    const partial = applySale(product('partial', { stock: 12 }), 1, 10)
    expect(isSold(partial)).toBe(false)
    expect(hasSales(partial)).toBe(true)
    expect(filterProducts([partial], '', 'sold')).toEqual([])
    expect(filterProducts([partial], '', 'active').map(p => p.id)).toEqual(['partial'])
    const done = applySale(partial, 11, 20)
    expect(hasSales(done)).toBe(true)
    expect(hasSales(product('fresh'))).toBe(false)
    expect(filterProducts([partial], '', 'active').map(p => p.id)).toEqual(['partial'])
    expect(filterProducts([partial], '', 'sold')).toEqual([])
    expect(filterProducts([done], '', 'sold').map(p => p.id)).toEqual(['partial'])
  })

  it('uses first uploaded image as cover and falls back to legacy image', () => {
    expect(productImages(product('none'))).toEqual([])
    expect(coverImage(product('none'))).toBeUndefined()
    expect(productImages(product('legacy', { image: 'a' }))).toEqual(['a'])
    expect(coverImage(product('legacy', { image: 'a' }))).toBe('a')
    expect(productImages(product('multi', { image: 'old', images: ['first', 'second'] }))).toEqual(['first', 'second'])
    expect(coverImage(product('multi', { image: 'old', images: ['first', 'second'] }))).toBe('first')
  })
})
