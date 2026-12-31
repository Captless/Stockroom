import { webcrypto } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Order, Product, SyncConfig, SyncSnapshot } from '../domain/types'

const products = new Map<string, Product>()
const orders = new Map<string, Order>()
let config: SyncConfig | undefined

vi.mock('../data/repository', () => ({
  getSyncConfig: async () => config,
  setSyncConfig: async (next: SyncConfig) => { config = next },
  deleteSyncConfig: async () => { config = undefined },
  getSyncSnapshot: async (deviceId: string, deviceLabel?: string): Promise<SyncSnapshot> => ({
    format: 2, deviceId, savedAt: Date.now(),
    products: [...products.values()], orders: [...orders.values()], deviceLabel,
  }),
  applySyncSnapshot: async (snapshot: SyncSnapshot) => {
    products.clear(); orders.clear()
    for (const p of snapshot.products) products.set(p.id, p)
    for (const o of snapshot.orders ?? []) orders.set(o.id, o)
  },
}))

import { createSyncCode, joinSync, syncNow } from './client'
import { deriveSyncSecrets, encryptSnapshot } from './crypto'

const original = globalThis.crypto
const product = (id: string): Product => ({
  id, title: id, description: '', costPrice: 100, salePrice: 200, stock: 1, createdAt: 1, updatedAt: 1,
})
const order = (id: string): Order => ({
  id, number: 1, status: 'to-ship', items: [], createdAt: 1, updatedAt: 1,
})

beforeAll(() => { Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true }) })
afterAll(() => { Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true }); vi.unstubAllGlobals() })

describe('sync client', () => {
  it('seeds from remote on first join, rotates device id, and tracks device metadata', async () => {
    config = undefined
    products.clear(); orders.clear()
    const code = await createSyncCode()
    const creatorId = config!.deviceId
    expect(config!.deviceLabel).toBeTruthy()

    const { key, roomId } = await deriveSyncSecrets(code)
    const remoteBlob = await encryptSnapshot(key, {
      format: 2, deviceId: 'generator', savedAt: 10,
      products: [product('p1')], orders: [order('o1')], deviceLabel: 'iPhone',
    })
    const blobs = [{ deviceId: 'generator', blob: remoteBlob, label: 'iPhone', savedAt: 10 }]
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } })
      expect(url).toContain(roomId)
      return new Response(JSON.stringify({ blobs }), { headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    // Stale local data from another room must not leak into the joined room.
    config = { ...config!, code: 'ZZZZ' }
    products.set('stale', product('stale'))
    await joinSync(code)
    expect(config!.deviceId).not.toBe(creatorId)

    const result = await syncNow()
    expect([...products.keys()]).toEqual(['p1'])
    expect([...orders.keys()]).toEqual(['o1'])
    expect(result?.deviceCount).toBe(2)
    expect(result?.devices.map(d => d.label).sort()).toEqual([config!.deviceLabel ?? '', 'iPhone'].sort())
    expect(config!.devices).toHaveLength(2)
  })
})
