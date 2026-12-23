# HyloDirect — Firestore to PostgreSQL + Upstash Redis Migration Plan (Parked — Phase 2 Contingency)

> **Status: PARKED — Phase 2 Contingency Plan (DO NOT EXECUTE NOW)**  
> **Active Decision:** HyloDirect Shiggaon remains on **Firebase (Firestore + Firebase Auth + FCM)** on the **Blaze plan** with strict cost guardrails, read-spike hardening, Cloudinary media offload, and PII/RBAC fixes (see `docs/firebase-blaze-phase1-hardening-plan.md`).  
> Do **not** install PostgreSQL/Redis client dependencies, write DDL/backfill scripts, or alter working runtime routes to SQL unless one or more explicit Revisit Triggers below are met.

### Explicit Revisit Triggers (When to Activate Phase 2)
Revisit and execute this migration plan only when **any** of the following triggers occur:
1. **Sustained Cost Threshold:** Monthly Firebase bill consistently exceeds **`$15–$25/month`** for 2+ consecutive billing cycles *after* completing Phase 1 read-hardening, summary caching, and Cloudinary media offload.
2. **Scale & Multi-Town Expansion:** Active catalogue (`store_items` + `master_items`) exceeds **`5,000–10,000` SKUs** or platform expands to multiple towns where cross-store/cross-town relational filtering exceeds `unstable_cache` bundle limits.
3. **Workload Complexity:** Business requirements demand complex relational reporting, cross-store ACID multi-cart transactions, or heavy full-text/fuzzy Kannada (`kn`) SQL queries beyond Firebase Firestore capabilities.

---

**Target Codebase:** `hylodirect` (`Next.js 16.5.1` App Router + Turbopack, `React 19.3.1`, `next-intl 4.17.2` EN/KN, Shiggaon PIN `581205`)  
**Scope:** Historical read-only codebase audit + phased Postgres/Redis contingency architecture while retaining **Firebase Auth** token/session verification, Cloudinary/static product assets, and **FCM** dispatch.

---

## Executive Summary

1. **Why Firestore Reads Spiked (`store_items` 4,000–4,824 reads, `product_metrics` 1,838, `stores` 800):**
   All operational data flows through `adminDb` (`src/lib/firebase/admin.ts:37`), wrapped in Next.js per-instance `unstable_cache`. On serverless cold starts or after tag invalidation (`revalidateCacheTags`), `buildCityCatalogBundle` scans up to `600` `store_items` (`src/lib/cache/city-catalog.server.ts:128-155`), `getCachedCategoryCounts` scans up to `2,000` `store_items` (`src/lib/cache/firestore-cache.server.ts:179-182`), `getCachedAdminStoresSummary` scans up to `2,000` `store_items` + `500` `stores` (`src/lib/cache/firestore-cache.server.ts:418-426`), `getCachedEngagementSignals` reads `product_metrics` (`40`) + `product_reviews` (`60`) (`src/lib/cache/city-catalog.server.ts:34-45`), plus 13 unbounded `.get()` sites and 13 N+1/loop query paths multiply read counts across isolates.
2. **Five Critical Audit Discoveries Affecting Scope:**
   - **Media storage is NOT Firebase Storage:** `0` imports of `firebase/storage` or `firebase-admin/storage` exist. User-uploaded store logos, banners, products, and combos are converted via native `sharp` to base64 WebP inside Firestore **`media_assets`** (`src/app/api/v1/media/upload/route.ts:83-98`, served by `src/app/api/v1/media/[assetId]/route.ts:17`), alongside unsigned Cloudinary uploads (`src/lib/cloudinary/uploadWebP.ts:86-122`) for admin categories. `media_assets` **must** be explicitly handled in the migration (moved to object storage/Cloudinary or a dedicated media table/CDN) before decommissioning Firestore.
   - **Client Firestore SDK (`clientDb`) is active in 3 live flows (`5` files total):** `OrderChatSheet` (`src/components/common/OrderChatSheet.tsx:60,92,134,177`), `AccountSectionPage` recent-view fallback (`src/app/[locale]/account/[section]/page.tsx:82`), and `WishlistPage` fallback (`src/app/[locale]/wishlist/page.tsx:134`) call `firebase/firestore` directly in the browser (`0` `onSnapshot` listeners exist). Two unused dead helpers remain in `src/lib/offers/audit.ts:28` and `src/lib/offers/public-sync.ts:10,40`.
   - **RBAC privilege & threshold bugs exist today:** `resolveAdminSubRole` (`src/lib/auth/promo-rbac.ts:43-64`) falls back to `'super_admin'` for unknown/empty `adminRole`; `order-lifecycle.server.ts:7` hardcodes `DUES_AUTO_PAUSE_THRESHOLD = 500` instead of `PlatformSettings.storeSuspensionRules.maxPendingDuesInr` (`2500` in `src/lib/platform/settings.server.ts:55`); `NON_COUNTING_ORDER_STATUSES` (`src/lib/offers/coupon-engine.ts:56`) omits `'AUTO_CANCELLED'`; `'store_manager'`/`'staff'` custom claims checked by `orders/transition/route.ts:80-82,127-130` are never provisioned anywhere.
   - **`PublicStoreSummary` DTO contract:** Uses `addressLine`, `landmark`, and `openingHours` (`src/types/inventory.ts:66-68`) flattened from `StoreProfile.place.addressLine` (`src/lib/cache/firestore-cache.server.ts:354-356`). It has **no** `address` property or nested `place`.
   - **Missing repo artifacts:** Neither `update-cities-fees-mobile.sh` (nor any `*.sh` script) nor `FIRESTORE_QUOTA_OPTIMIZATION_REPORT.md` exists in the repo; city delivery fees (`systemDeliveryFee`, `autoCancelMinutes`) are edited in `src/components/admin/CitiesManager.tsx:84-151` via `/api/v1/admin/data`.

---

## Phase 1: Deep Codebase Audit (Verified Findings)

### 1.1 Framework, Dependencies & Termux/Serverless Compatibility
- **Manifest (`package.json:1-44`):**
  - `next`: `16.5.1` (`eslint-config-next`: `16.5.1`), `react`: `19.3.1`, `react-dom`: `19.3.1`, `next-intl`: `^4.17.2`.
  - Engines: `"node": ">=22.12.0"` (`package.json:41-43`).
  - Existing libraries: `firebase` `^13.5.0`, `firebase-admin` `^14.6.0`, `minisearch` `^7.2.0`, `idb` `^8.0.4`, `leaflet` `^1.9.4`, `lucide-react` `^1.91.0`. No SQL, ORM, or Redis packages are installed yet.
- **Next.js Config (`next.config.ts:1-28`) & TS Config (`tsconfig.json:1-34`):**
  - `images: { unoptimized: true }` (`next.config.ts:7`), wrapped via `createNextIntlPlugin('./src/i18n/request.ts')` (`next.config.ts:4`).
  - `tsconfig.json:32` excludes `node_modules` and `tools`.
- **Native Binary & Termux/Android Risk Assessment:**
  - `src/app/api/v1/media/upload/route.ts:3,8` imports `sharp` inside `export const runtime = 'nodejs'`. Any additional native binary ORM (specifically **Prisma Engine binaries / `libquery_engine`** or native C++ `node-gyp` Postgres/Redis drivers) risks failing builds on **Termux (Android ARM64 Bionic libc)** and bloats Vercel serverless cold starts.
  - **Required Stack Constraint:** Use **100% pure-JS HTTP/Fetch-first clients** — `@neondatabase/serverless` (HTTP mode for stateless queries; pooled WebSocket `Pool` only when executing multi-statement `BEGIN ... COMMIT` transactions; paired optionally with `drizzle-orm` query builder with zero runtime binary engine) and `@upstash/redis` + `@upstash/ratelimit` (REST `fetch` only, zero persistent TCP sockets).

---

### 1.2 Complete Firestore Surface Area Audit
- **Total Paths Discovered:** **52 top-level collections + 4 subcollections** (`users/{uid}/addresses`, `users/{uid}/wishlist`, `orders/{orderId}/messages`, `orders/{orderId}/nudge_cooldowns` = **56 total paths**).
- **Name Mismatch vs Prompt List:**
  - `auth_sessions` -> exists verbatim (`SESSION_COLLECTION = 'auth_sessions'` in `src/lib/api/auth.ts:18`).
  - `admin_audit_logs` -> exists verbatim (`src/app/api/v1/admin/merchandising/route.ts:311`, `moderation/route.ts:247`, `stores/route.ts:297,623`, `src/lib/trash/soft-delete.server.ts:196`).
  - `admin_role_audits` -> **does NOT exist verbatim**; actual collection is **`admin_role_audit_logs`** (`src/app/api/v1/admin/recovery/route.ts:39,131,261`, `users/route.ts:275`, `data/route.ts:316`, `orders/route.ts:165`, `auth/admin-recovery/route.ts:64,135`).
  - Audit logs are split across **7 separate collections**: `admin_audit_logs`, `admin_role_audit_logs`, `store_audit_logs`, `sku_sync_audit_logs`, `platform_settings_audit_logs`, `promotional_offer_audit_logs`, `verification_audit_logs`.

#### A. Client-Side Firestore SDK Usage (`firebase/firestore`)
Zero `onSnapshot`, zero `collectionGroup`, zero client `writeBatch`. Client SDK (`clientDb` in `src/lib/firebase/client.ts:16`) appears in 5 files:
1. `src/components/common/OrderChatSheet.tsx`: `collection(clientDb, 'orders', order.id, 'messages')` (`L60`), `getDocs(..., limit(20))` (`L92`, `L134`), `addDoc` (`L177`). Protected by `firestore.rules:62-99`.
2. `src/app/[locale]/account/[section]/page.tsx`: `getDoc(doc(clientDb, 'store_items', entry.itemId))` (`L82`) inside `Promise.all` when IndexedDB catalog lacks the item.
3. `src/app/[locale]/wishlist/page.tsx`: `getDoc(doc(clientDb, 'store_items', id))` (`L134`) inside `Promise.all` when IndexedDB catalog lacks the item.
4. `src/lib/offers/audit.ts` (*dead/unused*): `addDoc(collection(clientDb, 'promotional_offer_audit_logs'), ...)` (`L28`).
5. `src/lib/offers/public-sync.ts` (*dead/unused*): `deleteDoc` (`L10`), `setDoc` (`L40`) on `public_promotional_offers`.

#### B. Core Collection Inventory (File Paths, Operations, Line Numbers)
- **`store_items`**:
  - Catalog/Cache Reads: `src/lib/cache/city-catalog.server.ts` (`buildCityCatalogBundle`, `L128-155`, max 600); `src/lib/cache/firestore-cache.server.ts` (`getCachedCategoryCounts`, `L179-182`, max 2000; `getCachedAdminStoresSummary`, `L423-426`, max 2000); `src/app/api/v1/stores/[storeId]/route.ts` (`getCachedStoreItemsPage`, `L151-156`; `getCachedStoreItemById`, `L178`); `src/app/api/v1/admin/overview/route.ts` (`.count().get()`, `L70-79`).
  - Client Fallbacks: `account/[section]/page.tsx:82`, `wishlist/page.tsx:134`.
  - Vendor/Admin/Order Reads & Mutations: `admin/merchandising/route.ts:184-199`, `admin/moderation/route.ts:63-81,231-245,369-547`, `admin/orders/route.ts:339-355`, `admin/reviews/route.ts:18` (N+1), `admin/stores/route.ts:44-49,426,597-603`, `offers/validate-coupon/route.ts:38`, `orders/create/route.ts:243,508,592-598`, `orders/transition/route.ts:159-313`, `src/lib/orders/order-lifecycle.server.ts:114-125`, `customer/wishlist/route.ts:59`, `subscriptions/activate/route.ts:23`, `vendor/bundles/route.ts:81-82,157-158`, `vendor/inventory/route.ts:79-87,214-224,336-852`, `vendor/onboarding/progress/route.ts:38-53,148-237`, `src/lib/trash/soft-delete.server.ts:72-128,386,454,543`, `src/lib/seeding/comprehensive-seeder.ts:1866,2023,2415`, `scripts/manage-product-images.mjs:405,593`.
- **`master_items`**:
  - `src/lib/cache/firestore-cache.server.ts` (`getCachedCategoryCounts` max 1500 `L175-178`; `getCachedMasterItemCount` `L211-215`; `getCachedMasterCatalogList` max 1500 `L255-258`); `admin/data/route.ts:117,158,199,225,259,330,357,374`; `admin/moderation/route.ts:84,377-494`; `vendor/inventory/route.ts:101-152,229,281,335,600-601`; `soft-delete.server.ts:68-71,385,453,542`; `comprehensive-seeder.ts:1309,2416`; `scripts/{manage-product-images,seed-daily-kirana,seed-master-library,seed-multi-pack}.mjs`.
- **`stores`**:
  - `src/lib/cache/firestore-cache.server.ts` (`getCachedPublicStoresByCity` max 200 `L318-323`; `getCachedAdminStoresSummary` max 500 `L418-421`); `admin/data/route.ts`; `admin/leads/route.ts:359-401`; `admin/merchandising/route.ts:174,362-500`; `admin/moderation/route.ts:105-107`; `admin/orders/route.ts:102-103`; `admin/phase4/route.ts:54-60,242-265`; `admin/recovery/route.ts:207`; `admin/stores/route.ts:43,218-633`; `admin/users/route.ts:237-273`; `auth/{admin-recovery,session,set-role}/route.ts`; `cache/revalidate/route.ts:24`; `cron/subscriptions/route.ts:16-40`; `orders/create/route.ts:154`; `order-lifecycle.server.ts:159-206`; `partner/import-maps-place/route.ts:285-319`; `referrals.server.ts:140,166-196,305-312,492-506`; `referrals/register/route.ts:69-77`; `seller/auth/otp/verify/route.ts:344`; `seller/onboarding/route.ts:106,533-592,783-933`; `stores/[storeId]/route.ts:134,233`; `subscriptions/activate/route.ts:22-100`; `vendor/{banners,bundles,dashboard,dues,inventory,onboarding/progress,orders,theme}/route.ts`; `tools/lead-scraper/normalize-and-import.mjs:335`.
- **`product_metrics`**:
  - `src/lib/cache/city-catalog.server.ts` (`getCachedEngagementSignals` `L40-45`, `limit(40)`); `src/app/api/v1/storefront/events/route.ts:77-86` (`FieldValue.increment(1)`); `comprehensive-seeder.ts:2240,2428`.
- **`product_reviews`**:
  - `city-catalog.server.ts:34-39` (`limit(60)`); `admin/overview/route.ts:107`; `admin/reviews/route.ts:10-13` (unbounded); `admin/reviews/[reviewId]/route.ts:28-38`; `customer/reviews/route.ts:16-21,63,138-159`; `comprehensive-seeder.ts:2247,2427`.
- **`orders` (+ `messages`, `nudge_cooldowns`)**:
  - `city-catalog.server.ts:78-83` (`limit(50)`); `firestore-cache.server.ts:509-514` (`limit(50)`); `admin/orders/route.ts:203-249,291-376`; `admin/overview/route.ts:95-106`; `customer/orders/route.ts:18-31`; `customer/recommendations/route.ts:35-39`; `customer/reviews/route.ts:58-62,114-118` (unbounded); `coupon-engine.ts:278-282`; `orders/create/route.ts:135,415,482,600-604`; `orders/nudge/route.ts:24-54`; `orders/sweep-expired/route.ts:14-19`; `orders/transition/route.ts:57-700`; `order-lifecycle.server.ts:149-292`; `referrals/register/route.ts:50-54`; `vendor/orders/route.ts:41-83`; `soft-delete.server.ts:129`; `OrderChatSheet.tsx:60,92,134,177`.
- **`users` (+ `addresses`, `wishlist`)**:
  - `admin/{data,notifications,offers,orders,overview,recovery,stores,users}/route.ts`; `auth/{admin-recovery,session,set-role}/route.ts`; `customer/{addresses,addresses/[addressId],profile,wishlist}/route.ts`; `referrals/{me,register}/route.ts`; `seller/{auth/otp/verify,onboarding}/route.ts`; `admin-permissions.server.ts:22`; `firestore-cache.server.ts:462-464`; `admin-alerts.server.ts:20-21`; `dispatcher.server.ts:150`; `order-lifecycle.server.ts:182-217`; `referrals.server.ts:139-488`; `phone-otp.server.ts:343,417-433`; `scripts/make-admin.mjs:37-66`.
- **`categories`**:
  - `firestore-cache.server.ts:136-139` (`getCachedCategories`, max 200); `admin/data/route.ts`; `soft-delete.server.ts:349-352,537`; seed scripts & `manage-product-images.mjs`.
- **`promotional_offers` & siblings (`public_promotional_offers`, `promotional_offer_stats`, `promotional_offer_redemptions`, `promotional_offer_audit_logs`)**:
  - `admin/offers/route.ts`, `admin/overview/route.ts:109`, `orders/create/route.ts:541-592`, `referrals/me/route.ts:47-51`, `referrals.server.ts:516-564`, `offers/track/route.ts:55-66`, `src/lib/offers/{coupon-engine,public-offers.server,audit,public-sync}.ts`.
- **`auth_sessions`**:
  - `src/lib/api/auth.ts:18,154-169,194-198,212-214`; `src/app/api/v1/admin/data/route.ts:313-326,366-371`.
- **Remaining 27 Collections (must be accounted for in Postgres or retired):**
  `platform_settings`, `platform_config`, `subscription_plans`, `cities`, `seller_leads`, `seller_banners`, `store_bundles`, `seller_sku_submissions`, `seller_onboarding`, `seller_tax_registry`, `referral_codes`, `referrals`, `referral_rules`, `ledger_entries`, `customer_risk`, `order_idempotency`, `rate_limits`, `admin_trash`, `media_assets`, `push_tokens`, `user_notifications`, `notification_preferences`, `notification_analytics`, `notification_delivery_logs`, `notification_dedupe`, `otp_challenges`, `seller_otp_challenges`, `phone_otp_rate_limits`, `phone_verified_tokens`, `place_import_cache`, `store_dedup_registry`, `platform_metrics` (`storefront/events/route.ts:37,60`), plus the 7 audit collections above.

#### C. Unbounded `.get()`, High `.limit(>=100)`, and N+1 Risks
- **13 Unbounded `.get()` Sites:**
  1. `src/app/api/v1/admin/notifications/route.ts:16,17,24` (`notification_analytics`, `notification_preferences`, `push_tokens`)
  2. `src/app/api/v1/admin/reviews/route.ts:10-13` (`product_reviews`)
  3. `src/app/api/v1/admin/stores/route.ts:426` (`store_items` inside `runTransaction`)
  4. `src/app/api/v1/admin/trash/route.ts:92` (`admin_trash`)
  5. `src/app/api/v1/customer/addresses/route.ts:39-43,74` (`users/{uid}/addresses`)
  6. `src/app/api/v1/customer/addresses/[addressId]/route.ts:26,89,146` (`users/{uid}/addresses`)
  7. `src/app/api/v1/customer/reviews/route.ts:58-62,114-118` (`orders`)
  8. `src/app/api/v1/customer/wishlist/route.ts:16-20,53` (`users/{uid}/wishlist`)
  9. `src/app/api/v1/notifications/tokens/route.ts:64-68` (`push_tokens`)
  10. `src/app/api/v1/vendor/dashboard/route.ts:43` (`cities`)
  11. `src/lib/offers/public-offers.server.ts:134` (`public_promotional_offers` inside `unstable_cache`)
  12. `src/lib/trash/soft-delete.server.ts:385-386,453-454,542-543` (`master_items` / `store_items` by `categoryId`)
  13. `scripts/manage-product-images.mjs:403-405`
  *(Plus unbounded pagination loops in `tools/lead-scraper/normalize-and-import.mjs:148-161` and `vendor/onboarding/progress/route.ts:218-237`.)*
- **6 High `.limit(>=100)` Sites:** `admin/notifications/route.ts:121` (`300`), `admin/offers/route.ts:190,192` (`100` x2), `admin/trash/route.ts:24` (`100`), `notifications/route.ts:43` (`100`), `vendor/onboarding/progress/route.ts:221` (`300` loop).
- **40 `.count().get()` Sites** and **13 Per-Card / N+1 Loop Sites** (`admin/reviews/route.ts:14-35`, `admin/moderation/route.ts:231-277`, `admin/stores/route.ts:377-681`, `orders/create/route.ts:235-283`, `offers/validate-coupon/route.ts:31-40`, `customer/wishlist/route.ts:58-60`, `account/[section]/page.tsx:71-101`, `wishlist/page.tsx:104-142`, etc.).

---

### 1.3 Domain & Business Logic Invariants
1. **RBAC Role Taxonomy & Gaps:**
   - Canonical `UserRole = 'customer' | 'vendor' | 'runner' | 'admin'` (`src/types/domain.ts:1`, `src/lib/auth/rbac.ts:3-8`), where `'vendor'` represents store owners (`requireStoreOwnerRole` at `src/lib/api/auth.ts:308`). No runner routes exist.
   - `'store_manager'` & `'staff'` appear **only** in `src/app/api/v1/orders/transition/route.ts:80-82,127-130` and `firestore.rules:78-80` checking a `decoded.storeId` claim that is **never** written anywhere; `'subadmin'` in `src/app/api/v1/stores/[storeId]/route.ts:247` is likewise never written to `roles`.
   - **`resolveAdminSubRole` Bug (`src/lib/auth/promo-rbac.ts:43-64`):** Empty or unrecognized `adminRole` returns `'super_admin'`, granting full admin privilege by mistake.
   - **Route Enforcement Mismatches:** `admin/reviews/route.ts:8` & `reviews/[reviewId]/route.ts:12` omit `requireAdminModulePermission` (letting `analyst` mutate reviews); `admin/data/route.ts:218,252,344` requires `canManageUsers` (blocking `settings_admin` from updating `cities`); `admin/merchandising/route.ts:360-367` lets marketing/catalog sub-admins mutate store `deliveryFee`/`freeDeliveryMinCart` (`L431-442`).
   - `orders/sweep-expired/route.ts:9` checks `identity.role !== 'vendor' && identity.role !== 'admin'` directly instead of `getIdentityRoles(identity)`, failing for multi-role users.
2. **Order Creation (`src/app/api/v1/orders/create/route.ts`) & Lifecycle:**
   - Single-store invariant (`L248, L287`), minimum order check (`L339-345`), mode fee math (`STORE_DELIVERY` free threshold `L350-354`, `SYSTEM_DELIVERY` `city.systemDeliveryFee` default `25` `L197`, `SELF_PICKUP` `0` `L406`), platform fee `L198`.
   - **Transaction Gaps in `orders/create`:**
     - `stores/{storeId}` (`L154`) and `store_bundles/{id}` (`L283`) are read **outside** `runTransaction`, creating TOCTOU races if a store is suspended, closed, or re-priced concurrently.
     - `promotional_offers` (`L549`) checks `maxRedemptions` and `perUserLimit` inside TX, **but does NOT re-check `status === 'live'` or `schedule` inside TX** (unlike `redeemCouponTransactionally` at `coupon-engine.ts:374`).
     - `idempotency-key` SHA-256 hash (`order_idempotency/{sha256(uid + ':' + key)}`, `L108-123`) excludes `deliveryLocation` and lacks TTL cleanup.
     - Missing bundles (`L284`) or `qty <= 0` (`L239`) `continue` silently rather than returning HTTP 400.
   - **Coupons (`src/lib/offers/coupon-engine.ts`, `offers/validate-coupon/route.ts`):**
     - `NON_COUNTING_ORDER_STATUSES` (`L56`) omits `'AUTO_CANCELLED'` so SLA-timed-out orders falsely consume `newUserOnly` eligibility (`L284`).
     - `offers/validate-coupon/route.ts:33-53` resolves `store_items` only and ignores `store_bundles`.
     - Coupon usage counters are not rolled back on order cancellation/rejection.
   - **Threshold & Dues Bugs (`order-lifecycle.server.ts`, `settings.server.ts`, `fulfillment-settings.server.ts`):**
     - `DUES_AUTO_PAUSE_THRESHOLD = 500` (`order-lifecycle.server.ts:7`) contradicts `storeSuspensionRules.maxPendingDuesInr = 2500` (`settings.server.ts:55`).
     - `autoCancelMinutes` (`cities/{cityId}`, default `25` in `orders/create:193-196`) contradicts `orderInactivityTimeouts.pendingAcceptanceMinutes` (`20` in `settings.server.ts:60`), causing premature auto-cancellation.
     - `defaultFreeDeliveryMinCart` (`fulfillment-settings.server.ts:52-55`, default `499`) is only used as a Seller UI default (`VendorStoreSettingsPanel.tsx:276`), never as a checkout fallback (`orders/create:352`).
     - `vendor/inventory/route.ts` enforces plan `maxItems` (`L383,474,614`) non-transactionally and counts deleted items.
     - `subscriptions/activate/route.ts:48-119` activates paid plans without payment verification.
3. **Seeding & City Fee Mutation Scripts:**
   - `update-cities-fees-mobile.sh` **does not exist**.
   - `seed-comprehensive` (`src/lib/seeding/comprehensive-seeder.ts`) overwrites `platform_settings/global` (`L1275`), `cities/shiggaon` (`L1247`), `promotional_offers` counters (`L2263`), store balances, and stock when re-run; `WIPE_COLLECTIONS` (`L2413-2429`) omits 8 test-related collections (`cities`, `categories`, `platform_settings`, `order_idempotency`, `ledger_entries`, etc.).
   - `scripts/{seed-daily-kirana,seed-master-library,seed-multi-pack}.mjs` unconditionally overwrite `imageUrl: ''` and prices with zero production env guard.

---

### 1.4 Caching, Rendering Modes, Search & Bilingual DTOs
- **Next.js Rendering (`0` `"use cache"`, `0` `cookies()`/`headers()` in pages):**
  - **ISR (`revalidate = 300`):** `src/app/[locale]/page.tsx:8`, `stores/page.tsx:9`, `categories/page.tsx:10`, `categories/[slug]/page.tsx:10`, plus `sitemap.ts:6` (`3600`).
  - **Server `unstable_cache`:** `city-catalog.server.ts` (`900s`), `firestore-cache.server.ts` (`600–3600s`), `phase4-cache.server.ts` (`300s`), `public-offers.server.ts` (`900s`), `settings/fulfillment/verification` (`900s`), `plans/referrals` (`300s`), `admin/overview` (`120s`), `stores/[storeId]` (`300–600s`), `customer/reviews` (`600s`).
  - **Client Waterfall Routes (`'use client'`, zero SSR data props):** `/store/[storeId]` (`useEffect` `no-store`), `/store/[storeId]/product/[itemId]` (sequential waterfall: store+item -> recommendations -> reviews), `/checkout`, `/orders` (polls every 15s while visible & active).
  - **Global Root Waterfall:** `LocaleLayout` (`src/app/[locale]/layout.tsx:60-62`) mounts `PublicConfigProvider` (fetches `/api/v1/config/public` + polls `?versionOnly=1` every 120s at `PublicConfigProvider.tsx:231-332`) and `AuthSessionProvider` (`GET /api/v1/auth/session`).
  - **Invalidation Gaps:** `orders/sweep-expired` & `evaluateAndAutoCancelStaleOrders` restore stock without calling `revalidateCacheTags`; `orders/transition` (`COMPLETED`) & order completion do not invalidate `CACHE_TAGS.RECOMMENDATIONS` / `CITY_CATALOG`.
- **Search (`src/lib/search/cityCatalogSearch.ts`):**
  - Client `MiniSearch` runs with default tokenizer (**no Unicode `.normalize('NFC')`**), numeric `fuzzy: 0.2` over UTF-16 code units (weak for Kannada matras/virama `\u0CCD`), asymmetric `categoryNameEn` boost (`1.5` vs `1.0` `categoryNameKn` `L152`), and `storeFields` (`L116-149`) dropping `inStock`, `stockQty`, `brand`, `isCombo`, `bundleId`, `variants`.
  - `src/app/api/v1/catalog/categories/route.ts:36-37` omits `categoryNameKn` from search matching.
- **DTO & Bilingual Contracts (`src/types/*.ts`):**
  - `PublicStoreSummary` (`src/types/inventory.ts:48-84`) exposes `addressLine`, `landmark`, `openingHours` — **keep this exact contract**.
  - `BilingualText` is defined twice (`src/types/admin.ts:1-4` required `kn`, `src/types/promotional-offers.ts:62-65` optional `kn?`); nested `{ en, kn }` vs flattened `En/Kn` fields differ across DTOs and must be mapped identically in Postgres SQL -> DTO transformers.

---

### 1.5 Auth, Admin SDK, Push & Logging Risks
- **`src/lib/firebase/admin.ts`:** `sanitizePrivateKey` (`L5-15`) fails on JSON blobs, double-escaped `\\\\n`, or CRLF `\\r\\n`; missing env vars trigger credential-less `initializeApp()` (`L30-33`) that locks the broken default app in `getApps()`; CLI scripts bypass `admin.ts`.
- **Session (`src/lib/api/auth.ts`):** `globalThis.__hyloSessionCache` (`30s` TTL `L17-18`) is per-isolate (revoked cookies stay valid up to 30s across instances unless `revokeRefreshTokens` runs); `clampSessionDurationDays` permits 30d while Firebase session cookie caps at 14d (`L16,21-26`); `GET /api/v1/auth/session:54` misses `adminRole` claim drift; `admin/recovery` (`POST`) misses `revokeRefreshTokens`.
- **Rate Limiting (`src/lib/api/rate-limit.ts`):** Implemented via Firestore `rate_limits` transactions; missing completely on `orders/create`, `orders/transition`, `offers/validate-coupon`, `auth/session`, `auth/set-role`, `referrals/register`.
- **Push (`dispatcher.server.ts` & `NotificationPreferencesPanel.tsx:83`):** Client registers synthetic `` `webpush-${uid}-${platform}` `` tokens (no `firebase/messaging` `getToken()` or `firebase-messaging-sw.js`), so FCM prunes them on send.
- **Logging / PII Leaks:** Zero structured logger (`console.error`/`warn` only). Plaintext phone/IP saved to `seller_otp_challenges` & `otp_challenges`; raw IP stored in `verification_audit_logs.ipHash` (`src/lib/verification/audit.ts:34`); raw email logged in `comprehensive-seeder.ts:1228`; `txErr.message` / `err.message` returned to callers in `orders/create:655` and `admin/seed-test-data:188`.

---

## Phase 2: Target Architecture & Full Migration Plan

### 2.1 Open Questions & Ambiguities Requiring Confirmation Before Implementation
1. **`media_assets` Storage Target:** Since Firebase Storage is **not** used and uploaded images live as base64 WebP docs in Firestore `media_assets` (`~50–120 KB`/asset), should Step 2:
   - *(Option A — Recommended, Zero Extra Cost/DB Bloat)* Migrate all existing `media_assets` + new uploads in `/api/v1/media/upload` to **Cloudinary** (already configured in `src/lib/cloudinary/uploadWebP.ts`) or Cloudflare R2, storing only `url` + `thumbUrl` strings in Postgres?
   - *(Option B)* Temporarily mirror `media_assets` into a dedicated Postgres `media_assets (detail_bytes BYTEA, thumb_bytes BYTEA)` table behind CDN `immutable` headers (`31536000s`) until an object store is added (watch Neon 512 MB free storage cap!)?
2. **Termux Compatibility & `sharp`:** `package.json` runtime on Vercel uses `sharp` inside `media/upload/route.ts`. Confirm whether Termux developers run `next build` / `tsc` with server-side upload routes mocked/unused locally or need a `sharp` dynamic-import fallback when native `sharp` fails on Android Bionic.
3. **Rule Reconciliation (`DUES` & `AUTO_CANCEL`):** Confirm making `PlatformSettings.storeSuspensionRules.maxPendingDuesInr` (`2500` vs hardcoded `500` in `order-lifecycle.server.ts:7`) the single source of truth, unifying `pendingAcceptanceMinutes` vs `cities.autoCancelMinutes`, and whether `orders/transition` `'store_manager'`/`'staff'` roles should be formally added to `VALID_USER_ROLES` + provisioned or removed.
4. **Upstash Redis Tier Selection:** Confirm Upstash PAYG ($0.20/100k commands with $2/mo budget cap) vs Strict Free Tier (`10,000 cmds/day` max — which requires disabling or lengthening the 120s `PublicConfigProvider` poll via CDN `s-maxage` + short L1 memory cache).
5. **Dual-Write & Auth Window Tolerance:** Confirm whether keeping `OrderChatSheet` REST polling (`15s`) vs lightweight SSE/Redis PubSub suffices once Firestore `orders/{id}/messages` client SDK is retired.

---

### 2.2 Target PostgreSQL Schema, Indexing & Connection Pooling

#### A. Core Principles & Pooling Strategy
- **Serverless Driver Stack:**
  - Read / single-statement queries: `@neondatabase/serverless` `neon()` HTTP client (or `drizzle-orm/neon-http`) — zero TCP handshake, zero native binaries, Termux-safe, Edge-safe.
  - Multi-statement ACID transactions (`orders/create`, `orders/transition`, `referrals`, `admin/stores` approval): `@neondatabase/serverless` WebSocket `Pool` (`max: 5`, `idleTimeoutMillis: 10_000`) OR Supabase Supavisor Transaction Pooler (`:6543`, `postgres` pure-JS driver with `prepare: false`).
  - Schema migrations: `drizzle-kit` / numbered SQL migration files checked into `supabase/migrations/` or `db/migrations/` and run via CI / Termux CLI (`node scripts/db-migrate.mjs`).
- **Extensions Required:**
  ```sql
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  ```

#### B. Relational DDL (Normalized Source-of-Truth Tables)
```sql
-- 1. Geography & Config
CREATE TABLE cities (
  id                  TEXT PRIMARY KEY,
  name_en             TEXT NOT NULL,
  name_kn             TEXT NOT NULL DEFAULT '',
  pincodes            TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  system_delivery_fee INTEGER NOT NULL DEFAULT 25 CHECK (system_delivery_fee >= 0),
  auto_cancel_minutes INTEGER NOT NULL DEFAULT 25 CHECK (auto_cancel_minutes BETWEEN 5 AND 180),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  is_seeded           BOOLEAN NOT NULL DEFAULT FALSE,
  seeded_at           TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE platform_configs (
  namespace   TEXT PRIMARY KEY, -- 'settings_global', 'public_config_meta', 'merchandising', 'promo_carousel', 'admin_recovery', 'plans', 'referrals', 'verification', 'fulfillment'
  version     INTEGER NOT NULL DEFAULT 1,
  payload     JSONB NOT NULL,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Users, Sub-Profiles & Auth Sessions
CREATE TABLE users (
  uid                  TEXT PRIMARY KEY, -- Firebase Auth UID
  name                 TEXT NOT NULL DEFAULT '',
  email                TEXT,
  email_lower          TEXT GENERATED ALWAYS AS (LOWER(email)) STORED,
  phone                TEXT, -- Normalized E.164 (+91...)
  primary_role         TEXT NOT NULL DEFAULT 'customer' CHECK (primary_role IN ('customer','vendor','runner','admin')),
  roles                TEXT[] NOT NULL DEFAULT ARRAY['customer']::TEXT[],
  admin_role           TEXT CHECK (admin_role IS NULL OR admin_role IN ('super_admin','marketing_admin','store_ops_admin','moderation_admin','catalog_admin','settings_admin','content_editor','approver','analyst')),
  city_id              TEXT REFERENCES cities(id),
  wallet_balance_inr   INTEGER NOT NULL DEFAULT 0 CHECK (wallet_balance_inr >= 0),
  referral_code        TEXT UNIQUE,
  phone_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  is_flagged           BOOLEAN NOT NULL DEFAULT FALSE,
  flag_reason          TEXT,
  is_deleted           BOOLEAN NOT NULL DEFAULT FALSE,
  is_test_data         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_users_phone_active ON users(phone) WHERE phone IS NOT NULL AND is_deleted = FALSE;
CREATE INDEX idx_users_role_active ON users(primary_role, created_at DESC) WHERE is_deleted = FALSE;
CREATE INDEX idx_users_roles_gin ON users USING GIN(roles);

CREATE TABLE auth_sessions (
  session_hash      TEXT PRIMARY KEY, -- SHA-256 of Firebase session cookie
  uid               TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  primary_role      TEXT NOT NULL,
  roles             TEXT[] NOT NULL,
  admin_role        TEXT,
  session_meta      JSONB NOT NULL DEFAULT '{}'::JSONB,
  expires_at        TIMESTAMPTZ NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_auth_sessions_uid ON auth_sessions(uid);
CREATE INDEX idx_auth_sessions_exp ON auth_sessions(expires_at);

CREATE TABLE user_addresses (
  id             TEXT PRIMARY KEY,
  uid            TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  label          TEXT NOT NULL DEFAULT 'Home',
  line1          TEXT NOT NULL,
  landmark       TEXT NOT NULL DEFAULT '',
  pincode        TEXT NOT NULL,
  lat            DOUBLE PRECISION,
  lng            DOUBLE PRECISION,
  is_default     BOOLEAN NOT NULL DEFAULT FALSE,
  is_test_data   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_user_addresses_uid ON user_addresses(uid);

-- 3. Categories, Master Catalog & Stores
CREATE TABLE categories (
  id          TEXT PRIMARY KEY,
  name_en     TEXT NOT NULL,
  name_kn     TEXT NOT NULL DEFAULT '',
  image_url   TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE master_items (
  id                       TEXT PRIMARY KEY,
  system_sku               TEXT UNIQUE,
  brand                    TEXT NOT NULL DEFAULT '',
  category_id              TEXT NOT NULL REFERENCES categories(id),
  subcategory              TEXT NOT NULL DEFAULT '',
  name_en                  TEXT NOT NULL,
  name_kn                  TEXT NOT NULL DEFAULT '',
  description_en           TEXT NOT NULL DEFAULT '',
  barcode                  TEXT,
  pack_size                TEXT NOT NULL DEFAULT '',
  unit                     TEXT NOT NULL DEFAULT '',
  variant_group_id         TEXT,
  variant_label_en         TEXT,
  variant_label_kn         TEXT,
  suggested_mrp            INTEGER NOT NULL DEFAULT 0 CHECK (suggested_mrp >= 0),
  suggested_selling_price  INTEGER NOT NULL DEFAULT 0 CHECK (suggested_selling_price >= 0),
  image_url                TEXT NOT NULL DEFAULT '',
  images                   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  attributes               JSONB NOT NULL DEFAULT '{}'::JSONB,
  search_tokens            TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  search_text_en           TEXT NOT NULL DEFAULT '',
  search_text_kn           TEXT NOT NULL DEFAULT '',
  search_tsv               TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', COALESCE(name_en,'') || ' ' || COALESCE(brand,'') || ' ' || COALESCE(search_text_en,'')), 'A') ||
    setweight(to_tsvector('simple',  COALESCE(name_kn,'') || ' ' || COALESCE(search_text_kn,'')), 'A')
  ) STORED,
  source                   TEXT NOT NULL DEFAULT 'system',
  is_active                BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted               BOOLEAN NOT NULL DEFAULT FALSE,
  is_test_data             BOOLEAN NOT NULL DEFAULT FALSE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_master_items_cat ON master_items(category_id, name_en) WHERE is_deleted = FALSE AND is_active = TRUE;
CREATE INDEX idx_master_items_tsv ON master_items USING GIN(search_tsv);
CREATE INDEX idx_master_items_trgm_en ON master_items USING GIN(search_text_en gin_trgm_ops);
CREATE INDEX idx_master_items_trgm_kn ON master_items USING GIN(search_text_kn gin_trgm_ops);

CREATE TABLE subscription_plans (
  id                  TEXT PRIMARY KEY,
  name_en             TEXT NOT NULL,
  name_kn             TEXT NOT NULL DEFAULT '',
  price_inr           INTEGER NOT NULL CHECK (price_inr >= 0),
  duration_days       INTEGER NOT NULL CHECK (duration_days > 0),
  max_items           INTEGER NOT NULL CHECK (max_items > 0),
  search_boost_weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  description_en      TEXT NOT NULL DEFAULT '',
  features            TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  display_order       INTEGER NOT NULL DEFAULT 0,
  is_default          BOOLEAN NOT NULL DEFAULT FALSE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE stores (
  id                         TEXT PRIMARY KEY, -- Matches owner UID for canonical owner stores, or slug ID
  owner_uid                  TEXT NOT NULL REFERENCES users(uid),
  owner_email                TEXT NOT NULL DEFAULT '',
  owner_name                 TEXT NOT NULL DEFAULT '',
  name_en                    TEXT NOT NULL,
  name_kn                    TEXT NOT NULL DEFAULT '',
  phone                      TEXT NOT NULL DEFAULT '',
  upi_id                     TEXT NOT NULL DEFAULT '',
  city_id                    TEXT NOT NULL REFERENCES cities(id),
  pincodes                   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  store_category             TEXT,
  logo_url                   TEXT,
  banner_url                 TEXT,
  -- Address / Place flattened & preserved for PublicStoreSummary.addressLine mapping
  address_line               TEXT NOT NULL DEFAULT '',
  landmark                   TEXT NOT NULL DEFAULT '',
  opening_hours              TEXT NOT NULL DEFAULT '',
  google_place_id            TEXT,
  google_maps_url            TEXT,
  lat                        DOUBLE PRECISION,
  lng                        DOUBLE PRECISION,
  -- Availability & Fulfillment
  is_open                    BOOLEAN NOT NULL DEFAULT TRUE,
  closed_note                TEXT NOT NULL DEFAULT '',
  schedule                   JSONB,
  manual_override            JSONB,
  has_own_delivery           BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_fee               INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  free_delivery_min_cart     INTEGER NOT NULL DEFAULT 0 CHECK (free_delivery_min_cart >= 0),
  min_order_value            INTEGER NOT NULL DEFAULT 0 CHECK (min_order_value >= 0),
  self_pickup_enabled        BOOLEAN NOT NULL DEFAULT TRUE,
  pickup_prep_minutes        INTEGER NOT NULL DEFAULT 15 CHECK (pickup_prep_minutes BETWEEN 1 AND 240),
  system_delivery_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
  -- Moderation, Plan & Financials
  approval_status            TEXT NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','ONBOARDING_IN_PROGRESS','READY_FOR_SUBMISSION','SUBMITTED','UNDER_REVIEW','CHANGES_REQUESTED','APPROVED','REJECTED','SUSPENDED')),
  is_approved                BOOLEAN NOT NULL DEFAULT FALSE,
  is_active                  BOOLEAN NOT NULL DEFAULT TRUE,
  dues_balance               INTEGER NOT NULL DEFAULT 0 CHECK (dues_balance >= 0),
  is_paused_for_dues         BOOLEAN NOT NULL DEFAULT FALSE,
  active_plan_id             TEXT REFERENCES subscription_plans(id),
  plan_expires_at            TIMESTAMPTZ,
  search_boost_weight        DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  snapshot_limits            JSONB,
  -- Branding & Pending Changes
  display_template           TEXT,
  admin_template_override    TEXT,
  template_accent            TEXT,
  theme                      JSONB,
  bank_details_masked        JSONB,
  kyc_summary                JSONB,
  has_pending_changes        BOOLEAN NOT NULL DEFAULT FALSE,
  pending_changes            JSONB,
  pending_changes_meta       JSONB,
  admin_feedback             TEXT,
  internal_review_notes      TEXT,
  approval_history           JSONB NOT NULL DEFAULT '[]'::JSONB,
  submission_ref             TEXT,
  required_products_snapshot INTEGER,
  store_version              INTEGER NOT NULL DEFAULT 1,
  is_deleted                 BOOLEAN NOT NULL DEFAULT FALSE,
  is_test_data               BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at               TIMESTAMPTZ,
  approved_at                TIMESTAMPTZ,
  created_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_stores_city_public ON stores(city_id, is_approved, is_active) WHERE is_deleted = FALSE;
CREATE INDEX idx_stores_owner ON stores(owner_uid) WHERE is_deleted = FALSE;
CREATE INDEX idx_stores_pending_changes ON stores(approval_status, has_pending_changes) WHERE is_deleted = FALSE;
CREATE UNIQUE INDEX idx_stores_place_dedup ON stores(google_place_id) WHERE google_place_id IS NOT NULL AND is_deleted = FALSE;

-- 4. Store Items, Combos & Banners (Primary Read Driver Replacement)
CREATE TABLE store_items (
  id                  TEXT PRIMARY KEY,
  store_id            TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  owner_uid           TEXT NOT NULL REFERENCES users(uid),
  city_id             TEXT NOT NULL REFERENCES cities(id),
  master_item_id      TEXT REFERENCES master_items(id),
  category_id         TEXT NOT NULL REFERENCES categories(id),
  name_en             TEXT NOT NULL,
  name_kn             TEXT NOT NULL DEFAULT '',
  brand               TEXT NOT NULL DEFAULT '',
  unit                TEXT NOT NULL DEFAULT '',
  variant_group_id    TEXT,
  variant_label_en    TEXT,
  variant_label_kn    TEXT,
  seller_sku          TEXT,
  barcode             TEXT,
  image_url           TEXT NOT NULL DEFAULT '',
  images              TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  mrp                 INTEGER NOT NULL CHECK (mrp >= 0),
  selling_price       INTEGER NOT NULL CHECK (selling_price >= 0 AND selling_price <= mrp),
  stock_qty           INTEGER CHECK (stock_qty IS NULL OR stock_qty >= 0),
  is_available        BOOLEAN NOT NULL DEFAULT TRUE,
  is_combo            BOOLEAN NOT NULL DEFAULT FALSE,
  is_seller_created   BOOLEAN NOT NULL DEFAULT FALSE,
  status              TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('DRAFT','PENDING_APPROVAL','CHANGES_REQUESTED','APPROVED','REJECTED')),
  search_boost_weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  search_tokens       TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  search_text_en      TEXT NOT NULL DEFAULT '',
  search_text_kn      TEXT NOT NULL DEFAULT '',
  search_tsv          TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english', COALESCE(name_en,'') || ' ' || COALESCE(brand,'') || ' ' || COALESCE(search_text_en,'')), 'A') ||
    setweight(to_tsvector('simple',  COALESCE(name_kn,'') || ' ' || COALESCE(search_text_kn,'')), 'A')
  ) STORED,
  is_deleted          BOOLEAN NOT NULL DEFAULT FALSE,
  is_test_data        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Replaces Firestore composite index: (cityId, isAvailable, searchBoostWeight DESC)
CREATE INDEX idx_store_items_city_catalog ON store_items(city_id, is_available, search_boost_weight DESC, id) WHERE is_deleted = FALSE AND status = 'APPROVED';
CREATE INDEX idx_store_items_store_cat ON store_items(store_id, category_id, name_en) WHERE is_deleted = FALSE;
CREATE INDEX idx_store_items_store_stock ON store_items(store_id, stock_qty, id) WHERE is_deleted = FALSE;
CREATE INDEX idx_store_items_tsv ON store_items USING GIN(search_tsv);
CREATE INDEX idx_store_items_trgm_en ON store_items USING GIN(search_text_en gin_trgm_ops);
CREATE INDEX idx_store_items_trgm_kn ON store_items USING GIN(search_text_kn gin_trgm_ops);

CREATE TABLE store_bundles (
  id             TEXT PRIMARY KEY,
  store_id       TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  city_id        TEXT NOT NULL REFERENCES cities(id),
  name_en        TEXT NOT NULL,
  name_kn        TEXT NOT NULL DEFAULT '',
  image_url      TEXT NOT NULL DEFAULT '',
  bundle_price   INTEGER NOT NULL CHECK (bundle_price >= 0),
  mrp            INTEGER NOT NULL CHECK (mrp >= 0 AND bundle_price <= mrp),
  constituents   JSONB NOT NULL, -- [{ storeItemId, qtyPerBundle, name: {en, kn} }]
  status         TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  is_available   BOOLEAN NOT NULL DEFAULT TRUE,
  is_deleted     BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_store_bundles_store ON store_bundles(store_id, status) WHERE is_deleted = FALSE AND is_available = TRUE;

CREATE TABLE seller_banners (
  id           TEXT PRIMARY KEY,
  store_id     TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  city_id      TEXT NOT NULL REFERENCES cities(id),
  title        TEXT NOT NULL,
  offer_copy   TEXT NOT NULL DEFAULT '',
  badge_text   TEXT NOT NULL DEFAULT '',
  image_url    TEXT NOT NULL DEFAULT '',
  placements   TEXT[] NOT NULL DEFAULT ARRAY['store_hero']::TEXT[],
  promo_code   TEXT,
  status       TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  click_count  INTEGER NOT NULL DEFAULT 0,
  start_at     TIMESTAMPTZ,
  end_at       TIMESTAMPTZ,
  is_deleted   BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_seller_banners_city ON seller_banners(city_id, status) WHERE is_deleted = FALSE;

-- 5. Orders, Line Items, Chat, Nudge Cooldowns & Idempotency
CREATE TABLE idempotency_keys (
  key_hash            TEXT PRIMARY KEY, -- SHA-256(uid + ':' + idempotencyKey)
  uid                 TEXT NOT NULL REFERENCES users(uid),
  scope               TEXT NOT NULL DEFAULT 'order_create',
  request_fingerprint TEXT NOT NULL,
  response_status     INTEGER,
  order_id            TEXT,
  expires_at          TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_idem_expires ON idempotency_keys(expires_at);

CREATE TABLE promotional_offers (
  id               TEXT PRIMARY KEY,
  campaign_name    TEXT NOT NULL,
  audience         TEXT NOT NULL CHECK (audience IN ('customer','store_owner','both')),
  offer_type       TEXT NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('draft','pending_approval','scheduled','live','paused','expired','archived')),
  priority         INTEGER NOT NULL DEFAULT 0,
  placements       TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  coupon_code      TEXT UNIQUE,
  coupon_code_upper TEXT GENERATED ALWAYS AS (UPPER(coupon_code)) STORED,
  discount_type    TEXT CHECK (discount_type IS NULL OR discount_type IN ('flat','percent','free_delivery')),
  discount_value   INTEGER DEFAULT 0 CHECK (discount_value >= 0),
  max_discount     INTEGER,
  min_order_value  INTEGER DEFAULT 0,
  max_redemptions  INTEGER,
  per_user_limit   INTEGER,
  redemption_count INTEGER NOT NULL DEFAULT 0 CHECK (redemption_count >= 0),
  new_user_only    BOOLEAN NOT NULL DEFAULT FALSE,
  restricted_to_uid TEXT REFERENCES users(uid),
  pincodes         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  store_category_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  copy_json        JSONB NOT NULL,
  creative_json    JSONB NOT NULL DEFAULT '{}'::JSONB,
  targeting_json   JSONB NOT NULL DEFAULT '{}'::JSONB,
  start_at         TIMESTAMPTZ,
  end_at           TIMESTAMPTZ,
  is_deleted       BOOLEAN NOT NULL DEFAULT FALSE,
  is_test_data     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_offer_cap CHECK (max_redemptions IS NULL OR redemption_count <= max_redemptions)
);
CREATE UNIQUE INDEX idx_offers_coupon_upper ON promotional_offers(coupon_code_upper) WHERE coupon_code IS NOT NULL AND is_deleted = FALSE;
CREATE INDEX idx_offers_status_sched ON promotional_offers(status, priority DESC) WHERE is_deleted = FALSE;

CREATE TABLE offer_redemptions (
  offer_id   TEXT NOT NULL REFERENCES promotional_offers(id) ON DELETE CASCADE,
  uid        TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (offer_id, uid)
);

CREATE TABLE offer_daily_stats (
  offer_id    TEXT NOT NULL REFERENCES promotional_offers(id) ON DELETE CASCADE,
  ist_date    DATE NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks      INTEGER NOT NULL DEFAULT 0,
  redemptions INTEGER NOT NULL DEFAULT 0,
  discount_inr INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (offer_id, ist_date)
);

CREATE TABLE orders (
  id                     TEXT PRIMARY KEY,
  customer_uid           TEXT NOT NULL REFERENCES users(uid),
  store_id               TEXT NOT NULL REFERENCES stores(id),
  store_owner_uid        TEXT NOT NULL REFERENCES users(uid),
  city_id                TEXT NOT NULL REFERENCES cities(id),
  store_name             JSONB NOT NULL, -- { en, kn }
  store_upi_id           TEXT NOT NULL DEFAULT '',
  store_phone            TEXT NOT NULL DEFAULT '',
  customer_name          TEXT NOT NULL DEFAULT '',
  customer_phone         TEXT NOT NULL DEFAULT '',
  fulfillment_mode       TEXT NOT NULL CHECK (fulfillment_mode IN ('STORE_DELIVERY','SYSTEM_DELIVERY','SELF_PICKUP')),
  delivery_address       TEXT NOT NULL DEFAULT '',
  store_pickup_address   TEXT,
  pincode                TEXT NOT NULL DEFAULT '',
  delivery_location      JSONB,
  items_subtotal         INTEGER NOT NULL CHECK (items_subtotal >= 0),
  discount_amount        INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  delivery_fee           INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  delivery_fee_owner     TEXT NOT NULL DEFAULT 'NONE' CHECK (delivery_fee_owner IN ('STORE','PLATFORM','NONE')),
  platform_fee           INTEGER NOT NULL DEFAULT 0 CHECK (platform_fee >= 0),
  grand_total            INTEGER NOT NULL CHECK (grand_total >= 0),
  applied_offer_id       TEXT REFERENCES promotional_offers(id),
  coupon_code            TEXT,
  status                 TEXT NOT NULL CHECK (status IN ('PENDING_ACCEPTANCE','ACCEPTED','PREPARING','READY_FOR_PICKUP','OUT_FOR_DELIVERY','DELIVERED','COMPLETED','REJECTED','CANCELLED','AUTO_CANCELLED','NO_SHOW_DISPUTED','EXPIRED')),
  payment_status         TEXT NOT NULL DEFAULT 'PAY_AFTER_ACCEPTANCE',
  pickup_code            TEXT,
  stock_deducted         BOOLEAN NOT NULL DEFAULT FALSE,
  stock_restored         BOOLEAN NOT NULL DEFAULT FALSE,
  dues_posted_at         TIMESTAMPTZ,
  accept_deadline_at     TIMESTAMPTZ,
  accepted_at            TIMESTAMPTZ,
  preparing_at           TIMESTAMPTZ,
  ready_for_pickup_at    TIMESTAMPTZ,
  out_for_delivery_at    TIMESTAMPTZ,
  delivered_at           TIMESTAMPTZ,
  received_at            TIMESTAMPTZ,
  completed_at           TIMESTAMPTZ,
  cancelled_at           TIMESTAMPTZ,
  cancellation_code      TEXT,
  cancellation_reason    TEXT,
  rejection_reason       TEXT,
  cancellation_requested BOOLEAN NOT NULL DEFAULT FALSE,
  metadata               JSONB NOT NULL DEFAULT '{}'::JSONB,
  is_test_data           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_orders_store_status ON orders(store_id, status, created_at DESC);
CREATE INDEX idx_orders_store_owner ON orders(store_owner_uid, created_at DESC);
CREATE INDEX idx_orders_customer ON orders(customer_uid, created_at DESC);
CREATE INDEX idx_orders_deadline ON orders(accept_deadline_at) WHERE status = 'PENDING_ACCEPTANCE';

CREATE TABLE order_items (
  id                  BIGSERIAL PRIMARY KEY,
  order_id            TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  store_item_id       TEXT NOT NULL,
  bundle_id           TEXT,
  is_combo            BOOLEAN NOT NULL DEFAULT FALSE,
  name_en             TEXT NOT NULL,
  name_kn             TEXT NOT NULL DEFAULT '',
  unit                TEXT NOT NULL DEFAULT '',
  qty                 INTEGER NOT NULL CHECK (qty > 0),
  mrp                 INTEGER NOT NULL CHECK (mrp >= 0),
  selling_price       INTEGER NOT NULL CHECK (selling_price >= 0),
  line_total          INTEGER NOT NULL CHECK (line_total >= 0),
  bundle_constituents JSONB
);
CREATE INDEX idx_order_items_order ON order_items(order_id);

CREATE TABLE order_messages (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender_uid  TEXT NOT NULL REFERENCES users(uid),
  body        TEXT NOT NULL CHECK (LENGTH(body) BETWEEN 1 AND 2000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_order_messages_order ON order_messages(order_id, created_at DESC);

CREATE TABLE order_nudge_cooldowns (
  order_id       TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  uid            TEXT NOT NULL REFERENCES users(uid),
  last_nudged_at TIMESTAMPTZ NOT NULL,
  nudge_count    INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (order_id, uid)
);

-- 6. Engagement, Reviews, Ledger, Referrals, Leads & Audits
CREATE TABLE product_metrics (
  item_id         TEXT PRIMARY KEY,
  store_id        TEXT REFERENCES stores(id) ON DELETE CASCADE,
  city_id         TEXT,
  view_count      BIGINT NOT NULL DEFAULT 0,
  cart_add_count  BIGINT NOT NULL DEFAULT 0,
  order_count     BIGINT NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_product_metrics_top ON product_metrics(view_count DESC);

CREATE TABLE product_reviews (
  id            TEXT PRIMARY KEY,
  store_item_id TEXT NOT NULL REFERENCES store_items(id) ON DELETE CASCADE,
  store_id      TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  customer_uid  TEXT NOT NULL REFERENCES users(uid),
  order_id      TEXT REFERENCES orders(id),
  rating        SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment       TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  is_test_data  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reviews_item_status ON product_reviews(store_item_id, status, created_at DESC);

CREATE TABLE user_wishlist (
  uid        TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  item_id    TEXT NOT NULL REFERENCES store_items(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (uid, item_id)
);

CREATE TABLE ledger_entries (
  id          TEXT PRIMARY KEY,
  store_id    TEXT NOT NULL REFERENCES stores(id),
  order_id    TEXT UNIQUE REFERENCES orders(id),
  entry_type  TEXT NOT NULL,
  amount_inr  INTEGER NOT NULL,
  meta        JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ledger_store ON ledger_entries(store_id, created_at DESC);

CREATE TABLE referral_codes (
  code              TEXT PRIMARY KEY,
  referrer_uid      TEXT NOT NULL UNIQUE REFERENCES users(uid),
  referrer_store_id TEXT REFERENCES stores(id),
  type              TEXT NOT NULL CHECK (type IN ('customer','vendor')),
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE referrals (
  referred_uid       TEXT PRIMARY KEY REFERENCES users(uid),
  referrer_uid       TEXT NOT NULL REFERENCES users(uid),
  referrer_store_id  TEXT REFERENCES stores(id),
  code               TEXT NOT NULL REFERENCES referral_codes(code),
  status             TEXT NOT NULL CHECK (status IN ('pending','CREDITED','EXPIRED','REJECTED')),
  reward_inr         INTEGER NOT NULL DEFAULT 0,
  qualifying_order_id TEXT REFERENCES orders(id),
  credited_at        TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_no_self_ref CHECK (referred_uid <> referrer_uid)
);
CREATE INDEX idx_referrals_referrer ON referrals(referrer_uid, created_at DESC);

CREATE TABLE seller_leads (
  id                 TEXT PRIMARY KEY, -- placeId-derived
  place_id           TEXT UNIQUE NOT NULL,
  city               TEXT NOT NULL,
  vertical           TEXT NOT NULL,
  name               TEXT NOT NULL,
  name_kn_suggested  TEXT,
  phone_e164         TEXT NOT NULL,
  address            TEXT NOT NULL DEFAULT '',
  pincode            TEXT NOT NULL DEFAULT '',
  lat                DOUBLE PRECISION,
  lng                DOUBLE PRECISION,
  rating             DOUBLE PRECISION NOT NULL DEFAULT 0,
  review_count       INTEGER NOT NULL DEFAULT 0,
  no_website         BOOLEAN NOT NULL DEFAULT FALSE,
  is_priority_lead   BOOLEAN NOT NULL DEFAULT FALSE,
  lead_priority_score INTEGER NOT NULL DEFAULT 0,
  lead_status        TEXT NOT NULL DEFAULT 'new' CHECK (lead_status IN ('new','contacted','interested','onboarding_started','converted','rejected')),
  opted_out          BOOLEAN NOT NULL DEFAULT FALSE,
  converted_store_id TEXT REFERENCES stores(id),
  assigned_to_email  TEXT,
  outreach_history   JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_leads_status_prio ON seller_leads(lead_status, lead_priority_score DESC);
CREATE INDEX idx_leads_city_status ON seller_leads(city, lead_status, updated_at DESC);

-- Operational & Audit Tables (Consolidating the 7 audit collections + ops queues)
CREATE TABLE seller_onboarding (
  uid        TEXT PRIMARY KEY REFERENCES users(uid),
  payload    JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE seller_tax_registry (
  hash_key   TEXT PRIMARY KEY,
  owner_uid  TEXT NOT NULL REFERENCES users(uid),
  doc_type   TEXT NOT NULL CHECK (doc_type IN ('gstin','pan')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE seller_sku_submissions (
  id            TEXT PRIMARY KEY,
  store_id      TEXT NOT NULL REFERENCES stores(id),
  store_item_id TEXT,
  status        TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
  payload       JSONB NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_sku_subs_status ON seller_sku_submissions(status, created_at DESC);

CREATE TABLE notifications_inbox (
  id          TEXT PRIMARY KEY,
  uid         TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  category    TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  payload     JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notif_uid_unread ON notifications_inbox(uid, is_read, created_at DESC);

CREATE TABLE push_tokens (
  token_hash  TEXT PRIMARY KEY,
  uid         TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  raw_token   TEXT NOT NULL,
  user_agent  TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_push_tokens_uid ON push_tokens(uid) WHERE is_active = TRUE;

CREATE TABLE admin_trash (
  trash_id         TEXT PRIMARY KEY,
  entity_type      TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'IN_TRASH',
  snapshot         JSONB NOT NULL,
  purge_after      TIMESTAMPTZ NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id           BIGSERIAL PRIMARY KEY,
  domain       TEXT NOT NULL, -- 'admin'|'role'|'store'|'sku_sync'|'settings'|'offer'|'verification'
  action       TEXT NOT NULL,
  actor_uid    TEXT,
  target_id    TEXT,
  payload      JSONB NOT NULL DEFAULT '{}'::JSONB, -- PII masked before insert
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_domain_time ON audit_logs(domain, created_at DESC);

CREATE TABLE backfill_checkpoints (
  collection_name TEXT PRIMARY KEY,
  last_doc_id     TEXT,
  processed_count INTEGER NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

#### C. English (`en`) + Kannada (`kn`) Search Normalization & Indexing Strategy
Postgres `english` stemmers do **not** tokenize or fold Kannada Unicode (`U+0C80–U+0CFF`) syllable clusters (`ಅಕ್ಕಿ`, matras `ಾ, ಿ, ೀ, ು, ೂ, ೆ, ೇ, ೊ, ೋ`, virama `್`, anusvara `ಂ`) beyond whitespace splitting. To guarantee accurate prefix, partial, and fuzzy matching for Shiggaon EN/KN shoppers:
1. **Shared JS Normalizer (`normalizeSearchText(input)`):** Always run `String(input || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()` before saving `search_text_en` / `search_text_kn` and before querying Postgres!
2. **Dual Postgres Index Strategy:**
   - **GIN `tsvector` (`search_tsv`):** Uses `'english'` configuration for English names/brands/categories (stemming `tomatoes -> tomato`) + `'simple'` configuration for Kannada exact token matching (preserving matras intact).
   - **GIN `pg_trgm` (`gin_trgm_ops`):** Indexes `search_text_en` and `search_text_kn`. Handles substring/partial Kannada roots (e.g., query `ಅಕ್ಕ` matching `ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ`) and English typo tolerance cleanly inside a single bounded SQL query (`LIMIT 20`) instead of downloading `1,500` items into serverless RAM.
3. **Preserve Client Instant `MiniSearch`:** Continue serving `GET /api/v1/catalog/shiggaon` (backed by Upstash Redis `hd:v1:catalog:shiggaon`) so `cityCatalogSearch.ts` retains 0ms local search, while adding `String.prototype.normalize('NFC')`, balancing `categoryNameKn: 1.5` boost, and returning missing `storeFields` (`inStock`, `stockQty`, `brand`, `isCombo`, `bundleId`, `variants`).

#### D. Explicit ACID Transaction SQL Patterns (Order Creation)
```sql
BEGIN;

-- 1. Authoritative Idempotency Claim (never rely solely on Redis)
INSERT INTO idempotency_keys (key_hash, uid, scope, request_fingerprint)
VALUES ($1, $2, 'order_create', $3)
ON CONFLICT (key_hash) DO NOTHING
RETURNING key_hash;
-- If 0 rows returned: SELECT request_fingerprint, order_id, response_status FROM idempotency_keys WHERE key_hash = $1 FOR UPDATE;
-- If fingerprint != $3 -> ROLLBACK and return 409 IDEMPOTENCY_KEY_REUSED.
-- If order_id IS NOT NULL -> ROLLBACK and replay cached response.

-- 2. Lock Store Inside Transaction (fixes pre-TX TOCTOU race!)
SELECT id, owner_uid, city_id, is_approved, is_paused_for_dues, is_active,
       has_own_delivery, delivery_fee, free_delivery_min_cart, min_order_value,
       self_pickup_enabled, system_delivery_enabled, schedule, manual_override
FROM stores
WHERE id = $store_id AND is_deleted = FALSE
FOR SHARE;
-- Abort with 400/403 if !is_approved, is_paused_for_dues, or closed per evaluateStoreAvailability().

-- 3. Deterministic Ordered Row Lock + Atomic Stock Decrement (prevents oversell & deadlocks)
-- Sort required store_item_ids lexicographically in JS before locking/updating!
UPDATE store_items AS si
SET stock_qty    = CASE WHEN si.stock_qty IS NULL THEN NULL ELSE si.stock_qty - req.qty END,
    is_available = CASE WHEN si.stock_qty IS NULL THEN si.is_available ELSE ((si.stock_qty - req.qty) > 0) END,
    updated_at   = NOW()
FROM (
  SELECT UNNEST($item_ids::TEXT[]) AS id, UNNEST($item_qtys::INTEGER[]) AS qty
) AS req
WHERE si.id = req.id
  AND si.store_id = $store_id
  AND si.is_deleted = FALSE
  AND si.is_available = TRUE
  AND si.status = 'APPROVED'
  AND (si.stock_qty IS NULL OR si.stock_qty >= req.qty)
RETURNING si.id, si.stock_qty, si.selling_price, si.mrp;
-- Verify returned row count === $item_ids.length; else ROLLBACK + return 409 INSUFFICIENT_STOCK.

-- 4. Atomic Coupon Cap + Per-User Limit Enforcement (fixes status/schedule TX race!)
UPDATE promotional_offers
SET redemption_count = redemption_count + 1,
    updated_at = NOW()
WHERE id = $offer_id
  AND is_deleted = FALSE
  AND status = 'live'
  AND (start_at IS NULL OR start_at <= NOW())
  AND (end_at IS NULL OR end_at >= NOW())
  AND (max_redemptions IS NULL OR redemption_count < max_redemptions)
RETURNING id;
-- If 0 rows returned -> ROLLBACK + return 400 COUPON_EXHAUSTED_OR_EXPIRED.

INSERT INTO offer_redemptions (offer_id, uid, used_count)
VALUES ($offer_id, $uid, 1)
ON CONFLICT (offer_id, uid) DO UPDATE
SET used_count = offer_redemptions.used_count + 1,
    updated_at = NOW()
WHERE $per_user_limit IS NULL OR offer_redemptions.used_count < $per_user_limit
RETURNING used_count;
-- If 0 rows returned -> ROLLBACK + return 400 COUPON_USER_LIMIT_REACHED.

-- 5. Insert Order + Order Items + Update Idempotency Key
INSERT INTO orders (...) VALUES (...) RETURNING id;
INSERT INTO order_items (...) VALUES (...);
UPDATE idempotency_keys SET order_id = $new_order_id, response_status = 201 WHERE key_hash = $1;

COMMIT;
```

---

### 2.3 Upstash Redis Keyspace, TTLs, Stampede Control & Invalidation Matrix

#### A. Keyspace, TTLs & Failure Modes
| Key Pattern | Value / Purpose | TTL | Stampede Protection | On Redis Failure / Miss |
| :--- | :--- | :--- | :--- | :--- |
| `hd:v1:catalog:{cityId}` | Serialized `CityCatalogBundle` JSON (single-key read replaces 600–2000 doc scans) | `900s` (hard) + `180s` (soft SWR) | `SET hd:v1:lock:cat:{cityId} 1 NX EX 8` + in-isolate Promise coalescing | **Fail-open** directly to Postgres `buildCityCatalogBundlePg(cityId)` |
| `hd:v1:store:{storeId}` | `StoreProfile` + approved bundles + active banners JSON | `600s` | Single-flight `NX EX 5` | **Fail-open** to Postgres `stores` query |
| `hd:v1:store:{storeId}:items:{cat}:{cursor}` | Paginated `StoreItem[]` (24/page) | `300s` | Tag version suffix `v{ver}` | **Fail-open** to Postgres keyset query |
| `hd:v1:config:public` & `hd:v1:config:delivery:{cityId}` | Combined `PublicConfig` + `configVersion` + city fee rules | `900s` + CDN `s-maxage=60` | 15s module L1 cache avoids Upstash burn on `versionOnly=1` polls! | **Fail-open** to Postgres `platform_configs` + `cities` |
| `hd:v1:offers:public` | Active public offers + coupon eligibility summary | `300s` | Single-flight `NX EX 5` | **Fail-open** to Postgres `promotional_offers` |
| `hd:v1:reviews:{storeItemId}` | Approved product reviews top 20 + rating aggregate | `600s` | Soft-TTL | **Fail-open** to Postgres `product_reviews` |
| `hd:v1:admin:overview:{cityId}:{range}` | Dashboard metrics snapshot | `120s` | Single-flight `NX EX 5` | **Fail-open** to Postgres SQL aggregates |
| `hd:v1:session:{sha256}` | Verified session roles/adminRole + expiry (`DEL` immediately on logout/role change) | `900s` | Direct `GET` | **Fail-open** to Postgres `auth_sessions` + Firebase `verifySessionCookie` |
| `hd:v1:rl:{scope}:{sha256}` | Sliding-window counter (`@upstash/ratelimit`) on auth, OTP, recovery, checkout, validate-coupon | Window (`60s–900s`) | Atomic Lua inside `@upstash/ratelimit` | **Events/Browse:** Fail-open + L1 memory limit. **OTP/Recovery:** Fail-closed to Postgres `rate_limits` or `503` |
| `hd:v1:idem:order:{sha256}` | Fast pre-TX replay cache (`SET NX EX 86400`) | `86,400s` | — | **Always backed by Postgres `idempotency_keys` PK inside ACID TX** (never rely on Redis alone!) |
| `hd:v1:ver:store:{storeId}` / `hd:v1:ver:city:{cityId}` | O(1) monotonic tag integer (`INCR` on mutation instead of `SCAN`/`KEYS`!) | No expiry | Atomic `INCR` | Default to version `0` / bypass cache |

#### B. Event-Driven Invalidation Matrix (Zero Stale Read Drift)
Every mutation helper (`await invalidateDomainCache(events)`) triggers targeted `DEL` + `INCR` **AND** Next.js `revalidateTag` / `revalidatePath`:
1. **Order Placed (`orders/create`):** `DEL hd:v1:store:{storeId}*` (or `INCR hd:v1:ver:store:{storeId}`), `DEL hd:v1:catalog:{cityId}`, `DEL hd:v1:admin:overview:*`, plus `DEL hd:v1:offers:public` if coupon used. *(Only when at least 1 stock/coupon changed; zero extra work for items without inventory limits.)*
2. **Order Cancelled / Rejected / Auto-Cancelled (`orders/transition` + `sweep-expired`):** Wait — fixes current `sweep-expired` invalidation gap! Call `INCR hd:v1:ver:store:{storeId}` + `DEL hd:v1:catalog:{cityId}` whenever `stockRestored = true`.
3. **Order Completed / Received (`orders/transition` + `dues`):** `DEL hd:v1:store:{storeId}` (if `isPausedForDues` changed), `DEL hd:v1:catalog:{cityId}` (updates sales badges + paused visibility), `DEL hd:v1:admin:overview:*`.
4. **Vendor Stock/Price/Active Edit (`vendor/inventory`):** `INCR hd:v1:ver:store:{storeId}`, `DEL hd:v1:catalog:{cityId}`, `DEL hd:v1:admin:overview:*`.
5. **Admin Store Approval / Pending Changes Merge (`admin/stores`):** `DEL hd:v1:store:{storeId}`, `INCR hd:v1:ver:store:{storeId}`, `DEL hd:v1:catalog:{cityId}`, `DEL hd:v1:config:public`, `DEL hd:v1:admin:overview:*`.
6. **Admin Delivery Fee / Settings / Plans / Merchandising (`admin/{data,settings,plans,merchandising}`):** `DEL hd:v1:config:public`, `DEL hd:v1:config:delivery:{cityId}`, `DEL hd:v1:catalog:{cityId}`, `INCR hd:v1:ver:store:*` if vertical template changed.

#### C. Upstash Cost & Command Budget Guardrail (CRITICAL)
- Upstash Free Tier caps at **10,000 commands/day (~300k/mo)**. Looking at `src/components/common/PublicConfigProvider.tsx:293,332`, every active shopper tab polls `/api/v1/config/public?versionOnly=1` every `120s`. Just 50 concurrent tabs for 4 hours/day = `6,000` polls/day (`12,000+` Redis commands if unbuffered!).
- **Mandate:** Put `Cache-Control: public, s-maxage=30, stale-while-revalidate=60` on `GET /api/v1/config/public?versionOnly=1` and `GET /api/v1/catalog/[cityId]` (CDN edge cache absorbs 95% of polls), plus a `10s` per-isolate in-memory micro-cache for `hd:v1:config:public`, keeping Upstash commands under `~2,000/day` on free tier (or enable Upstash PAYG capped at `$2/month`).

---

### 2.4 Auth & Security Boundary (Zero Firestore Rules Dependency)
1. **Authentication Stays Firebase Auth:** Browser keeps Firebase Auth sign-in -> `POST /api/v1/auth/session` verifies `adminAuth.verifyIdToken(idToken, true)`, creates `hylo_session` cookie + writes row in Postgres `auth_sessions` + Redis `hd:v1:session:{sha256}`.
2. **RBAC Enforced Exclusively in Next.js API Layer:**
   - Replace `src/lib/auth/promo-rbac.ts:43-64` `resolveAdminSubRole` fail-open default: unrecognized or null `adminRole` MUST resolve to `'analyst'` (read-only) — never `'super_admin'`!
   - Enforce `requireAdminModulePermission` on `admin/reviews/**`, fix `settings_admin` permission on `admin/data` `cities`, and restrict `admin/merchandising` `PATCH` so delivery fees require `canManageSettings || canApproveStores`.
   - Fix `GET /api/v1/auth/session` (`L54`) to check `adminRole` parity against Postgres `users.admin_role`, and trigger `adminAuth.revokeRefreshTokens(uid)` + `DELETE FROM auth_sessions` + Redis `DEL hd:v1:session:*` on every role demotion or admin recovery!
3. **Eliminate All Browser `clientDb` Reads/Writes (`firestore.rules` -> Full Lockdown):**
   - Replace `OrderChatSheet.tsx` Firestore SDK access with `GET/POST /api/v1/orders/[orderId]/messages` checking Postgres `orders` participant match (`customer_uid = $uid OR store_owner_uid = $uid OR admin`).
   - Replace `account/[section]/page.tsx:82` and `wishlist/page.tsx:134` direct `clientDb` lookups with bounded batch endpoint `GET /api/v1/catalog/items?ids=...` (max 30 IDs, served from Postgres/Redis).
   - Delete dead files `src/lib/offers/audit.ts` and `src/lib/offers/public-sync.ts`.

---

### 2.5 Logging & ELK / OpenSearch Decision Gate
- **Phase 1 (Immediate — Included in Migration):**
  - Build pure-JS `src/lib/observability/logger.server.ts` outputting single-line JSON (`{ ts, level, reqId, route, uidHash, storeId, durationMs, dbMs, cacheHit, errCode, msg }`) via standard `console.log`/`error` (100% Termux & Vercel safe).
  - Generate `x-request-id` (`crypto.randomUUID()`) at API wrapper entry (`requireApiIdentity` / public route wrapper).
  - **Mandatory PII Redaction Rules (Fix Existing Leaks):**
    - Hash IPs with daily rotating/server salt `SHA256(salt + ip)` before storing in `audit_logs` / OTP rate limiters (fixes `src/lib/verification/audit.ts:34`).
    - Mask phones (`+91******1205`), emails (`s***@domain.com`), UPI IDs (`st***@okaxis`), and never log `req.cookies`, `idToken`, `deliveryAddress`, or raw `error` stack objects in production HTTP responses.
- **Phase 2 ELK / OpenSearch Adoption Decision Gate:**
  - **Stay on Vercel Logs + Postgres `audit_logs`** while: log volume `< 10 GB/month`, order volume `< 1,000 orders/day`, retention requirement `<= 30 days`, and single Next.js deployment.
  - **Trigger ELK / OpenSearch adoption ONLY when** >= 2 of these hit: (a) daily structured logs exceed `1 GB/day` (`> 30 GB/mo`), (b) compliance requires `> 90 days` hot full-text forensic search across logs + metrics, or (c) multi-service workers/queues spin up outside Vercel.
  - **ELK Cost & RAM Guardrails when triggered:** Never run Elasticsearch on `< 4 GB` RAM (enforce `ES_JAVA_OPTS=-Xms1g -Xmx1g` on a dedicated `>= 4 GB` node), disable `syslog`/debug log ingestion (`sampleRate: 0.1` for 2xx storefront events, `1.0` for 4xx/5xx/orders), and configure Index Lifecycle Management (ILM) auto-delete at `30 days` (`max_size: 20GB`).

---

### 2.6 Strangler-Fig Execution Roadmap (PR-by-PR) with Feature Flags & Kill Switches

Control runtime cutover using 5 orthogonal environment switches (`process.env`):
- `PG_ENABLED=0|1` (master switch)
- `READ_PG_COLLECTIONS=cities,categories,platform_configs,...` (CSV or `*`)
- `WRITE_PG_ENABLED=0|1`
- `DUAL_WRITE_FIRESTORE=0|1` (shadow write to Firestore during cutover for instant rollback)
- `REDIS_CACHE_ENABLED=0|1`
- `PG_ORDERS_TX=0|1` (isolates checkout & order transitions!)

| Phase / PR | Scope | Verification & Exit Criteria | Rollback |
| :--- | :--- | :--- | :--- |
| **Step 0 (Pre-Migration Hardening)** | Fix `resolveAdminSubRole`, `orders/sweep-expired` cache invalidation, `DUES_AUTO_PAUSE_THRESHOLD` config source, `NON_COUNTING_ORDER_STATUSES` `'AUTO_CANCELLED'`, and remove unused `offers/{audit,public-sync}.ts`. Replace `clientDb` in `OrderChatSheet`, `wishlist`, `account/[section]` with REST routes. | Zero browser `firebase/firestore` calls; `npx tsc --noEmit` & `npm run build` pass. | Revert single PR. |
| **PR 1: Infra & SQL Schema** | Add `@neondatabase/serverless`, `@upstash/redis`, `@upstash/ratelimit`; add `src/lib/db/pg.server.ts`, `src/lib/cache/redis.server.ts`, `src/lib/observability/logger.server.ts`, and SQL migrations. Decide `media_assets` target. | `db-migrate` applies cleanly on Neon/Supabase; Termux `npm ci` + `next build` succeed without native engine errors. | Unused until env flags enabled. |
| **PR 2: Idempotent Seeds, Fee CLI & Resumable Backfill** | Add `scripts/update-cities-fees.mjs` (replacing missing `.sh`), harden seeders (`--preserve-existing` mode), and build `scripts/backfill-firestore-to-pg.mjs` (keyset `limit(100)`, `backfill_checkpoints` resume, upsert `ON CONFLICT DO UPDATE`, parity verifier). | Row-count parity + column checksums + exact `PublicStoreSummary` DTO JSON deep-equal check (`addressLine` intact) across all 52 collections -> 100% pass. | Non-destructive re-runnable script. |
| **PR 3: Dual-Write Harness & Redis Public Read Cutover** | Switch Redis-backed public reads (`cities`, `categories`, `platform_configs`, `subscription_plans`, `master_items`, `stores`, `store_items`, `store_bundles`, `seller_banners`, `promotional_offers`, `product_metrics`, `product_reviews`) behind `READ_PG_COLLECTIONS` + shadow comparison logs. | Zero DTO mismatches across 48h shadow comparison on Shiggaon storefront; Firestore read quota drops by `> 85%`. | Flip `READ_PG_COLLECTIONS=""` (`0s` rollback). |
| **PR 4: Vendor, Seller Leads & Admin Read/Write Cutover** | Route Vendor inventory/banners/bundles/onboarding, Seller leads, Auth sessions, Customer addresses/wishlist/profile/reviews, Push tokens & Rate limits to Postgres + Redis with `DUAL_WRITE_FIRESTORE=1`. | All CRUD + Admin audit logs + approvals + cache invalidations verified end-to-end. | Disable `WRITE_PG_ENABLED=0` & fall back to Firestore dual-write copies. |
| **PR 5: Transactional Checkout & Order Lifecycle Cutover** | Flip `PG_ORDERS_TX=1` for `orders/create`, `orders/transition`, `orders/sweep-expired`, `orders/nudge`, `offers/validate-coupon`, `referrals`. Switch `/store/[storeId]` & `/store/[storeId]/product/[itemId]` to SSR/cached initial props cleanly eliminating waterfalls. | Concurrency stress test on same SKU (`N` parallel requests with stock = 1 -> strictly 1 succeeds, 0 negative stock); idempotency replay test passes; coupon cap test passes. | Flip `PG_ORDERS_TX=0` (`0s` fallback). |
| **PR 6: Decommission Firestore & Final Verification** | Wait 7 days clean -> set `DUAL_WRITE_FIRESTORE=0`, remove Firestore client/DB queries (keeping `adminAuth`, `firebase/auth`, `adminMessaging`), lock `firestore.rules` to `allow read, write: if false;`, and drop `firebase/firestore` client bundle (~90KB saved). Run `npx next typegen`, `npx tsc --noEmit`, `npm run build`, and Termux build check. | Zero Firestore reads/writes in Firebase Console; clean production & Termux build. | Snapshot restore from pre-cutover backup. |

---

### 2.7 Parity Verification Queries & Risk Register

#### A. Backfill & Parity Verification Script Checks
```sql
-- Verify row counts per store & non-negative invariants after backfill
SELECT s.id, s.name_en,
       COUNT(si.id) AS pg_items,
       COUNT(*) FILTER (WHERE si.stock_qty < 0 OR si.selling_price > si.mrp) AS invalid_items
FROM stores s
LEFT JOIN store_items si ON si.store_id = s.id AND si.is_deleted = FALSE
WHERE s.is_deleted = FALSE
GROUP BY s.id, s.name_en;

-- Verify order financial parity & ledger consistency
SELECT COUNT(*) AS broken_orders
FROM orders
WHERE grand_total <> GREATEST(0, items_subtotal - discount_amount + delivery_fee + platform_fee)
   OR (stock_restored = TRUE AND stock_deducted = FALSE);
```

#### B. Risk Register & Free-Tier Cost Guardrails
| Risk / Limit | Threshold / Failure Mode | Mitigation & Billing Alert |
| :--- | :--- | :--- |
| **Neon Free Tier Cold Compute** | `0.5 GB` storage, `191.9` compute hrs/mo; auto-suspends after `5m` idle (~500ms–1.5s wake spike) | Upstash Redis absorbs `> 90%` of storefront/catalog hits so Neon stays idle between writes/checkouts! Add alert at `80%` compute hours (`150 hrs`). |
| **Supabase Free Tier Pause & Pooler** | `500 MB` DB, pauses after 7 days zero traffic, `:5432` exhausts connections on Vercel | Always use Supavisor `:6543` transaction pooler (`prepare: false`) and keep daily `/api/v1/cron/subscriptions` running. Alert at `350 MB` DB size (`media_assets` kept out of DB!). |
| **Upstash Redis Free Command Cap** | `10,000` commands/day (`PublicConfigProvider` 120s poll can burn this alone!) | CDN `s-maxage=30` + 15s module L1 cache in `/api/v1/config/public?versionOnly=1` & `/api/v1/catalog/[cityId]`, OR Upstash PAYG with `$2/mo` hard billing limit. |
| **Overselling / Negative Stock under Spike** | Concurrent `orders/create` hits on popular festival items | Lexicographically sorted `UPDATE ... WHERE stock_qty >= qty` inside Postgres `COMMIT` TX (`CHECK (stock_qty >= 0)` safety net). |
| **Vercel Serverless Invocations** | Client polls (`15s` on `/orders`, `120s` config poll) + SSR page waterfalls | Convert `/store/[storeId]` and `/store/[storeId]/product/[itemId]` to cached SSR initial props; keep `s-maxage` on public endpoints. |
| **Termux Local Build Breakage** | Native addons failing on Android ARM64 Bionic | Keep Postgres & Redis clients 100% pure JS (`@neondatabase/serverless` + `@upstash/redis`); isolate `sharp` dynamic handling on Termux if needed. |
