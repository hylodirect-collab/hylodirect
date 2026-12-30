import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.BASE_URL || 'http://localhost:3000';

/**
 * Isolated Playwright config for the persona-driven QA harness (`qa/specs`).
 * Security guardrail: trace, screenshot, video, and HTML report artifacts are disabled
 * so synthetic credentials or typed values cannot leak into CI artifacts.
 */
export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 1,
  reporter: [['list']],
  timeout: 60_000,
  expect: {
    timeout: 12_000,
  },
  use: {
    baseURL,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [
    {
      name: 'ravi-shopper-kn',
      grep: /ravi-shopper-kn/,
      use: {
        ...devices['Galaxy S24'],
        browserName: 'chromium',
        locale: 'kn-IN',
        colorScheme: 'light',
        reducedMotion: 'no-preference',
      },
    },
    {
      name: 'meera-budget-phone',
      grep: /meera-budget-phone/,
      use: {
        ...devices['iPhone SE'],
        browserName: 'webkit',
        locale: 'en-IN',
        colorScheme: 'dark',
        reducedMotion: 'no-preference',
      },
    },
    {
      name: 'kiran-seller-mobile',
      grep: /kiran-seller-mobile/,
      use: {
        ...devices['Pixel 7'],
        browserName: 'chromium',
        locale: 'kn-IN',
        colorScheme: 'light',
        reducedMotion: 'reduce',
      },
    },
    {
      name: 'anita-keyboard-desktop',
      grep: /anita-keyboard-desktop/,
      use: {
        ...devices['Desktop Chrome'],
        browserName: 'chromium',
        locale: 'en-IN',
        colorScheme: 'light',
        reducedMotion: 'reduce',
      },
    },
  ],
});
