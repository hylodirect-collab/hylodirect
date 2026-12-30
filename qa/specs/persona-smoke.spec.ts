import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import personasConfig from '../personas.json';
import {
  annotateKnownBug,
  annotateWatReport,
  attachWatNetworkDiagnostics,
  runWatChecks,
} from '../helpers/wat-checks';

// Credential-leak guardrail: disable trace, screenshot, and video artifacts even if invoked via another config.
test.use({
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});

interface PersonaDefinition {
  id: string;
  displayName: string;
  locale: string;
  appLocale: 'en' | 'kn';
  alternateAppLocale?: 'en' | 'kn';
  fontScale: number;
  colorScheme: 'light' | 'dark';
  reducedMotion: 'no-preference' | 'reduce';
  highContrast: boolean;
  townHubLabel?: string;
  expectedPlanCopy?: string[];
  credentialEnv?: {
    required: boolean;
    emailEnv?: string;
    passwordEnv?: string;
  };
}

const PERSONAS = personasConfig.personas as PersonaDefinition[];

function getPersona(id: string): PersonaDefinition {
  const found = PERSONAS.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Persona "${id}" not found in qa/personas.json`);
  }
  return found;
}

/**
 * Resilient locator helper following `getByTestId` -> `getByRole` -> `getByLabel` -> `getByText` priority.
 */
async function findFirstVisible(candidates: Locator[], timeoutMs = 4_000): Promise<Locator | null> {
  for (const candidate of candidates) {
    const first = candidate.first();
    if (await first.isVisible({ timeout: Math.max(500, Math.floor(timeoutMs / candidates.length)) }).catch(() => false)) {
      return first;
    }
  }
  return null;
}

async function applyPersonaPreferences(page: Page, persona: PersonaDefinition): Promise<void> {
  await page.emulateMedia({
    colorScheme: persona.colorScheme,
    reducedMotion: persona.reducedMotion,
    forcedColors: persona.highContrast ? 'active' : 'none',
    contrast: persona.highContrast ? 'more' : 'no-preference',
  });

  await page.addInitScript(
    ({ fontScale, colorScheme }) => {
      try {
        window.sessionStorage.setItem('hylodirect_guest_mode', '1');
        window.localStorage.setItem('theme', colorScheme);
      } catch {
        // ignore storage errors in restricted contexts
      }

      if (fontScale && fontScale !== 1) {
        const applyScale = () => {
          document.documentElement.style.fontSize = `${Math.round(fontScale * 100)}%`;
        };
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', applyScale, { once: true });
        } else {
          applyScale();
        }
      }
    },
    { fontScale: persona.fontScale, colorScheme: persona.colorScheme }
  );
}

async function dismissOptionalOverlays(page: Page): Promise<void> {
  const skipIntro = page.getByRole('button', { name: /skip|ಬಿಟ್ಟುಬಿಡಿ/i }).first();
  if (await skipIntro.isVisible().catch(() => false)) {
    await skipIntro.click().catch(() => undefined);
  }
  await page
    .locator('.hd-launch-overlay')
    .waitFor({ state: 'hidden', timeout: 8_000 })
    .catch(() => undefined);

  await page.waitForTimeout(300);

  // Dismiss optional guest login or town detection dialog if present (never hardcode a town name)
  const dialog = page.getByRole('dialog').first();
  if (await dialog.isVisible().catch(() => false)) {
    const dismissBtn = await findFirstVisible(
      [
        dialog.getByTestId('dismiss-modal'),
        dialog.getByRole('button', {
          name: /continue as guest|skip|later|close|ಮುಂದುವರಿಸಿ|ಬಿಟ್ಟುಬಿಡಿ|ಮುಚ್ಚಿ/i,
        }),
        dialog.getByLabel(/close|dismiss|ಮುಚ್ಚಿ/i),
      ],
      2_000
    );
    if (dismissBtn) {
      await dismissBtn.click().catch(() => undefined);
    } else {
      await page.keyboard.press('Escape').catch(() => undefined);
    }
    await dialog.waitFor({ state: 'hidden', timeout: 2_500 }).catch(() => undefined);
  }
}

async function auditAndAnnotate(
  page: Page,
  testInfo: TestInfo,
  diag: ReturnType<typeof attachWatNetworkDiagnostics>,
  label: string,
  checkFocus = false
): Promise<void> {
  const report = await runWatChecks(page, diag, { label, checkFocus });
  annotateWatReport(testInfo, label, report);
}

function getOptionalTownQuery(): string {
  const townId = (process.env.QA_TOWN_ID || '').trim();
  return townId ? `?town=${encodeURIComponent(townId)}` : '';
}

test.describe('Persona-Driven Mobile & Bilingual QA Smoke (WAT pattern)', () => {
  test('ravi-shopper-kn: browse storefront in Kannada at 200% font scale, switch EN | ಕನ್ನಡ, add to cart, stop before payment', async ({
    page,
  }, testInfo) => {
    const persona = getPersona('ravi-shopper-kn');
    const diag = attachWatNetworkDiagnostics(page);
    await applyPersonaPreferences(page, persona);

    try {
      await test.step('Intent: Land on a town storefront in Kannada without committing to a single town', async () => {
        await page.goto(`/${persona.appLocale}${getOptionalTownQuery()}`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(page.getByRole('banner').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'ravi:home-kn-200pct');
      });

      await test.step('Intent: Switch language between EN and ಕನ್ನಡ using resilient header controls', async () => {
        const settingsBtn = await findFirstVisible([
          page.getByTestId('header-settings-button'),
          page.getByRole('button', { name: /settings|menu|ಸೆಟ್ಟಿಂಗ್/i }),
          page.getByLabel(/settings|menu|ಸೆಟ್ಟಿಂಗ್/i),
        ]);

        if (settingsBtn) {
          await settingsBtn.click();
          const switchToEn = await findFirstVisible([
            page.getByTestId('lang-switch-en'),
            page.getByRole('button', { name: /^english$|^en$/i }),
            page.getByText(/^English$/i),
          ]);
          if (switchToEn) {
            await switchToEn.click();
            await page.waitForURL(/\/en(\/|$|\?)/, { timeout: 12_000 }).catch(() => {
              annotateKnownBug(testInfo, 'ravi: switching EN from Kannada header did not navigate to /en');
            });
            await dismissOptionalOverlays(page);
            await auditAndAnnotate(page, testInfo, diag, 'ravi:home-en-200pct');
          } else {
            annotateKnownBug(testInfo, 'ravi: English language option not found inside settings menu');
            await page.keyboard.press('Escape').catch(() => undefined);
          }
        } else {
          annotateKnownBug(testInfo, 'ravi: header settings/language menu trigger not visible at 200% font scale');
        }
      });

      await test.step('Intent: Navigate to catalog categories and attempt to add an available item to cart', async () => {
        await page.goto(`/${persona.appLocale}/categories`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);

        const addBtn = await findFirstVisible([
          page.getByTestId('add-to-cart-button'),
          page.getByRole('button', { name: /^add$|add to cart|ಸೇರಿಸಿ/i }),
          page.getByText(/^\+\s*add$/i),
        ]);

        if (addBtn) {
          await addBtn.click().catch(() => {
            annotateKnownBug(testInfo, 'ravi: Add button was visible but not clickable at 200% font scale');
          });
          await page.waitForTimeout(250);
        } else {
          annotateKnownBug(
            testInfo,
            'ravi: no direct Add button visible on categories landing (may require opening a store/product first)'
          );
        }

        await auditAndAnnotate(page, testInfo, diag, 'ravi:categories-kn-200pct');
      });

      await test.step('Intent: Inspect cart view and STOP strictly before any payment submission or UPI launch', async () => {
        await page.goto(`/${persona.appLocale}/cart`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'ravi:cart-before-payment');
        // Hard guardrail: NEVER click Pay, UPI App, Confirm Order, or "I've Paid".
      });

      expect(diag.pageErrors, 'Uncaught page errors during ravi-shopper-kn flow').toEqual([]);
    } finally {
      diag.detach();
    }
  });

  test('meera-budget-phone: inspect Seller onboarding, Starter/Growth/Power plans, and legal pages in dark mode', async ({
    page,
  }, testInfo) => {
    const persona = getPersona('meera-budget-phone');
    const diag = attachWatNetworkDiagnostics(page);
    await applyPersonaPreferences(page, persona);

    try {
      await test.step('Intent: Open Seller portal & verify Starter/Growth/Power plan copy on a small dark viewport', async () => {
        await page.goto(`/${persona.appLocale}/vendor`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);

        const plansTrigger = await findFirstVisible([
          page.getByTestId('seller-plans-pill'),
          page.getByRole('button', { name: /plans|ಯೋಜನೆ/i }),
          page.getByText(/plans/i),
        ]);
        if (plansTrigger) {
          await plansTrigger.click().catch(() => undefined);
          await page.waitForTimeout(300);
        }

        const bodyText = (await page.locator('body').textContent()) || '';
        for (const phrase of persona.expectedPlanCopy ?? []) {
          if (!new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(bodyText)) {
            annotateKnownBug(testInfo, `meera: expected plan copy "${phrase}" not visible on /${persona.appLocale}/vendor`);
          }
        }

        await auditAndAnnotate(page, testInfo, diag, 'meera:vendor-plans-dark');
      });

      await test.step('Intent: Confirm Seller onboarding entry route renders cleanly without overflow', async () => {
        await page.goto(`/${persona.appLocale}/vendor/onboarding`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'meera:vendor-onboarding-dark');
      });

      for (const legalPath of ['/privacy-policy', '/terms-of-service', '/delete-account']) {
        await test.step(`Intent: Read-only inspection of legal page ${legalPath} (stop before destructive actions)`, async () => {
          await page.goto(`/${persona.appLocale}${legalPath}`, { waitUntil: 'domcontentloaded' });
          await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
          await dismissOptionalOverlays(page);
          await auditAndAnnotate(page, testInfo, diag, `meera:legal${legalPath}`);
          // Hard guardrail: NEVER submit account deletion forms.
        });
      }

      expect(diag.pageErrors, 'Uncaught page errors during meera-budget-phone flow').toEqual([]);
    } finally {
      diag.detach();
    }
  });

  test('kiran-seller-mobile: walk Seller onboarding and Town Hub (ಟೌನ್ ಹಬ್) in Kannada high contrast for clipping', async ({
    page,
  }, testInfo) => {
    const persona = getPersona('kiran-seller-mobile');
    const diag = attachWatNetworkDiagnostics(page);
    await applyPersonaPreferences(page, persona);

    try {
      await test.step('Intent: Check Seller portal landing in Kannada high-contrast mode for clipped CTAs', async () => {
        await page.goto(`/${persona.appLocale}/vendor`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'kiran:vendor-kn-hc');
      });

      await test.step('Intent: Check Seller onboarding shell (use QA_SELLER_* env vars only if testing authenticated flows)', async () => {
        // Synthetic credentials are read from env vars only (never committed or traced).
        const hasSyntheticCreds = Boolean(process.env.QA_SELLER_EMAIL && process.env.QA_SELLER_PASSWORD);
        if (!hasSyntheticCreds) {
          testInfo.annotations.push({
            type: 'note',
            description: 'QA_SELLER_EMAIL / QA_SELLER_PASSWORD not set; running unauthenticated onboarding shell check.',
          });
        }
        await page.goto(`/${persona.appLocale}/vendor/onboarding`, { waitUntil: 'domcontentloaded' });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'kiran:vendor-onboarding-kn-hc');
      });

      await test.step('Intent: Inspect Town Hub (ಟೌನ್ ಹಬ್) tabs for Kannada truncation or horizontal overflow', async () => {
        await page.goto(`/${persona.appLocale}/town-hub${getOptionalTownQuery()}`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);

        const bodyText = (await page.locator('body').textContent()) || '';
        const hubLabel = persona.townHubLabel || 'ಟೌನ್ ಹಬ್';
        if (!bodyText.includes(hubLabel)) {
          annotateKnownBug(testInfo, `kiran: expected Town Hub label "${hubLabel}" not found on /${persona.appLocale}/town-hub`);
        }

        await auditAndAnnotate(page, testInfo, diag, 'kiran:town-hub-kn-hc', true);
      });

      expect(diag.pageErrors, 'Uncaught page errors during kiran-seller-mobile flow').toEqual([]);
    } finally {
      diag.detach();
    }
  });

  test('anita-keyboard-desktop: tab through primary navigation, search, and modals to flag lost focus', async ({
    page,
  }, testInfo) => {
    const persona = getPersona('anita-keyboard-desktop');
    const diag = attachWatNetworkDiagnostics(page);
    await applyPersonaPreferences(page, persona);

    try {
      await test.step('Intent: Load desktop Home with reduced motion and tab across primary navigation & search', async () => {
        await page.goto(`/${persona.appLocale}${getOptionalTownQuery()}`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(page.getByRole('banner').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'anita:home-desktop-kb', true);
      });

      await test.step('Intent: Open header menu/modal via keyboard and verify Escape returns focus cleanly', async () => {
        const searchControl = await findFirstVisible([
          page.getByTestId('global-search-input'),
          page.getByRole('searchbox'),
          page.getByLabel(/search/i),
        ]);

        if (searchControl) {
          await searchControl.focus();
          const isFocused = await searchControl.evaluate((el) => document.activeElement === el);
          if (!isFocused) {
            annotateKnownBug(testInfo, 'anita: search input did not accept programmatic keyboard focus');
          }
        } else {
          annotateKnownBug(testInfo, 'anita: no visible searchbox found via resilient locators');
        }

        const menuBtn = await findFirstVisible([
          page.getByTestId('header-settings-button'),
          page.getByRole('button', { name: /settings|menu/i }),
          page.getByLabel(/settings|menu/i),
        ]);

        if (menuBtn) {
          await menuBtn.focus();
          await page.keyboard.press('Enter');
          await page.waitForTimeout(200);
          await page.keyboard.press('Escape');
          await page.waitForTimeout(150);

          const returnedFocus = await page.evaluate(
            () => Boolean(document.activeElement && document.activeElement !== document.body)
          );
          if (!returnedFocus) {
            annotateKnownBug(testInfo, 'anita: closing header menu with Escape dropped focus to document.body');
          }
        }

        await auditAndAnnotate(page, testInfo, diag, 'anita:modal-escape-focus', false);
      });

      await test.step('Intent: Verify keyboard navigation & reduced-motion sanity on Town Hub', async () => {
        await page.goto(`/${persona.appLocale}/town-hub${getOptionalTownQuery()}`, {
          waitUntil: 'domcontentloaded',
        });
        await expect(page.getByRole('main').first()).toBeVisible({ timeout: 20_000 });
        await dismissOptionalOverlays(page);
        await auditAndAnnotate(page, testInfo, diag, 'anita:town-hub-desktop-kb', true);
      });

      expect(diag.pageErrors, 'Uncaught page errors during anita-keyboard-desktop flow').toEqual([]);
    } finally {
      diag.detach();
    }
  });
});
