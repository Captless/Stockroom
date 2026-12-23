# Stockroom plan: orders, To ship, and sync lockout

Status: approved, not implemented yet. Implement when the user says so.

App: Stockroom (reselling clothes bought online, sold at a higher price).
Current base: SolidTipid inventory system v0.10.2.
Target version for this update: 0.11.0.

## Decisions

1. Every sale starts in Inventory. Once sold, it becomes a To ship order.
2. Order-level fulfillment status (one parcel per order). Item-level inventory still updates per product. Partial fulfillment is out of scope; split into separate orders later if needed.
3. Buyer fields: username/handle, platform/social, contact number, note. All optional. Platform is free text with suggestions (Shopee, TikTok Shop, Facebook, Instagram, Carousell, Walk-in).
4. No low-stock indicator. This is a resale/profit system, not a replenishment system.
5. Device sync is locked out during this update.

## Plan A: Orders + To ship

### Model

```ts
Order {
  id: string
  number: number                       // human-readable #0001, sequential
  status: 'to-ship' | 'shipped' | 'delivered' | 'cancelled'
  items: { productId: string; title: string; qty: number; salePrice: number; costPrice: number }[]
  customer?: string                     // username / handle
  platform?: string                     // social or marketplace
  contact?: string                      // contact number
  note?: string
  tracking?: string
  packedAt?: Timestamp
  shippedAt?: Timestamp
  deliveredAt?: Timestamp
  cancelledAt?: Timestamp
  createdAt: Timestamp
  updatedAt: Timestamp
  deletedAt?: Timestamp
}
```

- New Dexie `orders` table, DB v6, index `id,status,createdAt`.
- `SaleEvent` gets optional `orderId` so per-product sold counts and undo stay coherent.
- Order items snapshot title and prices, but not images. Cards look up the current product cover; deleted products show a placeholder.
- Stock decrements at checkout. The order owns fulfillment afterward.
- Backup v5: `{ version: 5, exportedAt, products, orders }`. v4 imports with `orders: []`.
- Sync format is out of scope while sync is locked out. Orders live in local backup only.

### Checkout

- Unify `SellSheet` and `BulkSellSheet` into one `CheckoutSheet`: cart lines, quantity steppers, buyer fields, total/profit, `Complete sale`.
- Single `SOLD` = one-line checkout. Bulk selection = multi-line checkout. One checkout creates one order.
- Legacy sales have no `orderId`; they stay archived and do not flood To ship.

### To ship tab

- Navigation: `Inventory / To ship / Settings`. To ship shows a badge with the open order count.
- Order cards: order number, waiting age, buyer/platform/contact, item thumbs and quantities, total, profit.
- Actions: `Mark packed` -> `Mark shipped` (optional tracking) -> `Delivered`.
- A history section lists shipped, delivered and cancelled orders.
- `Cancel order` uses the standard confirmation sheet and restores all item stock and profit.
- Undo from a product points to the same cancel path. No undo once shipped.

### Undo semantics

- New sales: undo = cancel the whole To ship order.
- Legacy sales without an order keep the old undo behavior.

## Plan B: Lock out device sync

- Add `SYNC_ENABLED = false`.
- Hide sync status / Resync in the header and the Device sync section in Settings.
- Guard sync bootstrap and make `syncNow()` a no-op.
- Keep all sync code, config and tests intact. Do not delete sync data.
- Backup and restore stay available.
- Update the sync format for orders only when sync returns.

## Out of scope for this update

Low-stock indicator, table view, selection dock, CSV export. Revisit after orders are working.

## Verification

- Unit tests: order totals, status transitions, cancel restores stock and sales, backup v4 -> v5 import.
- Component tests: checkout validation and To ship actions.
- Browser QA at desktop and 360px: multi-item sale with buyer info -> To ship badge -> packed -> shipped -> delivered; cancel restores stock and profit; sync UI gone; backup roundtrip.
- `npm test` and `npm run build` before committing.
