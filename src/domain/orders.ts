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

export const canMarkShipped = (order: Order): boolean => order.status === 'to-ship' && !order.deletedAt

export const canMarkDelivered = (order: Order): boolean => order.status === 'shipped' && !order.deletedAt

export type OrderAction = 'pack' | 'ship' | 'deliver' | null

export function nextOrderAction(order: Order): OrderAction {
  if (order.deletedAt || order.status === 'cancelled' || order.status === 'delivered') return null
  if (order.status === 'shipped') return 'deliver'
  return order.packedAt ? 'ship' : 'pack'
}

export function orderStatusLabel(order: Order): string {
  if (order.status === 'cancelled') return 'Cancelled'
  if (order.status === 'delivered') return 'Delivered'
  if (order.status === 'shipped') return 'Shipped'
  return order.packedAt ? 'Packed' : 'To pack'
}

export function formatAge(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts)
  if (diff < 60_000) return 'just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
  return `${Math.floor(diff / 86_400_000)}d`
}
