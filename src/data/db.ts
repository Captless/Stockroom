import Dexie, { type EntityTable } from 'dexie'
import type { Order, Product, Setting } from '../domain/types'

export const uid = () => crypto.randomUUID()

// Keep the legacy database name so existing SolidTipid data migrates in place.
export const db = new Dexie('SolidTipid') as Dexie & {
  products: EntityTable<Product, 'id'>
  orders: EntityTable<Order, 'id'>
  settings: EntityTable<Setting, 'key'>
}

db.version(1).stores({
  accounts: 'id, type, archivedAt',
  categories: 'id, type',
  transactions: 'id, type, date, accountId, destinationAccountId, categoryId',
  purchaseDetails: 'transactionId',
  bills: 'id, isActive, nextDueDate',
  billPayments: 'id, billId, billingPeriod, transactionId',
})

db.version(2).stores({
  accounts: null,
  categories: 'id, name',
  transactions: 'id, type, date, accountId, destinationAccountId, categoryId',
  purchaseDetails: 'transactionId',
  bills: 'id, isActive, nextDueDate',
  billPayments: 'id, billId, billingPeriod, transactionId',
}).upgrade(async tx => {
  const names = new Map((await tx.table('categories').toArray()).map((c: { id: string; name: string }) => [c.id, c.name]))
  await tx.table('categories').clear()
  await tx.table('transactions').where('type').equals('transfer').delete()
  await tx.table('transactions').toCollection().modify((raw: unknown) => {
    const r = raw as Record<string, unknown>
    delete r.description
    delete r.notes
    delete r.accountId
    delete r.destinationAccountId
    if (r.categoryId) r.categoryName = names.get(String(r.categoryId)) ?? ''
    if (r.type !== 'income' && r.type !== 'expense') r.type = 'expense'
  })
})

db.version(3).stores({
  bills: null,
  billPayments: null,
  categories: 'id, name',
  transactions: 'id, date, categoryId',
  purchaseDetails: 'transactionId',
}).upgrade(async tx => {
  await tx.table('transactions').toCollection().filter((raw: unknown) => {
    const r = raw as Record<string, unknown>
    return r.type !== 'expense' || r.categoryName === 'Bills'
  }).delete()
  await tx.table('transactions').toCollection().modify((raw: unknown) => {
    const r = raw as Record<string, unknown>
    r.description = String(r.categoryName || r.description || 'Expense')
    delete r.type
  })
})

db.version(4).stores({
  categories: 'id, name',
  transactions: 'id, date, categoryId',
  purchaseDetails: 'transactionId',
  settings: 'key',
})

db.version(5).stores({
  categories: null,
  transactions: null,
  purchaseDetails: null,
  products: 'id, title, soldAt',
  settings: 'key',
})

db.version(6).stores({
  products: 'id, title, soldAt',
  orders: 'id, status, createdAt',
  settings: 'key',
})
