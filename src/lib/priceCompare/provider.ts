import type { PlatformQuote, PriceCompareMarketplaceConfig, PricePlatform } from '@/types/priceComparison';
import {
  buildMarketplaceSearchUrl,
  DEFAULT_PRICE_COMPARE_MARKETPLACES,
  getEnabledPriceCompareMarketplaces,
} from './marketplaces';

const LIVE_FETCH_TIMEOUT_MS = 5000;

export const PLATFORM_LABELS: Record<string, string> = Object.fromEntries(
  DEFAULT_PRICE_COMPARE_MARKETPLACES.map((m) => [m.id, m.label])
);

export function buildPlatformSearchUrl(platform: PricePlatform, query: string): string {
  const match = DEFAULT_PRICE_COMPARE_MARKETPLACES.find((m) => m.id === platform);
  if (match) {
    return buildMarketplaceSearchUrl(match, query);
  }
  const encoded = encodeURIComponent(query.trim());
  return `https://www.amazon.in/s?k=${encoded}`;
}

/**
 * Generates zero-cost search-link quotes for enabled marketplaces.
 */
export function buildFallbackQuotes(
  query: string,
  marketplaces?: PriceCompareMarketplaceConfig[] | null
): PlatformQuote[] {
  const clean = query.trim();
  const enabled = getEnabledPriceCompareMarketplaces(marketplaces);
  return enabled.map((marketplace) => ({
    platform: marketplace.id,
    label: marketplace.label,
    url: buildMarketplaceSearchUrl(marketplace, clean),
    price: null,
    mrp: null,
    isFallback: true,
  }));
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  return typeof raw === 'string' && /^https:\/\//i.test(raw.trim());
}

function normalizeLiveQuotes(rawQuotes: unknown, fallbackQuery: string): PlatformQuote[] | null {
  if (!Array.isArray(rawQuotes) || rawQuotes.length === 0) return null;
  const nowIso = new Date().toISOString();
  const out: PlatformQuote[] = [];
  const validPlatforms = new Set<string>(DEFAULT_PRICE_COMPARE_MARKETPLACES.map((m) => m.id));

  for (const entry of rawQuotes) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const platform = String(item.platform || '').toLowerCase() as PricePlatform;
    if (!validPlatforms.has(platform)) continue;

    const priceNum = Number(item.price);
    const hasPrice = Number.isFinite(priceNum) && priceNum > 0;
    const mrpNum = Number(item.mrp);
    const hasMrp = Number.isFinite(mrpNum) && mrpNum > 0;

    out.push({
      platform,
      label: PLATFORM_LABELS[platform],
      url: isSafeHttpsUrl(item.url) ? item.url.trim() : buildPlatformSearchUrl(platform, fallbackQuery),
      price: hasPrice ? Math.round(priceNum * 100) / 100 : null,
      mrp: hasMrp ? Math.round(mrpNum * 100) / 100 : null,
      ...(typeof item.inStock === 'boolean' ? { inStock: item.inStock } : {}),
      isFallback: !hasPrice,
      lastCheckedAt: typeof item.lastCheckedAt === 'string' && item.lastCheckedAt ? item.lastCheckedAt : nowIso,
    });
  }

  return out.length > 0 ? out : null;
}

/**
 * Swappable live price-comparison provider adapter.
 *
 * Returns `null` immediately (zero-cost fallback mode) when `PRICE_API_KEY` is unset.
 * Never throws or leaks API keys / raw upstream errors to callers.
 */
export async function fetchLiveQuotes(query: string): Promise<PlatformQuote[] | null> {
  const apiKey = (process.env.PRICE_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }

  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return null;
  }

  const provider = (process.env.PRICE_API_PROVIDER || 'custom').trim().toLowerCase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_FETCH_TIMEOUT_MS);

  try {
    switch (provider) {
      case 'rapidapi':
      case 'quickcommerce':
      case 'flipkart_affiliate':
      case 'amazon_creators': {
        // Placeholder stub: wire concrete vendor endpoint & response mapper when credentials are provisioned.
        return null;
      }

      case 'custom': {
        const endpointBase = (process.env.PRICE_API_BASE_URL || '').trim();
        if (!endpointBase || !/^https:\/\//i.test(endpointBase)) {
          return null;
        }
        const url = `${endpointBase.replace(/\/+$/, '')}?q=${encodeURIComponent(cleanQuery)}`;
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const payload = (await res.json()) as { quotes?: unknown };
        return normalizeLiveQuotes(payload?.quotes, cleanQuery);
      }

      default:
        return null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
