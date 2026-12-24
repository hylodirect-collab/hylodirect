---
name: mobile-first-ui-ux-standards
description: "Practical mobile-first UI and UX design standards distilled from real-world web and mobile app audits. Reference this skill when designing, building, or reviewing any web or mobile app interface."
---

# Mobile-First UI/UX Standards

Apply these rules whenever designing, refactoring, or reviewing any web app or mobile app—especially multi-role products (customer apps, partner/seller consoles, and admin dashboards) targeting `360px–412px` mobile screens first.

## 1. Above-the-Fold Discipline & Space Efficiency

* **Keep core action buttons visible without scrolling.** On primary creation forms, modals, and checkout steps, tighten spacing and group secondary inputs into collapsed accordions so primary CTAs (`Save Draft`, `Submit`, `Confirm`, `Next`) remain cleanly visible inside the initial viewport.

* **Fit containers snugly to the bottom dock.** On pages with fixed bottom navigation bars, size bounded scrollable containers dynamically (`flex-1 min-h-0` with exact dock + safe-area clearance) so persistent footers and pagination bars sit right above the dock—no half-clipped controls and no wasted blank gaps below.

* **Trim redundant chrome.**

  * Never repeat the active tab name as a second large heading directly underneath the tab bar.

  * Keep action toolbars slim and single-row (`h-9 text-xs`), avoiding tall stacked button blocks above lists.

  * Never duplicate primary action bars (e.g., placing `Approve` / `Reject` both at the top and bottom of the same card). Keep **one** unmistakable action bar.

* **Use full card width—eliminate dead columns.** Do not pin action buttons (`Edit`, `Delete`, `⋮`) in a side column that leaves empty whitespace beneath them. Use a compact 2-row horizontal layout:

  * **Row 1**: Identity (avatar/thumbnail, name, status pill) on the left + compact icon actions on the right.

  * **Row 2**: Metadata, inputs, pills, and controls flowing cleanly across the full card width.

## 2. Progressive Disclosure & Zero Clutter

* **Default accordions intelligently:**

  * **Open by default** when users need immediate value or verification (e.g., active offer banners when marketing drives discovery, selected delivery address details on checkout, essential product fields).

  * **Collapsed by default** for secondary or optional clutter (e.g., `Optional Details` containing brand, secondary language name, barcode, SKU code, long description, or custom image override; eligible/ineligible coupons drawer).

* **Consolidate overlapping controls into one path.** When a task can be framed two ways (e.g., *"select existing"* vs *"add new with map pin"*), merge them into a **single clear choice**—never show parallel `"Fill from pin"`, `"Edit address"`, `"Change location"`, and `"Add new"` widgets all fighting for attention.

* **Hide raw technical artifacts from everyday users.** Never display raw database IDs, internal UIDs, or decimal `lat, lng` coordinates in customer/partner headers when human-readable labels (`Shiggaon 581205`, `"Open in Google Maps ↗"`, or a tiny copyable ID pill) serve better.

* **Show one status badge per card.** Never repeat the same status twice (e.g., both `PENDING ACCEPTANCE` and `PENDING STORE ACCEPTANCE`).

* **Keep one visual asset standard when simpler works better.** If a logo alone represents entities cleanly across cards, headers, and approvals, drop noisy banner uploads that stretch, crop, or trigger false change diffs.

## 3. Cards, Lists, Grids & Variants

* **Group variants inside one card.** When multiple sizes or pack weights belong to the same base product (`1 kg`, `2 kg`, `5 kg`, `10 kg`), render **one product entry** with interactive variant pills that dynamically update price, MRP, discount badge, and cart stepper—in both Grid and List views.

* **Keep card heights equal and compact.**

  * Use `flex flex-col` on cards with `mt-auto` on the bottom price/CTA row.

  * **Float secondary icons** (`Heart`, status dots, `% OFF` badges) cleanly *inside* the image container—never waste an entire dedicated row below the image just for one icon.

  * Place variant chips in a single horizontal row (`flex-nowrap overflow-x-auto`) rather than stacking them vertically.

* **Choose layout density to match scan behavior:**

  * **Stores / rich entities with previews**: Prefer **one full-width compact row per entity** with a horizontally scrollable preview strip inside—far less cramped than dense `2×2` cards that truncate names.

  * **Catalog / browse products**: Compact `2–3` column grids so **at least 6 products** appear cleanly on landing; redesign List Views with crisp square thumbnails (`w-14`–`w-16`), short metadata, and non-truncated CTAs (`+ Add`, never `+ Add to B...`).

* **Keep sibling tabs visually consistent.** If `My Shelf` and `Master Catalogue` live under the same screen toggle, give both the exact same container style, filter density, round page-size chips (`10`, `20`, `50`), and persistent `Prev / Next` footer.

* **Show context-appropriate actions.** For example, show a compact store selector dropdown inside multi-store browse screens (`Categories`), while omitting it on curated single-pick feeds (`Popular Picks`) where clutter hurts conversion.

* **Eliminate wasted scroll in pickers.** Bound large catalogue pickers in compact scrollable containers (`min 5 items visible` before scrolling) with multi-select checkboxes and bulk actions (`Add Selected (X)`).

## 4. Mobile Touch, Scroll & Keyboard Safety

* **Prevent scroll-lock traps.**

  * Assign `touch-pan-y` to vertical lists and `overflow-x-auto touch-pan-x` strictly to horizontal child carousels.

  * **Never** leave `overscroll-contain` or `overscroll-y-none` on inner vertical list containers when users expect seamless momentum handoff to the outer page once they hit the bottom/top bound.

* **Never `autoFocus` search inputs inside dropdown bottom sheets.** Opening a filter/category/brand sheet should display the full list of options cleanly—trigger the soft keyboard **only** when the user explicitly taps the search box.

* **Anchor modals for soft keyboards.** Full-screen or tall input modals (map pickers, search sheets, availability/status note dialogs) must use top-anchored flexible layouts (`h-[100dvh] flex-col`, `max-h-[85dvh] overflow-y-auto`, and `visualViewport` awareness) so active inputs, live search results, and submit buttons are never hidden behind the mobile keyboard.

* **Close every overlay on outside tap & `Escape`.** Search suggestion overlays, notification popovers, and dropdown menus must always dismiss cleanly via click-outside / backdrop handlers (`mousedown` / `touchstart`) and the `Escape` key.

* **Never let narrow columns squeeze popovers.** Inside narrow `1/2` or `1/3` grid cards, open pickers/selectors in a **portal bottom sheet or full-width overlay**—never a tiny clipped inline popover that wraps text awkwardly.

## 5. Multi-Step Flows, Forms & Input Polish

* **Make step-based processes genuinely step-sized.** Every step of a 3-step checkout or onboarding wizard should fit cleanly without initial vertical scrolling, using collapsible accordions for optional/long details.

* **Keep persistent navigation strictly consistent across all steps.** If a flow uses a dedicated sticky bottom action bar (`Summary · ← Back · Primary CTA →`), hide the main app bottom nav dock on **all** steps of the flow—never show the nav dock on Step 1 and swap it out on Step 2.

* **Guard against accidental form submits & reloads.**

  * Every non-submit button inside or near a `<form>` (`Send OTP`, `Verify OTP`, `Review Order`, `Resend`, `Apply Coupon`, `Change Location`) **must** specify `type="button"` and `e.preventDefault()`.

  * A `Review` / `Next` step button must **only** advance local step state—only the explicit final confirmation button (`Confirm & Send Order`) may execute mutations.

* **Fix double-border focus glitches.** On composite inputs (prefix `+91` + phone input + checkmark icon), strip all native borders/outlines from the inner `<input>` (`border-0 outline-none focus:ring-0 bg-transparent`) and apply a single unified border + `focus-within:ring` solely on the outer container wrapper.

* **Filter before paginating.** Never paginate a full dataset and then hide excluded items on the client page (which creates empty or sparse Page 1s). Filter out already-added/excluded items **first**, then paginate the remaining results.

* **Use real, crisp mapping platforms.** If a configured platform API exists (e.g., Google Maps + Google Places), use it instead of unconfigured/low-detail free tiles; always call `invalidateSize()` on modal open, cap `maxNativeZoom` to prevent `"Map data not yet available"` grey tiles, and default to street maps where satellite coverage is sparse.

## 6. Trust, Real-Time Accuracy & State Integrity

* **One single source of truth for actionable counts & badges.** Dashboards, urgent banners, bottom-nav red badges, and filtered queues (`Action Needed`) must share the **exact same live predicate** (excluding cancelled, expired, SLA-timed-out, or completed records). **When zero real items remain, hide the urgent queue banner and clear the badge.**

* **Always sort operational lists newest-first.** Default Orders, Notifications, and Activity feeds to `createdAt` descending using a safe timestamp comparator (`Timestamp`, ISO string, or epoch ms).

* **Hide nonsensical actions based on lifecycle state.** Do not show `Reorder` on active/in-progress orders; show it only on completed, delivered, picked-up, cancelled, or rejected orders.

* **Isolate preview/read-only modes.** Store/page previews must hard-disable transactional actions (`+ Add`, `View Cart`, Checkout submit) with a clear non-blocking indicator.

* **Separate editable contact info from primary identity.** Allow users to edit a per-address/per-order delivery contact number without ever overwriting or re-verifying their primary account phone number.

* **Pre-flight checks before costly or irreversible steps.** Check account-uniqueness (e.g., phone already linked to another account) **before** sending SMS/OTP or starting resend timers.

* **Surface savings & protection clearly.** Show transparent total savings (item discounts + coupon savings), explain ineligible coupons cleanly (*"Add ₹X more to unlock"* + `T&C` link), and place clear reassurance copy (*"Pay only after acceptance"*, auto-cancel windows) right above final CTAs.

* **Audit diffs & destructive actions end-to-end.**

  * Never serialize untouched/empty optional upload fields as `"Removed"` in pending review diffs.

  * Wire destructive actions (`Delete Account`) to a confirmation dialog, verified backend deletion, immediate UI refresh, and clear success/error toast feedback—never fail silently.

## 7. Branded Feedback & Visual Craft

* **Replace silent button spinners with branded contextual loaders.** For high-stakes actions (placing orders, verifying OTP, submitting approvals, bulk adds, cancelling orders), show a graceful branded overlay/card with a clear contextual status message (*"Sending your order to the store..."*) while preventing double-taps.

* **Never let floating toasts block primary actions.** Place confirmation/reference toasts cleanly at the top (with dismiss `×` or auto-close) rather than floating over active buttons right above the bottom dock.

* **Use subtle motion to clarify hierarchy (respect `prefers-reduced-motion`).** Apply a soft shimmer sweep to active plan/membership cards with full lifecycle visibility (days left, activated date, expiry date, capacity bar), and progressively richer outer glow halos scaled by tier/value on upgrade cards.

* **Match icons to intent.** Double-check every modal header and action icon semantically (never show a red trash icon on an `Availability & Hours` toggle modal!).

## 8. Responsive, Multilingual & Copy Hygiene

* Verify zero horizontal overflow or right-edge card clipping at `360px` width (`w-full max-w-full min-w-0 box-border`, symmetric `px-4`).

* Keep search matching comprehensive (match **both** entities/stores AND items/products, with dedicated grouped result sections).

* Ensure translated/multi-script strings (e.g., Kannada, Hindi, Arabic) wrap gracefully inside pills, tabs, and buttons without clipping.

* Keep copy tight and typo-free (shorten truncated placeholders like `"Search ID, store, or phone..."`, prevent double symbols like `+ + Add SKU`, and eliminate nested parentheticals like `(Combo (3 items))` → `(3 items)`).

## 9. Pre-Ship UI/UX QA Checklist

Before marking any UI/UX task complete, verify:

 1. \[ \] **No clipping or overflow** at `360px` mobile width; pagination and footers clear the fixed bottom nav dock cleanly with no wasted gap.

 2. \[ \] **Primary CTAs visible without scrolling** on core forms and multi-step views.

 3. \[ \] **No scroll traps**; inner horizontal strips swipe smoothly without blocking vertical scroll, and vertical containers chain scroll naturally.

 4. \[ \] **No accidental keyboard popups** on dropdown sheets; search/map/note modals keep inputs & buttons visible above the mobile keyboard.

 5. \[ \] **All overlays dismiss** on outside tap and `Escape` key.

 6. \[ \] **Strict `type="button"`** on all non-submit buttons; `Review` steps never auto-submit; OTP/duplicate checks run *before* sending SMS.

 7. \[ \] **Live counts, badges, and lists match** a single unexpired/active predicate; empty urgent queues hide cleanly; lists sort newest-first.

 8. \[ \] **Multi-size variants grouped**, duplicate status/button rows removed, cards equal height with zero dead columns.

 9. \[ \] **Preview mode is read-only**; destructive actions show confirmation + backend success/error feedback.

10. \[ \] **Typecheck and production build pass** (`npm run build`), with root causes summarized clearly for every bug fixed.