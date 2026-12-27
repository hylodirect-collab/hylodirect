import { NextRequest, NextResponse } from 'next/server';
import { adminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import {
  buildFallbackQuotes,
  buildPlatformSearchUrl,
  fetchLiveQuotes,
  PLATFORM_LABELS,
} from '@/lib/priceCompare/provider';
import {
  buildMarketplaceSearchUrl,
  getEnabledPriceCompareMarketplaces,
} from '@/lib/priceCompare/marketplaces';
import { getPlatformSettings } from '@/lib/platform/settings.server';
import type {
  ComparePriceResponse,
  ManualPlatformPrice,
  OnlineComparisonOverride,
  PlatformQuote,
  PriceCompareMarketplaceConfig,
} from '@/types/priceComparison';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CACHE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours
const PLATFORMS = ['amazon', 'flipkart', 'meesho'] as const;
type LegacyPlatformKey = (typeof PLATFORMS)[number];

function parseTimestampMs(raw: unknown): number | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === 'object') {
    const ts = raw as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof ts.toDate === 'function') {
      const ms = ts.toDate().getTime();
      return Number.isFinite(ms) ? ms : null;
    }
    const sec = ts.seconds ?? ts._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      return sec * 1000;
    }
  }
  return null;
}

function isValidItemId(id: string): boolean {
  return Boolean(id) && id.length <= 150 && !id.includes('/');
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  return typeof raw === 'string' && /^https:\/\//i.test(raw.trim());
}

function extractManualQuotes(
  override: OnlineComparisonOverride | undefined | null,
  query: string
): { quotes: PlatformQuote[]; lastCheckedAt?: string } | null {
  if (!override || override.enabled !== true) return null;

  const flatPrices: Record<LegacyPlatformKey, number | null | undefined> = {
    amazon: override.amazonPrice,
    flipkart: override.flipkartPrice,
    meesho: override.meeshoPrice,
  };
  const flatUrls: Record<LegacyPlatformKey, string | undefined> = {
    amazon: override.amazonUrl,
    flipkart: override.flipkartUrl,
    meesho: override.meeshoUrl,
  };

  let hasAnyPrice = false;
  const lastCheckedAt =
    typeof override.lastCheckedAt === 'string' && override.lastCheckedAt.trim()
      ? override.lastCheckedAt.trim()
      : undefined;

  const quotes: PlatformQuote[] = PLATFORMS.map((platform) => {
    const nested = override[platform] as ManualPlatformPrice | null | undefined;
    const rawPrice = nested?.price ?? flatPrices[platform];
    const priceNum = Number(rawPrice);
    const validPrice = rawPrice !== null && rawPrice !== undefined && Number.isFinite(priceNum) && priceNum > 0;
    if (validPrice) hasAnyPrice = true;

    const mrpNum = Number(nested?.mrp);
    const validMrp =
      nested?.mrp !== null && nested?.mrp !== undefined && Number.isFinite(mrpNum) && mrpNum > 0;

    const candidateUrl = nested?.url ?? flatUrls[platform];
    return {
      platform,
      label: PLATFORM_LABELS[platform],
      url: isSafeHttpsUrl(candidateUrl) ? candidateUrl.trim() : buildPlatformSearchUrl(platform, query),
      price: validPrice ? Math.round(priceNum * 100) / 100 : null,
      mrp: validMrp ? Math.round(mrpNum * 100) / 100 : null,
      ...(typeof nested?.inStock === 'boolean' ? { inStock: nested.inStock } : {}),
      isFallback: !validPrice,
      ...(lastCheckedAt ? { lastCheckedAt } : {}),
    };
  });

  if (!hasAnyPrice) return null;
  return { quotes, lastCheckedAt };
}

function deriveMasterQuery(data: Record<string, unknown>, fallbackId: string): string {
  const explicit = String(data.comparisonQuery || '').trim();
  if (explicit) return explicit;
  const nameObj = data.name as { en?: unknown } | undefined;
  const nameEn = String(nameObj?.en || data.nameEn || '').trim();
  const pack = String(data.packSize || data.unit || '').trim();
  const combined = [nameEn, pack].filter(Boolean).join(' ').trim();
  return combined || fallbackId;
}

function filterQuotesByEnabledMarketplaces(
  quotes: PlatformQuote[],
  enabled: PriceCompareMarketplaceConfig[],
  query: string
): PlatformQuote[] {
  const byId = new Map(quotes.map((q) => [q.platform, q]));
  return enabled.map((m) => {
    const existing = byId.get(m.id);
    if (existing) {
      return { ...existing, label: m.label };
    }
    return {
      platform: m.id,
      label: m.label,
      url: buildMarketplaceSearchUrl(m, query),
      price: null,
      mrp: null,
      isFallback: true,
    };
  });
}

function fallbackResponse(
  itemId: string,
  query: string,
  enabledMarketplaces: PriceCompareMarketplaceConfig[]
): NextResponse<ComparePriceResponse> {
  return NextResponse.json(
    {
      itemId,
      query,
      quotes: buildFallbackQuotes(query, enabledMarketplaces),
      isCached: false,
      fallbackOnly: true,
      source: 'fallback',
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    }
  );
}

export async function GET(req: NextRequest) {
  const itemId = (req.nextUrl.searchParams.get('itemId') || '').trim();
  if (!isValidItemId(itemId)) {
    return NextResponse.json(
      { error: 'A valid itemId query parameter is required.' },
      { status: 400 }
    );
  }

  const rawQueryParam = (req.nextUrl.searchParams.get('query') || '').trim().slice(0, 160);
  let resolvedQuery = rawQueryParam || itemId;
  const platformSettings = isFirebaseAdminConfigured
    ? await getPlatformSettings().catch(() => null)
    : null;
  const enabledMarketplaces = getEnabledPriceCompareMarketplaces(
    platformSettings?.priceCompareMarketplaces
  );

  if (enabledMarketplaces.length === 0) {
    return NextResponse.json<ComparePriceResponse>(
      {
        itemId,
        query: resolvedQuery,
        quotes: [],
        isCached: false,
        fallbackOnly: true,
        source: 'fallback',
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
        },
      }
    );
  }

  try {
    // Step 1: Firestore cache (`priceCache/{itemId}`) — hit if < 72h old
    if (isFirebaseAdminConfigured) {
      try {
        const cacheSnap = await adminDb.collection('priceCache').doc(itemId).get();
        if (cacheSnap.exists) {
          const cacheData = (cacheSnap.data() || {}) as Record<string, unknown>;
          const fetchedAtMs = parseTimestampMs(cacheData.fetchedAt);
          const cachedQuotes = cacheData.quotes;
          if (
            fetchedAtMs !== null &&
            Date.now() - fetchedAtMs < CACHE_TTL_MS &&
            Array.isArray(cachedQuotes) &&
            cachedQuotes.length > 0
          ) {
            const cachedQuery = String(cacheData.query || resolvedQuery).trim() || resolvedQuery;
            const fetchedAtIso = new Date(fetchedAtMs).toISOString();
            const filteredQuotes = filterQuotesByEnabledMarketplaces(
              cachedQuotes as PlatformQuote[],
              enabledMarketplaces,
              cachedQuery
            );
            return NextResponse.json<ComparePriceResponse>(
              {
                itemId,
                query: cachedQuery,
                quotes: filteredQuotes,
                isCached: true,
                fallbackOnly: filteredQuotes.every((q) => q.isFallback),
                source: 'cache',
                lastCheckedAt: fetchedAtIso,
              },
              {
                status: 200,
                headers: {
                  'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
                },
              }
            );
          }
        }
      } catch {
        // Non-fatal: continue waterfall if cache read fails
      }

      // Step 2: `master_items/{itemId}` manual override (+ derive canonical query)
      try {
        const masterSnap = await adminDb.collection('master_items').doc(itemId).get();
        if (masterSnap.exists) {
          const masterData = (masterSnap.data() || {}) as Record<string, unknown>;
          if (!rawQueryParam) {
            resolvedQuery = deriveMasterQuery(masterData, itemId);
          }
          const manual = extractManualQuotes(
            masterData.onlineComparison as OnlineComparisonOverride | undefined,
            resolvedQuery
          );
          if (manual) {
            const filteredManual = filterQuotesByEnabledMarketplaces(
              manual.quotes,
              enabledMarketplaces,
              resolvedQuery
            );
            return NextResponse.json<ComparePriceResponse>(
              {
                itemId,
                query: resolvedQuery,
                quotes: filteredManual,
                isCached: false,
                fallbackOnly: filteredManual.every((q) => q.isFallback),
                source: 'manual_override',
                ...(manual.lastCheckedAt ? { lastCheckedAt: manual.lastCheckedAt } : {}),
              },
              {
                status: 200,
                headers: {
                  'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
                },
              }
            );
          }
        }
      } catch {
        // Non-fatal: continue waterfall if master_items read fails
      }
    }

    // Step 3: Live provider (only on cache miss + PRICE_API_KEY set)
    if ((process.env.PRICE_API_KEY || '').trim()) {
      const liveQuotes = await fetchLiveQuotes(resolvedQuery);
      if (liveQuotes && liveQuotes.length > 0) {
        const fetchedAt = new Date().toISOString();
        if (isFirebaseAdminConfigured) {
          try {
            await adminDb.collection('priceCache').doc(itemId).set(
              {
                itemId,
                query: resolvedQuery,
                fetchedAt,
                provider: (process.env.PRICE_API_PROVIDER || 'custom').trim().toLowerCase(),
                quotes: liveQuotes,
              },
              { merge: true }
            );
          } catch {
            // Non-fatal: still return live quotes to caller
          }
        }
        const filteredLive = filterQuotesByEnabledMarketplaces(
          liveQuotes,
          enabledMarketplaces,
          resolvedQuery
        );
        return NextResponse.json<ComparePriceResponse>(
          {
            itemId,
            query: resolvedQuery,
            quotes: filteredLive,
            isCached: false,
            fallbackOnly: filteredLive.every((q) => q.isFallback),
            source: 'live',
            lastCheckedAt: fetchedAt,
          },
          {
            status: 200,
            headers: {
              'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
            },
          }
        );
      }
    }

    // Step 4: Zero-cost fallback (always HTTP 200)
    return fallbackResponse(itemId, resolvedQuery, enabledMarketplaces);
  } catch {
    return fallbackResponse(itemId, resolvedQuery, enabledMarketplaces);
  }
}
