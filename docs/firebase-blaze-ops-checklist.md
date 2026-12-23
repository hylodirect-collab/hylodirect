# HyloDirect Firebase Blaze & Vercel Operations Checklist

This document covers environment configuration, Firestore rules/indexes/TTL deployment, Cloudinary media migration, billing alerts, and Phase 2 Postgres/Redis revisit triggers.

## 1. Required Environment Variables

Configure these in `.env.local` for local development and in **Vercel → Project Settings → Environment Variables** (`Production` + `Preview`):

### Firebase Client (Public)
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_VAPID_KEY` (required for real browser FCM push token registration)

### Firebase Admin SDK (Server-Only)
Prefer `FIREBASE_SERVICE_ACCOUNT_JSON` (raw or base64 JSON) OR the explicit triplet:
- `FIREBASE_SERVICE_ACCOUNT_JSON` (or `FIREBASE_SERVICE_ACCOUNT_KEY`)
- `FIREBASE_PROJECT_ID`
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY` (newlines normalized automatically for `\n`, `\\n`, and `\r\n`)

### Cloudinary Signed Media Uploads (Server-Only)
- `CLOUDINARY_URL` **or** all three:
  - `CLOUDINARY_CLOUD_NAME`
  - `CLOUDINARY_API_KEY`
  - `CLOUDINARY_API_SECRET`
- **Important:** Do NOT use unsigned upload presets in production. Missing credentials return `503 MEDIA_STORAGE_NOT_CONFIGURED` cleanly without failing `tsc` or `next build`.

### Security, OTP & Observability Secrets (Server-Only)
- `PHONE_OTP_HASH_SECRET` (minimum 32 random chars)
- `LEAD_CLAIM_SECRET` (minimum 32 random chars for HMAC claim links)
- `OBSERVABILITY_SALT` (salted IP hashing for JSON logs & verification audit logs)
- Optional break-glass recovery (never `NEXT_PUBLIC_*`): `ADMIN_RECOVERY_EMAIL`, `BOOTSTRAP_ADMIN_UID`

---

## 2. Firestore Rules, Composite Indexes & TTL Policies

Deploy latest locked security rules and indexes:
```bash
firebase deploy --only firestore:rules,firestore:indexes --project <PROJECT_ID>
```

Verify key protections:
- `orders/{orderId}` and `orders/{orderId}/messages/{messageId}` are locked (`allow read, write: if false;`) — all order operations go through Next.js API routes.
- `referrals` and `referral_codes` and `seller_leads` are locked to server Admin SDK access.

Configure Firestore **TTL policies** in Google Cloud Console (`Firestore → Time-to-live`) to prevent unbounded document accumulation:
- Collection `order_idempotency` → TTL field `expiresAt`
- Collection `rate_limits` / `phone_otp_rate_limits` → TTL field `expiresAt` (or periodic cleanup)
- Collection `phone_verified_tokens` → TTL field `expiresAt`

---

## 3. Legacy Media Offload Runbook (`media_assets` → Cloudinary)

New uploads via `/api/v1/media/upload` upload directly to Cloudinary using HMAC-SHA1 signatures.
For any existing Firestore `media_assets` base64 documents:

1. Dry-run preview (bounded batch of 20):
   ```bash
   node scripts/migrate-media-assets.mjs --dry-run --limit=20
   ```
2. Live bounded batch migration (repeat with printed `nextCursor` until `null`):
   ```bash
   node scripts/migrate-media-assets.mjs --limit=20 --cursor=<nextCursor>
   ```
   `/api/v1/media/[assetId]` automatically issues HTTP `301` redirects to `migratedUrl` / `migratedThumbUrl`.
3. Once URL references across docs are verified and redirects work cleanly, strip base64 blobs:
   ```bash
   node scripts/migrate-media-assets.mjs --limit=20 --strip-base64 --cursor=<nextCursor>
   ```

---

## 4. Summary Counter Verification

Pre-aggregated summary docs live in `city_catalog_summaries/{cityId}`, `city_catalog_summaries/global_category_counts`, and `stores/{storeId}.productStats`.
To recompute all counters cleanly from Admin Console or API:
- Call `POST /api/v1/cache/revalidate` with `{ "action": "recomputeCounters", "cityId": "shiggaon" }` as an Admin user.

---

## 5. Blaze Budget, Firestore Quota & Vercel Guardrails

1. **Google Cloud Billing Budget & Alerts:**
   - Set monthly Blaze budget (e.g., INR 500–1,000 for early pilot) in Google Cloud Billing.
   - Configure email + Pub/Sub budget threshold alerts at **50%**, **80%**, and **100%**.
2. **Firestore Usage Monitoring:**
   - Monitor daily reads/writes/deletes in Firebase Console (`Usage & Billing`).
   - Free daily quota on Blaze includes 50K reads / 20K writes / 20K deletes / 1 GiB storage.
   - Alert threshold: investigate if daily reads exceed **35K/day** or hot collection reads (`store_items`, `stores`, `product_metrics`) exceed expected cache hit rates.
3. **Vercel Function & Bandwidth Guardrails:**
   - Enable Vercel Spend Management soft alerts at 50% / 80%.
   - Keep `GET /api/v1/config/public?versionOnly=1` cached (`s-maxage=60, stale-while-revalidate=120`) and client poll interval at `300s`.
   - Never call `scripts/seed-*.mjs` against production; scripts enforce `assertNonProductionEnvironment()` and `--preserve-existing` by default.

---

## 6. Phase 2 Revisit Triggers (Postgres + Redis Contingency)

Revisit [docs/firestore-to-postgres-redis-migration-plan.md](./firestore-to-postgres-redis-migration-plan.md) only when one or more triggers occur:
- Daily sustained orders > **500+/day** or multi-town expansion across > **5 cities** where cross-store reporting or ad-hoc SQL joins exceed Firestore aggregation comfort.
- Monthly Firestore + Serverless Function bill exceeds **INR 3,500–5,000/month** despite caching and summary docs.
- Requirement for complex multi-facet full-text search / inventory analytics unavailable via `city_catalog_summaries`.
