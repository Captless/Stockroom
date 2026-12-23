import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { formatRelativeTime } from './time'

const now = 1_734_220_000_000

describe('formatRelativeTime', () => {
  beforeAll(() => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
  })
  afterAll(() => { vi.useRealTimers() })

  it('not synced yet', () => {
    expect(formatRelativeTime(undefined, 1)).toBe('Not synced yet · 1 device')
    expect(formatRelativeTime(undefined, 2)).toBe('Not synced yet · 2 devices')
  })
  it('recent', () => {
    expect(formatRelativeTime(now - 30_000, 1)).toBe('Just now · 1 device')
    expect(formatRelativeTime(now - 10 * 60_000, 1)).toBe('10m ago · 1 device')
    expect(formatRelativeTime(now - 10 * 3_600_000, 1)).toBe('10h ago · 1 device')
    expect(formatRelativeTime(now - 10 * 86_400_000, 1)).toBe('10d ago · 1 device')
  })
})