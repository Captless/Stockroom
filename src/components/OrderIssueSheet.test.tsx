import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { OrderIssueSheet } from './OrderIssueSheet'
import { recordOrderRefund, resolveOrder } from '../data/repository'
import type { Order } from '../domain/types'

vi.mock('../data/repository', () => ({
  recordOrderRefund: vi.fn(async () => {}),
  resolveOrder: vi.fn(async () => {}),
}))
vi.mock('../domain/photo', () => ({ readProofImage: vi.fn(async () => 'data:image/jpeg;base64,proof') }))
vi.mock('../lib/feedback', () => ({ withFeedback: async (work: () => Promise<unknown>) => work(), pressEvent: (_e: unknown, work: () => void) => work() }))

const delivered: Order = {
  id: 'o1', number: 1, status: 'delivered', paidAt: 2, deliveredAt: 3,
  items: [{ productId: 'p1', title: 'Jacket', qty: 2, salePrice: 15000, costPrice: 10000 }],
  createdAt: 1, updatedAt: 3,
}

describe('OrderIssueSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('processes a full resellable return with refund', async () => {
    const onClose = vi.fn()
    render(<OrderIssueSheet order={delivered} products={[]} onClose={onClose} notify={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Return requested' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Process return' })) })
    expect(resolveOrder).toHaveBeenCalledWith('o1', expect.objectContaining({
      status: 'returned',
      reason: 'Return requested',
      items: [{ productId: 'p1', reverseQty: 2, restockQty: 2 }],
      refund: expect.objectContaining({ amount: 30000 }),
    }))
    expect(onClose).toHaveBeenCalled()
  })

  it('records a kept-item refund without reversing the sale', async () => {
    render(<OrderIssueSheet order={delivered} products={[]} onClose={() => {}} notify={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Item kept — refund only' }))
    fireEvent.click(screen.getByRole('button', { name: 'Changed mind' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record refund' })) })
    expect(recordOrderRefund).toHaveBeenCalledWith('o1', expect.objectContaining({ amount: 30000, reason: 'Changed mind' }))
    expect(resolveOrder).not.toHaveBeenCalled()
  })

  it('cancels an open sale with restock and refund via Handle issue', async () => {
    const open: Order = { ...delivered, status: 'to-ship', paidAt: 2, deliveredAt: undefined }
    render(<OrderIssueSheet order={open} products={[]} onClose={() => {}} notify={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Buyer cancelled' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel sale' })) })
    expect(resolveOrder).toHaveBeenCalledWith('o1', expect.objectContaining({
      status: 'cancelled',
      items: [{ productId: 'p1', reverseQty: 2, restockQty: 2 }],
      refund: expect.objectContaining({ amount: 30000 }),
    }))
  })

  it('requires a reason before submitting', async () => {
    render(<OrderIssueSheet order={delivered} products={[]} onClose={() => {}} notify={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Process return' })) })
    expect(screen.getByRole('alert').textContent).toContain('Choose a reason')
    expect(resolveOrder).not.toHaveBeenCalled()
  })
})
