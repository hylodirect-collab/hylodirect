'use client';

interface SwrEntry<T> {
  data: T;
  savedAt: number;
}

const MEMORY_CACHE = new Map<string, SwrEntry<unknown>>();
const DEFAULT_FRESH_MS = 120_000;
const MAX_CACHE_ENTRIES = 60;

export function getSwrCache<T>(key: string, maxAgeMs = DEFAULT_FRESH_MS): {
  data: T | null;
  isStale: boolean;
} {
  const entry = MEMORY_CACHE.get(key) as SwrEntry<T> | undefined;
  if (!entry) return { data: null, isStale: true };
  const age = Date.now() - entry.savedAt;
  return {
    data: entry.data,
    isStale: age > maxAgeMs,
  };
}

export function setSwrCache<T>(key: string, data: T): void {
  if (MEMORY_CACHE.size >= MAX_CACHE_ENTRIES && !MEMORY_CACHE.has(key)) {
    const oldestKey = MEMORY_CACHE.keys().next().value;
    if (oldestKey) MEMORY_CACHE.delete(oldestKey);
  }
  MEMORY_CACHE.set(key, { data, savedAt: Date.now() });
}

export function invalidateSwrPrefix(prefix: string): void {
  for (const key of MEMORY_CACHE.keys()) {
    if (key.startsWith(prefix)) {
      MEMORY_CACHE.delete(key);
    }
  }
}
