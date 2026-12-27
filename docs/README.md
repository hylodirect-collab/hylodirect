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
- **Top Pre-Launch Gaps Flagged:**
  - **Security launch blockers (`BUG-06`–`BUG-10`):** Seller onboarding client-trusted tax status & `claim-token.server.ts` hardcoded dev secret fallback, `auth/set-role` silent `super_admin` assignment, `cron/subscriptions` fail-open when `CRON_SECRET` is unset, transactional coupon/OTP fixes, and sub-admin `GET` RBAC/CSV injection/rate limits.
  - **Deploy & Infra (`US-15`, `BUG-02`, `CR-10`, `CR-12`):** Prod `firestore.rules` + `31` indexes deploy & Rules emulator run, Vercel prod env vars (`CRON_SECRET`, `LEAD_CLAIM_SECRET`, `TAX_HASH_PEPPER`, `HYLODIRECT_UPI_*`, Cloudinary, Maps), Firestore TTL policies, missing `sharp` declaration in `package.json` (plus unused `leaflet` and `manifest.json` `start_url` `/` vs `/en/`).
  - **Catalog & Device QA (`US-16`, `CR-02`, `CR-03`):** `3` active placeholder images remaining & `0/325` Cloudinary-ready (`scripts/reports/missing-images-phase2.json`); `14` T-1 real-device smoke tests (Android camera/UPI intent, dark-mode contrast fixes `BUG-04`/`BUG-05`, terminal-order payment card hide `BUG-03`, FCM push).

---

## Key Audit Highlights (Read Before Launch)

Before taking real Shiggaon orders live, review shipped capabilities vs. remaining pre-launch gaps:

1. **Shipped in 2026-12 (Pending Rules/Index Deploy & Device QA):** Run 1 (`orders.paymentVerification` `UNPAID → MARKED_PAID → VERIFIED`, server-only UPI config `HYLODIRECT_UPI_ID`/`HYLODIRECT_UPI_NAME`, atomic `ACCEPTED` referral offset & pre-`COMPLETED` refund), **Direct UPI + Merchant QR Fallback** (clean `tn=Order <shortOrderNumber>` / last-6 fallback, optional `stores.upiQrImageUrl` via signed Cloudinary `/api/v1/media/upload`, Buyer `"Other ways to pay"` Copy/QR/Save QR card preserving `paymentStatus` & `paymentVerification`, hidden on terminal/verified orders per `84a81b3`), **Real-Time Distance ETA** (`aa932ae`), **Light-Mode Default & Dark-Mode Contrast Audit** (`b5bc342`, `bc07ba5`, `9b22dfb`), Run 2 (`seller_payments` + `seller_payment_utrs` 12-digit UTR proof, `/api/v1/vendor/payments`, Admin `Pending Payments` queue `/api/v1/admin/payments` with dynamic `maxPendingDuesInr`), Online Price Comparison (`GET /api/compare-price`), Seller Barcode Scanner (`BarcodeScannerModal`), Master Library Remediation (Phase 1+2), Multi-Town Ranking Engine (Slices A–C), and **Firestore Rules Hardening** (`stores/{storeId}` `duesBalance` privacy, `tickets/{ticketId}` ownership/field validation, `seller_payments`/`seller_payment_utrs`/`admin_audit_logs` locks — pending `firebase deploy --only firestore:rules,firestore:indexes` + Rules emulator verification).
2. **Remaining high-priority security fixes** (onboarding client-trusted tax status, unverified lead claim bypass, `set-role` silent `super_admin` escalation, hardcoded fallback secret in `claim-token.server.ts`, OTP fallback on stale drafts, live store edit bypass via onboarding POST). Details in [02-developer-documentation.md](./02-developer-documentation.md) and [07-next-steps-feature-roadmap.md](./07-next-steps-feature-roadmap.md).
3. **No scheduled order-timeout cron:** `vercel.json` only schedules `/api/v1/cron/subscriptions` daily at `02:00 UTC`. Stale order auto-cancel runs lazily on API reads/transitions.
4. **`CRON_SECRET` fail-open:** `/api/v1/cron/subscriptions` skips bearer-token verification if `CRON_SECRET` is unset.
5. **Remaining `shiggaon` defaults** outside the Multi-Town Ranking Engine (`ranking_config/global/towns/{cityId}`) across UI occurrences, Places search bias, sitemap, SEO metadata, and referral coupons (`cityId: 'shiggaon'`).
6. **Direct dependency gap:** `sharp` is imported in `/api/v1/media/upload` and `scripts/manage-product-images.mjs` without being listed in `package.json`; conversely, `leaflet` is in `package.json` with zero imports in `src/`.
7. **Admin Portal i18n:** Customer and Seller portals have extensive bilingual `EN | ಕನ್ನಡ` support, while the Admin Portal UI is predominantly English despite exposing the language switcher.
