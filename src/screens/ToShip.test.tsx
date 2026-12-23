import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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

const order = (patch: Partial<Order> = {}): Order => ({
  id: 'o1',
  number: 1,
  status: 'to-ship',
  items: [{ productId: 'p1', title: 'Jacket', qty: 1, salePrice: 15000, costPrice: 10000 }],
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
    render(<ToShip notify={notify} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pack order' })) })
    expect(markOrderPacked).toHaveBeenCalledWith('o1')
    expect(notify).toHaveBeenCalledWith('Order #0001 packed…')
  })

  it('asks for payment proof before packing an unpaid order', async () => {
    state.orders = [order({ paidAt: undefined })]
    render(<ToShip notify={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add payment proof' })) })
    expect(screen.getByRole('dialog').textContent).toContain('Payment proof')
    expect(markOrderPacked).not.toHaveBeenCalled()
  })

  it('ships with an optional tracking number', async () => {
    state.orders = [order({ packedAt: 5 })]
    render(<ToShip notify={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ship order' }))
    const sheet = screen.getByRole('dialog')
    fireEvent.change(within(sheet).getByLabelText('Tracking number (optional)'), { target: { value: 'TRACK123' } })
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Mark shipped' })) })
    expect(markOrderShipped).toHaveBeenCalledWith('o1', 'TRACK123')
  })

  it('cancels an open order after confirmation', async () => {
    render(<ToShip notify={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel order' }))
    expect(screen.getByRole('dialog').textContent).toContain('return to stock')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Yes, cancel order' })) })
    expect(cancelOrder).toHaveBeenCalledWith('o1')
  })

  it('marks a shipped order delivered', async () => {
    state.orders = [order({ status: 'shipped', packedAt: 4, shippedAt: 5 })]
    render(<ToShip notify={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark delivered' })) })
    expect(markOrderDelivered).toHaveBeenCalledWith('o1')
  })
})
