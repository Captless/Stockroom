# Stockroom design system — Warehouse Ledger

Direction: **retro warehouse ledger for strict business use.** Printed forms, ruled tables, ink borders, stamps. Flat and clean — retro comes from type, border, and color, never from distress textures or decoration. Inventory is table-first; thumbnails are small cells, never posters.

Mandatory process: load `web-design-guidelines` + `anti-slop-ui` skills before any UI work; pass their checklists before shipping. All styling via tokens in `src/styles/tokens.css`; no ad-hoc colors/radii/shadows in components.

## Tokens

- Color: `--bg` kraft `#e9e6da`, `--surface` form paper `#faf6ea`, `--surface-soft` insets, `--row-alt` zebra rows, `--text/--ink` `#22271f`, `--muted` (AA on paper), `--line` hairlines, `--green` ink-green (header bar, primary buttons, rail fill), `--accent` ochre (stamps, rail fill, highlights only), `--pill-bg` light yellow for every numeric pill, `--saved` profit/paid, `--danger` stamp red. On-green foregrounds: `--paper`, `--paper-dim`, `--on-green-line`.
- Type: headings `--font-serif` (Georgia) uppercase letterspaced; labels uppercase micro-type; body system sans; **all numbers/prices `--font-mono` tabular**. Money via `formatMoney`, signed profit via `formatSignedMoney`.
- Shape: radius 3px everywhere (sheets 4px). Borders are structural: hairlines inside tables, **2px ink** on panels/tables/sheets, single 2px rule under page heads, dashed perforation on tickets. Shadows: soft blurred shadow on floating sheets/toasts only; panels, headers, and buttons are flat. One boundary draws one line — never stack adjacent top+bottom rules, use `double`, or add offset shadows beside borders.
- Density: compact everywhere. Spacing uses tokens (`--space-1` 4px, `--space-2` 6px, `--space-3` 8px, `--space-4` 10px, `--space-5` 12px, `--space` 16px). Desktop table rows compact; coarse pointers get larger rows/targets. Interactive targets ≥44px on coarse pointers.

## Primitives

- `Button`: flat, square, uppercase letterspaced; primary = ink-green fill, paper text; press shifts 1px with no offset shadow. One primary action per card/region.
- `Choice`: block tabs — bordered segments, active = ink-green block with paper text (nav) or ink fill (filters).
- `Sheet`/`ConfirmSheet`: printed-form card, 2px ink border, caps header, soft blurred shadow only; bottom sheet on mobile, centered ≥720px, Escape closes.
- `Field`/`Input`: uppercase labels, square controls with hairline border, muted on hover, ink border (2px) on focus — no outer outline or shadow ring.
- Number pills (`.nav-badge`, `.order-tab-count`, `.stock-pill`, `.sold-count-pill`): every count badge uses `--pill-bg` light yellow, ink text, and an ink border in every state (active or inactive). Never gold-fill a number.
- `ProductThumb`/`PhotoPlaceholder`: the only thumbnail rendering — 40px bordered cells everywhere (table, checkout, order cards, ticket).
- `OrderRail`: Payment → Packed → Shipped → Delivered as numbered squares on a ruled line; fill animates (CSS), current step pulses; reduced-motion honored. No 3D/animation libraries.
- Stamps (`.order-status`, `.stamp`): rotated outlined uppercase marks — SOLD (red), PAID/Delivered (green), Unpaid/Shipped (ochre), Cancelled (red).

## Patterns

- **App shell**: full-width ink-green header bar (serif brand, block-tab nav with light-yellow count badge); <720px the nav becomes a square tab bar fixed at the bottom with a single top ink rule and the page scrolls naturally above it.
- **Inventory**: one table for everything (no stock/sold tabs, no group-header rows). Bordered toolbar (search + mono counts) over a framed ledger table: checkbox (select mode) · 40px thumb+title · stock · bought · sale · margin · action. One merged list: in-stock items first (catalog order), then sold-out items (most-recently-sold first), with sold styling on the row itself. Column meanings never switch: bought/sale/margin are always per-unit catalog values; sold history (date, units, realized, linked order) lives in the row subtext. Footer totals are one stock-valuation formula for all rows and stick to the bottom of the scroll region. Desktop (≥860px) uses fixed table layout with balanced column shares, outer 2px ink frame, inner scroll, single 2px rule above footer, and 16px clearance below the frame. Below 860px the table becomes stacked ledger rows (thead visually hidden, explicit ARIA roles kept): thumb+title left, action right, labelled Stock/Bought/Sale/Margin beneath, totals block below; the page scrolls naturally and clears the bottom nav. Sold-row order chips redirect to To ship and open that order's ticket there (row details expanded) — no order detail popup from Inventory.
- **Inputs**: hairline border, muted on hover; on focus the existing border turns bold ink (2px) — never add a second outline or shadow ring. Placeholders are one simple word (the label repeated), never example values.
- **Motion**: transitions use `--dur-fast` 160ms, `--dur-base` 240ms, `--dur-slow` 300ms. Async actions hold their busy state for at least 300ms (`withFeedback`) before acknowledging, so local saves feel weighty instead of flashing; typing, filtering, and tabs stay instant. `prefers-reduced-motion` removes both the longer transitions and the busy floor.
- **Lifecycle**: Awaiting payment → Paid → Packed → Shipped → Delivered, derived from timestamps/status. Payment due = checkout + 48h (`paymentDueAt`); overdue orders stamp `OVERDUE` and sort first. Exceptions via one `Handle issue` sheet: cancel before shipping (restock or write-off per item, optional refund), return after delivery (resellable restocks, damaged writes off, kept-item partial refund recorded as adjustment), lost in transit (written off, optional refund/claim note). Reversed quantities leave sale events, so realized profit corrects itself; kept-item refunds subtract in reports; cancelled = ₱0 realized.
- **Metrics (never reuse words)**: `Margin` = per-unit catalog margin (inventory column, same for every row). `Realized profit` = sale-event profit minus kept-item refunds (header tracker and sold-row subtext). `Order profit` = snapshot on the ticket.
- **To ship**: sticky toolbar (search + category tabs with light-yellow count pills: Needs action / In transit / Delivered / Returns & losses / Cancelled, one visible at a time) over compact ledger rows. Each row prioritizes product name (+N more), then order # (static), status stamp, buyer/contact, total, one primary next action (`Add payment` → `Packed` → `Shipped` → `Delivered`, short visible labels with full accessible names like “Mark order #0001 packed”), `Handle issue`, and a details chevron toggle (small, borderless). Expanded details show items, buyer/payment/tracking/note, and proof inline with a smooth height transition (two-column grid, thumbnails kept, ruled detail rows). Needs action sorts overdue first, then oldest. Orders opened from Inventory order chips land here with that order's row expanded (its tab selected).
- **Order ticket**: receipt-style ruled rows — buyer/contact/note, items, payment (proof image, paid date), send-to-buyer QR/bank + Copy, fulfillment stamps/dates.
- **Payment proof**: primary button opens the OS file picker directly (`accept="image/*"`, no `capture`); preview → `Confirm payment`. Stored JPEG-compressed on the order; included in backup v5.
- **Settings/checkout/product form**: ruled form lists and fields, caps section headers, square steppers/photo cells.
- **Toasts**: square ink bar, paper text, `aria-live=polite`, messages end with `…`. Empty states: bordered paper block, one plain sentence.

## Accessibility checklist (web-design-guidelines)

Semantic landmarks/headings/table markup with scoped headers; every input labeled; icon buttons named; buttons/links keep `:focus-visible` ochre rings while form controls bolden their own ink border; ≥44px targets on coarse pointers; AA contrast for text (muted, ochre restricted to large/non-text); `aria-live` profit/toast; Escape + focus handling on sheets; no page-level horizontal scroll at 360px (tables scroll inside their region); `prefers-reduced-motion` honored.
