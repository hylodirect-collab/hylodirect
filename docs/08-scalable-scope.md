# 08 — Scalability & Multi-Town Expansion Scope

> **Purpose:** Honest technical and operational assessment of where HyloDirect's current architecture holds up cheaply, exact quota bottlenecks and upgrade triggers, what blocks multi-town expansion today, and how to scale from `1 town → 5 towns → district/state`.

---

## 1. Current Stack Ceiling & Upgrade Triggers

HyloDirect already includes strong read-cost hardening (`unstable_cache`, `city_catalog_summaries`, cursor pagination, `auth_sessions` 30s cache + 5m throttled writes, and removal of `onSnapshot(cities)`).

| Component | Free / Low-Cost Tier | Holds Up Comfortably To | Bottleneck / Exact Upgrade Trigger | Next Tier / Action |
| --- | --- | --- | --- | --- |
| **Firestore** | Spark / Blaze Free Tier (`50K reads`, `20K writes`, `20K deletes`, `1 GiB` / day) | ~**1–2 towns**, ~**50–100 orders/day**, ~**30–50 stores**, `< 1,000 SKUs` | Sustained reads **`> 35K/day`** (alert) or **`> 50K/day`** (Spark hard stop / Blaze overage); `city_catalog_summaries/{cityId}` exceeding **`750 KB`** (Firestore 1 MiB doc limit) | Stay on **Blaze** with INR 500–1,000/mo budget alerts. Shard catalog summaries by vertical/category if `> 750 KB`. Revisit Postgres+Redis only at **`> 500 orders/day`**, **`> 5 towns`**, or bill **`> INR 3,500–5,000/mo`**. |
| **Firebase Phone Auth (SMS OTP)** | Free tier very limited / Blaze SMS pricing applies per verification | Low-volume pilot onboarding & one-time checkout OTP | Rising SMS OTP cost or abuse spikes (no rate limit on `auth/phone/check` & `link` today) | Add rate limits + server App Check; evaluate **MSG91 / Fast2SMS DLT** once monthly OTP spend exceeds fixed DLT costs. |
| **Firebase FCM Push** | Free | Tens of thousands of web push notifications | `email` & `sms` channels are **not yet implemented** in `dispatcher.server.ts` | Add email (Resend/SES) + DLT SMS fallback for critical order/dues alerts only. |
| **Cloudinary** | Free plan (`25 credits/mo` across storage, bandwidth & transforms) | ~**500–1,500 WebP SKUs** (`< 80 KB` client compress + `240px` thumbs) | Heavy banner/catalog browsing exhausting monthly bandwidth credits | Upgrade Cloudinary Plus or front public media with a CDN / Cloudflare R2. |
| **Vercel Hobby** | Free (non-commercial caveat, **1×/day cron limit**) | Development, staging, and early pilot validation | Commercial production terms; need for **`<= 5 min` order SLA cron**; serverless execution time/bandwidth spikes | **Vercel Pro** (required for commercial use + high-frequency crons) OR keep cron external (Cloud Scheduler / GitHub Actions) during early paid transition. |
| **Google Maps JS + Places API v1** | `$200/mo` free monthly credit equivalent *(check current Google Maps Platform pricing tiers)* | Pilot map picking + `10 imports/day/UID` (`place_import_cache` 30-day coords cache) | Uncached `autocomplete` / `geocoding` bursts at high shopper traffic | Enforce HTTP-referrer key restriction + daily budget cap; keep OSM Nominatim fallback active. |

> **Important Hosting Note:** Firestore region is **not** pinned in repo files (`firebase.json`, `admin.ts`, `client.ts`). Verify in Firebase Console that the production database is in **`asia-south1` (Mumbai)** for lowest latency to Karnataka.

---

## 2. Verified Multi-Town Architecture Readiness

### What Is ALREADY Multi-Town Ready
- `cities/{cityId}` collection stores per-town `systemDeliveryFee`, `autoCancelMinutes`, `pincodes`, and `isActive`.
- `stores`, `store_items`, `store_bundles`, `seller_banners`, `orders`, `ledger_entries`, and `seller_leads` all carry a `cityId` field.
- Composite indexes in `firestore.indexes.json` already scope queries by `cityId` (`store_items`, `orders`, `stores`, `seller_leads`).
- `city_catalog_summaries/{cityId}` and `getCachedCityCatalog(cityId)` partition catalog caching per town.
- `tools/lead-scraper/towns/town.template.json` makes discovering shops in a new town repeatable offline.

### What Blocks Multi-Town Launch Today (Verified Hardcoded Gaps)
1. **91+ hardcoded `"Shiggaon"` / `'shiggaon'` references** across `src/app/[locale]/` and `src/components/` (`HomeStorefrontClient.tsx`, `HyloTrustFooter.tsx`, `PolicySupportView.tsx`, `CustomerReferralCard.tsx`, `VendorPlanAndReferralCard.tsx`, `OfferWizardModal.tsx`, `SellerOnboardingWizard.tsx`, `admin/page.tsx`, SEO metadata, etc.).
2. **Location & Maps hardcoding:**
   - `src/lib/location/delivery-pin.ts`: `SHIGGAON_CENTER = { lat: 14.9916, lng: 75.2912 }`.
   - `src/components/customer/DeliveryMapPickerModal.tsx:534`: appends `, Shiggaon, Karnataka, India`.
   - `src/app/api/v1/partner/import-maps-place/route.ts`: appends `, Shiggaon, Karnataka 581205, India` with 25km circle bias.
3. **Referrals hardcoded to `'shiggaon'`:** `src/lib/platform/referrals.server.ts` writes `cityId: 'shiggaon'` on generated `REF...` coupons.
4. **Sitemap capped to Shiggaon:** `src/app/sitemap.ts` only reads `getCachedCityCatalog('shiggaon')` (max 50 stores + 50 products).
5. **No city-scoped sub-admin permissions:** Sub-admins currently act globally across all cities (and `GET` endpoints lack sub-role checks).
6. **Cron scaling gap:** `cron/subscriptions` queries `limit 200` stores where `searchBoostWeight > 1` (won't cover >200 paid stores or `1.0x` boost plans without cursor pagination).
7. **Unbounded `approvalHistory` array** on `stores/{storeId}` could bloat store docs over years of edits.
8. **Global `admin_trash` deterministic ID** (`${entityType}__${entityId}`) overwrites prior trash history on re-deletion.

---

## 3. Multi-City Permissions & Operational Design (Recommended)

As HyloDirect expands past 2–3 towns, add a **`cityScopes: string[]`** (or `['*']` for HQ `super_admin`) field on `users/{uid}` and Firebase custom claims:

- **HQ Super Admin (`['*']`):** Global settings, plans, master library, cities, super-admin recovery, cross-town KPIs.
- **Town Lead (`store_ops_admin`, `cityScopes: ['haveri']`):** Can only list/approve/suspend stores, settle dues, handle disputes, and export leads for `haveri`.
- **Town Catalog / Moderation (`moderation_admin`):** Scoped to assigned town(s) for SKU approvals and banners.
- **Central Master Library (`catalog_admin`):** Global ownership of `master_items` and `categories` so brand/SKU names stay clean across every town.

---

## 4. Performance, Caching & Data Partitioning Roadmap

- **Near-Term (Inside Firestore Blaze):**
  - Shard `city_catalog_summaries/{cityId}` into `city_catalog_summaries/{cityId}_{vertical}` once a town's bundle nears `500–750 KB`.
  - Add MiniSearch boost weights for `categoryNameKn`, `storeNameEn`, `storeNameKn` (currently omitted, defaulting to `1`).
  - Switch `public/sw.js` from network-only to selective static asset caching (icons, fonts, JS/CSS bundles) for rural 3G/4G speed.
  - Paginate `cron/subscriptions` and `cron/orders` using Firestore cursors (no hardcoded `max 200` cutoff).
  - Verify Firestore **TTL policies** (`expiresAt`, offset `0`) are active on `order_idempotency`, `rate_limits`, `phone_otp_rate_limits`, `phone_verified_tokens` to control storage costs.
  - Align stale cache TTL comments in `src/lib/cache/firestore-cache.server.ts` so ops teams know actual freshness windows (`600s`–`3600s`).
- **Medium-Term (5+ Towns / `> 500` Orders/Day):**
  - Revisit the parked [firestore-to-postgres-redis-migration-plan.md](./firestore-to-postgres-redis-migration-plan.md) for relational reporting (cross-town GMV, GST/commission reconciliation, dues aging), multi-facet server search (Meilisearch/Typesense or Postgres `pg_trgm`), and Redis caching.
  - Move `orders` and `ledger_entries` analytics into BigQuery or read-replica SQL views instead of scanning Firestore collections.

---

## 5. Phased Expansion Milestones

| Milestone | Towns & Target Volume | Engineering Focus | Ops Focus |
| --- | --- | --- | --- |
| **Stage 1: Pilot Proof** | **1 Town (Shiggaon)**<br/>15–30 stores, 30–100 orders/day | Ship Phase 1 security fixes, Dues Settlement API, `CRON_SECRET`, order sweep cron; monitor Firestore reads `< 35K/day`. | Prove repeat weekly orders, `< 10 min` avg store accept time, low auto-cancel rate (`< 10%`), clean dues collection. |
| **Stage 2: Cluster Expansion** | **2–5 Neighboring Towns** (e.g., Haveri district cluster)<br/>75–200 stores, 150–500 orders/day | Complete **multi-town de-hardcoding**, city-scoped sub-admins, paginated crons, shard `city_catalog_summaries`, Vercel Pro, configurable commission %. | Replicate offline `lead-scraper` playbook; 1 local field captain per town; shared master catalogue across towns. |
| **Stage 3: District / State Scale** | **10+ Towns**<br/>500+ stores, 500–3,000+ orders/day | Execute **Postgres + Redis contingency** if bill/reporting triggers hit; payment gateway webhooks; DLT SMS/email channels; real-time rider/runner dispatch (`SYSTEM_DELIVERY`). | Standardized town launch kit, regional ops managers, automated GST/commission payout statements, SLA dashboards. |
