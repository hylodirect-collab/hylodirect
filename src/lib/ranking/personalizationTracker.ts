export type ProductInteractionType = 'PRODUCT_VIEW' | 'ADD_TO_CART' | 'ORDER_ACCEPTED';

export interface TrackProductInteractionInput {
  type: ProductInteractionType;
  itemId: string;
  storeId: string;
  categoryId: string;
  masterItemId?: string;
  price?: number;
  userId?: string | null;
}

export interface QueuedProductInteraction {
  type: ProductInteractionType;
  itemId: string;
  storeId: string;
  categoryId: string;
  masterItemId?: string;
  price?: number;
  occurredAt: number;
}

export const INTERACTION_AFFINITY_WEIGHTS: Record<ProductInteractionType, number> = {
  PRODUCT_VIEW: 1,
  ADD_TO_CART: 3,
  ORDER_ACCEPTED: 5,
};

export const MAX_CATEGORY_AFFINITY_CAP = 50;
export const MAX_PAST_ORDERED_CAP = 50;
export const GUEST_INTERACTION_QUEUE_KEY = 'hylodirect_ranking_guest_queue_v1';
export const VIEW_DEDUPE_STORAGE_KEY = 'hylodirect_ranking_view_dedupe_v1';
export const MAX_GUEST_QUEUE_LENGTH = 30;
export const MAX_PENDING_BATCH_LENGTH = 30;
export const VIEW_DEDUPE_WINDOW_MS = 30 * 60 * 1000;
export const TRACKER_FLUSH_DEBOUNCE_MS = 6000;
export const TRACKER_ENDPOINT = '/api/v1/customer/personalization';

const CSRF_COOKIE_NAME = 'hylo_csrf';
const MAX_VIEW_DEDUPE_ENTRIES = 200;

type FlushTransport = (
  userId: string,
  events: QueuedProductInteraction[],
  options: { keepalive: boolean }
) => Promise<void>;

interface TrackerRuntimeState {
  activeUserId: string | null;
  pendingBatch: QueuedProductInteraction[];
  flushTimer: ReturnType<typeof setTimeout> | null;
  isFlushing: boolean;
  mergedGuestForUid: string | null;
  listenersBound: boolean;
  viewDedupeMemory: Map<string, number>;
  customTransport: FlushTransport | null;
}

const g = globalThis as { __hyloPersonalizationTrackerState?: TrackerRuntimeState };

function getState(): TrackerRuntimeState {
  if (!g.__hyloPersonalizationTrackerState) {
    g.__hyloPersonalizationTrackerState = {
      activeUserId: null,
      pendingBatch: [],
      flushTimer: null,
      isFlushing: false,
      mergedGuestForUid: null,
      listenersBound: false,
      viewDedupeMemory: new Map(),
      customTransport: null,
    };
  }
  return g.__hyloPersonalizationTrackerState;
}

function logTrackerBreadcrumb(phase: string, detail: Record<string, unknown>): void {
  try {
    console.warn(
      '[ranking/personalizationTracker]',
      JSON.stringify({ phase, ...detail })
    );
  } catch {
    // Never throw from logging
  }
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function readCookie(name: string): string {
  if (!isBrowser()) return '';
  try {
    const prefix = `${name}=`;
    const match = document.cookie.split('; ').find((part) => part.startsWith(prefix));
    return match ? decodeURIComponent(match.slice(prefix.length)) : '';
  } catch {
    return '';
  }
}

function safeReadLocalStorageJson<T>(key: string): T | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteLocalStorageJson(key: string, value: unknown): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function safeRemoveLocalStorage(key: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

function sanitizeEvent(input: TrackProductInteractionInput): QueuedProductInteraction | null {
  const itemId = typeof input.itemId === 'string' ? input.itemId.trim() : '';
  const storeId = typeof input.storeId === 'string' ? input.storeId.trim() : '';
  const categoryId = typeof input.categoryId === 'string' ? input.categoryId.trim() : '';
  if (!itemId || !storeId || !categoryId || itemId.length > 150 || storeId.length > 150) {
    return null;
  }
  if (
    input.type !== 'PRODUCT_VIEW' &&
    input.type !== 'ADD_TO_CART' &&
    input.type !== 'ORDER_ACCEPTED'
  ) {
    return null;
  }
  const masterItemId =
    typeof input.masterItemId === 'string' && input.masterItemId.trim()
      ? input.masterItemId.trim().slice(0, 150)
      : undefined;
  const price =
    typeof input.price === 'number' && Number.isFinite(input.price) && input.price > 0
      ? Math.round(input.price * 100) / 100
      : undefined;

  return {
    type: input.type,
    itemId,
    storeId,
    categoryId: categoryId.slice(0, 120),
    ...(masterItemId ? { masterItemId } : {}),
    ...(price !== undefined ? { price } : {}),
    occurredAt: Date.now(),
  };
}

function pruneAndCheckProductViewDedupe(
  scopeKey: string,
  itemId: string,
  nowMs: number
): boolean {
  const state = getState();
  const dedupeKey = `${scopeKey}:${itemId}`;

  // Hydrate once from sessionStorage if available
  if (isBrowser() && state.viewDedupeMemory.size === 0) {
    try {
      const raw = window.sessionStorage.getItem(VIEW_DEDUPE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (parsed && typeof parsed === 'object') {
          for (const [k, ts] of Object.entries(parsed)) {
            if (typeof ts === 'number' && nowMs - ts < VIEW_DEDUPE_WINDOW_MS) {
              state.viewDedupeMemory.set(k, ts);
            }
          }
        }
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }

  for (const [k, ts] of state.viewDedupeMemory.entries()) {
    if (nowMs - ts >= VIEW_DEDUPE_WINDOW_MS) {
      state.viewDedupeMemory.delete(k);
    }
  }

  const lastSeen = state.viewDedupeMemory.get(dedupeKey);
  if (typeof lastSeen === 'number' && nowMs - lastSeen < VIEW_DEDUPE_WINDOW_MS) {
    return true; // Duplicate view inside 30-min window
  }

  if (state.viewDedupeMemory.size >= MAX_VIEW_DEDUPE_ENTRIES) {
    const oldest = state.viewDedupeMemory.keys().next().value;
    if (oldest) state.viewDedupeMemory.delete(oldest);
  }
  state.viewDedupeMemory.set(dedupeKey, nowMs);

  if (isBrowser()) {
    try {
      const serialized = Object.fromEntries(state.viewDedupeMemory.entries());
      window.sessionStorage.setItem(VIEW_DEDUPE_STORAGE_KEY, JSON.stringify(serialized));
    } catch {
      // Ignore sessionStorage errors
    }
  }

  return false;
}

export function readGuestInteractionQueue(): QueuedProductInteraction[] {
  const raw = safeReadLocalStorageJson<unknown>(GUEST_INTERACTION_QUEUE_KEY);
  if (!Array.isArray(raw)) return [];
  const valid: QueuedProductInteraction[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<QueuedProductInteraction>;
    if (
      (e.type === 'PRODUCT_VIEW' || e.type === 'ADD_TO_CART' || e.type === 'ORDER_ACCEPTED') &&
      typeof e.itemId === 'string' &&
      typeof e.storeId === 'string' &&
      typeof e.categoryId === 'string'
    ) {
      valid.push({
        type: e.type,
        itemId: e.itemId,
        storeId: e.storeId,
        categoryId: e.categoryId,
        ...(typeof e.masterItemId === 'string' && e.masterItemId ? { masterItemId: e.masterItemId } : {}),
        ...(typeof e.price === 'number' && Number.isFinite(e.price) ? { price: e.price } : {}),
        occurredAt: typeof e.occurredAt === 'number' ? e.occurredAt : Date.now(),
      });
    }
  }
  return valid.slice(-MAX_GUEST_QUEUE_LENGTH);
}

function bufferGuestInteraction(event: QueuedProductInteraction): void {
  const existing = readGuestInteractionQueue();
  const next = [...existing, event].slice(-MAX_GUEST_QUEUE_LENGTH);
  safeWriteLocalStorageJson(GUEST_INTERACTION_QUEUE_KEY, next);
}

async function defaultFlushTransport(
  _userId: string,
  events: QueuedProductInteraction[],
  options: { keepalive: boolean }
): Promise<void> {
  if (!isBrowser() || events.length === 0) return;
  const csrfToken = readCookie(CSRF_COOKIE_NAME);
  if (!csrfToken) {
    // Session cookie/CSRF may not be ready yet; skip silently without triggering logout
    logTrackerBreadcrumb('flush_skipped_no_csrf', { count: events.length });
    return;
  }

  const res = await fetch(TRACKER_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-csrf-token': csrfToken,
    },
    body: JSON.stringify({ events }),
    keepalive: options.keepalive,
    credentials: 'same-origin',
  });

  if (!res.ok) {
    logTrackerBreadcrumb('flush_http_error', { status: res.status, count: events.length });
  }
}

function bindLifecycleFlushListeners(): void {
  const state = getState();
  if (!isBrowser() || state.listenersBound) return;
  state.listenersBound = true;

  const onPageHide = () => {
    void flushPendingInteractions({ keepalive: true });
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      void flushPendingInteractions({ keepalive: true });
    }
  };

  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);
}

function scheduleDebouncedFlush(): void {
  const state = getState();
  bindLifecycleFlushListeners();

  if (state.pendingBatch.length >= MAX_PENDING_BATCH_LENGTH) {
    if (state.flushTimer) {
      clearTimeout(state.flushTimer);
      state.flushTimer = null;
    }
    void flushPendingInteractions({ keepalive: false });
    return;
  }

  if (state.flushTimer) {
    clearTimeout(state.flushTimer);
  }
  state.flushTimer = setTimeout(() => {
    state.flushTimer = null;
    void flushPendingInteractions({ keepalive: false });
  }, TRACKER_FLUSH_DEBOUNCE_MS);
}

export async function flushPendingInteractions(
  options: { keepalive?: boolean } = {}
): Promise<void> {
  const state = getState();
  if (state.flushTimer) {
    clearTimeout(state.flushTimer);
    state.flushTimer = null;
  }

  const userId = state.activeUserId;
  if (!userId || state.pendingBatch.length === 0 || state.isFlushing) {
    return;
  }

  const batch = state.pendingBatch.splice(0, MAX_PENDING_BATCH_LENGTH);
  state.isFlushing = true;
  try {
    const transport = state.customTransport ?? defaultFlushTransport;
    await transport(userId, batch, { keepalive: Boolean(options.keepalive) });
  } catch (err) {
    logTrackerBreadcrumb('flush_failed', {
      userId,
      count: batch.length,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    state.isFlushing = false;
    if (state.pendingBatch.length > 0 && state.activeUserId) {
      scheduleDebouncedFlush();
    }
  }
}

/**
 * Merges any guest interactions buffered in localStorage once on sign-in, clearing
 * the guest buffer immediately so items are never double-counted across re-renders.
 */
export async function mergeGuestInteractionsOnSignIn(userId?: string | null): Promise<number> {
  const cleanUid = typeof userId === 'string' ? userId.trim() : '';
  const state = getState();
  if (!cleanUid) {
    if (state.flushTimer) {
      clearTimeout(state.flushTimer);
      state.flushTimer = null;
    }
    state.pendingBatch = [];
    state.activeUserId = null;
    state.mergedGuestForUid = null;
    return 0;
  }

  state.activeUserId = cleanUid;
  if (state.mergedGuestForUid === cleanUid) {
    return 0;
  }
  state.mergedGuestForUid = cleanUid;

  try {
    const queued = readGuestInteractionQueue();
    if (queued.length === 0) return 0;

    // Atomically clear guest storage before enqueueing so concurrent callers never duplicate
    safeRemoveLocalStorage(GUEST_INTERACTION_QUEUE_KEY);

    let mergedCount = 0;
    for (const event of queued) {
      if (
        event.type === 'PRODUCT_VIEW' &&
        pruneAndCheckProductViewDedupe(cleanUid, event.itemId, event.occurredAt || Date.now())
      ) {
        continue;
      }
      state.pendingBatch.push(event);
      mergedCount++;
    }

    if (mergedCount > 0) {
      scheduleDebouncedFlush();
    }
    return mergedCount;
  } catch (err) {
    logTrackerBreadcrumb('guest_merge_failed', {
      userId: cleanUid,
      error: err instanceof Error ? err.message : String(err),
    });
    return 0;
  }
}

/**
 * Client-safe interaction tracker:
 * - Guests: capped localStorage queue only (zero Firestore/API writes).
 * - Logged-in: 30m PRODUCT_VIEW dedupe per (uid, itemId), 6s debounce + pagehide flush.
 * - Fail-safe: never throws or blocks UI/cart/checkout.
 */
export async function trackProductInteraction(
  input: TrackProductInteractionInput
): Promise<void> {
  try {
    const cleanEvent = sanitizeEvent(input);
    if (!cleanEvent) {
      logTrackerBreadcrumb('invalid_event_ignored', {
        type: input?.type,
        itemId: input?.itemId,
      });
      return;
    }

    const cleanUid = typeof input.userId === 'string' && input.userId.trim()
      ? input.userId.trim()
      : null;

    if (!cleanUid) {
      if (
        cleanEvent.type === 'PRODUCT_VIEW' &&
        pruneAndCheckProductViewDedupe('guest', cleanEvent.itemId, cleanEvent.occurredAt)
      ) {
        return;
      }
      bufferGuestInteraction(cleanEvent);
      return;
    }

    const state = getState();
    state.activeUserId = cleanUid;
    if (state.mergedGuestForUid !== cleanUid) {
      await mergeGuestInteractionsOnSignIn(cleanUid);
    }

    if (
      cleanEvent.type === 'PRODUCT_VIEW' &&
      pruneAndCheckProductViewDedupe(cleanUid, cleanEvent.itemId, cleanEvent.occurredAt)
    ) {
      return;
    }

    if (state.pendingBatch.length >= MAX_PENDING_BATCH_LENGTH) {
      state.pendingBatch.shift();
    }
    state.pendingBatch.push(cleanEvent);
    scheduleDebouncedFlush();
  } catch (err) {
    logTrackerBreadcrumb('track_failed', {
      type: input?.type,
      itemId: input?.itemId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function __setTrackerFlushTransportForTest(transport: FlushTransport | null): void {
  getState().customTransport = transport;
}

export function __resetTrackerStateForTest(): void {
  const state = getState();
  if (state.flushTimer) {
    clearTimeout(state.flushTimer);
  }
  state.activeUserId = null;
  state.pendingBatch = [];
  state.flushTimer = null;
  state.isFlushing = false;
  state.mergedGuestForUid = null;
  state.viewDedupeMemory.clear();
  state.customTransport = null;
  safeRemoveLocalStorage(GUEST_INTERACTION_QUEUE_KEY);
}
