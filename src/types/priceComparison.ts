export type PricePlatform =
  | 'amazon'
  | 'flipkart'
  | 'meesho'
  | 'bigbasket'
  | 'blinkit'
  | 'jiomart'
  | (string & {});

export interface PriceCompareMarketplaceConfig {
  id: string;
  label: string;
  shortLabel: string;
  abbr: string;
  enabled: boolean;
  urlTemplate: string;
  sortOrder: number;
}

export interface PlatformQuote {
  platform: PricePlatform;
  label: string;
  url: string;
  price?: number | null;
  mrp?: number | null;
  inStock?: boolean;
  isFallback?: boolean;
  lastCheckedAt?: string;
}

export interface ManualPlatformPrice {
  price?: number | null;
  mrp?: number | null;
  url?: string;
  inStock?: boolean;
}

export interface OnlineComparisonOverride {
  enabled?: boolean;
  lastCheckedAt?: string;
  amazon?: ManualPlatformPrice | null;
  flipkart?: ManualPlatformPrice | null;
  meesho?: ManualPlatformPrice | null;
  // Optional flat shorthand fields for manual admin edits
  amazonPrice?: number | null;
  flipkartPrice?: number | null;
  meeshoPrice?: number | null;
  amazonUrl?: string;
  flipkartUrl?: string;
  meeshoUrl?: string;
}

export interface PriceCacheDoc {
  itemId: string;
  query: string;
  fetchedAt: string;
  provider?: string;
  quotes: PlatformQuote[];
}

export interface ComparePriceResponse {
  itemId: string;
  query: string;
  quotes: PlatformQuote[];
  isCached?: boolean;
  fallbackOnly?: boolean;
  source: 'cache' | 'manual_override' | 'live' | 'fallback';
  lastCheckedAt?: string;
}
