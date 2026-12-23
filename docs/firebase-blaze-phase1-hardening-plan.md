# HyloDirect — Phase 1: Firebase Blaze Hardening, Security Fixes, Read-Cost Reduction & Media Offload Plan

> **Execution Mode:** Plan Only (**no application code modified yet**).  
> **Decision:** Keep HyloDirect Shiggaon on **Firebase (Firestore Blaze + Firebase Auth + FCM)** with strict read/cache guardrails, eliminating `store_items` / `product_metrics` / `stores` read spikes, fixing critical RBAC & checkout/coupon bugs, migrating base64 `media_assets` to Cloudinary, and scrubbing PII from logs.  
> **Phase 2 Postgres/Redis Contingency:** Parked in `docs/firestore-to-postgres-redis-migration-plan.md` with explicit revisit triggers (`> $15–$25/mo`, `> 5k–10k SKUs`, or complex relational reporting).

---

## 0. Hard Invariants Preserved Across All Edits
- **API & DTO Contracts:** Preserve `PublicStoreSummary` (`addressLine`, `landmark`, `openingHours` — **never** `.address` or nested `place`), nested `{ en, kn }` vs `*En/*Kn` bilingual structures, pay-after-acceptance UPI checkout flow, and store schedule evaluation.
- **Firestore Discipline:** Bounded reads everywhere (`limit(20–50)` + `startAfter` cursor pagination), **zero** unbounded `.get()`, **zero** `.limit(1000)`/`2000` hot scans, additive-only Firestore schema changes.

---

## 1. Terse Codebase Audit Table (Verified Status)

| Section / Item | Status | File Path & Exact Lines | Confirmed Root Cause / Evidence |
| :--- | :--- | :--- | :--- |
| **1.1 RBAC & Auth Session** | | | |
| `resolveAdminSubRole` fail-open | **Bug (Open)** | `src/lib/auth/promo-rbac.ts:43-64` | Unknown/empty `adminRole` returns `'super_admin'` at `L62-63` instead of least privilege (`'analyst'` or `null`). |
| Admin reviews missing permission check | **Bug (Open)** | `src/app/api/v1/admin/reviews/route.ts:8`, `reviews/[reviewId]/route.ts:12` | Only calls `requireAdminRole(identity)`; `analyst` (read-only) can approve/reject customer reviews. |
| `admin/data` blocking `settings_admin` | **Bug (Open)** | `src/app/api/v1/admin/data/route.ts:218,252,344` | `cities` (`PUT`/`PATCH`/`DELETE`) requires `canManageUsers` (Super Admin only) instead of `canManageSettings`. |
| `admin/merchandising` delivery fee bypass | **Bug (Open)** | `src/app/api/v1/admin/merchandising/route.ts:360-367,431-442` | `PATCH` grants access to `marketing_admin`/`catalog_admin`/`moderation_admin` and lets them mutate `deliveryFee`, `freeDeliveryMinCart`, `minOrderValue`. |
| `orders/sweep-expired` multi-role check | **Bug (Open)** | `src/app/api/v1/orders/sweep-expired/route.ts:9` | Checks raw `identity.role !== 'vendor' && identity.role !== 'admin'` instead of `getIdentityRoles(identity)`; also sweeps globally instead of caller's `storeId` when vendor. |
| Unprovisioned `'store_manager'`/`'staff'`/`'subadmin'` claims | **Dead / Open Question** | `src/app/api/v1/orders/transition/route.ts:80-82,127-130`, `firestore.rules:78-80`, `stores/[storeId]/route.ts:247` | `storeId`, `store_manager`, `staff`, and `subadmin` are checked in rules/routes but never provisioned into custom claims or `VALID_USER_ROLES` (`src/lib/auth/rbac.ts:3-8`). |
| Session revocation & `adminRole` drift | **Bug (Open)** | `src/app/api/v1/auth/session/route.ts:54`, `src/app/api/v1/admin/recovery/route.ts:247-260`, `src/lib/api/auth.ts:17-18,21-26` | `GET /api/v1/auth/session` checks `rolesEqual` only (ignores `adminRole` drift); `admin/recovery` skips `revokeRefreshTokens` & `auth_sessions` delete; `30s` `globalThis.__hyloSessionCache` outlives single-instance logout; `sessionDurationDays` allows `30d` vs Firebase `14d` cookie limit. |
| **1.2 Orders, Coupons & Thresholds** | | | |
| `orders/create` pre-TX race & silent drop | **Bug (Open)** | `src/app/api/v1/orders/create/route.ts:154,239,283-284,549` | `stores/{storeId}` & `store_bundles` read pre-TX only (TOCTOU race); TX ignores coupon `status === 'live'` & `startAt`/`endAt`; `qty <= 0` and missing bundles `continue` silently; `deliveryLocation` excluded from idempotency hash (`L108-119`). |
| Coupon `'AUTO_CANCELLED'` & rollback | **Bug (Open)** | `src/lib/offers/coupon-engine.ts:56,284`, `orders/transition/route.ts`, `offers/validate-coupon/route.ts:33-53` | `NON_COUNTING_ORDER_STATUSES` omits `'AUTO_CANCELLED'`; coupon redemptions are never decremented/rolled back on reject/cancel; `validate-coupon` ignores `store_bundles` (`bnd_*`). |
| Hardcoded `DUES_AUTO_PAUSE_THRESHOLD = 500` & mismatched timeouts | **Bug (Open)** | `src/lib/orders/order-lifecycle.server.ts:7,47-66,169`, `src/lib/platform/settings.server.ts:55,60`, `orders/create/route.ts:193-196,352` | Hardcoded `500` conflicts with `maxPendingDuesInr: 2500`; `pendingAcceptanceMinutes: 20` vs `cities.autoCancelMinutes: 25`; `defaultFreeDeliveryMinCart: 499` is UI-only (`VendorStoreSettingsPanel.tsx:276`), never used as checkout fallback. |
| Non-TX `maxItems` & unverified plan activation | **Bug (Open)** | `src/app/api/v1/vendor/inventory/route.ts:383,474,614`, `src/app/api/v1/subscriptions/activate/route.ts:48-119` | `vendor/inventory` counts deleted items non-transactionally and omits bundles; `subscriptions/activate` activates paid tiers with zero payment verification/guard. |
| **2. Read Spikes & Caching** | | | |
| 13 unbounded `.get()` & high-`.limit()` loops | **Bug (Open)** | `admin/notifications/route.ts:16,17,24,121`, `admin/reviews/route.ts:10-13`, `admin/stores/route.ts:426`, `admin/trash/route.ts:24,92`, `customer/addresses/**`, `customer/reviews/route.ts:58,114`, `customer/wishlist/route.ts:16,53`, `notifications/tokens/route.ts:64`, `vendor/dashboard/route.ts:43`, `public-offers.server.ts:134`, `soft-delete.server.ts:385-543`, `admin/offers/route.ts:190,192`, `notifications/route.ts:43`, `vendor/onboarding/progress/route.ts:221` | Missing `.limit()`, unbounded TX queries (`admin/stores` reads every `store_item` on approve), `.limit(300)` batch loops, `.limit(100)` queries. |
| N+1 per-card queries | **Bug (Open)** | `admin/reviews/route.ts:14-35`, `admin/moderation/route.ts:231-277`, `admin/stores/route.ts:377-681`, `orders/create:235-283`, `offers/validate-coupon:31-40`, `customer/wishlist:58-60`, `account/[section]/page.tsx:71-101`, `wishlist/page.tsx:104-142` | Loops execute individual `.doc().get()` instead of chunked `adminDb.getAll(...)` (`<= 30` refs). |
| Large catalog/summary scans (`600`–`2000` reads) | **Bug (Open)** | `city-catalog.server.ts:128-155`, `firestore-cache.server.ts:175-182,418-426` | Cold starts/invalidations scan up to `600` `store_items`, `2,000` items for category counts, and `2,000` items + `500` stores for admin summary. |
| Cache invalidation gaps | **Bug (Open)** | `orders/sweep-expired/route.ts`, `order-lifecycle.server.ts:218-297`, `orders/transition/route.ts` | Stock restoration on sweep/auto-cancel does not call `revalidateCacheTags`; `COMPLETED` & order completion omit `CACHE_TAGS.RECOMMENDATIONS` / `CITY_CATALOG`. |
| Client polling & SSR waterfalls | **Bug (Open)** | `PublicConfigProvider.tsx:293,332`, `store/[storeId]/page.tsx`, `store/[storeId]/product/[itemId]/page.tsx`, `orders/page.tsx:422-443` | 120s `?versionOnly=1` poll lacks edge `s-maxage` + micro-cache; store/product pages have `'use client'` `no-store` waterfalls with 0 SSR initial props. *(Note: `/orders` 15s poll already checks `visibilityState === 'visible'`.)* |
| **3. Media & Client SDK Cleanup** | | | |
| Base64 `media_assets` stored in Firestore | **Bug (Open)** | `src/app/api/v1/media/upload/route.ts:83-98`, `media/[assetId]/route.ts:17`, `uploadWebP.ts:86-122` | Product/logo/banner/bundle WebPs write base64 docs to Firestore (`~1MB` risk + reads); admin categories use unsigned Cloudinary upload. |
| Client SDK `firebase/firestore` active calls | **Bug / Dead (Open)** | `OrderChatSheet.tsx:60-177` (unused), `account/[section]/page.tsx:82`, `wishlist/page.tsx:134`, `offers/audit.ts:28` (unused), `offers/public-sync.ts:10,40` (unused) | `OrderChatSheet`, `offers/audit.ts`, and `offers/public-sync.ts` have 0 callers; `wishlist` & `account/[section]` read `store_items` directly via `clientDb`. |
| **4. Admin SDK, PII, Push & Scripts** | | | |
| `firebase/admin.ts` init & key pitfalls | **Bug (Open)** | `src/lib/firebase/admin.ts:5-34` | Fails on JSON blobs, `\\r\\n`, double-escaped `\\\\n`; missing env vars silently fall back to credential-less `initializeApp()` (`L32`). |
| Unstructured logging & PII leaks | **Bug (Open)** | `verification/audit.ts:34`, `seller/auth/otp/send/route.ts:89-98`, `phone-otp.server.ts:219,246`, `orders/create/route.ts:655,673`, `comprehensive-seeder.ts:1228` | Raw IP written to `ipHash`; plaintext phone/IP in OTP docs; raw email in `console.warn`; `txErr.message` returned in HTTP JSON. |
| Push token synthetic dummy string | **Bug (Open)** | `src/components/common/NotificationPreferencesPanel.tsx:81-90`, `public/sw.js` | Submits fake `webpush-${uid}-${platform}` token (no `firebase/messaging` `getToken()`), failing FCM dispatch & triggering pruning writes. |
| Seeding overwrites & missing fee CLI | **Bug (Open)** | `comprehensive-seeder.ts:1247-1281,2263,2413-2429`, `scripts/seed-*.mjs` | Re-seeds overwrite settings/cities/`imageUrl: ''`; `seed-*.mjs` lack prod guard; `update-cities-fees-mobile.sh` missing. |

---

## 2. Unresolved Human Questions (Confirm Before Coding)
1. **Cloudinary Credentials:** Does your Vercel/`.env.local` environment already have `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` (or only `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET`) so `/api/v1/media/upload` can perform **signed** server uploads without keeping unsigned presets in production?
2. **`OrderChatSheet` Removal vs Migration:** Audit confirmed `src/components/common/OrderChatSheet.tsx` currently has **zero callers** in `src/`. Should we delete `OrderChatSheet.tsx` (and lock `orders/{orderId}/messages` in `firestore.rules` to `allow read, write: if false;`), or migrate it to a REST endpoint?
3. **Bundles & Coupons:** Should promo coupons apply to **`store_bundles`** (`bnd_*`) carts in `offers/validate-coupon` & `orders/create`, or should bundle-only carts explicitly return a clear `"Coupons apply only to individual items"` error?
4. **Dues & Timeout Truth Values:** When unifying thresholds, confirm whether the live operational cap should be **`2500`** (`PlatformSettings.storeSuspensionRules.maxPendingDuesInr`) or **`500`** (current hardcoded `DUES_AUTO_PAUSE_THRESHOLD`), and whether `pendingAcceptanceMinutes` should standardize on **`25`** (`cities.autoCancelMinutes`) or **`20`**.
5. **`store_manager` / `staff` Claims:** Should the unused `'store_manager'` / `'staff'` / `'subadmin'` branches in `orders/transition` and `firestore.rules` be removed (leaving `'vendor'` owner + `'admin'`) until multi-staff store accounts are built?
6. **Subscription Activation:** Confirm marking `POST /api/v1/subscriptions/activate` as **Admin-verified / Free-tier self-serve only** (blocking self-serve activation of `priceInr > 0` plans unless a valid Admin/manual payment receipt reference or UPI verification flag is present).

---

## 3. Phased Execution Plan (PR-by-PR, Firebase Blaze)

### PR 1 — Security, RBAC, Order Transactions & Threshold Unification (Section 1)
1. **RBAC & Auth Session Hardening:**
   - `src/lib/auth/promo-rbac.ts:43-64`: Change `resolveAdminSubRole` default fallback from `'super_admin'` to least-privilege `'analyst'` whenever `adminRole` is missing or invalid; require explicit `adminRole === 'super_admin'` (paired with `role === 'admin'`).
   - `src/app/api/v1/admin/reviews/route.ts` & `reviews/[reviewId]/route.ts`: Enforce `requireAdminModulePermission(identity, 'canModerateProducts', ...)` using `getCallerAdminPermissions`.
   - `src/app/api/v1/admin/data/route.ts:218,252,344`: Permit `canManageSettings` (allowing `settings_admin`) when mutating `cities` and `subscription_plans` / `referral_rules`, reserving `canManageUsers` for `users`/`stores` admin actions.
   - `src/app/api/v1/admin/merchandising/route.ts:360-442`: Split permissions inside `PATCH` (`UPDATE_STORE_MERCHANDISE`) so mutating store financials/fulfillment (`deliveryFee`, `freeDeliveryMinCart`, `minOrderValue`, `pickupPrepMinutes`) requires `permissions.canManageSettings || permissions.canApproveStores`, whereas branding/accent/offer pill/sections allow marketing/catalog roles.
   - `src/app/api/v1/orders/sweep-expired/route.ts`: Replace `identity.role !== 'vendor'` with `getIdentityRoles(identity)`; when caller is only `'vendor'` (not `'admin'`), scope the `PENDING_ACCEPTANCE` sweep query with `.where('storeOwnerUid', '==', identity.uid)`!
   - `src/app/api/v1/auth/session/route.ts`, `admin/recovery/route.ts`, `src/lib/api/auth.ts`:
     - Check `adminRole` claim vs DB `users/{uid}.adminRole` inside `GET /api/v1/auth/session` (revoking outdated session on mismatch).
     - Call `adminAuth.revokeRefreshTokens(uid)` + delete `auth_sessions` docs + `evictUserSessionsFromCache(uid)` in `admin/recovery/route.ts` and store suspension handlers (`admin/stores/route.ts` when suspending owner if applicable).
     - Cap `clampSessionDurationDays` cleanly to `[1, 14]` matching Firebase `verifySessionCookie` max 14d limit (`src/lib/api/auth.ts:16,21-26`).
   - Clean up dead `'store_manager'`/`'staff'`/`'subadmin'` branches per Decision #5.
2. **Order Creation, Coupons & Unified Configs:**
   - `src/app/api/v1/orders/create/route.ts`:
     - Keep `idempotency-key` check, adding normalized `deliveryLocation` / `fulfillmentMode` into `requestFingerprint` (`L108-119`), and stamp `expiresAt` (`NOW + 24h`) for scheduled cleanup.
     - Move `stores/{storeId}` read AND `store_bundles` reads **inside `runTransaction`** (`tx.getAll(...)`) before any writes so store approval, dues pause, open/closed availability, pricing, and delivery fees are transactionally consistent.
     - Fail with HTTP `400` on `qty <= 0` or missing/unapproved bundle (remove silent `continue` at `L239, L284`).
     - Re-verify `latestOffer.status === 'live'` and `startAt <= now <= endAt` inside `runTransaction` (`L549`).
   - `src/lib/offers/coupon-engine.ts` & `orders/transition/route.ts`:
     - Add `'AUTO_CANCELLED'` to `NON_COUNTING_ORDER_STATUSES` (`coupon-engine.ts:56`).
     - Add transactional coupon rollback helper (`rollbackOfferRedemptionInTransaction`) triggered when an order with `appliedOfferId` moves from pending/accepted to `REJECTED`, `CANCELLED`, or `AUTO_CANCELLED` (`redemptionCount` `FieldValue.increment(-1)` guarded `>= 0` + decrement `promotional_offer_redemptions`).
     - Update `offers/validate-coupon/route.ts` to resolve `store_bundles` (`bnd_*`) alongside `store_items` per Decision #3.
   - `src/lib/orders/order-lifecycle.server.ts`, `orders/create/route.ts`, `vendor/inventory/route.ts`, `subscriptions/activate/route.ts`:
     - Replace hardcoded `DUES_AUTO_PAUSE_THRESHOLD = 500` (`L7`) with `settings.storeSuspensionRules.maxPendingDuesInr` passed from `getPlatformSettings()`.
     - Unify timeout using one helper `resolvePendingAcceptTimeoutMinutes(city, settings)` (`cities/{cityId}.autoCancelMinutes` fallback `settings.orderInactivityTimeouts.pendingAcceptanceMinutes`).
     - Wire `defaultFreeDeliveryMinCart` from `getFulfillmentSettings()` only when store's `freeDeliveryMinCart` is unset (`undefined`/`null`, keeping explicit `0` as "disabled"!).
     - Make `vendor/inventory` `maxItems` check transactional (or count `where('storeId', '==', store.id).where('isDeleted', '!=', true)` cleanly with `in` status filter / `runTransaction` counter on `stores/{storeId}.activeItemsCount`), and harden `subscriptions/activate/route.ts` per Decision #6.

### PR 2 — Firestore Read-Spike Elimination & Caching Hardening (Section 2)
*Target impact: Cut cold-start / revalidation `store_items` reads from `2,000–4,800` down to `~1–50`, `product_metrics` from `1,838` to `< 50`, and `stores` from `800` to `< 30`.*
1. **Eliminate Unbounded `.get()` & High-Limit Loops:**
   - `admin/notifications/route.ts:16,17,24,121`: Bound `push_tokens` (`where('isActive', '==', true).limit(100)` or `.count().get()` for KPI totals + cursor for preview), `notification_preferences` (`.limit(100)` or `.where('globalOptOut', '==', true).count().get()`), `users` broadcast batching via cursor (`limit(50)` + `startAfter`, max 200 per request).
   - `admin/reviews/route.ts:10-13`: Add `.orderBy('createdAt', 'asc').limit(30)` + `startAfter` cursor pagination and batch fetch unique `storeItemId`s with `adminDb.getAll(...refs)` (eliminating N+1 loop at `L14-35`).
   - `admin/stores/route.ts:426`: Inside `PATCH` TX, change unbounded `.where('storeId', '==', storeId)` scan to `.where('storeId', '==', storeId).where('status', 'in', ['DRAFT', 'PENDING_APPROVAL']).limit(50)`, and replace loop TX (`L377-681`) with bounded single-store or small-batch (`<= 10`) processing.
   - `admin/trash/route.ts:24,92`: Cap `admin_trash` reads to `limit(25)` + `startAfter`.
   - `customer/addresses/**`: Keep `limit(12)` on `users/{uid}/addresses` queries (already capped at 10 on write).
   - `customer/reviews/route.ts:58,114`: Bound with `.where('status', 'in', ['DELIVERED', 'COMPLETED']).limit(20)`.
   - `customer/wishlist/route.ts:16,53,58-60`: Cap wishlist reads (`limit(100)`) and convert `POST` validation from `Promise.all(doc.get)` to chunked `adminDb.getAll(...refs)` (`<= 30` refs per call).
   - `notifications/tokens/route.ts:64`, `notifications/route.ts:43`: Cap `.limit(20)`.
   - `vendor/dashboard/route.ts:43`: Read via `getCachedCities()` (`revalidate: 3600`) instead of direct unbounded `.collection('cities').get()`.
   - `src/lib/offers/public-offers.server.ts:134`: Bound `public_promotional_offers` with `.limit(40)` inside `unstable_cache`.
   - `src/lib/trash/soft-delete.server.ts:385-543`: Paginate category item updates with `collectCursorBatches(..., { batchSize: 50, maxDocs: 200 })`.
   - `vendor/onboarding/progress/route.ts:218-237`: Replace `300`-doc `while (true)` batch rewrite loop with `limit(100)` bounded loop or pre-indexed `.where('status', 'in', ['DRAFT', 'CHANGES_REQUESTED'])`.
   - `orders/create/route.ts:235-283`, `offers/validate-coupon/route.ts:31-40`, `admin/moderation/route.ts:231-277`: Replace sequential `for ... doc.get()` loops with deduplicated `adminDb.getAll(...refs)`.
2. **Pre-Aggregated Summary Docs (Kill `600`–`2,000` Scans):**
   - Introduce **`city_catalog_summaries/{cityId}`** (1 single Firestore doc holding `{ categoriesWithCounts, categoryCounts, updatedAt }` or lightweight category counts doc `platform_metrics/category_counts_{cityId}`) updated via `FieldValue.increment` on `vendor/inventory`, `admin/moderation`, and `admin/data` mutations (with bounded `recompute` fallback only on Admin demand!). This replaces the `2,000`-doc `getCachedCategoryCounts` scan (`firestore-cache.server.ts:179-182`).
   - Add per-store `productStats` counters on `stores/{storeId}` (`statsTotal`, `statsApproved`, `statsPending`, `statsCustomSkus`) incremented on inventory/moderation mutations -> eliminates the `2,000`-item scan inside `getCachedAdminStoresSummary` (`firestore-cache.server.ts:423-426`)!
   - Keep `buildCityCatalogBundle` bounded (`limit(250)` active featured items ordered cleanly or projected fields with `revalidate: 900`) and cache `product_metrics` aggregations inside `getCachedEngagementSignals` (`revalidate: 3600`, buffered `storefront/events` deduplicated client-side per session so repeat clicks/renders don't hammer Firestore).
3. **Cache Invalidation, Polling & Waterfall Reduction:**
   - Call `revalidateCacheTags` inside `orders/sweep-expired/route.ts` and `evaluateAndAutoCancelStaleOrders` whenever `stockRestored` occurs, and invalidate `CACHE_TAGS.RECOMMENDATIONS` / `CITY_CATALOG` on order `COMPLETED`.
   - `src/app/api/v1/config/public/route.ts`: Remove `force-dynamic` on GET `?versionOnly=1` (or return `Cache-Control: public, s-maxage=60, stale-while-revalidate=120`) + `5s` in-isolate memory micro-cache + pause `PublicConfigProvider` 120s interval when `document.visibilityState !== 'visible'`.
   - Convert `/store/[storeId]` & `/store/[storeId]/product/[itemId]` pages (`src/app/[locale]/store/[storeId]/page.tsx`, `product/[itemId]/page.tsx`) to pass initial cached Server Component props (`getCachedStoreProfile` + first `24` items, keeping `?preview=1` unapproved override on client/API) to eliminate initial loading waterfalls without touching `PublicStoreSummary`.

### PR 3 — Media Offload (`media_assets` -> Cloudinary) & Client SDK Cleanup (Section 3)
1. **Signed Cloudinary Media Pipeline:**
   - Update `POST /api/v1/media/upload` (`src/app/api/v1/media/upload/route.ts`) to upload Sharp-optimized WebP (`detail` + `thumb` buffers or eager Cloudinary transforms) directly to Cloudinary using HMAC-SHA1 signed API credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`) and return `{ url, publicId, thumbnailUrl, width, height, sizeBytes }` without writing base64 blobs to Firestore `media_assets`.
   - Update `src/components/admin/CategoriesManager.tsx` / `src/lib/cloudinary/uploadWebP.ts` so Admin categories also route through signed `/api/v1/media/upload` (removing reliance on unsigned public preset).
   - Keep `GET /api/v1/media/[assetId]` working seamlessly: read `media_assets/{assetId}` ONLY for legacy assets (and if `migratedUrl` exists, `302/301` redirect to Cloudinary immutable URL with `max-age=31536000`).
2. **Bounded Media Migration Script:**
   - Create `scripts/migrate-media-assets.mjs` (`--dry-run`, `--limit=50`, resumable cursor checkpoint): reads legacy `media_assets` docs lacking `migratedUrl` in batches of `20`, uploads WebP to Cloudinary (`asset_id` publicId), writes `migratedUrl` + deletes `detailBase64`/`thumbBase64` fields (or soft-deletes old docs after updating referencing `stores`/`store_items`/`master_items`/`store_bundles`/`seller_banners`).
3. **Eliminate Browser `firebase/firestore` (`clientDb`) Calls:**
   - Delete dead unused files `src/lib/offers/audit.ts` and `src/lib/offers/public-sync.ts` (and `OrderChatSheet.tsx` once confirmed in Open Question #2).
   - Add `POST /api/v1/catalog/items/batch` (max `25` IDs, `adminDb.getAll`, `unstable_cache` / `s-maxage=60`) and replace client `getDoc(doc(clientDb, 'store_items', ...))` in `src/app/[locale]/account/[section]/page.tsx:82` and `src/app/[locale]/wishlist/page.tsx:134`.
   - Lock `firestore.rules` down (`allow read, write: if false;` across all operational collections once `OrderChatSheet` / client `getDoc` reads are removed).

### PR 4 — Admin SDK, Structured PII-Redacted Logging, Push Tokens, Seeding Safety & Blaze Checklist (Section 4)
1. **Harden `src/lib/firebase/admin.ts`:**
   - Support JSON service account string parsing (`FIREBASE_SERVICE_ACCOUNT_KEY` or JSON-stringified private key), normalize `\\\\n` & `\\r\\n` in `sanitizePrivateKey`, and **fail fast with explicit error** when credentials are missing in server runtime (removing silent empty `initializeApp()` fallback at `L32`).
   - Extract shared credential loader for `scripts/*.mjs` where appropriate.
2. **Structured Logger + PII Redaction (`src/lib/observability/logger.server.ts`):**
   - Emit single-line JSON `{ ts, level, reqId, route, uidHash, storeId, durationMs, errCode, msg }`.
   - Mask/redact PII across logger & verification/OTP routes: salted SHA-256 hash IP in `src/lib/verification/audit.ts:34` (`verification_audit_logs`), hash/omit plaintext phone & IP from `seller_otp_challenges` / `otp_challenges` after challenge issuance, strip raw `email` from `comprehensive-seeder.ts:1228` `console.warn`, and sanitize HTTP error responses (`orders/create:655`, `admin/seed-test-data:188`) so raw DB/TX error internals never leak to clients.
3. **Push Notification Token Hygiene:**
   - Fix `src/components/common/NotificationPreferencesPanel.tsx:81-90` so it does not register fake `webpush-...` tokens into `push_tokens` (either wire real `firebase/messaging` `getToken()` + `firebase-messaging-sw.js` if VAPID key exists, or save `inAppOnly: true` preferences without polluting `push_tokens`).
4. **Seeder Guards & City Fee CLI:**
   - Require explicit `--force` + `assertNonProductionEnvironment()` in `scripts/{seed-daily-kirana,seed-master-library,seed-multi-pack}.mjs` and preserve existing uploaded `imageUrl` / prices unless `--overwrite-existing` is passed.
   - Add `scripts/update-cities-fees.mjs` (`--city=shiggaon --delivery-fee=25 --auto-cancel=25 --dry-run`) so city delivery rules can be safely updated via CLI cleanly on mobile/Termux without any `.sh` dependency.
5. **Firebase Blaze Cost & Security Ops Checklist (`docs/firebase-blaze-ops-checklist.md`):**
   - Document step-by-step Google Cloud / Firebase Console setup: Blaze budget alerts (`$5`, `$10`, `$25` email/PubSub), daily Firestore read/write anomaly quota caps, App Check activation for Web (`reCAPTCHA Enterprise` / `v3`), and monthly audit verification cadence.

---

## 4. Verification Protocol (Executed Only When Coding Runs)
After PR implementation:
1. Run `npx next typegen` (if available), `npx tsc --noEmit`, and `npm run build` once after edits complete.
2. Verify `git grep "firebase/firestore" src/` returns zero live browser imports (post-PR3), zero unbounded `.get()` in API routes, and verify Termux compatibility (no new native binaries added).
