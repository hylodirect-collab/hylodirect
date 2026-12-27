import type { PriceCompareMarketplaceConfig } from '@/types/priceComparison';

export const DEFAULT_PRICE_COMPARE_MARKETPLACES: PriceCompareMarketplaceConfig[] = [
  {
    id: 'amazon',
    label: 'Amazon India',
    shortLabel: 'Amazon',
    abbr: 'AZ',
    enabled: true,
    urlTemplate: 'https://www.amazon.in/s?k={query}',
    sortOrder: 1,
  },
  {
    id: 'flipkart',
    label: 'Flipkart',
    shortLabel: 'Flipkart',
    abbr: 'FK',
    enabled: true,
    urlTemplate: 'https://www.flipkart.com/search?q={query}',
    sortOrder: 2,
  },
  {
    id: 'meesho',
    label: 'Meesho',
    shortLabel: 'Meesho',
    abbr: 'MS',
    enabled: true,
    urlTemplate: 'https://www.meesho.com/search?q={query}',
    sortOrder: 3,
  },
  {
    id: 'bigbasket',
    label: 'BigBasket',
    shortLabel: 'BigBasket',
    abbr: 'BB',
    enabled: false,
    urlTemplate: 'https://www.bigbasket.com/ps/?q={query}',
    sortOrder: 4,
  },
  {
    id: 'blinkit',
    label: 'Blinkit',
    shortLabel: 'Blinkit',
    abbr: 'BL',
    enabled: false,
    urlTemplate: 'https://blinkit.com/s/?q={query}',
    sortOrder: 5,
  },
  {
    id: 'jiomart',
    label: 'JioMart',
    shortLabel: 'JioMart',
    abbr: 'JM',
    enabled: false,
    urlTemplate: 'https://www.jiomart.com/search/{query}',
    sortOrder: 6,
  },
];

export function isSafeMarketplaceUrlTemplate(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    /^https:\/\//i.test(raw.trim()) &&
    raw.includes('{query}') &&
    raw.trim().length <= 300
  );
}

export function normalizePriceCompareMarketplaces(
  raw: unknown
): PriceCompareMarketplaceConfig[] {
  const defaultById = new Map(DEFAULT_PRICE_COMPARE_MARKETPLACES.map((m) => [m.id, m]));
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_PRICE_COMPARE_MARKETPLACES.map((m) => ({ ...m }));
  }

  const seen = new Set<string>();
  const out: PriceCompareMarketplaceConfig[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const id = String(item.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const def = defaultById.get(id);
    const label =
      typeof item.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 40)
        : def?.label || id;
    const shortLabel =
      typeof item.shortLabel === 'string' && item.shortLabel.trim()
        ? item.shortLabel.trim().slice(0, 20)
        : def?.shortLabel || label.split(/\s+/)[0] || label;
    const abbr =
      typeof item.abbr === 'string' && item.abbr.trim()
        ? item.abbr.trim().toUpperCase().slice(0, 3)
        : def?.abbr || label.slice(0, 2).toUpperCase();
    const urlTemplate = isSafeMarketplaceUrlTemplate(item.urlTemplate)
      ? item.urlTemplate.trim()
      : def?.urlTemplate || '';
    if (!urlTemplate) continue;

    const sortRaw = Number(item.sortOrder);
    out.push({
      id,
      label,
      shortLabel,
      abbr,
      enabled: typeof item.enabled === 'boolean' ? item.enabled : def?.enabled ?? false,
      urlTemplate,
      sortOrder: Number.isFinite(sortRaw) ? Math.floor(sortRaw) : def?.sortOrder ?? 99,
    });
  }

  // Ensure all built-in defaults remain present in Admin checklist
  for (const def of DEFAULT_PRICE_COMPARE_MARKETPLACES) {
    if (!seen.has(def.id)) {
      out.push({ ...def });
    }
  }

  return out.sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getEnabledPriceCompareMarketplaces(
  list?: PriceCompareMarketplaceConfig[] | null
): PriceCompareMarketplaceConfig[] {
  const normalized = list && Array.isArray(list) ? normalizePriceCompareMarketplaces(list) : DEFAULT_PRICE_COMPARE_MARKETPLACES;
  return normalized.filter((m) => m.enabled).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function buildMarketplaceSearchUrl(
  marketplace: Pick<PriceCompareMarketplaceConfig, 'urlTemplate'>,
  query: string
): string {
  const encoded = encodeURIComponent(query.trim());
  return marketplace.urlTemplate.replace('{query}', encoded);
}

export function formatMarketplacesBadge(
  enabled: PriceCompareMarketplaceConfig[]
): string {
  return enabled.map((m) => m.shortLabel || m.label).join(' · ');
}
