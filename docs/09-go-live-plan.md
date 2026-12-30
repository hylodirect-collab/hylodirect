# 09 — Shiggaon Pilot Go-Live Plan & Launch Checklist

> **Target:** Safe, verified pilot launch of HyloDirect in **Shiggaon (`581205`)** with founding local stores.  
> **Rule:** Do **not** announce publicly until **all T-7 Blockers** and **all T-1 Smoke Tests** pass.

---

## 1. Roles & Ownership Key

| Code | Owner | Responsibilities |
| --- | --- | --- |
| **DEV** | Tech Lead / Developer | Env vars, deploys, rules/indexes/TTL, security patches, cron/monitoring. |
| **OPS** | Admin / Operations Lead | Store approvals, master SKU QA, coupon setup, order war-room, dues ledger. |
| **FLD** | Field / Onboarding Lead | Shop visits, GST/PAN/UPI collection, photos, counter QR placement. |
| **MKT** | Marketing / Founder | WhatsApp Status, Instagram Reels, seller spotlights, referral push. |

---

## 2. `T-14` to `T-8` — Infrastructure, Security & Readiness

> **Backend Hosting:** HyloDirect runs on **Firebase Blaze** while enforcing strict bounded Firestore reads (`limit(20)` + `startAfter`, `adminDb.getAll` batching) and zero unnecessary Cloud Functions.

- [ ] **(DEV)** Complete remaining **Phase 1 Security Blockers** from [07-next-steps-feature-roadmap.md](./07-next-steps-feature-roadmap.md):
  - Onboarding server-side tax verification check, HMAC lead claim check, OTP draft bypass fix, live-store `pendingChanges` protection.
  - `set-role` silent `super_admin` escalation fix & phone overwrite protection.
  - `claim-token.server.ts` prod secret enforcement & `cron/subscriptions` fail-closed `CRON_SECRET`.
  - `orders/create` transactional coupon validation & `crypto.randomInt` pickup OTP.
  - `admin/orders` `CANCEL_AND_RESTORE` coupon rollback & `admin/offers` `DELETE` public projection cleanup.
  - Add `sharp` explicitly to `package.json`; align `public/manifest.json` `start_url` with `src/app/manifest.ts`.
- [ ] **(DEV)** Verify **Vercel Production Environment Variables** (no test/dev values; never expose payment/price keys via `NEXT_PUBLIC_*`):
  - `NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_FIREBASE_VAPID_KEY`, `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY`, `NEXT_PUBLIC_SITE_URL`.
  - `FIREBASE_SERVICE_ACCOUNT_JSON` (or triplet).
  - `CLOUDINARY_URL` (or `CLOUDINARY_CLOUD_NAME` / `API_KEY` / `API_SECRET`).
  - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (HTTP-referrer restricted) + `GOOGLE_MAPS_SERVER_API_KEY` (Places/Geocoding restricted).
  - Business UPI (server-only fallback for Seller Dues/Plan proof & checkout): `HYLODIRECT_UPI_ID`, `HYLODIRECT_UPI_NAME` (alongside `platform_settings/global.payments`).
  - Optional Online Price Comparison live feed: `PRICE_API_KEY` (server-only; falls back to zero-cost Amazon/Flipkart/Meesho search links when unset).
  - Unique random 32+ byte secrets: `CRON_SECRET`, `LEAD_CLAIM_SECRET`, `OBSERVABILITY_SALT`, `TAX_HASH_PEPPER`.
  - Break-glass: `ADMIN_RECOVERY_EMAIL` + `BOOTSTRAP_ADMIN_UID`.
- [ ] **(DEV)** Verify DNS / SSL custom domain in Vercel + add production domain to **Firebase Auth → Authorized domains** and **reCAPTCHA Enterprise** allowed domains.
- [ ] **(DEV)** Verify Firestore DB region in Firebase Console (expected `asia-south1`), deploy hardened `firestore.rules` (`stores/{storeId}` `duesBalance` privacy, `tickets/{ticketId}` ownership/field validation, `seller_payments`/`seller_payment_utrs`/`admin_audit_logs` locks) & all `31` `firestore.indexes.json` indexes (incl. `seller_payments`), and verify via Rules emulator:
  ```bash
  firebase deploy --only firestore:rules,firestore:indexes --project hylodirect-ea078
  ```
- [ ] **(DEV)** Configure Firestore **TTL Policies** (`expiresAt`, offset `0`) on: `order_idempotency`, `rate_limits`, `phone_otp_rate_limits`, `phone_verified_tokens` (note `priceCache` uses 72h application TTL).
- [ ] **(DEV)** Set **Google Cloud Billing Alerts** (50%, 80%, 100%) + **Vercel Spend Management Alerts**.
- [ ] **(DEV)** Verify `npx tsc --noEmit && npm run lint && npm run build` pass cleanly on release branch.
- [ ] **(DEV)** Run `node scripts/make-admin.mjs <founder-email>` for primary `super_admin` and configure secondary recovery email in **Admin Recovery Panel**.
- [ ] **(OPS)** Verify NO test data (`isTestData: true`) exists in production Firestore!
- [ ] **(OPS)** Confirm `platform_settings` & `cities/shiggaon` (+ `ranking_config/global`):
  - `autoCancelMinutes: 20`, `systemDeliveryFee`, `platformFeeInr: 0`, `minProductsBeforeSubmission: 10`, `maxPendingDuesInr: 2500` (read dynamically from `platform_settings.storeSuspensionRules.maxPendingDuesInr`).
  - Support phone/email and policy pages (`/about`, `/help`, `/privacy`, `/refunds`, `/terms`).
  - Plans: `starter` (`isDefault: true`, ₹0, 50 SKUs), `growth` (₹399, 30d, 350 SKUs), & `power` (₹599, 30d, 1000 SKUs).
  - Referral rules: ₹25 customer coupon, ₹50 store dues credit + 7d extension, min order ₹149, max 10 rewards.

---

## 3. `T-7` to `T-2` — Store Onboarding Kit & Founding Sellers

### Founding Store Onboarding Kit (Field Lead Checklist per Shop)
- [ ] Shop owner's smartphone ready with Google Sign-In + SMS OTP reception.
- [ ] Tax doc ready: 15-char GSTIN **or** 10-char PAN (non-GST eligible shop).
- [ ] Verified payout **UPI ID** (`name@bank`) tested with ₹1 if unsure.
- [ ] Crisp daylight **Store Logo** & **Cover Banner** (square/landscape, no blur).
- [ ] Store **GPS Pin** dropped accurately outside shop gate + clear landmark.
- [ ] Confirmed **Weekly Hours** (`Mon–Sat`, `Sun`) + Delivery Fee / Free Delivery threshold / Pickup Prep Time.
- [ ] Minimum **10–25 live products** added via **Master Catalogue** (with real MRP, selling price & stock qty) + optional 1–2 **Combo Bundles**.
- [ ] Shopkeeper trained (5-minute walkthrough using [04-seller-helper-guide.md](./04-seller-helper-guide.md)):
  - `Open / Closed` header toggle
  - Accepting orders in `< 20 min`
  - Verifying **4-digit Pickup OTP**
  - Viewing **Platform Dues** bar & referral share link
- [ ] Counter **QR standee / sticker** placed linking to `/kn/store/<storeId>` (or `/en/store/<storeId>`).

### Milestone Check
- [ ] **(FLD / OPS)** Target **8–15 founding stores** approved across key verticals (Kirana, Dairy/Bakery, Hotels/Tiffins, Farm Fresh, Pharmacy).
- [ ] **(OPS)** Recompute catalog summaries after onboarding: `POST /api/v1/cache/revalidate` with `{ "action": "recomputeCounters", "cityId": "shiggaon" }`.
- [ ] **(MKT)** Start pre-launch teaser posts from [06-social-media-branding-plan.md](./06-social-media-branding-plan.md).

---

## 4. `T-1` — Mandatory Smoke-Test Order Matrix (Staging or Controlled Test Store)

Run every scenario end-to-end on a real mobile phone (slow 4G tested too) and tick PASS:

| # | Scenario | Steps Verified | Status |
| --- | --- | --- | --- |
| 1 | **Bilingual Toggle** | Switch `EN ↔ ಕನ್ನಡ` on Home, Stores, Categories, Cart, Orders, Account; reload & verify `NEXT_LOCALE` sticks. | [ ] |
| 2 | **Store Delivery Order** | Add variant item → Step 1 live stock → Step 2 map pin + separate recipient → Step 3 *"Pay After Store Accepts"* → Accept → Out for Delivery → Delivered → Confirm Received. | [ ] |
| 3 | **Self-Pickup + 4-Digit OTP** | Place `SELF_PICKUP` order (`₹0` fee) → Accept → Mark Ready → enter wrong OTP (blocked) → enter real 4-digit OTP → Completed (`pickupCode` cleared). | [ ] |
| 4 | **One-Time Phone OTP** | Verify fresh customer phone OTP in Step 2; confirm next order does **not** re-prompt. | [ ] |
| 5 | **Coupon + Bundle Exclusion** | Apply active coupon (e.g., `WELCOME50`) on regular item (discount works); confirm combo bundle is excluded; test `Cancel` rolls coupon count back. | [ ] |
| 6 | **20-Min Auto-Cancel** | Place order with short test SLA (or adjust `acceptDeadlineAt` on staging) → wait → run sweep / reload Orders → `AUTO_CANCELLED` (`SLA_TIMEOUT`), stock & coupon restored. | [ ] |
| 7 | **Seller Nudge & Cancel Req** | Tap `Nudge Seller` (check 5-min cooldown `429`) → post-accept `Request Cancellation` → Seller `Accept` / `Decline`. | [ ] |
| 8 | **Dues Ledger & Auto-Pause** | Confirm `DELIVERED`/`COMPLETED` appends `ledger_entries` (`commissionRate` default `0%` = ₹0 commission + any platform delivery fee) and updates `duesBalance`; hitting `getPlatformSettings().storeSuspensionRules.maxPendingDuesInr` pauses store. | [ ] |
| 9 | **Plan Expiry & Shelf Cap** | Hit `maxItems` cap on Starter (blocked); verify paid plan activation + `graceUntil = expiresAt + 3d`; trigger `GET /api/v1/cron/subscriptions` with `CRON_SECRET` (`401` without secret!). | [ ] |
| 10 | **Store Change Diff & Preview** | Edit live approved store (e.g., tagline/hours) → confirm staged in `pendingChanges` while live store unchanged → check `/store/[id]?preview=1` blocks ordering → Admin approves diff → live updated. | [ ] |
| 11 | **Referral Attribution & Wallet Offset** | Share `HYL...` link → new user places qualifying order `>= ₹149` → Confirm Received unlocks reward; test redeeming `referralCreditUsed` settles once at `ACCEPTED` (blocks concurrent double-spend) and refunds on `CANCELLED`/`REJECTED`/`AUTO_CANCELLED` before `COMPLETED`. | [ ] |
| 12 | **Order Payment Verification (Run 1)** | Accept order → verify validated UPI link (`am` + `tn=<orderId>`); Buyer sets `MARKED_PAID` (+ optional 4-digit `utrLast4`; customer trying `VERIFIED` returns `403`); Store Owner/Admin confirms `VERIFIED` via `BrandedConfirmModal`; `CASH` only when `allowCashOnPickup` on self-pickup. | [ ] |
| 13 | **Seller Dues/Plan UTR & Admin Queue (Run 2)** | Seller opens `Pay HyloDirect via UPI` (`tn=DUES-<storeId>`/`PLAN-<storeId>`), uploads 12-digit UTR (+ Cloudinary `/api/v1/media/upload` screenshot); confirm `400 INVALID_UTR`, `409 DUPLICATE_UTR`, `429` >5/hr; non-admin `403`; Admin approves (`BrandedConfirmModal`) → atomic `ledger_entries` credit + auto-unpause `< maxPendingDuesInr` or plan expiry extension. | [ ] |
| 14 | **Price Compare, Barcode & Cloudinary Push** | Open PDP `ComparePriceTrigger` → `GET /api/compare-price` (`priceCache` 72h TTL); scan SKU via `BarcodeScannerModal` → `GET /api/v1/vendor/barcode`; upload photo (Cloudinary WebP URL) & verify FCM push. | [ ] |

---

## 5. `T+0` — Launch Day War-Room Metrics

Keep **Admin Home**, **Admin Orders**, **Firebase Usage**, and **Vercel Logs** open during peak hours (`08:00–12:00` and `17:00–21:00 IST`).

| Metric | Healthy Target | Yellow Alert | Red Action Trigger |
| --- | --- | --- | --- |
| Order Acceptance Rate | `>= 85%` | `70%–84%` | `< 70%` → call slow stores immediately |
| Median Accept Time | `< 8 min` | `8–15 min` | `> 15 min` → pause non-responsive store |
| `AUTO_CANCELLED` Rate | `< 10%` | `10%–20%` | `> 20%` → verify seller push alerts & phone calls |
| Checkout / API `5xx` Errors | `0%` | `> 0.5%` | `> 1%` → inspect Vercel logs / trigger rollback |
| Daily Firestore Reads | `< 20K/day` | `25K–35K/day` | `> 35K/day` → audit uncached queries / cache bust |
| Auth / OTP Failures | `< 5%` | `5%–15%` | `> 15%` → check Firebase Authorized Domains / App Check |
| Media Upload Failures | `0%` | `> 2%` | Any `503` → check Cloudinary env vars |

---

## 6. Pre-Launch Backup, PITR & Rollback Runbook (`CR-23` — Pending Console Action)

> **Status (`2026-12-28`):** Runbook documented; **manual Firebase Console toggle required by owner before Feb 10, 2027 launch.**

### A. Automated Firestore Backup & PITR (`hylodirect-ea078`)
1. **Enable 7-day Point-in-Time Recovery (PITR)** (recommended baseline):
   - **Console:** Firebase Console → **Firestore Database → Backups / Disaster Recovery** → toggle **Point-in-time recovery (PITR)** ON (`7-day` retention, `asia-south1`).
   - **CLI (optional):**
     ```bash
     gcloud firestore databases update --database='(default)' --enable-pitr --project=hylodirect-ea078
     ```
2. **Optional Daily/Weekly Managed Export to GCS (`asia-south1`):**
   - Create a versioned Cloud Storage bucket in `asia-south1` (same region as Firestore to avoid egress charges), e.g., `gs://hylodirect-ea078-backups`.
   - Schedule a Cloud Scheduler / Console **Scheduled Backups** job (daily, 14–30 day retention) or run an on-demand snapshot before major migrations:
     ```bash
     gcloud firestore export gs://hylodirect-ea078-backups/manual-$(Get-Date -Format yyyy-MM-dd) --project=hylodirect-ea078
     ```
   - **Blaze Cost Estimate:** PITR stores incremental version history (~₹25–₹120/mo at early pilot DB size < 1 GiB); weekly/daily exports on small pilot datasets typically stay under ₹50–₹150/mo. Verify exact pricing on the Blaze billing dashboard.
   - **Restore Drill:** Before launch, restore one snapshot into a separate test database (never overwrite `(default)` without explicit incident approval).

### B. Incident & Rollback Checklist
1. **Bad Code Deployment (Vercel Instant Rollback):** Vercel Dashboard → **Deployments** → select previous verified green deployment → **Promote to Production** (instant rollback).
2. **Firestore Security Rules Rollback:**
   - **Console:** Firebase Console → **Firestore Database → Rules** → open **History** sidebar → select previous known-good release → **Restore / Publish**.
   - **CLI:** Check out previous verified commit's `firestore.rules` and run:
     ```bash
     npx -y firebase-tools@latest deploy --only firestore:rules --project hylodirect-ea078 --non-interactive
     ```
3. **Bad Config Change:** Open **Admin → Platform Settings → Audit Log**, identify prior value, revert and save (bumps `public_config_meta.version`).
4. **Runaway Promo / Coupon Abuse:** Open **Admin → Smart Campaigns** → **Pause** affected offer immediately (removes from live use).
5. **Rogue / Broken Store:** Open **Admin → Stores** → **Suspend** (sets `isActive: false`, revokes owner sessions).
6. **Stale Data / Cache Glitch:** Call `POST /api/v1/cache/revalidate` (or `action: 'recomputeCounters'`) as Admin.
7. **Emergency Admin Lockout:** Use `/en/login?recovery=admin` with verified `ADMIN_RECOVERY_EMAIL` / `BOOTSTRAP_ADMIN_UID`.
8. **Database Safety:** Never run `wipe` or `seed` scripts in production; Firestore edits are audited across `admin_audit_logs`, `store_audit_logs`, and `admin_role_audit_logs`.

---

## 7. `T+1` to `T+30` — Post-Launch Review Cadence

- **`T+1` (Next Morning, 30 min):** Review every Day-1 order, call first 5 customers and all active shopkeepers, fix urgent friction items (wrong prices, missing SKUs, closed-hours confusion).
- **`T+3` (72-Hour Check):** Verify `GET /api/v1/cron/subscriptions` runs cleanly with `CRON_SECRET`; audit Firestore 72h reads/writes vs. budget; check first `ledger_entries` math manually.
- **`T+7` (Week 1 Retro):** Export `7d` overview CSV; measure **repeat orders**, **Self-Pickup vs. Delivery split**, **voice search usage**, **referral shares**, and top 10 searched-but-missing items (add to `master_items`).
- **`T+14` (Week 2 Ops Check):** Review `Admin → Pending Payments` queue & first batch of settled store dues; verify whether any store crossed 80% (`₹2,000`); publish 2–3 real **Seller Spotlight** posts; prioritize Phase 2 items (scheduled 5-min order sweep cron, commission rate setting).
- **`T+30` (Pilot Graduation Gate):** Decide go/no-go for **Town #2** based on:
  - `>= 15` consistently active stores (`>= 90%` honoring hours)
  - `>= 85%` order completion rate & `< 10%` auto-cancel rate
  - Positive repeat shopper behavior & clean dues reconciliation
  - Daily Firestore reads & Vercel/Cloudinary spend comfortably within budget.
