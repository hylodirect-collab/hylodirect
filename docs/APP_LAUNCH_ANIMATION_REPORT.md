# HyloDirect – Production App Launch Animation Integration Report

## 1. Audit of Reference HTML & App Entry Points

### Reference HTML Analysis
- **Rendering Technique**: Inline SVG vector mark (`viewBox="0 0 96 112"`) paired with pure CSS keyframe animations. Zero external JS libraries (GSAP/Lottie/Framer), zero Canvas/WebGL loops, zero external font/image/CDN requests.
- **Asset Footprint**:
  - Inline SVG + component markup/styles: < 5 KB uncompressed (~1.6 KB gzipped/Brotli), eliminating network round trips on first load.
  - System sans-serif stack (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Kannada", sans-serif`) avoids external font-blocking requests.
- **Gaps Fixed for Production**:
  - Reference HTML looped infinitely (`3.5s ... infinite`) with `100% { opacity: 0 }` and had no dismissal or bootstrap coordination. Refactored into a deterministic single-pass `~1.45s` choreography (pin drop -> storefront pop -> swoosh draw -> wordmark & tagline reveal) with smooth settle/hold if bootstrap is still finishing and a `280ms` exit transition (`hd-launch-overlay--exiting`).
  - Removed inline `<style>` in `<head>` and moved all animations into `src/app/globals.css` with scoped `.hd-launch-*` rules, dark-mode support (`prefers-color-scheme: dark` and `.dark`), compact landscape layout (`@media (max-height: 500px) and (orientation: landscape)`), and `env(safe-area-inset-*)` notch padding.
  - Removed dynamic inline scripts from the app shell and used GPU-composited transforms (`translateY`, `scale`), `opacity`, and SVG `stroke-dashoffset` only, clearing `will-change` once `.hd-launch-overlay--settled` is reached.

### App Entry Point Audit
- All Customer (`/[locale]`, `/store/[storeId]`, `/checkout`, `/orders`, `/account`, `/wishlist`, `/login`), Store Owner (`/[locale]/vendor`, `/vendor/dashboard`), and Admin (`/[locale]/admin`) routes render inside `src/app/[locale]/layout.tsx`.
- PWA manifest (`src/app/manifest.ts` & `public/manifest.json`) configures `display: "standalone"`, `start_url: "/"`, and `#1E3A8A` / `#FFFFFF` branding tokens.
- Session bootstrap (`src/components/auth/AuthSessionProvider.tsx`) runs `fetch('/api/v1/auth/session')` asynchronously on mount while `PublicConfigProvider` (`src/components/common/PublicConfigProvider.tsx`) syncs public runtime config in parallel.
- Coordinating `AppLaunchProvider` with `AuthSessionProvider` (`if (!ready && !launchActive)`) ensures `<AppLaunchAnimation />` runs **in parallel** with auth/config bootstrapping without flashing `<HyloFullPageLoader />` beforehand or delaying SSR HTML hydration.

---

## 2. Implementation Architecture

- **Pure Lifecycle Policy** (`src/lib/launch/policy.ts`):
  - `resolveEffectiveLaunchMode`: resolves `auto | full | reduced | instant` against `prefers-reduced-motion: reduce`, low-memory/low-CPU devices (`deviceMemory <= 2` / `hardwareConcurrency <= 2`), and constrained networks (`saveData` / `2g` / `slow-2g`).
  - `detectHardReloadOnRoot`: detects cache-bypassing hard reloads of `/`, `/en`, or `/kn` while avoiding false triggers on normal same-session refreshes (`sessionStorage` key `hylodirect:launch_seen`).
  - `shouldPlayLaunchAnimation`: enforces cold start, PWA standalone boot, hard root reload, post-logout replay (`hylodirect:launch_force`), explicit query replay (`?replayLaunch=1` / `?launch=1`), and Admin runtime enable/disable toggle.
- **Reusable Component** (`src/components/common/AppLaunchAnimation.tsx`):
  - API: `onComplete`, `minDuration` (default `1200` ms), `maxDuration` (default `3200` ms), `mode`, `bootstrapReady`, `locale` (`en` / `kn`).
  - Automatically unmounts timers (`settleTimer`, `minTimer`, `maxTimer`, `skipTimer`, `exitTimer`) and `keydown` listeners cleanly.
- **Orchestrator & Error Isolation** (`src/components/common/AppLaunchOrchestrator.tsx`):
  - Wrapped in `LaunchAnimationErrorBoundary` so any unexpected rendering failure logs safely and hands off immediately to the app with zero user-visible breakage.
  - Mounted in `src/app/[locale]/layout.tsx` above `AuthSessionProvider` and reading cached/live config from `PublicConfigProvider`.
- **Admin Runtime Feature Flag** (`src/types/platform.ts`, `src/lib/platform/settings.server.ts`, `src/app/api/v1/admin/settings/route.ts`, `src/app/api/v1/config/public/route.ts`, `src/components/admin/PlatformSettingsManager.tsx`):
  - Configurable `launchAnimation: { enabled, mode, minDurationMs, maxDurationMs }` synced without redeployment plus an in-console **Replay Launch Animation** control.

---

## 3. Performance & First-Load Impact Analysis

| Aspect | Before Integration | After Integration |
|---|---|---|
| Initial SSR First Frame (Cold Start) | Blank/generic spinner box (`HyloFullPageLoader`) waiting on JS + `/api/v1/auth/session` | Branded inline SVG + wordmark visible on frame 0 (`z-[120]`), zero external requests |
| Additional Asset Network Requests | 0 external launch assets | 0 external requests (pure inline SVG + bundled CSS rules in `globals.css`) |
| Animated CSS Properties | Spinner pulse (`transform`, `opacity`, `stroke-dashoffset`) | GPU-composited `transform`, `opacity`, and SVG `stroke-dashoffset`; `will-change` cleared upon settle |
| Bootstrap Blocking | Auth session awaited sequentially before first view | Auth check and public config fetch run **in parallel** beneath overlay (`maxDuration: 3200ms` cap) |
| Low-End / Slow 3G Behavior | Full spinner animation regardless of hardware | Automatically switches to lightweight `220ms` static fade (`reduced`) when `saveData`, `2g`, `deviceMemory <= 2`, or `hardwareConcurrency <= 2` |

---

## 4. Accessibility Verification Notes

- **`prefers-reduced-motion: reduce`**: Both CSS (`@media (prefers-reduced-motion: reduce)`) and JS (`readLaunchEnvironmentSignals()`) switch immediately to a gentle `150ms–220ms` static fade with capped minimum display (`<= 650ms`) and zero translational bounce/drop/draw motion.
- **Screen Readers & Focus Hygiene**: Root container uses `role="region"` (never a focus-trapping `dialog`) with `<span className="sr-only" aria-live="polite">` announcing localized loading progress (`"Loading HyloDirect..."` / `"ಹೈಲೋಡೈರೆಕ್ಟ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ..."`), while decorative split SVG/wordmark nodes carry `aria-hidden="true"`.
- **Keyboard & Skip Control**: Pressing `Escape` or clicking/activating the Skip button (shown after `650ms`) transitions immediately to exit fade-out (`onComplete`).
- **Color Contrast & Flash Safety**: Light mode (`#16367d` & `#5a6782` on `#ffffff`) and dark mode (`#f8fafc` & `#cbd5e1` on `#090f20`/`#111c38`) exceed WCAG AA contrast ratios cleanly; zero rapid luminance flashes.

---

## 5. Verification Summary

- **Unit Tests (`node --test`)**: 4/4 passed cleanly covering `isRootEntryPath`, `isExplicitReplayQuery`, `resolveEffectiveLaunchMode` (`auto` reduced-motion, low-memory/low-CPU, slow network, and `instant`), and `shouldPlayLaunchAnimation` (cold start, deep links, same-session refresh suppression, hard reload of root, post-logout replay, and runtime feature flag override).
- **TypeScript, ESLint & Build**: `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors / 12 pre-existing warnings), and `npm run build` (Next.js 16.5.1 Turbopack build succeeded).
- **SSR Production Check (`next start -p 3105`)**: Verified HTTP `200` SSR output on `/en`, `/kn`, and `/en/vendor` with `.hd-launch-overlay`, tagline, and `aria-live="polite"` rendered cleanly from frame 0.
- **Scope Note**: Interactive multi-browser / mobile hardware visual capture (Chrome, iOS Safari, Android Chrome PWA install & throttling) and live Firestore Settings toggle persistence tests await reset of the Firebase Spark daily Firestore quota (or execution against Blaze/Emulator).
