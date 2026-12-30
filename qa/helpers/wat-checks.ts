import type { Page, TestInfo } from '@playwright/test';

export type WatCheckId =
  | 'tap-target-min-24px'
  | 'accessible-name-and-label'
  | 'mobile-horizontal-overflow'
  | 'console-and-network-errors'
  | 'reduced-motion-and-focus-visibility';

export interface WatFinding {
  check: WatCheckId;
  severity: 'known_bug' | 'error';
  message: string;
  selector?: string;
  detail?: string;
}

export interface WatAuditReport {
  url: string;
  viewport: { width: number; height: number };
  findings: WatFinding[];
}

export interface WatNetworkDiagnostics {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  detach: () => void;
}

export interface WatDiagnosticsOptions {
  ignoreExpectedAuthProbes?: boolean;
}

export interface WatRunOptions {
  label?: string;
  minTapSizePx?: number;
  checkFocus?: boolean;
  sampleTabStops?: number;
  maxFindingsPerCheck?: number;
}

const DEFAULT_MIN_TAP_PX = 24;
const DEFAULT_MAX_FINDINGS = 12;

/**
 * Attach listeners for console errors, uncaught page errors, and failed network responses (>= 400).
 * Always call `detach()` in a finally block or at the end of a test to avoid duplicate listeners.
 */
export function attachWatNetworkDiagnostics(
  page: Page,
  options: WatDiagnosticsOptions = {}
): WatNetworkDiagnostics {
  const ignoreExpectedAuthProbes = options.ignoreExpectedAuthProbes ?? true;
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  const onConsole = (msg: import('@playwright/test').ConsoleMessage) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (
      ignoreExpectedAuthProbes &&
      /Failed to load resource: the server responded with a status of (401|403)\b/i.test(text)
    ) {
      return;
    }
    if (/requestStorageAccess:\s*Permission denied/i.test(text)) {
      return;
    }
    consoleErrors.push(text.slice(0, 240));
  };

  const onPageError = (err: Error) => {
    pageErrors.push((err.message || String(err)).slice(0, 240));
  };

  const onResponse = (res: import('@playwright/test').Response) => {
    const status = res.status();
    if (status < 400) return;
    const url = res.url();
    if (
      ignoreExpectedAuthProbes &&
      (status === 401 || status === 403) &&
      /\/api\/v1\/(auth\/session|customer\/|admin\/|vendor\/|notifications)/i.test(url)
    ) {
      return;
    }
    failedRequests.push(`${status} ${url.slice(0, 200)}`);
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);

  return {
    consoleErrors,
    pageErrors,
    failedRequests,
    detach: () => {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('response', onResponse);
    },
  };
}

/**
 * Check 1: Flag visible interactive tap targets smaller than `minTapSizePx × minTapSizePx` (default 24×24 px).
 */
export async function checkTapTargets(
  page: Page,
  minTapSizePx: number = DEFAULT_MIN_TAP_PX,
  maxFindings: number = DEFAULT_MAX_FINDINGS
): Promise<WatFinding[]> {
  const issues = await page.evaluate(
    ({ minPx, limit }) => {
      const describe = (el: Element): string => {
        const tag = el.tagName.toLowerCase();
        const testId = el.getAttribute('data-testid');
        if (testId) return `${tag}[data-testid="${testId}"]`;
        const aria = el.getAttribute('aria-label');
        if (aria) return `${tag}[aria-label="${aria.slice(0, 40)}"]`;
        const id = el.getAttribute('id');
        if (id) return `${tag}#${id}`;
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
        return text ? `${tag}("${text}")` : tag;
      };

      const selector = [
        'a[href]',
        'button',
        'input:not([type="hidden"])',
        'select',
        'textarea',
        'summary',
        '[role="button"]',
        '[role="link"]',
        '[role="tab"]',
        '[role="checkbox"]',
        '[role="switch"]',
      ].join(',');

      const results: Array<{ selector: string; width: number; height: number }> = [];
      const nodes = Array.from(document.querySelectorAll(selector));

      for (const el of nodes) {
        if (results.length >= limit) break;
        if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') continue;
        if (el.closest('[aria-hidden="true"]')) continue;

        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          continue;
        }

        const rect = el.getBoundingClientRect();
        // Skip sr-only (1×1px) and zero-sized collapsed elements
        if (rect.width <= 1 || rect.height <= 1) continue;
        if (rect.bottom < 0 || rect.right < 0) continue;

        if (rect.width < minPx || rect.height < minPx) {
          results.push({
            selector: describe(el),
            width: Math.round(rect.width * 10) / 10,
            height: Math.round(rect.height * 10) / 10,
          });
        }
      }

      return results;
    },
    { minPx: minTapSizePx, limit: maxFindings }
  );

  return issues.map((item) => ({
    check: 'tap-target-min-24px',
    severity: 'known_bug',
    message: `Interactive target smaller than ${minTapSizePx}×${minTapSizePx}px (${item.width}×${item.height}px)`,
    selector: item.selector,
  }));
}

/**
 * Check 2: Flag visible controls/inputs with no accessible name or placeholder-only labels.
 */
export async function checkAccessibleNames(
  page: Page,
  maxFindings: number = DEFAULT_MAX_FINDINGS
): Promise<WatFinding[]> {
  const issues = await page.evaluate((limit) => {
    const describe = (el: Element): string => {
      const tag = el.tagName.toLowerCase();
      const testId = el.getAttribute('data-testid');
      if (testId) return `${tag}[data-testid="${testId}"]`;
      const name = el.getAttribute('name');
      if (name) return `${tag}[name="${name}"]`;
      const id = el.getAttribute('id');
      if (id) return `${tag}#${id}`;
      const ph = el.getAttribute('placeholder');
      if (ph) return `${tag}[placeholder="${ph.slice(0, 32)}"]`;
      return tag;
    };

    const getLabelledByText = (el: Element): string => {
      const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
      return ids
        .map((id) => (document.getElementById(id)?.textContent || '').trim())
        .filter(Boolean)
        .join(' ')
        .trim();
    };

    const selector = [
      'a[href]',
      'button',
      'input:not([type="hidden"])',
      'select',
      'textarea',
      '[role="button"]',
      '[role="link"]',
      '[role="checkbox"]',
      '[role="switch"]',
      '[role="combobox"]',
      '[role="textbox"]',
    ].join(',');

    const formControlTags = new Set(['INPUT', 'SELECT', 'TEXTAREA']);
    const results: Array<{ selector: string; reason: string }> = [];

    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (results.length >= limit) break;
      if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) continue;

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      const ariaLabel = (el.getAttribute('aria-label') || '').trim();
      const labelledBy = getLabelledByText(el);
      const id = el.getAttribute('id');
      const forLabel = id
        ? (document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent || '').trim()
        : '';
      const wrappingLabel = (el.closest('label')?.textContent || '').trim();
      const title = (el.getAttribute('title') || '').trim();

      if (formControlTags.has(el.tagName)) {
        const inputType = (el.getAttribute('type') || '').toLowerCase();
        const isButtonLikeInput =
          inputType === 'submit' || inputType === 'button' || inputType === 'reset';
        const valueLabel = isButtonLikeInput ? (el.getAttribute('value') || '').trim() : '';
        const placeholder = (el.getAttribute('placeholder') || '').trim();

        const hasProperName = Boolean(ariaLabel || labelledBy || forLabel || wrappingLabel || valueLabel);
        if (!hasProperName) {
          results.push({
            selector: describe(el),
            reason: placeholder
              ? `Placeholder-only label ("${placeholder.slice(0, 32)}") without <label> or aria-label`
              : title
                ? `Title-only label ("${title.slice(0, 32)}") without <label> or aria-label`
                : 'Form control has no accessible name',
          });
        }
        continue;
      }

      const textContent = (el.textContent || '').replace(/\s+/g, ' ').trim();
      const imgAlt = Array.from(el.querySelectorAll('img[alt]'))
        .map((img) => (img.getAttribute('alt') || '').trim())
        .filter(Boolean)
        .join(' ');
      const hasName = Boolean(ariaLabel || labelledBy || textContent || imgAlt || title);
      if (!hasName) {
        results.push({
          selector: describe(el),
          reason: 'Interactive control has no accessible name',
        });
      }
    }

    return results;
  }, maxFindings);

  return issues.map((item) => ({
    check: 'accessible-name-and-label',
    severity: 'known_bug',
    message: item.reason,
    selector: item.selector,
  }));
}

/**
 * Check 3: Detect horizontal page overflow (`scrollWidth > clientWidth`) and identify the widest offending node.
 */
export async function checkHorizontalOverflow(page: Page): Promise<WatFinding[]> {
  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const scrollWidth = doc.scrollWidth;
    const clientWidth = doc.clientWidth;
    if (scrollWidth <= clientWidth) {
      return { overflow: false, scrollWidth, clientWidth, culprit: '' };
    }

    let worstEl: Element | null = null;
    let worstRight = clientWidth;
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const style = window.getComputedStyle(el);
      if (style.position === 'fixed') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > worstRight + 1) {
        worstRight = rect.right;
        worstEl = el;
      }
    }

    const culprit = worstEl
      ? `${worstEl.tagName.toLowerCase()}${worstEl.id ? `#${worstEl.id}` : ''} (right=${Math.round(worstRight)}px)`
      : '';

    return { overflow: true, scrollWidth, clientWidth, culprit };
  });

  if (!result.overflow) return [];

  return [
    {
      check: 'mobile-horizontal-overflow',
      severity: 'known_bug',
      message: `Horizontal overflow detected: scrollWidth (${result.scrollWidth}px) > clientWidth (${result.clientWidth}px)`,
      detail: result.culprit || undefined,
    },
  ];
}

/**
 * Check 4: Convert captured console errors, uncaught page errors, and failed requests (>= 400) into findings.
 */
export function collectNetworkFindings(diag: WatNetworkDiagnostics): WatFinding[] {
  const findings: WatFinding[] = [];
  for (const err of diag.pageErrors) {
    findings.push({
      check: 'console-and-network-errors',
      severity: 'error',
      message: `Uncaught page error: ${err}`,
    });
  }
  for (const err of diag.consoleErrors) {
    findings.push({
      check: 'console-and-network-errors',
      severity: 'known_bug',
      message: `Console error: ${err}`,
    });
  }
  for (const res of diag.failedRequests) {
    findings.push({
      check: 'console-and-network-errors',
      severity: 'known_bug',
      message: `Failed network request (>= 400): ${res}`,
    });
  }
  return findings;
}

/**
 * Check 5: Reduced-motion sanity check and keyboard focus-visibility sanity check.
 */
export async function checkReducedMotionAndFocusVisibility(
  page: Page,
  options: { checkFocus?: boolean; sampleTabStops?: number } = {}
): Promise<WatFinding[]> {
  const findings: WatFinding[] = [];
  const checkFocus = options.checkFocus ?? true;
  const sampleTabStops = options.sampleTabStops ?? 5;

  const motionIssues = await page.evaluate(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReduced) return [] as string[];

    const offending: string[] = [];
    const seen = new Set<Element>();

    const animations = typeof document.getAnimations === 'function' ? document.getAnimations() : [];
    for (const anim of animations) {
      if (anim.playState !== 'running') continue;
      const timing = anim.effect?.getComputedTiming();
      const duration = typeof timing?.duration === 'number' ? timing.duration : 0;
      const iterations = timing?.iterations ?? 1;
      // Ignore very short transitions (<= 150ms) and zero-duration reduced-motion snaps
      if (duration <= 150 && iterations !== Infinity) continue;

      const target =
        anim.effect && 'target' in anim.effect ? (anim.effect.target as Element | null) : null;
      if (target && seen.has(target)) continue;
      if (target) seen.add(target);

      const tag = target ? target.tagName.toLowerCase() : 'unknown';
      const label = target?.getAttribute('data-testid') || target?.id || tag;
      offending.push(`${label} (duration=${Math.round(duration)}ms, iterations=${iterations})`);
      if (offending.length >= 6) break;
    }

    return offending;
  });

  for (const item of motionIssues) {
    findings.push({
      check: 'reduced-motion-and-focus-visibility',
      severity: 'known_bug',
      message: `Active animation persists under prefers-reduced-motion: reduce`,
      detail: item,
    });
  }

  if (!checkFocus) return findings;

  let lostFocusHits = 0;
  const invisibleFocus: string[] = [];

  for (let i = 0; i < sampleTabStops; i++) {
    await page.keyboard.press('Tab');
    const state = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) {
        return { lost: true, selector: 'body', hasIndicator: false };
      }

      const style = window.getComputedStyle(el);
      const outlineWidth = parseFloat(style.outlineWidth || '0');
      const hasOutline =
        outlineWidth > 0 &&
        style.outlineStyle !== 'none' &&
        style.outlineColor !== 'rgba(0, 0, 0, 0)' &&
        style.outlineColor !== 'transparent';
      const hasBoxShadow = style.boxShadow !== 'none' && style.boxShadow.trim().length > 0;
      const hasBorder = parseFloat(style.borderWidth || '0') > 0 && style.borderStyle !== 'none';
      const tag = el.tagName.toLowerCase();
      const testId = el.getAttribute('data-testid');
      const selector = testId
        ? `${tag}[data-testid="${testId}"]`
        : el.id
          ? `${tag}#${el.id}`
          : tag;

      return {
        lost: false,
        selector,
        hasIndicator: hasOutline || hasBoxShadow || hasBorder,
      };
    });

    if (state.lost) {
      lostFocusHits += 1;
    } else if (!state.hasIndicator && !invisibleFocus.includes(state.selector)) {
      invisibleFocus.push(state.selector);
    }
  }

  if (lostFocusHits > 0) {
    findings.push({
      check: 'reduced-motion-and-focus-visibility',
      severity: 'known_bug',
      message: `Keyboard Tab landed on document body (${lostFocusHits}/${sampleTabStops} stops) — potential lost focus`,
    });
  }

  for (const sel of invisibleFocus.slice(0, 5)) {
    findings.push({
      check: 'reduced-motion-and-focus-visibility',
      severity: 'known_bug',
      message: 'Focused element may lack a visible focus indicator (no outline, box-shadow, or border)',
      selector: sel,
    });
  }

  return findings;
}

/**
 * Run all 5 measurable WAT checks on the current page and return a structured report.
 */
export async function runWatChecks(
  page: Page,
  diag?: WatNetworkDiagnostics,
  options: WatRunOptions = {}
): Promise<WatAuditReport> {
  const maxFindings = options.maxFindingsPerCheck ?? DEFAULT_MAX_FINDINGS;
  const minTapSizePx = options.minTapSizePx ?? DEFAULT_MIN_TAP_PX;
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };

  const [tapFindings, a11yFindings, overflowFindings, motionFocusFindings] = await Promise.all([
    checkTapTargets(page, minTapSizePx, maxFindings),
    checkAccessibleNames(page, maxFindings),
    checkHorizontalOverflow(page),
    checkReducedMotionAndFocusVisibility(page, {
      checkFocus: options.checkFocus ?? false,
      sampleTabStops: options.sampleTabStops ?? 5,
    }),
  ]);

  const networkFindings = diag ? collectNetworkFindings(diag) : [];

  return {
    url: page.url(),
    viewport,
    findings: [
      ...tapFindings,
      ...a11yFindings,
      ...overflowFindings,
      ...networkFindings,
      ...motionFocusFindings,
    ],
  };
}

/**
 * Record a non-blocking finding as a Playwright `known bug` annotation so the rest of the flow runs.
 */
export function annotateKnownBug(testInfo: TestInfo, finding: WatFinding | string): void {
  const description =
    typeof finding === 'string'
      ? finding
      : `[${finding.check}] ${finding.message}${finding.selector ? ` @ ${finding.selector}` : ''}${finding.detail ? ` (${finding.detail})` : ''}`;
  testInfo.annotations.push({ type: 'known bug', description });
}

/**
 * Annotate all findings from a `WatAuditReport` as soft `known bug` entries.
 */
export function annotateWatReport(
  testInfo: TestInfo,
  label: string,
  report: WatAuditReport
): void {
  for (const finding of report.findings) {
    annotateKnownBug(testInfo, `${label}: [${finding.check}] ${finding.message}${finding.selector ? ` @ ${finding.selector}` : ''}${finding.detail ? ` (${finding.detail})` : ''}`);
  }
}
