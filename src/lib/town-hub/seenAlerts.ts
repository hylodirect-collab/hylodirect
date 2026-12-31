export const SEEN_ALERTS_STORAGE_PREFIX = 'hd_seen_town_alerts_v1:';
export const MAX_SEEN_ALERTS = 50;

export interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function resolveStorage(explicit?: MinimalStorage | null): MinimalStorage | null {
  if (explicit !== undefined) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getSeenAlertsStorageKey(townId: string): string {
  return `${SEEN_ALERTS_STORAGE_PREFIX}${townId.trim().toLowerCase()}`;
}

function readSeenAlertList(townId: string, storage?: MinimalStorage | null): string[] {
  const cleanTownId = townId.trim().toLowerCase();
  if (!cleanTownId) return [];
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(getSeenAlertsStorageKey(cleanTownId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const entry of parsed) {
      if (typeof entry !== 'string') continue;
      const id = entry.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      unique.push(id);
    }
    return unique.length > MAX_SEEN_ALERTS
      ? unique.slice(unique.length - MAX_SEEN_ALERTS)
      : unique;
  } catch {
    return [];
  }
}

/**
 * Loads the bounded set of seen alert IDs for a town from `localStorage`.
 * Fails soft to an empty set if storage is unavailable or corrupt.
 */
export function getSeenAlertIds(
  townId: string,
  storage?: MinimalStorage | null
): Set<string> {
  return new Set(readSeenAlertList(townId, storage));
}

/**
 * Marks the provided alert IDs as seen for a town, deduplicating and pruning
 * the stored array to at most `MAX_SEEN_ALERTS` (50) most recent entries.
 */
export function markAlertsAsSeen(
  townId: string,
  alertIds: readonly string[],
  storage?: MinimalStorage | null
): Set<string> {
  const cleanTownId = townId.trim().toLowerCase();
  const existing = readSeenAlertList(cleanTownId, storage);
  if (!cleanTownId) return new Set(existing);

  const incoming = alertIds
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter(Boolean);

  if (incoming.length === 0) return new Set(existing);

  const mergedSet = new Set<string>(existing);
  const ordered = existing.slice();
  for (const id of incoming) {
    if (mergedSet.has(id)) {
      const idx = ordered.indexOf(id);
      if (idx !== -1) ordered.splice(idx, 1);
    } else {
      mergedSet.add(id);
    }
    ordered.push(id);
  }

  const pruned =
    ordered.length > MAX_SEEN_ALERTS
      ? ordered.slice(ordered.length - MAX_SEEN_ALERTS)
      : ordered;

  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(getSeenAlertsStorageKey(cleanTownId), JSON.stringify(pruned));
    } catch {
      // Fail soft on quota errors or private browsing restrictions.
    }
  }

  return new Set(pruned);
}

/**
 * Returns true if any active alert ID has not yet been seen.
 */
export function computeHasUnseenAlerts(
  activeAlertIds: readonly string[],
  seenIds: ReadonlySet<string>
): boolean {
  for (const rawId of activeAlertIds) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (id && !seenIds.has(id)) return true;
  }
  return false;
}
