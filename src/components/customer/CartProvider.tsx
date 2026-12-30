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
import { useLocale } from 'next-intl';
import { ShoppingBag, X } from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { HyloToastStack, type HyloToastItem } from '@/components/common/HyloMessaging';
import {
  readCart,
  readCartWithStatus,
  writeCart,
  type CartReadIssue,
} from '@/lib/cart/storage';
import { getHyloMessage } from '@/lib/messages/catalog';
import {
  mergeGuestInteractionsOnSignIn,
  trackProductInteraction,
} from '@/lib/ranking/personalizationTracker';
import type { BilingualText } from '@/types/admin';
import type { LocalCartItem, LocalCartState } from '@/types/inventory';
import type { BundleConstituent } from '@/types/phase4';

export interface AddToCartInput {
  storeItemId: string;
  masterItemId: string;
  storeId: string;
  storeName: BilingualText;
  cityId: string;
  categoryId?: string;
  name: BilingualText;
  unit: string;
  imageUrl: string;
  mrp: number;
  sellingPrice: number;
  stockQty?: number;
  isCombo?: boolean;
  bundleId?: string;
  bundleConstituents?: BundleConstituent[];
}

export interface AddToCartBatchItem extends AddToCartInput {
  qty?: number;
}

interface CartContextValue {
  cart: LocalCartState | null;
  cartReady: boolean;
  cartIssue: CartReadIssue | 'write' | null;
  retryCartStorage: () => void;
  totalCount: number;
  subtotal: number;
  totalSavings: number;
  getItemQty: (storeItemId: string) => number;
  addItem: (input: AddToCartInput) => void;
  addItemsBatch: (inputs: AddToCartBatchItem[]) => {
    addedCount: number;
    skippedCount: number;
    pendingSwitch: boolean;
  };
  updateQty: (storeItemId: string, delta: number) => void;
  removeItem: (storeItemId: string) => LocalCartItem | null;
  clearActiveCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const { user, ready: authReady } = useAuthSession();
  const userId = user?.uid;

  const [cart, setCart] = useState<LocalCartState | null>(null);
  const [cartReady, setCartReady] = useState(false);
  const [cartIssue, setCartIssue] = useState<CartReadIssue | 'write' | null>(null);
  const [toasts, setToasts] = useState<HyloToastItem[]>([]);
  const [pendingSwitchItem, setPendingSwitchItem] = useState<AddToCartInput | null>(null);
  const [pendingSwitchBatch, setPendingSwitchBatch] = useState<AddToCartBatchItem[] | null>(null);

  const syncCartFromStorage = useCallback(() => {
    const result = readCartWithStatus(userId);
    setCart(result.cart);
    setCartIssue(result.issue);
    setCartReady(true);
  }, [userId]);

  useEffect(() => {
    if (!authReady) {
      queueMicrotask(() => {
        setCartReady(false);
      });
      return;
    }
    queueMicrotask(() => {
      setCart(null);
      setCartReady(false);
      syncCartFromStorage();
      void mergeGuestInteractionsOnSignIn(userId);
    });
    window.addEventListener('storage', syncCartFromStorage);
    window.addEventListener('hylodirect:cart-changed', syncCartFromStorage);
    return () => {
      window.removeEventListener('storage', syncCartFromStorage);
      window.removeEventListener('hylodirect:cart-changed', syncCartFromStorage);
    };
  }, [authReady, syncCartFromStorage]);

  const retryCartStorage = useCallback(() => {
    if (cartIssue === 'write') {
      try {
        writeCart(userId, cart);
        setCartIssue(null);
      } catch {
        setCartIssue('write');
      }
      return;
    }
    syncCartFromStorage();
  }, [cart, cartIssue, syncCartFromStorage, userId]);

  const commitCart = useCallback(
    (next: LocalCartState | null, showAddedToast = false, addedLabel?: string) => {
      setCart(next);
      setCartReady(true);
      try {
        writeCart(userId, next);
        setCartIssue(null);
      } catch {
        setCartIssue('write');
      }
      if (showAddedToast && next && next.items.length > 0) {
        const count = next.items.reduce((sum, i) => sum + Number(i.qty || 0), 0);
        const shortLabel =
          addedLabel && addedLabel.length > 26 ? `${addedLabel.slice(0, 24).trim()}…` : addedLabel;
        const baseMsg = shortLabel
          ? isKn
            ? `${shortLabel} ಸೇರಿಸಲಾಗಿದೆ`
            : `Added ${shortLabel}`
          : getHyloMessage('cart', 'success', locale);

        setToasts([
          {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            tone: 'success',
            message: isKn
              ? `${baseMsg} · ಬುಟ್ಟಿಯಲ್ಲಿ ${count}`
              : `${baseMsg} · ${count} in bag`,
          },
        ]);
      }
    },
    [isKn, locale, userId]
  );

  const trackAddEvent = useCallback((storeItemId: string) => {
    fetch('/api/v1/storefront/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeItemId, event: 'add_to_cart' }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  const applyAddItem = useCallback(
    (input: AddToCartInput, replaceExisting = false) => {
      const current = replaceExisting ? null : readCart(userId);
      const baseCart: LocalCartState =
        current && current.storeId === input.storeId
          ? { ...current, items: [...current.items] }
          : {
              storeId: input.storeId,
              storeName: input.storeName,
              cityId: input.cityId,
              items: [],
              updatedAt: new Date().toISOString(),
            };

      const idx = baseCart.items.findIndex((i) => i.storeItemId === input.storeItemId);
      if (idx >= 0) {
        const currentQty = baseCart.items[idx].qty;
        const maxStock = input.stockQty ?? baseCart.items[idx].stockQty;
        if (typeof maxStock === 'number' && currentQty + 1 > maxStock) {
          setToasts([
            {
              id: `${Date.now()}_stock`,
              tone: 'warning',
              message: isKn
                ? `ಗರಿಷ್ಠ ${maxStock} ಮಾತ್ರ ಲಭ್ಯವಿದೆ`
                : `Only ${maxStock} available in stock`,
            },
          ]);
          return;
        }
        baseCart.items[idx] = {
          ...baseCart.items[idx],
          qty: currentQty + 1,
          stockQty: maxStock ?? baseCart.items[idx].stockQty,
        };
      } else {
        if (typeof input.stockQty === 'number' && input.stockQty <= 0) {
          setToasts([
            {
              id: `${Date.now()}_oos`,
              tone: 'warning',
              message: isKn ? 'ಈಗ ಸ್ಟಾಕ್ ಲಭ್ಯವಿಲ್ಲ' : 'Currently out of stock',
            },
          ]);
          return;
        }
        const newItem: LocalCartItem = {
          storeItemId: input.storeItemId,
          masterItemId: input.masterItemId,
          name: input.name,
          unit: input.unit,
          imageUrl: input.imageUrl,
          mrp: input.mrp,
          sellingPrice: input.sellingPrice,
          qty: 1,
          stockQty: input.stockQty,
          ...(input.isCombo ? { isCombo: true } : {}),
          ...(input.bundleId ? { bundleId: input.bundleId } : {}),
          ...(input.bundleConstituents ? { bundleConstituents: input.bundleConstituents } : {}),
        };
        baseCart.items.push(newItem);
        trackAddEvent(input.storeItemId);
        void trackProductInteraction({
          type: 'ADD_TO_CART',
          itemId: input.storeItemId,
          storeId: input.storeId,
          categoryId: input.categoryId || (input.isCombo ? 'bundles' : 'general'),
          masterItemId: input.masterItemId,
          price: input.sellingPrice,
          userId,
        });
      }

      baseCart.updatedAt = new Date().toISOString();
      const itemLabel = (isKn ? input.name.kn : input.name.en) || input.name.en;
      commitCart(baseCart, true, itemLabel);
    },
    [commitCart, isKn, trackAddEvent, user?.uid]
  );

  const applyAddBatch = useCallback(
    (inputs: AddToCartBatchItem[], replaceExisting: boolean) => {
      if (inputs.length === 0) return { addedCount: 0, skippedCount: 0 };
      const first = inputs[0];
      const current = replaceExisting ? null : readCart(userId);
      const baseCart: LocalCartState =
        current && current.storeId === first.storeId
          ? { ...current, items: [...current.items] }
          : {
              storeId: first.storeId,
              storeName: first.storeName,
              cityId: first.cityId,
              items: [],
              updatedAt: new Date().toISOString(),
            };

      let addedCount = 0;
      let skippedCount = 0;

      for (const input of inputs) {
        if (input.storeId !== baseCart.storeId) {
          skippedCount++;
          continue;
        }
        const desiredQty = Math.max(1, Math.min(99, Math.floor(Number(input.qty ?? 1))));
        const maxStock = typeof input.stockQty === 'number' ? input.stockQty : undefined;
        if (maxStock !== undefined && maxStock <= 0) {
          skippedCount++;
          continue;
        }

        const idx = baseCart.items.findIndex((i) => i.storeItemId === input.storeItemId);
        if (idx >= 0) {
          const currentQty = baseCart.items[idx].qty;
          const cap = maxStock ?? baseCart.items[idx].stockQty;
          const nextQty =
            cap !== undefined ? Math.min(cap, currentQty + desiredQty) : currentQty + desiredQty;
          if (nextQty <= currentQty) {
            skippedCount++;
            continue;
          }
          baseCart.items[idx] = {
            ...baseCart.items[idx],
            qty: nextQty,
            mrp: input.mrp,
            sellingPrice: input.sellingPrice,
            stockQty: cap ?? baseCart.items[idx].stockQty,
          };
          addedCount++;
        } else {
          const qtyToAdd = maxStock !== undefined ? Math.min(maxStock, desiredQty) : desiredQty;
          if (qtyToAdd <= 0) {
            skippedCount++;
            continue;
          }
          baseCart.items.push({
            storeItemId: input.storeItemId,
            masterItemId: input.masterItemId,
            name: input.name,
            unit: input.unit,
            imageUrl: input.imageUrl,
            mrp: input.mrp,
            sellingPrice: input.sellingPrice,
            qty: qtyToAdd,
            stockQty: maxStock,
            ...(input.isCombo ? { isCombo: true } : {}),
            ...(input.bundleId ? { bundleId: input.bundleId } : {}),
            ...(input.bundleConstituents ? { bundleConstituents: input.bundleConstituents } : {}),
          });
          addedCount++;
        }
      }

      if (addedCount > 0) {
        baseCart.updatedAt = new Date().toISOString();
        commitCart(baseCart, false);
        setToasts([
          {
            id: `${Date.now()}_batch`,
            tone: 'success',
            message: isKn
              ? `${addedCount} ವಸ್ತುಗಳನ್ನು ಬುಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ`
              : `Added ${addedCount} ${addedCount === 1 ? 'item' : 'items'} to cart`,
          },
        ]);
      }
      return { addedCount, skippedCount };
    },
    [commitCart, isKn, userId]
  );

  const addItemsBatch = useCallback(
    (inputs: AddToCartBatchItem[]) => {
      const eligible = inputs.filter(
        (input) => typeof input.stockQty !== 'number' || input.stockQty > 0
      );
      const preSkipped = inputs.length - eligible.length;
      if (eligible.length === 0) {
        return { addedCount: 0, skippedCount: preSkipped, pendingSwitch: false };
      }
      const first = eligible[0];
      const current = readCart(userId);
      if (current && current.items.length > 0 && current.storeId !== first.storeId) {
        setPendingSwitchBatch(eligible);
        setPendingSwitchItem(first);
        return { addedCount: 0, skippedCount: preSkipped, pendingSwitch: true };
      }
      const res = applyAddBatch(eligible, false);
      return {
        addedCount: res.addedCount,
        skippedCount: res.skippedCount + preSkipped,
        pendingSwitch: false,
      };
    },
    [applyAddBatch, userId]
  );

  const addItem = useCallback(
    (input: AddToCartInput) => {
      const current = readCart(user?.uid);
      if (current && current.items.length > 0 && current.storeId !== input.storeId) {
        setPendingSwitchBatch(null);
        setPendingSwitchItem(input);
        return;
      }
      applyAddItem(input, false);
    },
    [applyAddItem, user?.uid]
  );

  const updateQty = useCallback(
    (storeItemId: string, delta: number) => {
      const current = readCart(user?.uid);
      if (!current) return;
      const items = [...current.items];
      const idx = items.findIndex((i) => i.storeItemId === storeItemId);
      if (idx < 0) return;

      const nextQty = items[idx].qty + delta;
      const maxStock = items[idx].stockQty;
      if (delta > 0 && typeof maxStock === 'number' && nextQty > maxStock) {
        setToasts([
          {
            id: `${Date.now()}_stock`,
            tone: 'warning',
            message: isKn
              ? `ಗರಿಷ್ಠ ${maxStock} ಮಾತ್ರ ಲಭ್ಯವಿದೆ`
              : `Only ${maxStock} available in stock`,
          },
        ]);
        return;
      }
      if (nextQty <= 0) items.splice(idx, 1);
      else items[idx] = { ...items[idx], qty: nextQty };

      commitCart(
        items.length > 0
          ? { ...current, items, updatedAt: new Date().toISOString() }
          : null,
        false
      );
    },
    [commitCart, user?.uid]
  );

  const removeItem = useCallback(
    (storeItemId: string): LocalCartItem | null => {
      const current = readCart(user?.uid);
      if (!current) return null;
      const target = current.items.find((i) => i.storeItemId === storeItemId) || null;
      if (!target) return null;
      const items = current.items.filter((i) => i.storeItemId !== storeItemId);
      commitCart(
        items.length > 0
          ? { ...current, items, updatedAt: new Date().toISOString() }
          : null,
        false
      );
      setToasts([
        {
          id: `removed-${storeItemId}-${Date.now()}`,
          tone: 'info',
          message: isKn ? 'ಕಾರ್ಟ್‌ನಿಂದ ಐಟಂ ತೆಗೆದುಹಾಕಲಾಗಿದೆ' : 'Item removed from your cart',
          action: {
            label: isKn ? 'ಮರುಸ್ಥಾಪಿಸಿ' : 'Undo',
            onClick: () => {
              const active = readCart(user?.uid);
              if (active) {
                if (!active.items.some((item) => item.storeItemId === storeItemId)) {
                  commitCart(
                    { ...active, items: [...active.items, target], updatedAt: new Date().toISOString() },
                    false
                  );
                }
              } else {
                commitCart(
                  { ...current, items: [target], updatedAt: new Date().toISOString() },
                  false
                );
              }
            },
          },
        },
      ]);
      return target;
    },
    [commitCart, isKn, user?.uid]
  );

  const clearActiveCart = useCallback(() => {
    commitCart(null, false);
  }, [commitCart]);

  const getItemQty = useCallback(
    (storeItemId: string) =>
      cart?.items.find((i) => i.storeItemId === storeItemId)?.qty ?? 0,
    [cart]
  );

  const totalCount = useMemo(
    () => cart?.items.reduce((sum, i) => sum + Number(i.qty || 0), 0) ?? 0,
    [cart]
  );
  const subtotal = useMemo(
    () => cart?.items.reduce((sum, i) => sum + Number(i.sellingPrice || 0) * Number(i.qty || 0), 0) ?? 0,
    [cart]
  );
  const totalSavings = useMemo(
    () =>
      cart?.items.reduce(
        (sum, i) => sum + Math.max(0, Number(i.mrp || i.sellingPrice) - Number(i.sellingPrice || 0)) * Number(i.qty || 0),
        0
      ) ?? 0,
    [cart]
  );

  const value = useMemo(
    () => ({
      cart,
      cartReady,
      cartIssue,
      retryCartStorage,
      totalCount,
      subtotal,
      totalSavings,
      getItemQty,
      addItem,
      addItemsBatch,
      updateQty,
      removeItem,
      clearActiveCart,
    }),
    [
      cart,
      cartReady,
      cartIssue,
      retryCartStorage,
      totalCount,
      subtotal,
      totalSavings,
      getItemQty,
      addItem,
      addItemsBatch,
      updateQty,
      removeItem,
      clearActiveCart,
    ]
  );

  return (
    <CartContext.Provider value={value}>
      {children}

      <HyloToastStack
        toasts={toasts}
        durationMs={1800}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {pendingSwitchItem && cart && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="switch-store-cart-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setPendingSwitchItem(null)}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent-surface text-accent">
                  <ShoppingBag className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="switch-store-cart-title" className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ಬೇರೆ ಅಂಗಡಿಯಿಂದ ಬುಟ್ಟಿ ಪ್ರಾರಂಭಿಸುವಿರಾ?' : 'Replace items in cart?'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {isKn
                      ? `ನಿಮ್ಮ ಬುಟ್ಟಿಯಲ್ಲಿ "${sanitizeCustomerDisplayLabel(cart.storeName.kn || cart.storeName.en, 'ಸ್ಥಳೀಯ ಅಂಗಡಿ')}" ಅಂಗಡಿಯ ಸಾಮಾನುಗಳಿವೆ.`
                      : `Your cart currently has items from "${sanitizeCustomerDisplayLabel(cart.storeName.en, 'Local store')}".`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingSwitchItem(null);
                  setPendingSwitchBatch(null);
                }}
                aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {isKn
                ? `ಹೊಸದಾಗಿ "${sanitizeCustomerDisplayLabel(pendingSwitchItem.storeName.kn || pendingSwitchItem.storeName.en, 'ಸ್ಥಳೀಯ ಅಂಗಡಿ')}" ಅಂಗಡಿಯಿಂದ ಬುಟ್ಟಿ ಪ್ರಾರಂಭಿಸಲು ಹಳೆಯ ಬುಟ್ಟಿಯನ್ನು ತೆರವುಗೊಳಿಸಲಾಗುತ್ತದೆ.`
                : `One store per order keeps delivery and direct UPI simple. Clear current cart and add from "${sanitizeCustomerDisplayLabel(pendingSwitchItem.storeName.en, 'Local store')}"?`}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPendingSwitchItem(null);
                  setPendingSwitchBatch(null);
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {isKn ? 'ಇಲ್ಲ, ಹಳೆಯದೇ ಇರಲಿ' : 'Keep current cart'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const batch = pendingSwitchBatch;
                  const item = pendingSwitchItem;
                  setPendingSwitchItem(null);
                  setPendingSwitchBatch(null);
                  if (batch && batch.length > 0) {
                    applyAddBatch(batch, true);
                  } else if (item) {
                    applyAddItem(item, true);
                  }
                }}
                className="rounded-xl bg-brand px-3 py-2.5 text-xs font-extrabold text-accent hover:bg-brand-hover"
              >
                {isKn ? 'ಹೌದು, ಹೊಸದಾಗಿ ಸೇರಿಸಿ' : 'Replace & Add'}
              </button>
            </div>
          </div>
        </div>
      )}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider.');
  return ctx;
}
