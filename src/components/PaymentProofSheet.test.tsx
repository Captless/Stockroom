import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PaymentProofSheet } from './PaymentProofSheet'
import { confirmOrderPayment } from '../data/repository'
import type { Order } from '../domain/types'

vi.mock('../data/repository', () => ({ confirmOrderPayment: vi.fn(async () => {}) }))
vi.mock('../lib/feedback', () => ({ withFeedback: async (work: () => Promise<unknown>) => work(), pressEvent: (_e: unknown, work: () => void) => work() }))

const order: Order = {
  id: 'o1', number: 1, status: 'to-ship',
  items: [{ productId: 'p1', title: 'Jacket', qty: 1, salePrice: 15000, costPrice: 10000 }],
  createdAt: 1, updatedAt: 1,
}

describe('PaymentProofSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('confirms payment with the picked proof', async () => {
    const onClose = vi.fn()
    render(<PaymentProofSheet order={order} proof="data:image/jpeg;base64,proof" onClose={onClose} notify={() => {}} onRetake={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirm payment' })) })
    expect(confirmOrderPayment).toHaveBeenCalledWith('o1', 'data:image/jpeg;base64,proof')
    expect(onClose).toHaveBeenCalled()
  })
})
