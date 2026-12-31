import type { Order, Product, SyncSnapshot } from '../domain/types'

const newest = <T extends { updatedAt: number }>(a: T, b: T): T => b.updatedAt > a.updatedAt ? b : a

export function mergeSnapshots(local: SyncSnapshot, remotes: SyncSnapshot[]): SyncSnapshot {
  const snapshots = [local, ...remotes]
  const stamp = Date.now()

  const byProduct = new Map<string, Product>()
  for (const snapshot of snapshots) for (const product of snapshot.products) {
    const current = byProduct.get(product.id)
    if (!current || newest(current, product) === product) byProduct.set(product.id, product)
  }

  const byOrder = new Map<string, Order>()
  for (const snapshot of snapshots) for (const order of snapshot.orders ?? []) {
    const current = byOrder.get(order.id)
    if (!current || newest(current, order) === order) byOrder.set(order.id, order)
  }

  return {
    format: 2,
    deviceId: local.deviceId,
    savedAt: stamp,
    products: [...byProduct.values()].sort((a, b) => a.id.localeCompare(b.id)),
    orders: [...byOrder.values()].sort((a, b) => a.id.localeCompare(b.id)),
  }
}
