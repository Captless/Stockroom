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

export type OrderStatus = 'to-ship' | 'shipped' | 'delivered' | 'cancelled' | 'returned' | 'lost'

export interface OrderItem {
  productId: ID
  title: string
  qty: number
  salePrice: number
  costPrice: number
}

export interface OrderRefund {
  amount: number
  method?: string
  proof?: string
  refundedAt?: Timestamp
  note?: string
}

export interface OrderResolution {
  reason: string
  note?: string
}

export interface OrderItemOutcome {
  productId: ID
  qty: number
  restockedQty: number
  writtenOffQty: number
  lostQty: number
  keptQty: number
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
  paymentDueAt?: Timestamp
  refund?: OrderRefund
  resolution?: OrderResolution
  returns?: OrderItemOutcome[]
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

export interface SyncDevice {
  deviceId: ID
  label?: string
  savedAt?: Timestamp
}

export interface SyncConfig {
  code: string
  deviceId: ID
  createdAt: Timestamp
  lastSyncAt?: Timestamp
  deviceCount?: number
  deviceLabel?: string
  devices?: SyncDevice[]
}

export interface SyncBlob {
  deviceId: ID
  savedAt?: Timestamp
  blob: string
  label?: string
}

export interface SyncSnapshot {
  format: 1 | 2
  deviceId: ID
  savedAt: Timestamp
  products: Product[]
  orders?: Order[]
  deviceLabel?: string
}
