export function formatRelativeTime(lastSyncAt?: number, deviceCount?: number): string {
  if (!lastSyncAt) return `Not synced yet · ${deviceCount ?? 1} device${(deviceCount ?? 1) === 1 ? '' : 's'}`
  const diff = Date.now() - lastSyncAt
  if (diff < 60_000) return `Just now · ${deviceCount ?? 1} device${(deviceCount ?? 1) === 1 ? '' : 's'}`
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago · ${deviceCount ?? 1} device${(deviceCount ?? 1) === 1 ? '' : 's'}`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago · ${deviceCount ?? 1} device${(deviceCount ?? 1) === 1 ? '' : 's'}`
  return `${Math.floor(diff / 86_400_000)}d ago · ${deviceCount ?? 1} device${(deviceCount ?? 1) === 1 ? '' : 's'}`
}