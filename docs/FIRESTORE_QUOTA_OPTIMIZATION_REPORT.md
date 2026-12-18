# HyloDirect – Firebase Spark Quota Optimization & Architecture Report

## 1. Root-Cause Audit Against 24h Usage Insights

| Collection | 24h Reads | 24h Writes | Root Causes Identified | Fix Applied | Est. Read Reduction | Est. Write Reduction |
|---|---|---|---|---|---|---|
| `/master_items` | ~30,300 (60%) | 514 | Unbounded `.collection('master_items').get()` in `vendor/inventory` (`GET`, `suggest_matches` keystrokes, `bulk_import`), `admin/moderation`, `admin/overview`, `admin/data?withCounts=1`, plus `LIMIT 1000` in `admin/data` & full fetch in `CitiesManager` | Cursor pagination (`20–50`/page), `getCachedMasterCatalogList` (`unstable_cache`, 300s), `count()` aggregation in `CitiesManager`, targeted `getAll` in `bulk_import`, tag invalidation on admin/moderation writes | **~28,500+/day (~94%)** | **~150+/day** (avoided spurious re-imports) |
| `/store_items` | ~9,290 (18%) | 732 | Unbounded `.collection('store_items').get()` in `admin/data?withCounts=1`, `admin/moderation`, `admin/overview`, `admin/stores`; short `15s` cache TTL in `catalog/[cityId]`; unbounded client queries on store/product pages | Status-filtered & store-scoped cursor pagination (`limit 40–50`), cached store item counts (`unstable_cache`, 120–300s), `180s` catalog TTL + instant tag invalidation, `limit(50)` on client store queries | **~7,600+/day (~82%)** | — |
| `/auth_sessions` | ~1,200 (2.4%) | **1,041 (#1 write)** | `requireApiIdentity` ran `adminDb.runTransaction()` reading + unconditionally writing `lastActivityAt` on every single authenticated API request (`GET` & mutations) | Replaced per-request transaction write with `get()` + **30s in-memory session cache** + **5-minute throttled `lastActivityAt` update** + cache eviction on sign-out/revocation | **~850+/day (~70%)** | **~960+/day (~92%+)** |
| `/orders` | ~2,450 (5%) | 90 | Repeated `orders.limit(400)` / `limit(200)` / `limit(500)` scans in `catalog/[cityId]`, `customer/recommendations`, `admin/overview` | Reduced bounds (`limit(50–60)` / bounded `150` cursor), moved guest recommendations & city catalog to `unstable_cache` (`180s`), kept `customerUid`/`storeId` scoped | **~1,950+/day (~80%)** | — |
| `/categories` | ~1,320 (2.6%) | — | Repeated uncached `categories.get()` across `admin/data`, `admin/overview`, `admin/trash`, `vendor/inventory`, `catalog/[cityId]` | Unified cached `getCachedCategories()` (`unstable_cache`, 300s, tag `categories`) with `limit 50` cursor batches | **~1,200+/day (~90%+)** | — |
| `/stores` | ~1,270 (2.5%) | 105 | Full `stores.get()` scans in `admin/stores`, `admin/moderation`, `admin/overview`, `cron/subscriptions`, `catalog/[cityId]` | `getCachedPublicStoresByCity` (`180s`), `getCachedAdminStoresSummary` (`120s`), targeted `adminDb.getAll` for moderation store IDs, filtered `where('searchBoostWeight', '>', 1)` in cron | **~1,050+/day (~83%)** | — |
| `/users` | ~1,790 (3.5%) | 196 | Full `users.get()` scans in `admin/stores` and `admin/overview` | Targeted `adminDb.getAll(...ownerUids)` for referenced owners + Firestore `.count().get()` in `admin/overview` (`120s` cache) | **~1,250+/day (~70%)** | — |
| `/cities` | Client + server reads | — | `PublicConfigProvider` opened live Firestore `onSnapshot(collection(clientDb, 'cities'))` per tab + duplicate client `getDocs(cities)` in `page.tsx` | Removed `onSnapshot` listener cleanly; `page.tsx` reuses `usePublicConfig().config.cities`; cached `/api/v1/config/public` + `getCachedCities()` (`300s`) | Eliminated WebSocket client reads (~100% reduction) | — |
| `/product_metrics` | ~466 (1%) | — | `product_metrics.limit(1000).get()` in `catalog/[cityId]` every 15s | Replaced with `.orderBy('viewCount', 'desc').limit(50)` under `180s` `unstable_cache` | **~420+/day (~90%)** | — |

**Projected Total 24h Traffic After Fixes**:
- **Reads**: Reduced from **~50,383/day** to **~6,000–8,000/day** (~84–88% reduction, well beneath the 50,000/day Spark limit).
- **Auth Session Writes**: Reduced from **1,041/day** to **~50–80/day** (>92% reduction).

---

## 2. Caching Architecture & Freshness Guarantees (`src/lib/cache/firestore-cache.server.ts`)

| Cache Helper | Tags | Revalidate TTL | Invalidated By |
|---|---|---|---|
| `getCachedCategories` | `categories` | `300s` (5 min) | `admin/data`, `admin/trash`, `seed-test-data`, `cache/revalidate` |
| `getCachedCategoryCounts` | `categories`, `master_items`, `store_items` | `300s` (5 min) | Category, master SKU, seller item, trash, seed writes |
| `getCachedMasterCatalogList` | `master_items` | `300s` (5 min) | `admin/data`, `admin/moderation`, `admin/trash`, `seed-test-data` |
| `getCachedMasterItemCount` | `master_items` | `300s` (5 min) | `admin/data`, `admin/moderation`, `admin/trash`, `seed-test-data` |
| `getCachedPublicStoresByCity` | `stores` | `180s` (3 min) | `admin/stores`, `admin/data`, `admin/trash`, `cron/subscriptions`, `seed-test-data` |
| `getCachedAdminStoresSummary` | `stores`, `store_items` | `120s` (2 min) | `admin/stores`, `admin/data`, `vendor/inventory`, `admin/moderation` |
| `getCachedCityCatalog` | `city-catalog`, `city-catalog:<cityId>`, `categories`, `stores`, `store_items`, `cities` | `180s` (3 min) | All catalog, store, inventory, offer, settings, trash, seed, and `/api/v1/cache/revalidate` mutations |
| `getCachedGuestRecommendations` | `customer-recommendations`, `city-catalog` | `180s` (3 min) | Catalog/order revalidation cycles |
| `getCachedAdminOverview` | `admin-overview`, `stores`, `categories`, `master_items`, `store_items` | `120s` (2 min) | All admin CRUD, store approval, moderation, trash, settings, seed |

- Uses Next.js 16 two-argument `revalidateTag(tag, { expire: 0 })` cleanly inside `revalidateCacheTags(...)`.
- User-specific / session-specific records (`orders` by `customerUid`, `addresses`, `wishlist`, `users/{uid}`) remain uncached across users; `PublicStoreSummary` excludes private owner/bank/notes fields cleanly.
- Emergency manual bust remains available via `POST /api/v1/cache/revalidate`.

---

## 3. Session Optimization (`src/lib/api/auth.ts`)

- Preserves `SESSION_IDLE_TIMEOUT_MS` (`30 min`), `SESSION_ABSOLUTE_TIMEOUT_MS` (`7 days`), double-submit CSRF checks (`requireDoubleSubmitCsrf`), and `adminAuth.verifySessionCookie`.
- Caches verified `auth_sessions` document state per-process for `30s` (`SESSION_CACHE_TTL_MS = 30_000`, max `500` entries), cutting burst reads during parallel dashboard/storefront requests.
- Replaces per-request `runTransaction` updates with a plain `.get()` + throttled `lastActivityAt` write at most once every `5 minutes` (`SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000`).
- Evicts cached entries synchronously on `revokeApiSession` and admin role revocation/user deletion (`evictUserSessionsFromCache`).

---

## 4. Required Firestore Composite Indexes (`firestore.indexes.json`)

Retained all existing indexes (`store_items` `[cityId, isAvailable, searchBoostWeight]`, `[storeId, categoryId, nameEn]`, `orders` `[storeId, status, createdAt]`, `[customerUid, createdAt]`, `[status, acceptDeadlineAt]`, `[customerUid, status]`, `referrals`, `product_reviews`) and added explicit entries for:
- `stores`: `cityId ASC, isApproved ASC`
- `store_items`: `cityId ASC, isAvailable ASC`

Single-field equality cursor pagination (`where('storeId', '==', ...)` / `where('categoryId', '==', ...)` with `.startAfter(cursorSnap)`) and `orderBy(FieldPath.documentId())` rely purely on single-field indexes and require no extra index deployment.

---

## 5. Changed Files Inventory

- Created:
  - `src/lib/cache/firestore-cache.server.ts` — Tagged `unstable_cache` loaders, `revalidateCacheTags`, `queryCollectionCursorPage`, and `collectCursorBatches` (`<= 50` per page).
- Modified:
  - `src/lib/api/auth.ts` — 30s in-memory session validation cache + 5-min throttled activity write (removed per-request transaction write).
  - `src/app/api/v1/admin/data/route.ts` — Cursor pagination (`20–50`), `?countOnly=1`, cached categories/counts/cities, cache tag invalidation.
  - `src/app/api/v1/vendor/inventory/route.ts` — Cached master catalog lookup (`GET`, `suggest_matches`), targeted `getAll` for `bulk_import`, `count()` shelf check, cursor pagination on `store_items`, tag invalidation.
  - `src/app/api/v1/admin/moderation/route.ts` — Status-filtered cursor pagination (`limit 40`), targeted `getAll` for referenced stores, cached master matching, tag invalidation.
  - `src/app/api/v1/admin/stores/route.ts` — Cached store summary list, store-scoped cursor query for inspector (`?storeId=`), tag invalidation.
  - `src/app/api/v1/admin/overview/route.ts` — Cached overview aggregation (`120s`) using Firestore `.count()` queries + bounded `150` order batch.
  - `src/app/api/v1/catalog/[cityId]/route.ts` — Cached city catalog (`180s`, tags), bounded `product_metrics` (`limit(50)`), cursor-batched `store_items`, reduced `orders`/`reviews` bounds (`limit(60)`).
  - `src/app/api/v1/customer/recommendations/route.ts` — Cached guest recommendations (`180s`) + non-writing `getOptionalApiIdentity`.
  - `src/app/api/v1/admin/trash/route.ts` & `src/lib/trash/soft-delete.server.ts` — Cached active categories, `50`-doc cursor batches, tag invalidation.
  - `src/app/api/v1/admin/offers/route.ts`, `src/app/api/v1/admin/settings/route.ts`, `src/app/api/v1/cache/revalidate/route.ts`, `src/app/api/v1/cron/subscriptions/route.ts` — Reduced query limits, filtered cron boost query, and tag invalidations.
  - `src/app/api/v1/admin/seed-test-data/route.ts` & `src/lib/seeding/comprehensive-seeder.ts` — Strict `400` malformed JSON handling (`INVALID_JSON`), validated `action`/`preset`, `50`-doc cursor wipe batches, cache tag invalidation.
  - `src/components/common/PublicConfigProvider.tsx`, `src/app/[locale]/page.tsx`, `src/app/[locale]/store/[storeId]/page.tsx`, `src/app/[locale]/store/[storeId]/product/[itemId]/page.tsx` — Removed `onSnapshot(cities)`, removed duplicate client `getDocs(cities)`, bounded client store item queries (`limit(50)`).
  - `src/lib/api/admin-client.ts`, `src/components/admin/CitiesManager.tsx`, `src/components/admin/MasterItemManager.tsx` — Added `countAdminData` & `listAdminDataPage` cursor loading (`Load More SKUs`).
  - `firestore.indexes.json` — Added composite index entries for `stores` and `store_items`.
