import type { SyncBlob, SyncConfig, SyncSnapshot } from '../domain/types'
import { applySyncSnapshot, deleteSyncConfig, getSyncConfig, getSyncSnapshot, setSyncConfig } from '../data/repository'
import { decryptSnapshot, deriveSyncSecrets, encryptSnapshot, generateSyncCode, isValidSyncCode, normalizeSyncCode } from './crypto'
import { mergeSnapshots } from './merge'
import { SYNC_ENABLED } from './config'

const API = import.meta.env.VITE_SYNC_API ?? '/api/sync'

export interface SyncResult {
  deviceCount: number
  savedAt: number
}

let inFlight: Promise<SyncResult | null> | null = null

const newDeviceId = () => crypto.randomUUID().replace(/-/g, '')

async function readSyncJson<T>(response: Response): Promise<T> {
  const type = response.headers.get('content-type') ?? ''
  if (!type.toLowerCase().includes('application/json')) {
    throw new Error('Sync server is not available. Check the Cloudflare deployment.')
  }
  let data: unknown
  try { data = JSON.parse(await response.text()) }
  catch { throw new Error('Sync server returned an unexpected response.') }
  if (!response.ok) {
    const message = data && typeof data === 'object' && 'error' in data ? String((data as { error?: unknown }).error ?? '') : ''
    throw new Error(message || 'Sync service unavailable…')
  }
  return data as T
}

export async function createSyncCode(): Promise<string> {
  const code = generateSyncCode()
  await setSyncConfig({ code, deviceId: newDeviceId(), createdAt: Date.now() })
  return code
}

export async function attemptSync(): Promise<SyncResult | null> {
  const config = await getSyncConfig()
  if (!config) return null
  return syncNow()
}

export async function joinSync(input: string): Promise<string> {
  if (!isValidSyncCode(input)) throw new Error('Enter a valid sync code…')
  const current = await getSyncConfig()
  const config: SyncConfig = {
    code: normalizeSyncCode(input),
    deviceId: current?.deviceId ?? newDeviceId(),
    createdAt: current?.createdAt ?? Date.now(),
    lastSyncAt: current?.lastSyncAt,
    deviceCount: current?.deviceCount,
  }
  await setSyncConfig(config)
  return config.code
}

export async function syncNow(): Promise<SyncResult | null> {
  if (!SYNC_ENABLED) return null
  if (inFlight) return inFlight
  inFlight = runSync().finally(() => { inFlight = null })
  return inFlight
}

async function runSync(): Promise<SyncResult | null> {
  const config = await getSyncConfig()
  if (!config) return null
  const { roomId, key } = await deriveSyncSecrets(config.code)

  const response = await fetch(`${API}?room=${encodeURIComponent(roomId)}`, { cache: 'no-store' })
  const payload = await readSyncJson<{ blobs?: SyncBlob[] }>(response)

  const remotes: SyncSnapshot[] = []
  for (const blob of payload.blobs ?? []) {
    if (blob.deviceId === config.deviceId) continue
    try { remotes.push(await decryptSnapshot<SyncSnapshot>(key, blob.blob)) }
    catch { /* Ignore blobs from a different code or an old format. */ }
  }

  const local = await getSyncSnapshot(config.deviceId)
  await applySyncSnapshot(mergeSnapshots(local, remotes))

  const fresh = await getSyncSnapshot(config.deviceId)
  const blob = await encryptSnapshot(key, fresh)
  const upload = await fetch(`${API}/${encodeURIComponent(config.deviceId)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ room: roomId, blob }),
  })
  await readSyncJson<{ ok: boolean }>(upload)

  const savedAt = Date.now()
  const result = { deviceCount: remotes.length + 1, savedAt }
  await setSyncConfig({ ...config, lastSyncAt: savedAt, deviceCount: result.deviceCount })
  return result
}

export async function disconnectSync(): Promise<void> {
  const config = await getSyncConfig()
  if (config) {
    try {
      const { roomId } = await deriveSyncSecrets(config.code)
      const del = await fetch(`${API}/${encodeURIComponent(config.deviceId)}?room=${encodeURIComponent(roomId)}`, { method: 'DELETE' })
      try { await readSyncJson<{ ok: boolean }>(del) } catch { /* ignore */ }
    } catch { /* Local disconnect still succeeds. */ }
  }
  await deleteSyncConfig()
}
