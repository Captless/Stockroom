export type ID = string
export type Timestamp = number

export interface Setting {
  key: string
  value: unknown
}

export interface SaleEvent {
  qty: number
  salePrice: number
  costPrice: number
  soldAt: Timestamp
  orderId?: ID
}

export type OrderStatus = 'to-ship' | 'shipped' | 'delivered' | 'cancelled'

export interface OrderItem {
  productId: ID
  title: string
  qty: number
  salePrice: number
  costPrice: number
}

export interface Order {
  id: ID
  number: number
  status: OrderStatus
  items: OrderItem[]
  customer?: string
  platform?: string
  contact?: string
  note?: string
  tracking?: string
  paymentProof?: string
  paidAt?: Timestamp
  packedAt?: Timestamp
  shippedAt?: Timestamp
  deliveredAt?: Timestamp
  cancelledAt?: Timestamp
  createdAt: Timestamp
  updatedAt: Timestamp
  deletedAt?: Timestamp
}

export interface PaymentDetails {
  qr?: string
  bankName?: string
  accountName?: string
  accountNumber?: string
}

export interface Product {
  id: ID
  title: string
  description: string
  image?: string
  images?: string[]
  costPrice: number
  salePrice: number
  stock: number
  soldAt?: Timestamp
  lastSaleQty?: number
  lastSaleAt?: Timestamp
  sales?: SaleEvent[]
  createdAt: Timestamp
  updatedAt: Timestamp
  deletedAt?: Timestamp
}

export interface SyncConfig {
  code: string
  deviceId: ID
  createdAt: Timestamp
  lastSyncAt?: Timestamp
  deviceCount?: number
}

export interface SyncBlob {
  deviceId: ID
  savedAt: Timestamp
  blob: string
}

export interface SyncSnapshot {
  format: 1
  deviceId: ID
  savedAt: Timestamp
  products: Product[]
}
