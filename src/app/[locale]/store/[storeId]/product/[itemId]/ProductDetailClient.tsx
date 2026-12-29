'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import { HyloProductDetailSkeleton } from '@/components/common/HyloSkeletons';
import { StatusPill } from '@/components/common/BrandUI';
import { MediaCarousel } from '@/components/town-hub/ui/MediaCarousel';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import {
  StickyBar,
  StickyBottomBar,
  StickyButton,
  StickyContainer,
  StickySummary,
} from '@/components/common/StickyActionSystem';
import { useStickyBehavior } from '@/hooks/useStickyBehavior';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { hasDisplayableRating } from '@/lib/ratings/constants';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { ShareProductButton } from '@/components/customer/ShareProductButton';
import { ComparePriceTrigger } from '@/components/buyer/ComparePriceTrigger';
import type { StoreProfile } from '@/types/catalog';
import type { ProductReview, VariantOption } from '@/types/customer';
import type { LocalCartState, StoreItem } from '@/types/inventory';
import { writeCart } from '@/lib/cart/storage';
import { recordRecentlyViewed } from '@/lib/customer/recentlyViewed';
import { trackProductInteraction } from '@/lib/ranking/personalizationTracker';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { useCart } from '@/components/customer/CartProvider';

function getSafeProductReturnPath(
  candidate: string | null,
  locale: 'en' | 'kn',
  storeId: string
): string {
  const fallback = `/${locale}/store/${encodeURIComponent(storeId)}`;
  if (
    !candidate ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    /[\u0000-\u001f]/.test(candidate)
  ) {
    return fallback;
  }
  try {
    const destination = new URL(candidate, 'https://hylodirect.invalid');
    const storePath = `/${locale}/store/${encodeURIComponent(storeId)}`;
    if (
      destination.origin === 'https://hylodirect.invalid' &&
      (destination.pathname === `/${locale}` || destination.pathname === storePath)
    ) {
      return `${destination.pathname}${destination.search}`;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

interface ReviewResponse {
  reviews: ProductReview[];
  canReview: boolean;
  reviewStatus: string | null;
  error?: string;
}

export interface InitialStoreProductData {
  store: StoreProfile;
  item: StoreItem;
  variants: StoreItem[];
  relatedItems: StoreItem[];
}

export default function ProductPage({
  initialData = null,
}: {
  initialData?: InitialStoreProductData | null;
}) {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const params = useParams<{ storeId: string; itemId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuthSession();
  const { storeId, itemId } = params;
  const returnTo = getSafeProductReturnPath(searchParams.get('returnTo'), locale, storeId);
  const { cart, addItem: addCartItem, updateQty: updateCartQty, getItemQty } = useCart();
  const matchingInitial =
    initialData && initialData.store.id === storeId && initialData.item.id === itemId
      ? initialData
      : null;
  const [store, setStore] = useState<StoreProfile | null>(() => matchingInitial?.store || null);
  const [item, setItem] = useState<StoreItem | null>(() => matchingInitial?.item || null);
  const [variants, setVariants] = useState<StoreItem[]>(() => matchingInitial?.variants || []);
  const heroActionRef = useRef<HTMLDivElement | null>(null);
  const stickyState = useStickyBehavior({ triggerRef: heroActionRef, threshold: 260 });
  const [qtyToAdd, setQtyToAdd] = useState(1);
  const [mobileTrayOpen, setMobileTrayOpen] = useState(false);
  const [switchCartPending, setSwitchCartPending] = useState<{ goToCheckout: boolean } | null>(null);
  const [sharedOk, setSharedOk] = useState(false);
  const [relatedItems, setRelatedItems] = useState<StoreItem[]>(() => matchingInitial?.relatedItems.slice(0, 4) || []);
  const [loading, setLoading] = useState(!matchingInitial);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [canReview, setCanReview] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    if (!item || !store) return;
    fetch('/api/v1/storefront/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeItemId: item.id, event: 'view' }),
      keepalive: true,
    }).catch(() => undefined);
    recordRecentlyViewed(user?.uid, {
      storeId,
      itemId,
      nameEn: item.name.en,
      nameKn: item.name.kn,
    });
    void trackProductInteraction({
      type: 'PRODUCT_VIEW',
      itemId: item.id,
      storeId,
      categoryId: item.categoryId || 'general',
      masterItemId: item.masterItemId,
      price: item.sellingPrice,
      userId: user?.uid,
    });
  }, [item, store, storeId, itemId, user?.uid]);

  useEffect(() => {
    let active = true;
    const loadProduct = async () => {
      if (initialData && initialData.store.id === storeId && initialData.item.id === itemId) {
        setStore(initialData.store);
        setItem(initialData.item);
        setVariants(initialData.variants);
        setLoading(false);
        let relatedPool = initialData.relatedItems;
        try {
          const recRes = await fetch(
            `/api/v1/customer/recommendations?cityId=${encodeURIComponent(initialData.store.cityId)}`
          );
          if (recRes.ok) {
            const recData = (await recRes.json()) as {
              frequentlyBoughtMap?: Record<string, string[]>;
            };
            const coIds = new Set(recData.frequentlyBoughtMap?.[initialData.item.id] || []);
            relatedPool = [...relatedPool].sort(
              (a, b) =>
                (coIds.has(b.id) ? 1 : 0) - (coIds.has(a.id) ? 1 : 0) ||
                (b.categoryId === initialData.item.categoryId ? 1 : 0) -
                  (a.categoryId === initialData.item.categoryId ? 1 : 0)
            );
          }
        } catch {
          // fallback to same-store items
        }
        if (active) {
          const seenRelatedIds = new Set([initialData.item.id]);
          setRelatedItems(
            relatedPool
              .filter((r) => Boolean(r.id) && !seenRelatedIds.has(r.id) && (seenRelatedIds.add(r.id), true))
              .slice(0, 4)
          );
        }
        return;
      }

      setLoading(true);
      setPageError(null);
      try {
        const res = await fetch(
          `/api/v1/stores/${encodeURIComponent(storeId)}?itemId=${encodeURIComponent(itemId)}&limit=24`
        );
        if (!res.ok) {
          if (active) {
            setStore(null);
            setItem(null);
          }
          return;
        }
        const data = (await res.json()) as {
          store?: StoreProfile | null;
          item?: StoreItem | null;
          variants?: StoreItem[];
          relatedItems?: StoreItem[];
        };

        if (!data.store || !data.item) {
          if (active) {
            setStore(null);
            setItem(null);
          }
          return;
        }

        const storeData = data.store;
        const loadedItem = data.item;
        const matchingVariants = Array.isArray(data.variants) ? data.variants : [];
        const initialRelatedPool = Array.isArray(data.relatedItems) ? data.relatedItems : [];

        if (active) {
          const seenRelatedIds = new Set([loadedItem.id]);
          const uniqueRelatedItems = initialRelatedPool.filter((relatedItem) => {
            if (!relatedItem.id || seenRelatedIds.has(relatedItem.id)) return false;
            seenRelatedIds.add(relatedItem.id);
            return true;
          });
          setStore(storeData);
          setItem(loadedItem);
          setVariants(matchingVariants);
          setRelatedItems(uniqueRelatedItems.slice(0, 4));
          // Unblock PDP immediately before secondary recommendation sort resolves
          setLoading(false);
        }

        void fetch(
          `/api/v1/customer/recommendations?cityId=${encodeURIComponent(storeData.cityId)}`
        )
          .then((recRes) => (recRes.ok ? recRes.json() : null))
          .then((recData: { frequentlyBoughtMap?: Record<string, string[]> } | null) => {
            if (!active || !recData?.frequentlyBoughtMap) return;
            const coIds = new Set(recData.frequentlyBoughtMap[loadedItem.id] || []);
            if (coIds.size === 0) return;
            const sortedPool = [...initialRelatedPool].sort(
              (a, b) =>
                (coIds.has(b.id) ? 1 : 0) - (coIds.has(a.id) ? 1 : 0) ||
                (b.categoryId === loadedItem.categoryId ? 1 : 0) -
                  (a.categoryId === loadedItem.categoryId ? 1 : 0)
            );
            const seenIds = new Set([loadedItem.id]);
            setRelatedItems(
              sortedPool
                .filter((r) => Boolean(r.id) && !seenIds.has(r.id) && (seenIds.add(r.id), true))
                .slice(0, 4)
            );
          })
          .catch(() => undefined);
      } catch {
        if (active) setPageError(isKn ? 'ಉತ್ಪನ್ನವನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not load this product.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadProduct();
    return () => {
      active = false;
    };
  }, [isKn, itemId, storeId]);

  const fetchReviews = useCallback(async (): Promise<ReviewResponse | null> => {
    if (!item) return null;
    const response = await apiFetch(
      `/api/v1/customer/reviews?storeItemId=${encodeURIComponent(item.id)}`
    );
    const result = (await response.json()) as ReviewResponse;
    if (!response.ok) throw new Error(result.error || 'Could not load product reviews.');
    return result;
  }, [item]);

  useEffect(() => {
    let active = true;
    void fetchReviews()
      .then((result) => {
        if (!active || !result) return;
        setReviewError(null);
        setReviews(result.reviews || []);
        setCanReview(result.canReview);
        setReviewStatus(result.reviewStatus);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setReviewError(
          loadError instanceof Error
            ? loadError.message
            : isKn
              ? 'ವಿಮರ್ಶೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
              : 'Could not load product reviews.'
        );
      });
    return () => {
      active = false;
    };
  }, [fetchReviews, isKn]);

  const averageRating = useMemo(
    () =>
      reviews.length
        ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
        : 0,
    [reviews]
  );

  const applyCartUpdate = (goToCheckout: boolean, allowReplace = false) => {
    if (!item || !store || !item.isAvailable || !store.isOpen || !store.isApproved) return;

    if (!allowReplace && cart && cart.storeId !== store.id && cart.items.length > 0) {
      setSwitchCartPending({ goToCheckout });
      return;
    }

    const nextCart: LocalCartState =
      cart && cart.storeId === store.id
        ? { ...cart, items: [...cart.items] }
        : {
            storeId: store.id,
            storeName: store.name,
            cityId: store.cityId,
            items: [],
            updatedAt: new Date().toISOString(),
          };

    const existingIndex = nextCart.items.findIndex((entry) => entry.storeItemId === item.id);
    if (existingIndex >= 0) {
      nextCart.items[existingIndex] = {
        ...nextCart.items[existingIndex],
        qty: nextCart.items[existingIndex].qty + qtyToAdd,
      };
    } else {
      nextCart.items.push({
        storeItemId: item.id,
        masterItemId: item.masterItemId,
        name: item.name,
        unit: item.unit,
        imageUrl: item.imageUrl,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        qty: qtyToAdd,
      });
    }
    nextCart.updatedAt = new Date().toISOString();
    try {
      writeCart(user?.uid, nextCart);
      void trackProductInteraction({
        type: 'ADD_TO_CART',
        itemId: item.id,
        storeId: store.id,
        categoryId: item.categoryId || 'general',
        masterItemId: item.masterItemId,
        price: item.sellingPrice,
        userId: user?.uid,
      });
    } catch {
      setPageError(isKn ? 'ಬುಟ್ಟಿಯನ್ನು ಉಳಿಸಲಾಗಲಿಲ್ಲ.' : 'Could not save your cart.');
      return;
    }
    if (goToCheckout) router.push(`/${locale}/checkout`);
  };

  const addSelectedQtyToCart = (countToAdd: number) => {
    if (!item || !store || !canOrder) return;
    if (cart && cart.storeId !== store.id && cart.items.length > 0) {
      setSwitchCartPending({ goToCheckout: false });
      return;
    }
    for (let i = 0; i < countToAdd; i++) {
      addCartItem({
        storeItemId: item.id,
        masterItemId: item.masterItemId,
        storeId: store.id,
        storeName: store.name,
        cityId: store.cityId,
        categoryId: item.categoryId,
        name: item.name,
        unit: item.unit,
        imageUrl: item.imageUrl,
        mrp: item.mrp,
        sellingPrice: item.sellingPrice,
        stockQty: item.stockQty,
      });
    }
  };

  const updateCart = (goToCheckout: boolean) => applyCartUpdate(goToCheckout, false);

  const submitReview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || !item) return;
    setReviewLoading(true);
    setReviewError(null);
    setReviewNotice(null);
    try {
      const response = await apiFetch('/api/v1/customer/reviews', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          storeItemId: item.id,
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not submit review.');
      setReviewComment('');
      setReviewNotice(
        isKn
          ? 'ಧನ್ಯವಾದಗಳು! ನಿಮ್ಮ ವಿಮರ್ಶೆ ಪರಿಶೀಲನೆಯ ನಂತರ ಪ್ರಕಟವಾಗುತ್ತದೆ.'
          : 'Thanks! Your review will appear after a quick moderation check.'
      );
      setCanReview(false);
      setReviewStatus('pending');
      try {
        const result = await fetchReviews();
        if (result) setReviews(result.reviews || []);
      } catch (loadError) {
        setReviewError(
          loadError instanceof Error
            ? loadError.message
            : isKn
              ? 'ವಿಮರ್ಶೆಗಳನ್ನು ಮರುಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
              : 'Could not refresh product reviews.'
        );
      }
    } catch (submitError) {
      setReviewError(submitError instanceof Error ? submitError.message : 'Could not submit review.');
    } finally {
      setReviewLoading(false);
    }
  };

  if (loading) {
    return <HyloProductDetailSkeleton />;
  }

  if (!store || !item) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{pageError || (isKn ? 'ಉತ್ಪನ್ನ ಕಂಡುಬಂದಿಲ್ಲ.' : 'Product not found.')}</p>
        <Link href={`/${locale}`} className="text-sm font-semibold leading-[1.5] text-brand underline dark:text-info">{isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to market'}</Link>
      </div>
    );
  }

  const productName = sanitizeCustomerDisplayLabel(
    (isKn ? item.name.kn : item.name.en) || item.name.en,
    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
  );
  const storeName = sanitizeCustomerDisplayLabel(
    (isKn ? store.name.kn : store.name.en) || store.name.en,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );
  const productReturnPath = returnTo;
  const storeAvailability = evaluateStoreAvailability(store, locale);
  const canOrder =
    item.isAvailable && storeAvailability.isOpen && store.isApproved && !store.isPausedForDues;
  const cartTotal = cart?.items.reduce((sum, entry) => sum + entry.sellingPrice * entry.qty, 0) || 0;
  const cartCount = cart?.items.reduce((sum, entry) => sum + entry.qty, 0) || 0;
  const inCartQty = cart?.storeId === store.id ? getItemQty(item.id) : 0;
  const maxStock = typeof item.stockQty === 'number' && item.stockQty > 0 ? item.stockQty : 99;

  const handleShareProduct = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: productName, text: `${productName} - ₹${item.sellingPrice}`, url: shareUrl });
      } else {
        await navigator.clipboard?.writeText(shareUrl);
      }
      setSharedOk(true);
      window.setTimeout(() => setSharedOk(false), 1800);
    } catch {
      // ignore cancelled share
    }
  };

  return (
    <StickyContainer hasBottomBar className="bg-canvas min-h-screen">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <SmartBackButton
            fallbackHref={productReturnPath}
            label={isKn ? 'ಅಂಗಡಿಗೆ ಹಿಂತಿರುಗಿ' : 'Back to store'}
          />
          <div className="flex items-center gap-2.5">
            {cartCount > 0 && (
              <Link href={`/${locale}/cart`} className="hidden min-h-[44px] items-center gap-2 rounded-xl bg-brand px-3.5 text-xs font-semibold leading-[1.5] text-white tabular-nums sm:inline-flex">
                <ShoppingBag className="h-4 w-4" />
                {isKn ? `ಬುಟ್ಟಿ (${cartCount}) · ₹${cartTotal}` : `Cart (${cartCount}) · ₹${cartTotal}`}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Contextual Sticky Header Bar on Scroll */}
      <StickyBar
        position="top"
        visible={stickyState.isVisible}
        maxWidthClass="max-w-5xl"
        ariaLabel={productName}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold leading-[1.5] text-ink">{productName}</p>
            <p className="text-xs font-semibold leading-[1.5] text-brand tabular-nums dark:text-info">
              ₹{item.sellingPrice} · {item.unit} · {canOrder ? (isKn ? 'ಲಭ್ಯವಿದೆ' : 'In stock') : (isKn ? 'ಲಭ್ಯವಿಲ್ಲ' : 'Unavailable')}
            </p>
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <WishlistButton itemId={item.id} locale={locale} className="h-10 w-10" />
            {inCartQty > 0 ? (
              <div className="inline-flex h-11 items-center rounded-xl bg-brand text-white">
                <button
                  type="button"
                  aria-label="Decrease cart quantity"
                  onClick={() => updateCartQty(item.id, -1)}
                  className="flex h-full w-10 items-center justify-center rounded-l-xl hover:bg-white/10"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-8 text-center text-xs font-bold leading-[1.5] tabular-nums">
                  {inCartQty}
                </span>
                <button
                  type="button"
                  disabled={inCartQty >= maxStock}
                  aria-label="Increase cart quantity"
                  onClick={() => updateCartQty(item.id, 1)}
                  className="flex h-full w-10 items-center justify-center rounded-r-xl hover:bg-white/10 disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5 text-accent" strokeWidth={2} />
                </button>
              </div>
            ) : (
              <StickyButton
                variant="primary"
                disabled={!canOrder}
                onClick={() => addSelectedQtyToCart(1)}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isKn ? 'ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿ' : 'Add to cart'}</span>
              </StickyButton>
            )}
            <StickyButton
              variant="accent"
              disabled={!canOrder}
              onClick={() => updateCart(true)}
            >
              {isKn ? 'ಈಗ ಖರೀದಿಸಿ' : 'Buy now'}
            </StickyButton>
          </div>
        </div>
      </StickyBar>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        {pageError && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">{pageError}</p>}

        <section className="grid gap-5 md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface">
            <MediaCarousel
              images={
                (Array.isArray(item.images) && item.images.length > 0
                  ? item.images.filter((img) => typeof img === 'string' && img.trim().length > 0)
                  : item.imageUrl
                    ? [item.imageUrl]
                    : []
                ).map((src) => ({ src: resolveProductImage(src, 'detail'), alt: productName }))
              }
              fallbackLabel={productName}
              priority
              imageClassName="object-contain bg-surface-subtle p-2"
            />
            <div className="absolute right-4 top-4 z-10 flex flex-col gap-2">
              <WishlistButton itemId={item.id} locale={locale} className="h-10 w-10 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm" />
              <ShareProductButton
                productPath={`/${locale}/store/${encodeURIComponent(store.id)}/product/${encodeURIComponent(item.id)}`}
                productName={productName}
                unit={item.unit}
                price={item.sellingPrice}
                locale={locale}
                className="h-10 w-10 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
              />
            </div>
          </div>

          <div className="space-y-5">
            <div>
              <p className="hd-eyebrow">{storeName}</p>
              <h1 className="mt-2 text-xl font-bold leading-[1.45] text-ink sm:text-2xl">{productName}</h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {productName} · {item.unit}
              </p>
              <div className="mt-3 flex items-center gap-2 text-sm">
                {hasDisplayableRating(averageRating, reviews.length) ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                    <Star className="h-4 w-4 fill-accent text-accent" strokeWidth={1.75} aria-hidden="true" />
                    {averageRating.toFixed(1)}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                    {isKn ? 'ಹೊಸದು' : 'New'}
                  </span>
                )}
                <a href="#reviews" className="text-slate-500 dark:text-slate-400 underline">
                  {reviews.length ? `${reviews.length} ${isKn ? 'ವಿಮರ್ಶೆಗಳು' : 'reviews'}` : isKn ? 'ಇನ್ನೂ ವಿಮರ್ಶೆಗಳಿಲ್ಲ' : 'No reviews yet'}
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-bold leading-[1.45] text-brand tabular-nums dark:text-info">₹{item.sellingPrice}</span>
                {item.mrp > item.sellingPrice && (
                  <>
                    <span className="text-sm leading-[1.5] text-muted line-through tabular-nums">₹{item.mrp}</span>
                    <span className="rounded-full bg-success-surface px-2.5 py-0.5 text-xs font-semibold leading-[1.5] text-success tabular-nums">
                      Save ₹{item.mrp - item.sellingPrice}
                    </span>
                  </>
                )}
              </div>
              <p className={`mt-2 text-sm font-semibold ${canOrder ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                {canOrder
                  ? isKn
                    ? 'ಅಂಗಡಿಯಲ್ಲಿ ಲಭ್ಯವಿದೆ'
                    : 'Available from this store'
                  : !storeAvailability.isOpen
                    ? isKn
                      ? `ಅಂಗಡಿ ಮುಚ್ಚಿದೆ (${storeAvailability.nextEventLabel})`
                      : `Store closed · ${storeAvailability.nextEventLabel}`
                    : isKn
                      ? 'ಈಗ ಆರ್ಡರ್ ಮಾಡಲು ಲಭ್ಯವಿಲ್ಲ'
                      : 'Currently unavailable to order'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isKn ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿ.' : 'Pay by UPI only after the store accepts your order.'}
              </p>
            </div>

            {variants.length > 1 && (
              <section aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆಗಳು' : 'Product variants'} className="border-t border-line pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold leading-[1.5] text-ink">{isKn ? 'ಗಾತ್ರ / ಆಯ್ಕೆ' : 'Size / option'}</h2>
                  <StatusPill tone="neutral">{isKn ? '1 ಆಯ್ಕೆಮಾಡಿ' : 'Pick 1'}</StatusPill>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {variants.map((variant) => {
                    const label = (isKn ? variant.variantLabel?.kn : variant.variantLabel?.en) || variant.unit;
                    return (
                      <Link
                        key={variant.id}
                        href={`/${locale}/store/${store.id}/product/${variant.id}?returnTo=${encodeURIComponent(productReturnPath)}`}
                        aria-current={variant.id === item.id ? 'true' : undefined}
                        className={`rounded-xl border px-3 py-2 text-sm font-bold ${
                          variant.id === item.id
                            ? 'border-brand bg-brand text-white dark:border-info dark:bg-info dark:text-canvas'
                            : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
                        }`}
                      >
                        {label}
                      </Link>
                    );
                  })}
                </div>
                {item.variantOptions?.length ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {item.variantOptions
                      .map((option: VariantOption) => `${isKn ? option.name.kn : option.name.en}: ${option.value}`)
                      .join(' · ')}
                  </p>
                ) : null}
              </section>
            )}

            <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <p className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-brand dark:text-info" strokeWidth={1.75} />
                <span>
                  {store.hasOwnDelivery
                    ? isKn ? `ಅಂಗಡಿ ಡೆಲಿವರಿ ₹${store.deliveryFee}${store.freeDeliveryMinCart ? ` · ₹${store.freeDeliveryMinCart} ಮೇಲ್ಪಟ್ಟರೆ ಉಚಿತ` : ''}` : `Store delivery ₹${store.deliveryFee}${store.freeDeliveryMinCart ? ` · free above ₹${store.freeDeliveryMinCart}` : ''}`
                    : isKn ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಡೆಲಿವರಿ ಆಯ್ಕೆ ಲಭ್ಯ' : 'HyloDirect delivery option available'}
                </span>
              </p>
              <p className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{isKn ? `ಉಚಿತ ಪಿಕಪ್ · ಸುಮಾರು ${store.pickupPrepMinutes} ನಿಮಿಷ` : `Free pickup · about ${store.pickupPrepMinutes} min`}</span>
              </p>
            </div>

            <div ref={heroActionRef} className="hidden space-y-3 sm:block">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{isKn ? 'ಪ್ರಮಾಣ' : 'Quantity'}</span>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQtyToAdd((q) => Math.max(1, q - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-6 text-center text-sm font-bold leading-[1.5] tabular-nums">{qtyToAdd}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQtyToAdd((q) => Math.min(maxStock, q + 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {inCartQty > 0 ? (
                  <div className="flex min-h-[48px] items-center justify-between rounded-xl bg-brand px-2 text-white">
                    <button
                      type="button"
                      aria-label="Decrease cart quantity"
                      onClick={() => updateCartQty(item.id, -1)}
                      className="flex h-9 w-10 items-center justify-center rounded-lg hover:bg-white/10"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="text-xs font-bold leading-[1.5] tabular-nums">
                      {isKn ? `ಬುಟ್ಟಿಯಲ್ಲಿ (${inCartQty})` : `In Cart (${inCartQty})`}
                    </span>
                    <button
                      type="button"
                      disabled={inCartQty >= maxStock}
                      aria-label="Increase cart quantity"
                      onClick={() => updateCartQty(item.id, 1)}
                      className="flex h-9 w-10 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-45"
                    >
                      <Plus className="h-4 w-4 text-accent" strokeWidth={2} />
                    </button>
                  </div>
                ) : (
                  <StickyButton
                    variant="primary"
                    disabled={!canOrder}
                    onClick={() => addSelectedQtyToCart(qtyToAdd)}
                  >
                    <Plus className="h-4 w-4" />
                    <span>{isKn ? 'ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿ' : 'Add to cart'}</span>
                  </StickyButton>
                )}
                <StickyButton variant="accent" disabled={!canOrder} onClick={() => updateCart(true)}>
                  <ShoppingBag className="h-4 w-4" />
                  <span>{isKn ? 'ಈಗ ಖರೀದಿಸಿ' : 'Buy now'}</span>
                </StickyButton>
              </div>
            </div>

            <ComparePriceTrigger
              itemId={item.masterItemId || item.id}
              productName={[
                item.brand && !item.name.en.toLowerCase().startsWith(item.brand.toLowerCase())
                  ? item.brand
                  : '',
                item.name.en,
                item.unit,
              ]
                .filter(Boolean)
                .join(' ')
                .trim()}
              displayName={productName}
              comparisonQuery={item.comparisonQuery}
              localPrice={item.sellingPrice}
              localMrp={item.mrp}
              unit={item.unit}
              storeName={storeName}
              hidePriceComparison={item.hidePriceComparison}
            />
          </div>
        </section>

        <section id="reviews" className="space-y-4">
          <div>
            <p className="hd-eyebrow">{isKn ? 'ಗ್ರಾಹಕರ ಅಭಿಪ್ರಾಯ' : 'Customer feedback'}</p>
            <h2 className="mt-1 text-xl font-bold leading-[1.45] text-ink">{isKn ? 'ವಿಮರ್ಶೆಗಳು' : 'Reviews'}</h2>
          </div>
          {reviewError && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">{reviewError}</p>}
          {reviewNotice && <p role="status" className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-3 text-sm text-emerald-800 dark:text-emerald-300">{reviewNotice}</p>}

          {user && canReview && reviewStatus !== 'pending' && reviewStatus !== 'approved' && (
            <form onSubmit={submitReview} className="hd-surface space-y-3 p-4 sm:p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {reviewStatus === 'rejected'
                    ? isKn ? 'ನಿಮ್ಮ ವಿಮರ್ಶೆಯನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಿ' : 'Update your review'
                    : isKn ? 'ನಿಮ್ಮ ವಿಮರ್ಶೆ ಬರೆಯಿರಿ' : 'Write a review'}
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  {isKn ? 'ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್‌ನ ಪರಿಶೀಲಿತ ಗ್ರಾಹಕರಿಗೆ ಮಾತ್ರ' : 'Verified customers with a delivered order only'}
                </p>
              </div>
              <div className="flex items-center gap-1" role="radiogroup" aria-label={isKn ? 'ನಕ್ಷತ್ರ ರೇಟಿಂಗ್' : 'Star rating'}>
                {[1, 2, 3, 4, 5].map((rating) => (
                  <button
                    key={rating}
                    type="button"
                    role="radio"
                    aria-checked={reviewRating === rating}
                    aria-label={`${rating} ${isKn ? 'ನಕ್ಷತ್ರ' : 'stars'}`}
                    onClick={() => setReviewRating(rating)}
                    className="rounded-md p-1 text-amber-500 focus-visible:outline"
                  >
                    <Star className={`h-6 w-6 ${rating <= reviewRating ? 'fill-current' : ''}`} />
                  </button>
                ))}
              </div>
              <textarea
                required
                minLength={5}
                maxLength={500}
                value={reviewComment}
                onChange={(event) => setReviewComment(event.target.value)}
                placeholder={isKn ? 'ಈ ಉತ್ಪನ್ನದ ಬಗ್ಗೆ ನಿಮ್ಮ ಅನುಭವ...' : 'What did you think of this product?'}
                className="hd-field min-h-24 w-full resize-y p-3 text-sm"
              />
              <button
                type="submit"
                disabled={reviewLoading}
                aria-busy={reviewLoading}
                className="min-h-[44px] rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.5] text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {reviewLoading
                  ? <HyloButtonLoader label={isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Submitting...'} />
                  : isKn ? 'ವಿಮರ್ಶೆ ಕಳುಹಿಸಿ' : 'Submit review'}
              </button>
            </form>
          )}

          {user && reviewStatus === 'pending' && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-200">
              <CheckCircle2 className="h-4 w-4" />
              {isKn ? 'ನಿಮ್ಮ ವಿಮರ್ಶೆ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ.' : 'Your review is awaiting moderation.'}
            </div>
          )}
          {!user && (
            <p className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-sm text-slate-600 dark:text-slate-300">
              {isKn ? 'ಪೂರ್ಣಗೊಂಡ ಖರೀದಿಯ ನಂತರ ಸೈನ್ ಇನ್ ಮಾಡಿ ವಿಮರ್ಶೆ ಬರೆಯಿರಿ.' : 'Sign in after a delivered purchase to write a review.'}
            </p>
          )}
          {user && !canReview && !reviewStatus && (
            <p className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-sm text-slate-600 dark:text-slate-300">
              {isKn ? 'ಈ ಉತ್ಪನ್ನವನ್ನು ತಲುಪಿಸಿದ ಆರ್ಡರ್‌ನಲ್ಲಿರುವ ಗ್ರಾಹಕರು ಮಾತ್ರ ವಿಮರ್ಶೆ ಬರೆಯಬಹುದು.' : 'A delivered order containing this item is required to leave a review.'}
            </p>
          )}

          {reviews.length === 0 ? (
            <div className="hd-surface p-6 text-center text-sm text-slate-500 dark:text-slate-400">{isKn ? 'ಇನ್ನೂ ಅನುಮೋದಿತ ವಿಮರ್ಶೆಗಳಿಲ್ಲ.' : 'No approved reviews yet.'}</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {reviews.map((review) => (
                <article key={review.id} className="hd-surface space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{review.reviewerLabel}</span>
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-amber-700 dark:text-amber-300">
                      <Star className="h-4 w-4 fill-current" />
                      {review.rating}/5
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700 dark:text-slate-300">{review.comment}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{new Date(review.createdAt).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN')}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        {relatedItems.length > 0 && (
          <section className="space-y-3">
            <div>
              <p className="hd-eyebrow">
                {isKn ? 'ಈ ಅಂಗಡಿಯಿಂದ ಇನ್ನಷ್ಟು' : 'Frequently Bought & Similar'}
              </p>
              <h2 className="mt-1 text-lg font-semibold leading-[1.5] text-ink">
                {isKn ? 'ನಿಮಗೆ ಇಷ್ಟವಾಗಬಹುದಾದ ಇತರ ಉತ್ಪನ್ನಗಳು' : 'You May Also Like'}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {relatedItems.map((rel) => {
                const relName = (isKn ? rel.name?.kn : rel.name?.en) || rel.name?.en;
                const relDiscount =
                  rel.mrp > rel.sellingPrice && rel.mrp > 0
                    ? Math.round(((rel.mrp - rel.sellingPrice) / rel.mrp) * 100)
                    : 0;
                return (
                  <article
                    key={rel.id}
                    className="flex flex-col justify-between rounded-2xl border border-line bg-surface p-3 transition hover:border-line-strong"
                  >
                    <Link
                      href={`/${locale}/store/${encodeURIComponent(store.id)}/product/${encodeURIComponent(rel.id)}?returnTo=${encodeURIComponent(returnTo)}`}
                      className="block"
                    >
                      <div className="relative flex aspect-[4/3] items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/80 p-2">
                        <img
                          src={resolveProductImage(rel.imageUrl, 'thumbnail')}
                          alt={relName}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain"
                          onError={(e) => {
                            e.currentTarget.src = '/assets/placeholders/products/default-product.svg';
                          }}
                        />
                        {relDiscount > 0 && (
                          <span className="absolute bottom-1.5 left-1.5 rounded bg-success px-1.5 py-0.5 text-xs font-semibold leading-[1.5] text-white tabular-nums dark:text-canvas">
                            {relDiscount}% OFF
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 line-clamp-2 text-xs font-semibold leading-[1.5] text-ink">
                        {relName}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{rel.unit}</p>
                    </Link>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                      <span className="text-sm font-bold leading-[1.5] text-brand tabular-nums dark:text-info">
                        ₹{rel.sellingPrice}
                      </span>
                      <button
                        type="button"
                        disabled={!storeAvailability.isOpen}
                        onClick={() =>
                          addCartItem({
                            storeItemId: rel.id,
                            masterItemId: rel.masterItemId,
                            storeId: store.id,
                            storeName: store.name,
                            cityId: store.cityId,
                            categoryId: rel.categoryId,
                            name: rel.name,
                            unit: rel.unit,
                            imageUrl: rel.imageUrl,
                            mrp: rel.mrp,
                            sellingPrice: rel.sellingPrice,
                          })
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-info-surface px-2.5 text-xs font-semibold leading-[1.5] text-brand hover:bg-brand hover:text-white disabled:opacity-45 dark:text-info"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {isKn ? 'ಸೇರಿಸಿ' : 'Add'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
        <HyloTrustFooter locale={locale} variant="customer" className="mt-8" />
      </main>

      <StickyBottomBar
        visible
        mobileOnly
        solid
        ariaLabel={isKn ? 'ಉತ್ಪನ್ನ ಖರೀದಿ ಕ್ರಿಯೆಗಳು' : 'Product purchase actions'}
      >
        <div className="space-y-2.5">
          {mobileTrayOpen && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2">
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQtyToAdd((q) => Math.max(1, q - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-6 text-center text-sm font-bold leading-[1.5] tabular-nums">{qtyToAdd}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQtyToAdd((q) => Math.min(maxStock, q + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <WishlistButton itemId={item.id} locale={locale} className="h-9 w-9" />
                <button
                  type="button"
                  onClick={() => void handleShareProduct()}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-300"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>{sharedOk ? 'Copied' : 'Share'}</span>
                </button>
                <Link
                  href={`/${locale}/store/${store.id}`}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-line bg-surface px-2.5 text-xs font-semibold leading-[1.5] text-brand dark:text-info"
                >
                  <Store className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಅಂಗಡಿ' : 'Store'}</span>
                </Link>
              </div>
            </div>
          )}

          {cartCount > 0 && (
            <Link href={`/${locale}/cart`} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line bg-info-surface text-xs font-semibold leading-[1.5] text-brand tabular-nums dark:text-info">
              <ShoppingBag className="h-3.5 w-3.5" />
              {isKn ? `ಬುಟ್ಟಿಗೆ ಹೋಗಿ (${cartCount}) · ₹${cartTotal}` : `View cart (${cartCount}) · ₹${cartTotal}`}
            </Link>
          )}

          <div className="flex items-center gap-2">
            <div className="min-w-0">
              <StickySummary
                primaryText={`₹${item.sellingPrice * qtyToAdd}`}
                secondaryText={`${qtyToAdd} × ${item.unit}`}
              />
            </div>
            <button
              type="button"
              aria-expanded={mobileTrayOpen}
              aria-label={isKn ? 'ಹೆಚ್ಚಿನ ಆಯ್ಕೆಗಳು' : 'More quantity & share options'}
              onClick={() => setMobileTrayOpen((o) => !o)}
              className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300"
            >
              {mobileTrayOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>
            {inCartQty > 0 ? (
              <div className="flex min-h-[48px] flex-1 items-center justify-between rounded-xl bg-brand px-1 text-white">
                <button
                  type="button"
                  aria-label="Decrease cart quantity"
                  onClick={() => updateCartQty(item.id, -1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/10"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="text-xs font-bold leading-[1.5] tabular-nums">{inCartQty}</span>
                <button
                  type="button"
                  disabled={inCartQty >= maxStock}
                  aria-label="Increase cart quantity"
                  onClick={() => updateCartQty(item.id, 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-45"
                >
                  <Plus className="h-4 w-4 text-accent" strokeWidth={2} />
                </button>
              </div>
            ) : (
              <StickyButton
                variant="primary"
                disabled={!canOrder}
                onClick={() => addSelectedQtyToCart(qtyToAdd)}
                className="flex-1"
              >
                <Plus className="h-4 w-4" />
                <span>{isKn ? 'ಸೇರಿಸಿ' : 'Add'}</span>
              </StickyButton>
            )}
            <StickyButton
              variant="accent"
              disabled={!canOrder}
              onClick={() => updateCart(true)}
              className="flex-1"
            >
              <span>{isKn ? 'ಖರೀದಿಸಿ' : 'Buy Now'}</span>
            </StickyButton>
          </div>
        </div>
      </StickyBottomBar>

      <ConfirmModal
        open={Boolean(switchCartPending)}
        onClose={() => setSwitchCartPending(null)}
        severity="warning"
        title={isKn ? 'ಬೇರೆ ಅಂಗಡಿಯ ಬುಟ್ಟಿಯನ್ನು ಬದಲಾಯಿಸುವಿರಾ?' : 'Switch store in cart?'}
        entityName={cart?.storeName.en}
        description={
          isKn
            ? `ನಿಮ್ಮ ಬುಟ್ಟಿಯಲ್ಲಿ ಈಗಾಗಲೇ "${cart?.storeName.en}" ಅಂಗಡಿಯ ${cart?.items.length || 0} ಸಾಮಾನುಗಳಿವೆ.`
            : `Your cart currently has ${cart?.items.length || 0} item(s) from ${cart?.storeName.en}.`
        }
        impactSummary={
          isKn
            ? `"${store?.name.en}" ಇಂದ ಸೇರಿಸಲು ಹಳೆಯ ಬುಟ್ಟಿಯನ್ನು ತೆರವುಗೊಳಿಸಲಾಗುತ್ತದೆ.`
            : `Adding from ${store?.name.en} will clear those previous cart items.`
        }
        confirmLabel={isKn ? 'ಹಳೆಯ ಬುಟ್ಟಿ ತೆರವುಗೊಳಿಸಿ ಸೇರಿಸಿ' : 'Clear Previous & Add'}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Keep Current Cart'}
        onConfirm={() => {
          const pending = switchCartPending;
          setSwitchCartPending(null);
          if (pending) applyCartUpdate(pending.goToCheckout, true);
        }}
      />
    </StickyContainer>
  );
}
