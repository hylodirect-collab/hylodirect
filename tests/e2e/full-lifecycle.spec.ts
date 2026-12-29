import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const SCREENSHOT_DIR = path.join(process.cwd(), 'tests', 'e2e', 'screenshots');
const AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FS_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const APP_URL = process.env.BASE_URL || 'http://localhost:3000';

const LOCAL_HOST_RE = /^(127\.0\.0\.1|localhost):\d+$/;

function assertLocalEmulatorEnv() {
  if (!LOCAL_HOST_RE.test(AUTH_EMULATOR_HOST) || !LOCAL_HOST_RE.test(FS_EMULATOR_HOST)) {
    throw new Error(
      `REFUSED: E2E full-lifecycle requires local emulators (auth=${AUTH_EMULATOR_HOST}, fs=${FS_EMULATOR_HOST}).`
    );
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(APP_URL)) {
    throw new Error(`REFUSED: E2E full-lifecycle must target localhost (got ${APP_URL}).`);
  }
}

const DEMO_ACCOUNTS = {
  customer: { email: 'customer@demo.local', password: 'DemoPassword!23' },
  seller: { email: 'seller@demo.local', password: 'DemoPassword!23' },
  admin: { email: 'admin@demo.local', password: 'DemoPassword!23' },
} as const;

interface PageDiagnostics {
  pageErrors: string[];
  unexpectedResponses: string[];
  pilotTownRequests: string[];
}

function attachDiagnostics(page: Page): PageDiagnostics {
  const diag: PageDiagnostics = {
    pageErrors: [],
    unexpectedResponses: [],
    pilotTownRequests: [],
  };
  page.on('pageerror', (err) => diag.pageErrors.push(err.message));
  page.on('request', (req) => {
    const url = req.url();
    if (/(?:townId|cityId)=shiggaon\b/i.test(url)) {
      diag.pilotTownRequests.push(url);
    }
  });
  page.on('response', (res) => {
    const status = res.status();
    if (status < 400) return;
    const url = res.url();
    // Ignore expected unauthenticated probes before sign-in
    if ((status === 401 || status === 403) && /\/api\/v1\/(auth\/session|notifications)/i.test(url)) {
      return;
    }
    diag.unexpectedResponses.push(`${status} ${url}`);
  });
  return diag;
}

function assertCleanDiagnostics(diag: PageDiagnostics, label: string) {
  expect(diag.pageErrors, `${label}: uncaught page errors`).toEqual([]);
  expect(diag.unexpectedResponses, `${label}: unexpected 4xx/5xx responses`).toEqual([]);
  expect(
    diag.pilotTownRequests,
    `${label}: unexpected pilot town fallback requests`
  ).toEqual([]);
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const m = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    m.scrollWidth,
    `${label}: horizontal overflow (${m.scrollWidth}px > ${m.innerWidth}px)`
  ).toBeLessThanOrEqual(m.innerWidth);
}

async function saveMilestone(page: Page, name: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, name), fullPage: false });
}

async function signInViaEmulator(
  page: Page,
  request: APIRequestContext,
  account: { email: string; password: string }
) {
  assertLocalEmulatorEnv();
  const signInRes = await request.post(
    `http://${AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-api-key`,
    {
      data: {
        email: account.email,
        password: account.password,
        returnSecureToken: true,
      },
    }
  );
  expect(signInRes.ok(), `Auth emulator sign-in failed for ${account.email}`).toBe(true);
  const authData = (await signInRes.json()) as { idToken: string };
  expect(authData.idToken).toBeTruthy();

  // Navigate to app origin first so cookies & Same-Origin checks attach cleanly
  await page.goto('/en', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(200);

  const sessionResult = await page.evaluate(async (idToken) => {
    const res = await fetch('/api/v1/auth/session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      credentials: 'include',
    });
    return { status: res.status, ok: res.ok, body: await res.text() };
  }, authData.idToken);

  expect(
    sessionResult.ok,
    `Session exchange failed (${sessionResult.status}): ${sessionResult.body}`
  ).toBe(true);

  await page.evaluate(() => {
    try {
      window.sessionStorage.setItem('hylodirect_guest_mode', '1');
      window.localStorage.setItem(
        'hd_selected_town_v1',
        JSON.stringify({
          cityId: 'demo-town',
          townName: 'Demo Town',
          serviceable: true,
          resolvedAt: Date.now(),
        })
      );
    } catch {
      // ignore
    }
  });
}

test.describe.serial('CR-51 Local Emulator Full-Lifecycle Suite', () => {
  test.beforeAll(() => {
    assertLocalEmulatorEnv();
  });

  test('1. Customer Order Flow: Home -> Explore -> Cart -> Checkout (Pickup) -> OTP', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await signInViaEmulator(page, request, DEMO_ACCOUNTS.customer);

    // Home load + overflow check
    await page.goto('/en', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 20_000 });
    await assertNoHorizontalOverflow(page, 'Customer Home');

    // Explore / Categories load
    await page.goto('/en/categories', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('aside').first()).toBeVisible({ timeout: 20_000 });
    await assertNoHorizontalOverflow(page, 'Customer Categories');

    // Open demo store directly & add seeded item to cart
    await page.goto('/en/store/e2e-seller', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Demo Corner Mart').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Demo Sona Rice').first()).toBeVisible({ timeout: 15_000 });
    const addBtn = page.getByRole('button', { name: /^(?:\+\s*)?add$/i }).first();
    await expect(addBtn).toBeVisible({ timeout: 15_000 });
    await addBtn.click();
    // Wait until cart reflects the added item before navigating to /en/cart
    await expect(page.locator('body')).toContainText(/view cart|1\s*item|1\s*·\s*₹68/i, {
      timeout: 10_000,
    });

    // Cart -> Checkout
    await page.goto('/en/cart', { waitUntil: 'domcontentloaded' });
    await expect(
      page.getByText(/Demo Fresh Apples|Demo Sona Rice|Demo Bakery Rusk/i).first()
    ).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(page, 'Customer Cart');

    const checkoutLink = page
      .getByRole('link', { name: /continue|checkout|proceed/i })
      .or(page.getByRole('button', { name: /continue|checkout|proceed/i }))
      .first();
    await expect(checkoutLink).toBeVisible({ timeout: 15_000 });
    await checkoutLink.click();
    await expect(page).toHaveURL(/\/en\/checkout/i, { timeout: 15_000 });
    // Step 2 (Delivery): select Pickup radio/label (no address required), then Review Order
    const pickupOption = page
      .getByRole('radio', { name: /pickup/i })
      .or(page.getByText('Pickup', { exact: true }))
      .first();
    await expect(pickupOption).toBeVisible({ timeout: 20_000 });
    await pickupOption.click();

    const reviewBtn = page.getByRole('button', { name: /review order/i }).first();
    await expect(reviewBtn).toBeVisible({ timeout: 15_000 });
    await expect(reviewBtn).toBeEnabled({ timeout: 15_000 });
    await reviewBtn.click();

    // Step 3 (Review): Confirm & Send Order
    const confirmBtn = page
      .getByRole('button', { name: /confirm\s*&\s*send\s*order|place order/i })
      .first();
    await expect(confirmBtn).toBeVisible({ timeout: 15_000 });
    await expect(confirmBtn).toBeEnabled({ timeout: 15_000 });
    await confirmBtn.click();

    // Verify order confirmation / redirect to orders with boxed 4-digit Pickup OTP
    await expect(page).toHaveURL(/\/en\/orders/i, { timeout: 20_000 });
    await expect(page.getByText(/pickup|otp|code|received|awaiting/i).first()).toBeVisible({
      timeout: 15_000,
    });
    const orderText = (await page.locator('body').textContent()) || '';
    expect(orderText, 'Order view should display a 4-digit pickup code/OTP').toMatch(/\b\d\s*\d\s*\d\s*\d\b/);

    await saveMilestone(page, 'lifecycle-customer-order.png');
    await assertNoHorizontalOverflow(page, 'Customer Checkout/Order');
    assertCleanDiagnostics(diag, 'Customer Order Flow');
  });

  test('2. Seller Fulfillment Flow: My Shelf & Orders', async ({ page, request }) => {
    const diag = attachDiagnostics(page);
    await signInViaEmulator(page, request, DEMO_ACCOUNTS.seller);

    await page.goto('/en/vendor/dashboard', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 25_000 });
    await page.waitForTimeout(800);

    // Verify seeded store appears cleanly
    await expect(page.locator('body')).toContainText(/Demo Corner Mart|My Shelf|Orders|Catalog/i, {
      timeout: 20_000,
    });

    // Open My Shelf / Inventory if tab is visible
    const shelfBtn = page.getByRole('button', { name: /my shelf|inventory|catalog/i }).first();
    if (await shelfBtn.isVisible().catch(() => false)) {
      await shelfBtn.click();
      await page.waitForTimeout(500);
    }

    // Open Orders tab if visible
    const ordersBtn = page.getByRole('button', { name: /orders/i }).first();
    if (await ordersBtn.isVisible().catch(() => false)) {
      await ordersBtn.click();
      await page.waitForTimeout(600);
    }

    // Accept first pending order if present
    const acceptBtn = page.getByRole('button', { name: /^accept/i }).first();
    if (await acceptBtn.isVisible().catch(() => false)) {
      await acceptBtn.click();
      await page.waitForTimeout(500);
    }

    await saveMilestone(page, 'lifecycle-seller-dashboard.png');
    await assertNoHorizontalOverflow(page, 'Seller Dashboard');
    assertCleanDiagnostics(diag, 'Seller Fulfillment Flow');
  });

  test('3. Admin Console Flow: KPIs, Categories, Plans, Campaigns & Town Hub', async ({
    page,
    request,
  }) => {
    const diag = attachDiagnostics(page);
    await signInViaEmulator(page, request, DEMO_ACCOUNTS.admin);

    await page.goto('/en/admin', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 25_000 });
    await page.waitForTimeout(1200);

    // Verify KPIs render without NaN
    const bodyText = (await page.locator('body').textContent()) || '';
    expect(bodyText, 'Admin console should not display NaN KPI values').not.toMatch(/\bNaN\b/);

    // Probe key sections when visible
    for (const label of [/categories/i, /plans/i, /smart campaigns|offers/i, /town hub|town updates/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(450);
        const text = (await page.locator('body').textContent()) || '';
        expect(text).not.toMatch(/\bNaN\b/);
      }
    }

    await saveMilestone(page, 'lifecycle-admin-console.png');
    await assertNoHorizontalOverflow(page, 'Admin Console');
    assertCleanDiagnostics(diag, 'Admin Console Flow');
  });

  test('4. Town Hub Flow: Alert strip & Event RSVP 4-digit pass', async ({ page, request }) => {
    const diag = attachDiagnostics(page);
    await signInViaEmulator(page, request, DEMO_ACCOUNTS.customer);

    await page.goto('/en/town-hub?townId=demo-town', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);

    // Urgent alert seeded — verify strip surfaces danger urgent alert copy (NOT green "1 notices")
    const stripAlertText = page.getByText(/1 urgent alert active in Demo Town/i).first();
    await expect(stripAlertText).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(page, 'Town Hub Alerts');

    // Switch to Events tab & RSVP to sample event
    const eventsTab = page.getByRole('button', { name: 'Events', exact: true }).first();
    await expect(eventsTab).toBeVisible({ timeout: 15_000 });
    await eventsTab.click();
    await page.waitForTimeout(600);
    await expect(page.getByText('Demo Town Weekend Book Swap').first()).toBeVisible({
      timeout: 15_000,
    });

    const rsvpBtn = page.getByRole('button', { name: /i'm going|rsvp|going|join|view 4-digit pass/i }).first();
    await expect(rsvpBtn).toBeVisible({ timeout: 15_000 });
    await rsvpBtn.click();
    // Wait for the RSVP API response and 4-digit check-in pass modal/sheet
    await expect(page.getByRole('dialog').or(page.getByText(/pass|check-in/i)).first()).toBeVisible({
      timeout: 15_000,
    });
    const passText = (await page.locator('body').textContent()) || '';
    expect(passText).toMatch(/\b\d\s*\d\s*\d\s*\d\b/);

    await saveMilestone(page, 'lifecycle-town-hub-rsvp.png');
    await assertNoHorizontalOverflow(page, 'Town Hub Events RSVP');
    assertCleanDiagnostics(diag, 'Town Hub Flow');
  });
});
