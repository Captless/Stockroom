import { describe, expect, it } from 'vitest'
import type { Order } from './types'
import { actionAriaLabel, actionLabel, canCancelOrder, dueStamp, formatAge, nextOrderAction, orderNumber, orderProgress, orderProfit, orderRealizedProfit, orderStatusLabel, orderSteps, orderTotal, orderUnits, paymentDueAt } from './orders'
import { formatDateTime } from './money'

const order = (patch: Partial<Order> = {}): Order => ({
  id: 'o1',
  number: 1,
  status: 'to-ship',
  items: [
    { productId: 'p1', title: 'Jacket', qty: 2, salePrice: 15000, costPrice: 10000 },
    { productId: 'p2', title: 'Tote', qty: 1, salePrice: 8000, costPrice: 5000 },
  ],
  createdAt: 1,
  updatedAt: 1,
  ...patch,
})

describe('orders', () => {
  it('formats order numbers and sums units, totals and profit', () => {
    expect(orderNumber(1)).toBe('#0001')
    expect(orderNumber(123)).toBe('#0123')
    expect(orderUnits(order())).toBe(3)
    expect(orderTotal(order())).toBe(38000)
    expect(orderProfit(order())).toBe(13000)
  })

  it('advances payment -> packed -> shipped -> delivered and stops at terminals', () => {
    const fresh = order()
    expect(nextOrderAction(fresh)).toBe('payment')
    expect(nextOrderAction({ ...fresh, paidAt: 4 })).toBe('pack')
    expect(nextOrderAction({ ...fresh, paidAt: 4, packedAt: 5 })).toBe('ship')
    expect(nextOrderAction({ ...fresh, paidAt: 4, packedAt: 5, status: 'shipped', shippedAt: 6 })).toBe('deliver')
    expect(nextOrderAction({ ...fresh, status: 'delivered' })).toBeNull()
    expect(nextOrderAction({ ...fresh, status: 'cancelled' })).toBeNull()
  })

  it('derives rail steps and progress from timestamps', () => {
    const fresh = order()
    expect(orderSteps(fresh).map(s => s.done)).toEqual([false, false, false, false])
    expect(orderSteps(fresh)[0].current).toBe(true)
    expect(orderProgress(fresh)).toBe(0)
    const paid = order({ paidAt: 4 })
    expect(orderSteps(paid).map(s => s.done)).toEqual([true, false, false, false])
    expect(orderSteps(paid)[1].current).toBe(true)
    expect(orderProgress(paid)).toBe(0)
    const packed = order({ paidAt: 4, packedAt: 5 })
    expect(orderProgress(packed)).toBeCloseTo(100 / 3)
    const shipped = order({ paidAt: 4, packedAt: 5, shippedAt: 6, status: 'shipped' })
    expect(orderProgress(shipped)).toBeCloseTo(200 / 3)
    expect(orderProgress(order({ status: 'delivered', paidAt: 4, packedAt: 5, shippedAt: 6, deliveredAt: 7 }))).toBe(100)
  })

  it('labels order actions short with full accessible names', () => {
    expect(actionLabel('payment')).toBe('Add payment')
    expect(actionLabel('pack')).toBe('Packed')
    expect(actionLabel('ship')).toBe('Shipped')
    expect(actionLabel('deliver')).toBe('Delivered')
    expect(actionAriaLabel('payment', 7)).toBe('Add payment for order #0007')
    expect(actionAriaLabel('pack', 7)).toBe('Mark order #0007 packed')
    expect(actionAriaLabel('ship', 7)).toBe('Mark order #0007 shipped')
    expect(actionAriaLabel('deliver', 7)).toBe('Mark order #0007 delivered')
  })

  it('only cancels open orders and labels status', () => {
    expect(canCancelOrder(order())).toBe(true)
    expect(canCancelOrder(order({ packedAt: 5 }))).toBe(true)
    expect(canCancelOrder(order({ status: 'shipped' }))).toBe(false)
    expect(canCancelOrder(order({ status: 'cancelled' }))).toBe(false)
    expect(orderStatusLabel(order())).toBe('Awaiting payment')
    expect(orderStatusLabel(order({ paidAt: 4 }))).toBe('To pack')
    expect(orderStatusLabel(order({ paidAt: 4, packedAt: 5 }))).toBe('Packed')
    expect(orderStatusLabel(order({ status: 'shipped' }))).toBe('Shipped')
    expect(orderStatusLabel(order({ status: 'delivered' }))).toBe('Delivered')
    expect(orderStatusLabel(order({ status: 'cancelled' }))).toBe('Cancelled')
  })

  it('stamps unpaid and overdue orders by payment due date', () => {
    const now = 1_000_000_000
    const unpaid = order({ createdAt: now - 3_600_000 })
    expect(dueStamp(unpaid, now)).toBe(`Due ${formatDateTime(paymentDueAt(unpaid))}`)
    const overdueOrder = order({ createdAt: now - 72 * 3_600_000 })
    expect(dueStamp(overdueOrder, now)).toBe(`Overdue · due ${formatDateTime(paymentDueAt(overdueOrder))}`)
    expect(dueStamp(order({ createdAt: now - 72 * 3_600_000, paidAt: now - 3_600_000 }), now)).toBeNull()
    const futureDue = order({ createdAt: now - 72 * 3_600_000, paymentDueAt: now + 3_600_000 })
    expect(dueStamp(futureDue, now)).toBe(`Due ${formatDateTime(paymentDueAt(futureDue))}`)
  })

  it('computes realized profit by outcome', () => {
    expect(orderRealizedProfit(order({ status: 'delivered' }))).toBe(13000)
    expect(orderRealizedProfit(order({ status: 'delivered', refund: { amount: 1000 } }))).toBe(12000)
    expect(orderRealizedProfit(order({ status: 'cancelled' }))).toBe(0)
    expect(orderRealizedProfit(order({
      status: 'returned',
      refund: { amount: 23000 },
      returns: [
        { productId: 'p1', qty: 2, restockedQty: 1, writtenOffQty: 0, lostQty: 0, keptQty: 1 },
        { productId: 'p2', qty: 1, restockedQty: 0, writtenOffQty: 1, lostQty: 0, keptQty: 0 },
      ],
    }))).toBe(5000)
    expect(orderRealizedProfit(order({
      status: 'lost',
      returns: [
        { productId: 'p1', qty: 2, restockedQty: 0, writtenOffQty: 0, lostQty: 2, keptQty: 0 },
        { productId: 'p2', qty: 1, restockedQty: 0, writtenOffQty: 0, lostQty: 0, keptQty: 1 },
      ],
    }))).toBe(3000)
  })

  it('formats waiting ages', () => {
    const now = 1_000_000_000
    expect(formatAge(now - 30_000, now)).toBe('just now')
    expect(formatAge(now - 5 * 60_000, now)).toBe('5m')
    expect(formatAge(now - 3 * 3_600_000, now)).toBe('3h')
    expect(formatAge(now - 2 * 86_400_000, now)).toBe('2d')
  })
})
