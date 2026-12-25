import type { Order, OrderItem } from './types'

export const orderNumber = (n: number): string => `#${String(n).padStart(4, '0')}`

export const orderUnits = (order: Pick<Order, 'items'>): number =>
  order.items.reduce((sum, item) => sum + item.qty, 0)

export const orderTotal = (order: Pick<Order, 'items'>): number =>
  order.items.reduce((sum, item) => sum + item.qty * item.salePrice, 0)

export const orderProfit = (order: Pick<Order, 'items'>): number =>
  order.items.reduce((sum, item) => sum + item.qty * (item.salePrice - item.costPrice), 0)

export const itemProfit = (item: OrderItem): number => item.qty * (item.salePrice - item.costPrice)

export const itemTotal = (item: OrderItem): number => item.qty * item.salePrice

export const isOpenOrder = (order: Order): boolean =>
  (order.status === 'to-ship' || order.status === 'shipped') && !order.deletedAt

export const PAYMENT_WINDOW_MS = 48 * 3_600_000

export const paymentDueAt = (order: Order): number => order.paymentDueAt ?? order.createdAt + PAYMENT_WINDOW_MS

const fmtDuration = (ms: number): string => {
  if (ms < 3_600_000) return `${Math.max(1, Math.floor(ms / 60_000))}m`
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h`
  return `${Math.floor(ms / 86_400_000)}d`
}

export function dueStamp(order: Order, now = Date.now()): string | null {
  if (isPaymentDone(order) || order.status !== 'to-ship' || order.deletedAt) return null
  const remaining = paymentDueAt(order) - now
  return remaining < 0 ? `Overdue ${fmtDuration(-remaining)}` : 'Unpaid'
}

export function keptQtyOf(order: Order, productId: string): number {
  const item = order.items.find(i => i.productId === productId)
  if (!item) return 0
  const outcome = order.returns?.find(r => r.productId === productId)
  return outcome ? outcome.keptQty : item.qty
}

// Realized profit for display/reporting: cancelled = 0, returned/lost count only kept
// units (refund there settles the reversed sale), delivered subtracts any kept-item refund.
export function orderRealizedProfit(order: Order): number {
  if (order.status === 'cancelled' || order.deletedAt) return 0
  if (order.status === 'returned' || order.status === 'lost') {
    return order.items.reduce((sum, item) => sum + keptQtyOf(order, item.productId) * (item.salePrice - item.costPrice), 0)
  }
  return orderProfit(order) - (order.status === 'delivered' ? (order.refund?.amount ?? 0) : 0)
}

export const canCancelOrder = (order: Order): boolean => order.status === 'to-ship' && !order.deletedAt

// Orders already packed or shipped from older versions count as paid.
export const isPaymentDone = (order: Order): boolean =>
  !!order.paidAt || !!order.packedAt || !!order.shippedAt || order.status === 'delivered'

export type OrderAction = 'payment' | 'pack' | 'ship' | 'deliver' | null

export function nextOrderAction(order: Order): OrderAction {
  if (order.deletedAt || order.status === 'cancelled' || order.status === 'delivered' || order.status === 'returned' || order.status === 'lost') return null
  if (!isPaymentDone(order)) return 'payment'
  if (order.status === 'shipped') return 'deliver'
  return order.packedAt ? 'ship' : 'pack'
}

export const actionLabel = (action: Exclude<OrderAction, null>): string => {
  switch (action) {
    case 'payment': return 'Add payment'
    case 'pack': return 'Packed'
    case 'ship': return 'Shipped'
    case 'deliver': return 'Delivered'
  }
}

export const actionAriaLabel = (action: Exclude<OrderAction, null>, number: number): string => {
  const ref = orderNumber(number)
  switch (action) {
    case 'payment': return `Add payment for order ${ref}`
    case 'pack': return `Mark order ${ref} packed`
    case 'ship': return `Mark order ${ref} shipped`
    case 'deliver': return `Mark order ${ref} delivered`
  }
}

export type OrderStepKey = 'payment' | 'packed' | 'shipped' | 'delivered'

export interface OrderStep {
  key: OrderStepKey
  label: string
  done: boolean
  current: boolean
}

const stepDefs: { key: OrderStepKey; label: string }[] = [
  { key: 'payment', label: 'Payment' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'delivered', label: 'Delivered' },
]

export function orderSteps(order: Order): OrderStep[] {
  const done: Record<OrderStepKey, boolean> = {
    payment: isPaymentDone(order),
    packed: !!order.packedAt,
    shipped: !!order.shippedAt || order.status === 'delivered',
    delivered: order.status === 'delivered',
  }
  const currentIndex = stepDefs.findIndex(step => !done[step.key])
  return stepDefs.map((step, i) => ({
    ...step,
    done: done[step.key],
    current: i === currentIndex && order.status !== 'cancelled',
  }))
}

export function orderProgress(order: Order): number {
  if (order.status === 'delivered') return 100
  const steps = orderSteps(order)
  const done = steps.filter(step => step.done).length
  return Math.max(0, Math.min(100, ((done - 1) / (steps.length - 1)) * 100))
}

export function orderStatusLabel(order: Order): string {
  if (order.status === 'cancelled') return 'Cancelled'
  if (order.status === 'lost') return 'Lost'
  if (order.status === 'returned') return order.returns?.some(r => r.keptQty > 0) ? 'Returned · partial' : 'Returned'
  if (order.status === 'delivered') return 'Delivered'
  if (order.status === 'shipped') return 'Shipped'
  if (!isPaymentDone(order)) return 'Awaiting payment'
  return order.packedAt ? 'Packed' : 'To pack'
}

export function formatAge(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts)
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
  return `${Math.floor(diff / 86_400_000)}d`
}
