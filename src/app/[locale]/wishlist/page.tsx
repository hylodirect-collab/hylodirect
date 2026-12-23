'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Check, Heart, Share2, ShoppingBag } from 'lucide-react';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { useWishlist } from '@/components/customer/WishlistProvider';
import { useCart } from '@/components/customer/CartProvider';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { StickyBottomBar, StickyButton, StickySummary } from '@/components/common/StickyActionSystem';
import { fetchCityCatalogWithIndexedDB } from '@/lib/search/cityCatalogSearch';
import type { StoreItem } from '@/types/inventory';
import { getHyloMessage } from '@/lib/messages/catalog';
import { HyloAsset } from '@/components/common/HyloBrandAssets';
import { HyloWishlistSkeleton } from '@/components/common/HyloSkeletons';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';

interface WishlistProduct {
  id: string;
  item: StoreItem | null;
}

function WishlistContent() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const searchParams = useSearchParams();
  const openedFromAccount = searchParams.get('from') === 'account';
  const { itemIds, ready } = useWishlist();
  const { addItem } = useCart();
  const { user } = useAuthSession();
  const [products, setProducts] = useState<WishlistProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [sharedOk, setSharedOk] = useState(false);

  const availableItems = products.filter((p) => p.item && p.item.isAvailable !== false);

  const handleMoveAllToCart = () => {
    if (availableItems.length === 0) return;
    const targetStoreId = availableItems[0].item!.storeId;
    const sameStoreItems = availableItems.filter((p) => p.item!.storeId === targetStoreId);
    for (const entry of sameStoreItems) {
      const it = entry.item!;
      addItem({
        storeItemId: it.id,
        masterItemId: it.masterItemId,
        storeId: it.storeId,
        storeName: { en: it.storeId, kn: it.storeId },
        cityId: it.cityId || 'shiggaon',
        name: it.name,
        unit: it.unit,
        imageUrl: it.imageUrl,
        mrp: it.mrp,
        sellingPrice: it.sellingPrice,
      });
    }
    const skippedCount = availableItems.length - sameStoreItems.length;
    setActionNotice(
      skippedCount > 0
        ? isKn
          ? `${sameStoreItems.length} ವಸ್ತುಗಳನ್ನು ಬುಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ (${skippedCount} ಬೇರೆ ಅಂಗಡಿಯವು).`
          : `Moved ${sameStoreItems.length} item(s) to cart (${skippedCount} from another store skipped).`
        : isKn
          ? `${sameStoreItems.length} ವಸ್ತುಗಳನ್ನು ಬುಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ!`
          : `Moved ${sameStoreItems.length} wishlist item(s) to cart!`
    );
  };

  const handleShareWishlist = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    const text = isKn
      ? `HyloDirect ನನ್ನ ಇಚ್ಛಾಪಟ್ಟಿ (${products.length} ವಸ್ತುಗಳು)`
      : `My HyloDirect Wishlist (${products.length} items)`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'HyloDirect Wishlist', text, url: shareUrl });
      } else {
        await navigator.clipboard?.writeText(shareUrl);
      }
      setSharedOk(true);
      window.setTimeout(() => setSharedOk(false), 2000);
    } catch {
      // ignore user cancel
    }
  };

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const loadProducts = async () => {
      setLoading(true);
      setError(null);
      try {
        if (itemIds.length === 0) {
          if (active) setProducts([]);
          return;
        }
        const catalog = await fetchCityCatalogWithIndexedDB('shiggaon').catch(() => null);
        const byId = new Map((catalog?.items || []).map((it) => [it.id, it]));
        const missingIds = itemIds.filter((id) => !byId.has(id));
        const liveById = new Map<string, StoreItem>();
        for (let i = 0; i < missingIds.length; i += 25) {
          const chunk = missingIds.slice(i, i + 25);
          const res = await fetch('/api/v1/catalog/items/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itemIds: chunk }),
          }).catch(() => null);
          if (res?.ok) {
            const payload = (await res.json()) as { items?: StoreItem[] };
            for (const item of payload.items || []) {
              liveById.set(item.id, item);
            }
          }
        }

        const loaded: WishlistProduct[] = itemIds.map((id) => {
          const cached = byId.get(id);
          if (cached) {
            return {
              id,
              item: {
                id: cached.id,
                storeId: cached.storeId,
                ownerUid: cached.storeId,
                cityId: catalog?.cityId || 'shiggaon',
                masterItemId: cached.masterItemId || cached.id,
                categoryId: cached.categoryId,
                name: { en: cached.nameEn, kn: cached.nameKn },
                unit: cached.unit,
                imageUrl: cached.imageUrl,
                searchTokens: [],
                mrp: cached.mrp,
                sellingPrice: cached.sellingPrice,
                stockQty: cached.stockQty,
                isAvailable: cached.inStock !== false,
                searchBoostWeight: cached.searchBoostWeight,
                updatedAt: cached.updatedAt,
              },
            };
          }
          return {
            id,
            item: liveById.get(id) || null,
          };
        });
        if (active) setProducts(loaded);
      } catch {
        if (active) setError(isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not load your wishlist.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProducts();
    return () => {
      active = false;
    };
  }, [itemIds, isKn, ready]);

  return (
    <div className="hd-smart-bg min-h-screen pb-40 sm:pb-28">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link
            href={openedFromAccount || Boolean(user) ? `/${locale}/account` : `/${locale}`}
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-[#1E3A8A]"
          >
            <ArrowLeft className="h-4 w-4" />
            {openedFromAccount || Boolean(user)
              ? isKn
                ? 'ನನ್ನ ಖಾತೆಗೆ ಹಿಂತಿರುಗಿ'
                : 'Back to My Account'
              : isKn
                ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ'
                : 'Back to market'}
          </Link>
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
            <Heart className="h-5 w-5 fill-current" />
          </span>
          <div>
            <p className="hd-eyebrow">{isKn ? 'ನಿಮ್ಮ ಸಂಗ್ರಹ' : 'Your collection'}</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">
              {isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {isKn
                ? 'ಖಾತೆ ಸೃಷ್ಟಿಸದೆ ಉಳಿಸಬಹುದು; ಸೈನ್ ಇನ್ ಮಾಡಿದಾಗ ಪಟ್ಟಿಯನ್ನು ನಿಮ್ಮೊಂದಿಗೆ ಸಿಂಕ್ ಮಾಡುತ್ತೇವೆ.'
                : 'Save products without an account; we will sync them when you sign in.'}
            </p>
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {actionNotice && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
            <span>{actionNotice}</span>
            <Link href={`/${locale}/checkout`} className="font-extrabold text-[#1E3A8A] underline">
              {isKn ? 'ಬುಟ್ಟಿ ನೋಡಿ' : 'Go to Checkout'}
            </Link>
          </div>
        )}
        {loading ? (
          <HyloWishlistSkeleton count={6} />
        ) : products.length === 0 ? (
          <div className="hd-surface flex flex-col items-center px-6 py-12 text-center">
            <HyloAsset kind="empty-wishlist" alt={isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ ಖಾಲಿ' : 'Empty wishlist'} className="h-36 w-44" />
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              {getHyloMessage('wishlist', 'empty', locale)}
            </h2>
            <p className="mt-1 max-w-sm text-sm text-slate-600">
              {isKn ? 'ನಿಮ್ಮ ಮೆಚ್ಚಿನವುಗಳನ್ನು ಕಂಡು ಹೃದಯ ಚಿಹ್ನೆಯನ್ನು ಒತ್ತಿ.' : 'Find a favourite and tap the heart to save it.'}
            </p>
            <Link href={`/${locale}`} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-sm font-bold text-white">
              <ShoppingBag className="h-4 w-4" />
              {isKn ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Explore stores'}
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {products.map(({ id, item }) => {
              const displayName = item
                ? sanitizeCustomerDisplayLabel(
                    (isKn ? item.name.kn : item.name.en) || item.name.en,
                    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
                  )
                : isKn
                  ? 'ಉತ್ಪನ್ನ ಲಭ್ಯವಿಲ್ಲ'
                  : 'Product unavailable';
              return (
                <article key={id} className="hd-surface flex min-w-0 items-center gap-3 p-3">
                  {item?.imageUrl ? (
                    <img
                      src={item.imageUrl || '/assets/placeholders/products/default-product.svg'}
                      alt={displayName}
                      className="h-16 w-16 shrink-0 rounded-xl object-cover"
                      onError={(event) => {
                        event.currentTarget.src = '/assets/placeholders/products/default-product.svg';
                      }}
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-500">
                      {item?.unit || '—'}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-bold text-slate-900">{displayName}</h2>
                    {item ? (
                      <>
                        <p className="mt-0.5 text-xs text-slate-500">{item.unit}</p>
                        <p className="mt-1 font-extrabold tabular-nums text-[#1E3A8A]">
                          {formatInr(item.sellingPrice)}
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">
                        {isKn ? 'ಪಟ್ಟಿಯಿಂದ ತೆಗೆದುಹಾಕಿ' : 'Remove this item from your saved list.'}
                      </p>
                    )}
                    {item && (
                      <Link
                        href={`/${locale}/store/${item.storeId}`}
                        className="mt-1 inline-block text-xs font-bold text-[#1E3A8A] underline"
                      >
                        {isKn ? 'ಅಂಗಡಿಯಲ್ಲಿ ನೋಡಿ' : 'View in store'}
                      </Link>
                    )}
                  </div>
                  <WishlistButton itemId={id} locale={locale} />
                </article>
              );
            })}
          </div>
        )}
        <HyloTrustFooter locale={locale} variant="customer" className="mt-6" />
      </main>

      {products.length > 0 && (
        <StickyBottomBar
          visible
          aboveDock
          maxWidthClass="max-w-4xl"
          ariaLabel={isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ ಕ್ರಿಯೆಗಳು' : 'Wishlist bulk actions'}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <StickySummary
              primaryText={formatItemCount(products.length, locale)}
              secondaryText={
                availableItems.length > 0
                  ? isKn ? `${availableItems.length} ಆರ್ಡರ್‌ಗೆ ಲಭ್ಯ` : `${availableItems.length} ready to add`
                  : isKn ? 'ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ' : 'Currently unavailable'
              }
            />
            <div className="flex items-center gap-2">
              <StickyButton variant="secondary" onClick={() => void handleShareWishlist()}>
                {sharedOk ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Share2 className="h-3.5 w-3.5" />}
                <span>{sharedOk ? (isKn ? 'ನಕಲಿಸಲಾಗಿದೆ' : 'Shared') : (isKn ? 'ಹಂಚಿಕೊಳ್ಳಿ' : 'Share')}</span>
              </StickyButton>
              <StickyButton
                variant="primary"
                disabled={availableItems.length === 0}
                disabledReason="No available items to move"
                onClick={handleMoveAllToCart}
              >
                <ShoppingBag className="h-3.5 w-3.5 text-[#F59E0B]" />
                <span>{isKn ? 'ಎಲ್ಲವನ್ನೂ ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿ' : 'Move All to Cart'}</span>
              </StickyButton>
            </div>
          </div>
        </StickyBottomBar>
      )}

      <CustomerBottomDock
        locale={locale}
        activeTab="account"
        user={user}
        userRole={user?.role || 'customer'}
      />
    </div>
  );
}

export default function WishlistPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--hd-canvas)]" />}>
      <WishlistContent />
    </Suspense>
  );
}
