import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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

const product = (id: string, patch: Partial<Product> = {}): Product => ({
  id, title: id, description: '', costPrice: 10000, salePrice: 15000,
  stock: 2, createdAt: 1, updatedAt: 1, ...patch,
})

describe('Inventory tabs and table', () => {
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

  it('shows only in-stock products by default and sold products in the Sold tab', async () => {
    render(<Inventory notify={() => {}} onOpenOrder={() => {}} />)
    expect(screen.getByRole('button', { name: 'Edit Active Hoodie' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit Sold Dress' })).toBeNull()

    await act(async () => { fireEvent.click(within(screen.getByRole('group', { name: 'Stock filter' })).getByRole('button', { name: 'Sold' })) })
    expect(screen.getByRole('button', { name: 'Edit Sold Dress' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Undo sale' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit Active Hoodie' })).toBeNull()
  })

  it('renders the ledger table with money columns and a totals footer', () => {
    render(<Inventory notify={() => {}} onOpenOrder={() => {}} />)
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Sale' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Margin' })).toBeTruthy()
    expect(within(screen.getByRole('table')).getByRole('button', { name: 'Sold' })).toBeTruthy()
    expect(screen.getByText(/Total · 1 item/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Grid' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Table' })).toBeNull()
  })

  it('shows snapshot totals in the Sold ledger, not current catalog prices', async () => {
    state.products = [product('Sold Dress', {
      stock: 0, soldAt: 5, costPrice: 10000, salePrice: 15000,
      sales: [{ qty: 2, salePrice: 20000, costPrice: 12000, soldAt: 5 }],
    })]
    render(<Inventory notify={() => {}} onOpenOrder={() => {}} />)
    await act(async () => { fireEvent.click(within(screen.getByRole('group', { name: 'Stock filter' })).getByRole('button', { name: 'Sold' })) })
    expect(screen.getByRole('columnheader', { name: 'Realized' })).toBeTruthy()
    expect(screen.getAllByText('₱240.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('₱400.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('+₱160.00').length).toBeGreaterThan(0)
  })
})
