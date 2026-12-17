import type { LocalCartState } from '@/types/inventory';

export const LEGACY_CART_STORAGE_KEY = 'hylodirect_cart_v1';
const GUEST_CART_STORAGE_KEY = 'hylodirect_cart_guest_v1';

export function getCartStorageKey(uid: string | null | undefined): string {
  return uid ? `hylodirect_cart_user_v1:${uid}` : GUEST_CART_STORAGE_KEY;
}

export function readCart(uid: string | null | undefined): LocalCartState | null {
  if (typeof window === 'undefined') return null;
  try {
    let raw = window.localStorage.getItem(getCartStorageKey(uid));
    if (!uid && !raw) {
      raw = window.localStorage.getItem(LEGACY_CART_STORAGE_KEY);
    }
    return raw ? (JSON.parse(raw) as LocalCartState) : null;
  } catch {
    return null;
  }
}

export function writeCart(uid: string | null | undefined, cart: LocalCartState | null): void {
  if (typeof window === 'undefined') return;
  const key = getCartStorageKey(uid);
  if (!cart || cart.items.length === 0) {
    window.localStorage.removeItem(key);
  } else {
    window.localStorage.setItem(key, JSON.stringify(cart));
  }
  window.dispatchEvent(new Event('hylodirect:cart-changed'));
}

export function clearCart(uid: string | null | undefined): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(getCartStorageKey(uid));
  window.dispatchEvent(new Event('hylodirect:cart-changed'));
}

export function clearAllCartStorage(): void {
  if (typeof window === 'undefined') return;
  const keysToRemove: string[] = [LEGACY_CART_STORAGE_KEY, GUEST_CART_STORAGE_KEY];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith('hylodirect_cart_user_v1:')) {
      keysToRemove.push(key);
    }
  }
  keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  window.dispatchEvent(new Event('hylodirect:cart-changed'));
}

export function clearGuestCartStorage(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);
  window.localStorage.removeItem(LEGACY_CART_STORAGE_KEY);
  window.dispatchEvent(new Event('hylodirect:cart-changed'));
}

export function migrateGuestCartToUser(uid: string): LocalCartState | null {
  if (typeof window === 'undefined') return null;
  const guestCart = readCart(null);
  if (!guestCart) return null;
  const existingCart = readCart(uid);
  window.localStorage.removeItem(GUEST_CART_STORAGE_KEY);

  if (!existingCart) {
    writeCart(uid, guestCart);
    return guestCart;
  }

  if (existingCart.storeId !== guestCart.storeId) {
    return existingCart;
  }

  const quantities = new Map(existingCart.items.map((item) => [item.storeItemId, item.qty]));
  guestCart.items.forEach((item) => {
    quantities.set(item.storeItemId, (quantities.get(item.storeItemId) || 0) + item.qty);
  });
  const merged: LocalCartState = {
    ...existingCart,
    items: [
      ...existingCart.items.map((item) => ({
        ...item,
        qty: quantities.get(item.storeItemId) || item.qty,
      })),
      ...guestCart.items
        .filter((item) => !existingCart.items.some((existing) => existing.storeItemId === item.storeItemId))
        .map((item) => ({
          ...item,
          qty: quantities.get(item.storeItemId) || item.qty,
        })),
    ],
    updatedAt: new Date().toISOString(),
  };
  writeCart(uid, merged);
  return merged;
}
