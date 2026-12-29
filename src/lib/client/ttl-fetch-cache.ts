/**
 * Client-side TTL cache with sessionStorage persistence and in-flight Promise deduplication.
 * Prevents redundant API hits across React remounts and tab/route switches.
 */

interface ClientCacheRecord<T> {
  data: T;
  expiresAt: number;
}

const memoryCache = new Map<string, ClientCacheRecord<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();
const STORAGE_PREFIX = 'hd_ttl_v1:';

function readSessionStorage<T>(key: string, now: number): T | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as ClientCacheRecord<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= now) {
      window.sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return undefined;
    }
    memoryCache.set(key, parsed);
    return parsed.data;
  } catch {
    return undefined;
  }
}

function writeSessionStorage<T>(key: string, record: ClientCacheRecord<T>): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(record));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export async function fetchJsonWithTtlCache<T>(
  cacheKey: string,
  loader: () => Promise<T>,
  options: { ttlMs: number; persistSession?: boolean }
): Promise<T> {
  const now = Date.now();
  const mem = memoryCache.get(cacheKey);
  if (mem && mem.expiresAt > now) {
    return mem.data as T;
  }

  if (options.persistSession !== false) {
    const stored = readSessionStorage<T>(cacheKey, now);
    if (stored !== undefined) {
      return stored;
    }
  }

  const inflight = inflightRequests.get(cacheKey);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const promise = (async () => {
    try {
      const data = await loader();
      const record: ClientCacheRecord<T> = {
        data,
        expiresAt: Date.now() + Math.max(1000, options.ttlMs),
      };
      memoryCache.set(cacheKey, record);
      if (options.persistSession !== false) {
        writeSessionStorage(cacheKey, record);
      }
      return data;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, promise);
  return promise;
}

export function invalidateClientCachePrefix(prefix: string): void {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) memoryCache.delete(key);
  }
  if (typeof window === 'undefined') return;
  try {
    const fullPrefix = `${STORAGE_PREFIX}${prefix}`;
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(fullPrefix)) toRemove.push(k);
    }
    toRemove.forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // ignore
  }
}
