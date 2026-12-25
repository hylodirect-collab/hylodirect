# 07 — Step-by-Step New Features Implementation Plan

> **Grounded Strictly in Codebase Gaps:** Every item below maps to an exact verified bug, missing endpoint, security finding, or incomplete flow identified during the read-only audit. Effort estimates: **S** (< 0.5 day), **M** (1–2 days), **L** (3–5+ days).

---

## Phase 1: Launch Blockers, Security Hardening & Pilot Reliability (Do Before Live Traffic)

### 1.1 Harden Seller Onboarding & Auth Security
- **Goal:** Close the verified high-severity security gaps in onboarding, role assignment, lead claims, and cron authentication.
- **Exact Files / Collections Touched:**
  - `src/app/api/v1/seller/onboarding/route.ts`
  - `src/app/api/v1/auth/set-role/route.ts`
  - `src/lib/leads/claim-token.server.ts`
  - `src/app/api/v1/cron/subscriptions/route.ts`
  - `src/lib/auth/phone-unification.server.ts`
  - `src/lib/verification/indian-tax.ts`
- **Step-by-Step Tasks:**
  1. In `seller/onboarding POST`, ignore client-submitted `verificationStatus: 'VERIFIED'` / `verificationSource`; read authoritative verification state from `seller_onboarding/{uid}` server-side.
  2. Require valid HMAC claim signature (`exp`, `sig`) when `claimedLeadId`/`claimedPlaceId` is submitted.
  3. Block `allowFallbackPhone` when `phoneOtpEnabled === true` in production; block direct `merge: true` writes to already-approved `stores/{uid}` (route them into `pendingChanges`).
  4. In `auth/set-role POST`, remove silent `profilePatch.adminRole = 'super_admin'` assignment and prevent unverified `body.profile.phone` from overwriting a `phoneVerified === true` phone.
  5. In `claim-token.server.ts`, fail closed in production if no secret env var is set (also parse `FIREBASE_SERVICE_ACCOUNT_JSON` fallback). Remove hardcoded dev secret in prod.
  6. In `cron/subscriptions GET`, fail closed (`401`) if `CRON_SECRET` is unset in production, and query expired paid plans without restricting to `searchBoostWeight > 1`.
  7. In `reconcile-phone`, call `updateUser(canonicalUid, { phoneNumber })` *before* `deleteUser(currentUid)` (or rollback/stage safely) and add `enforceRateLimit`.
  8. In `indian-tax.ts`, warn/fail if `TAX_HASH_PEPPER` is unset in production.
- **Effort:** **M** | **Dependencies:** Set `CRON_SECRET`, `LEAD_CLAIM_SECRET`, `TAX_HASH_PEPPER` in Vercel env.
- **Acceptance Criteria:** Unverified client payloads cannot forge `VERIFIED` tax status, claim leads without HMAC token, overwrite approved stores, escalate to `super_admin`, or invoke cron without bearer token.

### 1.2 Atomic Coupon Integrity & Admin Order Cancel Fix
- **Goal:** Prevent double coupon redemption races and keep redemption stats accurate on admin cancels.
- **Exact Files / Collections Touched:**
  - `src/app/api/v1/orders/create/route.ts`
  - `src/app/api/v1/admin/orders/route.ts`
  - `src/app/api/v1/admin/offers/route.ts`
  - Collections: `promotional_offers`, `public_promotional_offers`, `promotional_offer_redemptions`, `orders`
- **Step-by-Step Tasks:**
  1. Move `newUserOnly`, `restrictedToUid`, `pincodes`, `storeCategoryIds`, and `minOrderValue` validation *inside* the `orders/create` Firestore transaction.
  2. Replace `Math.random()` 4-digit pickup OTP generation in `orders/create` with `crypto.randomInt(1000, 10000)`.
  3. In `admin/orders PATCH` (`CANCEL_AND_RESTORE`), reuse `prepareCouponRollbackReadsInTransaction` + `applyCouponRollbackWritesInTransaction` so cancelled orders restore coupon usage.
  4. In `admin/offers DELETE`, delete `public_promotional_offers/{offerId}` inside the same soft-delete transaction.
- **Effort:** **S** | **Dependencies:** None.
- **Acceptance Criteria:** Concurrent first-orders with `WELCOME50` allow only 1 redemption; admin cancel restores both stock and coupon count; deleted offers vanish immediately from public carousel.

### 1.3 Dues Settlement & Adjustment API + Admin UI
- **Goal:** Let Admin safely record settled store dues (UPI/cash UTR) with an immutable ledger trail.
- **Exact Files / Collections Touched:**
  - New: `src/app/api/v1/admin/dues/route.ts` (`POST /api/v1/admin/dues`)
  - `src/components/admin/StoreApprovalsManager.tsx` (or new `StoreDuesSettlementModal.tsx`)
  - `src/app/api/v1/admin/stores/route.ts`
  - Collections: `stores`, `ledger_entries`, `admin_audit_logs`
- **Step-by-Step Tasks:**
  1. Create `POST /api/v1/admin/dues` gated by `canApproveStores` (or new `canManageDues`), requiring `{ storeId, amountInr, method: 'UPI'|'CASH'|'ADJUSTMENT', referenceId, note }`.
  2. In a Firestore transaction, write a negative/credit `ledger_entries` row (`entryType: 'SETTLEMENT'`), decrement `stores/{storeId}.duesBalance` (`Math.max(0, ...)`), and automatically clear `isPausedForDues = false` if balance drops below `maxPendingDuesInr`.
  3. Log to `admin_audit_logs` and notify the seller.
  4. Update `admin/stores` so `APPROVE` on a dues-paused store warns instead of silently clearing `isPausedForDues`.
  5. Add a **Settle Dues** modal on the store card in `StoreApprovalsManager.tsx`.
- **Effort:** **M** | **Dependencies:** None.
- **Acceptance Criteria:** Settling ₹2,500 writes an immutable ledger entry, zeroes `duesBalance`, auto-unpauses the store, and notifies the seller.

### 1.4 Sub-Admin `GET` RBAC, Redaction, Dependency & Quick Bug Fixes
- **Goal:** Close read-access exposure, fix misleading UI links, and clean up `package.json`.
- **Exact Files Touched:**
  - `package.json` (add `sharp` explicitly; remove unused `leaflet` / `@types/leaflet` or replace CSS selectors)
  - `src/app/api/v1/admin/{users,leads,data,orders,stores,settings,notifications}/route.ts`
  - `src/lib/observability/logger.server.ts`
  - `src/app/api/v1/storefront/banners/route.ts`
  - `src/app/api/v1/customer/reviews/route.ts`
  - `src/app/[locale]/account/[section]/page.tsx`
  - `public/manifest.json` (align `start_url` with `src/app/manifest.ts`)
  - `src/lib/api/auth.ts` vs `src/app/api/v1/admin/settings/route.ts` (`sessionDurationDays` `1..14` cap mismatch)
- **Step-by-Step Tasks:**
  1. Add module permission guards to admin `GET` routes (prevent `analyst`/`content_editor` from exporting seller leads CSV with phone numbers) and restrict `POST /api/v1/admin/notifications` `critical: true` to `super_admin` / `store_ops_admin`.
  2. Neutralize CSV formula injection (`=`, `+`, `-`, `@` prefix) in `escapeCsvCell` (`admin/leads`).
  3. Add `requireSameOrigin` + `enforceRateLimit` to `POST /api/v1/storefront/banners` and rate limits to `auth/phone/{check,link}` and `partner/claim-lead`.
  4. Fix `partner/claim-lead` catch block so `ApiAuthenticationError` returns `403` (not `500`).
  5. Switch `GET /api/v1/customer/reviews` to `getOptionalApiIdentity` so stale cookies fall back gracefully.
  6. Expand `logger.server.ts` redaction regex for `phoneNumber`, `ownerPhone`, `verifiedPhone`, `secondaryRecoveryEmail`, `assignedToEmail`, `reviewedByEmail`.
  7. Fix `/account/settings` to render a real profile editor (name, phone display, default city) instead of duplicating `NotificationPreferencesPanel`.
  8. Fix `vendor/inventory` `bulk_import` to exclude `isDeleted: true` items when checking `maxItems`.
- **Effort:** **M** | **Dependencies:** None.
- **Acceptance Criteria:** `npm run build` succeeds with declared `sharp`; `analyst` cannot export leads; CSV cells cannot execute formulas; `/account/settings` lets customers edit display name.

---

## Phase 2: Growth, Retention & Operational Smoothness (T+1 to T+6 Weeks)

### 2.1 Scheduled Order SLA Sweep Cron
- **Goal:** Ensure `PENDING_ACCEPTANCE` auto-cancel and `DELIVERED` auto-complete fire on time even when nobody opens the dashboard.
- **Exact Files / Collections Touched:**
  - New: `src/app/api/v1/cron/orders/route.ts`
  - `src/lib/orders/order-lifecycle.server.ts`
  - `vercel.json` *(note: Vercel Hobby only supports 1×/day crons — use external scheduler like GitHub Actions / Cloud Scheduler / Vercel Pro for every-5-min runs)*
- **Step-by-Step Tasks:**
  1. Build `GET /api/v1/cron/orders` protected strictly by `CRON_SECRET` calling `evaluateAndAutoCancelStaleOrders` with bounded batch (max 25 orders).
  2. Call `attributeReferralReward` when auto-completing `DELIVERED` orders (currently skipped!).
  3. Trigger every 5 minutes via Vercel Pro Cron or authenticated external scheduler (GitHub Actions / Cloud Scheduler).
- **Effort:** **S–M** | **Dependencies:** Scheduler capable of `<= 5 min` cadence.
- **Acceptance Criteria:** An unaccepted order placed at 2 AM auto-cancels within 25 minutes without any user opening the app; auto-completed orders trigger ₹25 referral coupons.

### 2.2 Paid Plan Verification UI & Early-Renewal Stacking
- **Goal:** Streamline paid plan sales and stop early renewals from discarding remaining paid days.
- **Exact Files / Collections Touched:**
  - `src/app/api/v1/subscriptions/activate/route.ts`
  - New or update: `src/components/admin/PlansAndReferralsManager.tsx`
  - Collection: `subscription_payment_verifications`
- **Step-by-Step Tasks:**
  1. Update `subscriptions/activate` so renewing an active paid plan extends from `max(now, currentExpiresAt)` instead of resetting `startsAt = now`.
  2. Add an Admin UI tab/modal to record verified UTR payments into `subscription_payment_verifications/{storeId}_{planId}` (or trigger direct activation with audit log).
  3. Stop `referrals.server.ts` from extending `expiresAt` on `starter-free` stores without a distinct bonus field.
- **Effort:** **M** | **Dependencies:** None (optional Phase 3: Razorpay/Cashfree webhook).
- **Acceptance Criteria:** Renewing a plan with 10 days remaining results in `40` days left; admin can verify UTR from UI without API calls.

### 2.3 Customer Risk Strike Dismissal & Per-Item Deep Link (Delivered Order Rating Implemented)
- **Status Update:** Interactive **1–5 star order rating** (`POST /api/v1/orders/rate`) and the unified **Support Tickets** workflow (`Raise Concern` → Customer / Seller / Admin `TicketsBoard` + Firestore `/tickets/{ticketId}` rules) are now **Implemented**.
- **Goal:** Complete the remaining customer feedback links and allow ops to reverse false-positive no-show holds.
- **Exact Files / Collections Touched:**
  - New: `src/app/api/v1/admin/customer-risk/route.ts` (calling existing `dismissCustomerRiskIncident()`)
  - `src/components/admin/UserManagementManager.tsx`
  - `src/app/[locale]/orders/page.tsx`
- **Step-by-Step Tasks:**
  1. Wire `dismissCustomerRiskIncident()` to an Admin API + button on flagged customer cards.
  2. Add an optional **"Rate Individual Item"** deep-link inside delivered/completed order details linking straight to each product detail review section (complementing the live order-level 1–5 star rating).
  3. Add seller `GSTIN` read-only status badge inside `VendorStoreSettingsPanel.tsx`.
- **Effort:** **S** | **Dependencies:** None.
- **Acceptance Criteria:** Admin can lift an accidental `RISK_HOLD`; shoppers can jump directly from `/orders` to individual item reviews in addition to rating the overall order.

### 2.4 Configurable Platform Commission, Global Dark Mode & Kannada Admin Parity
- **Goal:** Move hardcoded business numbers to `platform_settings` and finish bilingual/theme polish.
- **Exact Files / Collections Touched:**
  - `src/lib/orders/order-lifecycle.server.ts` (replace hardcoded `0.03` with `platformSettings.commissionRate`)
  - `src/lib/platform/settings.server.ts` & `src/components/admin/PlatformSettingsManager.tsx`
  - `src/lib/platform/plans.server.ts` (configurable grace days instead of hardcoded `3`)
  - `src/components/vendor/VendorPlanAndReferralCard.tsx` (bilingual WhatsApp share text)
  - `src/components/common/HyloTrustFooter.tsx`, `src/app/[locale]/account/page.tsx` (expose `ThemeModeSwitch` beyond store pages)
  - `messages/{en,kn}.json` + `src/components/admin/*` (incremental Kannada translation of Admin UI)
- **Step-by-Step Tasks:**
  1. Move commission rate (`0.03`), grace days (`3`), and referral coupon expiry (`60`) into `platform_settings` / `platform_config`.
  2. Add Kannada copy for `VendorPlanAndReferralCard.tsx` WhatsApp share message and `VendorOrdersQueue.tsx` buttons.
  3. Gradually migrate inline `isKn` strings and Admin labels into `messages/{en,kn}.json`.
- **Effort:** **M–L** | **Dependencies:** None.
- **Acceptance Criteria:** Changing commission % in Admin updates future orders without redeployment; Kannada WhatsApp shares read naturally in Kannada.

---

## Phase 3: Automation, Multi-Town Readiness & Scale (T+6 Weeks to 6 Months)

### 3.1 Full Multi-Town De-Hardcoding (`shiggaon` → Dynamic `cityId`)
- **Goal:** Launch town #2 (e.g., Haveri / Savanur / Bankapura) with zero code edits.
- **Exact Files Touched:**
  - `src/lib/location/delivery-pin.ts` (replace `SHIGGAON_CENTER` with selected city's `centerLat`/`centerLng`)
  - `src/app/api/v1/partner/import-maps-place/route.ts` (use selected city name/pincode/lat/lng for `locationBias`)
  - `src/components/customer/DeliveryMapPickerModal.tsx` (replace hardcoded `, Shiggaon, Karnataka, India`)
  - `src/lib/platform/referrals.server.ts` (use referrer/referee `cityId` instead of `'shiggaon'`)
  - `src/app/sitemap.ts`, `src/lib/seo/metadata.ts` (iterate all active cities, lift 50-store cap)
  - `src/lib/theme/smart-backgrounds.ts`, `src/components/common/HyloTrustFooter.tsx`, `HomeStorefrontClient.tsx`, `PolicySupportView.tsx`
- **Effort:** **L** | **Dependencies:** Add `centerLat`, `centerLng`, `defaultPincode` to `cities/{cityId}` docs.
- **Acceptance Criteria:** Zero hardcoded `shiggaon` fallbacks in runtime paths; town selector cleanly changes map center, search bias, sitemap, and referral coupons.

### 3.2 Real SMS/Email Channels, Online Payments & Server App Check
- **Goal:** Reduce dependency on Firebase Phone Auth quotas and enable automated billing/alerts.
- **Exact Files Touched:**
  - `src/lib/verification/phone-otp-adapter.ts` (implement actual MSG91/Fast2SMS HTTP dispatch + DLT templates)
  - `src/lib/notifications/dispatcher.server.ts` (wire email provider e.g. Resend + SMS fallback)
  - New: Payment gateway adapter (Razorpay / Cashfree) for paid plans & dues settlement
  - `src/lib/api/auth.ts` (add optional server-side `getAppCheck().verifyToken` enforcement)
- **Effort:** **L** | **Dependencies:** DLT registration, payment gateway KYC, billing upgrade.
- **Acceptance Criteria:** Paid plan purchases and dues settlements auto-reconcile via verified webhooks; server verifies App Check tokens on high-value routes.

### 3.3 City-Scoped Sub-Admins, Offline PWA & Analytics Pipeline
- **Goal:** Support regional ops teams across 5+ towns and unreliable rural connectivity.
- **Exact Files Touched:**
  - `src/lib/auth/admin-permissions.server.ts` (add `assignedCityIds[]` scoping on sub-admins)
  - `public/sw.js` (add stale-while-revalidate caching for app shell, icons, and static assets)
  - `src/lib/seeding/` & `scripts/archive/repair-mojibake.mjs` (add `--dry-run` safety flag)
  - Contingency: Execute [firestore-to-postgres-redis-migration-plan.md](./firestore-to-postgres-redis-migration-plan.md) only when scale triggers in [08-scalable-scope.md](./08-scalable-scope.md) are reached.
- **Effort:** **L** | **Dependencies:** 5+ active towns or `> 500 orders/day`.
- **Acceptance Criteria:** A Haveri `store_ops_admin` can only view/approve Haveri stores and orders; repeat visits feel instant on slow 3G/4G networks.
