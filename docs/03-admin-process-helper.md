# 03 — Admin Process & Operations Helper Doc

> **Audience:** Super Admin, Store Ops Admins, Approvers, Moderation Admins, Catalog Admins, Marketing Admins, and Settings Admins.  
> **Portal Entry:** `/en/admin` (note: Admin Console UI is currently mostly English; use the verified tab paths below).

---

## 1. Quick Daily & Weekly Operating Rhythm

### Daily Checklist (15–20 min morning + evening)
- [ ] Open **Home** tab → check **Stores Pending** glow badge (new KYC submissions + pending change diffs).
- [ ] Open **Orders** tab → check live `PENDING_ACCEPTANCE` (`Awaiting Acceptance`) queue (identified by `#A01`-style short order numbers), stale orders (auto-sweep runs automatically on load), and any `NO_SHOW_DISPUTED` or `cancellationRequested` flags.
- [ ] Open **More → Support Tickets** → triage `OPEN` / `IN_PROGRESS` customer & seller disputes (`T01`…), reply in-thread, escalate priority, or mark `RESOLVED` / `CLOSED`.
- [ ] Open **Approvals** tab → review **Offer Moderation** (banners, combo bundles, themes) and **Products & SKU Sync**.
- [ ] Open **More → Review Moderation** → approve/reject pending customer reviews.
- [ ] Open **More → Seller Leads** → follow up `new` / `contacted` leads and send claim links.
- [ ] Check **More → Push & Alerts** → scan failed FCM deliveries or high opt-out spikes.

### Weekly Checklist (30–45 min)
- [ ] Open **Home** → filter `7d`, inspect **Orders & Revenue Trend**, export CSV (`hylodirect-overview-7d-{cityId}.csv`) for founder review.
- [ ] Review **More → Plans & Payouts** → confirm referral counts (`maxRewardsPerReferrer: 10`, `minOrderInr: ₹149`) and check any stores approaching **80% of `maxPendingDuesInr` (₹2,000 of ₹2,500)** or auto-paused for dues.
- [ ] Open **More → Smart Campaigns** → review `calendar` (IST timeline) for `EXPIRED`, `EXHAUSTED`, or `OVERLAP` guardrail warnings.
- [ ] Open **More → Trash / Recovery** → restore accidental deletes or purge expired records (after 30-day default retention, `super_admin` only).
- [ ] Open **More → Audit Logs** → spot-check role changes, store suspensions, and `SUPER_ADMIN` recovery events.
- [ ] Check Firebase Console (`Usage & Billing`) daily reads/writes against budget alert thresholds (see [firebase-blaze-ops-checklist.md](./firebase-blaze-ops-checklist.md)).

---

## 2. SOP: Launching a New Town

> **Required Role:** `super_admin` or `settings_admin` (plus developer for hardcoded pilot areas noted below).

1. **Add the Town Record:**
   - Go to **More → Towns & Seeding** (`CitiesManager`).
   - Click **Add New Town/City**. Enter city ID (lowercase slug, e.g., `haveri`), English/Kannada names, allowed pincodes, `systemDeliveryFee` (`0..500` INR), and `autoCancelMinutes` (`5..60` mins, default `20`).
   - Alternatively, update fees/auto-cancel via CLI:
     ```bash
     node scripts/update-cities-fees.mjs --city=<cityId> --fee=25 --auto-cancel=20 --dry-run
     ```
2. **Verify Categories & Master Library:**
   - Categories (`categories`) and Master SKUs (`master_items`) are global across towns. Ensure core kirana/local categories and items are active in **More → Categories & Verticals** and **More → Master Catalogue**.
3. **Configure Fulfillment & Policies:**
   - Go to **More → Platform Settings → Fulfillment** and **Policies** to verify runner/store delivery/self-pickup toggles, default delivery fee, free-delivery minimum cart, and support phone/email.
4. **Optional Offline Lead Discovery:**
   - Duplicate `tools/lead-scraper/towns/town.template.json` → `tools/lead-scraper/towns/<town>.json` with coordinates, pincodes, radius, and bilingual queries.
   - Run `run-scrape.mjs` and `normalize-and-import.mjs --dry-run` before importing to `seller_leads`.
5. **Known Multi-Town Developer Dependency:**
   - Before promoting a second town publicly, have engineering remove hardcoded `shiggaon` defaults in `delivery-pin.ts`, `import-maps-place`, `sitemap.ts`, `metadata.ts`, and `referrals.server.ts` (see [08-scalable-scope.md](./08-scalable-scope.md)).
6. **DO NOT run test seeding in production:** `TestDataSeederBar` and `scripts/seed-*.mjs` are strictly blocked in production environments.

---

## 3. SOP: Approving New Stores & Reviewing Pending Diffs

> **Required Role:** `super_admin`, `store_ops_admin`, or `approver` (`canApproveStores`).

### 3.1 Approving a New Store (`NEEDS_REVIEW`)
1. Go to **Stores** tab (or **Home** alert banner → `?tab=stores&filter=NEEDS_REVIEW`).
2. Open the store card and verify:
   - Owner phone verified (`OTP`), valid Indian mobile format.
   - Tax identity: GSTIN (15-char checksum + provider status) or PAN (10-char) + non-GST eligibility check.
   - Store name (`EN`/`KN`), address, landmark, Google Maps pin accuracy, and delivery pincodes.
   - Payout UPI ID looks valid (e.g., `name@bank`).
   - Catalogue count meets `minProductsBeforeSubmission` (default **10 SKUs**). Use **Inspect Catalogue** to preview prices and images.
3. Choose action:
   - **Mark Under Review (`UNDER_REVIEW`)** — while awaiting callback/verification.
   - **Request Changes (`REQUEST_CHANGES`)** — include clear instructions (e.g., missing Kannada name, blurry logo, wrong UPI ID).
   - **Approve (`APPROVE`)** — sets store live, auto-approves up to 50 pending/draft `store_items` (unless unchecked), updates `seller_onboarding` to `VERIFIED`, sends seller notification, and triggers `STORE_APPROVED` referral credit (first approval only).
   - **Reject (`REJECT`)** — only for duplicate, fraudulent, or ineligible businesses.

### 3.2 Reviewing Pending Change Diffs (`CHANGES_REQUESTED`)
When an **already-approved** store edits its name, phone, UPI ID, hours, address, fees, logo, cover banner, or theme, HyloDirect stages those edits in `pendingChanges` so the live storefront stays safe.

1. Filter **Stores** by `CHANGES_REQUESTED`.
2. Inspect the side-by-side **Current vs. Requested** diff table (including thumbnail previews for logo/banner changes).
3. Double-check sensitive changes:
   - **Payout UPI ID / Bank Details:** Call the owner on their **registered** phone to confirm before approving!
   - **Phone / Address / Pin:** Confirm delivery area still matches town pincodes.
4. Click **Approve** to merge `pendingChanges` into the live store (bumps `storeVersion` and clears caches), OR **Request Changes / Reject** with an `adminNote` (the live store stays **APPROVED & online** with its previous values).

> [!TIP]
> If two admins review the same store at once, the backend returns HTTP `409 CONFLICT_STORE_ALREADY_UPDATED`. Refresh the page before retrying.

---

## 4. SOP: Moderating SKUs, Master Library & Phase 4 Content

> **Required Roles:** `moderation_admin` / `approver` (`canModerateProducts`) for queues; `catalog_admin` / `content_editor` (`canManageMasterCatalog`) for Master Library & Categories.

### 4.1 SKU Sync Queue (`Approvals → Products & SKU Sync`)
1. Check fuzzy match suggestions for each seller-submitted custom SKU (`seller_sku_submissions`):
   - **Match Existing (`MATCH_EXISTING`):** Links the seller's item to an existing `master_items` record to prevent duplicate search entries and enable cross-store price comparison.
   - **Create New Master SKU:** Only if genuinely new to the town catalogue — ensure clean bilingual `name.{en,kn}`, standardized unit (`kg`, `g`, `L`, `ml`, `pcs`, `pack`), accurate MRP, and clear WebP image.
   - **Request Changes / Reject:** If title contains junk characters, wrong category, duplicate unit, or invalid pricing (`sellingPrice > mrp`).
2. Review bulk seller listing approvals (`APPROVE` / `REJECT` / `REQUEST_CHANGES`).
3. Verify decisions in the **SKU Synchronization Audit Trail**.

### 4.2 Categories (`More → Categories & Verticals`)
- Upload crisp square images (`<= 800×800`, auto-compressed to WebP via Cloudinary).
- **Never** delete a category lightly: soft-delete moves it to Trash and checks linked `master_items` and `store_items`. Prefer disabling or renaming first.

### 4.3 Offer Moderation (`Approvals → Offer Moderation`)
- Inspect seller promotional banners (`seller_banners`), combo bundles (`store_bundles`), and custom store themes (`stores/{id}.theme`).
- Reject misleading discounts, broken links, low-res banners, or unsafe text. Themes automatically enforce WCAG AA `>= 4.5:1` foreground contrast.

- **Master Catalogue (`More → Master Catalogue`):** Uses `10 | 20 | 50` pinned pagination above the bottom dock and portaled `z-[65]` modals (`Add New Master SKU` / `Edit Master SKU`) including optional `barcode` (`6–18` digits) for seller barcode scanning.

### 4.4 Review Moderation (`More → Review Moderation`)
- Approve authentic customer product reviews; reject spam, profanity, or irrelevant comments.
- Note: Reviews are currently moderated without writing to `admin_audit_logs`; note major rejections in your ops log.

---

## 5. SOP: Handling SLA Timeouts, No-Shows & Order Disputes

> **Required Role:** `super_admin`, `store_ops_admin`, or `approver` (`canApproveStores`).

### 5.1 SLA Timeout Behavior
- Default inactivity timeouts (**More → Platform Settings → Business Rules**):
  - `pendingAcceptanceMinutes`: `20` min (uses city `autoCancelMinutes` if set).
  - `acceptedMinutes`, `preparingMinutes`, `readyForPickupMinutes`: `20` min.
  - `outForDeliveryMinutes`: `0` (disabled by default — set e.g. `90–120` only if desired).
  - `deliveredMinutes`: `20` min (auto-completes `DELIVERED` → `COMPLETED` and posts dues).
- **Operational Reality:** Auto-cancellation runs lazily when Customer/Vendor/Admin loads orders or transitions an order. To force a sweep manually during peak hours, call `POST /api/v1/orders/sweep-expired` (sweeps up to 10 expired `PENDING_ACCEPTANCE` orders).

### 5.2 Handling Disputes & `NO_SHOW_DISPUTED`
1. Open **Orders** tab and locate the order ID.
2. Call/WhatsApp **both** store owner and customer before cancelling.
3. Review the seller's `attemptNote` (minimum 3 chars) and check `cancellationRequested` / `cancellationRejectionNote`.
4. To cancel an active order from Admin: use **`CANCEL_AND_RESTORE`** (restores product stock atomically and sets `cancellationCode: 'ADMIN_CANCELLED'`).
   - **Important Known Gap:** `CANCEL_AND_RESTORE` does **NOT** automatically roll back coupon redemption counts on `promotional_offers` / `promotional_offer_redemptions`. If the cancelled order used a limited coupon or personal referral coupon (`REF...`), note the coupon code for manual adjustment/re-issuance.
5. Note on `customer_risk`: 3 no-show incidents within 30 days trigger a **7-day ordering hold** (`403 RISK_HOLD`). Currently, there is **no Admin UI button** to dismiss an erroneous strike (the helper exists in code only) — escalate false-positive holds to engineering.

---

## 6. SOP: Managing Users, Sub-Admins, Deletions & Trash

> **Required Role:** `super_admin` (`canManageUsers` & `canPermanentDeleteTrash`).

### 6.1 Provisioning Sub-Admins (`More → Users & Sub-Admins`)
Follow **least privilege**:
- Store onboarding staff → `store_ops_admin` (approve stores + store-owner promos + restore trash).
- Catalogue team → `catalog_admin` or `content_editor` (master library + restore trash).
- Review/moderation team → `moderation_admin` (products/banners/bundles/reviews).
- Marketing team → `marketing_admin` (customer promos & analytics).
- Approver (dual control) → `approver` (approves stores, products, promos).
- Config owner → `settings_admin` (platform rules, cities, plans, referrals).
- Read-only observer → `analyst` (default fail-closed role).

> [!WARNING]
> **Audit Note:** Read-only `GET` endpoints for Users, Leads, Data, Orders, Stores, and Settings currently check `admin` role without sub-role gating. Assign sub-admin accounts **only** to trusted staff until strict `GET` RBAC is shipped.

### 6.2 Deleting Users & Entities
- **Users:** Deleting a non-admin user in `/api/v1/admin/data` is a **hard delete**. Confirm no open orders exist first.
- **Categories / Master SKUs / Stores / Offers:** Always go through **soft-delete** → **More → Trash / Recovery**.
- **Restoring from Trash:** Choose collision resolution (`rename`, `overwrite`, or `merge` for categories).
- **Permanent Delete:** Restricted to `super_admin`. Requires typing the exact entity name (single) or `DELETE` (bulk, max 50).

### 6.3 Super Admin Continuity & Recovery
- Open **More → Users & Sub-Admins → Admin Recovery Panel**.
- Verify both env flags (`Env Recovery Email`, `Bootstrap UID`) are green in Production.
- Configure a verified secondary recovery email and keep break-glass access documented offline (never in chat/repo).
- To hand off ownership: use **Transfer Super Admin** (can promote co-super-admin or demote self to `store_ops_admin` / `analyst`).

---

## 7. SOP: Configuring Plans, Coupons & Growth Rules

### 7.1 Subscription Plans (`More → Plans & Payouts`)
- Keep **exactly one** active plan marked `isDefault: true` (default: `starter`, ₹0, 50 SKUs, `1.0x` boost).
- Paid plans (`growth`: ₹399, 30 days, 350 SKUs, `2.0x` boost; `power`: ₹599, 30 days, 1000 SKUs, `3.0x` boost) have a hardcoded **3-day grace period** after expiry.
- **Activating a Paid Plan for a Seller (Manual Pilot Flow):**
  1. Collect UPI payment from the store owner and verify UTR / bank receipt.
  2. Activate directly as Admin via `POST /api/v1/subscriptions/activate` with `{ storeId, planId, paymentReference }` (since there is no self-serve payment gateway or Admin payment-verification UI yet).
  3. **Tip:** Wait until near expiry to renew — early renewal currently resets `startsAt = now` instead of stacking remaining days.

### 7.2 Smart Campaigns & Coupons (`More → Smart Campaigns`)
1. Open the **6-Step Offer Wizard** (or clone a preset: `WELCOME50`, `SAVE15`, `OPENNOW`, `UTSAV100`).
2. Set bilingual EN/KN titles & descriptions.
3. Configure coupon rules: `flat` / `percent` / `free_delivery`, `minOrderValue`, `maxRedemptions`, `perUserLimit`, `newUserOnly`, optional `storeCategoryIds` / `pincodes`.
   - *Note:* Combo bundles (`store_bundles`) are **automatically excluded** from coupon discounts to prevent double discounting.
4. Check guardrail warnings (`OVERLAP`, `EXHAUSTED`, `EXPIRED`, `DUPLICATE`).
5. Submit for **Approver** review (dual control recommended for high-discount campaigns).

### 7.3 Referral Rules (`More → Plans & Payouts`)
- Defaults: ₹25 customer coupon (`minOrderInr: ₹149`, single-use, valid 60 days), ₹50 store dues credit + 7-day plan extension, cap 10 rewards per referrer.
- Verify anti-fraud flags if a referrer complains about missing rewards (`SELF_REFERRAL_BLOCKED`, `CAP_REACHED`, or order subtotal below `minOrderInr`).

---

## 8. SOP: Monitoring & Settling Store Dues

> **Current Code Status:** **Partial** — automatic dues accrual and auto-pause work; settlement API/UI is **Planned**.

1. **How Dues Accrue:**
   - Every delivered/completed order logs an immutable `ledger_entries` row adding commission (`platform_settings/global.commissionRate`, default **0%**) + platform `deliveryFee` (if `deliveryFeeOwner === 'PLATFORM'`) to `stores/{storeId}.duesBalance`.
   - At **80%** of `maxPendingDuesInr` (default ₹2,000 / ₹2,500), the seller sees an amber warning banner.
   - At **100%** (₹2,500), `isPausedForDues` becomes `true` and the store is hidden from shoppers.
2. **Pilot Workaround for Settlement (Until Settlement API Ships):**
   - Collect the UPI/cash transfer from the store owner and log the UTR, amount, date, and store ID in your ops settlement sheet.
   - **Important:** Using Admin `APPROVE` on a suspended store sets `isPausedForDues: false`, but **does NOT reduce `duesBalance` or write a `ledger_entries` settlement row**. Escalate settled stores to the tech lead to adjust `duesBalance` safely (or wait for the Phase 1 Settlement API in [07-next-steps-feature-roadmap.md](./07-next-steps-feature-roadmap.md)).

---

## 9. Troubleshooting Playbooks & Escalation Checklist

| Symptom | Likely Cause | Immediate Admin Action | Escalate To |
| --- | --- | --- | --- |
| Seller says edits aren't live | Approved store edits are staged in `pendingChanges` | Open **Stores → `CHANGES_REQUESTED`**, review diff, click **Approve** | — |
| Store suddenly invisible to shoppers | `isPausedForDues: true`, `SUSPENDED`, or `manualOverride: closed` | Check **Stores** tab status, `duesBalance`, and ask seller to check header **Open/Closed** toggle | Tech lead if dues settled but still paused |
| Image upload fails with `503` | Cloudinary env vars missing or `sharp` unavailable | Verify `CLOUDINARY_URL` (or key triplet) in Vercel env | Developer / DevOps |
| Orders stuck in `PENDING_ACCEPTANCE` past 20 min | No cron for order sweep; lazy sweep hasn't fired | Open **Orders** tab (triggers sweep) or call `POST /api/v1/orders/sweep-expired` | Developer (Phase 2 cron) |
| Paid plan didn't downgrade after expiry | Still inside 3-day grace, `CRON_SECRET` issue, or plan `searchBoostWeight === 1` | Check `snapshotLimits.graceUntil` & Vercel Cron logs | Developer |
| Customer blocked with `RISK_HOLD` | 3 no-shows in 30 days (`customer_risk`) | Verify dispute legitimacy with seller & customer | Developer (no dismiss UI yet) |
| Admin gets locked out | Lost session / role drift / revoked token | Use `/en/login?recovery=admin` with verified `ADMIN_RECOVERY_EMAIL` / `BOOTSTRAP_ADMIN_UID` (requires fresh login `< 15 min`) | Founder / Firebase Console |
| Outdated prices/stores after update | Multi-layer cache (`unstable_cache` 5–60 min, IndexedDB 3 min) | Trigger `POST /api/v1/cache/revalidate` (or `action: 'recomputeCounters'`) | Developer if stale > 15 min |
