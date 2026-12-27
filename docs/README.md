# HyloDirect Documentation Suite

> **Audit Basis:** Verified against the HyloDirect repository (synced **2026-12** on **Firebase Blaze** with strict bounded reads and zero unnecessary Cloud Functions — `Next.js 16.5.1`, `React 19.3.1`, `Tailwind CSS v4`, `Firebase Auth + Firestore + FCM`, `next-intl` EN/KN, Cloudinary WebP uploads + `f_auto,q_auto`, Google Maps JS + Places API v1). Every route, Firestore collection, field name, default, and status below is verified against source code. Items not yet built or only partially implemented are explicitly tagged as **Partial**, **Stubbed**, **Legacy**, or **Planned**.

---

## Documentation Index

| # | Document | Audience | Summary |
| --- | --- | --- | --- |
| 01 | [Admin Product Document (Features & Flow Diagrams)](./01-admin-product-spec.md) | Founders, Product, Ops | Executive overview, bilingual architecture, full Admin Portal feature breakdown (pinned `10/20/50` paginator, `Pending Payments` queue, Support Tickets, Master Catalogue remediation & barcode), and 6 Mermaid lifecycle diagrams (Orders + `paymentVerification`, Store Approval/Diffs, Plans & Grace Period, Atomic Dues & Settlement, Referral Offset & Attribution, Tickets). |
| 02 | [Developer & Architecture Guide](./02-developer-documentation.md) | Engineers | Tech stack (Firebase Blaze, `qrcode`), repo structure, env var registry (`HYLODIRECT_UPI_*`, `PRICE_API_KEY`), route & API map (`compare-price`, `vendor/barcode`, `vendor/payments`, `admin/payments`, `customer/personalization`), clean `tn=` UPI memo (`Order <shortOrderNumber>`), optional `stores.upiQrImageUrl` (signed Cloudinary `/api/v1/media/upload`), ranking engine (Slices A–C), hardened rules/`31` indexes, and gotchas. |
| 03 | [Admin Process & Operations Helper Doc](./03-admin-process-helper.md) | Super Admin, Sub-Admins, Ops | Daily/weekly SOPs for launching a town, approving stores & reviewing change diffs, SKU/catalogue moderation (`barcode`), SLA & dispute handling, Support Tickets triage, user/role/trash management, plans/coupons/referrals, dues monitoring, and escalation playbooks. |
| 04 | [Seller (Store Partner) Helper Doc](./04-seller-helper-guide.md) | Local Shop Owners (Shiggaon) | Plain-language onboarding and daily operations guide: Hero logo & Store Timings tile, Open/Closed toggle, optional Shop UPI QR upload (`PhonePe / GPay / Paytm Business`) in Onboarding & Profile & Theme, fixed 4-button Inventory bar + Barcode Scanner + `My Shelf` Edit modal, `#A01` packing checklist orders + WhatsApp `wa.me` + `HyloActionLoader`, Support Tickets, dues/limits, plans, preview mode, and FAQs. |
| 05 | [Customer Helper Doc](./05-customer-helper-guide.md) | Shoppers | Friendly shopper guide: browsing/searching, `EN | ಕನ್ನಡ` switching, variants, live PDP cart stepper & online price comparison, `#EEF4FF` Checkout Step 3, Delivery vs. Self-Pickup, `#A01` orders, **`Pay via UPI App`** + **"Other ways to pay"** fallback (Copy UPI ID, Copy Amount, merchant/dynamic QR + **Save QR**), `"I've Paid"` confirmation, 1–5 star order rating, `Raise Concern` support tickets, workspace Back nav, and referrals. |
| 06 | [Social Media & Local Branding Plan](./06-social-media-branding-plan.md) | Marketing, Founders, Designers | Slide-ready positioning (Navy `#1E3A8A`, Gold `#F59E0B`, Emerald `#10B981`), Instagram / WhatsApp Status / Reels content calendar, bilingual `EN | ಕನ್ನಡ` caption formulas, carousel outlines, WhatsApp referral hooks, and visual rules. |
| 07 | [Step-by-Step New Features Implementation Plan](./07-next-steps-feature-roadmap.md) | Engineering, Product | Phased roadmap (Phase 1 Launch Blockers & Security Fixes → Phase 2 Growth & Retention → Phase 3 Automation, Multi-Town & Scale) grounded directly in verified codebase gaps, with exact files/collections, effort (`S`/`M`/`L`), dependencies, and acceptance criteria. |
| 08 | [Scalability & Multi-Town Expansion Scope](./08-scalable-scope.md) | Founders, Tech Lead | Honest zero-cost/low-cost scaling audit across Spark → Blaze / Cloudinary / Vercel Hobby, exact upgrade triggers, multi-town code readiness (hardcoded `shiggaon` audit), sub-admin scoping, caching, indexing, and `1 → 5 → district/state` milestones. |
| 09 | [Shiggaon Pilot Go-Live Plan & Launch Checklist](./09-go-live-plan.md) | Launch Team | `T-14` to `T+30` pilot runbook with owners and checkboxes: env/DNS verification, rules/indexes/TTL check, smoke-test order matrix, store onboarding kit, day-one war-room metrics, rollback plan, and review cadence. |

---

## Companion Engineering Docs Already in `/docs`

These historical/engineering reports remain untouched alongside this suite:

- [APP_LAUNCH_ANIMATION_REPORT.md](./APP_LAUNCH_ANIMATION_REPORT.md) — Splash / launch animation architecture.
- [firebase-blaze-ops-checklist.md](./firebase-blaze-ops-checklist.md) — Firebase Blaze, Vercel env vars, TTL policies, and billing guardrails.
- [firebase-blaze-phase1-hardening-plan.md](./firebase-blaze-phase1-hardening-plan.md) — Phase 1 Firebase hardening & read-cost reduction plan.
- [FIRESTORE_QUOTA_OPTIMIZATION_REPORT.md](./FIRESTORE_QUOTA_OPTIMIZATION_REPORT.md) — Spark quota optimization metrics and caching audit.
- [firestore-to-postgres-redis-migration-plan.md](./firestore-to-postgres-redis-migration-plan.md) — Parked Phase 2 contingency plan for PostgreSQL + Upstash Redis.
- [RECOVERY_AND_ARCHITECTURE_REPORT.md](./RECOVERY_AND_ARCHITECTURE_REPORT.md) — Category recovery, config sync, and notification notes.
- [STICKY_ACTION_ARCHITECTURE.md](./STICKY_ACTION_ARCHITECTURE.md) — Sticky action bars and z-index layering architecture.
- [TEST_DATA_AND_REALTIME_SCENARIOS.md](./TEST_DATA_AND_REALTIME_SCENARIOS.md) — Non-production seeding & realtime QA scenarios.
- [UX_ENHANCEMENT_REPORT.md](./UX_ENHANCEMENT_REPORT.md) — Mobile-first UX enhancement summary.

---

## Quick Status Legend

Throughout this documentation suite, features are labeled consistently:

- **Implemented** — Verified end-to-end in source code (UI + API + Firestore).
- **Partial** — UI or config/schema exists, but part of the workflow is incomplete, manual, or missing an endpoint.
- **Stubbed / Metadata Only** — Adapter, placeholder, or schema rules exist with no live execution backend.
- **Planned** — Not yet present in source code; tracked in [07-next-steps-feature-roadmap.md](./07-next-steps-feature-roadmap.md).
- **Legacy** — Retained only for backwards compatibility (e.g., `PREPARING` order status, `media_assets` base64 fallback route).

---

## Agile Backlog & Collaborator Tracker

- **Live Sheet:** [HyloDirect Agile Backlog & Tracker](https://docs.google.com/spreadsheets/d/1WmTkqttm4GY10fFbYu1VYNJTpZJWzltc0896GLtHCDk/edit) (`User Stories`, `Change Requests`, `Bugs`, `Summary`, `Working Agreement`).
- **Last Reconciled:** **2026-12-27** against `HEAD` (`9b22dfb`) — **40 tracked items**: `US-01`–`US-16` (16), `CR-01`–`CR-12` (12), `BUG-01`–`BUG-12` (12).
- **Collaborator Columns Added:** `QA Verification Status` (`Pass`, `In QA`, `Fail`, `Needs Retest`, `Not Tested`), `Owner`, `Sprint / Milestone` (`Pre-Launch`, `Pilot Launch`, `Post-Launch`, `Weekly Intake`), `Gap / Blocker`, and `Last Synced` (`YYYY-MM-DD`), all rolled up via dynamic `COUNTA` / `COUNTIF` / `COUNTIFS` formulas on `Summary`.
- **Weekly Proposal Cadence:** Each week after completing assigned tasks, log newly proposed implementations sequentially (`US-XX` / `CR-XX` / `BUG-XX`) with `Status = Backlog / Deferred`, `QA Verification Status = Not Tested`, `Owner = Unassigned`, `Sprint / Milestone = Weekly Intake`, and a `Proposed YYYY-Www` note in `Gap / Blocker` (full triage flow on the Sheet's `Working Agreement` tab). Do not mix unapproved proposals into active task commits; triage weekly before promoting to `In Progress`.
- **Verification Snapshot:** `7` **Verified / Live** (`QA Pass`: `US-01`, `US-03`, `US-04`, `US-07`, `US-08`, `US-09`, `CR-04`), `15` **Done** (merged in repo, awaiting device/manual QA or rules deploy), `3` **In Progress** (`US-15`, `CR-02`, `CR-03`), `15` **Backlog / Deferred** (`2` **Needs Retest**: `CR-02`, `BUG-02`; `31` **Not Tested**).
- **Week 1 Security & Hygiene Update (2026-12-27):** **`BUG-06`–`BUG-10`** and **`CR-10`** core fixes shipped in repo (`claim-token.server.ts` fails closed without `LEAD_CLAIM_SECRET`, `seller/onboarding` ignores client-supplied tax `VERIFIED` & requires signed claim token, `auth/set-role` removes silent `super_admin` default & protects `phoneVerified`, `cron/subscriptions` fails closed with `timingSafeEqual` on `CRON_SECRET`, `orders/create` uses `crypto.randomInt(1000, 10000)` + in-transaction coupon rules, `admin/orders` restores coupons on cancel, `admin/offers` deletes `public_promotional_offers`, sub-admin `GET` RBAC added across `leads`/`orders`/`stores`/`data`/`notifications`/`merchandising`/`moderation`/`phase4`/`referrals`, `admin/leads` neutralizes CSV formula injection, `sharp` declared in `package.json`, unused `leaflet`/`@types/leaflet` removed, `public/manifest.json` `start_url` aligned to `/en/`).
- **Week 2 Production Infra & Catalog Cleanup (2026-12-27 on `hylodirect-ea078`):**
  - **Deployed live (`BUG-02`, `US-08`):** `firebase deploy --only firestore:rules,firestore:indexes --project hylodirect-ea078` succeeded (rules released, all `31` composite indexes deployed; 1 existing remote field override preserved without `--force`).
  - **Seeded live (`US-04`):** `ranking_config/global` and `ranking_config/global/towns/shiggaon` seeded (`version: "1"`, `enabled: true`, weight sum `= 1.0`, server-only via default-deny rules + cached reads).
  - **Catalog dry-runs (`CR-02`, `CR-03`):** Phase 1 dry-run found `32` test `master_items` + `161` test `store_items` still present (`0` barcodes left to backfill; `in-0000101403187` flagged; `2` mislinked test `store_items` held — awaiting Imtiyaz `--apply`). Phase 2 dry-run confirmed **0** remaining patches/duplicates (already applied & idempotent); `3` active placeholder SKUs remain (`haveri-organic-jaggery-powder-500-g`, `hyloharvest-sona-masoori-raw-rice-2-yr-vintage-5-kg`, `loose-masala-jar-200-g`), `0/325` Cloudinary-ready (`remediate-phase2.ts` normalizes existing URLs only; local WebP upload logged to `Weekly Intake` as `CR-14`).
  - **Env var hygiene:** Added missing prod var **names** to `.env.example` (`TAX_HASH_PEPPER`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_SERVER_API_KEY`, `HYLODIRECT_UPI_ID`, `HYLODIRECT_UPI_NAME`, `PRICE_API_KEY`).
  - **Local SKU Image Pipeline (`CR-03`, `US-10` — Phase 1 + Phase 2 Uploader):** Added [pipeline.py](../scripts/catalog-images/pipeline.py) (`fetch` → `studio` → `review`) and [upload.ts](../scripts/catalog-images/upload.ts) (auto-merges `review/approved*.json`, defaults to `--dry-run`, signed Cloudinary `1_hero`/`2_back` `f_auto,q_auto` upload + Firestore `master_items` patch + rollback JSON `scripts/reports/catalog-upload-YYYY-MM-DD.json`). All generated assets are gitignored.
  - **Frontend Performance, PDP Slider & Dark-Mode Regression Pass (`BUG-04`, `BUG-05`, `CR-05`, `US-10`, `BUG-14`–`BUG-16` — 2026-12-27):** Removed `new Image()` + `decode()` main-thread contention in `SmoothImage` (instant `animate-pulse` shimmer + `decoding="async"` + `loading="lazy"`), auto-injected `f_auto,q_auto` on Cloudinary URLs in `resolveProductImage`, unblocked PDP render ahead of secondary recommendations, added zero-dependency swipeable `ProductImageGallery` (`scroll-snap-type: x mandatory`, dots/chevrons/thumbs only when `images.length > 1`, uniform `#F7F7F5` frame), preserved Seller Inventory Master selection across `10/20/50` & Prev/Next (`Map`), switched bulk-add to single batched `POST` (`mode: 'bulk_import'`, propagates `images[]`) without the blurred full-screen overlay, and fixed Cart closed/delivery dark-mode contrast + Checkout Step 3 mobile summary (`!bg-[#EEF4FF]` cascade bug). Confirmed `ThemeModeSwitch` lives in Settings only (`CR-05`).
- **Remaining Pre-Launch Gaps Flagged:**
  - **Deploy & Infra (`US-15`, `BUG-02`, `CR-12`):** Run Rules emulator verification for `BUG-02`; set missing prod env vars in Vercel (`CRON_SECRET`, `HYLODIRECT_UPI_ID`/`HYLODIRECT_UPI_NAME`, `TAX_HASH_PEPPER`, `OBSERVABILITY_SALT`, `GOOGLE_MAPS_SERVER_API_KEY`, `NEXT_PUBLIC_FIREBASE_VAPID_KEY`, `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY`, optional `PRICE_API_KEY`); configure Firestore TTL policies; remove unused `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` from `.env.local`/prod.
  - **Follow-Up Hardening (`Weekly Intake`):** `CR-13` (forward `leadClaimToken` `exp`/`sig` from `SellerOnboardingWizard.tsx`), `CR-14` (batch upload local `/assets/products/*.webp` to Cloudinary + `f_auto,q_auto`), `BUG-13` (remaining `/docs/07` security items), and `US-12` (5-min order SLA cron).
  - **Catalog & Device QA (`CR-02`, `CR-03`, `US-16`):** Execute `remediate-phase1.ts --apply` after reviewing backup JSON; replace `3` placeholder SKUs (`US-10` / Week 5); run `14` T-1 real-device smoke tests.

---

## Key Audit Highlights (Read Before Launch)

Before taking real Shiggaon orders live, review shipped capabilities vs. remaining pre-launch gaps:

1. **Shipped in 2026-12 (Deployed Rules/Indexes & Ranking Seed Live on `hylodirect-ea078`; Pending Device QA & Phase 1 Test Cleanup):** Run 1 (`orders.paymentVerification` `UNPAID → MARKED_PAID → VERIFIED`, server-only UPI config `HYLODIRECT_UPI_ID`/`HYLODIRECT_UPI_NAME`, atomic `ACCEPTED` referral offset & pre-`COMPLETED` refund), **Direct UPI + Merchant QR Fallback** (clean `tn=Order <shortOrderNumber>` / last-6 fallback, optional `stores.upiQrImageUrl` via signed Cloudinary `/api/v1/media/upload`, Buyer `"Other ways to pay"` Copy/QR/Save QR card preserving `paymentStatus` & `paymentVerification`, hidden on terminal/verified orders per `84a81b3`), **Real-Time Distance ETA** (`aa932ae`), **Light-Mode Default & Dark-Mode Contrast Audit** (`b5bc342`, `bc07ba5`, `9b22dfb`), Run 2 (`seller_payments` + `seller_payment_utrs` 12-digit UTR proof, `/api/v1/vendor/payments`, Admin `Pending Payments` queue `/api/v1/admin/payments` with dynamic `maxPendingDuesInr`), Online Price Comparison (`GET /api/compare-price`), Seller Barcode Scanner (`BarcodeScannerModal`), Master Library Remediation (Phase 1+2 scripts; Phase 2 data idempotently applied, Phase 1 `32` master / `161` store test docs awaiting `--apply`), Multi-Town Ranking Engine (Slices A–C + `ranking_config/global` & `towns/shiggaon` seeded live), and **Firestore Rules Hardening** (`stores/{storeId}` `duesBalance` privacy, `tickets/{ticketId}` ownership/field validation, `seller_payments`/`seller_payment_utrs`/`admin_audit_logs` locks — deployed live to `hylodirect-ea078` with `31` indexes; Rules emulator verification still pending).
2. **Remaining high-priority security follow-ups** (live store edit bypass via `onboarding POST` on already-approved stores, OTP fallback on stale drafts, `reconcile-phone` ordering, `TAX_HASH_PEPPER` enforcement, `storefront/banners` & phone rate limits, `logger.server.ts` PII redaction). Core fixes for `BUG-06`–`BUG-10` (`LEAD_CLAIM_SECRET` fail-closed, tax status server-only, `set-role` silent `super_admin` removed & `phoneVerified` protected, `cron/subscriptions` `CRON_SECRET` fail-closed, transactional coupons & `crypto.randomInt` OTP, sub-admin `GET` RBAC & CSV neutralization) are now shipped.
3. **No scheduled order-timeout cron:** `vercel.json` only schedules `/api/v1/cron/subscriptions` daily at `02:00 UTC`. Stale order auto-cancel runs lazily on API reads/transitions.
4. **`CRON_SECRET` fail-closed (`BUG-08` fixed):** `/api/v1/cron/subscriptions` now returns `500` when `CRON_SECRET` is unset and `401` on invalid bearer token (`timingSafeEqual`).
5. **Remaining `shiggaon` defaults** outside the Multi-Town Ranking Engine (`ranking_config/global/towns/{cityId}`) across UI occurrences, Places search bias, sitemap, SEO metadata, and referral coupons (`cityId: 'shiggaon'`).
6. **Dependency hygiene (`CR-10` fixed):** `sharp` (`^0.35.6`) is now declared in `package.json`, unused `leaflet`/`@types/leaflet` removed, and `public/manifest.json` `start_url` aligned to `/en/`.
7. **Admin Portal i18n:** Customer and Seller portals have extensive bilingual `EN | ಕನ್ನಡ` support, while the Admin Portal UI is predominantly English despite exposing the language switcher.
