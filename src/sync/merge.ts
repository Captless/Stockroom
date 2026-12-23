import type { Product, SyncSnapshot } from '../domain/types'

const newest = <T extends { updatedAt: number }>(a: T, b: T): T => b.updatedAt > a.updatedAt ? b : a

export function mergeSnapshots(local: SyncSnapshot, remotes: SyncSnapshot[]): SyncSnapshot {
  const snapshots = [local, ...remotes]
  const stamp = Date.now()

  const byId = new Map<string, Product>()
  for (const snapshot of snapshots) for (const product of snapshot.products) {
    const current = byId.get(product.id)
    if (!current || newest(current, product) === product) byId.set(product.id, product)
  }

  return {
    format: 1,
    deviceId: local.deviceId,
    savedAt: stamp,
    products: [...byId.values()].sort((a, b) => a.id.localeCompare(b.id)),
  }
}
