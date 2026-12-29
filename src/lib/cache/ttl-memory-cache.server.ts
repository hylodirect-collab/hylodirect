/**
 * Lightweight in-memory TTL cache with in-flight Promise deduplication and tag invalidation.
 * Uses globalThis so Next.js route bundles within the same runtime instance share entries.
 */

interface CacheEntry {
  value: unknown;
  expiresAt: number;
  tags: string[];
}

interface GlobalCacheState {
  entries: Map<string, CacheEntry>;
  inflight: Map<string, Promise<unknown>>;
}

const MAX_CACHE_ENTRIES = 500;
const GLOBAL_KEY = '__hyloMemoryTtlCacheState';

function getCacheState(): GlobalCacheState {
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: GlobalCacheState };
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = {
      entries: new Map<string, CacheEntry>(),
      inflight: new Map<string, Promise<unknown>>(),
    };
  }
  return g[GLOBAL_KEY];
}

function pruneIfNeeded(entries: Map<string, CacheEntry>, now: number): void {
  if (entries.size < MAX_CACHE_ENTRIES) return;
  for (const [k, v] of entries) {
    if (v.expiresAt <= now) entries.delete(k);
  }
  if (entries.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = entries.keys().next().value;
    if (oldestKey !== undefined) entries.delete(oldestKey);
  }
}

export async function withMemoryTtlCache<T>(
  key: string,
  options: { ttlMs: number; tags?: readonly string[] },
  loader: () => Promise<T>
): Promise<T> {
  const state = getCacheState();
  const now = Date.now();
  const existing = state.entries.get(key);
  if (existing && existing.expiresAt > now) {
    return existing.value as T;
  }

  const inflight = state.inflight.get(key);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const promise = (async () => {
    try {
      const value = await loader();
      const writeNow = Date.now();
      pruneIfNeeded(state.entries, writeNow);
      // Re-insert so Map iteration stays roughly FIFO/LRU for oldest eviction
      state.entries.delete(key);
      state.entries.set(key, {
        value,
        expiresAt: writeNow + Math.max(1000, options.ttlMs),
        tags: options.tags ? Array.from(new Set(options.tags.filter(Boolean))) : [],
      });
      return value;
    } finally {
      state.inflight.delete(key);
    }
  })();

  state.inflight.set(key, promise);
  return promise;
}

export function invalidateMemoryCacheTags(tags: readonly string[]): void {
  if (!tags || tags.length === 0) return;
  const tagSet = new Set(tags.filter(Boolean));
  if (tagSet.size === 0) return;
  const { entries } = getCacheState();
  for (const [key, entry] of entries) {
    if (entry.tags.some((t) => tagSet.has(t))) {
      entries.delete(key);
    }
  }
}

export function invalidateMemoryCachePrefix(prefix: string): void {
  if (!prefix) return;
  const { entries } = getCacheState();
  for (const key of entries.keys()) {
    if (key.startsWith(prefix)) {
      entries.delete(key);
    }
  }
}

export function isFirestoreIndexError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; message?: unknown; details?: unknown };
  if (err.code === 9 || err.code === 'failed-precondition') return true;
  const text = `${String(err.message || '')} ${String(err.details || '')}`.toLowerCase();
  return text.includes('requires an index') || text.includes('failed_precondition');
}
