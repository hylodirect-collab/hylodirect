# HyloDirect Firebase Blaze & Vercel Operations Checklist

This document covers environment configuration, Firestore rules/indexes/TTL deployment, Cloudinary media migration, billing alerts, and Phase 2 Postgres/Redis revisit triggers.

## 1. Required Environment Variables & Where to Get Values

Configure these in `.env.local` for local development and in **Vercel → Project Settings → Environment Variables** (`Production` + `Preview`). Never commit `.env.local` or service-account JSON files.

### 1.1 Firebase Client (Public — safe for `NEXT_PUBLIC_*`)
Where to get them: **Firebase Console → select your project → Project Settings (gear icon) → General → Your apps → Web app (`</>`) → SDK setup and configuration (`Config`)**:
- `NEXT_PUBLIC_FIREBASE_API_KEY` → `apiKey`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` → `authDomain` (e.g. `<project-id>.firebaseapp.com`)
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID` → `projectId`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` → `storageBucket`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` → `messagingSenderId`
- `NEXT_PUBLIC_FIREBASE_APP_ID` → `appId`
- `NEXT_PUBLIC_FIREBASE_VAPID_KEY` → **Firebase Console → Project Settings → Cloud Messaging → Web configuration → Web Push certificates** (`Key pair` string; generate one if empty). Required for real browser FCM push token registration.
- `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY` → **Google Cloud Console → Security → reCAPTCHA Enterprise → Keys → Create Key** (Website, score/checkbox-free key for your domains) and register the same site key in **Firebase Console → Build → App Check → Apps → Web app → reCAPTCHA Enterprise**.
- `NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN` *(local dev only, omit in prod)* → Set `"true"` in `.env.local` to generate a debug token in browser DevTools console (or paste a registered debug token UUID from **Firebase Console → App Check → Apps → Manage debug tokens**).
- `NEXT_PUBLIC_SITE_URL` *(recommended in prod)* → Your canonical deployment URL (e.g. `https://hylodirect.in` or `https://<project>.vercel.app`), from **Vercel → Project → Settings → Domains**.

### 1.2 Firebase Admin SDK (Server-Only Secrets)
Where to get them: **Firebase Console → Project Settings (gear icon) → Service accounts → Firebase Admin SDK → Generate new private key** (downloads a `<project>-firebase-adminsdk-*.json` file).

**Option A (Recommended on Vercel):** Paste the minified JSON content (or base64-encoded JSON) into one variable:
- `FIREBASE_SERVICE_ACCOUNT_JSON` (or `FIREBASE_SERVICE_ACCOUNT_KEY`)

**Option B (Explicit triplet — used in `.env.local` / CLI scripts):** Copy fields directly from the downloaded JSON file:
- `FIREBASE_PROJECT_ID` → `"project_id"`
- `FIREBASE_CLIENT_EMAIL` → `"client_email"` (e.g. `firebase-adminsdk-xxxx@<project>.iam.gserviceaccount.com`)
- `FIREBASE_PRIVATE_KEY` → `"private_key"` (keep full `-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n`; newlines `\n`, `\\n`, and `\r\n` are normalized automatically by `src/lib/firebase/admin.ts`)

### 1.3 Cloudinary Signed Media Uploads (Server-Only)
Where to get them: **Cloudinary Console (`console.cloudinary.com`) → Settings (or Dashboard / API Keys → Security → Access Keys)**:
- `CLOUDINARY_URL` → Copy the **API Environment variable** link (`cloudinary://<API_KEY>:<API_SECRET>@<CLOUD_NAME>`), **or** set the three individual keys:
  - `CLOUDINARY_CLOUD_NAME` → **Product Environment / Cloud name** on Dashboard top-left
  - `CLOUDINARY_API_KEY` → **API Key** under **Settings → API Keys**
  - `CLOUDINARY_API_SECRET` → **API Secret** (click the eye icon in **Settings → API Keys** to reveal)
- **Important:** Do NOT use unsigned upload presets (`NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET`) in production. Missing credentials return `503 MEDIA_STORAGE_NOT_CONFIGURED` cleanly without failing `tsc` or `next build`.

### 1.4 Security, OTP, Cron & Observability Secrets (You Generate These Locally)
These keys do **not** come from any external dashboard — generate a unique random secret (at least 32 characters; 64 hex chars recommended) for each using Node.js or OpenSSL:

```bash
# Run once per secret key (generates a 64-character hex secret):
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
# Or with OpenSSL:
openssl rand -hex 32
```

Set distinct generated values in both `.env.local` (if testing those flows locally) and **Vercel → Environment Variables**:
- `LEAD_CLAIM_SECRET` → Required in prod (`>= 32` chars) to HMAC-sign Seller Lead onboarding claim links (`src/lib/leads/claim-token.server.ts`; falls back to `SESSION_SECRET` / `FIREBASE_PRIVATE_KEY` only if omitted).
- `OBSERVABILITY_SALT` → Recommended (`>= 32` chars) to salt IP hashes in structured server logs and verification audits (`src/lib/observability/logger.server.ts`).
- `CRON_SECRET` → Automatically sent as `Authorization: Bearer <CRON_SECRET>` by Vercel Cron Jobs to protect `/api/v1/cron/subscriptions`; generate a random 32+ char secret and add it in **Vercel → Project Settings → Environment Variables** (`Production`).
- `TAX_HASH_PEPPER` *(optional, recommended in prod)* → Random 32+ char secret used to hash PAN/GSTIN dedupe keys (`src/lib/verification/indian-tax.ts`).
- `SESSION_SECRET` *(optional)* → Extra random 32+ char server secret if using `LEAD_CLAIM_SECRET` fallback.

### 1.5 Optional Integrations & Break-Glass Recovery
- **Break-Glass Super Admin Recovery** *(never prefix with `NEXT_PUBLIC_*`)*:
  - `ADMIN_RECOVERY_EMAIL` → Verified Google/email login address of the owner who is allowed to claim emergency Super Admin access via `/api/v1/auth/admin-recovery`.
  - `BOOTSTRAP_ADMIN_UID` → Copy the **User UID** from **Firebase Console → Authentication → Users** for that admin account.
- **Google Maps Places / Location Dialog Server Helper:**
  - `GOOGLE_MAPS_SERVER_API_KEY` → **Google Cloud Console → APIs & Services → Credentials → Create Credentials → API key** (enable **Places API** & **Geocoding API**; restrict key by server/API scope, do not expose via `NEXT_PUBLIC_*`). Used by `/api/v1/partner/import-maps-place`.
- **SMS OTP:** Handled exclusively by **Firebase Authentication (Phone Auth / Identity Platform)** via `RecaptchaVerifier` + `signInWithPhoneNumber` / `linkWithPhoneNumber` (enable **Phone** sign-in provider in **Firebase Console → Authentication → Sign-in method** and add your domains under **Authorized domains**). No Twilio, MSG91, or Fast2SMS keys are required.
- **GSTIN / PAN Verification APIs (optional external KYC lookup in Admin/Seller onboarding):**
  - `GST_VERIFICATION_API_URL`, `GST_VERIFICATION_API_KEY`, `GST_PAN_SEARCH_API_URL`, `PAN_VERIFICATION_API_URL`, `PAN_VERIFICATION_API_KEY` → From your chosen Indian KYC/GST verification API provider.

---

## 2. Firestore Rules, Composite Indexes & TTL Policies

Deploy latest locked security rules and indexes:
```bash
firebase deploy --only firestore:rules,firestore:indexes --project <PROJECT_ID>
```

Verify key protections:
- `orders/{orderId}` and `orders/{orderId}/messages/{messageId}` are locked (`allow read, write: if false;`) — all order operations go through Next.js API routes.
- `referrals` and `referral_codes` and `seller_leads` are locked to server Admin SDK access.

Configure Firestore **TTL policies** in Google Cloud Console (`Firestore → Time-to-live → Create policy`) to prevent unbounded document accumulation:
- **Set `Expiration offset` = `0` (None / `0 seconds`)** for every collection below because the app already writes a future Firestore `Timestamp` directly into `expiresAt` (Firestore rejects/ignores ISO strings, and background deletion runs within 24–72 hours after `expiresAt + offset`):
  - Collection group `order_idempotency` → Timestamp field `expiresAt` → Offset `0` *(app writes `now + 7 days`)*
  - Collection group `rate_limits` → Timestamp field `expiresAt` → Offset `0` *(app writes `now + 24h..40d` depending on limiter)*
  - Collection group `phone_otp_rate_limits` → Timestamp field `expiresAt` → Offset `0` *(app writes `now + 2 days`)*
  - Collection group `phone_verified_tokens` → Timestamp field `expiresAt` → Offset `0` *(app writes `now + 5 minutes`)*
  - Optional: `otp_challenges` → Timestamp field `expiresAt` → Offset `0` *(app writes `now + otpExpirySeconds`)*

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
4. **Optional 5xx Error Alert Webhook (`CR-27`):**
   - Set server-only `ERROR_ALERT_WEBHOOK_URL` in Vercel (Discord/Slack/generic JSON webhook) to receive throttled error alerts emitted by `src/lib/observability/logger.server.ts`. Leave unset to disable; upgrade to Sentry SDK or Vercel Log Drain later if needed.
5. **Pre-Launch Backup, PITR & Rules Rollback (`CR-23` — Pending Console Action):**
   - Enable **7-day Point-in-Time Recovery (PITR)** on `hylodirect-ea078` via Firebase Console (**Firestore Database → Backups**) or CLI:
     `gcloud firestore databases update --database='(default)' --enable-pitr --project=hylodirect-ea078`
   - Optional daily/weekly scheduled export to a versioned `asia-south1` GCS bucket (`gcloud firestore export gs://<bucket>/<prefix> --project=hylodirect-ea078`; keep same region as Firestore to avoid egress).
   - **Rules Rollback:** Firebase Console → **Firestore Database → Rules → History** → restore previous release (or redeploy previous `firestore.rules` revision via `npx -y firebase-tools@latest deploy --only firestore:rules --project hylodirect-ea078 --non-interactive`).
   - **App Rollback:** Vercel Dashboard → **Deployments** → promote prior verified green deployment.

---

## 6. Phase 2 Revisit Triggers (Postgres + Redis Contingency)

Revisit [docs/firestore-to-postgres-redis-migration-plan.md](./firestore-to-postgres-redis-migration-plan.md) only when one or more triggers occur:
- Daily sustained orders > **500+/day** or multi-town expansion across > **5 cities** where cross-store reporting or ad-hoc SQL joins exceed Firestore aggregation comfort.
- Monthly Firestore + Serverless Function bill exceeds **INR 3,500–5,000/month** despite caching and summary docs.
- Requirement for complex multi-facet full-text search / inventory analytics unavailable via `city_catalog_summaries`.
