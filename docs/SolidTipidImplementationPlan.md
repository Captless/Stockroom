# SolidTipid Implementation Plan

**Project:** Local-first expense recorder with sale-savings tracking  
**Status:** Approved final simplified implementation  
**Currency:** PHP (₱)  
**Stack:** TypeScript, React, Vite, Dexie, IndexedDB, PWA

---

## 1. Project Objective

Record everyday expenses and see money saved when items are bought on sale. Three areas only:

1. **Home** — monthly spending, sale savings, read-only recent sale purchases.
2. **Records** — searchable history with add/edit/delete.
3. **Settings** — categories, backup/restore, clear data.

Financial correctness over visual complexity. One source of truth: a single list of expense records.

### Core principles

- Strictly expense-only. No income, balance, accounts, transfers, bills, or savings/bills screens.
- Every record has a user-entered description.
- No hardcoded categories. Categories are created, renamed, and deleted by the user.
- Saved money comes only from discounted purchases (`original price − purchase price`).
- Local-only: no backend, no cloud sync, no auth.
- Mobile-first. Light theme only.

---

## 2. Technology Stack

| Component | Technology |
|---|---|
| Language | TypeScript (strict) |
| Frontend | React |
| Build | Vite |
| Styling | One CSS token file + two stylesheets; no UI framework |
| Storage | IndexedDB via Dexie |
| PWA | vite-plugin-pwa |
| Tests | Vitest, React Testing Library |
| Sync API | Cloudflare Pages Functions + Workers KV |
| Local API dev | Wrangler + `@cloudflare/workers-types` |

No state library, charting library, CSS framework, analytics, or large dependency set.

---

## 3. Architecture

Layers: presentation (screens + canonical components), application logic (validation, financial functions), data access (Dexie repositories), domain (types + calculations), sync (crypto, merge, API client).

Financial calculations live outside React in `src/domain/finance.ts`. UI displays results; no component calculates totals independently.

Device sync is optional: encrypted blobs move through a same-origin Cloudflare Pages Function backed by KV. The server never sees the code or plaintext.

---

## 4. Data Model

Amounts are integer centavos. ₱1,250.50 = `125050`.

### 4.1 Categories

Fields: `id`, `name`, `createdAt`, `updatedAt`, `deletedAt?`.

No defaults. Deleting a category is a soft delete; historical records keep `categoryName`.

### 4.2 Expenses

Fields: `id`, `description`, `amount` (centavos), `categoryId?`, `categoryName?`, `date`, `createdAt`, `updatedAt`, `deletedAt?`.

Description is required. Records are soft-deleted.

### 4.3 Purchase details

Extends an expense record: `transactionId`, `originalPrice`, `purchasePrice`, `store?`.

Rules: `originalPrice > 0`, `0 ≤ purchasePrice ≤ originalPrice`, `purchasePrice === expense.amount`. Exactly one expense per discounted purchase. Discounts are never income.

### 4.4 Sync metadata

`SyncConfig`: `code`, `deviceId`, `createdAt`, `lastSyncAt?`, `deviceCount?`. Stored in the Dexie `settings` table under key `sync`.

`SyncSnapshot`: `format: 1`, `deviceId`, `savedAt`, plus full `categories`, `transactions`, and `purchaseDetails` arrays. Encrypted with AES-GCM before upload. One KV key per device: `room:<roomId>:device:<deviceId>`.

---

## 5. Financial Calculation Rules

- `totalExpenses`: sum active expense amounts in period.
- `purchaseSavings`: sum valid `originalPrice − purchasePrice` linked to active expenses; skip mismatched or deleted records.
- `monthSummary`: `{ spent, saved }` for the current calendar month.
- `total saved from sales`: all active valid purchase discounts.
- All formatting uses `Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })` and `Intl.DateTimeFormat('en-PH', ...)`.

---

## 6. Navigation & Screens

Three text-only nav destinations: **Home**, **Records**, **Settings**.

**Home** — month caption, "Spent this month", "Saved this month", "Total saved from sales", read-only "Recent sale savings" list, record button. Home sale rows are not editable.

**Records** — search by description, category filter (both URL-synced), history list, add/edit/delete. Editing happens here only.

Record form: description, amount, category (with inline "+ New category"), date, "Bought on sale" toggle + original price. Save/cancel/delete.

**Settings** — third bottom-bar tab. Shows app version from `package.json` in muted text beside the title, then two lists. **Sync**: Device sync (create code, enter code, copy, sync now, disconnect). **Data**: Categories, Backup & restore (export, merge/replace import), Clear data (two-step confirm). Each action opens its own focused sheet; the Settings hub itself is not a sheet.

---

## 7. UI Design System & Standards

### Direction: Warm Utility

Soft, light, rounded, tactile but restrained. Task-focused expense recorder, not a dashboard or marketing site. Warm ivory surfaces, terracotta accent, sage for savings, gentle borders and subtle shadows, no decoration without purpose.

### Consistency law (strict)

One canonical component per element type. Reuse the same button, input, select, list row, sheet, toast, metric, and empty-state everywhere. Never invent one-off variants or alternate versions of an element. If a new state is needed, extend the canonical component.

### Tokens (single source: `src/styles/tokens.css`)

| Token | Value / role |
|---|---|
| `--bg` | `#f7f3ee` warm ivory app background |
| `--surface` | `#fffdfa` panels |
| `--surface-soft` | `#fbf6f0` inset areas / active nav |
| `--text` | `#322c27` primary text |
| `--muted` | `#8a7f74` captions |
| `--line` | `#e8ddd0` borders / dividers |
| `--accent` | `#c2684f` primary actions / links |
| `--accent-hover` | `#a9553f` hover |
| `--saved` | `#5f8a6a` positive savings |
| `--expense` | `#b3543d` errors / negative amounts |
| `--focus` | `#c2684f` focus ring |
| `--radius` / `--radius-lg` / `--radius-pill` | `12px` / `18px` / `999px` |
| `--shadow` | `0 6px 18px rgb(90 65 40 / .07)` |
| `--font` | `"Aptos", "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif` |
| Type scale | `13 / 15 / 16 / 17 / 22 / 32px` via `--fs-caption`, `--fs-body`, `--fs-strong`, `--fs-h2`, `--fs-h1`, `--fs-hero` |
| Motion | `--dur-fast/base/slow` = `120/180/220ms`, `--ease-out`; feedback only, no artificial latency |

Light theme only; `color-scheme: light`. Theme color and PWA manifest use `#f7f3ee`.

### Component inventory

`Button` (primary/text, loading), `Input`, `Select`, `Choice` (segmented, used only for backup mode), `Sheet` (modal), `Toast`, `List`/`ListRow`, `Amount`, `EmptyState`, `Loading`. Metric rows, nav pills, and text links are canonical CSS patterns.

### Web Interface Guidelines acceptance criteria

- Semantic HTML; every input has a visible label; buttons have accessible names.
- Visible `:focus-visible` ring; 44px minimum touch targets.
- `skip-link` to main; nav uses `aria-current="page"`.
- Errors announced with `role="alert"`; validation focuses first invalid field.
- `prefers-reduced-motion` respected; transitions are short and purposeful.
- No horizontal overflow; safe-area insets on coarse pointers.
- Locale-correct currency/date formatting; numeric amounts use tabular figures.
- Text links are not used as fake buttons.

### Banned anti-patterns

Gradients, glassmorphism, decorative blobs, card-in-card, badge/icon spam, arbitrary accents, animation-as-demo, dark theme, transfer/account concepts, hardcoded categories.

---

## 8. Storage & Migration

IndexedDB via Dexie. Schema v4: `categories` (`id, name`), `transactions` (`id, date, categoryId`), `purchaseDetails` (`transactionId`), `settings` (`key`). Tables `bills` and `billPayments` are dropped.

Migration from earlier versions:

- v2 removed accounts and transfers, cleared hardcoded categories, populated `categoryName`.
- v3 deletes non-expense records and any record categorized as `Bills` (bill-linked records), removes `type`, and derives `description` from `categoryName` (fallback `"Expense"`).
- v4 adds the `settings` table for sync configuration.
- Backup/import format remains `version: 3` with categories, transactions, purchaseDetails; merge or replace mode. Sync config is not included in backups.

---

## 9. Security, Validation & Accessibility

- All input validated in application logic before writes; amount must be a positive integer in centavos.
- IDs generated with `crypto.randomUUID()`.
- Multi-record writes wrapped in Dexie transactions.
- No analytics and no third-party scripts. The only remote calls are optional sync requests to the app's own `/api/sync` Cloudflare Pages Function.
- Sync code is 24 Crockford base32 characters (120 bits). `roomId` is SHA-256 of the code; AES key is PBKDF2-SHA256 (600,000 iterations). Server stores ciphertext only. Lost code cannot be recovered.
- Keyboard navigation and screen-reader labels required for all controls.

---

## 10. Performance & Offline

- PWA with auto-update and cached shell/icons. `/api/*` is excluded from navigation fallback and runtime caching.
- `useLiveQuery` for reactive reads; no polling.
- No images in the UI; tiny SVG/PNG icons only.
- Build output stays small; dependencies limited to those in Section 2.

---

## 11. Testing Strategy

- Unit tests for `src/domain/finance.ts`: expense totals, deleted/out-of-period exclusion, purchase validation, savings matching, month summary.
- Unit tests for `src/sync/crypto.ts` (code validation, derive, encrypt/decrypt round-trip) and `src/sync/merge.ts` (newest wins, tombstones, category dedupe, purchase detail ownership).
- `npm run build` runs `tsc --noEmit && vite build`.
- `npm test` runs Vitest once.
- Manual browser QA covers category creation, record with description, sale savings math, edit/delete, search/filter, backup export/import, nav, focus states, empty states, and two-device sync via two IndexedDB states.

---

## 12. Implementation Phases

1. Domain types and financial functions.
2. Dexie schema, v3 migration, repositories, backup/import.
3. Canonical UI components and Warm Utility tokens/styles.
4. Home and Records screens; remove Savings/Bills.
5. Record form with description and sale toggle.
6. Settings tab: categories, backup/restore, clear data, version label.
7. Device sync: Pages Functions, crypto, merge, Settings sheet, auto/manual sync.
8. Tests, build, browser QA, docs alignment.

---

## 13. QA Checklist

- [ ] No Bills, Savings, income, balance, accounts, or transfers anywhere.
- [ ] Record requires description; amount in centavos; date defaults to today.
- [ ] Discounted purchase produces one expense and correct `saved` value.
- [ ] Deleted categories keep historical `categoryName`.
- [ ] v3 migration deletes bill-linked and non-expense records.
- [ ] No app header; bottom bar has Home, Records, Settings tabs only.
- [ ] Reused components only, no one-off element variants.
- [ ] Sync code created on device A, entered on device B, record appears on both.
- [ ] Sync data encrypted; KV holds opaque blobs only; disconnect clears local config.
- [ ] Build and tests pass; console clean; QA IndexedDB and KV entries cleared.

---

## 14. Version Control (strict)

- `package.json` is the single source of truth for the app version shown in Settings.
- Every change must be committed and pushed to `origin/master` before the task ends. Never leave uncommitted work.
- Commit messages are short, imperative, Conventional Commit style (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`).
- Bump `package.json` version in the same commit for any user-visible release. Internal cleanups keep the current version.
- Never force-push or reset shared history.

---

## 15. Cloudflare setup (manual)

Use the existing Cloudflare Pages project. No Worker, server, or paid plan needed.

1. Back up data first: Settings → Backup & restore → Export backup.
2. Cloudflare dashboard → **Workers & Pages** → **KV** → **Create namespace**. Name it `solidtipid-sync`.
3. Open the SolidTipid Pages project → **Settings** → **Bindings** → **Add** → **KV namespace**.
   - Variable name: `SYNC_KV` (exact).
   - KV namespace: `solidtipid-sync`.
   - Add for both **Production** and **Preview** (or at least Preview for testing).
4. Redeploy the project so the binding takes effect. With Git-connected Pages, push branch `feat/device-sync`; Cloudflare builds a Preview deployment. Do not merge or push `master`.
5. Open the Preview URL on device A → Settings → Device sync → **Create sync code**. Copy the code.
6. Open the same Preview URL on device B → Settings → Device sync → enter the code → **Use this code**. Data merges automatically and shows in Records.
7. After verification, add the same `SYNC_KV` binding to Production and deploy `master` when asked. The same code works there.

Notes:
- The code is 24 characters. Anyone with it can read synced data. Treat it like a password.
- Lost code means unrecoverable encrypted data. Keep the backup file.
- Sync writes only when data changes. Free-tier KV limits are far above personal use.
- `/api/*` is excluded from the service worker cache; sync needs network.
- Optional local test: `npm run build` then `npx wrangler pages dev dist --kv=SYNC_KV --port 8788`.
- **Disconnect** deletes this device's blob from KV and clears local sync config. Local expense data stays.
