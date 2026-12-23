# HyloDirect Offline Seller Lead Scraper & Normalizer

Isolated CLI/Docker toolkit for discovering local retail merchants using [`gosom/google-maps-scraper`](https://github.com/gosom/google-maps-scraper) (MIT License) and importing deduplicated leads into Firestore `seller_leads`.

> **Important:** This directory is intentionally isolated from Next.js/Vercel runtime bundles. Headless browser scraping must never run inside Vercel serverless routes.

## 1. Multi-Town Configuration
Each town has a JSON profile under `tools/lead-scraper/towns/<town>.json`:
- `city`: Canonical HyloDirect city ID (stamped onto every `seller_leads` doc, e.g., `shiggaon`)
- `pincodes`: Serviceable 6-digit pincodes (e.g., `["581205"]`)
- `lat`, `lng`, `radiusKm`: Geographic bounding circle for lead filtering
- `queries`: Bilingual EN + KN search queries mapped to HyloDirect verticals

Copy `towns/town.template.json` to add new towns without editing scripts.

## 2. Run Scraper via Docker
```bash
# Preview generated queries & docker command without running Docker
node tools/lead-scraper/run-scrape.mjs --town=shiggaon --print-only

# Execute scraping (writes raw CSV to gitignored tools/lead-scraper/data/leads/)
node tools/lead-scraper/run-scrape.mjs --town=shiggaon
```
Or run directly with Docker Compose:
```bash
cd tools/lead-scraper
docker compose up --abort-on-container-exit
```

## 3. Normalize, Deduplicate & Upsert to Firestore
Set Firebase Admin credentials in your shell (never commit keys):
```bash
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json
# OR set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
```

### Dry-Run Preview
```bash
node tools/lead-scraper/normalize-and-import.mjs --town=shiggaon --dry-run
```

### Weekly Incremental Refresh
Uses deterministic `placeId`-derived `leadId`, projected store deduplication (`.select('phone', 'place.googlePlaceId', ...)`), and skips leads already in `contacted` / `onboarding_started` / `converted` / `rejected` / `optedOut`:
```bash
node tools/lead-scraper/normalize-and-import.mjs --town=shiggaon --incremental
```

Optional priority flags:
- `--no-website` — import only merchants without a website
- `--min-rating=4.0` — require minimum Google rating

## 4. India DPDP Act & Anti-Spam Compliance
- Only publicly listed business contact details (shop name, address, public business phone, Maps URL) are indexed for B2B onboarding outreach.
- Every outbound invitation must identify HyloDirect clearly and provide an easy opt-out.
- Once `optedOut: true` or `leadStatus: 'rejected'` is recorded in Admin Console, all outreach actions are disabled and `--incremental` imports will never re-queue that merchant.
