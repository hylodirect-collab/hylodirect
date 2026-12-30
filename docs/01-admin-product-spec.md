# 01 — Admin Product Document (Features & Flow Diagrams)

> **Status:** Verified against codebase (`src/app/[locale]/admin/**`, `src/components/admin/**`, `src/app/api/v1/**`, `src/lib/**`).  
> **Hosting Plan:** Production backend runs on **Firebase Blaze** while enforcing strict Spark-safe bounded reads and zero unnecessary Cloud Functions. Exact Firestore region is configured outside the repo (verify `asia-south1` in Firebase Console).

---

## 1. Executive Summary

**HyloDirect** is a hyperlocal multi-vendor marketplace piloted in **Shiggaon, Karnataka (`581205`)** connecting local shops (Kirana/Groceries, Hotels & Tiffins, Dairy & Bakery, Farm Fresh, Pharmacy & Health, Hardware & Electricals, Stationery & Books, Home & General) with neighborhood shoppers.

The core trust promise is **"Pay After Store Accepts"**: shoppers place orders with zero upfront online payment, stores confirm availability within a configurable SLA window (default **20 minutes**), and payment is settled directly via UPI/direct handoff (or cash on pickup/delivery) once accepted (`orders.paymentVerification` tracks `UNPAID → MARKED_PAID → VERIFIED` additively alongside `paymentStatus`).

### Three Role-Based Portals

| Portal | Entry Routes | Primary Audience | Core Experience |
| --- | --- | --- | --- |
| **Customer Storefront** | `/en`, `/kn`, `/stores`, `/categories`, `/store/[storeId]`, `/cart`, `/checkout`, `/orders`, `/account`, `/account/tickets`, `/wishlist` | Local shoppers | Browse/search (voice search + Multi-Town Ranking Engine Slices A–C), variant consolidation, live PDP cart stepper & lazy online price comparison (`ComparePriceTrigger` → `GET /api/compare-price`), 3-step checkout with referral wallet offset (`>= ₹149`), coupons, Delivery vs. Self-Pickup, UPI deep-link & `"I've Paid"` verification (`utrLast4`), `#A01` short order numbers, 4-digit pickup OTP, 1–5 star rating, `Raise Concern` support tickets, workspace Back nav. |
| **Seller (Store Partner)** | `/vendor`, `/vendor/dashboard`, `/vendor/onboarding`, `/partner` (aliases: `/seller`, `/vendor/login`, `/vendor/register`, `/vendor/signup`) | Local store owners | 4-phase onboarding (OTP, GSTIN/PAN, Store & UPI, Go Live), Hero store logo & Store Timings tile, Open/Closed toggle, fixed 4-button Inventory bar (`Scan`, `SKU`, `Bundle`, `CSV`) + lazy `BarcodeScannerModal` (`GET /api/v1/vendor/barcode` 3-step lookup) + `My Shelf` Edit modal, `#A01` packing orders + `"Confirm Payment Received"` (`VERIFIED`), **Plans & Billing / Platform Dues** (`SellerPaymentProofSheet` UPI deep-link + 12-digit UTR & Cloudinary screenshot proof), tickets, referrals, preview mode. |
| **Admin Operations** | `/admin`, `/admin/settings`, `/admin/settings/[section]` | Super Admin & Sub-Admins | 5-tab mobile-first console + 14-tile Hub covering KPIs, towns & test seeding, store approvals & change diffs, **Pending Payments** queue (`AdminPaymentsQueue` Approve/Reject with `BrandedConfirmModal`), master catalogue (Phase 1+2 remediated, GS1 `barcode`, `f_auto,q_auto`, `10/20/50` paginator), categories, SKU/offer/review moderation, orders (`#A01`) & disputes, support tickets, users & sub-admins, plans & referrals, merchandising, notifications, audit logs, and trash/recovery. |

### Bilingual Architecture (`EN | ಕನ್ನಡ`)

- **Routing:** `next-intl` v4 (`src/i18n/routing.ts`) with `locales: ['en', 'kn']`, `defaultLocale: 'en'`, `localePrefix: 'always'`.
- **Cookie & Switcher:** `LanguageSwitcher.tsx` persists `NEXT_LOCALE` (`Max-Age=31536000`, `SameSite=Lax`) and `localStorage['hylodirect_locale']`. `src/proxy.ts` redirects `/` to `/en` or `/kn` based on `NEXT_LOCALE`.
- **Translation Storage Split (Verified):**
  - `messages/en.json` and `messages/kn.json` maintain exact leaf key parity across `brand`, `auth`, `admin`, `adminVerification`, `adminFulfillment`, `language`, `account`, `sellerPlaceImport`, and payment verification / seller dues keys.
  - Most Customer and Seller UI copy uses **inline bilingual conditionals** (`isKn ? ... : ...` or `{ en, kn }` fields stored in Firestore docs like `name.en` / `name.kn`).
  - **Gap:** The Admin Portal UI (`src/app/[locale]/admin/page.tsx` and most `src/components/admin/*`) is predominantly **English-only**, even though `<LanguageSwitcher compact />` is shown in the header.

---

## 2. Admin Portal Navigation & Feature Breakdown

Navigation is driven by `AdminBottomDock.tsx` with 5 root tabs (desktop top bar + fixed mobile bottom dock, automatically hidden on `settings`, `merch`, and the Campaign Wizard):

1. **Home** (`home`) — Alert banners (`NEEDS_REVIEW`, `CHANGES_REQUESTED`), Pending Action Queue, and `AdminOverviewPanel`.
2. **Approvals** (`approvals`) — Two sub-tabs: **Offer Moderation** (`AdminPromotionsAndThemesPanel`) and **Products & SKU Sync** (`ProductModerationAndSyncManager`).
3. **Stores** (`stores`) — `StoreApprovalsManager` (deep-linkable via `?tab=stores&filter=NEEDS_REVIEW|CHANGES_REQUESTED|ALL`).
4. **Orders** (`orders`) — `AdminOrdersManager` (live pending badge count).
5. **More** (`more`) — 14-tile Hub gated by `getAdminModulePermissions(callerSubRole)`.

Across list-heavy Admin sections (`MasterItemManager`, `CategoriesManager`, `UserManagementManager`, `StoreApprovalsManager`, `SellerLeadsManager`, `AdminOrdersManager`, `PlansAndReferralsManager`, `AdminRecoveryPanel`), `AdminListPaginator` renders a compact `10 | 20 | 50` selector + `Prev / Next` control pinned cleanly above the mobile bottom dock (`bottom-[calc(54px+env(safe-area-inset-bottom)+8px)]`).

### 2.1 Executive KPIs (`AdminOverviewPanel.tsx`) — Implemented
- **Filters:** Time range (`7d`, `30d`, `90d`, `all`), Town selector (`BrandedSelectField`), **Refresh**, and **CSV Export** (`hylodirect-overview-{range}-{cityId}.csv`).
- **6 KPI Tiles:**
  1. **Stores Pending** (KYC + change requests; luminous glow when `> 0`)
  2. **Store Owners** (total owners, stores, onboarding count)
  3. **SKU Sync Queue** (pending sync + listing approvals)
  4. **Master Catalogue** (total master SKUs + active store items)
  5. **Customers** (flagged + pending reviews)
  6. **Orders (`{range}`)** (order count + GMV in INR)
- **Visuals & Queues:** Daily **Orders & Revenue Trend** bar chart, 3 quick-jump Pending Admin Tasks cards, and **Recent Platform Events** (top 5).
- **Caching:** `GET /api/v1/admin/overview` serves 120s cached aggregates using Firestore `.count()` queries + bounded 150-order scan, plus a live pending-orders count.

### 2.2 Towns & Seeding (`CitiesManager.tsx` + `TestDataSeederBar.tsx`) — Implemented
- **Cities Management:** View active towns, add new town/city, configure `systemDeliveryFee` (`0..500`), `autoCancelMinutes` (`5..60`), and fulfillment rules (`cities` collection via `/api/v1/admin/data`). Multi-town ranking overrides live under `ranking_config/global` and `ranking_config/global/towns/{cityId}`.
- **Non-Production Test Data Seeder:** `TestDataSeederBar.tsx` + `POST /api/v1/admin/seed-test-data` (requires `super_admin` + non-production env guard). Presets: `minimal`, `standard`, `large`; custom Min SKUs (`1–50`); **Seed Data**, **Reset & Seed**, and hold-to-confirm **Wipe**.

### 2.3 Store Approvals & Change Diffs (`StoreApprovalsManager.tsx`) — Implemented
- **Queue Filters:** `NEEDS_REVIEW`, `CHANGES_REQUESTED`, `APPROVED`, `SUSPENDED`, `REJECTED`, `DRAFT`.
- **Actions (`PATCH /api/v1/admin/stores`, requires `canApproveStores`):** `UNDER_REVIEW`, `APPROVE`, `REQUEST_CHANGES`, `REJECT`, `SUSPEND`, `REACTIVATE`, `EDIT_STORE`.
- **Optimistic Concurrency:** Checks `expectedUpdatedAt` / `expectedStatus` and returns `409 CONFLICT_STORE_ALREADY_UPDATED` on stale reviews.
- **Change-Diff Review:** Uses `buildPendingDiffEntries()` (`src/lib/store/pending-changes.ts`) to show side-by-side current vs. requested values (including image previews for logo/cover banner) when an approved store edits live fields via `PUT /api/v1/vendor/dashboard`.
- **Catalogue Inspection Modal:** Scoped cursor-paginated inspection of a store's `store_items` (`GET /api/v1/admin/stores?storeId=...`).
- **Note:** On `APPROVE`, up to 50 pending/draft `store_items` are auto-approved unless `approvePendingProducts === false`, and `STORE_APPROVED` referral attribution triggers on initial approval only.

### 2.4 Master Library, Remediation, Moderation & SKU Sync — Implemented
- **Master Catalogue (`MasterItemManager.tsx`):** Paginated CRUD on `master_items` via `/api/v1/admin/data` (cursor batches of `20–50` with client-side `10 / 20 / 50` `AdminListPaginator` pinned above the bottom dock). Both **Add New Master SKU** and **Edit Master SKU** render in portaled `z-[65]` modals using `useVisualViewportHeight`, with `barcode` (`6–18` digits), `brand`, `packSize`, `comparisonQuery`, `mrpVerified`, and Cloudinary `f_auto,q_auto` + `imagePublicId`. Requires `canManageMasterCatalog`.
- **Master Library Remediation (Phase 1 + Phase 2 Completed):** `scripts/remediate-phase1.ts` & `scripts/remediate-phase2.ts` completed test-data cleanup, GS1 `barcode` backfill, recategorization, duplicate deduplication, optional structured metadata (`brand`, `packSize`, `comparisonQuery`, `mrpVerified`), and Cloudinary `f_auto,q_auto` / `imagePublicId` optimization.
- **Product Moderation & SKU Sync (`ProductModerationAndSyncManager.tsx`):**
  - Reviews seller custom SKU submissions (`seller_sku_submissions`) with fuzzy master match suggestions.
  - Actions (`POST/PATCH /api/v1/admin/moderation`, requires `canModerateProducts`): `MATCH_EXISTING`, create new master SKU, `APPROVE`, `REJECT`, `REQUEST_CHANGES` (bulk supported on `store_items`).
  - Displays **SKU Synchronization Audit Trail** (`sku_sync_audit_logs`).
- **Offer / Phase 4 Moderation (`AdminPromotionsAndThemesPanel.tsx`):** Approves/moderates seller banners (`seller_banners`), combo bundles (`store_bundles`), and store themes (`stores/{id}.theme`) via `/api/v1/admin/phase4`.
- **Review Moderation (`ProductReviewsModeration.tsx`):** Approves/rejects customer item reviews (`product_reviews`) via `/api/v1/admin/reviews`.

### 2.5 Categories & Storefront Merchandising — Implemented
- **Categories (`CategoriesManager.tsx`):** CRUD on `categories` with Cloudinary WebP upload (`uploadImageToCloudinary`). Soft-deletes go to `admin_trash` with linked-item impact checks.
- **Storefront Merchandising (`StorefrontMerchandisingManager.tsx`):** 4 tabs (`verticals`, `stores`, `carousel`, `sections`). Configures 8 storefront verticals + icon presets, pinned chips (max 3), store bestsellers, combo shelf pins, banner order/caps (`carouselMaxBanners: 8`, `dedupeCarouselByStore: true`), and 10 homepage sections via `/api/v1/admin/merchandising`.

### 2.6 Users, Sub-Admins & Break-Glass Recovery (`UserManagementManager.tsx`, `AdminRecoveryPanel.tsx`) — Implemented
- **User Directory:** Tabs for `customer`, `vendor` (Store Owner), and `subadmin`. Supports cursor pagination, provisioning new customers/vendors/sub-admins (`POST /api/v1/admin/users`, `super_admin` only), role updates (`PATCH /api/v1/admin/data`), and hard-deleting non-admin users (`DELETE /api/v1/admin/data`).
- **9 Admin Sub-Roles (`AdminSubRole`):** `super_admin`, `store_ops_admin`, `approver`, `moderation_admin`, `catalog_admin`, `content_editor`, `settings_admin`, `marketing_admin`, `analyst` (default fail-closed read-only role). See full permission matrix in [02-developer-documentation.md](./02-developer-documentation.md).
- **Super Admin Recovery (`AdminRecoveryPanel.tsx`):** Displays boolean env flags (`Env Recovery Email`, `Bootstrap UID` — never secret values), manages secondary break-glass email in `platform_settings/admin_recovery`, supports **Super Admin Invite / Transfer** (co-super-admin or demote self to `store_ops_admin`/`analyst`), and shows last 20 recovery audit events.

### 2.7 Orders & SLA Management (`AdminOrdersManager.tsx`) — Implemented (Partial Cron)
- Cross-store order list displaying sequential short order numbers (`#${getOrderDisplayNumber(ord)}`, e.g. `#A01`, with last-4-char legacy fallback), clean status labels, status tabs (`ACCEPTED`, `COMPLETED`, `CANCELLED`, `REJECTED`, etc.), pinned `AdminListPaginator`, and merged audit logs (`admin_role_audit_logs`, `store_audit_logs`).
- Automatically runs lazy stale-order sweep (`evaluateAndAutoCancelStaleOrders`) on `GET /api/v1/admin/orders`.
- Actions (`PATCH /api/v1/admin/orders`, requires `canApproveStores`): `CANCEL_AND_RESTORE` (cancels order & restores stock; **gap:** does not roll back coupon redemptions) and `ADD_DISPUTE_NOTE`.
- **Platform Settings SLA Config (`PlatformSettingsManager.tsx` → `business-rules`):**
  - `pendingAcceptanceMinutes`: `20`
  - `acceptedMinutes`: `20`
  - `preparingMinutes`: `20`
  - `readyForPickupMinutes`: `20`
  - `outForDeliveryMinutes`: `0` (disabled by default)
  - `deliveredMinutes`: `20`
  - Customer risk / no-show rules: `noShowThreshold: 3`, `noShowWindowDays: 30`, `restrictionDays: 7`. (Note: `dismissCustomerRiskIncident` exists in code but has **no UI/API** yet.)

### 2.8 Growth: Smart Campaigns, Coupons & Referral Rules — Implemented
- **Promotional Offers & Coupons (`PromotionalOffersManager.tsx` + `OfferWizardModal.tsx`):**
  - 4 tabs: `campaigns`, `calendar` (IST timeline), `analytics`, `audit`.
  - 6-step Wizard: 1. Smart Goal Preset & Placement, 2. Bilingual Offer Details, 3. Creative & Media, 4. Targeting & Eligibility, 5. Schedule & Priority (`Asia/Kolkata`), 6. Review & Publish.
  - 5 built-in presets (`WELCOME50`, `SAVE15`, `OPENNOW`, store-owner onboarding drive, `UTSAV100`).
  - Guardrails flag `EXPIRED`, `EXHAUSTED`, `OVERLAP`, and `DUPLICATE`.
  - Public cards projected to `public_promotional_offers` (hides `restrictedToUid` and redemption counts).
- **Referral Rules (`PlansAndReferralsManager.tsx` → `/api/v1/admin/referrals`):**
  - Defaults: Customer reward **₹25** (`customerRewardInr: 25`), Store reward **₹50** (`storeRewardInr: 50`), Seller plan extension **7 days** (`sellerPlanExtensionDays: 7`), Min order **₹149** (`minOrderInr: 149`), Max rewards per referrer **10** (`maxRewardsPerReferrer: 10`), `isActive: true`.
  - Stored in `platform_config/referrals` (mirrored to legacy `referral_rules/default`).

### 2.9 Subscription Plans, Grace Periods & Seller Plan Proof (`PlansAndReferralsManager.tsx`) — Implemented
- Dynamic CRUD on up to 25 plans stored in `platform_config/plans` (`PUT /api/v1/admin/plans`, requires `canManageSettings`).
- Enforces **exactly one active default plan** (`isDefault: true`).
- Defaults:
  - `starter`: ₹0, `365` days, `maxItems: 50`, `searchBoostWeight: 1`, `isDefault: true` (*Get Your Shop Online*).
  - `growth`: ₹399, `30` days, `maxItems: 350`, `searchBoostWeight: 2`, `isDefault: false` (*Most Popular for Local Shops* — 3 months FREE launch promo).
  - `power`: ₹599, `30` days, `maxItems: 1000`, `searchBoostWeight: 3`, `isDefault: false` (*For Top-Rated & Busy Stores*).
- **Grace Period:** Hardcoded **3 days** after `expiresAt` (`graceUntil = expiresAt + 3 days`).
- **Paid Plan & Seller UTR Verification (`SellerPaymentProofSheet` + `AdminPaymentsQueue`):** Sellers pay HyloDirect via the verified server-only Business UPI deep-link (`tn=PLAN-<storeId>`) and submit a 12-digit UTR proof (+ optional `/api/v1/media/upload` Cloudinary screenshot) via `POST /api/v1/vendor/payments`. Admins approve/reject via **Pending Payments** (`AdminPaymentsQueue` → `/api/v1/admin/payments`), which atomically extends plan expiry on approval (and supports `subscription_payment_verifications/{storeId}_{planId}` / Admin direct activation).

### 2.10 Order Payment Verification, Referral Offset & Atomic Dues Ledger — Implemented
- **Order Payment Verification (`orders.paymentVerification`):** Preserves `orders.paymentStatus` (`PAY_AFTER_ACCEPTANCE`, `UPI_REQUESTED`, etc.) while tracking additive verification state (`UNPAID` → `MARKED_PAID` with optional `utrLast4` → `VERIFIED` by `storeOwnerUid`/Admin only; direct UPI deep-links validate store UPI format; `CASH` allowed only when `allowCashOnPickup` is true on self-pickup).
- **Atomic Referral Offset & Refund:** Customer orders `>= ₹149` can reserve `referralCreditUsed` (capped by `min(walletBalance, maxPerOrder, floor(subtotal * 0.20))`). Credit settles atomically **once** at `ACCEPTED` (re-checking `walletBalance >= referralCreditUsed` to block concurrent double-spend, posting credit to `ledger_entries`/`stores.duesBalance` or `planCreditBalance`), and refunds atomically on `REJECTED` / `CANCELLED` / `AUTO_CANCELLED` before `COMPLETED`.
- **Order Dues Accrual:** Automatically appends immutable records to `ledger_entries` whenever an order hits `DELIVERED`, `COMPLETED`, or auto-complete timeout (`commissionRate` from `platform_settings/global`, defaulting to `0` under HyloDirect's locked **0% Commission** policy, + `deliveryFee` if `deliveryFeeOwner === 'PLATFORM'`).
- **Dynamic Auto-Pause Threshold:** Always reads `getPlatformSettings().storeSuspensionRules.maxPendingDuesInr` (default **₹2,500**, never hardcoded ₹500). When `nextDues >= maxPendingDuesInr`, sets `stores/{storeId}.isPausedForDues = true`.
- **Seller Dues Settlement Proof & Admin Queue:** Sellers pay via **"Pay HyloDirect via UPI"** (`tn=DUES-<storeId>`) and submit 12-digit UTRs (`POST /api/v1/vendor/payments`, global duplicate `409 DUPLICATE_UTR` guard via `seller_payment_utrs`, max 5/hour/store). Admin approval (`AdminPaymentsQueue` → `PATCH /api/v1/admin/payments`) atomically credits `ledger_entries`, updates `stores.duesBalance`, auto-clears `isPausedForDues` when `< maxPendingDuesInr`, writes `admin_audit_logs`, notifies the seller, and invalidates caches.

### 2.11 Additional Admin Hub Modules — Implemented
- **Pending Payments Queue (`AdminPaymentsQueue.tsx`):** Cursor-paginated (`limit(20)` + `startAfter`, batch-loaded store names via `adminDb.getAll`, gated to `canManageSettings || canApproveStores`) with `BrandedConfirmModal` Approve & Reject (with reject reason) flows.
- **Support Tickets (`TicketsBoard.tsx`):** Cross-store ticket queue (`GET/PATCH /api/v1/tickets`, `/api/v1/tickets/[ticketId]`, gated to `canApproveStores`, `canManageSettings`, or `analyst`) with status filter pills (`All`, `Open`, `In Progress`, `Resolved`, `Closed`), store filter dropdown, threaded messages (`customer` / `seller` / `admin`), priority escalation, resolution note, Close/Reopen controls, and `10 / 20 / 50` pagination.
- **Seller Leads (`SellerLeadsManager.tsx`):** Manage scraped offline leads (`seller_leads`), generate HMAC claim links, mark contacted/interested/opt-out, create draft stores, bulk assign (max 25), CSV export (max 200 rows).
- **Platform Settings (`PlatformSettingsManager.tsx`):** 7 sub-sections (`business-rules`, `verification`, `fulfillment`, `appearance`, `notifications`, `policies`, `audit-log`) with compact 2-column mobile input grids, Business UPI settings (`payments`), and `storeSuspensionRules.maxPendingDuesInr`.
- **Push & Alerts (`NotificationAnalyticsManager.tsx`):** Analytics, category opt-outs, delivery logs, preference-gated broadcasts (max 100 targets).
- **Audit Logs (`AdminAuditLogsPanel.tsx`):** Combined trail of `admin_audit_logs`, `admin_role_audit_logs`, and `store_audit_logs` with copyable IDs.
- **Trash & Recovery (`TrashManager.tsx`):** Soft-delete retention (default **30 days**, range `7–365`), collision resolution (`overwrite` / `rename` / `merge`), restore, bulk restore, purge expired, and `super_admin` permanent delete with exact-name / `DELETE` confirmation.

---

## 3. Core System Flow Diagrams (Mermaid)

### 3.1 End-to-End Order Lifecycle

> Note: `PREPARING` is retained for backwards compatibility on delivery orders (`MARK_READY` transitions `ACCEPTED` → `PREPARING` for delivery, and `ACCEPTED` → `READY_FOR_PICKUP` for self-pickup). UI labels display it cleanly as Accepted/In Progress. `EXPIRED` appears defensively in helper sets only.

```mermaid
flowchart TD
    Start(["Customer Submits 3-Step Checkout"]) --> Create["POST /api/v1/orders/create<br/>(atomic stock deduct, #A01 seq & coupon redeem)"]
    Create --> Pending["PENDING_ACCEPTANCE<br/>(UI: Awaiting Acceptance · Pay After Store Accepts)"]

    Pending -- "Customer CANCEL<br/>(before lock)" --> Cancelled["CANCELLED<br/>(Stock restored + coupon rolled back)"]
    Pending -- "Vendor REJECT or<br/>Vendor CANCEL" --> Rejected["REJECTED / CANCELLED<br/>(Stock restored + coupon rolled back)"]
    Pending -- "acceptDeadlineAt <= now<br/>(default 20 min lazy sweep)" --> AutoCancel["AUTO_CANCELLED<br/>(code: SLA_TIMEOUT; stock + coupon restored)"]
    Pending -- "Vendor ACCEPT" --> Accepted["ACCEPTED<br/>(UPI_REQUESTED; edit/cancel locked)"]

    Accepted -- "Customer REQUEST_CANCELLATION<br/>(max 1 attempt)" --> CancelReq{"Vendor Reviews<br/>Cancel Request"}
    CancelReq -- "ACCEPT_CANCELLATION" --> Cancelled
    CancelReq -- "DECLINE_CANCELLATION" --> Accepted

    Accepted -- "SELF_PICKUP:<br/>MARK_READY" --> Ready["READY_FOR_PICKUP<br/>(4-digit pickupCode active)"]
    Accepted -- "DELIVERY:<br/>MARK_READY" --> Prep["PREPARING<br/>(legacy internal step)"]
    Accepted -- "DELIVERY:<br/>OUT_FOR_DELIVERY" --> OFD["OUT_FOR_DELIVERY"]
    Prep -- "OUT_FOR_DELIVERY" --> OFD

    Ready -- "Vendor COMPLETE<br/>(verify 4-digit OTP)" --> Completed["COMPLETED<br/>(PAID_CONFIRMED; pickupCode cleared;<br/>dues posted + referral check)"]
    Ready -- "Vendor MARK_PICKUP_NO_SHOW<br/>(note >= 3 chars)" --> NoShow["NO_SHOW_DISPUTED<br/>(Logs customer_risk strike)"]

    OFD -- "Vendor MARK_DELIVERED or<br/>COMPLETE (delivery)" --> Delivered["DELIVERED<br/>(PAID_CONFIRMED; dues posted)"]
    OFD -- "Vendor MARK_CUSTOMER_UNREACHABLE<br/>(note >= 3 chars)" --> NoShow

    Delivered -- "Customer CONFIRM_RECEIVED<br/>(completes delivery + referral)" --> Completed
    Delivered -- "Customer optional 1–5★ Rating" --> Rated["POST /api/v1/orders/rate<br/>(Updates order.rating & store aggregate)"]
    Delivered -- "deliveredMinutes timeout<br/>(default 20 min lazy sweep)" --> AutoCompleted["COMPLETED<br/>(system:auto-timeout; dues posted;<br/>GAP: skips referral trigger)"]

    Accepted -. "Inactivity timeout<br/>(default 20 min)" .-> AutoCancel
    Prep -. "Inactivity timeout<br/>(default 20 min)" .-> AutoCancel
    Ready -. "Inactivity timeout<br/>(default 20 min)" .-> AutoCancel
    OFD -. "outForDeliveryMinutes > 0<br/>(default 0 = disabled)" .-> AutoCancel
```

### 3.2 Store Onboarding & Approval / Change-Diff Flow

```mermaid
flowchart TD
    Lead["Optional: Offline Lead<br/>(seller_leads + HMAC claim link)"] --> Wizard
    Start(["Seller Opens /vendor/onboarding"]) --> Wizard["4-Phase Onboarding Wizard<br/>(server steps 1, 3, 4, 5)"]

    Wizard --> P1["Phase 1: Mobile OTP<br/>(Firebase Phone Auth)"]
    P1 --> P2["Phase 2: Identity & Tax<br/>(GSTIN or PAN + Exemption Check)"]
    P2 --> P3["Phase 3: Store & Payout UPI<br/>(Name, Address/Pin, Delivery, UPI)"]
    P3 --> P4["Phase 4: Review & Submit<br/>(POST /api/v1/seller/onboarding)"]

    P4 --> StorePending["stores/{uid}<br/>(approvalStatus: PENDING_APPROVAL / NEEDS_REVIEW)"]
    StorePending --> AdminQueue["Admin StoreApprovalsManager<br/>(PATCH /api/v1/admin/stores)"]

    AdminQueue -- "UNDER_REVIEW" --> StorePending
    AdminQueue -- "REQUEST_CHANGES" --> ChangesReq["CHANGES_REQUESTED<br/>(Seller updates & resubmits)"]
    ChangesReq --> StorePending
    AdminQueue -- "REJECT" --> StoreRej["REJECTED"]
    AdminQueue -- "APPROVE<br/>(isApproved: true)" --> Live["APPROVED & LIVE<br/>(Auto-approves up to 50 items;<br/>triggers STORE_APPROVED referral)"]

    Live -- "Seller edits via<br/>PUT /api/v1/vendor/dashboard" --> Diff["Staged in pendingChanges<br/>(Live store remains unchanged)"]
    Diff --> DiffReview["Admin Reviews Side-by-Side Diff<br/>(buildPendingDiffEntries)"]
    DiffReview -- "APPROVE" --> Merge["Merges pendingChanges to Live<br/>(Increments storeVersion;<br/>revalidates caches)"]
    DiffReview -- "REQUEST_CHANGES / REJECT" --> Retain["Live Store Stays APPROVED;<br/>pendingChanges retained with adminNote"]
    Merge --> Live

    Live -- "SUSPEND" --> Suspended["SUSPENDED<br/>(isActive: false; isPausedForDues: true;<br/>sessions revoked)"]
    Suspended -- "REACTIVATE / APPROVE" --> Live
```

### 3.3 Subscription Plan Expiry, Grace Period & Shelf-Cap Flow

```mermaid
flowchart TD
    NewStore(["Approved Store"]) --> Free["Default Plan: starter<br/>(₹0, 50 maxItems, boost 1.0x)"]
    Free --> Buy["Seller Selects Paid Plan<br/>(e.g., growth: ₹399, 30d,<br/>350 maxItems, boost 2.0x; power: ₹599)"]

    Buy --> Gate{"Admin-Verified Payment<br/>or Admin Direct Activation?"}
    Gate -- "No" --> Block["HTTP 403<br/>PAYMENT_VERIFICATION_REQUIRED<br/>(Logs PAID_PLAN_ACTIVATION_BLOCKED)"]
    Gate -- "Yes" --> Active["POST /api/v1/subscriptions/activate<br/>(startsAt = now, expiresAt = now + durationDays,<br/>graceUntil = expiresAt + 3 days)"]

    Active --> ShelfCheck{"Adding SKU via<br/>vendor/inventory"}
    ShelfCheck -- "count < plan.maxItems" --> AllowAdd["SKU Added to My Shelf"]
    ShelfCheck -- "count >= plan.maxItems" --> CapHit["Blocked: Shelf Limit Reached<br/>(Prompt to Upgrade Plan)"]

    Active -- "now > expiresAt<br/>and now <= graceUntil" --> Grace["Grace Period (3 Days)<br/>(Keeps paid limits & boost)"]
    Grace -- "Renewed (resets startsAt)" --> Active
    Grace -- "now > graceUntil" --> Cron["Daily Cron 02:00 UTC<br/>(GET /api/v1/cron/subscriptions)<br/>or Dynamic Resolver"]

    Cron --> Downgrade["Reverts to Default Plan<br/>(starter: maxItems 50, boost 1.0x;<br/>existing SKUs remain, new adds capped)"]
```

### 3.4 Atomic Dues Ledger, Auto-Pause & Seller Settlement Flow

```mermaid
flowchart TD
    Trigger(["Order Hits DELIVERED,<br/>COMPLETED, or Auto-Complete"]) --> Tx["Firestore Transaction:<br/>postOrderDuesInTransaction()"]

    Tx --> Idemp{"order.duesPostedAt set<br/>OR ledger_entries exists<br/>for orderId?"}
    Idemp -- "Yes" --> Skip["No-Op (Idempotent Return)"]
    Idemp -- "No" --> Calc["Calculate Dues:<br/>commissionDue = round(itemsSubtotal * commissionRate /* default 0 */)<br/>platformDeliveryDue = deliveryFee if PLATFORM else 0<br/>totalAddedDues = commissionDue + platformDeliveryDue"]

    Calc --> Update["nextDues = currentDues + totalAddedDues<br/>Write ledger_entries/{autoId}<br/>Update order.duesPostedAt"]
    Update --> Warn{"nextDues >= 80% of<br/>maxPendingDuesInr?"}
    Warn -- "Yes (< 100%)" --> Banner["Seller Dashboard Shows<br/>Amber Dues Warning Bar"]
    Warn -- "No" --> Done(["Store Stays Active"])

    Update --> Pause{"maxPendingDuesInr > 0 AND<br/>nextDues >= maxPendingDuesInr<br/>(from platform_settings)?"}
    Pause -- "Yes" --> AutoPause["Set stores/{storeId}.isPausedForDues = true<br/>(autoPausedTriggered: true)"]
    AutoPause --> Blocked["Hidden from Storefront;<br/>Checkout & orders/create Blocked"]
    Blocked --> PayProof["Seller Submits 12-Digit UTR<br/>POST /api/v1/vendor/payments"]
    PayProof --> AdminQueue["Admin Pending Payments Queue<br/>PATCH /api/v1/admin/payments"]
    AdminQueue -- "APPROVE (Atomic Tx)" --> Settle["Credit ledger_entries + Decrement duesBalance<br/>Auto-Unpause if < maxPendingDuesInr"]
    AdminQueue -- "REJECT" --> RejectedPay["Mark REJECTED + reason + Notify Seller"]
```

### 3.5 Referral Attribution, Wallet Offset & Refund Flow

```mermaid
flowchart TD
    Share(["User Shares Referral Link<br/>(/login?ref=HYL... or /partner?ref=HYL...)"]) --> Code["Opaque Code in referral_codes/{code}<br/>(HYL + 6 chars, e.g., HYL4K7M2P)"]
    Code --> Reg["Referee Signs Up & Calls<br/>POST /api/v1/referrals/register"]

    Reg --> Fraud{"Anti-Fraud Checks:<br/>Self-UID? Same Phone?<br/>Existing Order/Store?<br/>Admin/Runner? Cap Reached?"}
    Fraud -- "Failed" --> Block["Skipped / Marked<br/>SELF_REFERRAL_BLOCKED or CAP_REACHED"]
    Fraud -- "Passed" --> PendingRef["Create referrals/{refereeUid}<br/>(status: PENDING)"]

    PendingRef --> Wait{"Qualifying Event"}
    Wait -- "Customer Referee:<br/>CONFIRM_RECEIVED or Pickup COMPLETE<br/>(itemsSubtotal >= minOrderInr ₹149)" --> Qualify["attributeReferralReward()"]
    Wait -- "Seller Referee:<br/>Initial Admin STORE_APPROVED" --> Qualify

    Qualify --> Type{"Is Referrer an<br/>Approved Store?"}
    Type -- "Yes (SELLER_PLAN_AND_DUES)" --> StoreReward["Credit storeRewardInr (default ₹50)<br/>off duesBalance + extend expiresAt<br/>by sellerPlanExtensionDays (default 7d)<br/>+ graceUntil (+3d)"]
    Type -- "No (CUSTOMER_COUPON)" --> CustReward["Issue Wallet / Single-Use Coupon REF...<br/>(default ₹25, minOrder ₹149, max 20% cap;<br/>Atomic spend on ACCEPTED + Refund if<br/>CANCELLED/REJECTED/AUTO_CANCELLED pre-COMPLETED)"]

    StoreReward --> Done(["Increment users.referralRewardsGranted<br/>& referralEarnedInr (max 10 default)"])
    CustReward --> Done
```

### 3.6 Unified Support Ticket Flow (`tickets` Collection)

```mermaid
flowchart TD
    Cust(["Customer Clicks Raise Concern<br/>on Active, Cancelled, or Delivered Order"]) --> Post["POST /api/v1/tickets<br/>(Transactional T01.. seq, infers HIGH/MEDIUM priority)"]
    Post --> Open["OPEN<br/>(Notifies Store Owner)"]

    Open -- "Seller / Admin / Customer<br/>PATCH REPLY" --> InProg["IN_PROGRESS<br/>(Seller or Admin reply moves OPEN to IN_PROGRESS)"]
    InProg -- "Seller MARK_ADDRESSED<br/>(non-closed only)" --> Resolved["RESOLVED<br/>(Seller/Admin sets resolutionNote)"]
    Open -- "Seller MARK_ADDRESSED<br/>or Admin RESOLVE" --> Resolved

    Open -- "Admin ESCALATE" --> Escalated["priority: HIGH<br/>(Remains OPEN or IN_PROGRESS)"]
    InProg -- "Admin RESOLVE" --> Resolved

    Resolved -- "Admin CLOSE" --> Closed["CLOSED<br/>(Customer & Seller replies locked)"]
    Open -- "Admin CLOSE" --> Closed
    Closed -- "Admin REOPEN" --> InProg
```

---

## 4. Documented Capabilities & Remaining Limitations

| Capability | Status | Notes |
| --- | --- | --- |
| Order payment verification & atomic referral offset | **Implemented (Run 1)** | `orders.paymentVerification` (`UNPAID \| MARKED_PAID \| VERIFIED`), validated UPI links, atomic `ACCEPTED` referral offset & pre-`COMPLETED` refund. |
| Dues settlement / Seller UTR proof & Admin queue | **Implemented (Run 2)** | `SellerPaymentProofSheet` (`POST /api/v1/vendor/payments`) + `AdminPaymentsQueue` (`PATCH /api/v1/admin/payments`) with global UTR dedupe, dynamic `maxPendingDuesInr` auto-unpause, and `admin_audit_logs`. |
| Paid subscription verification UI & plan expiry extension | **Implemented (Run 2)** | Same `seller_payments` (`purpose: 'PLAN'`) + `AdminPaymentsQueue` approval extends plan expiry atomically alongside `subscription_payment_verifications`. |
| Online price comparison, barcode scanner & Master remediation | **Implemented** | `GET /api/compare-price` (`priceCache` 72h TTL), `BarcodeScannerModal` (`GET /api/v1/vendor/barcode`), Phase 1+2 Master Library remediation, and Multi-Town Ranking Engine Slices A–C. |
| Firestore Rules hardening (`stores`, `tickets`, `seller_payments`) | **Implemented (Pending Deploy)** | Rules hardened in repo (`stores/{storeId}` `duesBalance` privacy, `tickets/{ticketId}` validation, `seller_payments`/`seller_payment_utrs`/`admin_audit_logs` locks); pending `firebase deploy --only firestore:rules,firestore:indexes` + Rules emulator verification. |
| Scheduled order SLA sweep cron | **Planned** | Currently lazy-evaluated on API reads/transitions or manual `POST /api/v1/orders/sweep-expired`. |
| Admin Kannada localization | **Partial** | Language switcher exists in Admin header, but most admin screens are English-only. |
| Customer risk strike dismissal UI/API | **Partial** | `dismissCustomerRiskIncident()` helper exists in `customer-risk.server.ts`, unused by any route/UI. |
| Email & SMS notification channels | **Stubbed** | Preferences UI/API persist `email`/`sms` toggles, but dispatcher only sends **in-app + FCM Web Push**. |
| Configurable platform commission % | **Implemented** | Reads `platform_settings/global.commissionRate` in `order-lifecycle.server.ts`, defaulting safely to `0` (0% Commission policy; `[0, 1]` bounds). |
