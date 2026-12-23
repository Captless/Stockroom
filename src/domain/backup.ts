import type { Order, Product } from './types'

export interface BackupV5 {
  version: 5
  exportedAt: number
  products: Product[]
  orders: Order[]
}

export interface BackupV4 {
  version: 4
  exportedAt: number
  products: Product[]
}

export type Backup = BackupV5 | BackupV4

export interface BackupContent {
  products: Product[]
  orders: Order[]
}

// v4 backups carry products only; orders start empty on import.
export function normalizeBackup(raw: unknown): BackupContent {
  const backup = raw as { version?: unknown; products?: unknown; orders?: unknown } | null
  if (!backup || (backup.version !== 4 && backup.version !== 5) || !Array.isArray(backup.products)) {
    throw new Error('Invalid backup file…')
  }
  return {
    products: backup.products as Product[],
    orders: Array.isArray(backup.orders) ? backup.orders as Order[] : [],
  }
}
