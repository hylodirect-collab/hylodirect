import type { LocalCartState } from '@/types/inventory';

export const LEGACY_CART_STORAGE_KEY = 'hylodirect_cart_v1';
const GUEST_CART_STORAGE_KEY = 'hylodirect_cart_guest_v1';

export type CartReadIssue = 'invalid' | 'read';

export interface CartReadResult {
  cart: LocalCartState | null;
  issue: CartReadIssue | null;
}

export function getCartStorageKey(uid: string | null | undefined): string {
  return uid ? `hylodirect_cart_user_v1:${uid}` : GUEST_CART_STORAGE_KEY;
}

function isLocalCartState(value: unknown): value is LocalCartState {
  if (!value || typeof value !== 'object') return false;
  const cart = value as Partial<LocalCartState>;
  if (
    typeof cart.storeId !== 'string' ||
    typeof cart.cityId !== 'string' ||
    typeof cart.updatedAt !== 'string' ||
    !cart.storeName ||
    typeof cart.storeName.en !== 'string' ||
    typeof cart.storeName.kn !== 'string' ||
    !Array.isArray(cart.items)
  ) {
    return false;
  }

  return cart.items.every((item) => {
    if (!item || typeof item !== 'object') return false;
    return (
      typeof item.storeItemId === 'string' &&
      typeof item.masterItemId === 'string' &&
      typeof item.name?.en === 'string' &&
      typeof item.name?.kn === 'string' &&
      (typeof item.unit === 'string' || typeof item.unit === 'undefined') &&
      (typeof item.imageUrl === 'string' || typeof item.imageUrl === 'undefined') &&
      Number.isFinite(item.mrp) &&
      Number.isFinite(item.sellingPrice) &&
      Number.isFinite(item.qty) &&
      item.qty > 0
    );
  });
}

export function readCartWithStatus(uid: string | null | undefined): CartReadResult {
  if (typeof window === 'undefined') return { cart: null, issue: null };
  let sourceKey = getCartStorageKey(uid);
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(sourceKey);
    if (!uid && !raw) {
      sourceKey = LEGACY_CART_STORAGE_KEY;
      raw = window.localStorage.getItem(LEGACY_CART_STORAGE_KEY);
    }
  } catch {
    return { cart: null, issue: 'read' };
  }

  if (!raw) return { cart: null, issue: null };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      window.localStorage.removeItem(sourceKey);
    } catch {
      return { cart: null, issue: 'read' };
    }
    return { cart: null, issue: 'invalid' };
  }

  if (!isLocalCartState(parsed)) {
    try {
      window.localStorage.removeItem(sourceKey);
    } catch {
      return { cart: null, issue: 'read' };
    }
    return { cart: null, issue: 'invalid' };
  }

  const rawCart = parsed as LocalCartState;
  const normalizedCart: LocalCartState = {
    ...rawCart,
    items: rawCart.items.map((item) => ({
      ...item,
      unit: typeof item.unit === 'string' ? item.unit : '',
      imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : '',
    })),
  };

  return { cart: normalizedCart, issue: null };
}

export function readCart(uid: string | null | undefined): LocalCartState | null {
  return readCartWithStatus(uid).cart;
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
