# 04 — Seller (Store Partner) Helper Guide

> **Plain-Language Guide (Translation-Ready):** Written in short, simple English sentences so it can be translated directly into Kannada (`ಕನ್ನಡ`) for Shiggaon store owners.  
> **Where to Open:** Go to `https://<your-domain>/en/vendor` (or `/kn/vendor` for Kannada).

---

## Welcome to HyloDirect!

HyloDirect helps local shops in Shiggaon receive direct orders from nearby customers under **Founding Partner terms** (**0% Commission**, direct UPI to your own account after you accept — no 7–10 day settlement waits).

### Seller Sign-In & Registration Page (Canonical `/vendor`; `/partner`, `/seller`, `/vendor/login`, `/vendor/register` redirect here)
- **Minimal Header & Slim Launch Strip:** Top bar contains logo + `HyloDirect / Seller Portal`, compact **`EN | ಕನ್ನಡ`** switch, and circular `?` Help icon button (no 4-pill top utility bar). Directly beneath sits the slim **3px trailing running gradient border** strip (`3 Mo Growth Free · 0% Commission` · `Plans ›`, static under `prefers-reduced-motion`).
- **Above-the-Fold Auth Card & Seamless OTP:** 2-segment toggle (**`Seller Login`** | **`New Seller`** with upfront **Shop Name** (required) & optional **Owner Name** saved via `hd_pending_seller_signup_v1` to prefill onboarding), `Welcome back` mobile OTP input (`Send OTP →`), `OR` divider, and side-by-side **`Google`** | **`Email`** buttons (no duplicate sub-tabs or bottom channel links). Entering an existing seller's phone on **New Seller** calls rate-limited `POST /api/v1/auth/seller-lookup` (zero PII) and shows **`Welcome back, <name>`** on the OTP step, logging straight into the dashboard. `reconcile-phone` authenticates via Bearer ID token with a controlled `getIdToken(true)` retry (fixing unauthenticated CSRF errors). After **`Sending OTP...`**, the 6 visual digit boxes appear immediately over a **single visible `maxLength={6}` overlay `<input name="one-time-code" autoComplete="one-time-code" pattern="\d{6}">`** (`opacity-100 bg-transparent text-transparent caret-transparent`, enabling native Gboard / Samsung / iOS 1-tap SMS suggestion chips) plus a **1-tap `Paste OTP` button** (`navigator.clipboard.readText()` → extracts 6 digits & auto-verifies). Once 6 digits arrive or submit, the round CSS spinner runs strictly for active requests (`Validating OTP...` → `Refreshing your session...` → `Checking your store & access...` → `Opening your dashboard...`). *(Platform note — `BUG-26`: Firebase Phone Auth locks its SMS template to `<code> is your verification code for hylodirect.vercel.app.` without the W3C WebOTP origin-bound line, so `navigator.credentials.get({ otp })` was removed. If HyloDirect later migrates to a DLT-registered Indian SMS provider such as **MSG91** or **2Factor**, append `@hylodirect.in #<code>` as the last SMS line to re-enable true zero-tap WebOTP.)* Signed lead-claim links verify directly on `/vendor`. Raw Firebase errors are never shown — all auth errors map to friendly EN/KN messages.
- **Visual Hero, 3-Column Quick Row & Comparison Table:** Compact rounded hero card (`/images/seller-login-hero.webp` with dark gradient scrim + graceful gradient fallback), 3 equal quick-action cards (**`Plans ₹0–₹599`**, **`5-Min Guide`**, **`Seller Help`**) opening in-page `SellerAuthInfoSheet` drawers without losing form inputs, flat 3-column comparison table (**`Why switch to HyloDirect?`**: Commission `10–25%` vs `0%`, Payouts `7-day wait` vs `Instant UPI`, Local Boost `Paid ads` vs `3 Mo Growth Free`), 5 horizontal **Tools that protect your margins** cards (`Instant Direct UPI`, `5-Min Shelf Setup`, `Local Shiggaon Reach`, `Direct WhatsApp store sharing`, `Simple open/pause shop controls`), and seller footer (`Built for Shiggaon shopkeepers · Direct UPI · 0% commission`).

---

## 1. Getting Started (4 Simple Onboarding Steps)

When you sign in for the first time, HyloDirect opens the **Onboarding Wizard**:

1. **Mobile Number (OTP):**
   - Enter your 10-digit mobile number and verify it with the SMS OTP.
   - If your number is already verified on your account, this step is skipped automatically.
2. **Identity & Tax:**
   - Choose **GST Registered** (enter your 15-character GSTIN). Not sure of your GSTIN? Tap **"Don't know your GSTIN?"** to get help.
   - Or choose **No GST (PAN)** (enter your 10-character PAN and answer the quick exemption check).
3. **Store Details & Payout UPI:**
   - Enter your **Store Name** (English and Kannada if you like).
   - Set your **address, landmark, and map pin** so delivery customers find your shop easily.
   - Choose if you offer **Own Delivery**, **Self-Pickup**, or both.
   - Enter your **UPI ID** (example: `yourshop@upi`) where customers can pay after you accept.
   - *(Optional)* Upload your **Shop UPI QR (PhonePe / GPay / Paytm Business)** right beneath the UPI ID field (*"A verified Business QR reduces payment declines on PhonePe/GPay"*). You can preview, replace, or remove it anytime; uploads use HyloDirect's built-in media uploader.
4. **Go Live:**
   - Review your details and tap **Submit**.
   - Add at least **10 products** (the default minimum) so shoppers have a good shelf to browse.
   - Our team reviews and approves your shop. You will get a notification when you are live!

---

## 2. Store Logo, Cover Banner & Weekly Hours

Go to **Account** (bottom dock) → **Store Profile & Theme**:

- **Step 1 — Branding & Theme:** Upload your **Store Logo** and **Cover Banner**. Pick a clean storefront style (like Bazaar Grid or Ledger List), accent colour, tagline, and short shop story.
  - *Tip:* Use bright, square photos. HyloDirect shrinks images automatically so they load fast on mobile data.
- **Step 2 — Identity & Contact:** Update your shop name and contact phone.
- **Step 3 — Location & Hours:** Confirm your pin and set your **Weekly Hours** (e.g., Mon–Sat `08:00 AM – 09:00 PM`, Sun `09:00 AM – 08:00 PM`). You can also open this anytime by tapping the **Store Timings** quick-action tile on **Home**.
- **Step 4 — Fulfillment:** Set your **Delivery Fee**, **Free Delivery Minimum Order**, **Minimum Order Value**, and **Pickup Prep Time** (minutes).
- **Step 5 — Payments & Finish:** Check or update your payout **UPI ID** and optional **Shop UPI QR (PhonePe / GPay / Paytm Business)** (replace or remove anytime via the built-in uploader).

> **Important Note on Changes After Approval:**  
> Once your shop is live and approved, any edits you make to your name, phone, UPI ID, Shop UPI QR, hours, fees, address, logo, or banner go to **Admin Review** first. Your current shop stays **open and live** while the team checks your update.

---

## 3. Using the `Open` / `Closed` Toggle

Look at the top header of your Seller Dashboard. You will see a compact mobile header (`EN | ಕನ್ನಡ`, **Open / Closed** pill, and notifications bell) alongside your **Home** card, which shows your uploaded **Store Logo** (or the **HyloDirect logo** if none is uploaded yet) and your **2×2 Quick Actions** (`Add from Master`, `Create New SKU`, `Store Timings` showing today's hours, and `Profile & Theme`).

- Tap **Open** when your shop is taking orders.
- Tap **Closed** when you step out, shut early, or take a lunch break:
  - You can add a short **Closed Note** (example: *"Reopening at 4 PM"*).
  - If you turned on Weekly Hours, tick **Auto-resume at next opening time** so you never forget to reopen.
- Tap **Resume Schedule** anytime to go back to your automatic weekly timings.

> If your store is **Closed**, shoppers can browse your shelf, but they cannot place new orders.

---

## 4. Preview Mode (Check Your Shop Safely)

Go to **Account → Preview Store** (or tap Preview in Store Settings).

- You will see a **"Preview Mode (Unapproved Draft)"** banner at the top.
- Use it to see how your logo, theme, colours, and products look to shoppers — **even before approval**!
- **Preview Mode Rules:**
  - Customers **cannot** see your draft store.
  - Ordering and Add to Cart are **turned off** inside Preview Mode so no accidental test orders are placed.

---

## 5. Managing Your Inventory

Open the **Inventory** tab at the bottom. At the top you have a fixed 4-button action bar (**`Scan`**, **`SKU`** / **`+ Add SKU`**, **`Bundle`**, **`CSV`**) designed to fit mobile widths cleanly without horizontal scrolling, above the **two main tabs**:

- **My Shelf** — Products currently listed in your shop. Each shelf item card includes an **`Edit`** button (opens the full **Edit Item** modal with product photos, EN/KN descriptions, unit, category/brand, MRP, selling price, stock quantity, and barcode) plus inline compact **Price (`₹`)** and **`-10 | Qty | +10`** stepper controls.
- **Master Catalogue** — Ready-made common products (rice, oil, milk, soap, dal, spices) with photos and Kannada names already prepared, paired with compact inline **Price (`₹`)**, **`-10 | Qty | +10`** stepper, and **`Add`** controls in a single non-scrolling row.

### 5.1 Quick Add via Barcode Scanner (`Scan`) or Master Catalogue
1. Tap **Scan** to open the **Barcode Scanner** (`BarcodeScannerModal` with live camera scan + manual `6–18` digit fallback). Matched Master items let you confirm **Selling Price** and **Stock Qty** in one sheet; unmatched barcodes pre-fill **Create New SKU** without altering the active tab button styling.
2. Or tap **Master Catalogue**, search for the item (example: *"Toor Dal"* or *"Nandini"*), adjust the compact **Price (`₹`)** and **`-10 | Qty | +10`** stepper, and tap **Add** to put it on **My Shelf**.

### 5.2 Bulk Add (CSV)
1. Tap **CSV** in the 4-button action bar.
2. Choose **Bulk CSV Import** (paste lines in the format `masterItemId,mrp,sellingPrice,stockQty`).
3. You can also choose **Export Shelf CSV** to keep a backup of your prices and stock.

### 5.3 Add a Custom Product (`SKU` / `Add SKU`)
If a product is not in the Master Catalogue:
1. Tap **SKU** (`Add SKU` on wider screens).
2. Fill in the English name (and Kannada name if you have it), unit (`kg`, `g`, `L`, `ml`, `pcs`, `pack`), category, brand, optional barcode, and the aligned 3-column **MRP (`₹`)**, **Price (`₹`)**, and **Stock Qty** row.
3. Upload clear product photos.
4. Use the solid bottom action bar (**Save Draft** or **Submit for Review**) pinned above the dock — our team will match it or add it to the Master Catalogue after checking.

### 5.4 Create Bundles & Combos (`Bundle`)
1. Tap **Bundle** in the Inventory action bar.
2. Pick **2 to 12 items** from your shelf (example: *"Monthly Kitchen Kit"* or *"Tea + Rusk Combo"*).
3. Set a special **Bundle Price** lower than the combined MRP. Customers see how much they save!
4. *Note:* Store coupons do not apply on top of bundles, so your combo margin is protected.

### 5.5 Watch the Low Catalogue Banner
- If your shop has fewer than **10 active products** (default minimum), you will see an **amber warning banner** on Home and My Shelf.
- Add more items quickly from **Master Catalogue** so customers trust your store.

---

## 6. Accepting, Packing & Completing Orders

Open the **Orders** tab. New orders show a badge count and use short sequential display numbers (e.g., **`#A01`**, **`#A02`**) with clean status labels (**`Awaiting Acceptance`**, **`Accepted`**, **`Ready for Pickup`**, **`Out for Delivery`**, **`Delivered`**, **`Completed`**). When you run any status transition (`Accept & Lock Order`, `Reject Order`, `Mark Ready`, `Out for Delivery`, `Mark Delivered`), a contextual **HyloActionLoader** confirms progress clearly.

### Step-by-Step for Every New Order
1. **Check Stock Quickly:** You have **20 minutes** (or your town's set time) to respond before the order **auto-cancels** to protect the customer.
2. **Pack with Checklist Clarity:** Active order cards show bold quantity badges (`3×`), full item names, clean pack-size tags, and tap-to-tick packing checkboxes while you fill the bag.
3. **Accept or Reject:**
   - Everything available? Tap **Accept & Lock Order**. The customer now sees your UPI ID to pay you directly.
   - Out of stock? Tap **Reject Order** and pick/write a short reason so the customer can order from another shop.
4. **Contact Customer on WhatsApp (`wa.me`):** Tap the green **WhatsApp** icon on any active order to open `wa.me` with a pre-filled message containing `#A01` and the order total.
5. **Prepare & Dispatch:**
   - **Self-Pickup Order:** When the bag is packed, tap **Mark Ready**.
   - **Delivery Order:** When your boy leaves with the bag, tap **Out for Delivery**.
6. **Handover & Complete:**
   - **Self-Pickup (4-Digit OTP):** Ask the customer for the **4-digit Pickup OTP** shown on their phone. Enter those 4 digits and tap **Verify & Complete Order**. This proves the right person picked up the bag!
   - **Delivery Order:** Once handed over and payment confirmed, tap **Mark Delivered**. The customer taps **Confirm Received** to complete the order (and unlock referral rewards), or it completes automatically after **20 minutes**.

### Handling Customer Support Tickets
- Tap **Tickets** in the **Orders** header (or go to **Account → Support Tickets**) to view concerns raised by your store's customers (`T01`, `T02`, …).
- Reply directly in the ticket thread and tap **Mark Addressed** once resolved with the shopper.

### Special Situations
- **Customer Asks to Cancel (after you accepted):** Review the request. You can **Accept Cancellation** (stock goes back automatically) or **Decline Cancellation** with a short note (for example, if the food is already cooked or packed).
- **Customer Doesn't Answer / Doesn't Pick Up:**
  - For delivery: tap **Customer Unreachable** (`OUT_FOR_DELIVERY` orders).
  - For pickup: tap **Pickup No-Show** (`READY_FOR_PICKUP` orders).
  - Write a short note (at least 3 letters) explaining your call/wait attempt. Repeat no-shows automatically flag that account for ordering limits.

---

## 7. Understanding Dues, Limits & Auto-Pause

Open the **Home** tab to see your **Platform Dues** progress bar.

- **How Dues Work:** Each delivered or completed order adds:
  - **0% platform commission** on the item subtotal (defaults to `0%`; any future override is read safely from platform settings).
  - Plus any **platform delivery fee** (only if a HyloDirect runner was used).
- **Warning at 80%:** When your pending dues reach **80%** of your limit (default limit is **₹2,500**, so warning starts at **₹2,000**), the bar turns amber.
- **Auto-Pause at 100% (₹2,500):** If dues hit the full limit, your shop is **paused automatically** and hidden from shoppers until settled.
- **How to See Details:** Tap the dues bar to view your latest 10 ledger entries (`ledger_entries`).
- **How to Clear Dues:** Contact the HyloDirect Shiggaon team to settle by UPI/cash and share your transaction reference (UTR).

---

## 8. Choosing & Renewing Subscription Plans

Go to **Account → Plans & Billing**.

- **Starter Plan (Default):** ₹0 — up to **50 products** on My Shelf, standard search ranking (`1.0x`). *Get Your Shop Online.*
- **Growth Plan (Paid):** ₹399 for 30 days — up to **350 products** on My Shelf, **2.0x search boost** so your items appear higher in search results. *Most Popular for Local Shops — 3 Months Growth FREE launch offer.*
- **Power Plan (Paid):** ₹599 for 30 days — up to **1,000 products** on My Shelf, **3.0x top spotlight boost**, and priority onboarding support. *For Top-Rated & Busy Stores.*
- *(Note: Exact prices and limits are set by Admin and shown live on your screen.)*

**Good to Know:**
- **Shelf Limit:** If you hit your plan's product limit (e.g., 50/50), you cannot add new items until you remove old ones or upgrade.
- **3-Day Grace Period:** After a paid plan expires, you get **3 extra days** to renew before your shop moves back to the Starter limits and `1.0x` ranking. Existing products stay on your shelf, but adding new ones follows the Starter cap.
- **Paid Plan Activation:** Currently, paid plans are activated after our team verifies your payment reference. Contact HyloDirect support with your payment UTR.
- **Tip on Renewing:** Wait until close to your expiry date before renewing, as early renewal starts fresh from the activation day.

---

## 9. Refer Customers & Other Shops

Inside **Account → Plans & Billing**, find the **Refer Customers & Stores on WhatsApp** card:

- Copy your **Referral Code** (starts with `HYL...`) or tap the WhatsApp share button.
- When a **new shop** you referred gets **approved**, or a **new customer** completes their first qualifying order (default min ₹149), you earn:
  - **₹50 dues credit** (default) deducted from your pending dues, **plus**
  - **7 extra days** added to your plan (default), up to **10 rewards** per referrer.

---

## 10. Quick FAQ for Shiggaon Shop Owners

**Q: Do I need a GST number to join?**  
No. Small shops below GST thresholds can register with a **PAN card** and complete the quick exemption check.

**Q: Can I sell from my phone without a laptop?**  
Yes! HyloDirect is built mobile-first. You can manage orders, stock, prices, hours, and photos straight from your phone browser.

**Q: I forgot to turn my shop back on after closing.**  
Turn on **Weekly Hours** in **Store Profile & Theme → Location & Hours**, and tick **Auto-resume** when closing early.

**Q: Why did my new item count not increase when I added a product?**  
Check if you have reached your plan limit (e.g., 50 items on Starter) or if your custom SKU is waiting for Admin approval.

**Q: Why did an order disappear from my Pending list?**  
Orders that aren't accepted within **20 minutes** auto-cancel automatically so customers aren't kept waiting. Check the **Cancelled / Auto-Cancelled** filter in Orders.

**Q: A customer came for pickup but lost their OTP.**  
Ask them to open **Orders** in HyloDirect on their phone — the 4-digit OTP is shown right on their order card with a copy button.

**Q: Who do I contact if I need help?**  
Go to **Account → Help & Support** to see our current support phone and email.
