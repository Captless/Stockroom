# Stockroom design system

Direction: **Quiet Precision** — a task-frequent resale tool. Restrained warm palette, hairline borders, compact density, one accent, motion only where it communicates state. No gradients, glass, blobs, or decorative shadows.

Mandatory process: load `web-design-guidelines` + `anti-slop-ui` skills before any UI work; pass their checklists before shipping.

## Tokens (`src/styles/tokens.css`)

All color/type/spacing/radius/shadow/motion values live here. Components never hard-code hex, radius, or shadow values.

- Color: `--bg` warm paper, `--surface` cards, `--surface-soft` insets, `--text`, `--muted` (AA on `--bg`), `--line` hairlines, `--accent` rust (primary actions, active nav, rail fill), `--saved` green, `--danger`.
- Type: Aptos/system stack; caption 0.8125rem, body 0.9375rem, strong 1rem, h2 1.0625rem, h1 1.375rem. Money always `tabular-nums`; profit signed via `formatSignedMoney`.
- Space: 16px base (`--space`). Radius: 12px cards, 16px sheets, pill buttons/controls. Shadows: hairline-soft only; strongest shadow reserved for floating sheets.

## Primitives (`src/components/ui.tsx`, `ProductThumb.tsx`, `OrderRail.tsx`)

- `Button` primary/text/danger, min-height 44px. One primary action per card/screen region.
- `Choice` segmented control (tabs, view switch, profit period) with `aria-pressed`.
- `Sheet`/`ConfirmSheet`: bottom sheet on mobile, centered dialog ≥720px, Escape closes, focus on open.
- `Field`/`Input`/`Select`: labeled, described errors, 44px controls.
- `ProductThumb` + `PhotoPlaceholder`: the only product-thumbnail rendering. Used by grid, table, checkout, order cards, ticket, undo confirm.
- `OrderRail`: Payment → Packed → Shipped → Delivered. CSS fill transition + pop checkmarks + pulse on current step; disabled under `prefers-reduced-motion`. No 3D/animation libraries for this.

## Patterns

- **App shell**: brand left, pill nav (Inventory / To ship + open-count badge / Settings), bottom nav bar <720px with three equal segments.
- **Inventory**: page head, profit row, filter surface (search + `In stock | Sold` segmented + counts), then Grid (cards) or Table (compact semantic table, sticky header, right-aligned money, scrollable region at 360px, Bought column hidden <640px). View preference persisted (`stockroom.inventory-view`, legacy `list` → `table`).
- **To ship**: sections `Needs action`, `In transit`, `History`. Each open card: number (opens ticket), buyer line, items, rail, totals, payment-proof thumbnail when paid, exactly one primary next action (`Add payment proof` → `Pack order` → `Ship order` → `Mark delivered`) plus quiet `Cancel order` before shipping.
- **Order ticket** (`OrderDetailSheet`): read-only review of buyer/contact/note, item snapshot, rail + timestamps, payment (proof image, paid date, send-to-buyer QR/bank + Copy), fulfillment (tracking if present).
- **Payment proof**: primary button opens the OS file picker directly (`accept="image/*"`, no `capture`); picked image goes through a preview + `Confirm payment` sheet. Proof stored JPEG-compressed on the order; included in backup v5.
- **Empty states**: dashed-border `.empty` block with one plain sentence; loading is a polite `Loading…` caption.
- **Toasts**: single bottom pill, `aria-live=polite`, messages end with `…`.

## Copy conventions

Sentence case button verbs ("Pack order", "Ship order", "Mark delivered"). Money via `formatMoney` (PHP), signed profit via `formatSignedMoney`. Dates via `formatDate`. Relative ages via `formatAge` ("Waiting 2h", "Shipped just now").

## Accessibility checklist (web-design-guidelines)

Semantic landmarks/headings/list/table markup; every input labeled; icon buttons have `aria-label`; `:focus-visible` rings everywhere; 44px touch targets; AA contrast for text on its background; `aria-live` for profit/toast/status; dialogs trap Escape and return focus sensibly; no horizontal page scroll at 360px (table regions scroll internally); `prefers-reduced-motion` honored.
