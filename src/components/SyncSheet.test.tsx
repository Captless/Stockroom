import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyncConfig } from '../domain/types'

const mocks = vi.hoisted(() => ({
  config: undefined as SyncConfig | undefined,
  attemptSync: vi.fn(async () => ({ deviceCount: 2, savedAt: 1, devices: [] })),
  createSyncCode: vi.fn(async () => 'ABCD'),
  joinSync: vi.fn(async (input: string) => input),
  disconnectSync: vi.fn(async () => {}),
}))

vi.mock('../data/repository', () => ({ getSyncConfig: async () => mocks.config }))
vi.mock('../sync/client', () => mocks)
vi.mock('../lib/feedback', () => ({
  withFeedback: async (work: () => Promise<void>) => work(),
  pressEvent: (_e: unknown, work: () => void) => work(),
}))

import { SyncSheet } from './SyncSheet'

describe('SyncSheet', () => {
  beforeEach(() => {
    mocks.config = undefined
    mocks.attemptSync.mockClear(); mocks.createSyncCode.mockClear()
  })

  it('uploads immediately after creating a sync code and reports connected devices', async () => {
    const notify = vi.fn()
    mocks.createSyncCode.mockImplementation(async () => {
      mocks.config = { code: 'ABCD', deviceId: 'dev1', createdAt: 1, deviceLabel: 'iPhone', devices: [] }
      return 'ABCD'
    })
    render(<SyncSheet open onClose={() => {}} notify={notify} syncing={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create sync code' }))
    await waitFor(() => expect(mocks.attemptSync).toHaveBeenCalled())
    expect(mocks.createSyncCode).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith('Sync code created · 2 devices…')
    expect(screen.getByText('ABCD')).toBeTruthy()
  })

  it('shows the connected devices list from the synced config', async () => {
    mocks.config = {
      code: 'ABCD', deviceId: 'dev1', createdAt: 1,
      devices: [
        { deviceId: 'dev1', label: 'iPhone', savedAt: 1700000000000 },
        { deviceId: 'dev2', label: 'Windows', savedAt: 1700000000000 },
      ],
    }
    render(<SyncSheet open onClose={() => {}} notify={() => {}} syncing={false} />)
    await waitFor(() => expect(screen.getByText('Connected devices')).toBeTruthy())
    expect(screen.getByText('iPhone · This device')).toBeTruthy()
    expect(screen.getByText('Windows')).toBeTruthy()
  })
})
