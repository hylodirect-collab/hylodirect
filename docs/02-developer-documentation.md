# 02 — Developer & Architecture Guide

> **Scope:** Complete technical guide verified against `/home/antigravity/hylodirect-collab/hylodirect`. Zero secret values, API keys, or test passwords are included.

---

## 1. Tech Stack & Runtime Versions

Verified from `package.json`:

| Layer | Package / Tool | Version | Notes |
| --- | --- | --- | --- |
| Framework | `next` | `16.5.1` | App Router + Turbopack. Uses `src/proxy.ts` (Next.js 16 replacement for `middleware.ts`). |
| UI Runtime | `react` / `react-dom` | `19.3.1` | Server + Client Components. |
| Styling | `tailwindcss` / `@tailwindcss/postcss` | `^4.3.5` / `^4.3.3` | CSS custom properties (`--hd-*`), `@theme`, luminous glow borders. |
| Language | `typescript` | `^5` | Strict TS config (`tsconfig.json`). |
| i18n | `next-intl` | `^4.17.2` | `en` / `kn`, `localePrefix: 'always'`. |
| Icons | `lucide-react` | `^1.91.0` | UI icon set. |
| Client Auth & DB | `firebase` | `^13.5.0` | Auth (Google + Phone OTP), App Check (`reCAPTCHA Enterprise`), FCM. |
| Server SDK | `firebase-admin` | `^14.6.0` | All Firestore writes & privileged reads run server-side only. |
| Search | `minisearch` | `^7.2.0` | Client-side full-text index on cached city catalog bundle. |
| Client Cache | `idb` | `^8.0.4` | IndexedDB city catalog cache (`hylodirect-catalog-cache`). |
| QR Generation | `qrcode` | `^1.5.4` | Generates dynamic fallback UPI QR Data URLs when `stores.upiQrImageUrl` is absent (`@types/qrcode` in `devDependencies`). |
| Maps (removed) | ~~`leaflet` / `@types/leaflet`~~ | Removed | Removed unused dependency (zero imports in `src/`); Google Maps JS API + OSM Nominatim fallback used instead. |
| Image Processing | `sharp` | `^0.35.6` | Declared explicitly in `package.json` `dependencies` (used in `src/app/api/v1/media/upload/route.ts` and `scripts/manage-product-images.mjs`). |
| Node Engine | `node` | `>=22.12.0` | Required by `package.json`. |
| Linting | `eslint` / `eslint-config-next` | `^10` / `16.5.1` | Run via `npm run lint`. |

> [!NOTE]
> Per `AGENTS.md`: Next.js `16.5.1` includes breaking changes from older Next.js versions (e.g., `src/proxy.ts` instead of `middleware.ts`, async `requestLocale`, two-argument `revalidateTag(tag, { expire: 0 })`). Read `node_modules/next/dist/docs/` before making framework-level changes.

---

## 2. Repository Structure

```text
hylodirect/
├── AGENTS.md                       # Next.js 16 agent rules
├── next.config.ts                  # next-intl plugin, unoptimized images, manifest headers
├── firebase.json                   # Points to firestore.rules & firestore.indexes.json
├── firestore.rules                 # Hardened rules (v2 + role-scoped /tickets + owner/admin /stores + locked seller_payments)
├── firestore.indexes.json          # 31 composite indexes
├── vercel.json                     # Daily cron: /api/v1/cron/subscriptions (0 2 * * *)
├── messages/
│   ├── en.json                     # 316 leaf keys (incl. ordersPayment, sellerUpiQr, sellerPayments)
│   └── kn.json                     # 316 leaf keys (0 missing)
├── public/
│   ├── manifest.json               # PWA manifest (start_url: "/")
│   ├── sw.js                       # Service worker (FCM push + network-only fetch)
│   ├── icon-192.png / icon-512.png
│   └── assets/                     # Branding SVGs, placeholders, product WebPs/thumbnails
├── scripts/                        # Admin bootstrap, seeding, media migration, city fees
│   ├── _seed-guard.mjs
│   ├── make-admin.mjs
│   ├── manage-product-images.mjs
│   ├── migrate-media-assets.mjs
│   ├── archive/
│   │   └── repair-mojibake.mjs
│   ├── seed-comprehensive.mjs
│   ├── seed-daily-kirana.mjs
│   ├── seed-master-library.mjs
│   ├── seed-multi-pack.mjs
│   └── update-cities-fees.mjs
├── tools/lead-scraper/             # Offline Docker scraper (gosom/google-maps-scraper)
│   ├── docker-compose.yml
│   ├── run-scrape.mjs
│   ├── normalize-and-import.mjs
│   └── towns/{shiggaon.json,town.template.json}
├── docs/                           # This documentation suite + historical reports
└── src/
    ├── proxy.ts                    # Locale redirects, aliases, auth cookie gate
    ├── i18n/{routing,request,navigation}.ts
    ├── services/placesService.ts   # Manual Google Maps URL lat/lng parser
    ├── hooks/{useStickyBehavior,useVisualViewportHeight}.ts
    ├── types/                      # 15 domain TypeScript definition modules (incl. payment.ts)
    ├── app/
    │   ├── globals.css             # Tailwind v4 + --hd-* tokens + glow + dark mode + tactile press states
    │   ├── manifest.ts             # Dynamic /manifest.webmanifest (start_url: "/en/")
    │   ├── robots.ts / sitemap.ts
    │   ├── [locale]/               # Localized App Router pages (en / kn)
    │   └── api/                    # compare-price + 60+ /api/v1/* REST route handlers
    ├── components/
    │   ├── admin/                  # 27 admin console components (incl. AdminPaymentsQueue, AdminListPaginator)
    │   ├── auth/                   # AuthCard, AuthSessionProvider
    │   ├── buyer/                  # ComparePriceDrawer, ComparePriceTrigger (next/dynamic lazy-loaded)
    │   ├── common/                 # Loaders, skeletons, BrandUI, footer, language, notifications
    │   ├── customer/               # Cart, Checkout blockers, ShareProductButton, map picker, addresses, referral, wishlist
    │   ├── navigation/             # BackNavigationProvider, SmartBackButton, ViewportZoomGuard
    │   ├── offers/                 # CouponApplyBox, PromotionalOffersCarousel
    │   ├── orders/                 # OrderPaymentFallbackCard (Copy UPI/Amount + merchant/dynamic QR + Save QR)
    │   ├── seller/                 # BarcodeScannerModal (html5-qrcode, lazy-loaded)
    │   ├── storefront/             # Home, search, voice search, directories, templates, quick preview
    │   ├── tickets/                # RaiseConcernModal, TicketsBoard
    │   ├── ui/glass-controls/      # CartStepper, CopyChip, HoldToConfirmButton, LiveSearchPill, ShareBloom, SlideConfirmBar, ThemeModeSwitch
    │   └── vendor/                 # 19 seller portal components (incl. SellerPaymentProofSheet, UpiQrUploadField)
    └── lib/                        # api, auth, barcode, cache, cart, catalog, cloudinary, constants, customer,
                                    # firebase, format, launch, leads, location, media, merchandising,
                                    # messages, navigation, notifications, observability, offers, orders,
                                    # payments, platform, priceCompare, ranking, referrals, search, seeding,
                                    # seo, store, theme, trash, verification
```

---

## 3. Environment Variables Registry (Names & Purposes Only)

Configure locally in `.env.local` and in **Vercel → Project Settings → Environment Variables**. **Never commit `.env.local` or service-account JSON files.**

### 3.1 Firebase Client (`NEXT_PUBLIC_*`)
| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Web App API key. |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Auth domain (`<project>.firebaseapp.com`). |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase project ID (also used as fallback in `admin.ts` & scripts). |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Firebase storage bucket name. |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | FCM sender ID. |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Firebase Web App ID (also referenced by `logger.server.ts`). |
| `NEXT_PUBLIC_FIREBASE_VAPID_KEY` | Web Push certificate public key for browser FCM tokens. |
| `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY` | Site key for client-side Firebase App Check (`ReCaptchaEnterpriseProvider`). |
| `NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN` | Non-production local dev App Check debug token. |
| `NEXT_PUBLIC_SITE_URL` | Canonical origin for SEO metadata, OG images, and sitemap (falls back to `https://hylodirect.vercel.app`). |

### 3.2 Firebase Admin SDK (Server-Only)
| Variable | Purpose |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Preferred on Vercel: raw or base64 service-account JSON. |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Alternate single-var JSON secret. |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Triplet format used in `.env.local` and `scripts/*.mjs`. (`FIREBASE_ADMIN_*` also checked by `manage-product-images.mjs`.) |
| `GOOGLE_APPLICATION_CREDENTIALS` | ADC path fallback (`admin.ts` & `normalize-and-import.mjs`). |
| `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` | Optional server-side emulator hosts. |

### 3.3 Cloudinary, Google Maps & Media
| Variable | Purpose |
| --- | --- |
| `CLOUDINARY_URL` | Preferred single-string Cloudinary credential (server-only). |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Individual Cloudinary keys for SHA-1 signed uploads (returns `503 MEDIA_STORAGE_NOT_CONFIGURED` if absent). |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Browser Google Maps JS API + Places Autocomplete key (HTTP-referrer restricted). |
| `GOOGLE_MAPS_SERVER_API_KEY` | Server-only Places API v1 key for `/api/v1/partner/import-maps-place`. |

### 3.4 Payments, Security, Cron, Recovery & Observability
| Variable | Purpose |
| --- | --- |
| `HYLODIRECT_UPI_ID`, `HYLODIRECT_UPI_NAME` | Server-only Business UPI fallbacks used by `src/lib/platform/payments-config.server.ts` when `platform_settings/global.payments` is unset (never `NEXT_PUBLIC_*`). |
| `CRON_SECRET` | Protects `GET /api/v1/cron/subscriptions` (`Authorization: Bearer <secret>`). **Warning:** currently fail-open if unset! |
| `LEAD_CLAIM_SECRET` | HMAC-SHA256 secret for seller lead claim links (falls back to `SESSION_SECRET`, `FIREBASE_PRIVATE_KEY`, then hardcoded dev string — **always set in prod**). |
| `SESSION_SECRET` | Optional fallback secret for `LEAD_CLAIM_SECRET`. |
| `OBSERVABILITY_SALT` | Salts hashed IPs in structured logs and verification audits. |
| `TAX_HASH_PEPPER` | Peppers SHA-256 hashes in `seller_tax_registry` (falls back to `FIREBASE_PROJECT_ID` / `'hylodirect'`). |
| `ADMIN_RECOVERY_EMAIL` | Verified owner email allowed to trigger break-glass `/api/v1/auth/admin-recovery`. |
| `BOOTSTRAP_ADMIN_UID` | Firebase Auth UID allowed to trigger break-glass recovery. |

### 3.5 Optional Price Comparison, External KYC & SMS Readiness Variables
| Variable | Purpose |
| --- | --- |
| `PRICE_API_KEY` *(+ optional `PRICE_API_PROVIDER`, `PRICE_API_BASE_URL`)* | Server-only live quote key for `src/lib/priceCompare/provider.ts` (`GET /api/compare-price`). When unset, falls back cleanly to zero-cost Amazon/Flipkart/Meesho search links cached 72h in `priceCache`. |
| `GST_VERIFICATION_API_URL`, `GST_VERIFICATION_API_KEY`, `GST_PAN_SEARCH_API_URL` | Optional external GSTIN / PAN lookup API (`providers.ts` falls back to `PENDING_PROVIDER` checksum review if unset). |
| `PAN_VERIFICATION_API_URL`, `PAN_VERIFICATION_API_KEY` | Optional external PAN verification API. |
| `MSG91_AUTH_KEY`, `MSG91_DLT_ENTITY_ID`, `MSG91_SENDER_ID`, `MSG91_TEMPLATE_ID` | **Metadata/readiness check only** — no server SMS sender exists yet. |
| `FAST2SMS_API_KEY`, `FAST2SMS_DLT_ENTITY_ID`, `FAST2SMS_SENDER_ID`, `FAST2SMS_TEMPLATE_ID` | **Metadata/readiness check only**. |
| `DLT_ENTITY_ID`, `SMS_SENDER_ID` | Generic DLT readiness fallbacks. |

### 3.6 Environment & Seeding Guards
| Variable | Purpose |
| --- | --- |
| `NODE_ENV`, `VERCEL_ENV`, `APP_ENV`, `HYLO_ENV`, `NEXT_PUBLIC_APP_ENV` | Checked by `_seed-guard.mjs` and `comprehensive-seeder.ts` to block production seeding. |
| `SEED_EXTRA_MASTER_ITEMS`, `SEED_EXTRA_STORES`, `SEED_MIN_PRODUCTS`, `SEED_ORDERS_PER_STORE` | Override seed preset counts. |

---

## 4. Local Setup (Linux/macOS, Windows & Termux Notes)

### Standard Setup
```bash
npm install
# Create .env.local with required variables from Section 3
npm run dev
```

Open `http://localhost:3000` (auto-redirects to `/en` or `/kn` per `NEXT_LOCALE`).

### Seeding Non-Production Data
```bash
npm run seed:test:minimal   # Basic baseline
npm run seed:test           # Standard preset
npm run seed:test:large     # Larger catalog/orders
npm run seed:test:reset     # Wipe test data + reseed standard
npm run seed:test:wipe      # Delete docs where isTestData == true
```
- All scripts enforce `assertNonProductionEnvironment()` and default to `--preserve-existing` (skipping non-test records).
- For synthetic QA account emails & passwords, inspect `src/lib/seeding/comprehensive-seeder.ts` (`TEST_ACCOUNT_PASSWORD`) or [TEST_DATA_AND_REALTIME_SCENARIOS.md](./TEST_DATA_AND_REALTIME_SCENARIOS.md) locally — **do not** copy test credentials into public docs or production.

### Promoting the First Super Admin
```bash
node scripts/make-admin.mjs <owner-email>
# Use --admin-only to strip existing non-admin roles
```

### Windows Notes
- `scripts/seed-comprehensive.mjs` explicitly strips leading slashes on Windows drive-letter paths (`/^\/([A-Za-z]:)/`).
- All `.env.local` parsers handle CRLF (`\r?\n`).
- Use PowerShell or Git Bash with Node `>= 22.12.0`.

### Termux (Android) Notes
- No repo-specific Termux scripts exist. If running on Termux, note two constraints:
  1. `sharp` (native libvips) may fail to build cleanly on Android/Termux unless prebuilt binaries are available — skip running `scripts/manage-product-images.mjs` and `/api/v1/media/upload` locally on Termux or use a cloud devbox/Vercel preview.
  2. Next.js 16 Turbopack + `node >= 22.12.0` uses significant RAM; keep Node memory headroom in mind and prefer `npm run lint` / `npx tsc --noEmit` locally while delegating full builds to Vercel CI.

---

## 5. Complete Routing Map

### 5.1 Localized Page Routes (`src/app/[locale]/`)
All pages are prefixed with `/en/` or `/kn/`. `src/proxy.ts` enforces locale prefixes, redirects `/signup` → `/login?mode=signup` (unless vendor/seller role param), redirects `/seller`, `/vendor/login`, `/vendor/register`, `/vendor/signup` → `/vendor`, and redirects unauthenticated requests to `/account`, `/orders`, `/admin`, `/vendor/dashboard` when neither `hylo_session` nor `hylo_csrf` cookie is present.

| Portal | Route | Notes |
| --- | --- | --- |
| Customer | `/[locale]` | Homepage storefront (`HomeStorefrontClient`) |
| Customer | `/[locale]/stores` | Store directory (`StoresDirectoryClient`) |
| Customer | `/[locale]/categories`, `/[locale]/categories/[slug]` | Category explorer (`CategoriesExplorerView`) |
| Customer | `/[locale]/store/[storeId]` | Storefront (supports `?preview=1` for owner/admin) |
| Customer | `/[locale]/store/[storeId]/product/[itemId]` | Product detail + variants + customer reviews |
| Customer | `/[locale]/cart`, `/[locale]/checkout` | 3-step Cart & Checkout flow |
| Customer | `/[locale]/orders` | Active/past orders (`#A01`), nudge, cancel, pickup OTP, `Confirm Received`, 1–5★ rating, `Raise Concern`, reorder |
| Customer | `/[locale]/wishlist` | Saved wishlist items |
| Customer | `/[locale]/account`, `/[locale]/account/addresses`, `/[locale]/account/[section]` | Account hub, addresses, `tickets` (`TicketsBoard`), notifications (*Note:* `/account/settings` currently renders `NotificationPreferencesPanel`, not a profile editor) |
| Auth | `/[locale]/login`, `/[locale]/signin`, `/[locale]/signup` | Sign in/up; `/login?recovery=admin` for break-glass |
| Public/Legal | `/[locale]/about`, `/help`, `/how-it-works`, `/privacy`, `/refunds`, `/terms`, `/partner` | Policy pages (`PolicySupportView`), guides, merchant landing |
| Seller | `/[locale]/vendor`, `/[locale]/vendor/onboarding`, `/[locale]/vendor/dashboard` | Auth portal, 4-phase wizard, Seller console (`?tab=...`) |
| Seller Aliases | `/[locale]/seller`, `/vendor/login`, `/vendor/register`, `/vendor/signup` | Redirected by `src/proxy.ts` |
| Admin | `/[locale]/admin`, `/[locale]/admin/settings`, `/[locale]/admin/settings/[section]` | Admin console + 7 settings sections |

### 5.2 API Routes (`src/app/api/v1/`)

#### Auth & Session
| Methods | Endpoint | Auth | Collections |
| --- | --- | --- | --- |
| `GET`, `POST`, `DELETE` | `/api/v1/auth/session` | Session / Bearer ID Token / CSRF | `auth_sessions`, `users`, `stores`, `platform_settings` |
| `POST` | `/api/v1/auth/set-role` | SameOrigin + Bearer ID Token | `users`, `stores` |
| `POST` | `/api/v1/auth/admin-recovery` | SameOrigin + Bearer (`auth_time <= 15m`, `email_verified`) + 5/15m limit | `rate_limits`, `platform_settings`, `users`, `stores`, `auth_sessions`, `admin_role_audit_logs` |
| `POST` | `/api/v1/auth/phone/check` | Session + CSRF | `users`, `seller_onboarding` (+ Firebase Auth lookup) |
| `POST` | `/api/v1/auth/phone/link` | Session + CSRF + `firebasePhoneIdToken` | `users`, `seller_onboarding`, `verification_audit_logs` |
| `POST` | `/api/v1/auth/reconcile-phone` | SameOrigin + Bearer ID Token | `users`, `stores`, `seller_onboarding`, `orders`, `users/*/addresses`, `auth_sessions`, `verification_audit_logs` |

#### Orders, Cron, Subscriptions, Referrals & Offers
| Methods | Endpoint | Auth | Collections |
| --- | --- | --- | --- |
| `POST` | `/api/v1/orders/create` | Customer (verified phone + idempotency key) | `order_idempotency`, `stores` (`orderSequence`), `users`, `cities`, `platform_settings`, `platform_config/fulfillment`, `customer_risk`, `store_items`, `store_bundles`, `promotional_offers`, `promotional_offer_redemptions`, `promotional_offer_stats`, `orders` (`orderNumber`, additive `paymentVerification`, validated `storeUpiQrImageUrl`, reserved `referralCreditUsed` for `>= ₹149`) |
| `POST` | `/api/v1/orders/rate` | Customer owner (`DELIVERED` / `COMPLETED`, unrated; strict integer `1..5`) | `orders` (`rating`), `stores` (`ratingSum`, `ratingCount`, `orderRatingCount`, `reviewCount`, `averageRating`); revalidates `storeTag`, `CACHE_TAGS.STORES`, and `cityCatalogTag(cityId)` |
| `POST` | `/api/v1/orders/transition` | Customer / Vendor / Admin | `orders` (`paymentVerification`: buyer `MARKED_PAID` + `utrLast4`, seller/admin `VERIFIED`; `403` if buyer sets `VERIFIED`; `ACCEPT` builds `tn=Order <shortOrderNumber>` `upiDeepLink`, returns `upiQrImageUrl`, and snapshots idempotent `etaMinMinutes`/`etaMaxMinutes`/`estimatedReadyAt`/`estimatedDeliveryAt`/`estimatedDistanceKm`/`etaSource`/`cityTimezone`), `platform_settings`, `store_items`, `customer_risk`, `ledger_entries`, `stores`, `referrals`, `users` (atomic `ACCEPTED` referral offset + double-spend check; pre-`COMPLETED` refund), `promotional_offers`, `promotional_offer_redemptions` |
| `POST` | `/api/v1/orders/nudge` | Customer owner (5-min cooldown) | `orders`, `orders/{id}/nudge_cooldowns` |
| `POST` | `/api/v1/orders/sweep-expired` | Vendor / Admin | `orders`, `platform_settings`, `store_items`, `promotional_offers`, `promotional_offer_redemptions` |
| `GET` | `/api/v1/cron/subscriptions` | `Bearer CRON_SECRET` *(if set)* | `platform_config/plans`, `stores` |
| `GET`, `POST` | `/api/v1/subscriptions/activate` | Store owner (verified paid) / Admin | `platform_config/plans`, `stores`, `store_items`, `subscription_payment_verifications`, `admin_audit_logs` |
| `GET` | `/api/v1/referrals/me` | Authenticated | `users`, `stores`, `referral_codes`, `referrals`, `promotional_offers`, `platform_config/referrals` |
| `POST` | `/api/v1/referrals/register` | Authenticated (non-admin/runner) | `platform_config/referrals`, `referral_codes`, `orders`, `referrals`, `users`, `stores` |
| `GET` | `/api/v1/offers/public` | Public (`s-maxage=120`) | `public_promotional_offers`, `platform_settings/promo_carousel_config`, `promotional_offers` |
| `POST` | `/api/v1/offers/track` | Public (same-origin) | `promotional_offer_stats` |
| `POST` | `/api/v1/offers/validate-coupon` | Optional auth (same-origin) | `store_items`, `store_bundles`, `promotional_offers`, `orders`, `promotional_offer_redemptions` |

#### Catalog, Storefront, Stores, Media, Cache & Notifications
| Methods | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/compare-price` | Public (same-origin / storefront PDP) | `priceCache/{itemId}` (72h TTL, server-write only; Amazon / Flipkart / Meesho live API via `PRICE_API_KEY` or zero-cost search fallback) |
| `GET` | `/api/v1/catalog/[cityId]` | Public (`s-maxage=180`) | Cached `CityCatalogBundle` + ranking Slice A–C helpers. |
| `GET` | `/api/v1/catalog/categories` | Public (`s-maxage=180`) | Consolidated, cursor-paginated category items (`12..50`). |
| `POST` | `/api/v1/catalog/items/batch` | Public (`s-maxage=60`) | Hydrates up to 25 approved items (cart live check). |
| `GET` | `/api/v1/config/public` | Public (`s-maxage=60`) | Public config + cities + flags; `?versionOnly=1` (`globalThis` 30s/60s cache). |
| `POST` | `/api/v1/cache/revalidate` | Vendor / Admin | Tag + layout invalidation; `action: 'recomputeCounters'` is admin-only. |
| `POST` | `/api/v1/media/upload` | Vendor / Admin *(authenticated onboarding users permitted only for `folder=hylodirect/store-qr`)* | `sharp` WebP resize + SHA-1 Cloudinary upload (`503` if unconfigured; powers product photos, `SellerPaymentProofSheet`, and `UpiQrUploadField`). |
| `GET` | `/api/v1/media/[assetId]` | Public | `301` redirect to Cloudinary `migratedUrl` or serves legacy base64 WebP. |
| `GET`, `POST` | `/api/v1/storefront/banners` | Public *(no rate limit on POST)* | List banners / increment impressions & clicks. |
| `POST` | `/api/v1/storefront/events` | SameOrigin + 120/min/IP | `product_metrics` / `platform_metrics`. |
| `GET` | `/api/v1/stores/public` | Public (`s-maxage=180`) | Filterable cursor-paginated store directory (`rankStoresForUser` Slice C, open-first). |
| `GET` | `/api/v1/stores/[storeId]` | Public (auth for `?preview=1`) | Storefront meta, item detail, or paginated items + bundles + banners. |
| `GET`, `PATCH` | `/api/v1/notifications` | Authenticated | Last 50 `user_notifications`, mark read. |
| `GET`, `PUT` | `/api/v1/notifications/preferences` | Authenticated | `notification_preferences/{uid}`. |
| `POST`, `DELETE` | `/api/v1/notifications/tokens` | Authenticated | SHA-256 doc ID in `push_tokens`. |
| `POST` | `/api/v1/notifications/track` | Authenticated | Opened/clicked/converted analytics. |

#### Customer, Seller/Partner & Vendor
| Methods | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `GET`, `POST` | `/api/v1/customer/addresses` | Customer | Max 10 create / 15 list. |
| `PATCH`, `PUT`, `DELETE` | `/api/v1/customer/addresses/[addressId]` | Customer | Default/update/delete address. |
| `GET` | `/api/v1/customer/orders` | Customer | Cursor-paginated (`5..40`), runs lazy stale sweep, rebuilds clean `tn=Order <shortOrderNumber>` `upiDeepLink`, batch-enriches missing `storeUpiQrImageUrl` (`<= 30` store refs). |
| `POST` | `/api/v1/customer/personalization` | Authenticated Customer | Receives debounced `personalizationTracker` batches (`PRODUCT_VIEW`, `ADD_TO_CART`, `ORDER_ACCEPTED`). |
| `GET`, `PATCH` | `/api/v1/customer/profile` | Authenticated | Read/update profile fields. |
| `GET` | `/api/v1/customer/recommendations` | Optional auth | Guest city-popular cached 900s; personalized if logged in. |
| `GET`, `POST` | `/api/v1/customer/reviews` | Public GET (non-customer auth falls back cleanly) / Customer POST | Cached 600s; checks `DELIVERED` or `COMPLETED` orders for `canReview`; atomic `runTransaction` for `rejected → resubmit`. |
| `GET`, `POST`, `DELETE` | `/api/v1/customer/wishlist` | Customer | Max 200 items. |
| `GET`, `PUT`, `POST` | `/api/v1/seller/onboarding` | Authenticated (+ CSRF) | 5-step draft & transactional finalization (validates `storeSetup.upiQrImageUrl` via `isTrustedCloudinaryUrl`, rejecting arbitrary external URLs). |
| `POST` | `/api/v1/seller/verification/{gstin,pan,gstin-assist}` | Authenticated + rate limit | 12/15m (GSTIN/PAN), 15/15m (assist). |
| `POST` | `/api/v1/partner/claim-lead` | Public + SameOrigin + HMAC | Validates lead claim link, returns prefill. |
| `POST` | `/api/v1/partner/import-maps-place` | SameOrigin + (Bearer or Session) | SSRF-guarded Places API v1, 10/IST day/UID. |
| `GET`, `PUT`, `PATCH` | `/api/v1/vendor/dashboard` | Store owner | Stages live edits (incl. validated Cloudinary `upiQrImageUrl`) into `pendingChanges`; manual open/close override. |
| `GET` | `/api/v1/vendor/barcode` | Store owner | `adminDb` 3-step lookup (`master_items` → OpenFoodFacts/OpenBeautyFacts → Quick-Add draft). |
| `GET`, `POST` | `/api/v1/tickets` | Authenticated (`customer` / `vendor` / `admin`) | Role-scoped list (`portal`) & transactional `T01` ticket creation (`tickets`, `platform_counters/tickets`). |
| `GET`, `PATCH` | `/api/v1/tickets/[ticketId]` | Customer / Owning Seller / Admin | Thread read, replies, seller `MARK_ADDRESSED`, admin `RESOLVE` / `CLOSE` / `REOPEN` / `ESCALATE`. |
| `GET`, `POST`, `PATCH` | `/api/v1/vendor/banners` | Store owner | CRUD `seller_banners`. |
| `GET`, `POST`, `PATCH` | `/api/v1/vendor/bundles` | Store owner | Combo bundles (`2–12` items, soft-delete). |
| `GET` | `/api/v1/vendor/dues` | Store owner / Admin | `duesBalance`, `isPausedForDues`, last 10 `ledger_entries`, dynamic `maxPendingDuesInr`. |
| `GET`, `POST` | `/api/v1/vendor/payments` | Store owner | Server-only UPI config (`Pay HyloDirect via UPI`), 12-digit UTR (`^[0-9]{12}$`), global `409 DUPLICATE_UTR`, 5/hr/store rate limit, Cloudinary-only screenshot URL, recent submissions (`limit(20)`). |
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/vendor/inventory` | Store owner | Shelf, master, bulk import (`<=200`), custom SKU, **hard delete**. |
| `GET`, `POST` | `/api/v1/vendor/onboarding/progress` | Store owner | `.count()` checklist + submit for review. |
| `GET` | `/api/v1/vendor/orders` | Store owner / Admin | Paginated (20), lazy stale sweep, badge counts. |
| `GET`, `PUT` | `/api/v1/vendor/theme` | Store owner | Theme, `displayTemplate`, `templateAccent` (WCAG AA checked). |

#### Admin (`/api/v1/admin/*` — all require `admin` role + listed sub-admin guard)
| Methods | Endpoint | Write Permission Guard |
| --- | --- | --- |
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/admin/data` | `master_items`/`categories`: `canManageMasterCatalog`; `cities`/`subscription_plans`: `canManageSettings`; `stores`: `canApproveStores`; `users`/`referral_rules`: `canManageUsers` |
| `GET`, `POST` | `/api/v1/admin/leads` | `canApproveStores` (GET open to any admin!) |
| `GET`, `PUT`, `PATCH` | `/api/v1/admin/merchandising` | Settings / Catalog / `marketing_admin` / Stores / Moderation |
| `GET`, `POST`, `PATCH` | `/api/v1/admin/moderation` | `canModerateProducts` |
| `GET`, `POST` | `/api/v1/admin/notifications` | Any admin except `analyst` |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/v1/admin/offers` | `getPromoPermissions(subRole)` |
| `GET`, `PATCH` | `/api/v1/admin/orders` | `canApproveStores` |
| `GET` | `/api/v1/admin/overview` | Any admin (`canViewOffers` gates offers count) |
| `GET`, `PATCH` | `/api/v1/admin/payments` | `canManageSettings \|\| canApproveStores` (cursor `limit(20)` + `adminDb.getAll`, atomic `APPROVE` dues/plan credit + auto-unpause `< maxPendingDuesInr` or `REJECT` + `admin_audit_logs` + FCM/in-app notification) |
| `GET`, `PATCH` | `/api/v1/admin/phase4` | `canModerateProducts` |
| `GET`, `PUT` | `/api/v1/admin/plans` | `canManageSettings` |
| `GET`, `PUT`, `POST` | `/api/v1/admin/recovery` | `canManageUsers` (`super_admin`) |
| `GET`, `PUT` | `/api/v1/admin/referrals` | `canManageSettings` |
| `GET`, `PATCH` | `/api/v1/admin/reviews`, `/api/v1/admin/reviews/[reviewId]` | `canModerateProducts` |
| `POST` | `/api/v1/admin/seed-test-data` | Non-prod env + `canSeedTestData` (`super_admin`) |
| `GET`, `PUT` | `/api/v1/admin/settings` | `canManageSettings` |
| `GET`, `PATCH` | `/api/v1/admin/stores` | `canApproveStores` |
| `GET`, `POST`, `DELETE` | `/api/v1/admin/trash` | Restore: `canRestoreTrash`; Permanent/Purge: `canPermanentDeleteTrash` |
| `GET`, `POST` | `/api/v1/admin/users` | `canManageUsers` (`super_admin`) |

---

## 6. Shared Helpers, Predicates & Core Components

| Helper / Component | File | Purpose |
| --- | --- | --- |
| `ComparePriceTrigger`, `ComparePriceDrawer`, `fetchLiveQuotes` | `src/components/buyer/ComparePrice{Trigger,Drawer}.tsx`, `src/lib/priceCompare/provider.ts` | Lazy `next/dynamic` PDP drawer calling `GET /api/compare-price` (`priceCache` 72h TTL; optional `PRICE_API_KEY` or zero-cost search fallback). |
| `BarcodeScannerModal`, `lookupProductByBarcode` | `src/components/seller/BarcodeScannerModal.tsx`, `src/lib/barcode/lookup.ts` | Lazy `html5-qrcode` modal calling `GET /api/v1/vendor/barcode` (`master_items` → OpenFoodFacts/OpenBeautyFacts → Quick-Add). |
| `getRankingConfig`, `listingEngine`, `personalizationTracker`, `rankStoresForUser` | `src/lib/ranking/{config,listingEngine,personalizationTracker,storeRanking}.ts` | Multi-Town Ranking Engine Slices A–C: `ranking_config/global` + `ranking_config/global/towns/{cityId}`, 3-stage ranking with lazy read-time decay (zero writes on read), guest `localStorage` queue + debounced `/api/v1/customer/personalization` flush, and open-first store ranking (zero extra reads). |
| `getBusinessUpiConfig`, `buildStoreUpiDeepLink`, `formatStoreUpiPaymentNote`, `isTrustedCloudinaryUrl`, `validateUpiId` | `src/lib/platform/payments-config.server.ts`, `src/lib/payments/upi.ts` | Server-only Business UPI helper (`platform_settings/global.payments` with `HYLODIRECT_UPI_ID` / `HYLODIRECT_UPI_NAME` fallback), clean `tn=Order <shortOrderNumber>` (last-6 doc ID fallback) `upi://pay` builder, and strict `res.cloudinary.com/.../hylodirect/...` URL trust validator. |
| `UpiQrUploadField`, `OrderPaymentFallbackCard` | `src/components/vendor/UpiQrUploadField.tsx`, `src/components/orders/OrderPaymentFallbackCard.tsx` | Optional Seller Business QR uploader (`/api/v1/media/upload`, preview/replace/remove) + Buyer `"Other ways to pay"` card (Copy UPI ID, Copy exact `₹` amount, merchant `upiQrImageUrl` or dynamic `qrcode` QR + **Save QR**, `320–430px` safe, `44px+` touch targets) under primary Navy **`Pay via UPI App`** CTA. |
| `applyReferralOffsetOnAcceptInTx`, `refundReferralOffsetBeforeCompleteInTx`, `submitSellerPaymentProof`, `reviewSellerPayment` | `src/lib/orders/referral-offset.server.ts`, `src/lib/payments/seller-payments.server.ts` | Run 1 atomic `ACCEPTED` referral offset (re-checking `walletBalance >= referralCreditUsed`, refunding before `COMPLETED`) + Run 2 `seller_payments`/`seller_payment_utrs` 12-digit UTR proof, 5/hr/store limit, and atomic Admin approval (credit `ledger_entries`, dynamic `maxPendingDuesInr` auto-unpause, plan expiry extend). |
| `SellerPaymentProofSheet`, `AdminPaymentsQueue`, `BrandedConfirmModal` | `src/components/vendor/SellerPaymentProofSheet.tsx`, `src/components/admin/AdminPaymentsQueue.tsx`, `src/components/common/*` | Seller `Pay HyloDirect via UPI` + UTR/screenshot proof sheet (`44px+` touch targets, `320–430px` safe) and Admin `Pending Payments` queue (`limit(20)` + `startAfter`, `adminDb.getAll`, `BrandedConfirmModal` confirm). |
| `isActionablePendingOrder`, `isActiveActionableOrder`, `isActionableCancellationRequest` | `src/lib/orders/order-queue.ts` | Canonical queue predicates excluding terminal/expired orders. |
| `compareOrdersNewestFirst`, `getOrderTimestampMs`, `isOrderAcceptDeadlineExpired` | `src/lib/orders/order-queue.ts` | Handles numbers (s/ms), Dates, Firestore timestamps, ISO strings; sorts `createdAt` desc then `id` desc. |
| `formatReviewUnitLabel`, `formatCleanPackSize`, `formatShortOrderNumber`, `getOrderDisplayNumber`, `getPaymentStatusLabel` | `src/lib/orders/order-queue.ts` | Cleans unit/pack labels, formats sequential `#A01` IDs (legacy last-4 fallback), and maps status/payment enums to human labels. |
| `resolveWorkspaceFromPath`, `getWorkspaceHomePath`, `BackNavigationProvider` | `src/lib/navigation/workspace.ts`, `src/components/navigation/BackNavigationProvider.tsx` | Tracks active portal (`customer` \| `seller` \| `admin`), keeps Back inside workspace, and guards workspace homes with double-back (`2000ms`) exit toast. |
| `AdminListPaginator`, `BarcodeScannerModal`, `RaiseConcernModal`, `TicketsBoard` | `src/components/admin/AdminListPaginator.tsx`, `src/components/seller/BarcodeScannerModal.tsx`, `src/components/tickets/*` | Dock-pinned `10/20/50` paginator, lazy barcode scanner modal, and unified support modal + role-scoped ticket queue. |
| `validateCheckoutState` | `src/lib/orders/checkout-validation.ts` | Shared Step 1/2/3 hard-stop validation across Cart & Checkout. |
| `evaluateAndAutoCancelStaleOrders`, `postOrderDuesInTransaction` | `src/lib/orders/order-lifecycle.server.ts` | Lazy SLA timeouts, stock/coupon restore, atomic dues ledger (0% commission default via `platform_settings.commissionRate`) + auto-pause. |
| `computeDiscount`, `validateCouponEligibility` | `src/lib/offers/coupon-engine.ts` | Coupon rules (excludes combo bundles, enforces schedule/caps/pincode/uid/newUserOnly). |
| `formatInr`, `formatItemCount` | `src/lib/format/currency.ts` | `en-IN` INR formatting (`₹1,091`, Unicode minus `−₹1,091`) and EN/KN plurals. |
| `consolidateCatalogItems` | `src/lib/catalog/consolidateCatalogItems.ts` | Groups offers across stores by `combo` → `variantGroupId` → `masterItemId` → `name+unit`. |
| `getLowStockBadge`, `formatStandardUnit`, `shouldShowUnitLabel` | `src/lib/catalog/display-helpers.ts` | Out (`0`), critical (`<=3`), low (`4..9`), `null` (`>=10`); unit normalization. |
| `computeRealItemBadges` | `src/lib/merchandising/defaults.ts` | Computes `best_value`, `bestseller`, `trending`, `popular_choice`, `new_arrival`. |
| `evaluateStoreAvailability`, `validateWeeklySchedule` | `src/lib/store/schedule.ts` | Precedence: `paused_dues` > `manual_override` > `schedule` (IST) > `manual_legacy`. |
| `buildPendingDiffEntries` | `src/lib/store/pending-changes.ts` | Side-by-side live vs. pending change diff + `sessionStorage` preview draft. |
| `resolveActiveDisplayTemplate`, `DEFAULT_VERTICAL_TEMPLATE_MAP` | `src/lib/store/display-templates.ts` | 6 templates (`rack_spotlight`, `bazaar_grid`, `editorial_hero`, `ledger_list`, `combo_shelf`, `classic_card`). |
| `validateAndSanitizeTheme`, `getReadableForegroundHex` | `src/lib/store/theme-guardrails.ts` | WCAG AA `>= 4.5:1` contrast check & safe URL/text sanitization. |
| `reconcilePhoneAccount` | `src/lib/auth/phone-unification.server.ts` | Merges pure phone-OTP shell accounts into canonical Google/seller accounts. |
| `hashTaxIdentifier`, `validateGstin`, `validatePan`, `evaluateNonGstEligibility` | `src/lib/verification/indian-tax.ts` | Local regex + mod-36 GSTIN check digit + peppered SHA-256 dedupe hashes. |
| `sanitizeDeliveryLocation`, `haversineDistanceKm`, `SHIGGAON_CENTER` | `src/lib/location/delivery-pin.ts` | Pin bounds validation, 6-decimal rounding, distance math. |
| `HyloActionLoader` (+ `HyloLogoLoader`, `HyloVerificationStageLoader`, etc.) | `src/components/common/HyloLoaders.tsx` | Fullscreen `z-[130]` action overlay with dual-color ring used across checkout, orders, vendor, and admin mutations. |
| `ThemeModeSwitch` + `LanguageSwitcher` + pre-paint script | `src/components/ui/glass-controls/ThemeModeSwitch.tsx`, `src/components/common/LanguageSwitcher.tsx`, `src/app/[locale]/layout.tsx`, `src/app/globals.css` | FOUC-free pre-paint script defaulting to **Light** mode unless `hylodirect_theme='dark'` in `localStorage`, header-only `EN | ಕನ್ನಡ` language switch (no header moon/sun icon), segmented **Light / Dark** `Display Mode` control inside Customer `Account → App Theme`, Seller `Settings & Language`, and Admin `Platform Settings` hub, adaptive `--hd-accent` / `--hd-soft-surface` tokens, preserved white QR frames, and high-contrast dark Cart/Checkout banners. |
| `estimateOrderEta`, `calculateHaversineKm`, `formatEtaClock`, `OrderEtaBanner` | `src/lib/logistics/eta.ts`, `src/components/orders/OrderEtaBanner.tsx` | Zero-cost deterministic Haversine ETA (`1.35` road factor, `18 km/h` town speed, capped item prep buffer, `DEFAULT` fallback when coords missing/invalid) snapshotted at `ACCEPTED` with `cities/{cityId}.timezone` window display. |

---

## 7. Authentication, Session & RBAC Architecture

```mermaid
sequenceDiagram
    participant C as Browser (Firebase Auth)
    participant A as /api/v1/auth/session
    participant DB as Firestore (auth_sessions / users)

    C->>C: Google Sign-In or Phone OTP
    C->>A: POST (Authorization: Bearer idToken, Origin)
    A->>A: requireSameOrigin + verifyIdToken(checkRevoked=true)
    A->>A: createSessionCookie(1..14d; default 7d)
    A->>DB: Write auth_sessions/{sha256(cookie)} (csrfHash)
    A-->>C: Set-Cookie hylo_session (HttpOnly) + hylo_csrf (JS readable)
    C->>A: Subsequent mutations (x-csrf-token header)
    A->>A: Double-submit CSRF + verifySessionCookie(checkRevoked=true)
    A->>DB: 30s in-memory cache + 5m throttled lastActivityAt
```

- **Cookies:** `hylo_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod) + `hylo_csrf` (readable by `apiFetch` for `x-csrf-token` header). `apiFetch` emits `hylo:session-expired` on `401`.
- **Session Cache:** `globalThis.__hyloSessionCache` (`30s` TTL, max `500` entries, FIFO eviction) + throttled `lastActivityAt` write (`5 min`).
- **Session Duration Mismatch:** `admin/settings PUT` accepts `1..30` days, while `clampSessionDurationDays` in `src/lib/api/auth.ts` only permits `1..14` days (silently falls back to `7`).
- **App Check:** Client-side only (`ReCaptchaEnterpriseProvider`). Server APIs do **not** call `getAppCheck().verifyToken`.

### Sub-Admin Permissions Matrix (`src/lib/auth/admin-permissions.server.ts`)

| Sub-Role | Approve Stores | Moderate Products | Master Catalog | Settings | Users | Seed Data | Restore Trash | Perm. Delete Trash |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `super_admin` | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| `store_ops_admin` | Yes | — | — | — | — | — | Yes | — |
| `approver` | Yes | Yes | — | — | — | — | Yes | — |
| `moderation_admin` | — | Yes | — | — | — | — | — | — |
| `catalog_admin` | — | — | Yes | — | — | — | Yes | — |
| `content_editor` | — | — | Yes | — | — | — | Yes | — |
| `settings_admin` | — | — | — | Yes | — | — | — | — |
| `marketing_admin` | — | — | — | — | — | — | — | — |
| `analyst` *(fail-closed default)* | — | — | — | — | — | — | — | — |

Promo-specific permissions (`getPromoPermissions` in `src/lib/auth/promo-rbac.ts`) allow `marketing_admin` to manage customer offers, `store_ops_admin` to manage store-owner offers, `content_editor` creative edits only, and `approver` to approve/publish/pause/resume.

---

## 8. Firestore Schema, Rules, Indexes & Cron Jobs

### 8.1 Core Collections
| Collection | Access in `firestore.rules` | Key Fields |
| --- | --- | --- |
| `cities/{cityId}` | Public read | `name`, `systemDeliveryFee`, `autoCancelMinutes`, `pincodes`, `isActive` |
| `categories/{categoryId}` | Public read | `name.{en,kn}`, `slug`, `imageUrl`, `isActive`, `isDeleted` |
| `master_items/{itemId}` | Public read | `name.{en,kn}`, `categoryId`, `unit`, `mrp`, `imageUrl` (`f_auto,q_auto`), `imagePublicId`, `variantGroupId`, `barcode`, `brand`, `packSize`, `comparisonQuery`, `mrpVerified`, `isDeleted` *(Phase 1+2 remediated via `scripts/remediate-phase{1,2}.ts`)* |
| `stores/{storeId}` | Owner / Admin read only (`ownerUid == request.auth.uid \|\| isAdmin()`); public reads go through `adminDb` (`toPublicStoreProfile` strips `duesBalance` unless `includePending`) | `ownerUid`, `cityId`, `name.{en,kn}`, `phone`, `upiId`, `upiQrImageUrl`, `isApproved`, `approvalStatus`, `isActive`, `isOpen`, `schedule`, `manualOverride`, `pendingChanges`, `hasPendingChanges`, `duesBalance`, `planCreditBalance`, `isPausedForDues`, `subscriptionPlanId`, `snapshotLimits`, `searchBoostWeight`, `orderSequence`, `ratingSum`, `ratingCount`, `reviewCount`, `averageRating`, `productStats`, `theme`, `displayTemplate`, `place` |
| `store_items/{itemId}` | Public read | `storeId`, `cityId`, `masterItemId`, `categoryId`, `nameEn`, `nameKn`, `unit`, `mrp`, `sellingPrice`, `stockQty`, `isAvailable`, `status`, `searchBoostWeight`, `imageUrl`, `barcode`, `isDeleted` |
| `store_bundles/{bundleId}` | Public read | `storeId`, `cityId`, `title`, `items[]` (2–12), `bundlePrice`, `mrp`, `status`, `isDeleted` |
| `seller_banners/{bannerId}` | Public read | `storeId`, `cityId`, `imageUrl`, `status`, `impressions`, `clicks` |
| `subscription_plans/{planId}` | Public read | Legacy fallback (active config in `platform_config/plans`) |
| `product_metrics/{itemId}` | Public read | `viewCount`, `cartAddCount` |
| `orders/{orderId}` (+ `messages`, `nudge_cooldowns`) | Locked (`false`) | `customerUid`, `storeId`, `storeOwnerUid`, `cityId`, `orderSequence`, `orderNumber`, `status`, `paymentStatus`, `paymentVerification` (`UNPAID \| MARKED_PAID \| VERIFIED`), `utrLast4`, `paymentMarkedAt`, `paymentVerifiedAt`, `storeUpiQrImageUrl`, `referralCreditUsed`, `referralOffsetApplied`, `fulfillmentMode`, `etaMinMinutes`, `etaMaxMinutes`, `estimatedReadyAt`, `estimatedDeliveryAt`, `estimatedDistanceKm`, `etaSource` (`COORDS \| DEFAULT`), `cityTimezone`, `items[]`, `itemsSubtotal`, `discountAmount`, `couponCode`, `deliveryFee`, `deliveryFeeOwner`, `platformFee`, `grandTotal`, `pickupCode`, `acceptDeadlineAt`, `cancellationRequested`, `cancellationCode`, `duesPostedAt`, `rating`, `createdAt`, `updatedAt` |
| `tickets/{ticketId}` | Hardened owner/admin rules (`auth != null`, `createdBy == request.auth.uid`, blocks admin-only field spoofing such as `assignedTo`/`resolvedBy`/internal notes; `delete: false`, `resource != null` guards; pending `firebase deploy`) | `ticketNo` (`T01`…), `createdBy`, `orderId`, `shortOrderNo`, `storeId`, `storeOwnerUid`, `storeName`, `customerId`, `customerName`, `customerPhone`, `category`, `description`, `photoUrl`, `status` (`OPEN` \| `IN_PROGRESS` \| `RESOLVED` \| `CLOSED`), `priority`, `messages[]`, `resolutionNote`, `resolvedAt`, `resolvedBy`, `createdAt`, `updatedAt` |
| `seller_payments/{paymentId}`, `seller_payment_utrs/{utr}` | Locked (`false`; server-side RBAC only via `adminDb`) | `{ storeId, purpose: 'DUES' \| 'PLAN', amount, utr, screenshotUrl?, status: 'PENDING' \| 'APPROVED' \| 'REJECTED', submittedAt, submittedBy, reviewedAt?, reviewedBy?, rejectReason? }` + global UTR dedupe lock docs (`status in ['PENDING', 'APPROVED']`) |
| `ranking_config/global` (+ `towns/{cityId}`) | Locked (`adminDb` cached config) | Multi-Town Ranking weights (`affinity`, `reorder`, `popularity`, `qualityTrust`, `timeOfDay`), IST time slots, town overrides (`ranking_config/global/towns/{cityId}`) |
| `platform_counters/{id}` | Locked (default-deny) | Monotonic counters such as `platform_counters/tickets` (`seq`) |
| `priceCache/{itemId}` | Locked (`false`; server-write only) | Cached 72h online comparison quotes (`amazon`, `flipkart`, `meesho`) |
| `users/{uid}` (+ `addresses`, `wishlist`) | Locked | `role`, `roles[]`, `adminRole`, `phone`, `phoneVerified`, `cityId`, `referralCode`, `referredByUid`, `referralRewardsGranted`, `referralEarnedInr` |
| `auth_sessions/{sha256}` | Locked | `uid`, `csrfHash`, `createdAt`, `lastActivityAt`, `absoluteExpiresAt`, `durationDays` |
| `ledger_entries/{autoId}` | Locked | `storeId`, `orderId`, `cityId`, `commissionDue`, `platformDeliveryDue`, `totalAddedDues`, `duesBalanceAfter`, `autoPausedTriggered`, `createdAt` |
| `customer_risk/{customerUid}` | Locked | `incidents[]` (max 20), `restrictedUntil`, `updatedAt` |
| `referrals/{refereeUid}`, `referral_codes/{code}`, `referral_rules/{id}` | Locked | `referrerUid`, `status`, `qualifyingEvent`, `code`, `active` |
| `promotional_offers`, `public_promotional_offers`, `promotional_offer_redemptions`, `promotional_offer_stats`, `promotional_offer_audit_logs` | Locked | Offer config, public card projection, `{offerId}_{uid}` counts, `{offerId}_{YYYY-MM-DD}` stats |
| `platform_settings/*`, `platform_config/*` | Locked | `global` (incl. `.payments` UPI config & `storeSuspensionRules.maxPendingDuesInr`), `public_config_meta`, `admin_recovery`, `promo_carousel_config`, `plans`, `referrals`, `verification`, `fulfillment` |
| `seller_onboarding/{uid}`, `seller_tax_registry/{hash}`, `seller_leads/{leadId}`, `store_dedup_registry/{id}` | Locked | Onboarding drafts, peppered tax dedupe, scraped leads, place dedupe |
| `place_import_cache/{placeId}` | Locked | `placeId`, `latitude`, `longitude`, `expiresAt` (30 days) |
| `rate_limits/{id}`, `order_idempotency/{id}` | Locked | Transaction counters & order idempotency (TTL `expiresAt`) |
| `admin_trash/{type__id}`, `admin_audit_logs`, `admin_role_audit_logs`, `store_audit_logs`, `sku_sync_audit_logs`, `verification_audit_logs`, `platform_settings_audit_logs` | Locked (`false` client access) | Soft-delete snapshots & immutable audit logs |
| `user_notifications`, `notification_preferences`, `notification_dedupe`, `notification_delivery_logs`, `notification_analytics`, `push_tokens` | Locked | In-app + FCM Web Push pipeline |
| `product_reviews`, `seller_sku_submissions`, `city_catalog_summaries`, `media_assets`, `subscription_payment_verifications`, `platform_metrics` | Server-only (not explicitly matched; default-deny in Rules v2) | Reviews, SKU sync queue, materialized catalog cache, legacy base64 images, paid plan verifications, nav telemetry |
| `otp_challenges`, `seller_otp_challenges`, `phone_otp_rate_limits`, `phone_verified_tokens` | Locked | **Legacy / unused** in current `src/` |

### 8.2 Composite Indexes (`firestore.indexes.json`)
`31` composite indexes are defined across:
- `store_items` (7): `[cityId, isAvailable, searchBoostWeight]`, `[storeId, categoryId, nameEn]`, `[storeId, stockQty, __name__]`, `[storeId, status]`, `[storeId, imageUrl]`, `[storeId, imageUrl, __name__]`, `[cityId, isAvailable]`.
- `orders` (7): `[storeId, status, createdAt]`, `[storeId, createdAt, __name__]`, `[storeOwnerUid, createdAt, __name__]`, `[customerUid, createdAt]`, `[status, acceptDeadlineAt]`, `[customerUid, status]`, `[cityId, status, __name__]`.
- `seller_payments` (3): `[status, submittedAt]`, `[storeId, submittedAt]`, `[utr, status]` *(used by `AdminPaymentsQueue`, Seller submission history, and UTR lookup)*.
- `referrals` (2): `[referrerUid, status]`, `[referrerUid, createdAt]`.
- `product_reviews` (1): `[storeItemId, status]`.
- `stores` (1): `[cityId, isApproved]`.
- `ledger_entries` (1): `[storeId, createdAt]`.
- `seller_leads` (4): `[leadStatus, leadPriorityScore]`, `[leadStatus, updatedAt]`, `[vertical, leadStatus, updatedAt]`, `[city, leadStatus, updatedAt]`.
- `tickets` (5): `[customerId, updatedAt DESC]`, `[storeId, updatedAt DESC]`, `[storeOwnerUid, updatedAt DESC]`, `[status, updatedAt DESC]`, `[storeId, status, updatedAt DESC]`.

### 8.3 Scheduled / Cron Jobs
- **`vercel.json`:** `GET /api/v1/cron/subscriptions` at `0 2 * * *` (daily `02:00 UTC`). Checks `Authorization: Bearer ${CRON_SECRET}` **only when env is set**; queries up to 200 stores where `searchBoostWeight > 1` and downgrades those past `graceUntil`.
- **Missing cron:** There is **no** Vercel cron for stale order auto-cancellation/completion (runs lazily on order reads/transitions).

---

## 9. External Integrations & Multi-Layer Caching

1. **Firebase (Blaze):** Auth (Google + Phone OTP), Firestore (default DB on **Firebase Blaze** with strict bounded reads and zero unnecessary Cloud Functions; **region not pinned in repo** — verify `asia-south1` in Console), FCM Web Push (`sendEachForMulticast` with 3 retries + stale token pruning), `firebase-admin` fail-fast proxy in production.
2. **Cloudinary WebP Uploads:** Client `compressToWebPUnder80KB` (`<=600px`, WebP q`0.84→0.35`, `<80KB`) + server `sharp` re-encoding (`1280×512` banner / `800×800` product/category), SHA-1 signed upload to `hylodirect/*` (also powers `SellerPaymentProofSheet` screenshots), `f_auto,q_auto` + `imagePublicId` on Master items, and `240px` transform thumbnails. Legacy `/api/v1/media/[assetId]` issues `301` to Cloudinary or serves base64 WebP.
3. **Google Maps JS API + Places API v1 (+ OSM Nominatim):** Dynamic browser loader (`libraries=places&region=IN&language=en`) for `DeliveryMapPickerModal.tsx` with Nominatim reverse-geocode fallback. Server `/api/v1/partner/import-maps-place` uses SSRF-guarded Places API v1 with 30-day `place_import_cache` for coordinates only (10 imports/IST day/UID).
4. **Multi-Layer Caching:**
   - Next.js `unstable_cache` (`300s`–`3600s`) invalidated via `revalidateTag(tag, { expire: 0 })` *(note: several comments in `firestore-cache.server.ts` state shorter old TTLs than the actual code)*.
   - Firestore materialized summary (`city_catalog_summaries/{cityId}`, 30-min freshness, `<750 KB` limit).
   - Process-local `globalThis` caches (`auth_sessions` 30s, `config/public` 30s/60s, `ranking_config` 5m).
   - Client IndexedDB (`hylodirect-catalog-cache`, 3-min TTL, instant `configVersion` bust) + `client-swr-cache.ts` (2-min FIFO, max 60 entries) + `personalizationTracker` `localStorage` guest queue (`TRACKER_FLUSH_DEBOUNCE_MS = 6000`).
   - CDN HTTP `Cache-Control` headers (`s-maxage=60` to `180`, `stale-while-revalidate`).
5. **PWA / Service Worker:** `public/sw.js` handles FCM `push` & `notificationclick` with **network-only** `fetch` passthrough (no offline caching). Manifest mismatch: `public/manifest.json` has `start_url: "/"`, while `src/app/manifest.ts` has `start_url: "/en/"`.

---

## 10. Build, QA, Deployment & Common Gotchas

### Pre-Deploy Verification Commands
```bash
npx tsc --noEmit
npm run lint
npm run build
# Pending deploy + Rules emulator verification for hardened rules & 31 indexes:
firebase deploy --only firestore:rules,firestore:indexes --project hylodirect-ea078
```

### Vercel Deployment Checklist
1. Connect repo to Vercel (Node `>= 22.12.0`).
2. Add all required env vars from Section 3 (prefer `FIREBASE_SERVICE_ACCOUNT_JSON` + `CLOUDINARY_URL` + server-only `HYLODIRECT_UPI_ID` / `HYLODIRECT_UPI_NAME` + optional server-only `PRICE_API_KEY`).
3. Ensure `CRON_SECRET` and `LEAD_CLAIM_SECRET` (`>= 32` random bytes each) are set in Production.
4. Set `NEXT_PUBLIC_SITE_URL` to your production domain so sitemap/OG URLs don't fall back to `https://hylodirect.vercel.app`.
5. Configure Firestore TTL policies on `order_idempotency`, `rate_limits`, `phone_otp_rate_limits`, `phone_verified_tokens` (`expiresAt`, offset `0`).

### Common Gotchas & Remaining Security Findings
- **Deployment / Verification Pending:** Hardened `firestore.rules` (`stores/{storeId}` `duesBalance` privacy, `tickets/{ticketId}` validation, `seller_payments`/`seller_payment_utrs`/`admin_audit_logs` locks) and `31` `firestore.indexes.json` indexes (incl. `seller_payments`) are committed in repo and pending `firebase deploy --only firestore:rules,firestore:indexes` + Rules emulator runtime tests.
- **Security (High):**
  - `POST /api/v1/seller/onboarding` trusts client-sent `verificationStatus: 'VERIFIED'` for GSTIN/PAN and accepts `claimedLeadId`/`claimedPlaceId` without verifying the HMAC claim signature.
  - `POST /api/v1/seller/onboarding` allows `allowFallbackPhone` if a draft is `'temporary_review'`/`'unverified'` and merges directly onto already-approved `stores/{uid}` (bypassing `pendingChanges`).
  - `POST /api/v1/auth/set-role` silently assigns `adminRole: 'super_admin'` if `isAdmin && typeof existingData.adminRole !== 'string'`.
  - `src/lib/leads/claim-token.server.ts` falls back to a hardcoded dev secret string when env vars are missing.
- **Security (Medium):**
  - `orders/create` validates `newUserOnly`, `restrictedToUid`, `pincodes`, `storeCategoryIds`, and `minOrderValue` outside the Firestore transaction (race risk on concurrent first orders).
  - `GET /api/v1/admin/{users,leads,data,orders,stores,settings}` only check `requireAdminRole`, allowing `analyst`/`content_editor` to read PII and export leads CSV (CSV formula injection also unescaped).
  - `POST /api/v1/admin/notifications` lets any non-`analyst` sub-admin send `critical: true` broadcasts.
  - `POST /api/v1/storefront/banners` lacks `requireSameOrigin` and `enforceRateLimit`.
  - `reconcile-phone` calls `deleteUser(currentUid)` *before* `updateUser(canonicalUid, { phoneNumber })` — risk of losing the phone link if the second call fails.
  - `cron/subscriptions` skips auth if `CRON_SECRET` is unset, and only queries `searchBoostWeight > 1` (misses paid plans with `1.0x` boost).
- **Bugs & Hygiene:**
  - `sharp` missing from `package.json`; `leaflet` unused in `src/`.
  - `admin/orders` `CANCEL_AND_RESTORE` restores stock but **skips coupon rollback**.
  - `admin/offers` `DELETE` soft-deletes offer without removing `public_promotional_offers/{id}` in the same transaction.
  - `vendor/inventory` bulk import counts `isDeleted: true` items toward `maxItems`, and item deletion is a **hard delete** (unlike bundles/offers).
  - `orders/create` generates 4-digit pickup OTP using `Math.random()` instead of `crypto.randomInt(1000, 10000)`.
  - `GET /api/v1/customer/reviews` falls back as guest on invalid/non-customer session cookies (`BUG-18` fixed 2026-12-27), and store order ratings are kept strictly separate (`orderRatingCount`) from `product_reviews` (`productReviewCount`) through `firestore-cache.server.ts`, `storefront.server.ts`, and `city-catalog.server.ts` (`BUG-17`). Unified cold-start display uses `MIN_RATINGS_TO_DISPLAY = 3` (`< 3` → `"New"` / `"ಹೊಸದು"` chip) via `src/lib/ratings/constants.ts` (`CR-15`).
- **Configurable Price Comparison Marketplaces (`US-01` / `US-02` — 2026-12-27):** Enabled platforms live in `platform_settings/global.priceCompareMarketplaces` (Admin RBAC write via `PATCH /api/v1/admin/settings`; checklist in Admin Settings → Business Rules; cached public read via `/api/v1/config/public` & `PublicConfigProvider`). Helper `src/lib/priceCompare/marketplaces.ts` provides defaults (`Amazon India`, `Flipkart`, `Meesho` enabled; `BigBasket`, `Blinkit`, `JioMart` off). `/api/compare-price`, `ComparePriceTrigger`, and `ComparePriceDrawer` filter dynamically and hide the trigger when 0 platforms are enabled.
- **Dedicated Settings, Profile Routing & UX Fixes (`CR-05`, `US-05` — 2026-12-27):** Profile pencil & "My Profile" now route to `/account/profile` (`CustomerProfileEditor`); `/account/settings` uses collapsible default-collapsed `SettingsAccordion` (Appearance, Language, Refer & Earn + T&C, Notifications; optional `?section=<key>` deep-link; duplicate Notifications row removed from `/account`). `WishlistProvider` triggers opaque bottom `HyloToast` optimistically (with rollback on error); `PersonalizedShelvesSection` inherits seller theme accent CSS vars (`--hd-shelf-accent`, `--hd-shelf-accent-fg`); added streaming `loading.tsx` skeletons under `store/[storeId]/` and `store/[storeId]/product/[itemId]/`.
- **Coupon Active Check & Duplicate Shadow Fix (`BUG-22` — 2026-12-27):** Shared `evaluateOfferActiveWindow()` (`src/lib/offers/coupon-active.ts`) anchors date-only `YYYY-MM-DD` boundaries to IST (`+05:30`) across public listing, cart validation, and order creation; `findOfferByCouponCode()` now queries up to 20 matching docs and prefers active `live` offers over archived/paused duplicates (root cause of `TEST50`: archived doc `3DQa0obfb50TVjeWaTI9` sorted alphabetically ahead of live `JmhfJnPYZjrUaC6bSoeM`). `CouponApplyBox` disables Apply and shows a `"Starts <date>"` / `"Expired"` badge for non-active windows.
- **Post-Coupon Free-Delivery Rule & Browser Back Cache (`BUG-23`, `BUG-24` — 2026-12-27):** Shared `computeDeliveryPricing()` (`src/lib/orders/pricing.ts`) evaluates free-delivery eligibility strictly against `postCouponSubtotal = Math.max(0, itemsSellingSubtotal - couponItemDiscount)` across Cart, Checkout Step 3, and `POST /api/v1/orders/create` (keeping `SELF_PICKUP` and free-delivery waiver coupons like `OPENNOW` free). Added `experimental.staleTimes: { dynamic: 30, static: 180 }` in `next.config.ts` so Android hardware/browser Back restores dynamic routes from Client Cache without a full-page skeleton flash.
- **3-Tier Seller Plan & Feature-Gating Matrix (`US-18` — 2026-12-27):** Added `src/lib/plans/entitlements.ts` (`SellerPlan = 'FREE' | 'PRO' | 'ULTRA'`, `PLAN_RANK`, `DEFAULT_FEATURE_RULES`, pure `resolveEffectivePlan(store, now)` honoring `planOverride`/`planOverrideUntil`/`foundingSeller`, and `canUseFeature(store, key, config)` returning `{ allowed, reason?, requiredPlan, effectivePlan, quota? }`), server cache `src/lib/plans/entitlements.server.ts` (`plan_config/features`, zero extra buyer reads), Admin API `GET`/`PUT /api/v1/admin/plan-features` (`canManageSettings`), Admin UI `PlanFeaturesMatrixCard` (under Admin Settings → Business Rules), and reusable `PlanGateBadge`. All currently shipped live features default to `minPlan: 'FREE'`; planned scale-ops features default to `enabled: false`.
  - `public/manifest.json` (`"/"`) vs. `src/app/manifest.ts` (`"/en/"`) `start_url` mismatch.
  - `/account/settings` renders notification preferences instead of a profile editor.
  - `logger.server.ts` redaction regex misses `phoneNumber`, `ownerPhone`, `verifiedPhone`, `secondaryRecoveryEmail`, `assignedToEmail`, `reviewedByEmail`.
- **Dark-Mode Audit (2026-12-27):** Completed app-wide dark-mode surface and contrast audit across `src/app/` and `src/components/` covering hardcoded light hexes (`!bg-[#EEF4FF]`, `bg-[#F5F7FB]`, `bg-[#F8FAFC]`), light gradients, pastel status/alert/badge banners, Checkout Step 3 `GlowCard` Order Summary and savings pill, and light-banner text mismatches (Light Mode 100% unchanged). Follow-up fix (`BUG-04`/`BUG-05`/`CR-05`/`US-10`/`BUG-14`–`BUG-16`): replaced Checkout Step 3 mobile `GlowCard` `!bg-[#EEF4FF]` override with a clean `hd-glow-shell--prominent` container, darkened Cart closed/free-delivery banners, added `ProductImageGallery` (zero-dependency `scroll-snap` multi-image slider in uniform `#F7F7F5` frame), simplified `SmoothImage` (removed `decode()` blocking loop), auto-applied `f_auto,q_auto` in `resolveProductImage`, unblocked PDP recommendations fetch, persisted Seller Master selections across pagination (`Map`), and switched bulk-add to single batched `mode: 'bulk_import'` (preserving `images[]`) without the blocking blurred modal.

### Local SKU Image Pipeline (`CR-03` / `US-10` — Phase 1, Zero Prod Writes)

Resumable Python CLI in [scripts/catalog-images/pipeline.py](../scripts/catalog-images/pipeline.py) (`requests`, `pillow`, `rembg` pinned in [requirements.txt](../scripts/catalog-images/requirements.txt)) for preparing clean studio images locally before Phase 2 Cloudinary upload (`hylodirect/master-catalog/{masterItemId}/`):

- **Subcommands:**
  - `fetch --input <export.json> [--limit N] [--resume]` — Skips `res.cloudinary.com` items; queries **Open Food Facts → Open Beauty Facts → Open Products Facts** (exact GS1 barcode first, then `brand + name + pack size` fallback) with timeout/retry/backoff; saves Slot 1 (`image_front_url`) → `raw/{id}_front.*` and Slot 2 (`image_ingredients_url`/`image_nutrition_url`) → `raw/{id}_back.*`; rejects `< 400px` wide images; writes unmatched/low-res SKUs to `not_found.csv`.
  - `studio [--limit N] [--resume]` — Slot 1 hero runs `rembg` → transparent backup in `cutouts/{id}_front.png` → auto-trim → **76% scale** centered on **`1000×1000` `#F7F7F5`** + blurred elliptical contact shadow → `studio/{id}_1_hero.webp` (`quality=86`). Slot 2 back label skips background removal → conservative border trim → padded onto `1000×1000` `#F7F7F5` → `studio/{id}_2_back.webp` (`quality=86`).
  - `review [--batch-size 50]` — Generates static HTML contact sheets (`review/batch_01.html`, etc.) with Before / Studio After / Name / Barcode / Pack Size / Source API, persistent approve/reject checkboxes, and one-click **`Export approved.json`**.
- **Local Folder Layout (all gitignored):** `scripts/catalog-images/{raw,cutouts,studio,review}/`, `manifest.json`, `approved.json`, `not_found.csv`.
- **Phase 2 Batch Uploader ([scripts/catalog-images/upload.ts](../scripts/catalog-images/upload.ts)):** Zero-new-package signed Cloudinary REST uploader + Firestore `master_items` patcher. Defaults to `--dry-run`; requires `--apply` to mutate.
  - **Flags:** `--input <file-or-dir>` (defaults to `scripts/catalog-images/review/`, auto-merging & deduplicating all `approved*.json` files by `masterItemId`), `--dry-run` (default), `--apply`, `--batch-size 25`, `--limit N`, `--force` (re-upload existing `res.cloudinary.com` URLs).
  - **Targets & Safety:** Skips missing docs, existing Cloudinary URLs (unless `--force`), and missing local `heroPath` (`studio/{id}_1_hero.webp`). Uploads optional `backPath` if present to `hylodirect/master-catalog/{masterItemId}` as `1_hero` / `2_back` (`webp`, `f_auto,q_auto` delivery URLs). Patches `imageUrl`, `images`, `imageSource: "studio_pipeline"`, and `imagesUpdatedAt`.
  - **Rollback Report:** Writes `scripts/reports/catalog-upload-YYYY-MM-DD.json` recording previous `imageUrl`/`images`, new URLs, and per-item status (`dry_run`/`uploaded`/`skipped`/`error`).
- **Live Seller 3-Slot Submissions & Admin `Pending Images` Queue (`US-10`):**
  - **Schema (`store_items`):** Optional `submittedImages: { front?, back?, detail? }`, `imageSubmissionStatus: 'PENDING' | 'APPROVED' | 'REJECTED'`, `imageSubmissionNote`, `imageSubmissionUpdatedAt`. Live `imageUrl`/`images[]` (max 3 ordered) stay untouched until Admin approves.
  - **Seller UI (`SellerImageSubmissionSlots.tsx`):** Inside Edit Item modal; runs client HTML5 Canvas (`prepareSquareWebp`: rotate `0/90/180/270°`, `1:1` square, max `1000×1000` WebP `q=0.86`), uploads via signed `/api/v1/media/upload` to `hylodirect/seller-submissions/{storeId}/{storeItemId}` (ownership-checked server-side), saves via `POST /api/v1/vendor/image-submission`.
  - **Admin Queue (`AdminPendingImagesQueue.tsx` → `Approvals → Images`):** Backed by RBAC-guarded `GET`/`PATCH /api/v1/admin/image-submissions` (`APPROVE_STORE`, `PROMOTE_TO_MASTER`, `REJECT`) and `POST /api/v1/admin/enhance-image`. Offers dual-mode controls on Slot 1 (`front`) and Slot 3 (`detail`) while keeping Slot 2 (`back` / label) untouched:
    - **Normal Studio Shot (Free):** Strictly lazy-imports `@imgly/background-removal` on click, runs `compositeStudioHeroFromBlob` (`76%` on `1000×1000` `#F7F7F5` + blurred contact shadow), uploads via signed `/api/v1/media/upload`, graceful WASM/memory fallback.
    - **AI Studio Shot:** Calls `POST /api/v1/admin/enhance-image` (`GEMINI_API_KEY`, optional `GEMINI_IMAGE_MODEL` defaulting to `gemini-nano-banana-2.1`, atomic daily Firestore cap `system_limits/image_enhance_YYYY-MM-DD` via `AI_ENHANCE_DAILY_LIMIT=25` returning `429`), locked label-preserving prompt, uploads to `hylodirect/studio-enhanced/{storeItemId}/` (leaving seller original untouched), returns `{ enhancedUrl, remainingToday }` with mandatory verification reminder. Returns `503` if `GEMINI_API_KEY` is unset.
  - **Security:** `firestore.rules` already enforces `allow write: if false;` on both `store_items` and `master_items` — all mutations run through server Admin SDK routes (no `firestore.rules` redeploy needed).
- **Rollback Decision (`scripts/catalog-images/rollback.ts`):** Crowdsourced Open Facts `studio_pipeline` uploads were rolled back in favor of previous defaults until real/studio seller photos are approved & promoted via **`US-10`**. Reads latest `scripts/reports/catalog-upload-*.json` (`--dry-run` default, `--apply` batches `writeBatch` restores of `imageUrl`/`images` + `imageSource: 'rollback_default'`, optional `--delete-cloudinary`), writes `scripts/reports/catalog-rollback-YYYY-MM-DD.json`.
