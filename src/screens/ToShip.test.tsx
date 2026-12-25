import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { ToShip } from './ToShip'
import { cancelOrder, confirmOrderPayment, markOrderDelivered, markOrderPacked, markOrderShipped } from '../data/repository'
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
    render(<ToShip notify={notify} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Pack order' })) })
    expect(markOrderPacked).toHaveBeenCalledWith('o1')
    expect(notify).toHaveBeenCalledWith('Order #0001 packed…')
  })

  it('opens the file picker for proof, then confirms payment from the preview', async () => {
    state.orders = [order({ paidAt: undefined })]
    render(<ToShip notify={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    // Clicking the button opens the OS picker (input.click()); jsdom cannot show
    // it, so dispatch the pick as a change event on the same input afterwards.
    fireEvent.click(screen.getByRole('button', { name: 'Add payment proof' }))
    const input = screen.getByLabelText('Payment proof upload') as HTMLInputElement
    const file = new File(['x'], 'proof.png', { type: 'image/png' })
    await act(async () => { fireEvent.change(input, { target: { files: [file] } }) })
    const sheet = screen.getByRole('dialog')
    expect(sheet.textContent).toContain('Confirm payment')
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Confirm payment' })) })
    expect(confirmOrderPayment).toHaveBeenCalledWith('o1', 'data:image/jpeg;base64,proof')
    expect(markOrderPacked).not.toHaveBeenCalled()
  })

  it('ships in one tap with no tracking popup', async () => {
    state.orders = [order({ packedAt: 5 })]
    render(<ToShip notify={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ship order' })) })
    expect(markOrderShipped).toHaveBeenCalledWith('o1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the order ticket with buyer contact and payment details', async () => {
    state.orders = [order({ paymentProof: 'data:image/jpeg;base64,saved' })]
    render(<ToShip notify={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'View order #0001' })) })
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByText('0917 000 0000')).toBeTruthy()
    expect(within(sheet).getByText('@jane')).toBeTruthy()
    expect(sheet.textContent).toContain('Paid · confirmed')
    expect(sheet.querySelector('img.payment-proof-img')).toBeTruthy()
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
