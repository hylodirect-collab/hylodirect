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
import { onAuthStateChanged, User } from 'firebase/auth';
import { clientAuth } from '@/lib/firebase/client';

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

async function fetchWishlist(
  user: User,
  method: 'GET' | 'POST' | 'DELETE',
  itemIds?: string[]
) {
  const token = await user.getIdToken();
  const itemId = itemIds?.[0];
  const response = await fetch(
    method === 'DELETE'
      ? `/api/v1/customer/wishlist?itemId=${encodeURIComponent(itemId || '')}`
      : '/api/v1/customer/wishlist',
    {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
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
  const [user, setUser] = useState<User | null>(null);
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(
    () =>
      onAuthStateChanged(clientAuth, (currentUser) => {
        setUser(currentUser);
        setAuthReady(true);
        setReady(false);
      }),
    []
  );

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const sync = async () => {
      setError(null);
      if (!user) {
        setItemIds(readGuestWishlist());
        setReady(true);
        return;
      }

      const guestItems = readGuestWishlist();
      try {
        if (guestItems.length > 0) {
          const mergeResult = await fetchWishlist(user, 'POST', guestItems);
          if (mergeResult.truncated || mergeResult.skippedItemCount > 0) {
            setError('Some saved items could not be synced because your wishlist is full or a product is no longer available.');
          }
          localStorage.removeItem(GUEST_WISHLIST_KEY);
        }
        const remoteItems = await fetchWishlist(user, 'GET');
        if (active) {
          setItemIds(remoteItems.itemIds);
          setReady(true);
        }
      } catch (syncError) {
        if (active) {
          setItemIds(guestItems);
          setError(syncError instanceof Error ? syncError.message : 'Could not sync your wishlist.');
          setReady(true);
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
      const previous = itemIds;
      const removing = previous.includes(itemId);
      const next = removing ? previous.filter((id) => id !== itemId) : [...previous, itemId];
      if (next.length > 200) {
        setError('A wishlist can contain up to 200 items.');
        return;
      }
      setItemIds(next);
      setError(null);

      try {
        if (!user) {
          writeGuestWishlist(next.slice(0, 200));
        } else if (removing) {
          await fetchWishlist(user, 'DELETE', [itemId]);
        } else {
          const result = await fetchWishlist(user, 'POST', [itemId]);
          if (result.skippedItemCount > 0) throw new Error('This product is no longer available.');
        }
      } catch (toggleError) {
        setItemIds(previous);
        setError(toggleError instanceof Error ? toggleError.message : 'Could not update your wishlist.');
      }
    },
    [itemIds, user]
  );

  const value = useMemo(
    () => ({
      itemIds,
      ready,
      hasItem: (itemId: string) => itemIds.includes(itemId),
      toggleItem,
      error,
    }),
    [itemIds, ready, toggleItem, error]
  );

  return (
    <WishlistContext.Provider value={value}>
      {children}
      {error && (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-md rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-rose-700 shadow-xl sm:bottom-5"
        >
          {error}
          <button
            type="button"
            className="ml-3 underline"
            onClick={() => setError(null)}
          >
            Dismiss
          </button>
        </div>
      )}
    </WishlistContext.Provider>
  );
}

export function useWishlist(): WishlistContextValue {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist must be used within WishlistProvider.');
  return context;
}
