'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BookmarkPlus, ShoppingBag, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart, type AddToCartBatchItem } from '@/components/customer/CartProvider';
import {
  deleteUsualBasket,
  parseSharedBasketParam,
  readUsualBaskets,
  saveUsualBasket,
  type UsualBasket,
} from '@/lib/cart/usual-baskets';
import { formatInr } from '@/lib/format/currency';
import type { BilingualText } from '@/types/admin';
import type { StoreProfile } from '@/types/catalog';

interface BatchItemRow {
  id: string;
  storeId: string;
  masterItemId?: string;
  categoryId?: string;
  name: BilingualText;
  unit: string;
  imageUrl: string;
  mrp: number;
  sellingPrice: number;
  stockQty?: number;
  isAvailable?: boolean;
}

export function UsualBasketsSection({
  showSaveButton = false,
}: {
  showSaveButton?: boolean;
}) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('usualBaskets');
  const { user } = useAuthSession();
  const { cart, addItemsBatch } = useCart();

  const [baskets, setBaskets] = useState<UsualBasket[]>([]);
  const [savingOpen, setSavingOpen] = useState(false);
  const [basketNameInput, setBasketNameInput] = useState('');
  const [busyBasketId, setBusyBasketId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning'; text: string } | null>(null);
  const sharedHandledRef = useRef(false);

  useEffect(() => {
    queueMicrotask(() => {
      setBaskets(readUsualBaskets(user?.uid));
    });
  }, [user?.uid]);

  const hydrateAndAddItems = useCallback(
    async (params: {
      busyKey: string;
      storeId: string;
      fallbackStoreName: BilingualText;
      fallbackCityId: string;
      requestedItems: Array<{ storeItemId: string; qty: number; savedPrice?: number }>;
    }) => {
      if (params.requestedItems.length === 0) return;
      setBusyBasketId(params.busyKey);
      setNotice(null);
      try {
        const itemIds = params.requestedItems.map((i) => i.storeItemId).slice(0, 25);
        const [batchRes, storeRes] = await Promise.all([
          fetch('/api/v1/catalog/items/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itemIds }),
          }),
          fetch(`/api/v1/stores/${encodeURIComponent(params.storeId)}?metaOnly=1`).catch(() => null),
        ]);

        const batchJson = (await batchRes.json().catch(() => null)) as {
          items?: BatchItemRow[];
        } | null;
        const storeJson = storeRes && storeRes.ok
          ? ((await storeRes.json().catch(() => null)) as { store?: StoreProfile | null } | null)
          : null;

        const liveStore = storeJson?.store || null;
        const storeName: BilingualText = liveStore?.name || params.fallbackStoreName;
        const cityId = liveStore?.cityId || params.fallbackCityId || '';

        const byId = new Map<string, BatchItemRow>();
        for (const row of batchJson?.items || []) {
          byId.set(row.id, row);
        }

        const toAdd: AddToCartBatchItem[] = [];
        let skippedOos = 0;
        let priceChanged = 0;

        for (const reqItem of params.requestedItems) {
          const live = byId.get(reqItem.storeItemId);
          if (
            !live ||
            live.storeId !== params.storeId ||
            live.isAvailable === false ||
            (typeof live.stockQty === 'number' && live.stockQty <= 0)
          ) {
            skippedOos++;
            continue;
          }
          if (
            typeof reqItem.savedPrice === 'number' &&
            reqItem.savedPrice > 0 &&
            Math.round(live.sellingPrice) !== Math.round(reqItem.savedPrice)
          ) {
            priceChanged++;
          }
          toAdd.push({
            storeItemId: live.id,
            masterItemId: live.masterItemId || live.id,
            storeId: live.storeId,
            storeName,
            cityId,
            categoryId: live.categoryId,
            name: live.name,
            unit: live.unit,
            imageUrl: live.imageUrl,
            mrp: live.mrp,
            sellingPrice: live.sellingPrice,
            stockQty: live.stockQty,
            qty: reqItem.qty,
          });
        }

        if (toAdd.length === 0) {
          setNotice({ tone: 'warning', text: t('allOutOfStock') });
          return;
        }

        const result = addItemsBatch(toAdd);
        const totalSkipped = skippedOos + result.skippedCount;
        if (result.pendingSwitch) {
          setNotice({
            tone: 'info',
            text: totalSkipped > 0
              ? t('switchWithSkipped', { skipped: totalSkipped })
              : t('switchStorePrompt'),
          });
          return;
        }

        const parts: string[] = [t('addedCountMsg', { count: result.addedCount })];
        if (totalSkipped > 0) parts.push(t('skippedOosMsg', { count: totalSkipped }));
        if (priceChanged > 0) parts.push(t('priceUpdatedMsg', { count: priceChanged }));
        setNotice({
          tone: totalSkipped > 0 || priceChanged > 0 ? 'warning' : 'info',
          text: parts.join(' · '),
        });
      } catch {
        setNotice({ tone: 'warning', text: t('loadError') });
      } finally {
        setBusyBasketId(null);
      }
    },
    [addItemsBatch, t]
  );

  // Auto-load shared WhatsApp basket deep-link (`?storeId=...&basket=id:qty,...&basketName=...`)
  useEffect(() => {
    if (sharedHandledRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sharedStoreId = params.get('storeId')?.trim() || '';
    const sharedItems = parseSharedBasketParam(params.get('basket'));
    if (!sharedStoreId || sharedStoreId.includes('/') || sharedItems.length === 0) return;
    sharedHandledRef.current = true;
    const sharedName = params.get('basketName')?.trim() || t('sharedBasketFallback');

    queueMicrotask(() => {
      void hydrateAndAddItems({
        busyKey: 'shared_link',
        storeId: sharedStoreId,
        fallbackStoreName: { en: sharedName, kn: sharedName },
        fallbackCityId: '',
        requestedItems: sharedItems,
      });
    });

    // Clean query params so reloading does not re-add the basket
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('basket');
      cleanUrl.searchParams.delete('basketName');
      cleanUrl.searchParams.delete('storeId');
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
    } catch {
      // ignore history errors
    }
  }, [hydrateAndAddItems, t]);

  const handleSaveCurrentCart = () => {
    if (!cart || cart.items.length === 0) return;
    const cleanName = basketNameInput.trim();
    if (!cleanName) return;
    const updated = saveUsualBasket(user?.uid, {
      name: cleanName,
      storeId: cart.storeId,
      storeName: cart.storeName,
      cityId: cart.cityId,
      items: cart.items.map((item) => ({
        storeItemId: item.storeItemId,
        masterItemId: item.masterItemId,
        name: item.name,
        unit: item.unit,
        imageUrl: item.imageUrl,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        qty: item.qty,
      })),
    });
    setBaskets(updated);
    setBasketNameInput('');
    setSavingOpen(false);
    setNotice({ tone: 'info', text: t('savedSuccess', { name: cleanName }) });
  };

  const handleDelete = (basketId: string) => {
    setBaskets(deleteUsualBasket(user?.uid, basketId));
  };

  return (
    <section
      aria-label={t('sectionTitle')}
      className="space-y-2.5 rounded-2xl border border-line bg-surface p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold leading-[1.4] text-ink">
            {t('sectionTitle')}
          </h3>
          {baskets.length === 0 && !showSaveButton && (
            <p className="mt-0.5 text-[11px] leading-[1.4] text-muted">
              {t('emptyHint')}
            </p>
          )}
        </div>
        {showSaveButton && cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={() => setSavingOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold leading-[1.4] text-brand transition hover:bg-info-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-info"
          >
            <BookmarkPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('saveCurrentBtn')}</span>
          </button>
        )}
      </div>

      {/* Inline Save Current Cart Form */}
      {savingOpen && cart && cart.items.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface-subtle p-2.5 sm:flex-row">
          <input
            type="text"
            maxLength={50}
            value={basketNameInput}
            onChange={(e) => setBasketNameInput(e.target.value)}
            placeholder={t('namePlaceholder')}
            aria-label={t('nameAriaLabel')}
            className="min-h-[44px] flex-1 rounded-xl border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 dark:focus:border-accent"
          />
          <button
            type="button"
            disabled={!basketNameInput.trim()}
            onClick={handleSaveCurrentCart}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover disabled:opacity-45"
          >
            {t('confirmSaveBtn')}
          </button>
        </div>
      )}

      {notice && (
        <p
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs font-medium leading-[1.4] ${
            notice.tone === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-100'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200'
          }`}
        >
          {notice.text}
        </p>
      )}

      {baskets.length === 0 ? (
        showSaveButton && (
          <p className="text-xs leading-[1.4] text-muted">{t('emptyHint')}</p>
        )
      ) : (
        <div className="space-y-2">
          {baskets.map((basket) => {
            const itemCount = basket.items.reduce((sum, i) => sum + Math.max(1, i.qty), 0);
            const estTotal = basket.items.reduce(
              (sum, i) => sum + Number(i.sellingPrice || 0) * Math.max(1, i.qty),
              0
            );
            const storeLabel =
              (locale === 'kn' ? basket.storeName?.kn : basket.storeName?.en) ||
              basket.storeName?.en ||
              basket.storeName?.kn ||
              '';
            const isBusy = busyBasketId === basket.id;

            return (
              <div
                key={basket.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold leading-[1.4] text-ink">
                    {basket.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] tabular-nums leading-[1.4] text-muted">
                    {storeLabel ? `${storeLabel} · ` : ''}
                    {t('itemCount', { count: itemCount })} · {formatInr(estTotal)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void hydrateAndAddItems({
                        busyKey: basket.id,
                        storeId: basket.storeId,
                        fallbackStoreName: basket.storeName,
                        fallbackCityId: basket.cityId,
                        requestedItems: basket.items.map((item) => ({
                          storeItemId: item.storeItemId,
                          qty: item.qty,
                          savedPrice: item.sellingPrice,
                        })),
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.4] text-white transition hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                  >
                    <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <span>{t('addToCartBtn')}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={t('deleteAria')}
                    onClick={() => handleDelete(basket.id)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-line bg-surface text-muted transition hover:border-rose-300 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
