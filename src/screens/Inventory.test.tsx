import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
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

describe('Inventory tabs and views', () => {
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
    render(<Inventory notify={() => {}} />)
    expect(screen.getByRole('button', { name: 'Edit Active Hoodie' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit Sold Dress' })).toBeNull()

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sold' })) })
    expect(screen.getByRole('button', { name: 'Edit Sold Dress' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Undo sale' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit Active Hoodie' })).toBeNull()
  })

  it('renders the compact table view with money columns', async () => {
    render(<Inventory notify={() => {}} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Table' })) })
    expect(screen.getByRole('table')).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Sale' })).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Profit' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'SOLD' })).toBeTruthy()
  })
})
