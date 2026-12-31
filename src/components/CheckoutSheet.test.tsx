import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { CheckoutSheet } from './CheckoutSheet'
import { checkout } from '../data/repository'
import type { Product } from '../domain/types'

vi.mock('../data/repository', () => ({ checkout: vi.fn(async () => ({ id: 'o1', number: 1, status: 'to-ship', items: [], createdAt: 1, updatedAt: 1 })) }))
vi.mock('../lib/feedback', () => ({ withFeedback: async (work: () => Promise<unknown>) => work(), pressEvent: (_e: unknown, work: () => void) => work() }))

const product: Product = {
  id: 'p1', title: 'Denim Jacket', description: '', costPrice: 10000, salePrice: 15000,
  stock: 2, createdAt: 1, updatedAt: 1,
}

describe('CheckoutSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('rejects quantities over stock and does not checkout', async () => {
    render(<CheckoutSheet products={[product]} onClose={() => {}} notify={() => {}} />)
    fireEvent.change(screen.getByLabelText('Quantity for Denim Jacket'), { target: { value: '3' } })
    expect(screen.getByText('Fix the quantities above to continue…')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Complete sale' }) as HTMLButtonElement).disabled).toBe(true)
    expect(checkout).not.toHaveBeenCalled()
  })

  it('checks out lines with optional buyer details', async () => {
    const notify = vi.fn()
    const onClose = vi.fn()
    render(<CheckoutSheet products={[product]} onClose={onClose} notify={notify} />)
    fireEvent.change(screen.getByLabelText('Username / handle'), { target: { value: ' @jane ' } })
    fireEvent.change(screen.getByLabelText('Platform'), { target: { value: 'Shopee' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Complete sale' })) })
    expect(checkout).toHaveBeenCalledWith([{ productId: 'p1', qty: 1 }], { customer: ' @jane ', platform: 'Shopee', contact: '', note: '' })
    expect(notify).toHaveBeenCalledWith('Order #0001 created…')
    expect(onClose).toHaveBeenCalled()
  })
})
