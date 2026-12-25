import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ToShip } from './ToShip'
import { cancelOrder, markOrderDelivered, markOrderPacked, markOrderShipped } from '../data/repository'
import type { Order, Product } from '../domain/types'

const state = vi.hoisted(() => ({ orders: [] as Order[], products: [] as Product[] }))

vi.mock('../data/useData', () => ({ useData: () => ({ products: state.products, orders: state.orders, sync: undefined }) }))
vi.mock('../data/repository', () => ({
  cancelOrder: vi.fn(async () => {}),
  confirmOrderPayment: vi.fn(async () => {}),
  getPaymentDetails: vi.fn(async () => undefined),
  markOrderDelivered: vi.fn(async () => {}),
  markOrderPacked: vi.fn(async () => {}),
  markOrderShipped: vi.fn(async () => {}),
}))
vi.mock('../domain/photo', () => ({ readProofImage: vi.fn(async () => 'data:image/jpeg;base64,proof') }))

const order = (patch: Partial<Order> = {}): Order => ({
  id: 'o1',
  number: 1,
  status: 'to-ship',
  items: [{ productId: 'p1', title: 'Jacket', qty: 1, salePrice: 15000, costPrice: 10000 }],
  customer: '@jane',
  platform: 'Instagram',
  contact: '0917 000 0000',
  paidAt: 1,
  createdAt: Date.now() - 3_600_000,
  updatedAt: Date.now() - 3_600_000,
  ...patch,
})

describe('ToShip', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.orders = [order()]
    state.products = []
  })

  it('marks an order packed', async () => {
    const notify = vi.fn()
    render(<ToShip notify={notify} onOpenOrder={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pack order' })) })
    expect(markOrderPacked).toHaveBeenCalledWith('o1')
    expect(notify).toHaveBeenCalledWith('Order #0001 packed…')
  })

  it('delegates payment proof upload to the app handler (direct file picker)', async () => {
    state.orders = [order({ paidAt: undefined })]
    const onUploadProof = vi.fn()
    render(<ToShip notify={() => {}} onOpenOrder={() => {}} onUploadProof={onUploadProof} onResolveOrder={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add payment proof' })) })
    expect(onUploadProof).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(markOrderPacked).not.toHaveBeenCalled()
  })

  it('ships in one tap with no tracking popup', async () => {
    state.orders = [order({ packedAt: 5 })]
    render(<ToShip notify={() => {}} onOpenOrder={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ship order' })) })
    expect(markOrderShipped).toHaveBeenCalledWith('o1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the order ticket via callback and shows delivered items in history', async () => {
    state.orders = [order({ status: 'delivered', deliveredAt: 9, paymentProof: 'data:image/jpeg;base64,saved' })]
    const onOpenOrder = vi.fn()
    render(<ToShip notify={() => {}} onOpenOrder={onOpenOrder} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.getByText('Delivered · 1')).toBeTruthy()
    expect(screen.getAllByText('Jacket').length).toBeGreaterThan(0)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'View order #0001' })) })
    expect(onOpenOrder).toHaveBeenCalledWith('o1')
  })

  it('cancels an open order after confirmation', async () => {
    render(<ToShip notify={() => {}} onOpenOrder={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }))
    expect(screen.getByRole('dialog').textContent).toContain('return to stock')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel order' })) })
    expect(cancelOrder).toHaveBeenCalledWith('o1')
  })

  it('marks a shipped order delivered', async () => {
    state.orders = [order({ status: 'shipped', packedAt: 4, shippedAt: 5 })]
    render(<ToShip notify={() => {}} onOpenOrder={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark delivered' })) })
    expect(markOrderDelivered).toHaveBeenCalledWith('o1')
  })
})
