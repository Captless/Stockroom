import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ToShip } from './ToShip'
import { markOrderDelivered, markOrderPacked, markOrderShipped, updateOrderTracking } from '../data/repository'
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
  updateOrderTracking: vi.fn(async () => {}),
}))
vi.mock('../domain/photo', () => ({ readProofImage: vi.fn(async () => 'data:image/jpeg;base64,proof') }))
vi.mock('../lib/feedback', () => ({ withFeedback: async (work: () => Promise<unknown>) => work(), pressEvent: (_e: unknown, work: () => void) => work() }))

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
    render(<ToShip notify={notify} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark order #0001 packed' })) })
    expect(markOrderPacked).toHaveBeenCalledWith('o1')
    expect(screen.getByText('Packed')).toBeTruthy()
    expect(notify).toHaveBeenCalledWith('Order #0001 packed…')
  })

  it('delegates payment proof upload to the app handler (direct file picker)', async () => {
    state.orders = [order({ paidAt: undefined })]
    const onUploadProof = vi.fn()
    render(<ToShip notify={() => {}} onUploadProof={onUploadProof} onResolveOrder={() => {}} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add payment for order #0001' })) })
    expect(screen.getByText('Add payment')).toBeTruthy()
    expect(onUploadProof).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(markOrderPacked).not.toHaveBeenCalled()
  })

  it('ships in one tap with no tracking popup', async () => {
    state.orders = [order({ packedAt: 5 })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark order #0001 shipped' })) })
    expect(screen.getByText('Shipped')).toBeTruthy()
    expect(markOrderShipped).toHaveBeenCalledWith('o1')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows delivered items under History tab and expands details inline', async () => {
    state.orders = [order({ status: 'delivered', deliveredAt: 9, paymentProof: 'data:image/jpeg;base64,saved' })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.queryByRole('button', { name: 'View order #0001' })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /History/ })) })
    expect(screen.getAllByText(/Jacket/).length).toBeGreaterThan(0)
    expect(screen.getByText('#0001').tagName.toLowerCase()).not.toBe('button')
    const toggle = screen.getByRole('button', { name: 'Show details for order #0001' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await act(async () => { fireEvent.click(toggle) })
    expect(screen.getByRole('button', { name: 'Hide details for order #0001' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByText('Payment').length).toBeGreaterThan(0)
    expect(screen.getByText('Proof of payment')).toBeTruthy()
    expect(screen.queryByText('Note')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Preview payment proof for order #0001' })) })
    expect(screen.getByRole('dialog', { name: 'Payment proof · #0001' })).toBeTruthy()
  })

  it('delegates exceptions (including cancel) to the app issue handler', async () => {
    const onResolveOrder = vi.fn()
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={onResolveOrder} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Handle issue' })) })
    expect(onResolveOrder).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1' }))
    expect(screen.queryByRole('button', { name: 'Cancel order' })).toBeNull()
  })

  it('marks a shipped order delivered from the Open view', async () => {
    state.orders = [order({ status: 'shipped', packedAt: 4, shippedAt: 5 })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mark order #0001 delivered' })) })
    expect(screen.getByRole('button', { name: 'Mark order #0001 delivered' }).textContent).toBe('Delivered')
    expect(markOrderDelivered).toHaveBeenCalledWith('o1')
  })

  it('filters orders by search across buyer, number, and item titles', async () => {
    state.orders = [
      order(),
      order({ id: 'o2', number: 2, customer: '@other', contact: '0999', items: [{ productId: 'p2', title: 'Canvas Tote', qty: 1, salePrice: 8000, costPrice: 5000 }] }),
    ]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.change(screen.getByLabelText('Search'), { target: { value: '@other' } }) })
    expect(screen.queryByText('#0001')).toBeNull()
    expect(screen.getByText('#0002')).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'canvas' } }) })
    expect(screen.getByText('#0002')).toBeTruthy()
    await act(async () => { fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'zzz' } }) })
    expect(screen.getByText('No matching orders.')).toBeTruthy()
  })

  it('opens the ticket for the focused order from the inventory order chip', async () => {
    state.orders = [order()]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} focusOrderId="o1" />)
    expect(screen.getByRole('button', { name: 'Hide details for order #0001' })).toBeTruthy()
  })

  it('switches to the focused order tab', async () => {
    state.orders = [order({ status: 'delivered', deliveredAt: 9 })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} focusOrderId="o1" />)
    expect(screen.getByRole('button', { name: /^All\s*1$/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('#0001')).toBeTruthy()
  })

  it('shows shipped and to-ship orders together in Open, and keeps delivered out', () => {
    state.orders = [
      order(),
      order({ id: 'o2', number: 2, status: 'shipped', packedAt: 4, shippedAt: 5 }),
      order({ id: 'o3', number: 3, status: 'delivered', deliveredAt: 9 }),
    ]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.getByText('#0001')).toBeTruthy()
    expect(screen.getByText('#0002')).toBeTruthy()
    expect(screen.queryByText('#0003')).toBeNull()
    expect(screen.getByRole('button', { name: /Open/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /History/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Needs action/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /In transit/ })).toBeNull()
  })

  it('finds orders in History via search while Open is active', async () => {
    state.orders = [
      order(),
      order({ id: 'o2', number: 2, status: 'delivered', deliveredAt: 9, customer: '@done-buyer' }),
    ]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.queryByText('#0002')).toBeNull()
    await act(async () => { fireEvent.change(screen.getByLabelText('Search'), { target: { value: '@done-buyer' } }) })
    expect(screen.getByText('#0002')).toBeTruthy()
    expect(screen.queryByText('#0001')).toBeNull()
  })

  it('shows row captions with actual timestamps instead of relative age', () => {
    state.orders = [order()]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.getByText(/^Opened \d{2}\/\d{2}\/\d{2}$/)).toBeTruthy()
    expect(screen.getByText(/^\d{1,2}:\d{2} (AM|PM)$/)).toBeTruthy()
  })

  it('shows the bulk item summary for multi-item orders', () => {
    state.orders = [order({ items: [
      { productId: 'p1', title: 'Jacket', qty: 2, salePrice: 15000, costPrice: 10000 },
      { productId: 'p2', title: 'Cap', qty: 1, salePrice: 5000, costPrice: 2000 },
      { productId: 'p3', title: 'Socks', qty: 4, salePrice: 1000, costPrice: 500 },
    ] })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.getByText('3 items · 3 SKUs')).toBeTruthy()
    expect(screen.queryByText('2 ×')).toBeNull()
  })

  it('shows receipt-style item table with totals in expanded details', async () => {
    state.orders = [order({ items: [
      { productId: 'p1', title: 'Jacket', qty: 2, salePrice: 15000, costPrice: 10000 },
      { productId: 'p2', title: 'Cap', qty: 1, salePrice: 5000, costPrice: 2000 },
    ] })]
    state.products = [{ id: 'p1', title: 'Jacket', description: '', image: '', stock: 5, costPrice: 10000, salePrice: 15000, createdAt: 0, updatedAt: 0 }]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show details for order #0001' })) })
    expect(screen.getAllByText('Jacket').length).toBeGreaterThan(0)
    expect(screen.getByText('Stock 5')).toBeTruthy()
    expect(screen.getAllByText('2').length).toBeGreaterThan(0)
    expect(screen.getByText('₱150.00')).toBeTruthy()
    expect(screen.getByText('₱300.00')).toBeTruthy()
  })

  it('shows timeline entries on separate lines in expanded details', async () => {
    state.orders = [order({
      createdAt: Date.now() - 3_600_000,
      packedAt: Date.now() - 3_500_000,
      shippedAt: Date.now() - 3_400_000,
      deliveredAt: Date.now() - 3_300_000,
      status: 'delivered',
    })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /History/ })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show details for order #0001' })) })
    expect(screen.getByText(/^Created \d{2}\/\d{2}\/\d{2}/)).toBeTruthy()
    expect(screen.getByText(/^Packed \d{2}\/\d{2}\/\d{2}/)).toBeTruthy()
    expect(screen.getByText(/^Shipped \d{2}\/\d{2}\/\d{2}/)).toBeTruthy()
    expect(screen.getByText(/^Delivered \d{2}\/\d{2}\/\d{2}/)).toBeTruthy()
  })

  it('shows the order note in the expanded details', async () => {
    state.orders = [order({ note: 'Call in the morning' })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show details for order #0001' })) })
    expect(screen.getByText('Note')).toBeTruthy()
    expect(screen.getByText('Call in the morning')).toBeTruthy()
  })

  it('adds tracking to an order via the inline form', async () => {
    state.orders = [order()]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show details for order #0001' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add tracking' })) })
    const input = screen.getByLabelText('Tracking for order #0001')
    await act(async () => { fireEvent.change(input, { target: { value: 'ABC-123' } }) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })) })
    expect(updateOrderTracking).toHaveBeenCalledWith('o1', 'ABC-123')
  })

  it('colours the primary action button by order stage', async () => {
    state.orders = [order({ paidAt: undefined })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    expect(screen.getByRole('button', { name: 'Add payment for order #0001' }).className).toContain('btn--order-action--payment')
  })

  it('filters history by outcome', async () => {
    state.orders = [
      order({ status: 'delivered', deliveredAt: 9 }),
      order({ id: 'o2', number: 2, status: 'cancelled', cancelledAt: 9, customer: '@canc' }),
    ]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /History/ })) })
    expect(screen.getByText('#0001')).toBeTruthy()
    expect(screen.getByText('#0002')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Cancelled/ })) })
    expect(screen.queryByText('#0001')).toBeNull()
    expect(screen.getByText('#0002')).toBeTruthy()
  })

  it('shows realized profit for the selected period in the toolbar caption', async () => {
    state.orders = [order({ status: 'delivered', deliveredAt: 9 })]
    render(<ToShip notify={() => {}} onUploadProof={() => {}} onResolveOrder={() => {}} focusOrderId="o1" />)
    expect(screen.getByText(/Realized/)).toBeTruthy()
    expect(screen.getByText(/\+₱/).className).toContain('profit-amount')
    expect(screen.queryByText(/Needs action first|All orders/)).toBeNull()
  })
})
