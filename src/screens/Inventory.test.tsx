import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Inventory } from './Inventory'
import type { Product } from '../domain/types'

const state = vi.hoisted(() => ({ products: [] as Product[], orders: [] as never[] }))

vi.mock('../data/useData', () => ({ useData: () => ({ products: state.products, orders: state.orders, sync: undefined }) }))
vi.mock('../data/repository', () => ({
  cancelOrder: vi.fn(async () => {}),
  undoSale: vi.fn(async () => {}),
  checkout: vi.fn(async () => ({})),
  saveProduct: vi.fn(async () => {}),
  deleteProduct: vi.fn(async () => {}),
}))
vi.mock('../sync/client', () => ({ syncNow: vi.fn(async () => null) }))
vi.mock('../domain/photo', () => ({ readProductImage: vi.fn(async () => 'data:,x'), readProofImage: vi.fn(async () => 'data:,x') }))
vi.mock('../lib/feedback', () => ({ withFeedback: async (work: () => Promise<unknown>) => work(), pressEvent: (_e: unknown, work: () => void) => work() }))

const product = (id: string, patch: Partial<Product> = {}): Product => ({
  id, title: id, description: '', costPrice: 10000, salePrice: 15000,
  stock: 2, createdAt: 1, updatedAt: 1, ...patch,
})

describe('Inventory single ledger table', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    history.replaceState(null, '', window.location.pathname)
    state.products = [
      product('Active Hoodie', { stock: 2 }),
      product('Sold Dress', { stock: 0, soldAt: 5 }),
    ]
    state.orders = []
  })

  it('shows in-stock and sold-out items in one merged inventory table', () => {
    render(<Inventory notify={() => {}} onOpenOrder={() => {}} />)
    expect(screen.getByRole('button', { name: 'Edit Active Hoodie' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Edit Sold Dress' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Undo sale' })).toBeTruthy()
    expect(screen.queryByText('In stock · 1')).toBeNull()
    expect(screen.queryByText('Sold out · 1')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Stock filter' })).toBeNull()
  })

  it('renders the ledger table with money columns and a totals footer', () => {
    render(<Inventory notify={() => {}} onOpenOrder={() => {}} />)
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Sale' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Margin' })).toBeTruthy()
    expect(within(screen.getByRole('table')).getByRole('button', { name: 'Sold' })).toBeTruthy()
    expect(screen.getByText(/Total · 2 items/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Grid' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Table' })).toBeNull()
  })

  it('keeps unified catalog columns and puts realized history in the sold subtext', () => {
    state.products = [product('Sold Dress', {
      stock: 0, soldAt: 5, costPrice: 10000, salePrice: 15000,
      sales: [{ qty: 2, salePrice: 20000, costPrice: 12000, soldAt: 5 }],
    })]
    render(<Inventory notify={() => {}} onOpenOrder={() => {}} />)
    expect(screen.getByRole('columnheader', { name: 'Margin' })).toBeTruthy()
    expect(screen.queryByRole('columnheader', { name: 'Realized' })).toBeNull()
    // Catalog per-unit prices in the columns…
    expect(screen.getAllByText('₱100.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('₱150.00').length).toBeGreaterThan(0)
    // …and snapshot realized profit in the subtext.
    expect(screen.getByText(/2 sold · \+₱160\.00/)).toBeTruthy()
  })
})
