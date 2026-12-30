import { resolveEffectivePlan } from '@/lib/plans/entitlements';
import type { BilingualText } from '@/types/admin';
import type { StoreProfile } from '@/types/catalog';

export type CanonicalPlanKey = 'starter' | 'growth' | 'power';

export interface SavedBasketItem {
  storeItemId: string;
  masterItemId: string;
  name: BilingualText;
  unit: string;
  imageUrl: string;
  mrp: number;
  sellingPrice: number;
  qty: number;
  categoryId?: string;
}

export interface UsualBasket {
  id: string;
  name: string;
  storeId: string;
  storeName: BilingualText;
  cityId: string;
  items: SavedBasketItem[];
  updatedAt: string;
}

export interface SellerBasketTemplate {
  id: string;
  name: string;
  storeId: string;
  items: Array<{
    storeItemId: string;
    name: BilingualText;
    unit: string;
    sellingPrice: number;
    qty: number;
  }>;
  updatedAt: string;
}

export interface SellerBasketLimits {
  planId: CanonicalPlanKey;
  maxTemplates: number | null; // null = unlimited
}

export const MAX_BUYER_BASKETS = 20;
export const MAX_BASKET_ITEMS = 25;

const BUYER_STORAGE_PREFIX = 'hd_usual_baskets_v1:';
const SELLER_STORAGE_PREFIX = 'hd_seller_basket_templates_v1:';

export function getSellerBasketLimits(store: StoreProfile | null | undefined): SellerBasketLimits {
  const tier = resolveEffectivePlan(store);
  if (tier === 'POWER') return { planId: 'power', maxTemplates: null };
  if (tier === 'GROWTH') return { planId: 'growth', maxTemplates: null };
  return { planId: 'starter', maxTemplates: 1 };
}

function buyerStorageKey(userId?: string): string {
  return `${BUYER_STORAGE_PREFIX}${userId || 'guest'}`;
}

function sellerStorageKey(storeId: string): string {
  return `${SELLER_STORAGE_PREFIX}${storeId}`;
}

export function readUsualBaskets(userId?: string): UsualBasket[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(buyerStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is UsualBasket =>
        Boolean(b) &&
        typeof b.id === 'string' &&
        typeof b.name === 'string' &&
        typeof b.storeId === 'string' &&
        Array.isArray(b.items)
    );
  } catch {
    return [];
  }
}

export function saveUsualBasket(
  userId: string | undefined,
  basket: Omit<UsualBasket, 'id' | 'updatedAt'> & { id?: string }
): UsualBasket[] {
  if (typeof window === 'undefined') return [];
  const existing = readUsualBaskets(userId);
  const id = basket.id || `ub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry: UsualBasket = {
    id,
    name: basket.name.trim().slice(0, 60),
    storeId: basket.storeId,
    storeName: basket.storeName,
    cityId: basket.cityId,
    items: basket.items.slice(0, MAX_BASKET_ITEMS).map((item) => ({
      ...item,
      qty: Math.max(1, Math.min(99, Math.floor(Number(item.qty || 1)))),
    })),
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing.filter((b) => b.id !== id)].slice(0, MAX_BUYER_BASKETS);
  try {
    window.localStorage.setItem(buyerStorageKey(userId), JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteUsualBasket(userId: string | undefined, basketId: string): UsualBasket[] {
  if (typeof window === 'undefined') return [];
  const next = readUsualBaskets(userId).filter((b) => b.id !== basketId);
  try {
    window.localStorage.setItem(buyerStorageKey(userId), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function readSellerBasketTemplates(storeId: string): SellerBasketTemplate[] {
  if (typeof window === 'undefined' || !storeId) return [];
  try {
    const raw = window.localStorage.getItem(sellerStorageKey(storeId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is SellerBasketTemplate =>
        Boolean(t) &&
        typeof t.id === 'string' &&
        typeof t.name === 'string' &&
        typeof t.storeId === 'string' &&
        Array.isArray(t.items)
    );
  } catch {
    return [];
  }
}

export function saveSellerBasketTemplate(
  storeId: string,
  template: Omit<SellerBasketTemplate, 'id' | 'updatedAt'> & { id?: string },
  maxTemplates: number | null
): { ok: true; templates: SellerBasketTemplate[] } | { ok: false; reason: 'limit_reached' } {
  if (typeof window === 'undefined' || !storeId) {
    return { ok: true, templates: [] };
  }
  const existing = readSellerBasketTemplates(storeId);
  const isUpdate = Boolean(template.id && existing.some((t) => t.id === template.id));
  if (!isUpdate && maxTemplates !== null && existing.length >= maxTemplates) {
    return { ok: false, reason: 'limit_reached' };
  }
  const id = template.id || `sbt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry: SellerBasketTemplate = {
    id,
    name: template.name.trim().slice(0, 60),
    storeId,
    items: template.items.slice(0, MAX_BASKET_ITEMS).map((item) => ({
      ...item,
      qty: Math.max(1, Math.min(99, Math.floor(Number(item.qty || 1)))),
    })),
    updatedAt: new Date().toISOString(),
  };
  const next = [entry, ...existing.filter((t) => t.id !== id)];
  try {
    window.localStorage.setItem(sellerStorageKey(storeId), JSON.stringify(next));
  } catch {
    // ignore
  }
  return { ok: true, templates: next };
}

export function deleteSellerBasketTemplate(
  storeId: string,
  templateId: string
): SellerBasketTemplate[] {
  if (typeof window === 'undefined' || !storeId) return [];
  const next = readSellerBasketTemplates(storeId).filter((t) => t.id !== templateId);
  try {
    window.localStorage.setItem(sellerStorageKey(storeId), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function buildShareableBasketUrl(params: {
  storeId: string;
  locale: 'en' | 'kn';
  basketName: string;
  items: Array<{ storeItemId: string; qty: number }>;
}): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://hylodirect.in';
  const encodedItems = params.items
    .slice(0, MAX_BASKET_ITEMS)
    .filter((i) => i.storeItemId && !i.storeItemId.includes('/'))
    .map((i) => `${i.storeItemId}:${Math.max(1, Math.min(99, Math.floor(Number(i.qty || 1))))}`)
    .join(',');
  const url = new URL(`/${params.locale}/cart`, origin);
  url.searchParams.set('storeId', params.storeId);
  url.searchParams.set('basket', encodedItems);
  if (params.basketName.trim()) {
    url.searchParams.set('basketName', params.basketName.trim().slice(0, 60));
  }
  url.searchParams.set('utm_source', 'wa_basket');
  return url.toString();
}

export function parseSharedBasketParam(
  rawBasket: string | null | undefined
): Array<{ storeItemId: string; qty: number }> {
  if (!rawBasket || typeof rawBasket !== 'string') return [];
  const out: Array<{ storeItemId: string; qty: number }> = [];
  const seen = new Set<string>();
  for (const pair of rawBasket.split(',')) {
    const [rawId, rawQty] = pair.split(':');
    const id = (rawId || '').trim();
    if (!id || id.length > 150 || id.includes('/') || seen.has(id)) continue;
    const parsedQty = Number(rawQty);
    const qty = Number.isFinite(parsedQty) ? Math.max(1, Math.min(99, Math.floor(parsedQty))) : 1;
    seen.add(id);
    out.push({ storeItemId: id, qty });
    if (out.length >= MAX_BASKET_ITEMS) break;
  }
  return out;
}
