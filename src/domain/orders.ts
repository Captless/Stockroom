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

export const canCancelOrder = (order: Order): boolean => order.status === 'to-ship' && !order.deletedAt

// Orders already packed or shipped from older versions count as paid.
export const isPaymentDone = (order: Order): boolean =>
  !!order.paidAt || !!order.packedAt || !!order.shippedAt || order.status === 'delivered'

export type OrderAction = 'payment' | 'pack' | 'ship' | 'deliver' | null

export function nextOrderAction(order: Order): OrderAction {
  if (order.deletedAt || order.status === 'cancelled' || order.status === 'delivered') return null
  if (!isPaymentDone(order)) return 'payment'
  if (order.status === 'shipped') return 'deliver'
  return order.packedAt ? 'ship' : 'pack'
}

export const actionLabel = (action: Exclude<OrderAction, null>): string => {
  switch (action) {
    case 'payment': return 'Add payment proof'
    case 'pack': return 'Pack order'
    case 'ship': return 'Ship order'
    case 'deliver': return 'Mark delivered'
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
