# HyloDirect Design System & UI Contract

> **Required Pre-Read for All UI/UX Work** (ahead of Town Hub Rollout `US-34`–`US-43`, building on `CR-18` global typography/tokens and `US-35` Today in Town / Verified Notice / Community Partner trust signals).
>
> **Owner:** Bloomlite Technologies (OPC) Private Limited
> **Audit Basis:** Read-only audit on **2026-12-29** across `src/app/globals.css`, `src/app/[locale]/layout.tsx`, `src/components/ui/glass-controls/*`, `src/components/common/*`, and 284 `.ts`/`.tsx` files in `src/components/` and `src/app/`.
> **Pre-Launch Policy (Clean-Slate):** Nothing is live in production yet. **Zero backward compatibility is required**—replace legacy tokens, dual names, glow shells, and hardcoded strings directly. Do **not** add shims, fallback CSS classes, or legacy `localStorage` aliases.
> **Multi-Town Rule:** Never hardcode a town name or PIN code in CSS tokens, component examples, placeholder copy, or theme IDs. All town-specific labels derive dynamically from `townId`.
> **Plan Naming Rule:** Reference subscription tiers exclusively as `starter` / `growth` / `power` (`Starter` / `Growth` / `Power`; Kannada: `ಸ್ಟಾರ್ಟರ್` / `ಗ್ರೋತ್` / `ಪವರ್`). Reserve `FREE` / `ಉಚಿತ` strictly for ₹0 pricing or promotional copy.

---

## 1. Benchmark Principles (Restraint Over Flash)

HyloDirect must feel like a **dependable civic & commerce utility**—calm, crisp, legible in Kannada and English on budget Android screens at `360px` width—never like a noisy social feed or generic AI-generated template.

| Reference | Borrow These Patterns | Leave Behind |
| --- | --- | --- |
| **Zepto / Blinkit** | Crisp neutral cards, a single urgency accent (amber), `tabular-nums` pricing, zero visual clutter. | Excessive rainbow promo badges, bouncy animations. |
| **NoBroker / OLX** | `aspect-[4/3]` photo-first listing cards, bold price hierarchy, compact spec pills, sticky Call/WhatsApp bar. | Dense text walls, multi-row competing CTAs. |
| **Nextdoor / Inshorts** | Calm editorial notice cards, anti-rumor verification signals, low-friction Report & Share affordances. | Algorithmic outrage feeds, unverified anonymous alerts. |
| **Grab / Gojek / PhonePe** | Compact 4-column icon/service grid, pinned bottom navigation (**Cart stays pinned** in Customer nav). | Nested carousels, floating badges overlapping nav labels. |
| **CRED / Zerodha** | `1px` hairline borders, flat tonal surface depth, strict `4px` spacing rhythm, instant micro-feedback. | Dark-only neon glassmorphism, spinning conic glow borders. |

---

## 2. Locked Design Tokens (Light-Default / Dark-Toggle)

All feature components **must** consume semantic tokens via CSS variables / Tailwind v4 `@theme` classes. **Raw arbitrary hex utilities** (e.g., `bg-[#1E3A8A]`, `text-[#0F172A]`, `border-[#E2E8F0]`) are **banned in feature components** and allowed only inside `:root` / `.dark` token definitions in `src/app/globals.css`.

### 2.1 Color & Surface Tokens

Light mode is the default (`color-scheme: light`); Dark mode is opt-in via the `.dark` class on `<html>` persisted in `localStorage` under the single canonical key `theme`. **One brand palette (Navy `#1E3A8A` + Amber `#F59E0B` on slate), two modes (Light default / Dark opt-in) — no decorative background/color theme pickers.**

| Role | CSS Variable | Tailwind Class (`@theme`) | Light Value | Dark Value | Notes |
| --- | --- | --- | --- | --- | --- |
| App canvas | `--hd-canvas` | `bg-canvas` | `#F8FAFC` | `#0F172A` | Halation-free slate base (no pure `#000`). |
| Card surface | `--hd-surface` | `bg-surface` | `#FFFFFF` | `#1E293B` | Flat tonal step above canvas. |
| Subtle surface | `--hd-surface-subtle` | `bg-surface-subtle` | `#F1F5F9` | `#172033` | Pill tracks, skeleton bases, input wells. |
| Hairline border | `--hd-line` | `border-line` | `#E2E8F0` | `#334155` | Default `1px` border on cards & dividers. |
| Strong border | `--hd-line-strong` | `border-line-strong` | `#CBD5E1` | `#475569` | Input hover, secondary button outline. |
| Primary ink | `--hd-ink` | `text-ink` | `#0F172A` | `#E2E8F0` | Headings, prices, key labels (WCAG AAA). |
| Secondary ink | `--hd-ink-secondary` | `text-ink-secondary` | `#475569` | `#CBD5E1` | Body copy, specs, timestamps (WCAG AA+). |
| Muted ink | `--hd-muted` | `text-muted` | `#64748B` | `#94A3B8` | **Fix:** current dark `#64748B` fails AA on `#1E293B`—raise to `#94A3B8`. |
| Brand primary (Navy) | `--hd-brand` | `bg-brand` / `text-brand` | `#1E3A8A` | `#93C5FD` (text) / `#2563EB` (fill) | Primary CTAs, active nav icon, trust header. |
| Brand hover | `--hd-brand-hover` | `bg-brand-hover` | `#14295F` | `#1D4ED8` | Pressed/hover fill for Navy buttons. |
| Urgency accent (Amber) | `--hd-accent` | `bg-accent` / `text-accent` | `#F59E0B` | `#FBBF24` | **Single urgency accent**: active indicator, expiry/notice highlight, high-priority badge. |
| Accent surface | `--hd-accent-surface` | `bg-accent-surface` | `#FFFBEB` | `rgb(120 53 15 / 32%)` | Warning/expiry strip background. |
| Accent ink | `--hd-accent-ink` | `text-accent-ink` | `#92400E` | `#FDE68A` | AA+ text on accent surface. |
| Success / Verified | `--hd-success` | `text-success` | `#047857` | `#34D399` | Open, Verified Notice, WhatsApp/Paid confirmations. |
| Success surface | `--hd-success-surface` | `bg-success-surface` | `#ECFDF5` | `rgb(6 78 59 / 34%)` | Pill background for verified/open states. |
| Danger / Alert | `--hd-danger` | `text-danger` | `#BE123C` | `#FDA4AF` | Expired/urgent alerts, destructive actions, error copy. |
| Danger surface | `--hd-danger-surface` | `bg-danger-surface` | `#FFF1F2` | `rgb(136 19 55 / 34%)` | Error/offline banner background. |
| Info | `--hd-info` | `text-info` | `#1D4ED8` | `#93C5FD` | Neutral civic info, water/traffic notices. |
| Info surface | `--hd-info-surface` | `bg-info-surface` | `#EFF6FF` | `rgb(30 58 138 / 36%)` | Notice info tint. |

> **Tailwind v4 Configuration Rule:** This repository uses CSS-first Tailwind v4 (`postcss.config.mjs` + `@theme` in `src/app/globals.css`). Do not introduce a `tailwind.config.js`. Expose semantic tokens inside `@theme inline` so utilities like `bg-surface`, `text-ink-secondary`, `border-line`, and `bg-brand` work natively in both Light and Dark modes.
>
> **Clean-Slate Token Removals:** All running conic-gradient glow CSS (`--glow-*`, `.hd-glow-shell*`, `GlowSystem.tsx`, `.hd-plan-glow-*`) and all decorative background/color theme pickers (`data-bg-theme`, `data-seller-bg-theme`, `SmartBackgroundSelector.tsx`, `smart-backgrounds.ts`, `uiAppearance`) have been deleted. One brand palette (Navy `#1E3A8A` + Amber `#F59E0B` on slate), two modes (Light default / Dark opt-in) — no decorative background/color theme pickers.

### 2.2 Typography (`Inter` + `Noto Sans Kannada`)

Fonts are loaded once in `src/app/[locale]/layout.tsx` via `next/font/google`:
- `Inter` (`--font-inter`, weights `400`, `500`, `600`, `700`)
- `Noto_Sans_Kannada` (`--font-kannada`, weights `400`, `500`, `600`, `700`)
- Applied via `--font-sans: var(--font-inter), var(--font-kannada), system-ui, -apple-system, sans-serif;`

| Style Role | Size | Weight | Line Height (EN) | Line Height (KN) | Usage Rules |
| --- | --- | --- | --- | --- | --- |
| Page Title | `1.25rem` (`text-xl`) | `700` (`font-bold`) | `1.3` | `1.45` | One per screen. Never `font-extrabold`/`font-black`. |
| Section Heading | `1rem` (`text-base`) | `600` (`font-semibold`) | `1.35` | `1.5` | Card group titles, bottom-sheet headers. |
| Body / Description | `0.875rem` (`text-sm`) | `400` (`font-normal`) | `1.5` | `1.6` | Primary readable text; mobile inputs always `16px` (`text-base`) to prevent iOS auto-zoom. |
| Meta / Caption / Pill | `0.75rem` (`text-xs`) | `500` (`font-medium`) | `1.35` | `1.5` | **Hard floor: `12px` (`text-xs`).** Ban `text-[9px]`, `text-[10px]`, `text-[11px]` on content/labels (sole exception: tiny unread dot count badge inside nav icons). |
| Numeric / Price / Timer | Context size | `600`–`700` | `1.25` | `1.3` | **`tabular-nums` mandatory** on all `₹` prices, rent/deposit ranges, stock counts, ratings, order IDs, and countdown timers. |

**Kannada Script Rules (Mandatory):**
- Set `lang="kn"` on `<html lang={locale}>` (already wired) and use `[&:lang(kn)]:leading-[1.55]` or explicit `leading-normal` / `leading-relaxed`—**never** `leading-none` or `leading-tight` on Kannada text, buttons, pills, or headings (Kannada *vattakshara* subscript ligatures clip vertically).
- Prefer `line-clamp-2` over single-line `truncate` on card titles and button labels when Kannada copy may wrap at `360px`.
- Always pair `min-w-0` on flex children holding Kannada strings so rows never overflow horizontally at `360px`.
- Do not mix uppercase tracking (`uppercase tracking-widest`) on Kannada labels—it breaks glyph spacing visually.

### 2.3 Spacing, Shape & Elevation

- **Strict `4px` Grid:** Use `p-3` (`12px`), `p-4` (`16px`), `gap-2` (`8px`), `gap-3` (`12px`), `gap-4` (`16px`). Page horizontal gutter: `px-3.5 sm:px-6`.
- **Canonical Radii:**
  - Cards & containers: `rounded-2xl` (`16px`)
  - Buttons, inputs, image frames: `rounded-xl` (`12px`)
  - Pills, avatars, status chips, unread dots: `rounded-full` (`9999px`)
  - Bottom sheets (mobile): `rounded-t-3xl sm:rounded-2xl`
- **Flat Tonal Depth Over Shadows:**
  - Resting cards: `border border-line bg-surface` (no shadow, or `shadow-2xs` max).
  - Sticky top/bottom chrome & floating sheets: `shadow-sm` / `shadow-lg` with `border-line`.
  - **Ban** `shadow-xl`, `shadow-2xl`, colored neon glows, and multi-stop decorative card gradients outside approved brand hero banners.

### 2.4 Icons & Motion

- **Single Icon Library:** `lucide-react` exclusively (`strokeWidth={1.75}` resting, `2` active/emphasis).
- **No Emojis in UI Chrome:** Remove emoji pictographs (`🎉`, `❤️`, etc.) from buttons, banners, footers, empty states, and status pills. Reserve brand marks (`HyloDirectLogo`, `AppLaunchAnimation`) for inline SVG; every UI icon (including Google sign-in mark as a small asset file) stays outside feature JSX.
- **Motion Contract:**
  - CSS-only transitions: `150ms–200ms cubic-bezier(0.22, 1, 0.36, 1)` (`ease-out`).
  - Tap feedback: `active:scale-[0.98]` on cards & buttons (standardize global `:active` to avoid conflicting `0.97`/`0.985`/`0.99` scales).
  - Skeletons: exact-geometry placeholders matching final card dimensions to prevent CLS (`layout shift < 0.05`).
  - Respect `prefers-reduced-motion: reduce` globally (already present in `globals.css`).

### 2.5 Viewport & Accessibility Hygiene

- Keep `viewportFit: 'cover'` and safe-area padding (`env(safe-area-inset-bottom)` / `top`).
- **Fix required in `src/app/[locale]/layout.tsx`:** Remove `maximumScale: 1, userScalable: false` from exported `viewport` (blocks pinch-to-zoom accessibility for older town users and Kannada readers). Rely on `16px` mobile inputs to avoid iOS focus zoom.

---

## 3. Editorial Trust & Standout Patterns (`US-35` & `US-39`)

These patterns differentiate HyloDirect from unverified classifieds and social groups.

### 3.1 `TodayInTownStrip` (Pinned Live Status Strip)

- **Purpose:** Scannable in **3 seconds every morning**; dynamically keyed by active `townId` (never hardcoded to a single town).
- **Placement:** Immediately below the Customer Home header/search bar (and pinned compact header inside `/town-hub`).
- **Anatomy:**
  - Single horizontal strip (`rounded-2xl border border-line bg-surface p-3`), `1` status dot (`bg-success` calm / `bg-accent` advisory / `bg-danger` urgent alert).
  - Header line: `{Town Name} · Today` + `tabular-nums` date/time (`29 Dec · 07:30 AM`) + chevron linking to `/town-hub/notices`.
  - Compact 1–2 line summary (or max 2 horizontally scrollable pills) showing active counts: e.g., `1 Power Update · 2 Market Rates · All Roads Clear`.
  - Calm **all-clear state** when 0 active alerts exist (never hide the strip completely or show an alarming empty box).

### 3.2 `VerifiedNoticeCard` Anatomy

Every official/verified town alert uses one calm, newspaper-crisp card layout:

1. **Top Row (Meta):** Category pill (`Power` | `Water` | `Market` | `Holiday` | `Traffic`) + **`Verified Notice`** badge (`BadgeCheck` icon + `bg-success-surface text-success border border-success/25`).
2. **Headline:** `text-base font-semibold text-ink` (`leading-[1.45]` for Kannada, max 2 lines).
3. **Summary Body:** `text-sm text-ink-secondary` (`leading-[1.55]`, scannable key time/area window with `tabular-nums`, e.g., `10:00 AM – 01:30 PM · Ward 4 & Market Road`).
4. **Trust Footer:** Exact published/updated timestamp (`tabular-nums`, IST) + optional `partnerCredit` / **Source / Reference line** (`Source: Town Utility Bulletin #...` or `Admin-Verified`).
5. **Low-Friction Utility Row:** Compact `Share` (opens WhatsApp Share Card) and `Report` (`Flag` icon → bottom sheet reason picker) — minimum `44px` tap targets.

| Notice Category | Icon (`lucide-react`) | Pill Surface (Light) | Pill Text (Light) |
| --- | --- | --- | --- |
| `Power` | `Zap` | `bg-accent-surface` | `text-accent-ink` |
| `Water` | `Droplets` | `bg-info-surface` | `text-info` |
| `Market` | `Store` | `bg-success-surface` | `text-success` |
| `Holiday` | `CalendarDays` | `bg-surface-subtle` | `text-ink-secondary` |
| `Traffic` | `TrafficCone` | `bg-danger-surface` | `text-danger` |

### 3.3 Community Partner Attribution (`partnerCredit`)

- Optional, rendered **only** on admin-approved local creator, reporter, or community-partner submissions.
- Single restrained line inside the card trust footer (no giant avatar banners or follower counts):
  - `Verified Notice · Shared by [Partner Name]` (with tiny `CheckCircle2` icon `h-3.5 w-3.5`).
  - Clicking opens partner disclosure in a compact `ActionBottomSheet` (no external profile feed).

### 3.4 Bilingual WhatsApp Share Card (`US-39`)

- **Goal:** Forwardable in local WhatsApp groups without looking spammy or rumor-like.
- **Aspect & Layout:** `1080×1080` (square) or `1200×630` (OG preview) newspaper-crisp card:
  - Top bar: `HyloDirect` wordmark + `{Town Name}` pill + `VERIFIED NOTICE` stamp (`#047857`).
  - Center: Category pill, high-contrast Kannada + English headline (no overlapping watermarks), exact date/time window (`tabular-nums`), and source line.
  - Bottom bar: Optional `Community Partner: [Name]` credit + canonical short link `hylodirect.../town-hub/...` (zero UTM clutter).
- **Text Fallback Share Payload:** Bilingual headline + 1-line summary + `Source:` + exact deep link to `/town-hub/...`.

---

## 4. 5-State Component Contract & Town Hub Primitives

Every screen and module built for **Town Hub (`US-34`–`US-43`)** **must** design and test all **5 states**:

| State | Mandatory Behavior |
| --- | --- |
| **1. Loading** | Exact-geometry skeleton (`ListingSkeleton` / shimmer) matching card height, photo ratio (`aspect-[4/3]`), and line count. Zero centered full-screen spinners on browse views. |
| **2. Empty** | Bilingual (`EN` / `KN`) headline + 1-line calm explanation + **1 primary CTA** (e.g., *Clear filters*, *Post a listing*, or *Switch town*). |
| **3. Populated** | Verified with **long Kannada titles**, **1 vs. 3 photos**, **wide `₹` price/deposit ranges** (`₹4,500 – ₹18,000/mo`), and optional `partnerCredit` at `360px` width with zero horizontal overflow. |
| **4. Inactive** | Terminal items (`Expired`, `Rented`, `Sold`, `Ended`): muted surface (`opacity-75`), grayscale/dimmed photo (`grayscale-[0.6]`), clear neutral/danger `StatusPill`, **primary Call/WhatsApp bar disabled or hidden** (keep Share/Save optional). |
| **5. Error / Offline** | Inline bordered notice card (`bg-danger-surface border-danger/25`) explaining what failed in plain bilingual copy + **1 `Retry` button** (`min-h-[44px]`). Never lose previously rendered items on background refresh failure. |

### 4.1 Required Town Hub Primitive Contracts

| Component | Props / Anatomy | Strict Visual & Ergonomic Rules |
| --- | --- | --- |
| `ListingCard` | `media[]`, `title`, `priceLabel`, `metaPills[]` (max 3), `area`, `status`, `expiresAt`, `partnerCredit?`, `onOpen` | `rounded-2xl border border-line bg-surface overflow-hidden`. `aspect-[4/3]` photo top, `p-3` content, bold `tabular-nums` price, max 2-line title (`leading-[1.5]` KN), compact pill specs. Inactive dims cleanly. |
| `ListingSkeleton` | `count?`, `layout?: 'grid' \| 'list'` | Exact geometry mirror of `ListingCard` (`aspect-[4/3]` block + 3 bar lines + footer chip). Uses `hd-skeleton` surface animation only. |
| `TodayInTownStrip` | `townId`, `townName`, `summary`, `severity`, `updatedAt`, `href` | Single compact card (`p-3`, `rounded-2xl`), 1 severity dot, `tabular-nums` timestamp, scannable in 3 seconds, calm all-clear default. |
| `VerifiedNoticeCard` | `category`, `title`, `body`, `windowText?`, `sourceLabel`, `verifiedAt`, `partnerCredit?`, `onShare`, `onReport` | Editorial card with category pill, `Verified Notice` badge, exact IST timestamp, source line, `44px` Share/Report buttons. Supports all 5 states. |
| `StatusPill` | `tone: 'brand' \| 'accent' \| 'success' \| 'danger' \| 'info' \| 'neutral'`, `label`, `icon?` | `rounded-full border px-2.5 py-0.5 text-xs font-medium` (never `< 12px`). One canonical primitive in `src/components/common/BrandUI.tsx`. |
| `ExpiryBadge` | `expiresAt`, `now`, `locale` | Computes relative remaining time (`Expires in 2d` / `Ends 6:00 PM`) in `tabular-nums`. Neutral `>48h`, `accent` `≤48h`, `danger` `≤6h` or `Expired`. |
| `ContactActionBar` | `phone?`, `whatsappUrl?`, `disabled?`, `inactiveLabel?`, `onCall`, `onWhatsApp` | Sticky bottom action bar (`pb-[max(0.75rem,env(safe-area-inset-bottom))]`), `border-t border-line bg-surface/95 backdrop-blur-sm`. Equal 2-column grid: `Call` (secondary outline) + `WhatsApp` (primary `bg-success text-white`), both `min-h-[48px]`. Disabled/replaced with status note when Inactive. |
| `MediaCarousel` | `images[]` (1–3+ WebP, **≤150 KB each**), `alt`, `priority?` | Locked `aspect-[4/3]` frame (`bg-surface-subtle`), native CSS `scroll-snap-x`, compact `1/3` pill counter (`tabular-nums`), dot indicators hidden when `images.length <= 1`, `loading="lazy"` after slide 1, placeholder SVG fallback on error. |
| `ActionBottomSheet` | `open`, `onClose`, `title`, `subtitle?`, `children`, `footer?` | **Thumb-friendly bottom sheet on mobile** (`items-end`, `rounded-t-3xl`, drag handle, safe-area inset, `useVisualViewportHeight`, `useBackDismiss`, focus trap, `Escape` close); centered `max-w-md rounded-2xl` on `sm:`+. Replace all centered-only mobile modals. |
| `EmptyState` | `icon`, `title`, `description`, `ctaLabel?`, `onCta?` | Centered calm block (`rounded-2xl border border-dashed border-line-strong bg-surface p-6 text-center`), single `lucide-react` icon inside `h-12 w-12 rounded-2xl bg-surface-subtle`, bilingual copy, **max 1 CTA** (`min-h-[44px]`). |
| `CodeDigitStrip` | `code`, `label`, `sublabel?`, `tone?`, `action?` | Soft-tinted rounded strip with individual boxed `tabular-nums` digit chips (`src/components/ui/CodeDigitStrip.tsx`). Shared by Order Pickup/Delivery OTP codes and Town Hub 4-digit Event RSVP passes (`US-42`). |
| `HeaderSettingsPopover` | `className?` | Anchored header Gear popover (`src/components/customer/HeaderSettingsPopover.tsx`) with instant **Language (`EN \| ಕನ್ನಡ`)** and **Display Mode (`Light \| Dark`, canonical `theme` key)** switches. Shared across Customer and Seller Portal headers. Closes on outside click, `Escape`, or route change; toggles `hd-theme-switching` for 2 frames for flash-free mode flips. |
| `FieldInfoTooltip` | `label`, `description` | Compact mobile-friendly `Info` icon button (`src/components/common/FieldInfoTooltip.tsx`) toggling a tap/hover popover (`Escape` / outside-tap dismiss, semantic tokens). Used beside non-obvious Admin Smart Campaigns and Seller Offers fields. |
| Campaigns & Seller Offers | `OfferWizardModal`, `PromotionalOffersManager`, `SellerBannersManager` | Admin Smart Campaigns use dynamic multi-select active Firestore `towns` chips (`All Active Towns` + `{townName} · {pincode}`) and a dynamic `categories` picker for `category_offer` (`targetCategoryIds`). Single & bulk Delete use `ActionBottomSheet`. Campaign counts align across Overview, Manager, and Customer carousel via date-window evaluation excluding `isDeleted` and `archived`. Seller **Offers & Promos** matches the same pattern: KPI strip, 1-tap offer templates, English-only inputs with server-side Kannada auto-translation, live mobile `EN \| ಕನ್ನಡ` preview, and compact `360px` single-row/bulk actions. |
| Category Sync & Empty Guard | `scripts/seed-categories.ts` | Idempotent category defaults (`src/lib/catalog/default-categories.ts`) supporting `--dry-run` / `--apply` and Admin `Sync Default Categories` (merges `Flowers & Pooja` with `pooja-daily-needs`). Customer Home uses a compact single-row strip (`6` mobile / `8` desktop, `36px–38px` icons, white active on Navy/Indigo-Navy, pinned `Town Hub` with urgent dot) powered by `src/lib/catalog/home-category-tiles.ts` keeping curated & `showOnHome` tiles visible even at `0` items (routing non-vertical tiles to `/{locale}/categories/{slug}` which renders calm `Coming soon in {townName}`), with a fixed GPU-composited `h-11` sticky pill bar (`scrollY > 72` / `< 24` hysteresis, `240ms cubic-bezier(0.22, 1, 0.36, 1)`). |

### 4.2 Mobile Ergonomics Checklist (`360px` Baseline)

- **Tap Targets:** Every interactive button, icon button, chip, tab, and link is **`44px–48px`** (`min-h-11` / `min-h-12` or `hd-hit-expand`).
- **Zero Horizontal Overflow:** Verify at `360×640` in both `en` and `kn` locales (`document.documentElement.scrollWidth <= 360`).
- **Bottom Nav Rule:** Customer `CustomerBottomDock` keeps `Cart` pinned with `tabular-nums` unread count; Town Hub slots cleanly into Home entry / category grid without displacing `Cart` or squeezing 6 cramped tabs.
- **Light + Dark Contrast:** Body text ≥ `4.5:1`, large text/UI icons ≥ `3:1` in **both** Light and Dark themes (spot-check `--hd-muted` and amber-on-white pills).

---

## 5. Audit Findings & Clean-Slate Sync Plan

### 5.1 Strengths to Keep as Baseline

| Area | Verified File(s) | Keep As-Is |
| --- | --- | --- |
| Bilingual font loading | `src/app/[locale]/layout.tsx` | `Inter` + `Noto_Sans_Kannada` (`400`–`700`) via `next/font/google`, `display: 'swap'`. |
| Light-default theme script | `src/app/[locale]/layout.tsx`, `ThemeModeSwitch.tsx` | Pre-hydration inline script prevents FOUC; Settings-only `ThemeModeSwitch` keeps headers calm. |
| Safe-area & back-dismiss sheets | `BrandedSelectionSheet.tsx`, `ConfirmModal.tsx` | Proper mobile bottom-sheet pattern (`rounded-t-3xl sm:rounded-2xl`), `useBackDismiss`, `useVisualViewportHeight`, focus trap. |
| Single icon library | `src/components/`, `src/app/` | `126` files use `lucide-react`; only `3` inline `<svg>` tags remain (`1` loader mark + `2` auth Google marks). |
| Pinned Cart dock | `src/components/customer/CustomerBottomDock.tsx` | 5-tab bar with `Cart` pinned, active indicator, `tabular-nums` counts, safe-area inset. |
| Reduced motion & 16px inputs | `src/app/globals.css` | Global `prefers-reduced-motion: reduce` guard and `16px` mobile input floor. |

### 5.2 Top Drift / Inconsistency Hotspots (Read-Only Grep Across 284 Files)

| Issue Type | Total Hits / Files | Top Offending Files (Count) | Severity |
| --- | --- | --- | --- |
| **Arbitrary hex in `className`** (`bg-[#...]`, `text-[#...]`, `border-[#...]`) | `2,404` / `136` files | `src/app/[locale]/login/page.tsx` (`98`), `src/components/vendor/StoreOwnerAuthPortal.tsx` (`97`), `src/components/vendor/VendorInventoryManager.tsx` (`96`), `src/components/admin/MasterItemManager.tsx` (`81`), `src/components/vendor/SellerOnboardingWizard.tsx` (`78`), `src/app/[locale]/checkout/page.tsx` (`70`), `src/app/[locale]/orders/page.tsx` (`58`) | **High** |
| **Heavy font weights** (`font-extrabold` / `font-black`) | `963` / `107` files | `VendorInventoryManager.tsx` (`58`), `checkout/page.tsx` (`44`), `VendorOperationalOverview.tsx` (`38`), `orders/page.tsx` (`33`), `StorefrontClient.tsx` (`28`), `admin/page.tsx` (`26`) | **High** |
| **Micro text below `12px`** (`text-[9px]`–`text-[11px]`) | `483` / `64` files | `VendorInventoryManager.tsx` (`62`), `StoreApprovalsManager.tsx` (`31`), `checkout/page.tsx` (`29`), `DiscoveryProductCard.tsx` (`23`), `CartPageClient.tsx` (`22`) | **High** |
| **Hardcoded `₹` lines without `tabular-nums`** | `148` of `150` lines / `33` files | `StoreTemplateCatalogue.tsx` (`19`), `VendorInventoryManager.tsx` (`11`), `ProductDetailClient.tsx` (`10`), `OfferWizardModal.tsx` (`8`), `VendorOperationalOverview.tsx` (`8`), `BundleBuilderModalOrPanel.tsx` (`8`) | **High** |
| **Hardcoded pilot town / PIN literals in UI** | `113` / `31` files | `DeliveryMapPickerModal.tsx` (`12`), `checkout/page.tsx` (`10`), `SellerOnboardingWizard.tsx` (`9`), `HomeStorefrontClient.tsx` (`9`), `TownDetectionPrompt.tsx` (`8`), `PublicConfigProvider.tsx` (`7`) | **High** |
| **Glow utilities & `GlowSystem`** | `104` / `18` files | `StoresDirectoryClient.tsx` (`13`), `GlowSystem.tsx` (`12`), `how-it-works/page.tsx` (`11`), `HowItWorksStrip.tsx` (`9`), `AdminOverviewPanel.tsx` (`8`) | **Medium** |
| **Tight/none `leading-*` (Kannada clipping risk)** | `63` / `28` files | `login/page.tsx` (`5`), `DiscoveryProductCard.tsx` (`5`), `StoreOwnerAuthPortal.tsx` (`4`), `vendor/dashboard/page.tsx` (`4`), `StorefrontClient.tsx` (`4`) | **Medium** |
| **Heavy shadows (`shadow-lg/xl/2xl`)** | `57` / `44` files | `VendorInventoryManager.tsx` (`3`), `PromotionalOffersManager.tsx` (`3`), `DeliveryMapPickerModal.tsx` (`3`), `CategoriesExplorerView.tsx` (`2`), `StickyActionSystem.tsx` (`2`) | **Medium** |
| **Decorative gradient utilities (`bg-gradient-to-*`)** | `34` / `18` files | `VendorPlanAndReferralCard.tsx` (`6`), `SellerAuthInfoSheet.tsx` (`4`), `StoreOwnerAuthPortal.tsx` (`3`), `login/page.tsx` (`3`) | **Medium** |
| **True emoji pictographs in UI chrome** (`❤️`, `🎉`) | `12` / `8` files | `PlatformSettingsManager.tsx` (`4`), `checkout/page.tsx` (`2`), `CartPageClient.tsx` (`1`), `HyloTrustFooter.tsx` (`1`), `AppLaunchAnimation.tsx` (`1`), `PublicConfigProvider.tsx` (`1`), API defaults (`2`) | **Low** |
| **Centered-only mobile modals** | `6` / `6` files | `MobileOtpWidget.tsx` (`1`), `StoreOnboardingProgressCard.tsx` (`1`), `VendorInventoryManager.tsx` (`1`), `AdminWorkspaceDialog.tsx` (`1`), `OfferWizardModal.tsx` (`1`), `PromotionalOffersManager.tsx` (`1`) | **Medium** |
| **Token/a11y bugs in root files** | Fixed in Batch 0 | ~~`globals.css`: dark `--hd-muted` (`#64748B`), town-named `data-bg-theme`, glow/alias CSS; `layout.tsx`: pinch-zoom lock, raw hex `<body>`, `hylodirect_theme`~~ (resolved `2026-12-29`). | **Done** |

> **Note on Plan Names:** Verified **0** case-sensitive `PRO` / `ULTRA` remnants in `src/components/` and `src/app/` after `CR-39` (`d65a745`). Keep all future UI/API code on `starter` / `growth` / `power` (`Starter` / `Growth` / `Power`, Kannada: `ಸ್ಟಾರ್ಟರ್` / `ಗ್ರೋತ್` / `ಪವರ್`).
> **Note on Inline SVGs:** `3` total across `3` files (`HyloLoaders.tsx` loader mark; `StoreOwnerAuthPortal.tsx` and `login/page.tsx` inline Google button SVGs—extract into a shared `GoogleMark` icon/asset).

### 5.3 Clean-Replacement Order (Core Screens + Town Hub Phase 1 `US-34`–`US-37`)

Execute cleanly in this sequence—no legacy shims:

1. **Batch 0 — Token Foundation (`CR-18` — Completed 2026-12-29):**
   - [x] Updated `src/app/globals.css` with semantic `@theme inline` tokens (all 19 Light/Dark tokens), raised dark `--hd-muted` to `#94A3B8`, deleted glow/legacy alias rules and all decorative background/color theme pickers (`data-bg-theme`, `data-seller-bg-theme`, `SmartBackgroundSelector.tsx`, `smart-backgrounds.ts`, `uiAppearance`), and standardized active press scale to `0.98`.
   - [x] Fixed `src/app/[locale]/layout.tsx` (removed `maximumScale: 1, userScalable: false`, replaced raw hex `<body>` classes with `bg-canvas text-ink`, dropped `hylodirect_theme` fallback across layout & `ThemeModeSwitch.tsx`).
   - [x] Removed `src/components/common/GlowSystem.tsx` and replaced all `Glow*` / `hd-glow-*` / `hd-plan-glow-*` usages across 17 files; added zero-runtime `src/lib/design-config.ts` (`STATUS_PILL_TONES`, `NOTICE_CATEGORY_STYLES`, `PLAN_BADGE_STYLES`), wired `StatusPill` to consume `STATUS_PILL_TONES` directly (removed obsolete `.hd-status-pill*` CSS), and added shared `ActionBottomSheet` + `EmptyState` primitives.
   - [x] *Resolved in Batch 3:* Renamed `StorefrontClient.tsx` local seller-color `--hd-accent` override to `--hd-store-accent`. Remaining `--hd-navy`/`--hd-saffron` refs in `PersonalizedShelvesSection.tsx` stay queued for cleanup.
2. **Batch 1 — Town Hub Phase 1 Primitives (`US-34`–`US-37` — Completed 2026-12-29):**
   - [x] Built pure, zero-hardcoded-copy primitives in `src/components/town-hub/ui/`: `TodayInTownStrip`, `VerifiedNoticeCard`, `MediaCarousel`, `ExpiryBadge`, `ListingCard`, `ListingSkeleton`, `ContactActionBar`, and `index.ts`.
   - [x] Reused `StatusPill`, `ActionBottomSheet`, `EmptyState`, and `NOTICE_CATEGORY_STYLES` from `src/lib/design-config.ts`; verified `0` raw hexes, `0` glows/heavy shadows, Kannada-safe line-heights (`1.5`–`1.6`), `text-xs` floor, max `font-bold`, and `tabular-nums` across all 5 states in Light & Dark.
3. **Batch 2 — Customer Home & Discovery (`HomeStorefrontClient.tsx`, `DiscoveryProductCard.tsx`, `StoresDirectoryClient.tsx`, `HowItWorksStrip.tsx`, `CustomerBottomDock.tsx` — Completed 2026-12-29):**
   - [x] Refined `CustomerBottomDock` into floating pill dock with pinned high-contrast right-side `Cart` action pill; added rotating localized search placeholders (`homeDiscovery`), mounted `TodayInTownStrip`, added compact `4×2` flat tile grid + 3-item featured strip + underline category tabs + circular chevron section headers; stripped all raw hexes, `font-extrabold`, tight `leading-*`, `<12px` micro-text, and hardcoded town/PIN literals across all 5 files (`136 → 0`).
4. **Batch 3 — Storefront & PDP (`StorefrontClient.tsx`, `StoreTemplateCatalogue.tsx`, `ProductDetailClient.tsx` — Completed 2026-12-29):**
   - [x] Renamed local seller-color `--hd-accent` → `--hd-store-accent`, switched PDP gallery to shared `MediaCarousel` (`aspect-[4/3]`, `1/N` `tabular-nums` counter), added `Pick 1` `StatusPill` on variant groups, added `tabular-nums` to every `₹` figure, and stripped all arbitrary hexes, `<12px` micro-text, `font-extrabold`, and tight `leading-*` (`100 → 0`).
5. **Batch 4 — Cart, Checkout & Orders (`CartPageClient.tsx`, `checkout/page.tsx`, `orders/page.tsx` — Completed 2026-12-29):**
   - [x] Replaced arbitrary hexes, `font-extrabold`/`font-black`, `<12px` micro-text, `shadow-2xl`, tight `leading-*`, emoji `🎉` chrome, and hardcoded town/PIN literals (`242 → 0`); wired `EmptyState` in Cart & Orders and upgraded Orders to a clean 2-tab underline switcher (`Active | Past`) with `StatusPill` counts; preserved all cart math, coupons, UPI/QR fallback, and terminal-state hiding rules.
6. **Batch 5 — Auth, Seller & Admin Cleanup (`login/page.tsx`, `StoreOwnerAuthPortal.tsx`, `VendorInventoryManager.tsx`, `PlatformSettingsManager.tsx`, `HyloTrustFooter.tsx` — Completed 2026-12-29):**
   - [x] Extracted shared `GoogleMark` (`src/components/common/GoogleMark.tsx`) removing duplicate inline SVGs from Customer & Seller auth screens; replaced all arbitrary hexes, hero multi-stop gradients, tight Kannada `leading-*`, `<12px` micro-text, `font-extrabold`/`font-black`, heavy shadows, emojis, and hardcoded town/PIN literals (`713 → 0`); added `tabular-nums` on `₹` pricing lines; migrated all 6 centered-only mobile modals (`MobileOtpWidget`, `StoreOnboardingProgressCard`, `VendorInventoryManager` CSV, `AdminWorkspaceDialog`, `OfferWizardModal` unsaved dialog, `PromotionalOffersManager` preview) to shared `ActionBottomSheet`.

---

## 6. Anti-AI-Slop PR Checklist (Mandatory Pass/Fail Gates)

Every future UI pull request (Town Hub or existing screens) must pass **all 7 gates**:

- [ ] **1. Zero Raw Hex & Zero Glows:** No `-[#...]` arbitrary color utilities, no `GlowCard`/`hd-glow-*`, no `shadow-xl`/`shadow-2xl`, and no decorative multi-stop card gradients.
- [ ] **2. Single Icon Set, Zero Chrome Emojis:** All UI icons come from `lucide-react` (`strokeWidth` `1.75` or `2`). No emoji pictographs in buttons, banners, pills, empty states, or footers.
- [ ] **3. Bilingual Typography & Numerals:** `text-xs` (`12px`) floor on all content/labels, max weight `font-bold` (`700`), Kannada line-height `1.45`–`1.6` (no `leading-none`/`leading-tight`), and `tabular-nums` on every `₹` figure, count, rating, ID, and timer.
- [ ] **4. Complete 5-State Contract:** `Loading` (exact-geometry skeleton), `Empty` (bilingual + 1 CTA), `Populated` (tested with long KN text, 1 vs. 3 photos, wide `₹` ranges), `Inactive` (muted + disabled contact), and `Error / Offline` (inline retry).
- [ ] **5. Mobile-First `360px` Ergonomics:** Zero horizontal overflow at `360px` in `en` and `kn`, `44px–48px` tap targets, thumb-friendly `ActionBottomSheet` on mobile (never centered-only modal), safe-area padding respected.
- [ ] **6. Multi-Town & Plan Hygiene:** Zero hardcoded town names or PIN codes; plan tiers use `starter` / `growth` / `power` (`Starter` / `Growth` / `Power`, KN: `ಸ್ಟಾರ್ಟರ್` / `ಗ್ರೋತ್` / `ಪವರ್`).
- [ ] **7. Light + Dark Verification:** Verified legible contrast (`≥ 4.5:1` body, `≥ 3:1` UI) in both Light (default) and Dark modes with `prefers-reduced-motion` honored.

---

## 7. Finalized UX Patterns (`CR-18`, `US-34`–`US-37`, `US-39`)

These calm, high-craft rules preserve the HyloDirect Navy (`#1E3A8A`) + Amber (`#F59E0B`) Light-default / Dark-toggle palette. Do **not** introduce 3D tile renders, tilted in-app cards, glowing orbs, confetti, or JS animation libraries.

1. **Core Craft Pillars:** Maintain strict `4px` grid spacing, calm layout rhythm, clear visual hierarchy, `Inter` + `Noto Sans Kannada` typography (`tabular-nums`, `12px` floor), and consistency across every screen.
2. **Home & Town Hub Shell:** Compact `4×2` soft-tinted tile grid (`1` short label per tile, flat borderless tint) + 3-item featured strip (`Town Hub`, `Flash Deals`, `Offers`). Section headers use left-aligned title/subtitle + right circular chevron (`>`). Keep a **floating pill bottom dock with `Cart` pinned** as the high-contrast right-side action pill (no duplicate floating circular cart button).
3. **Search & Category Rhythm:** Rotating contextual search placeholders + horizontal category icon tab strip with an active underline indicator. Render instant exact-geometry skeletons on tab/category switch (zero blank dark loaders).
4. **Storefront, Quick-Add & Variant Sheets:** Storefront hero with overlapping rounded info card and translucent circular `Back` / `Save` overlay buttons; horizontal voucher strip with `Claim` pill; 2-column product cards with bottom-right `+` quick-add updating the pinned Cart badge; grouped option rows using `Pick 1` / `Optional` neutral pills and `1px` dividers.
5. **Swipeable Listing Cards & Share Posters:** `aspect-[4/3]` photo carousel with `1/N` pill counter, top-right Save pill, bold `tabular-nums` price + crossed-out MRP + inline discount badge, and max `2` short trust checks (`Verified Notice`, `Store Delivery`, `Counter Pickup`). Reserve bold editorial/poster typography strictly for WhatsApp Share Cards (`US-39`).
6. **Minimalist Step Wizards (Onboarding & Posting):** Top bar with `<` back chevron, thin progress bar, and `1/5` `tabular-nums` counter; left-aligned question + 1-line helper; flat `1px` selectable option cards (Navy active border + filled checkmark, dimmed when max selection cap is hit); pinned full-width `Continue` pill.
7. **2-Tab Orders & Soft Empty States:** `Active | Past` underline tabs + centered `EmptyState` with `1` calm primary CTA (`min-h-[44px]`).
8. **Zero-Runtime Build-Time Config:** Split styling cleanly between `src/app/globals.css` (`@theme inline` static CSS variables + semantic `--color-*` utilities compiled at build time) and `src/lib/design-config.ts` (typed pure-static full Tailwind class maps: `STATUS_PILL_TONES`, `NOTICE_CATEGORY_STYLES`, `PLAN_BADGE_STYLES` — zero Firestore/API calls, zero React hooks/context/providers, zero dynamic template class strings). Canonical plan badge keys are strictly `'starter' | 'growth' | 'power'`; unknown keys fall back via `PLAN_BADGE_STYLES[key] ?? PLAN_BADGE_STYLES.starter`.

---

## 8. Firestore Read-Cost Guardrails (`CR-55`)

All new backend routes, server helpers, and client data hooks **must** follow these five permanent rules to stay comfortably inside Firestore's daily read budget:

1. **Always Bound Queries:** Every Firestore query must specify `.limit(...)` (default `15`–`30`, max `50` for interactive reads) and use `.select(...)` projections when full documents are not needed. Unbounded collection scans are prohibited.
2. **Cache Static & Catalog Collections:** Collections that change infrequently (`categories`, `cities`/`towns`, `plans`, `platform_config`, `public_stores`, `engagement_signals`) must use server TTL caching (`withMemoryTtlCache` + `unstable_cache`) with explicit tag invalidation on Admin writes — never busted by high-frequency order lifecycle events. Use appropriate HTTP `Cache-Control: public, s-maxage=..., stale-while-revalidate=...` headers on non-PII responses.
3. **Cheap Badge & Summary Counts:** Header badges and dashboard counters must use Firestore `.count()` aggregations or cached summary endpoints (never download full document lists just to compute an unread or active count).
4. **Deduplicate & Respect Visibility on Client:** Client hooks must deduplicate concurrent requests and cache responses with a stale-time TTL (e.g., `fetchJsonWithTtlCache`). Polling and focus/visibility refetches must check `document.visibilityState === 'visible'` and honor stale-time so rapid tab switching or background tabs never hammer Firestore.
5. **Verify Composite Indexes:** Every new query combining `where(...)` + `orderBy(...)` (or multiple equality + inequality/sort fields) must have its matching composite index added to `firestore.indexes.json` and include a safe `isFirestoreIndexError` fallback guard where applicable until deployment completes.

---

## 9. Scoped Expressive Surfaces, `TicketPassCard` & Gyms/Fitness (`US-44`)

- **Strict Isolation from Shopping:** All Shopping screens (`Home`, `Explore`, `Storefront`, `Cart`, `Checkout`, `Orders`) keep the locked Navy + Amber palette untouched. Module accents live strictly inside `[data-surface="town"]`, `[data-surface="fitness"]`, and `[data-module="updates"|"alerts"|"events"|"deals"|"rentals"|"jobs"|"buy_sell"|"gyms"]` in `src/app/globals.css` (Light default + Dark opt-in) with curated `.hd-hero-*` gradient fallbacks replacing blank gray `"No photo"` boxes.
- **Motion Discipline (`prefers-reduced-motion` safe, GPU `transform` + `opacity` only):**
  - Looping live motion is reserved strictly for `● Open Now` and **Urgent Alert** status dots/rails (`.hd-live-dot`, `.hd-alert-rail-breathe`).
  - Interaction motion covers staggered entrance (first 5 cards, `40ms` step), tactile `scale(0.985)` press (`.hd-press-surface`), bottom-sheet slide-up, and `TicketPassCard` pop-in (`scale(0.95) -> 1`) + checkmark pulse.
- **Shared `TicketPassCard` (`src/components/common/TicketPassCard.tsx`):** Perforated ticket-stub 4-digit pass card reusing `CodeDigitStrip` + copy button. Shared by **Gym Free Trial Passes** (`US-44`) and **Town Hub Event RSVP Passes** (`US-42`), and surfaced via **`ActivePassesRail`** at the top of Town Hub when the user is signed in.
- **Gyms & Fitness Collections (Isolated from `store_items`):**
  - `service_businesses`: public read on `status == 'active'`, owner read own, admin read all, client writes denied. Cached per `townId` (`3 min` server TTL + `s-maxage=120, stale-while-revalidate=300`, `.limit(20)`). Optional `instagram` handle/URL normalized server-side.
  - `service_leads`: default-deny client read/write (PII-protected); all trial bookings (`crypto.randomInt` 4-digit `passCode`), owner inbox reads (`.limit(20)`), and status updates (`booked | visited | converted | no_show`) execute via authenticated Admin SDK routes.
  - Owner Starter Portal: `/[locale]/partner/fitness` (English-only input + fail-soft `autoTranslateKn.ts`, reuses `HeaderSettingsPopover` & `FieldInfoTooltip`).
  - Admin Approval Queue: `AdminFitnessApprovalsPanel` mounted inside `AdminTownUpdatesManager` (`Town Hub | Gyms & Fitness` toggle) with idempotent `POST`/`DELETE /api/v1/admin/fitness/seed`.
