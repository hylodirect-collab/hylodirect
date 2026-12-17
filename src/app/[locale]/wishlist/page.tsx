'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { doc, getDoc } from 'firebase/firestore';
import { ArrowLeft, Heart, ShoppingBag } from 'lucide-react';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloSpinner } from '@/components/common/HyloLoaders';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { useWishlist } from '@/components/customer/WishlistProvider';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { clientDb } from '@/lib/firebase/client';
import type { StoreItem } from '@/types/inventory';
import { getHyloMessage } from '@/lib/messages/catalog';
import { HyloAsset } from '@/components/common/HyloBrandAssets';

interface WishlistProduct {
  id: string;
  item: StoreItem | null;
}

export default function WishlistPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const { itemIds, ready } = useWishlist();
  const { user } = useAuthSession();
  const [products, setProducts] = useState<WishlistProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const loadProducts = async () => {
      setLoading(true);
      setError(null);
      try {
        const loaded = await Promise.all(
          itemIds.map(async (id): Promise<WishlistProduct> => {
            const snapshot = await getDoc(doc(clientDb, 'store_items', id));
            return {
              id,
              item: snapshot.exists()
                ? ({ id: snapshot.id, ...snapshot.data() } as StoreItem)
                : null,
            };
          })
        );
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
    <div className="min-h-screen bg-[var(--hd-canvas)] pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link href={`/${locale}`} className="inline-flex items-center gap-2 text-sm font-bold text-[#1E3A8A]">
            <ArrowLeft className="h-4 w-4" />
            {isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to market'}
          </Link>
          <LanguageSwitcher />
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
        {loading ? (
          <div role="status" aria-live="polite" aria-busy="true" className="hd-surface flex min-h-24 items-center justify-center gap-3 p-6 text-sm text-slate-600">
            <HyloSpinner size="md" label={null} />
            <span>{getHyloMessage('wishlist', 'loading', locale)}</span>
          </div>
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
            {products.map(({ id, item }) => (
              <article key={id} className="hd-surface flex min-w-0 items-center gap-3 p-3">
                {item?.imageUrl ? (
                  <img
                    src={item.imageUrl || '/assets/placeholders/products/default-product.svg'}
                    alt={item.name.en}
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
                  <h2 className="truncate text-sm font-bold text-slate-900">
                    {item ? (isKn ? item.name.kn : item.name.en) : isKn ? 'ಉತ್ಪನ್ನ ಲಭ್ಯವಿಲ್ಲ' : 'Product unavailable'}
                  </h2>
                  {item ? (
                    <>
                      <p className="mt-0.5 text-xs text-slate-500">{item.unit}</p>
                      <p className="mt-1 font-extrabold text-[#1E3A8A]">INR {item.sellingPrice}</p>
                    </>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">{isKn ? 'ಪಟ್ಟಿಯಿಂದ ತೆಗೆದುಹಾಕಿ' : 'Remove this item from your saved list.'}</p>
                  )}
                  {item && (
                    <Link href={`/${locale}/store/${item.storeId}`} className="mt-1 inline-block text-xs font-bold text-[#1E3A8A] underline">
                      {isKn ? 'ಅಂಗಡಿಯಲ್ಲಿ ನೋಡಿ' : 'View in store'}
                    </Link>
                  )}
                </div>
                <WishlistButton itemId={id} locale={locale} />
              </article>
            ))}
          </div>
        )}
      </main>

      <CustomerBottomDock
        locale={locale}
        activeTab="wishlist"
        user={user}
        userRole={user?.role || 'customer'}
      />
    </div>
  );
}
