# HyloDirect Sticky Action Buttons & Persistent UI Controls Architecture

This document catalogs every interactive action across the HyloDirect web application, its stickiness classification, reusable component architecture, z-index layering, state management patterns, accessibility compliance, and performance design.

---

## 1. Action Inventory & Classification

### Classification System
- **`PRIMARY_ALWAYS_STICKY`**: Critical actions that must remain accessible regardless of scroll position.
- **`PRIMARY_CONTEXTUAL_STICKY`**: Actions that lock into view via `IntersectionObserver` / scroll threshold once hero details scroll out of viewport.
- **`SECONDARY_STICKY`**: Supporting utilities (Share, Draft, Export, Filter, Refresh, Preview) docked cleanly alongside primary workflows.
- **`FORM_STICKY`**: Form validation/dirty-state-driven submission & discard bars (`Save Changes`, `Save Platform Rules`, `Save & Continue`).
- **`MODAL_STICKY`**: Persistent headers/footers inside multi-step wizards and live preview dialogs (`OfferWizardModal`, `Offer Preview`, `Edit Store Item`).
- **`BULK_ACTION_STICKY`**: Contextual selection bars (`StickyBulkActionBar`) that animate in when >= 1 rows/items are checked.

### Portal Action Matrix

| Portal | Screen / Workflow | Action | Classification | Behavior & Surface |
|---|---|---|---|---|
| **Customer** | Cart / Checkout | `Proceed to Checkout` / `View Cart` | `PRIMARY_ALWAYS_STICKY` | `StickyCartBar` (`bottom-[4.35rem] sm:bottom-5`) with item count, subtotal & savings |
| **Customer** | Checkout | `Place Order · INR Total` | `PRIMARY_ALWAYS_STICKY` | Desktop `StickySidebar` card + Mobile `StickyBottomBar` with loading & double-submit lock |
| **Customer** | Checkout | Checkout Stepper & Jump Links | `PRIMARY_ALWAYS_STICKY` | Top `StickyBar` (`StickyProgress`: Delivery -> Address -> Total) + `Continue Shopping` |
| **Customer** | Checkout | `Clear Cart` (confirmed) | `SECONDARY_STICKY` | Inline confirmation guard in Cart Items box |
| **Customer** | Product Detail | `Add to Cart`, `Buy Now`, Price & Qty | `PRIMARY_CONTEXTUAL_STICKY` | `useStickyBehavior` (`IntersectionObserver`) top `StickyBar` + Mobile expandable `StickyBottomBar` |
| **Customer** | Product Detail | `Wishlist`, `Share Product`, `Visit Store` | `SECONDARY_STICKY` | Available inside top sticky bar and mobile swipe/expand tray |
| **Customer** | Wishlist | `Move All to Cart`, `Share`, Count | `BULK_ACTION_STICKY` | `StickyBottomBar` (`aboveDock`) syncing compatible store items via `CartProvider` |
| **Customer** | Orders / Payment | `Pay Now · INR`, `Copy Ref`, `Continue Shopping` | `PRIMARY_ALWAYS_STICKY` | Top `StickyBar` when UPI payment is due + `StickyBottomBar` for order confirmation reference copy |
| **Store Owner** | Onboarding Wizard | `Step X/5`, `%`, `Auto-save`, `Need GSTIN Help?` | `FORM_STICKY` | Top `StickyBar` throughout registration |
| **Store Owner** | Onboarding Wizard | `Back`, `Save Draft`, `Save & Continue` / `Complete` | `PRIMARY_ALWAYS_STICKY` | `StickyBottomBar` synced per step (`2..5`) |
| **Store Owner** | Dashboard Header | `Store Open Status`, `Notifications`, `Add Product` | `PRIMARY_ALWAYS_STICKY` | Sticky header across all Store Owner tabs |
| **Store Owner** | Onboarding Checklist | `X / Y products added`, `Add Product`, `Submit for Approval` | `PRIMARY_CONTEXTUAL_STICKY` | Top inline `StickyBar` inside `StoreOnboardingProgressCard` respecting dynamic Admin minimum |
| **Store Owner** | Store Settings | `Save Changes`, `Unsaved changes`, `Preview Store` | `FORM_STICKY` | Dirty-tracked `StickyBottomBar` + `beforeunload` warning + section jump `StickyBar` |
| **Store Owner** | My Shelf / Inventory | Search, Filters, `Export CSV`, `Bulk CSV`, `Create SKU` | `SECONDARY_STICKY` | Top inline `StickyBar` in `VendorInventoryManager` |
| **Store Owner** | My Shelf Multi-Select | `Activate`, `Deactivate`, `Export Selected`, `Delete` | `BULK_ACTION_STICKY` | `StickyBulkActionBar` with confirmation for bulk delete |
| **Store Owner** | Orders Queue | Filters, Search, Date Range, `Export CSV` | `SECONDARY_STICKY` | Top inline `StickyBar` in `VendorOrdersQueue` |
| **Store Owner** | Orders Multi-Select | `Accept Pending`, `Export Selected`, `Print Invoice` | `BULK_ACTION_STICKY` | `StickyBulkActionBar` + card receipt print |
| **Admin** | Executive Overview | Date Range (`7D/30D/90D/ALL`), City, `Export CSV`, `Refresh` | `SECONDARY_STICKY` | Top inline `StickyBar` inside `AdminOverviewPanel` |
| **Admin** | Store Owners List | Status Tabs, Search, `Next Pending (N)`, `Export CSV` | `PRIMARY_CONTEXTUAL_STICKY` | Top inline `StickyBar` inside `StoreApprovalsManager` |
| **Admin** | Store Multi-Select | `Approve Selected`, `Suspend Selected`, `Export Selected` | `BULK_ACTION_STICKY` | `StickyBulkActionBar` (`aboveDock`) |
| **Admin** | Store Review Inspector | `Approve`, `Request Changes`, `Reject`, `Under Review`, `Next Pending Store` | `PRIMARY_ALWAYS_STICKY` | Inline sticky workflow strip inside expanded store review |
| **Admin** | Moderation & SKU Sync | Queue Tabs, Search, `Process Next SKU (N)` | `PRIMARY_CONTEXTUAL_STICKY` | Top inline `StickyBar` + `StickyBulkActionBar` (`Approve Selected`) |
| **Admin** | Master Catalogue | Search, `Export CSV`, `Add Master SKU` | `SECONDARY_STICKY` | Top inline `StickyBar` inside `MasterItemManager` |
| **Admin** | Promotional Offers | Search, Status Filter, `Create Offer`, Bulk `Pause/Resume/Archive` | `BULK_ACTION_STICKY` | Top `StickyBar` + `StickyBulkActionBar` (`aboveDock`) |
| **Admin** | Offer Card Preview Modal | Device Switcher (`Mobile/Tablet/Desktop`), `Share Preview Link`, `Edit`, `Publish/Pause` | `MODAL_STICKY` | Sticky modal header and sticky modal action footer |
| **Admin** | Offer Wizard Modal | Step validation notes, `Save Draft`, `Back/Next`, `Submit`, `Approve & Publish` | `MODAL_STICKY` | Sticky header & bottom wizard controls (`OfferWizardModal`) |
| **Admin** | Platform Settings | Section nav, `Reset Defaults`, Dirty state, `Discard`, `Save Platform Rules` | `FORM_STICKY` | Top inline `StickyBar` + `StickyBottomBar` (`aboveDock`) with `beforeunload` guard |
| **Admin** | User Directory | Search, Role Filters, `Export CSV` | `SECONDARY_STICKY` | Top inline `StickyBar` inside `UserManagementManager` |

---

## 2. Reusable Sticky Component Architecture

Located in [`src/components/common/StickyActionSystem.tsx`](../src/components/common/StickyActionSystem.tsx) and [`src/hooks/useStickyBehavior.ts`](../src/hooks/useStickyBehavior.ts):

```text
StickyContainer (reserves bottom padding when fixed bars exist)
├── StickyBar (position: 'top' | 'bottom' | 'inline-top', aboveDock, visible)
│   ├── StickyProgress (step + completion % + accessible progressbar)
│   ├── StickySummary (primary total/count, secondary subtitle, savings pill)
│   └── StickyActionGroup
│       ├── StickyButton (min-h-11 / >=44px target, loading, success, disabledReason)
│       ├── StickyButtonGroup (horizontal scroll-safe cluster)
│       └── StickyDropdown (accessible Escape/outside-click dismiss menu)
├── StickySidebar (lg:sticky desktop summary panel)
├── StickyBottomBar (safe-area-inset bottom fixed action bar)
└── StickyBulkActionBar (selection count + Clear + bulk buttons)
```

### Hook: `useStickyBehavior`
- Uses `IntersectionObserver` (`triggerRef`) to detect hero element exit cleanly without layout thrashing.
- Debounced passive scroll listener computes `'up' | 'down' | 'idle'` direction and pixel `threshold`.
- Tracks `(prefers-reduced-motion: reduce)` so entrance/transition motion disables cleanly when requested.

---

## 3. Z-Index & Safe-Area Tokens (`globals.css`)
- `--hd-z-sticky-top: 25`: Sticky filter/progress bars below global headers (`z-30`) and drawers (`z-40`/`z-50`).
- `--hd-z-sticky-bar: 30`: Bottom floating action bars (`aboveDock` offsets `bottom-[4.35rem]` to avoid overlapping mobile bottom docks).
- `--hd-z-dock: 40`: Primary mobile bottom navigation docks (`CustomerBottomDock`, Admin bottom dock).
- `--hd-z-modal-sticky: 50`: Full-screen modals & dropdown menus (`OfferWizardModal`, Preview Dialog, Edit Modals).
- `.hd-safe-bottom`: Ensures `padding-bottom: max(0.75rem, env(safe-area-inset-bottom))` for notched iOS/Android screens.

---

## 4. Accessibility & Performance Notes
- **Touch targets**: Every `StickyButton` uses `min-h-11` (`44px`) and visible `:focus-visible` amber outline ring.
- **Screen readers**: `StickyBar` uses `role="region"` + `aria-label`; `StickyBulkActionBar` announces selection changes via `role="status" aria-live="polite"`; `StickyButton` passes `aria-busy={loading}` and `title={disabledReason}` when disabled.
- **Double-submit prevention**: `StickyButton` ignores clicks and disables native interaction while `loading={true}`; `checkout/page.tsx` additionally uses `submittingRef` + idempotency key protection.
- **Browser compatibility & reduced motion**: CSS `@media (prefers-reduced-motion: reduce)` disables sticky slide animations cleanly; `window.navigator.share` gracefully falls back to `navigator.clipboard.writeText`.
