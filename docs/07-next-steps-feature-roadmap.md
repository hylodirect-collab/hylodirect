# 07 — Step-by-Step New Features Implementation Plan

> **Synced 2026-12 (Firebase Blaze):** Items shipped through 2026-12 (Run 1 order verification/referral offset, Run 2 seller payment proof/Admin queue, Rules hardening in repo, Price Comparison, Barcode Scanner, Master Library Remediation Phase 1+2, and Multi-Town Ranking Engine Slices A–C) are marked **Implemented** below; remaining security/ops items await execution. Effort estimates: **S** (< 0.5 day), **M** (1–2 days), **L** (3–5+ days).

---

## Phase 1: Launch Blockers, Security Hardening & Pilot Reliability (Do Before Live Traffic)

### 1.1 Harden Seller Onboarding & Auth Security *(Partially Implemented — 2026-12-27)*
- **Shipped (`BUG-06`, `BUG-07`, `BUG-08`):** `claim-token.server.ts` fails closed without `LEAD_CLAIM_SECRET` (hardcoded fallback removed); `seller/onboarding` ignores client-supplied tax `verificationStatus`/`verificationSource` & enforces `verifyLeadClaimToken` on `claimedLeadId`; `auth/set-role` removes silent `adminRole = 'super_admin'` default & protects `phoneVerified`; `cron/subscriptions` fails closed (`500` when unset, `401` with `timingSafeEqual`).
- **Remaining:** Forward signed `exp`/`sig` from `SellerOnboardingWizard.tsx`, block `allowFallbackPhone` when OTP enabled & approved-store overwrites via `onboarding POST`, `reconcile-phone` ordering + rate limit, `TAX_HASH_PEPPER` prod warning, and expired-plan query beyond `searchBoostWeight > 1`.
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

### 1.2 Atomic Coupon Integrity & Admin Order Cancel Fix *(Implemented — 2026-12-27)*
- **Shipped (`BUG-09`):** `orders/create` uses `crypto.randomInt(1000, 10000)` for pickup OTP and re-validates `restrictedToUid`, `pincodes`, `storeCategoryIds`, `minOrderValue`, and `newUserOnly` inside the Firestore transaction; `admin/orders` `CANCEL_AND_RESTORE` calls `prepareCouponRollbackReadsInTransaction`/`applyCouponRollbackWritesInTransaction`; `admin/offers` `DELETE` removes `public_promotional_offers/{offerId}`.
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

### 1.3 Dues Settlement & Seller Payment Proof API + Admin UI — **Implemented (Run 2)**
- **Status (2026-12):** Shipped via `seller_payments` + `seller_payment_utrs` (12-digit UTR validation, global `409 DUPLICATE_UTR` guard, 5/hr/store rate limit, Cloudinary `/api/v1/media/upload` screenshots), server-only Business UPI helper (`HYLODIRECT_UPI_ID` / `HYLODIRECT_UPI_NAME`), Seller UI (`SellerPaymentProofSheet.tsx` → `POST /api/v1/vendor/payments`), and Admin queue (`AdminPaymentsQueue.tsx` → `/api/v1/admin/payments` with `BrandedConfirmModal`, cursor pagination `limit(20)`, atomic `ledger_entries` credit, dynamic `maxPendingDuesInr` auto-unpause, `admin_audit_logs`, and seller notifications).
- **Related Shipped Hardening:** Pre-launch `firestore.rules` hardening completed in repo for `seller_payments`/`seller_payment_utrs`/`admin_audit_logs` locks, `stores/{storeId}` owner/admin-only client reads (+ `toPublicStoreProfile` `duesBalance` redaction), and `tickets/{ticketId}` ownership/field validation (pending `firebase deploy --only firestore:rules,firestore:indexes` & Rules emulator verification).

### 1.4 Sub-Admin `GET` RBAC, Redaction, Dependency & Quick Bug Fixes *(Partially Implemented — 2026-12-27)*
- **Shipped (`BUG-10`, `CR-10`):** Added module-level `GET` RBAC guards across `admin/{leads,orders,stores,data,notifications,merchandising,moderation,phase4,referrals}`, neutralized CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) in `admin/leads`, declared `sharp` (`^0.35.6`) in `package.json`, removed unused `leaflet`/`@types/leaflet`, and aligned `public/manifest.json` `start_url` to `/en/`.
- **Remaining:** `admin/notifications` `critical: true` restriction, `storefront/banners` + phone/claim-lead rate limits, `partner/claim-lead` `403` catch handling, `customer/reviews` optional auth, `logger.server.ts` PII redaction, `/account/settings` profile editor, `bulk_import` `isDeleted` filter, and `sessionDurationDays` cap alignment.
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

### 2.2 Paid Plan Verification UI & Early-Renewal Stacking — **Implemented (Run 2)**
- **Status (2026-12):** Seller proof upload (`SellerPaymentProofSheet` → `POST /api/v1/vendor/payments` with `purpose: 'PLAN'` and `tn=PLAN-<storeId>`) and Admin approval (`AdminPaymentsQueue` → `PATCH /api/v1/admin/payments`) are now shipped and extend subscription plan expiry atomically on approval (alongside `subscription_payment_verifications` / `/api/v1/subscriptions/activate`).
- **Remaining Follow-Up (Optional):** Ensure early plan renewal stacking (`max(now, currentExpiresAt)`) across direct activation paths and stop `referrals.server.ts` from extending `expiresAt` on `starter` stores.

> **2026-12 Shipped Platform Milestones (Outside Original Gap List):** Online Price Comparison (`GET /api/compare-price` + `priceCache/{itemId}` 72h TTL + lazy `ComparePriceTrigger`/`ComparePriceDrawer`), Seller Barcode Scanner (`BarcodeScannerModal` + `GET /api/v1/vendor/barcode`), Master Library Remediation Phase 1 & 2 (`remediate-phase1.ts`, `remediate-phase2.ts`, GS1 `barcode`, `f_auto,q_auto` + `imagePublicId`), Multi-Town Ranking Engine Slices A–C (`ranking_config/global` + `ranking_config/global/towns/{cityId}`, `listingEngine.ts`, `personalizationTracker.ts`, `rankStoresForUser`), and Order `paymentVerification` + atomic `ACCEPTED` referral offset/refund (`Run 1`).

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
  - `src/lib/orders/order-lifecycle.server.ts` (reads `platformSettings.commissionRate`, defaulting safely to `0`)
  - `src/lib/platform/settings.server.ts` & `src/components/admin/PlatformSettingsManager.tsx`
  - `src/lib/platform/plans.server.ts` (configurable grace days instead of hardcoded `3`)
  - `src/components/vendor/VendorPlanAndReferralCard.tsx` (bilingual WhatsApp share text)
  - `src/components/common/HyloTrustFooter.tsx`, `src/app/[locale]/account/page.tsx` (expose `ThemeModeSwitch` beyond store pages)
  - `messages/{en,kn}.json` + `src/components/admin/*` (incremental Kannada translation of Admin UI)
- **Step-by-Step Tasks:**
  1. Move commission rate (`0` default under 0% Commission policy), grace days (`3`), and referral coupon expiry (`60`) into `platform_settings` / `platform_config`.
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
