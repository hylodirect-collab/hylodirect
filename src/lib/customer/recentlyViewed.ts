'use client';

export interface RecentlyViewedEntry {
  storeId: string;
  itemId: string;
  nameEn: string;
  nameKn: string;
  viewedAt: string;
}

export const MAX_RECENTLY_VIEWED = 12;
export const MAX_RECENT_SEARCHES = 6;
export const RECENTLY_VIEWED_EVENT = 'hylodirect:recently-viewed-changed';
export const RECENT_SEARCHES_EVENT = 'hylodirect:recent-searches-changed';

const LEGACY_RECENTLY_VIEWED_KEY = 'hylodirect_recently_viewed_v1';
const LEGACY_RECENT_SEARCHES_KEY = 'hylodirect_recent_searches_v1';

export function getRecentlyViewedKey(uid?: string | null): string {
  return `hylodirect_recently_viewed_v2:${uid || 'guest'}`;
}

export function getRecentSearchesKey(uid?: string | null): string {
  return `hylodirect_recent_searches_v2:${uid || 'guest'}`;
}

function purgeLegacySharedKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_RECENTLY_VIEWED_KEY);
    window.localStorage.removeItem(LEGACY_RECENT_SEARCHES_KEY);
  } catch {
    // ignore storage errors
  }
}

export function readRecentlyViewed(
  uid?: string | null,
  limit = MAX_RECENTLY_VIEWED
): RecentlyViewedEntry[] {
  if (typeof window === 'undefined') return [];
  purgeLegacySharedKeys();
  try {
    const raw = window.localStorage.getItem(getRecentlyViewedKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is RecentlyViewedEntry =>
          Boolean(entry) &&
          typeof entry === 'object' &&
          typeof (entry as RecentlyViewedEntry).storeId === 'string' &&
          typeof (entry as RecentlyViewedEntry).itemId === 'string'
      )
      .slice(0, Math.max(1, limit));
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(
  uid: string | null | undefined,
  item: Omit<RecentlyViewedEntry, 'viewedAt'>,
  limit = MAX_RECENTLY_VIEWED
): RecentlyViewedEntry[] {
  if (typeof window === 'undefined' || !item.storeId || !item.itemId) return [];
  purgeLegacySharedKeys();
  const current = readRecentlyViewed(uid, limit);
  const next: RecentlyViewedEntry[] = [
    {
      storeId: item.storeId,
      itemId: item.itemId,
      nameEn: item.nameEn || '',
      nameKn: item.nameKn || item.nameEn || '',
      viewedAt: new Date().toISOString(),
    },
    ...current.filter(
      (entry) => !(entry.storeId === item.storeId && entry.itemId === item.itemId)
    ),
  ].slice(0, Math.max(1, limit));

  try {
    window.localStorage.setItem(getRecentlyViewedKey(uid), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENTLY_VIEWED_EVENT));
  } catch {
    // ignore quota errors
  }
  return next;
}

export function removeRecentlyViewed(
  uid: string | null | undefined,
  storeId: string,
  itemId: string
): RecentlyViewedEntry[] {
  if (typeof window === 'undefined') return [];
  const next = readRecentlyViewed(uid).filter(
    (entry) => !(entry.storeId === storeId && entry.itemId === itemId)
  );
  try {
    window.localStorage.setItem(getRecentlyViewedKey(uid), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENTLY_VIEWED_EVENT));
  } catch {
    // ignore
  }
  return next;
}

export function clearRecentlyViewed(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getRecentlyViewedKey(uid));
    window.dispatchEvent(new CustomEvent(RECENTLY_VIEWED_EVENT));
  } catch {
    // ignore
  }
}

export function readRecentSearches(
  uid?: string | null,
  limit = MAX_RECENT_SEARCHES
): string[] {
  if (typeof window === 'undefined') return [];
  purgeLegacySharedKeys();
  try {
    const raw = window.localStorage.getItem(getRecentSearchesKey(uid));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, limit)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentSearch(
  uid: string | null | undefined,
  term: string,
  limit = MAX_RECENT_SEARCHES
): string[] {
  const clean = term.trim();
  if (clean.length < 2 || typeof window === 'undefined') return readRecentSearches(uid, limit);
  const current = readRecentSearches(uid, limit);
  const next = [
    clean,
    ...current.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, limit);
  try {
    window.localStorage.setItem(getRecentSearchesKey(uid), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENT_SEARCHES_EVENT));
  } catch {
    // ignore
  }
  return next;
}

export function clearRecentSearchesForUser(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getRecentSearchesKey(uid));
    window.dispatchEvent(new CustomEvent(RECENT_SEARCHES_EVENT));
  } catch {
    // ignore
  }
}
