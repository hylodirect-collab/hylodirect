import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const SCREENSHOT_DIR = path.join(process.cwd(), 'tests', 'e2e', 'screenshots');

interface PageDiagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  unexpectedResponses: string[];
}

function attachDiagnostics(page: Page): PageDiagnostics {
  const diag: PageDiagnostics = {
    consoleErrors: [],
    pageErrors: [],
    unexpectedResponses: [],
  };

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Ignore browser-logged 401/403 messages emitted by expected unauthenticated probes
    if (/Failed to load resource: the server responded with a status of (401|403)\b/i.test(text)) {
      return;
    }
    // Ignore expected third-party Firebase Auth iframe storage-access warning in headless Chromium
    if (/requestStorageAccess:\s*Permission denied/i.test(text)) {
      return;
    }
    diag.consoleErrors.push(text);
  });

  page.on('pageerror', (err) => {
    diag.pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    const status = res.status();
    if (status < 400) return;
    const url = res.url();
    // Ignore expected unauthenticated session/profile/recommendation probes on public pages
    const isExpectedAuthProbe =
      (status === 401 || status === 403) &&
      /\/api\/v1\/(auth\/session|customer\/|admin\/|vendor\/|notifications)/i.test(url);
    if (isExpectedAuthProbe) return;
    diag.unexpectedResponses.push(`${status} ${url}`);
  });

  return diag;
}

function assertCleanDiagnostics(diag: PageDiagnostics, label: string) {
  expect(diag.pageErrors, `${label}: uncaught page errors`).toEqual([]);
  expect(diag.consoleErrors, `${label}: console errors`).toEqual([]);
  expect(diag.unexpectedResponses, `${label}: unexpected 4xx/5xx responses`).toEqual([]);
}

async function dismissIntroAndPrompts(page: Page) {
  // Handle optional launch animation overlay if shown on a fresh context
  const skipIntro = page.locator('.hd-launch-skip');
  if (await skipIntro.isVisible().catch(() => false)) {
    await skipIntro.click().catch(() => undefined);
  }
  await page
    .locator('.hd-launch-overlay')
    .waitFor({ state: 'hidden', timeout: 8_000 })
    .catch(() => undefined);

  // Wait briefly for client hydration prompts (Town Detection / Guest Prompt) to settle
  await page.waitForTimeout(350);

  // Dismiss optional Town Detection prompt card if visible
  const townClose = page.locator(
    'button[aria-label*="Close" i]:visible, button[aria-label*="Dismiss" i]:visible, button[aria-label*="ಮುಚ್ಚಿ"]:visible'
  );
  const closeCount = await townClose.count();
  for (let i = 0; i < Math.min(closeCount, 3); i++) {
    await townClose.nth(i).click({ timeout: 2_000 }).catch(() => undefined);
  }

  // Dismiss optional guest login prompt if visible so underlying controls are clickable
  const guestDialog = page.getByRole('dialog');
  if (await guestDialog.isVisible().catch(() => false)) {
    const maybeLater = guestDialog.getByRole('button', {
      name: /continue as guest|skip|later|close|ಮುಂದುವರಿಸಿ|ಬಿಟ್ಟುಬಿಡಿ|ಮುಚ್ಚಿ/i,
    });
    if ((await maybeLater.count()) > 0) {
      await maybeLater.first().click({ timeout: 2_000 }).catch(() => undefined);
    } else {
      await page.keyboard.press('Escape').catch(() => undefined);
    }
    await guestDialog.waitFor({ state: 'hidden', timeout: 3_000 }).catch(() => undefined);
  }
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${contextLabel}: horizontal overflow (${metrics.scrollWidth}px > ${metrics.innerWidth}px)`
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function saveScreenshot(page: Page, filename: string) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, filename), fullPage: false });
}

function isMobileProject(testInfo: TestInfo) {
  return testInfo.project.name === 'mobile-360';
}

test.describe('CR-50 Starter Smoke Suite', () => {
  test('1. Customer Home (/, /en, /kn) layout, category strip & sticky scroll', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    const mobile = isMobileProject(testInfo);

    // Pre-mark guest prompt dismissed for this session so screenshots stay unobstructed
    await page.addInitScript(() => {
      try {
        window.sessionStorage.setItem('hylodirect_guest_mode', '1');
      } catch {
        // ignore
      }
    });

    // Root route redirect / load
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.locator('header').first().waitFor({ state: 'visible', timeout: 15_000 });
    await dismissIntroAndPrompts(page);
    await assertNoHorizontalOverflow(page, 'Home /');

    // English Home
    await page.goto('/en', { waitUntil: 'domcontentloaded' });
    const strip = page.locator('section[aria-label="Quick categories"]');
    await expect(strip).toBeVisible({ timeout: 20_000 });
    await dismissIntroAndPrompts(page);
    await assertNoHorizontalOverflow(page, 'Home /en');

    // Validate compact single-row category tiles (no stretched wide tile or wrapping)
    const tileMetrics = await strip.evaluate((el) => {
      const items = Array.from(el.querySelectorAll('a, button')).filter((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && !node.getAttribute('aria-label')?.startsWith('Scroll categories');
      });
      const tops = items.map((n) => Math.round(n.getBoundingClientRect().top));
      const widths = items.map((n) => Math.round(n.getBoundingClientRect().width));
      return {
        count: items.length,
        minTop: Math.min(...tops),
        maxTop: Math.max(...tops),
        maxWidth: Math.max(...widths),
      };
    });

    expect(tileMetrics.count).toBeGreaterThanOrEqual(6);
    expect(tileMetrics.maxTop - tileMetrics.minTop, 'Category strip should stay single-row').toBeLessThanOrEqual(8);
    expect(tileMetrics.maxWidth, 'No tile should stretch overly wide').toBeLessThanOrEqual(mobile ? 90 : 120);

    await saveScreenshot(page, mobile ? 'home-mobile.png' : 'home-desktop.png');

    // Scroll down 160px and verify sticky collapsed bar becomes visible cleanly
    await page.evaluate(() => window.scrollTo({ top: 160, behavior: 'instant' }));
    await page.waitForTimeout(380);
    await assertNoHorizontalOverflow(page, 'Home /en scrolled');

    const collapsedBarState = await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll('div')).filter((div) => {
        const cls = div.className || '';
        return typeof cls === 'string' && cls.includes('hd-cat-strip-transition') && cls.includes('fixed');
      });
      if (candidates.length === 0) return { found: false, opacity: 0, height: 0, top: -1 };
      const bar = candidates[0];
      const style = window.getComputedStyle(bar);
      const rect = bar.getBoundingClientRect();
      return {
        found: true,
        opacity: Number(style.opacity),
        height: Math.round(rect.height),
        top: Math.round(rect.top),
      };
    });

    expect(collapsedBarState.found, 'Fixed sticky collapsed category bar should exist').toBe(true);
    expect(collapsedBarState.opacity, 'Collapsed sticky bar should be visible after scrollY=160').toBeGreaterThan(0.9);
    expect(collapsedBarState.top).toBeGreaterThanOrEqual(0);
    await saveScreenshot(page, mobile ? 'home-scrolled.png' : 'home-scrolled-desktop.png');

    // Kannada Home check
    await page.goto('/kn', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('header').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 20_000 });
    await dismissIntroAndPrompts(page);
    await assertNoHorizontalOverflow(page, 'Home /kn');

    assertCleanDiagnostics(diag, 'Customer Home');
  });

  test('2. Header Gear popover: Dark mode & Kannada toggle', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    const mobile = isMobileProject(testInfo);

    await page.addInitScript(() => {
      try {
        window.sessionStorage.setItem('hylodirect_guest_mode', '1');
      } catch {
        // ignore
      }
    });

    await page.goto('/en', { waitUntil: 'domcontentloaded' });
    const gearBtn = page.locator('header button[aria-haspopup="menu"]').first();
    await expect(gearBtn).toBeVisible({ timeout: 20_000 });
    await dismissIntroAndPrompts(page);
    await gearBtn.click();

    const menu = page.locator('header [role="menu"]').first();
    await expect(menu).toHaveAttribute('aria-hidden', 'false');

    // Toggle Dark mode
    const darkBtn = menu.getByRole('button', { name: 'Dark', exact: true });
    await expect(darkBtn).toBeEnabled();
    await darkBtn.click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);

    // Tap/click outside to close popover
    await page.locator('main').click({ position: { x: 16, y: 16 } });
    await expect(menu).toHaveAttribute('aria-hidden', 'true');
    await page.waitForTimeout(260);
    await saveScreenshot(page, mobile ? 'home-dark-mobile.png' : 'home-dark.png');

    // Switch to Kannada via Gear popover
    await gearBtn.click();
    await expect(menu).toHaveAttribute('aria-hidden', 'false');
    await menu.getByRole('button', { name: 'ಕನ್ನಡ', exact: true }).click();
    await page.waitForURL(/\/kn(\/|$|\?)/, { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'kn');
    await expect(page.locator('section[aria-label="ತ್ವರಿತ ವಿಭಾಗಗಳು"]')).toBeVisible({
      timeout: 20_000,
    });
    await dismissIntroAndPrompts(page);
    await assertNoHorizontalOverflow(page, 'Home /kn after toggle');

    if (mobile) {
      await saveScreenshot(page, 'home-kn-mobile.png');
    }

    assertCleanDiagnostics(diag, 'Header Gear Popover');
  });

  test('3. Categories explorer (/en/categories) split-pane & rail selection', async ({
    page,
  }, testInfo) => {
    const diag = attachDiagnostics(page);
    const mobile = isMobileProject(testInfo);

    await page.addInitScript(() => {
      try {
        window.sessionStorage.setItem('hylodirect_guest_mode', '1');
      } catch {
        // ignore
      }
    });

    await page.goto('/en/categories', { waitUntil: 'domcontentloaded' });
    const rail = page.locator('aside');
    await expect(rail).toBeVisible({ timeout: 20_000 });
    await dismissIntroAndPrompts(page);
    await assertNoHorizontalOverflow(page, 'Categories /en/categories');

    const railButtons = rail.locator('button');
    await expect(railButtons.nth(1)).toBeVisible({ timeout: 20_000 });
    const count = await railButtons.count();
    expect(count, 'Left category rail should contain at least 2 categories').toBeGreaterThanOrEqual(2);

    const heading = page.locator('main h2').first();
    const initialHeading = (await heading.textContent())?.trim() || '';

    // Select second category in left rail and confirm right pane updates
    await railButtons.nth(1).click();
    await page.waitForURL(/\/en\/categories\/[^/?#]+/, { timeout: 15_000 });
    await expect(heading).not.toHaveText(initialHeading, { timeout: 15_000 });
    await page.waitForTimeout(300);
    await assertNoHorizontalOverflow(page, 'Categories selected slug');

    await saveScreenshot(page, mobile ? 'explore-mobile.png' : 'explore-desktop.png');
    assertCleanDiagnostics(diag, 'Categories Explorer');
  });

  test('4. Town Hub (/en/town-hub) loads & switches tabs cleanly', async ({ page }, testInfo) => {
    const diag = attachDiagnostics(page);
    const mobile = isMobileProject(testInfo);

    await page.addInitScript(() => {
      try {
        window.sessionStorage.setItem('hylodirect_guest_mode', '1');
      } catch {
        // ignore
      }
    });

    await page.goto('/en/town-hub', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Updates', exact: true }).first()).toBeVisible({
      timeout: 20_000,
    });
    await dismissIntroAndPrompts(page);
    await assertNoHorizontalOverflow(page, 'Town Hub /en/town-hub');

    const tabs = ['Updates', 'Rentals', 'Flash Deals', 'Jobs', 'Events', 'Alerts'];
    for (const label of tabs) {
      const tabBtn = page.getByRole('button', { name: label, exact: true }).first();
      await expect(tabBtn, `Town Hub tab "${label}" should be visible`).toBeVisible();
      await tabBtn.click();
      await page.waitForTimeout(220);
      await assertNoHorizontalOverflow(page, `Town Hub tab ${label}`);
    }

    // Switch back to Updates before capturing screenshot
    await page.getByRole('button', { name: 'Updates', exact: true }).first().click();
    await page.waitForTimeout(250);
    if (mobile) {
      await saveScreenshot(page, 'town-hub-mobile.png');
    }

    assertCleanDiagnostics(diag, 'Town Hub');
  });

  test('5. Admin route (/en/admin) gracefully guards unauthenticated access', async ({ page }) => {
    test.skip(Boolean(process.env.PLAYWRIGHT_STORAGE_STATE), 'Skipped unauth guard check when storageState is provided');
    const diag = attachDiagnostics(page);

    await page.goto('/en/admin', { waitUntil: 'domcontentloaded' });
    await page.waitForURL(/\/(login|signin|admin)(\/|$|\?)/i, { timeout: 15_000 });
    await expect(page.locator('main').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await dismissIntroAndPrompts(page);

    const url = page.url();
    const redirectedToAuth = /\/(login|signin)(\/|$|\?)/i.test(url);
    const bodyText = ((await page.locator('body').textContent()) || '').trim();
    const showsGuardCopy = /sign in|log in|admin|access|unauthorized|permission|role/i.test(bodyText);

    expect(
      redirectedToAuth || showsGuardCopy,
      `Expected /en/admin to redirect to login or show auth guard copy (url=${url})`
    ).toBe(true);
    await assertNoHorizontalOverflow(page, 'Admin auth guard');

    assertCleanDiagnostics(diag, 'Admin Auth Guard');
  });
});
