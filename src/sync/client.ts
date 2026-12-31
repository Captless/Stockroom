import type { SyncBlob, SyncConfig, SyncDevice, SyncSnapshot } from '../domain/types'
import { applySyncSnapshot, deleteSyncConfig, getSyncConfig, getSyncSnapshot, setSyncConfig } from '../data/repository'
import { decryptSnapshot, deriveSyncSecrets, encryptSnapshot, generateSyncCode, isValidSyncCode, normalizeSyncCode } from './crypto'
import { mergeSnapshots } from './merge'
import { SYNC_ENABLED } from './config'

const API = import.meta.env.VITE_SYNC_API ?? '/api/sync'

export interface SyncResult {
  deviceCount: number
  savedAt: number
  devices: SyncDevice[]
}

let inFlight: Promise<SyncResult | null> | null = null
let seedFromRemote = false

const newDeviceId = () => crypto.randomUUID().replace(/-/g, '')

function deviceLabel(): string {
  const ua = navigator.userAgent
  if (/iPhone/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/Android/i.test(ua)) return 'Android'
  if (/Macintosh/i.test(ua)) return 'Mac'
  if (/Windows/i.test(ua)) return 'Windows'
  return 'Browser'
}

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
  seedFromRemote = false
  await setSyncConfig({ code, deviceId: newDeviceId(), createdAt: Date.now(), deviceLabel: deviceLabel() })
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
  const code = normalizeSyncCode(input)
  const changed = current?.code !== code
  const config: SyncConfig = {
    code,
    deviceId: changed ? newDeviceId() : current?.deviceId ?? newDeviceId(),
    createdAt: changed ? Date.now() : current?.createdAt ?? Date.now(),
    lastSyncAt: changed ? undefined : current?.lastSyncAt,
    deviceCount: changed ? undefined : current?.deviceCount,
    deviceLabel: current?.deviceLabel ?? deviceLabel(),
    devices: changed ? undefined : current?.devices,
  }
  // First join to an existing code: remote room is the source of truth.
  seedFromRemote = changed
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
  const label = config.deviceLabel ?? deviceLabel()

  const response = await fetch(`${API}?room=${encodeURIComponent(roomId)}`, { cache: 'no-store' })
  const payload = await readSyncJson<{ blobs?: SyncBlob[] }>(response)

  const remotes: SyncSnapshot[] = []
  const remoteDevices: SyncDevice[] = []
  for (const blob of payload.blobs ?? []) {
    remoteDevices.push({ deviceId: blob.deviceId, label: blob.label, savedAt: blob.savedAt })
    if (blob.deviceId === config.deviceId) continue
    try { remotes.push(await decryptSnapshot<SyncSnapshot>(key, blob.blob)) }
    catch { /* Ignore blobs from a different code or an old format. */ }
  }

  const local = await getSyncSnapshot(config.deviceId, label)
  const empty: SyncSnapshot = { format: 2, deviceId: config.deviceId, savedAt: Date.now(), products: [], orders: [] }
  await applySyncSnapshot(seedFromRemote && remotes.length ? mergeSnapshots(empty, remotes) : mergeSnapshots(local, remotes))
  seedFromRemote = false

  const fresh = await getSyncSnapshot(config.deviceId, label)
  const blob = await encryptSnapshot(key, fresh)
  const upload = await fetch(`${API}/${encodeURIComponent(config.deviceId)}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ room: roomId, blob, label, savedAt: fresh.savedAt }),
  })
  await readSyncJson<{ ok: boolean }>(upload)

  const savedAt = Date.now()
  const devices: SyncDevice[] = [
    ...remoteDevices.filter(d => d.deviceId !== config.deviceId),
    { deviceId: config.deviceId, label, savedAt: fresh.savedAt },
  ].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0))
  const result = { deviceCount: devices.length, savedAt, devices }
  await setSyncConfig({ ...config, deviceLabel: label, lastSyncAt: savedAt, deviceCount: devices.length, devices })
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
  seedFromRemote = false
  await deleteSyncConfig()
}
