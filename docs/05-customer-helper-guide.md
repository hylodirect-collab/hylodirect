# 05 — Customer Helper Guide

> **Friendly Shopper Guide:** Simple, clear instructions for ordering from trusted local shops in Shiggaon with HyloDirect.  
> **Where to Open:** `https://<your-domain>/en` (English) or `https://<your-domain>/kn` (ಕನ್ನಡ).

---

## Why Shop on HyloDirect?

- **Shiggaon's Local Shops, Directly:** Buy groceries, dairy, bakery, tiffins, farm fresh produce, medicines, hardware, and daily essentials from shops you already know.
- **Pay After Store Accepts:** Zero upfront payment when placing an order. The shop confirms your items first — **then** you pay directly.
- **20-Minute Protection:** If a shop doesn't respond within **20 minutes** (default), your order auto-cancels automatically so you are never stuck waiting.
- **Bilingual (`EN | ಕನ್ನಡ`):** Switch easily between English and Kannada anytime.

---

## 1. Browsing & Finding Products

- **Home Screen:** See nearby **Stores & Hotels**, daily deals, trending products, combo bundles, and category shortcuts.
- **Global Typography, Light-Default Theme & Smart Language Prompt:** Uses `Inter` + `Noto Sans Kannada` (`400/500/600/700`, `antialiased`), defaults to **Light Mode** with a softened halation-free **Dark Mode** toggle (`localStorage` key `theme`). Root `/` auto-resolves `NEXT_LOCALE` → browser `Accept-Language` → `en`; ambiguous/unmatched visits show a non-blocking one-time language prompt (`Continue in English` / `ಕನ್ನಡದಲ್ಲಿ ಮುಂದುವರಿಸಿ`) coordinated ahead of the Guest Sign-In Popup (deep links to `/en/...` or `/kn/...` are never blocked).
- **Customer Sign-In & Registration Page (`/login`, `/signin`, `/signup`):**
  - Minimal header (`HyloDirect / Shiggaon`, `44px+` **`Guest`** button, **`EN | ಕನ್ನಡ`** toggle) and slim value strip (`15–30 Min Delivery · Same Price` · `How ›`).
  - Above-the-fold auth card: **`Sign In`** | **`Create Account`** toggle (upfront required **Full Name** on registration saved to the customer profile after OTP verification), `Order from local shops` + 6-digit SMS OTP (`Continue →`), `OR` divider, side-by-side **`Google`** | **`Email`** buttons, linked Terms & Privacy Policy microcopy, and `Store Owner? Open Seller Portal →` link. After **`Sending OTP...`**, the 6 visual digit boxes appear immediately over a **single visible `maxLength={6}` overlay `<input name="one-time-code" autoComplete="one-time-code">`** (supporting native Gboard / Samsung / iOS 1-tap SMS suggestion chips) plus a **1-tap `Paste OTP` button**, transitioning into the round CSS spinner strictly for active verification (`Validating OTP...` → `Setting up your account...` → `Taking you to HyloDirect...`). *(Future WebOTP note: re-enable only after migrating to MSG91/2Factor DLT SMS templates ending with `@hylodirect.in #<code>`.)*
- **Initial-Landing Town Detection & Unserviceable Waitlist (`US-34`):** On first landing when no town is saved (`localStorage` key `hd_selected_town_v1`), a non-blocking bilingual pre-prompt (**`Detect my town`** / **`Choose manually`**) runs ahead of the Guest Sign-In Popup (priority: **Language → Town → Guest Login**). `Detect my town` uses Geolocation (`enableHighAccuracy: false`, `8s` timeout) + Google Maps Geocoder (or lightweight fallback + Shiggaon proximity check) and caches the result so repeat visits never spam Maps calls. Serviceable towns auto-select with a `Town set to <Town>` toast; unserviceable towns open a warm *"HyloDirect isn't live in `<Town>` yet!"* interest form (`town_waitlist` via `POST /api/v1/town-waitlist`, strict create-only rules with zero public reads) plus a **`Browse Shiggaon preview`** button.
  - Compact rounded hero card (`/images/customer-login-hero.webp` with dark gradient scrim + graceful fallback; `Same Shop Price · No Markups`, `Fresh from town shops in 15–30 min`), 3-column quick info row (`Pickup Code`, `Refer & ₹25`, `How It Works`), tabbed **Why HyloDirect?** comparison card (`vs. Visiting Shops` | `vs. Big Apps`, 3 concise rows each), 4 horizontal **Everything local, zero hassle** cards (`15–30 Min Local Delivery`, `Pay After Acceptance`, `4-Digit Pickup Code`, `Coupons & Referrals`), and footer (`HyloDirect Verified · Local stores · Pay after acceptance`).
- **Skippable Guest Sign-In Prompt:** First-time guests landing directly on Customer Home (`/{locale}`) — only **after** auth hydration completes and the launch splash finishes — see a welcoming bottom sheet (mobile) / modal (desktop) highlighting Wishlist, Live Order Tracking, Local Coupons, and 2-tap Reorders.
  - Tap **Sign In / Create Account** to open `/login` with a safe `returnTo` path.
  - Tap **Skip for now**, **`×`**, backdrop, or press **`Escape`** to browse freely as a guest. Dismissal is persisted for **24 hours** (`localStorage` key `hd_guest_login_prompt_v1` plus `sessionStorage` `hylodirect_guest_mode`), never flashes for signed-in users, and is skipped on deep-linked searches/categories or Seller/Partner/Admin routes.
  - Full accessibility: `aria-modal="true"`, focus moves inside on open, traps `Tab` / `Shift+Tab`, and restores focus on close.
- **Search & Voice Search:** Type what you need in English or Kannada (e.g., *"Rice"*, *"Nandini"*, *"ಅಕ್ಕಿ"*) — or tap the **Microphone** icon to speak your search (`en-IN` / `kn-IN`).
- **Stores Directory (`/stores`):** Filter by store type (Kirana, Hotels & Tiffins, Dairy & Bakery, Farm Fresh, Pharmacy, etc.) and see which shops are **Open Now**.
- **Categories (`/categories`):** Browse all items across shops side by side.
- **Switching `EN | ಕನ್ನಡ`:** Tap the **Language Switcher** (`EN | ಕನ್ನಡ`) to change the app language instantly. Your choice is saved automatically.

---

## 2. Comparing Variants & Saving Favorites

- **Variant Selection:** Many everyday products (like rice, oil, or milk) are grouped across pack sizes (`500g`, `1kg`, `5kg`) and multiple stores. Tap a product to compare **best price**, **MRP savings**, **delivery fee**, and **Open / Closed** status before adding to cart.
- **Quick Preview:** Tap a product card to preview stock badges (like *Low Stock* or *Out of Stock*), free-delivery progress, and add/remove items without leaving the page.
- **Product Page Live Cart Stepper & Price Compare:** On any product page (`/store/[storeId]/product/[itemId]`), tapping **`+ Add`** switches immediately into a live **`− <qty> +`** stepper synced with your cart count above a solid opaque bottom bar. Use the **Share** button or open the **Compare Price Online** drawer to check indicative Amazon / Flipkart / Meesho price estimates.
- **Wishlist (Heart Icon):** Tap the heart on items you buy often and find them later in **Account → Wishlist**.
- **Product Reviews:** To read or write a review for an item you bought, open that product's **detail page** (`/store/[storeId]/product/[itemId]`). Only verified delivered/completed buyers can post a review.
- **Workspace Back Navigation:** Tapping **Back** keeps you inside the Storefront workspace instead of dropping you back to the Account switcher; pressing Back twice within 2 seconds on the home screen exits cleanly after showing *"Press back again to exit"*.

---

## 3. Easy 3-Step Cart & Checkout

Tap **Cart** in the bottom bar to start checking out. Your screen guides you through **3 simple steps**:

### Step 1: `Cart & Coupons` (`1. ಬುಟ್ಟಿ & ಕೂಪನ್`)
- Review your items, MRP savings, and live stock status (HyloDirect checks stock automatically so you don't order unavailable items).
- Watch the **Free Delivery progress bar** to see how much more you need for free store delivery.
- Have a coupon code (like a welcome offer or your `REF...` referral reward)? Enter it in the **Coupon Box** and tap Apply.
  - *Good to know:* Coupons apply to regular items and do **not** stack on top of already-discounted **Combo Bundles**. Only one coupon can be used per order.
- If anything blocks checkout (like a closed store, out-of-stock item, or minimum order not met), a clear banner explains how to fix it right away.

### Step 2: `Delivery` (`2. ಡೆಲಿವರಿ`)
- **Choose How You Want Your Order:**
  - **Store Delivery:** Delivered to your home by the shop.
  - **Self-Pickup:** Pack & ready at the shop — **₹0 delivery fee!**
  - **Platform Delivery:** Shown only when runner delivery is enabled for your town and store.
- **Choose Your Delivery Address (2 Easy Options):**
  - Pick a **saved address** (tap the pencil icon to edit), OR
  - Tap **+ Add New Address** and drop your exact **map pin** using GPS or search.
- **Ordering for Family or Someone Else?**
  - Toggle **"Change recipient / phone for this order"** to enter a separate delivery contact name and number. It applies to **that order only** and never overwrites your account phone!
- **One-Time Phone OTP Verification:**
  - If your mobile number isn't verified yet, HyloDirect asks for a quick **one-time SMS OTP** inside Step 2. Once verified, you won't need to verify it again on future orders.

### Step 3: `Review` (`3. ದೃಢೀಕರಣ`)
- Double-check your items (with thumbnails, qty badges, and clean unit tags), address/pickup mode, and your soft blue (`#EEF4FF`) **Totals Summary** card showing coupon savings, delivery fee, platform fee (₹0 by default), and **Total Payable**.
- Look for the **"Pay After Store Accepts"** promise banner: *"Zero payment now — auto-cancels in 20 mins if no response."*
- Tap **Place Order**.

---

## 4. Tracking, Nudging, Cancelling & Picking Up

Open **Orders** in the bottom navigation bar. Orders are labeled with short sequential numbers like **`#A01`**, **`#A02`**, and you can filter by **All**, **Active**, **Pickup**, **Delivery**, **Cancelled**, or **Completed**.

### What Happens After You Place an Order?
1. **Pending Acceptance (`Awaiting Acceptance`):** The shop checks stock and has **20 minutes** (default) to accept.
   - Want a gentle reminder? Tap **Nudge Seller** (available once every **5 minutes**).
   - Changed your mind? Tap **Cancel Order** directly while it is still pending.
2. **Accepted (`Pay via UPI App` + Fallback Options & Live ETA):**
   - **Live Delivery / Pickup ETA:** Once accepted, your order card shows an estimated clock window (e.g., *Est. delivery 11:55 AM – 12:05 PM* or *Ready for pickup ~11:50 AM*) and live minutes remaining—calculated automatically from shop and delivery pin distance when available, or store defaults (and hidden on delivered, completed, or cancelled orders).
   - Tap the primary **`Pay via UPI App`** button to open PhonePe / GPay / Paytm pre-filled with the exact amount and a short clean order note (`Order #A01`).
   - If your UPI app declines the direct link, see the compact **"Other ways to pay"** box right beneath:
     - **Store UPI ID** with a one-tap **Copy UPI ID** button.
     - **Exact Payable Amount (`₹...`)** with a one-tap **Copy Amount** button.
     - **Payment QR Code** (shows the shop's verified Business QR if uploaded, or generates one from the order payment link) with a **Save QR** button so you can choose *"Upload from Gallery"* inside PhonePe/GPay on the same phone.
   - After paying (or choosing **Cash on Pickup** where enabled), tap **`I've Paid`** (with optional last 4 digits of your UTR) so the shop can confirm receipt (**Verified**). The UPI payment/QR card hides automatically once payment is **Verified** or once the order is **Delivered**, **Completed**, or **Cancelled**.
   - You'll also see a sticky bar at the top with quick **Copy UPI** / **Pay Now** actions and a WhatsApp link to message the shop (while payment is pending).
   - Editing or direct cancel is locked once the shop starts packing. Need to cancel? Tap **Request Cancellation** (1 request per order) — the shop can approve or decline it.
3. **Self-Pickup Handover (4-Digit OTP):**
   - When the status turns **Ready for Pickup**, your **4-digit Pickup OTP** appears on the order card.
   - Show or read this 4-digit code to the shopkeeper when collecting your bag so they can mark it **Completed**.
4. **Delivery Handover & 1–5 Star Rating:**
   - Once **Out for Delivery** arrives at your door, tap **Confirm Received** to mark the order **Completed** and unlock any referral rewards (if you forget, it completes automatically after **20 minutes**). Once completed, the card shows a clean **Delivered** confirmation strip.
   - On delivered/completed orders, tap **1–5 stars** (with an optional short comment) to submit your order rating.
5. **Quick Reorder & Support Tickets (`Raise Concern`):**
   - On any past order, tap **Reorder** to put the same items back in your cart in one tap.
   - Need help with any order (active, cancelled, or delivered)? Tap **`Raise Concern`**, choose a quick issue chip (like *Delay*, *Missing item*, *Damaged/expired*, *Wrong item*, or *Billing/UPI*), add details or an optional photo, and track replies in **Account → My Tickets** (and via the inline ticket badge on your order card).

---

## 5. Earn ₹25 Coupons with Referrals

Open **Account** and look for the gold-bordered **Referral Card**:

1. Copy your personal **Referral Code** (`HYL...`) or tap the **Share on WhatsApp** button.
2. When a **new friend** signs up using your link and completes their first order of **₹149 or more** (default minimum):
   - You unlock a **₹25 off coupon** (default, valid **60 days**, single-use, minimum order ₹149) right on your Referral Card!
   - You can earn up to **10 referral rewards** (default cap).
3. *Anti-fraud note:* Referrals between the same phone number or existing customers/orders do not qualify.

---

## 6. Frequently Asked Questions (FAQs)

**Q: Do I have to pay online when placing an order?**  
No! HyloDirect uses **"Pay After Store Accepts"**. You pay ₹0 online at checkout and pay the shop directly (UPI/cash) only after they confirm your order.

**Q: What if the shop doesn't respond?**  
You can tap **Nudge Seller** every 5 minutes. If the shop still doesn't accept within **20 minutes**, your order **auto-cancels** automatically and any coupon you used is restored.

**Q: Why didn't my coupon work on a Combo Bundle?**  
Combo Bundles already include special store savings, so extra coupons only apply to individual non-bundle items.

**Q: Can I order from two different shops at once?**  
Each order goes directly to one shop so they can pack, confirm, and receive payment cleanly. Place separate orders for different shops.

**Q: My address pin isn't finding my exact street.**  
Drag the map pin manually to your house or shop gate, add a clear **landmark** (e.g., *"Near Bus Stand"*), and tap Confirm Pin.

**Q: Why does HyloDirect ask for OTP once?**  
One-time phone verification stops fake orders and keeps local shops protected. Once verified, you stay verified!

**Q: What happens if someone misses orders repeatedly?**  
If an order is marked unreachable or pickup no-show **3 times within 30 days**, ordering is temporarily paused for **7 days** to protect local shops.

**Q: Where do I update my saved addresses, theme display, or notification settings?**  
HyloDirect defaults to **Light Mode**; open **Account → App Theme** to switch **Display Mode** between **Light** and **Dark** (saved across pages) or customize background styles. Open **Account → My Addresses** to manage map-pinned addresses and **Account → Notifications** for alerts.

**Q: Where do I get help with an order?**  
Tap **`Raise Concern`** directly on the order card to create a support ticket (`T01`…) and view store/admin replies under **Account → My Tickets**. You can also use the **WhatsApp** link on an active order to talk to the shop, or visit **Account → Help & Support** for team contact details.
