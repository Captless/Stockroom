import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { SellSheet } from './SellSheet'
import { sellProduct } from '../data/repository'
import type { Product } from '../domain/types'

vi.mock('../data/repository', () => ({ sellProduct: vi.fn(async () => {}) }))
vi.mock('../sync/client', () => ({ syncNow: vi.fn(async () => null) }))

const product: Product = {
  id: 'p1', title: 'Denim Jacket', description: '', costPrice: 10000, salePrice: 15000,
  stock: 5, createdAt: 1, updatedAt: 1,
}

describe('SellSheet', () => {
  beforeEach(() => vi.clearAllMocks())

  it('steps quantity within stock and sells the chosen amount', async () => {
    render(<SellSheet product={product} onClose={() => {}} notify={() => {}} />)
    expect(screen.getByText('Stock left: 4')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }))
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }))
    expect((screen.getByLabelText('Quantity to sell') as HTMLInputElement).value).toBe('3')
    expect(screen.getByText('Stock left: 2')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sell 3' })) })
    expect(sellProduct).toHaveBeenCalledWith('p1', 3)
  })

  it('supports sell all and rejects out-of-range quantities', async () => {
    render(<SellSheet product={product} onClose={() => {}} notify={() => {}} />)
    fireEvent.change(screen.getByLabelText('Quantity to sell'), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sell' }))
    expect(screen.getByRole('alert').textContent).toContain('1 to 5')
    expect(sellProduct).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sell all (5)' }))
    expect(screen.getByText('Selling all remaining stock marks this product as Sold.')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sell 5' })) })
    expect(sellProduct).toHaveBeenCalledWith('p1', 5)
  })
})
