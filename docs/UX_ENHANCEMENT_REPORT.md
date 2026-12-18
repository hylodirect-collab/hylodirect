# HyloDirect – Production-Grade UX Enhancement Report

**Scope:** Customer Portal, Store Owner Portal, Admin Portal, Design System Tokens, Navigation & Discovery, and Quota-Safe Caching.  
**Verification Status:** `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors, 12 pre-existing warnings), `npm run build` (0 errors, Next.js 16.5.1 Turbopack), SSR smoke check (`HTTP 200` on `/en`, `/en/categories`, `/en/categories/rice-atta-grains`, `/en/stores`, `/en/how-it-works`).

---

## 1. Design System & Reusable Luminous Border Foundation (`GlowSystem`)

### CSS Design Tokens (`src/app/globals.css`)
- Defined thin, subtle luminous border and elevation tokens:
  - `--glow-border-width: 1.5px`
  - `--glow-border-color`, `--glow-border-amber`, `--glow-border-emerald`
  - `--glow-shadow-sm`, `--glow-shadow-md`, `--glow-shadow-lg`
  - `--glow-gradient`, `--glow-hover`, `--glow-focus`, `--glow-active`
- Scoped dark-theme glow adjustments to `:is(.dark)` and `@media (prefers-color-scheme: dark)` without overriding default light `--hd-surface` backgrounds.
- Added utility classes `.hd-glow-shell`, `.hd-glow-shell-prominent`, `.hd-glow-shell-interactive`, `.hd-glow-shell-amber`, `.hd-glow-shell-emerald`, `.hd-glow-focal-pulse`, and `:focus-visible` outlines.
- Added `@media (prefers-reduced-motion: reduce)` overrides to disable pulsing animations and suppress heavy transitions on glow surfaces.

### Reusable Components (`src/components/common/GlowSystem.tsx`)
Created composable, accessible primitives supporting `variant` (`subtle | prominent | interactive | focus`), `tone` (`brand | amber | emerald`), `focalPulse`, `disabled`, and `focus-visible`:
- `GlowCard`
- `GlowSection`
- `GlowBorder`
- `GlowButton`
- `GlowBadge`

---

## 2. Selective Luminous Hierarchy Across All Three Portals

- **Customer Portal:**
  - `src/app/[locale]/page.tsx`: Hero trust strip (`GlowCard variant="subtle" tone="emerald"`), "Shop by Stores" (`trusted_stores`) discovery showcase (`GlowSection variant="prominent"` + `GlowCard variant="interactive"`).
  - `src/components/storefront/CategoryDiscoveryStrip.tsx`: Wrapped discovery strip in `GlowSection variant="subtle"`.
  - `src/components/storefront/DealsAndOffersSection.tsx`: Wrapped offers & deals showcase in `GlowSection variant="subtle" tone="amber"`.
  - `src/app/[locale]/checkout/page.tsx`: Desktop sticky `Order Summary` and mobile `#step-summary` upgraded to `GlowCard variant="prominent"`.
  - `src/app/[locale]/store/[storeId]/product/[itemId]/page.tsx`: Primary price, availability, and UPI trust block upgraded to `GlowCard variant="prominent"`.
- **Store Owner Portal:**
  - `src/components/vendor/StoreOnboardingProgressCard.tsx`: Upgraded container to `GlowSection` (`prominent` when ready to submit or changes requested; `subtle` otherwise) and status badge to `GlowBadge`.
  - `src/components/vendor/VendorOperationalOverview.tsx`: Upgraded executive KPI cards (`Catalogue`, `Attention Needed`, `Active Orders`, `Delivered Sales`) to `GlowCard` with state-driven `prominent` amber highlights when items/orders need attention.
  - `src/app/[locale]/vendor/dashboard/page.tsx`: Upgraded incomplete-onboarding CTA (`GlowCard variant="prominent"`), main store availability/KYC container (`GlowCard`), and OPEN/CLOSED status pill (`GlowBadge`).
- **Admin Portal:**
  - `src/components/admin/AdminOverviewPanel.tsx`: Upgraded high-attention KPI tiles (`Stores Pending` and `New SKU Sync`) with `GlowCard` (`prominent` amber when pending items exist) and wrapped `Pending Admin Tasks & Activity` in `GlowSection`.
  - `src/components/admin/StoreApprovalsManager.tsx`: Added a prominent `GlowSection` + `GlowBadge` triage banner when stores are queued for review with one-click `Inspect Next Store`.
  - `src/components/admin/ProductModerationAndSyncManager.tsx`: Upgraded SKU review cards (`isPending ? 'prominent' : 'subtle'`) and status chips (`GlowBadge`).

---

## 3. Relocated "How It Works" Experience

- **Removed mid-page/hero interruption:** Removed inline `SHOPPER_GUIDE_STEPS` / `guideOpen` from the hero area of `src/app/[locale]/page.tsx`.
- **Compact homepage strip:** Added `src/components/storefront/HowItWorksStrip.tsx` above `<HyloTrustFooter />` on `src/app/[locale]/page.tsx`—compact horizontal scrollable cards on mobile, collapsible accordion drawer, semantic headings, keyboard controls, and beacon tracking (`how_it_works_expand`, `how_it_works_cta`).
- **Dedicated page & persistent links:** Created `src/app/[locale]/how-it-works/page.tsx` explaining both Customer and Seller workflows in bilingual (`en` / `kn`) plain copy, linked from `HowItWorksStrip` and `src/components/common/HyloTrustFooter.tsx`.

---

## 4. Bottom Dock Redesign, All Categories & Category Pages

- **Bottom Dock (`src/components/customer/CustomerBottomDock.tsx`):**
  - Replaced `Search` tab with `Categories` (`LayoutGrid` icon, `activeTab="categories"`, `href="/${locale}/categories"`).
  - Enforced `min-h-12` touch targets, `aria-current="page"`, and `pb-[env(safe-area-inset-bottom)]`.
  - Preserved prominent search access in top headers and inside `/[locale]/categories` & `/[locale]/stores`.
- **Category Pages (`/[locale]/categories`, `/[locale]/categories/[slug]`):**
  - Implemented `src/app/[locale]/categories/page.tsx`, `src/app/[locale]/categories/[slug]/page.tsx`, and `src/components/storefront/CategoriesExplorerView.tsx`.
  - Features sticky left category sidebar (`lg:sticky`), mobile pill rail + collapsible category drawer, breadcrumbs, debounced search, sort (`relevance`, `discount`, `price_asc`, `price_desc`), skeletons, empty/error retry UI, cursor pagination (`Load More`), quick preview modal, `StickyCartBar`, and `CustomerBottomDock`.

---

## 5. Prominent "Shop by Stores" & All Shops Directory (`/[locale]/stores`)

- **Homepage priority (`src/lib/merchandising/defaults.ts` & `src/app/[locale]/page.tsx`):**
  - Elevated `trusted_stores` immediately after `categories` (`hero_banners -> categories -> trusted_stores -> ...`).
  - Rendered inside a prominent `GlowSection` with horizontal snap carousel on mobile, `View All Stores` CTA to `/${locale}/stores`, and interactive `GlowCard` store tiles showing status, neighbourhood area, and catalogue count.
- **All Shops Page (`src/app/[locale]/stores/page.tsx`):**
  - Filterable by city, category chip, `openOnly` toggle, and debounced search, backed by `/api/v1/stores/public` returning public-safe `PublicStoreSummary` DTOs with cursor pagination, skeletons, empty/error retry UI, and `CustomerBottomDock`.

---

## 6. Quota-Safe Caching & Event Telemetry

- `src/lib/cache/firestore-cache.server.ts`: Added `getCachedDirectoryByCity(cityId)` using Next.js `unstable_cache` (`revalidate: 180`, scoped tags `[CITY_CATALOG, cityCatalogTag(cityId), CATEGORIES, STORES, STORE_ITEMS]`) and bounded cursor batch reads (`collectCursorBatches`, limit 50).
- `src/app/api/v1/catalog/categories/route.ts`: Cursor-paginated category and item browsing backed by `getCachedDirectoryByCity`.
- `src/app/api/v1/stores/public/route.ts`: Cursor-paginated public store directory returning `PublicStoreSummary[]` backed by `getCachedDirectoryByCity`.
- `src/app/api/v1/storefront/events/route.ts`: Extended beacon counter updates under `platform_metrics/navigation_discovery` for `how_it_works_expand`, `how_it_works_cta`, `category_browse`, and `stores_directory`.

---

## 7. File Inventory

### Created
- `src/components/common/GlowSystem.tsx`
- `src/components/storefront/HowItWorksStrip.tsx`
- `src/components/storefront/CategoriesExplorerView.tsx`
- `src/app/[locale]/how-it-works/page.tsx`
- `src/app/[locale]/categories/page.tsx`
- `src/app/[locale]/categories/[slug]/page.tsx`
- `src/app/[locale]/stores/page.tsx`
- `src/app/api/v1/catalog/categories/route.ts`
- `src/app/api/v1/stores/public/route.ts`
- `docs/UX_ENHANCEMENT_REPORT.md`

### Modified
- `src/app/globals.css`
- `src/lib/merchandising/defaults.ts`
- `src/lib/cache/firestore-cache.server.ts`
- `src/app/api/v1/storefront/events/route.ts`
- `src/components/customer/CustomerBottomDock.tsx`
- `src/components/common/HyloTrustFooter.tsx`
- `src/components/storefront/CategoryDiscoveryStrip.tsx`
- `src/components/storefront/DealsAndOffersSection.tsx`
- `src/app/[locale]/page.tsx`
- `src/app/[locale]/checkout/page.tsx`
- `src/app/[locale]/store/[storeId]/product/[itemId]/page.tsx`
- `src/components/vendor/StoreOnboardingProgressCard.tsx`
- `src/components/vendor/VendorOperationalOverview.tsx`
- `src/app/[locale]/vendor/dashboard/page.tsx`
- `src/components/admin/AdminOverviewPanel.tsx`
- `src/components/admin/StoreApprovalsManager.tsx`
- `src/components/admin/ProductModerationAndSyncManager.tsx`

---

## 8. Verification Results (Latest Post-Edit Run)

- `npx tsc --noEmit` — **Passed** (exit code 0)
- `npm run lint` (`eslint`) — **Passed** (exit code 0; 0 errors, 12 pre-existing warnings)
- `npm run build` (`next build`, Next.js 16.5.1 Turbopack) — **Passed** (exit code 0; 39/39 static generation workers + dynamic App Router routes built cleanly)
- Ephemeral `next start -p 3107` SSR Smoke Check:
  - `/en` -> `200` (48,124 bytes)
  - `/en/categories` -> `200` (43,021 bytes)
  - `/en/categories/rice-atta-grains` -> `200` (43,860 bytes)
  - `/en/stores` -> `200` (37,739 bytes)
  - `/en/how-it-works` -> `200` (41,951 bytes)
