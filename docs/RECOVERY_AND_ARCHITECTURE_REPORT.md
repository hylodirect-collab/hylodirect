# Hylodirect – Recovery, Safety, Config Sync & Personalized Push Notifications Report

## Part 1: Category Recovery Report (`Rice, Atta & Grains` / `Rice, Atta and Dal`)

### 1. Root-Cause Investigation
- Live Firestore audit of `categories`, `master_items`, `store_items`, and `admin_audit_logs` confirmed that the category document `categories/rice-atta-grains` (`Rice, Atta & Grains`, `sortOrder: 1`, `imageUrl: '/assets/illustrations/categories/rice-atta-grains.svg'`) did not exist (`existedBefore: false`), while `categories/dals-pulses` remained intact at `sortOrder: 2`.
- Across active inventory collections, `35` `master_items` documents and `60` `store_items` documents across `16` distinct stores still referenced `categoryId: 'rice-atta-grains'`.
- Root cause: `CategoriesManager.tsx` previously called `DELETE /api/v1/admin/data` using `window.confirm(...)` (which was prone to accidental confirmation) and executed a hard `ref.delete()` on `categories/{id}` with zero soft-delete flag, zero trash retention, and zero server-side cache invalidation.

### 2. Recovery & Data Integrity Verification
- Restored `categories/rice-atta-grains` with its original document ID (`rice-atta-grains`), `sortOrder: 1`, `isActive: true`, and `imageUrl: '/assets/illustrations/categories/rice-atta-grains.svg'`.
- Verified linkage integrity across `35` `master_items` and `60` `store_items` across `16` distinct stores; zero items required destructive migration or were left unrecovered.
- Recorded an immutable audit entry `admin_audit_logs/restore_rice_atta_grains_recovery` and incremented `platform_settings/public_config_meta` so public catalog/config caches pick up the restored category.

### 3. Soft-Delete, Retention & Admin Trash Architecture
- **Soft-Delete Engine** (`src/lib/trash/soft-delete.server.ts`):
  - `softDeleteEntity` archives entities into `admin_trash` and marks source records with `isDeleted: true` instead of deleting documents outright, preserving foreign-key links (`master_items`, `store_items`, stores, orders).
  - `getLinkedRecordsInfo` counts and previews dependent records before deletion/permanent purge.
  - `restoreFromTrash` restores original ID, hierarchy, attributes, re-links store/master visibility, handles `RESTORE_COLLISION` (merge / rename / overwrite), notifies affected Store Owners, and logs an immutable audit entry.
  - `permanentlyDeleteFromTrash` enforces `canPermanentDeleteTrash` (`super_admin` in `src/lib/auth/promo-rbac.ts`), warns on linked records (`LINKED_RECORDS_EXIST`), supports `reassignCategoryId` batch updates, requires typed confirmation, and writes an immutable audit log.
- **Trash Retention Policy**:
  - Configurable `trashRetentionDays` (`7..365`, default `30`) in `PlatformSettings` (`src/types/platform.ts`, `src/lib/platform/settings.server.ts`, `src/app/api/v1/admin/settings/route.ts`).
- **Admin Trash API & UI**:
  - `src/app/api/v1/admin/trash/route.ts`: `GET` (search/type/date filter + `activeCategories` + `permissions`), `POST` (`restore`, `bulk_restore`, `purge_expired`, `preview`), `DELETE` (`permanent_delete`, `bulk_permanent_delete` with typed confirmation + reassignment).
  - `src/components/admin/TrashManager.tsx` mounted under the `trash` workspace tab in `src/app/[locale]/admin/page.tsx`.
- **Storefront Filtering**:
  - `src/app/api/v1/admin/data/route.ts`, `src/app/api/v1/admin/offers/route.ts`, and `src/app/api/v1/catalog/[cityId]/route.ts` exclude `isDeleted === true` records from default Admin, Store Owner, and Customer views.

---

## Part 2: Personalized Confirmation Modals (`<ConfirmModal>`)

### Design & Reusable Component
- Implemented `src/components/common/ConfirmModal.tsx` with:
  - Personalized `entityName`, contextual impact summary, optional recovery hint (`recoveryHint`), expandable `affectedItems`, optional `reason` field, `requireTwoStep` flow, and `requiredTypedText` verification for irreversible actions.
  - Keyboard accessibility (focus trap, `Esc` dismiss, `useBackDismiss` integration, focus restoration) and `prefers-reduced-motion` support.

### Coverage Across Portals
Replaced every browser-native `window.confirm()` (`0` remaining occurrences in `src/`) and added personalized confirmation flows across:
- **Admin Portal**: `CategoriesManager.tsx`, `MasterItemManager.tsx`, `PromotionalOffersManager.tsx`, `PlatformSettingsManager.tsx`, `StoreApprovalsManager.tsx`, `UserManagementManager.tsx`, `TrashManager.tsx`.
- **Store Owner Portal**: `VendorInventoryManager.tsx`, `src/app/[locale]/vendor/dashboard/page.tsx`.
- **Customer Portal**: `src/app/[locale]/page.tsx`, `src/app/[locale]/store/[storeId]/product/[itemId]/page.tsx`, `src/app/[locale]/checkout/page.tsx`, `src/app/[locale]/orders/page.tsx` (order cancellation), and `src/components/customer/AddressManager.tsx`.

---

## Part 3: Customer Config Sync (Runner Delivery Fee, Auto-Cancel & Platform Fees)

### Root Causes Identified
1. `src/app/api/v1/catalog/[cityId]/route.ts` cached city catalog responses via `unstable_cache` (180s) and `stale-while-revalidate` (360s).
2. `src/lib/search/cityCatalogSearch.ts` cached city catalog bundles—including `systemDeliveryFee`—in IndexedDB for 5 minutes with no version invalidation.
3. `CitiesManager.tsx` allowed `autoCancelMinutes` in `5..60`, while `src/app/[locale]/checkout/page.tsx` and `src/app/api/v1/orders/create/route.ts` silently clamped `[20, 30]` and did not invalidate client/server caches on Admin updates.
4. `src/app/[locale]/checkout/page.tsx` read `cities/{cityId}` only on mount without reactive synchronization.

### Implemented Solution
- **Centralized Public Config API** (`src/app/api/v1/config/public/route.ts`):
  - `GET /api/v1/config/public?versionOnly=1` -> `{ configVersion, updatedAt }`.
  - `GET /api/v1/config/public` -> `{ configVersion, updatedAt, currency: 'INR', platformFeeInr, minProductsBeforeSubmission, maxImageSizeMb, trashRetentionDays, cities }` with `Cache-Control: public, max-age=5, must-revalidate`, a 10s process cache (`globalThis.__hyloPublicConfigCache`) immediately invalidated by `bumpPublicConfigVersion`, and zero PII.
- **Version Bumping & Cache Invalidation**:
  - `bumpPublicConfigVersion(reason, actorEmail)` in `src/lib/platform/settings.server.ts` runs on Admin mutations across settings, cities, catalog data, trash restore, and soft deletes.
  - `src/app/api/v1/catalog/[cityId]/route.ts` reduced `revalidate` to `15`s and includes `configVersion`.
  - `src/lib/search/cityCatalogSearch.ts` reduced `CLIENT_TTL_MS` to `30`s and supports `invalidateCityCatalogCache` + `expectedConfigVersion` checking.
- **Reactive Frontend Provider** (`src/components/common/PublicConfigProvider.tsx`, mounted in `src/app/[locale]/layout.tsx`):
  - Uses Firestore `onSnapshot` on `cities`, `BroadcastChannel`, `storage` events, 60s `?versionOnly=1` polling, and focus/online listeners (without effect re-subscription loops) to keep storefront (`src/app/[locale]/page.tsx`) and checkout (`src/app/[locale]/checkout/page.tsx`) synchronized in real time.
- **Order Snapshot Integrity**:
  - `src/app/api/v1/orders/create/route.ts` validates `autoCancelMinutes` (`5..60`) and applies live `platformFeeInr` & city `systemDeliveryFee`, snapshotting the exact fee and timer values onto newly created `OrderRecord` documents without mutating existing historical orders.

---

## Part 4: Personalized Push Notifications, Preferences & Admin Analytics

### Architecture
- **Catalog & Schema** (`src/types/notifications.ts`):
  - `NOTIFICATION_CATEGORY_CATALOG` defines 11 categories across customer, store owner, and admin notifications along with `NotificationPreferencesRecord` and `QuietHoursConfig`.
- **Preference-Gated Dispatcher** (`src/lib/notifications/dispatcher.server.ts`):
  - Evaluates template tokens, user channel/category opt-in preferences, critical-alert bypass (e.g., transactional order/delivery alerts), timezone-aware quiet hours deferral, and event deduplication.
  - Delivers via `firebase-admin/messaging` multicast with up to 3 retry attempts, prunes invalid/unregistered FCM tokens, mirrors/falls back to in-app notifications (`pushUserNotification` in `src/lib/platform/settings.server.ts`), and records metrics in `notification_analytics` and `notification_delivery_logs`.
- **Service Worker** (`public/sw.js`):
  - Handles background `push` payloads and `notificationclick` deep-linking + open tracking.
- **APIs**:
  - `GET/PUT /api/v1/notifications/preferences` (`src/app/api/v1/notifications/preferences/route.ts`)
  - `POST/DELETE /api/v1/notifications/tokens` (`src/app/api/v1/notifications/tokens/route.ts`)
  - `POST /api/v1/notifications/track` (`src/app/api/v1/notifications/track/route.ts`)
  - `GET/POST /api/v1/admin/notifications` (`src/app/api/v1/admin/notifications/route.ts`)
- **Triggers & Portal UIs**:
  - Wired event triggers across `orders/create/route.ts`, `orders/transition/route.ts`, `orders/sweep-expired/route.ts`, and `vendor/inventory/route.ts` (`inventory_alerts`).
  - Built `src/components/common/NotificationPreferencesPanel.tsx` and `src/components/admin/NotificationAnalyticsManager.tsx`; wired into `NotificationsBellDrawer.tsx`, `src/app/[locale]/account/[section]/page.tsx`, `src/app/[locale]/vendor/dashboard/page.tsx`, and `src/app/[locale]/admin/page.tsx`.

---

## Verification Scenarios & Current Status
1. **Build & Static Checks**: Verified after final edits that TypeScript (`npx tsc --noEmit`), ESLint (`npm run lint`, 0 errors / 12 warnings), and Next.js production build (`npm run build`) pass cleanly, and zero `window.confirm` calls remain in `src/`.
2. **Category Restoration (`rice-atta-grains`)**: Verified against live Firestore and HTTP endpoints (`GET /api/v1/catalog/shiggaon` and `GET /api/v1/admin/data?resource=categories&withCounts=1`) that `categories/rice-atta-grains` (`Rice, Atta & Grains`, `sortOrder: 1`, `isActive: true`) is visible with `masterCount: 35`, `storeItemCount: 60`, and `linkedCount: 95`.
3. **Soft-Delete, Trash & Strict Permanent Delete Safeguard**: Verified soft-delete (`DELETE /api/v1/admin/data`), active-list hiding, Recycle Bin visibility (`GET /api/v1/admin/trash`), and `POST /api/v1/admin/trash` restore; strengthened `DELETE /api/v1/admin/trash` to validate exact entity-name match (single item) or `"DELETE"` (bulk) instead of any non-empty string.
4. **Pending Live E2E Re-run (Parts 2, 3, 4)**: The combined live E2E script (`verify-part1-to-4.mjs` covering mismatched `confirmationText` 400 check, live `/api/v1/config/public` sync after admin mutation, and preference-gated `offers_promotions` suppression + analytics) could not complete its final pass against the live Firebase project because the Spark free-tier daily Firestore quota returned `8 RESOURCE_EXHAUSTED: Quota exceeded.` during execution (`PublicConfigProvider.tsx` was simultaneously fixed to eliminate its `fetchFullConfig` effect re-subscription loop and `/api/v1/config/public` gained a 10s process cache). Re-run `verify-part1-to-4.mjs` once Firebase Firestore quota resets or on Blaze/Emulator.
