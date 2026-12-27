'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiFetch } from '@/lib/api/client';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useLocale } from 'next-intl';
import { HyloToast } from '@/components/common/HyloMessaging';
import { getHyloMessage } from '@/lib/messages/catalog';

const GUEST_WISHLIST_KEY = 'hylodirect_wishlist_guest_v1';

interface WishlistContextValue {
  itemIds: string[];
  ready: boolean;
  hasItem: (itemId: string) => boolean;
  toggleItem: (itemId: string) => Promise<void>;
  error: string | null;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

function readGuestWishlist(): string[] {
  try {
    const raw = localStorage.getItem(GUEST_WISHLIST_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === 'string'))].slice(0, 200);
  } catch {
    return [];
  }
}

function writeGuestWishlist(itemIds: string[]) {
  localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(itemIds));
}

async function fetchWishlist(method: 'GET' | 'POST' | 'DELETE', itemIds?: string[]) {
  const itemId = itemIds?.[0];
  const response = await apiFetch(
    method === 'DELETE'
      ? `/api/v1/customer/wishlist?itemId=${encodeURIComponent(itemId || '')}`
      : '/api/v1/customer/wishlist',
    {
      method,
      headers: {
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(method === 'POST' ? { body: JSON.stringify({ itemIds }) } : {}),
    }
  );
  const result = (await response.json()) as {
    error?: string;
    items?: Array<{ storeItemId: string }>;
    truncated?: boolean;
    skippedItemCount?: number;
  };
  if (!response.ok) throw new Error(result.error || 'Could not sync your wishlist.');
  return {
    itemIds: result.items?.map((item) => item.storeItemId) ?? [],
    truncated: result.truncated || false,
    skippedItemCount: result.skippedItemCount || 0,
  };
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const locale = useLocale() as 'en' | 'kn';
  const { user, ready: authReady } = useAuthSession();
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [dataUserKey, setDataUserKey] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const userKey = user?.uid || 'guest';
  const ready = authReady && hasLoaded && dataUserKey === userKey;
  const visibleItemIds = useMemo(() => (ready ? itemIds : []), [ready, itemIds]);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const sync = async () => {
      setError(null);
      if (!user) {
        if (active) {
          setItemIds(readGuestWishlist());
          setDataUserKey('guest');
          setHasLoaded(true);
        }
        return;
      }

      const guestItems = readGuestWishlist();
      try {
        if (guestItems.length > 0) {
          const mergeResult = await fetchWishlist('POST', guestItems);
          if (mergeResult.truncated || mergeResult.skippedItemCount > 0) {
            setError('Some saved items could not be synced because your wishlist is full or a product is no longer available.');
          }
          localStorage.removeItem(GUEST_WISHLIST_KEY);
        }
        const remoteItems = await fetchWishlist('GET');
        if (active) {
          setItemIds(remoteItems.itemIds);
          setDataUserKey(user.uid);
          setHasLoaded(true);
        }
      } catch (syncError) {
        if (active) {
          setItemIds(guestItems);
          setError(syncError instanceof Error ? syncError.message : 'Could not sync your wishlist.');
          setDataUserKey(user.uid);
          setHasLoaded(true);
        }
      }
    };
    void sync();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const toggleItem = useCallback(
    async (itemId: string) => {
      if (!ready) return;
      const previous = visibleItemIds;
      const removing = previous.includes(itemId);
      const next = removing ? previous.filter((id) => id !== itemId) : [...previous, itemId];
      if (next.length > 200) {
        setError('A wishlist can contain up to 200 items.');
        return;
      }
      setItemIds(next);
      setError(null);
      if (!removing) {
        setSuccess(getHyloMessage('wishlist', 'success', locale));
      } else {
        setSuccess(null);
      }

      try {
        if (!user) {
          writeGuestWishlist(next.slice(0, 200));
        } else if (removing) {
          await fetchWishlist('DELETE', [itemId]);
        } else {
          const result = await fetchWishlist('POST', [itemId]);
          if (result.skippedItemCount > 0) throw new Error('This product is no longer available.');
        }
      } catch (toggleError) {
        setItemIds(previous);
        setSuccess(null);
        setError(toggleError instanceof Error ? toggleError.message : 'Could not update your wishlist.');
      }
    },
    [locale, ready, user, visibleItemIds]
  );

  const value = useMemo(
    () => ({
      itemIds: visibleItemIds,
      ready,
      hasItem: (itemId: string) => visibleItemIds.includes(itemId),
      toggleItem,
      error,
    }),
    [visibleItemIds, ready, toggleItem, error]
  );

  return (
    <WishlistContext.Provider value={value}>
      {children}
      {error && (
        <HyloToast position="bottom" tone="error" message={error} onDismiss={() => setError(null)} />
      )}
      {success && (
        <HyloToast
          position="bottom"
          tone="success"
          message={success}
          durationMs={2_200}
          onDismiss={() => setSuccess(null)}
        />
      )}
    </WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist must be used within WishlistProvider.');
  return context;
}
