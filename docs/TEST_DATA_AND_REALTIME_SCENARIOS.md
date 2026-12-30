# HyloDirect – Comprehensive Test Data Seeding & Realtime Test Case Scenarios

This guide documents the **non-production test data seeding architecture**, **known synthetic test account credentials**, **reset/regeneration commands**, **realtime/concurrency guarantees**, and **end-to-end test case scenarios** across the Customer, Store Owner, and Admin portals.

---

## 1. Architecture & Audit Summary

### 1.1 Existing Mechanisms & Schema Audited
- **Database & Auth**: Google Cloud Firestore (`firebase-admin`) and Firebase Authentication (`customClaims` + `users/{uid}`).
- **Core Collections**:
  - `users` (+ subcollections `addresses`, `wishlist`)
  - `cities`, `categories`, `master_items`
  - `stores` (canonical key: `ownerUid`), `store_items` (canonical key: `${storeId}_${masterItemId}` or `${storeId}_custom-...`)
  - `seller_onboarding` (keyed by `uid`, stores multi-step GST/PAN onboarding drafts)
  - `seller_sku_submissions` (keyed by `storeItemId`, powers the Admin SKU Review & Master Sync queue)
  - `orders`, `product_reviews`, `product_metrics`
  - `promotional_offers`, `public_promotional_offers`
  - `platform_settings` (`global`, `storefront_merchandising`)
  - `user_notifications` (fetched via `/api/v1/notifications`)
  - Audit trails: `admin_audit_logs`, `sku_sync_audit_logs`, `platform_settings_audit_logs`, `verification_audit_logs`
- **Critical Audit Fixes Implemented**:
  1. **Store Document ID Alignment**: Fixed legacy `seed-test-data` mismatch where stores used arbitrary IDs (`test_store_kirana`) instead of `ownerUid`. All Store Owner portals (`/api/v1/vendor/dashboard`, `/api/v1/vendor/inventory`, `/api/v1/vendor/onboarding/progress`, `/api/v1/vendor/orders`) resolve `stores/{identity.uid}`, so seeded stores are now keyed strictly by their Store Owner's Firebase `uid`.
  2. **Hard Production Guard**: Added `assertNonProductionEnvironment()` in `src/lib/seeding/comprehensive-seeder.ts` blocking execution when `VERCEL_ENV === 'production'`, `APP_ENV === 'production'`, `HYLO_ENV === 'production'`, or `NODE_ENV === 'production'` (unless explicitly running in `staging`, `test`, `development`, or Vercel `preview`).
  3. **Concurrency & Idempotency**:
     - `PATCH /api/v1/admin/stores` now runs inside a Firestore transaction (`runTransaction`) with optimistic conflict checks (`expectedUpdatedAt` / `expectedStatus`) returning HTTP `409` (`CONFLICT_STORE_ALREADY_UPDATED`) when two Admins modify the same store simultaneously, and idempotent skipping when already in the target state.
     - `POST /api/v1/admin/moderation` checks `sub.status !== 'PENDING_REVIEW'` inside its transaction so concurrent SKU approvals cannot create duplicate `master_items`, audit logs, or notifications.
  4. **Granular Admin Sub-Role Enforcement**: Added `src/lib/auth/admin-permissions.server.ts` enforcing `super_admin`, `store_ops_admin`, `moderation_admin`, `catalog_admin`, `settings_admin`, and read-only `analyst` permissions across Admin APIs.
  5. **Near-Realtime Notifications & Inventory Alerts**:
     - `NotificationsBellDrawer` polls `/api/v1/notifications` every 12 seconds while the tab is visible, plus refreshes on window focus and `hylo:refresh-notifications` events.
     - `PATCH /api/v1/vendor/inventory` automatically pushes **Low Stock Warning** (`1..5` units) and **Out of Stock Alert** (`0` units) notifications.

---

## 2. Seeding & Reset Commands (Non-Production Only)

### 2.1 NPM Scripts & CLI Flags
Shared implementation: `src/lib/seeding/comprehensive-seeder.ts`  
CLI entry point: `scripts/seed-comprehensive.mjs`  
Admin API endpoint: `POST /api/v1/admin/seed-test-data` (Super Admin only; UI in Admin Portal -> **Towns** tab -> `TestDataSeederBar`)

```powershell
# Standard comprehensive seed (20 core + 24 extra master SKUs, 15+ Store Owners, 2 extra stores, 4 orders/approved store)
npm run seed:test

# Minimal preset (fast smoke testing; core entities only)
npm run seed:test:minimal

# Large preset (20 core + 60 extra master SKUs, 5 extra stores, 8 orders/approved store)
npm run seed:test:large

# Reset (wipe all isTestData=true documents, then re-seed cleanly)
npm run seed:test:reset

# Wipe test data only (preserves real non-test customer, store, master catalog & order data)
npm run seed:test:wipe
```

Advanced CLI flags & environment variables:
- `--preset=minimal|standard|large`
- `--master-count=<N>` (or `SEED_EXTRA_MASTER_ITEMS=<N>`)
- `--extra-stores=<N>` (or `SEED_EXTRA_STORES=<N>`)
- `--orders-per-store=<N>` (or `SEED_ORDERS_PER_STORE=<N>`)
- `--min-products=<N>` (or `SEED_MIN_PRODUCTS=<N>`, default `10`)
- `--wipe-auth` (also removes `*.test@hylodirect.in` accounts from Firebase Auth during `wipe`/`reset`)
- `--dry-run` (validates guard and reports planned counts without mutating Firestore/Auth)
- `--env-file=<path>` (defaults to `.env.local`)

---

## 3. Documented Test Account Credentials

**Shared Test Password for all seeded accounts:** `Test@1234`  
*(All accounts use synthetic `.test@hylodirect.in` domains and zero real PII.)*

### 3.1 Admin & Sub-Role Accounts (`/en/admin`)
| Role (`adminRole`) | Email | Password | Permissions |
|---|---|---|---|
| `super_admin` | `admin.super.test@hylodirect.in` | `Test@1234` | Full access (Stores, Moderation, Catalog, Settings, Users, Seeding) |
| `store_ops_admin` | `admin.stores.test@hylodirect.in` | `Test@1234` | Store approvals/rejections/suspensions only; 403 on Settings & Catalog writes |
| `moderation_admin` | `admin.moderation.test@hylodirect.in` | `Test@1234` | Product moderation & SKU sync review only |
| `catalog_admin` | `admin.catalog.test@hylodirect.in` | `Test@1234` | Master Catalog & Category management only |
| `settings_admin` | `admin.settings.test@hylodirect.in` | `Test@1234` | Platform Settings (`minProductsBeforeSubmission`, etc.) only |
| `analyst` | `admin.limited.test@hylodirect.in` | `Test@1234` | Read-only dashboards & queues; all write mutations return HTTP `403` |

### 3.2 Store Owner Accounts (`/en/vendor/dashboard` & `/en/vendor/onboarding`)
| Email | Approval / Onboarding State | Tax / KYC Pathway | Products | Key Testing Purpose |
|---|---|---|---|---|
| `so.new.test@hylodirect.in` | No Store (`NO_STORE`) | None | 0 | Brand-new SO starting onboarding from Step 1 |
| `so.draft-incomplete.test@hylodirect.in` | `DRAFT` (Step 3 saved) | GST (unconfirmed) | 0 | Onboarding resume without re-verifying mobile OTP (Scenario 1) |
| `so.gst-registered.test@hylodirect.in` | `ONBOARDING_IN_PROGRESS` | GST Verified + Logo/Banner/Bank | 9 (`min - 1`) | Minimum product threshold disabled -> enabled after +1 SKU (Scenario 2) |
| `so.one-product.test@hylodirect.in` | `ONBOARDING_IN_PROGRESS` | Non-GST Exempt (Missing Logo/Bank) | 1 | 1-product count, unregistered pathway & missing bank/logo edge case |
| `so.ready-exact-min.test@hylodirect.in` | `READY_FOR_SUBMISSION` | GST Verified | 10 (`min`) | Ready to click "Submit Store for Approval" |
| `so.above-min-drafts.test@hylodirect.in` | `ONBOARDING_IN_PROGRESS` | Non-GST Exempt | 13 (`min + 3`, incl. 2 `DRAFT`) | Above minimum + draft listings management |
| `so.submitted-pending.test@hylodirect.in` | `SUBMITTED` | GST Verified | 13 | Concurrent Store Approval (Scenario 8) & first-pass review |
| `so.under-review.test@hylodirect.in` | `UNDER_REVIEW` | Non-GST (`NEEDS_REVIEW`, no bank) | 10 | Internal Admin notes & non-GST eligibility manual review |
| `so.changes-requested.test@hylodirect.in` | `CHANGES_REQUESTED` | GST Verified (no logo/banner) | 10 (2 `CHANGES_REQUESTED`) | Admin feedback -> Seller edits & resubmits (Scenario 4) |
| `so.approved-kirana.test@hylodirect.in` | `APPROVED` (Live) | GST Verified + Full Profile | 17 (variants, 0/low/high stock, custom SKU) | Full storefront, inventory alerts, orders, custom SKUs |
| `so.approved-dairy.test@hylodirect.in` | `APPROVED` (Live) | Non-GST Exempt | 13 | Non-GST live store with orders & low-stock items |
| `so.approved-produce.test@hylodirect.in` | `APPROVED` (Live) | Non-GST (Missing Logo/Banner/Bank) | 10 | Placeholder image & incomplete bank details fallback |
| `so.rejected.test@hylodirect.in` | `REJECTED` | Non-GST (`NEEDS_REVIEW`) | 10 (`REJECTED`) | Rejection feedback & history inspection |
| `so.suspended.test@hylodirect.in` | `SUSPENDED` (`dues: ₹3,200`) | GST Verified | 10 | Dues suspension rule & Admin reactivation test |
| `so.moderation-risk.test@hylodirect.in` | `APPROVED` | GST Verified | 16 (matchable, new, duplicate, incomplete SKUs) | Admin SKU Review Queue & Bulk Moderation (Scenarios 3 & 5) |

### 3.3 Customer Accounts (`/en/login` & `/en`)
- `customer1.test@hylodirect.in` through `customer5.test@hylodirect.in` (Password: `Test@1234`)
- Active Shiggaon (`581205`) customers with saved delivery addresses and order history.
- Active customer coupon: **`TEST50`** (Flat ₹50 off on orders `>= ₹100`).

---

## 4. Realtime & End-to-End Test Case Scenarios

### Scenario 1: Store Owner Onboarding Resume
- **Preconditions**: Run `npm run seed:test`.
- **Account**: `so.draft-incomplete.test@hylodirect.in` / `Test@1234`
- **Steps**:
  1. Log in at `/en/vendor/onboarding`.
  2. Confirm wizard restores **Step 3** with mobile `+91 9845110002` already verified (`phoneVerified`) and draft GSTIN prefilled.
  3. Confirm GST details and advance to Step 4 (`Store Setup`), save progress, and refresh / log out + log back in.
- **Expected Results**: Previously verified mobile number is not requested again; saved GST and Store Setup fields restore automatically without data loss.

### Scenario 2: Minimum Product Requirement & Store Submission
- **Preconditions**: Global setting `minProductsBeforeSubmission = 10` (`seed:test`).
- **Account**: `so.gst-registered.test@hylodirect.in` / `Test@1234` (starts with `9 / 10` products).
- **Steps**:
  1. Open `/en/vendor/dashboard`. Observe progress card displays `9 / 10` and **"Submit Store for Approval"** is disabled.
  2. Open **Add from Master Catalogue**, select any unadded item, enter selling price & stock, and save.
  3. Observe progress updates to `10 / 10` and **Submit Store for Approval** becomes enabled.
  4. Click **Submit Store for Approval** and confirm submission.
- **Expected Results**: Submission succeeds with a `HYLO-STR-...` reference number, store moves to `SUBMITTED`, and a `store_approval` notification appears in the bell drawer.

### Scenario 3: Seller-Created SKU Review & Master Synchronization
- **Accounts**:
  - Store Owner: `so.moderation-risk.test@hylodirect.in` (has 4 pre-seeded `PENDING_REVIEW` custom SKUs) or `so.approved-kirana.test@hylodirect.in`
  - Admin: `admin.moderation.test@hylodirect.in`
- **Steps**:
  1. Optionally create a new custom SKU as Store Owner via **Create New SKU** -> verify it shows `NEW_SKU_PENDING_REVIEW`.
  2. Log in as `admin.moderation.test@hylodirect.in` in `/en/admin` -> **Moderation & SKU Sync** tab.
  3. For `Tata Sampann Unpolished Toor Dal Pack` (barcode `8904043901015`), observe suggested match to `seed-master-toor-dal-1kg`; click **Match to Existing Master SKU**.
  4. For `Shiggaon Heritage 9-Millet Health Mix`, click **Approve as New Master SKU**.
- **Expected Results**:
  - Matched listing inherits canonical Master identity while retaining the seller's custom `sellingPrice` (`₹169`) and `stockQty` (`40`).
  - Newly approved SKU generates a unique `HYLO-SKU-...` code and creates one `master_items` record + `sku_sync_audit_logs` entry.
  - Store Owner receives realtime `sku_sync` notifications within ~12s (or on focus).

### Scenario 4: Store Approval with Changes Requested & Resubmission
- **Accounts**:
  - Admin: `admin.stores.test@hylodirect.in`
  - Store Owner: `so.submitted-pending.test@hylodirect.in` or `so.changes-requested.test@hylodirect.in`
- **Steps**:
  1. Admin inspects `Hiremath Provisions & Mart` (`SUBMITTED`) in **Stores**, clicks **Request Changes** with note `"Add store banner image"`.
  2. Store Owner logs into `/en/vendor/dashboard`, reads feedback banner, updates the requested store setting/image in **Store Settings**, and clicks **Resubmit Store for Approval**.
  3. Admin refreshes/opens Stores queue and clicks **Approve**.
- **Expected Results**: Store status transitions `SUBMITTED -> CHANGES_REQUESTED -> SUBMITTED -> APPROVED`, `approvalHistory` records every actor and timestamp, and seller does not repeat onboarding steps 1–4.

### Scenario 5: Product Moderation Bulk Actions & Duplicate Detection
- **Account**: `admin.moderation.test@hylodirect.in`
- **Steps**:
  1. In `/en/admin` -> **Moderation & SKU Sync** -> **Seller Products**, filter by `PENDING_APPROVAL` (or `ALL`).
  2. Select multiple pending listings via checkboxes -> inspect the sticky bulk action bar -> click **Approve Selected** (or **Reject Selected** with a moderation note).
  3. Inspect **SKU Sync Audit** sub-tab and Store Owner notification drawer.
- **Expected Results**: Selected products update in one batch without altering unrelated stores or master SKU sync status; `admin_audit_logs` and seller `user_notifications` are recorded per item.

### Scenario 6: Inventory Bulk Update & Low/Out-of-Stock Realtime Alerts
- **Account**: `so.approved-kirana.test@hylodirect.in`
- **Steps**:
  1. Open `/en/vendor/dashboard` -> **Shelf Inventory**.
  2. Attempt invalid CSV bulk import or invalid price (`sellingPrice > MRP`) -> verify row/field-level validation error is shown without partial corruption.
  3. Update an item's stock quantity from `> 5` to `3` (Low Stock), and another from `> 0` to `0` (Out of Stock).
  4. Check Notification Bell drawer and view the item as a Customer in `/en/store/<uid>`.
- **Expected Results**: Out-of-stock item becomes unavailable (`isAvailable: false`) on Storefront/Catalog; Store Owner receives **Low Stock Warning** and **Out of Stock Alert** notifications automatically.

### Scenario 7: Master Catalogue Search, Filter & Pagination
- **Accounts**: `so.gst-registered.test@hylodirect.in` (Vendor) and `admin.catalog.test@hylodirect.in` (Admin)
- **Steps**:
  1. Standard seed provides 44+ Master Items (or 80 in `--preset=large`).
  2. Search by name (`Sona`), brand (`Tata Sampann`), barcode (`8901058001059`), and filter by category (`dals-pulses`), stepping through pages.
  3. Try adding an item already present on the store's shelf.
- **Expected Results**: Results update accurately; already-added items cannot be duplicated (`409` conflict / disabled state); newly selected master items require only selling price & stock.

### Scenario 8: Concurrent Store Approval & Conflict Safety
- **Accounts**: `admin.stores.test@hylodirect.in` (Browser Window A) & `admin.super.test@hylodirect.in` (Browser Window B)
- **Steps**:
  1. Open **Stores** -> expand `Hiremath Provisions & Mart` (`SUBMITTED`) in BOTH Window A and Window B, and also open `so.submitted-pending.test@hylodirect.in` in Window C (`/en/vendor/dashboard`).
  2. Click **Approve Store** in Window A -> succeeds (`APPROVED`).
  3. Immediately click **Approve Store** or **Reject** in stale Window B without refreshing first.
  4. Observe Window B's conflict handling, Window A/B metrics, and Window C's Notification Bell.
- **Expected Results**: Window B receives HTTP `409` (`CONFLICT_STORE_ALREADY_UPDATED`), automatically refreshes the store list to show `APPROVED` by `admin.stores.test@hylodirect.in`, prevents duplicate audit/notification writes, and Window C displays the approval notification via 12s visibility polling / focus.

### Scenario 9: Product Image Upload, Optimization & Fallbacks
- **Account**: `so.approved-kirana.test@hylodirect.in` / `so.approved-produce.test@hylodirect.in`
- **Steps**:
  1. Edit/Create a SKU in **Shelf Inventory** and upload multiple images (desktop file picker & mobile camera).
  2. Verify client-side WebP conversion/compression, primary image selection, reordering, and oversized/invalid MIME validation feedback.
  3. Inspect `so.approved-produce.test@hylodirect.in` and `seed-master-toor-dal-dup-risk` (missing image) on Storefront/Catalog.
- **Expected Results**: Missing or failed images cleanly fall back to `/assets/placeholders/products/default-product.svg` without broken image icons or layout shift.

### Scenario 10: Admin Settings Change Without Code Deployment & RBAC Boundary
- **Accounts**: `admin.settings.test@hylodirect.in`, `admin.limited.test@hylodirect.in`, `so.gst-registered.test@hylodirect.in`, `so.submitted-pending.test@hylodirect.in`
- **Steps**:
  1. Log in as `admin.limited.test@hylodirect.in` (`analyst`) and attempt to save Settings -> verify HTTP `403 ADMIN_PERMISSION_DENIED`.
  2. Log in as `admin.settings.test@hylodirect.in` -> **Platform Settings**, change `Minimum Products Before Submission` from `10` to `12`, and Save.
  3. Check `platform_settings_audit_logs` on the Settings page (`previousValue: 10`, `nextValue: 12`, `actorEmail`).
  4. Verify `so.gst-registered.test@hylodirect.in` (draft/in-progress) now needs `12` products, whereas `so.submitted-pending.test@hylodirect.in` (already `SUBMITTED` with `requiredProductsSnapshot: 10`) remains unblocked!
- **Expected Results**: Settings persist dynamically, emit immutable audit trails, protect in-flight submitted stores via `requiredProductsSnapshot`, and enforce role boundaries.

### Scenario 11: Guest Browsing & Checkout Login Return
- **Steps**:
  1. Open `/en/login` while signed out and click **"Continue without login"** (`guest_continue` tracked).
  2. Browse Shiggaon storefront (`Annapurna` / `Siddheshwar Kirana`) and add items to cart.
  3. Click **Proceed to Checkout** -> redirects to `/en/login?next=/checkout` with guest cart intact.
  4. Sign in with `customer1.test@hylodirect.in` / `Test@1234`.
- **Expected Results**: Returns cleanly to `/en/checkout` with all guest cart items preserved and coupon `TEST50` applicable.

### Scenario 12: Cart Toast & "View Cart" Accessibility
- **Viewport**: Mobile (`375x812`) & Desktop (`1280x800`)
- **Steps**:
  1. Click **Add** on a storefront product card.
  2. Observe `HyloToastStack` appears in top-right (`top-[calc(env(safe-area-inset-top)+4.5rem)]`) well clear of the bottom `StickyCartBar` `"View Cart"` CTA.
  3. Tap **Add** rapidly 3 times on different items and immediately tap **"View Cart"** in the bottom bar (or inline in toast).
- **Expected Results**: Zero toast overlap with `"View Cart"`, zero layout shift, queued toast stack stays readable and pauses auto-dismiss on hover/focus.

---

## 5. Realtime Testing Notes & Known Limitations
- **Notification Delivery Model**: Firestore Security Rules (`firestore.rules`) deny direct client SDK reads on `user_notifications` (`allow read, write: if false`). Consequently, `NotificationsBellDrawer` uses visibility-aware **12-second HTTP polling** via `/api/v1/notifications`, augmented by `window` focus listeners and explicit post-action triggers. Expect up to a 12-second lag between cross-tab background events unless switching focus into the tab.
- **Dashboard Metrics Refresh**: `AdminOverviewPanel` and `vendor/dashboard` compute live aggregations from Firestore on mount, filter changes, and after local mutations/tab refreshes (not persistent WebSocket streams).
- **OTP & External GST/PAN APIs**: In non-production environments without `MSG91_AUTH_KEY` / `TWILIO_ACCOUNT_SID` or external GST/PAN provider credentials configured, `/api/v1/seller/auth/otp/send` operates in **sandbox mode** (returning the test OTP in API response) and tax lookup uses checksum + seeded/draft confirmation rather than live third-party GSTN/NSDL calls.
- **Re-seeding Isolation**: Reset/Wipe queries `isTestData == true`. Non-test production/local accounts (e.g., personal Google logins or manually created `make-admin.mjs` accounts without `isTestData: true`) are preserved safely.

---

## 6. Persona-Driven Mobile & Bilingual QA Harness (`qa/`)

Lightweight Playwright harness inspired by the `web-agent-testers` pattern (**not** installed as a dependency, plugin, or GitHub Action). Designed for HyloDirect's multi-town bilingual (`EN | ಕನ್ನಡ`) PWA with zero hardcoded town names or PIN codes.

### 6.1 Files
- [`qa/personas.json`](../qa/personas.json) — 4 India-focused personas:
  - `ravi-shopper-kn` (Galaxy S24, Chromium, `kn-IN`, 200% font scale): town storefront browse, `EN | ಕನ್ನಡ` switch, cart add, stop before payment.
  - `meera-budget-phone` (iPhone SE, WebKit, `en-IN`, dark mode): Seller onboarding, `Starter` / `Growth` / `Power` plan cards (`0% Commission`, `3 Months Growth FREE`), and legal pages (`/privacy-policy`, `/terms-of-service`, `/delete-account`).
  - `kiran-seller-mobile` (Pixel 7, Chromium, `kn-IN`, high contrast / reduced motion): Seller onboarding and Town Hub (`ಟೌನ್ ಹಬ್`) truncation/clipping checks.
  - `anita-keyboard-desktop` (Desktop Chrome, `en-IN`, reduced motion): keyboard-only tabbing across navigation, search, and modals for lost focus.
- [`qa/helpers/wat-checks.ts`](../qa/helpers/wat-checks.ts) — 5 measurable checks:
  1. Interactive tap targets smaller than `24 × 24 px`
  2. Controls/inputs with no accessible name or placeholder-only labels
  3. Horizontal page overflow (`scrollWidth > clientWidth`)
  4. Visible console errors and failed network requests (`>= 400`)
  5. Reduced-motion and keyboard focus-visibility sanity check
- [`qa/specs/persona-smoke.spec.ts`](../qa/specs/persona-smoke.spec.ts) — Replayable starter spec using resilient locators (`getByTestId` → `getByRole` → `getByLabel` → `getByText`), one `test.step(...)` per user action, soft `known bug` annotations, and hard stops before payment or destructive account actions.
- [`qa/playwright.config.ts`](../qa/playwright.config.ts) — Isolated config mapping each persona to its device/browser/locale with `trace: 'off'`, `screenshot: 'off'`, `video: 'off'`, and `reporter: [['list']]`.

### 6.2 Manual On-Demand Run Command
```bash
BASE_URL=<preview-url> npx playwright test qa/specs --trace off --reporter list
```

> **Config note:** Because the root `playwright.config.ts` sets `testDir: './tests/e2e'`, pass `--config=qa/playwright.config.ts` if running with the isolated persona device projects:
> ```bash
> BASE_URL=<preview-url> npx playwright test --config=qa/playwright.config.ts --trace off --reporter list
> ```

### 6.3 Security & Credential Guardrails
- Always keep `--trace off --reporter list` when credentials are used so typed values cannot leak into CI traces or HTML reports.
- Supply any optional synthetic/disposable test account via env vars only (`QA_CUSTOMER_EMAIL`, `QA_CUSTOMER_PASSWORD`, `QA_SELLER_EMAIL`, `QA_SELLER_PASSWORD`, optional `QA_TOWN_ID`). Never commit credentials, real PII, or live UPI details.
