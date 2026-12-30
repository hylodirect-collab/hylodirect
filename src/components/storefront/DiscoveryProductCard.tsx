'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  Check,
  ChevronDown,
  Clock3,
  Eye,
  Flame,
  Minus,
  Plus,
  Sparkles,
  Star,
  Store,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { useCart } from '@/components/customer/CartProvider';
import {
  formatStandardUnit,
  getLowStockBadge,
  shouldShowUnitLabel,
} from '@/lib/catalog/display-helpers';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { ShareProductButton } from '@/components/customer/ShareProductButton';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { hasDisplayableRating } from '@/lib/ratings/constants';
import type {
  CatalogSearchItem,
  ConsolidatedStoreOffer,
  ConsolidatedVariantOption,
} from '@/types/inventory';
import type { ProductDiscoveryBadge } from '@/types/merchandising';

interface Props {
  item: CatalogSearchItem;
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  priorityBadge?: ProductDiscoveryBadge;
  onQuickPreview?: (item: CatalogSearchItem) => void;
  layout?: 'grid' | 'carousel';
  hideStoreSelector?: boolean;
  hideStoreLabel?: boolean;
  hideShareButton?: boolean;
  compactGrid?: boolean;
}

const BADGE_CONFIG: Record<
  ProductDiscoveryBadge,
  { en: string; kn: string; cls: string; icon: typeof Tag }
> = {
  best_value: {
    en: 'Best Value',
    kn: 'ಉತ್ತಮ ಮೌಲ್ಯ',
    cls: 'border-success/30 bg-success-surface text-success',
    icon: Tag,
  },
  trending: {
    en: 'Trending',
    kn: 'ಟ್ರೆಂಡಿಂಗ್',
    cls: 'border-accent/40 bg-accent-surface text-accent-ink',
    icon: Flame,
  },
  bestseller: {
    en: 'Bestseller',
    kn: 'ಬೆಸ್ಟ್‌ಸೆಲ್ಲರ್',
    cls: 'border-brand/25 bg-info-surface text-brand dark:text-info',
    icon: TrendingUp,
  },
  new_arrival: {
    en: 'New',
    kn: 'ಹೊಸದು',
    cls: 'border-info/30 bg-info-surface text-info',
    icon: Sparkles,
  },
  limited_offer: {
    en: 'Limited Offer',
    kn: 'ಸೀಮಿತ ಕೊಡುಗೆ',
    cls: 'border-danger/30 bg-danger-surface text-danger',
    icon: Tag,
  },
  popular_choice: {
    en: 'Top Rated',
    kn: 'ಜನಪ್ರಿಯ ಆಯ್ಕೆ',
    cls: 'border-info/30 bg-info-surface text-info',
    icon: Star,
  },
};

export function DiscoveryProductCard({
  item,
  locale,
  cityId,
  returnTo,
  priorityBadge,
  onQuickPreview,
  layout = 'grid',
  hideStoreSelector = false,
  hideStoreLabel = false,
  hideShareButton = false,
  compactGrid = false,
}: Props) {
  const isKn = locale === 'kn';
  const { cart, getItemQty, addItem, updateQty } = useCart();

  const variants = useMemo<ConsolidatedVariantOption[]>(() => {
    if (item.variants && item.variants.length > 0) return item.variants;
    const singleOffers: ConsolidatedStoreOffer[] =
      item.storeOffers && item.storeOffers.length > 0
        ? item.storeOffers
        : [
            {
              storeItemId: item.id,
              masterItemId: item.masterItemId || item.id,
              storeId: item.storeId,
              storeNameEn: item.storeNameEn,
              storeNameKn: item.storeNameKn,
              storeIsOpen: item.storeIsOpen,
              hasOwnDelivery: item.hasOwnDelivery,
              deliveryFee: item.deliveryFee,
              freeDeliveryMinCart: item.freeDeliveryMinCart,
              pickupPrepMinutes: item.pickupPrepMinutes,
              mrp: item.mrp,
              sellingPrice: item.sellingPrice,
              discountPercent: item.discountPercent,
              savingsInr: item.savingsInr,
              stockQty: item.stockQty,
              inStock:
                item.inStock !== undefined
                  ? item.inStock
                  : item.stockQty === undefined
                    ? true
                    : item.stockQty > 0,
              unit: item.unit,
              variantLabel: item.variantLabel,
              imageUrl: item.imageUrl,
            },
          ];
    return [
      {
        variantKey: item.unit || item.id,
        unit: item.unit,
        variantLabel: item.variantLabel,
        storeOffers: singleOffers,
      },
    ];
  }, [item]);

  const [selectedVariantKey, setSelectedVariantKey] = useState<string>(variants[0]?.variantKey || '');
  const [manualStoreId, setManualStoreId] = useState<string | null>(null);
  const [storeSheetOpen, setStoreSheetOpen] = useState(false);
  const [bundleDetailsOpen, setBundleDetailsOpen] = useState(false);
  const tapLockRef = useRef(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const activeVariant =
    variants.find((v) => v.variantKey === selectedVariantKey) || variants[0];

  const offers = activeVariant.storeOffers;
  const activeCartStoreId = cart && cart.items.length > 0 ? cart.storeId : null;

  const activeOffer = useMemo(() => {
    if (manualStoreId) {
      const explicit = offers.find((o) => o.storeId === manualStoreId);
      if (explicit) return explicit;
    }
    if (activeCartStoreId) {
      const cartMatch = offers.find(
        (o) => o.storeId === activeCartStoreId && o.storeIsOpen && o.inStock
      );
      if (cartMatch) return cartMatch;
    }
    return offers[0];
  }, [offers, manualStoreId, activeCartStoreId]);

  useEffect(() => {
    if (!storeSheetOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setStoreSheetOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStoreSheetOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [storeSheetOpen]);

  const qty = getItemQty(activeOffer.storeItemId);
  const displayName = sanitizeCustomerDisplayLabel(
    (isKn ? item.nameKn : item.nameEn) || item.nameEn,
    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
  );
  const storeName =
    (isKn ? activeOffer.storeNameKn : activeOffer.storeNameEn) || activeOffer.storeNameEn;
  const categoryName =
    (isKn ? item.categoryNameKn : item.categoryNameEn) || item.categoryNameEn;

  const chosenBadgeKey =
    priorityBadge && item.badges.includes(priorityBadge)
      ? priorityBadge
      : item.badges[0] || null;
  const badge = chosenBadgeKey ? BADGE_CONFIG[chosenBadgeKey] : null;
  const BadgeIcon = badge?.icon;

  const hasMultiStores = offers.length > 1;
  const minOpenPrice = useMemo(() => {
    const ready = offers.filter((o) => o.storeIsOpen && o.inStock);
    const pool = ready.length > 0 ? ready : offers;
    return Math.min(...pool.map((o) => o.sellingPrice));
  }, [offers]);

  const productHref = item.isCombo
    ? `/${locale}/store/${encodeURIComponent(activeOffer.storeId)}#combo-${encodeURIComponent(
        activeOffer.storeItemId
      )}`
    : `/${locale}/store/${encodeURIComponent(
        activeOffer.storeId
      )}/product/${encodeURIComponent(activeOffer.storeItemId)}?returnTo=${encodeURIComponent(
        returnTo
      )}`;

  const rawSelectedUnit =
    (isKn ? activeVariant.variantLabel?.kn : activeVariant.variantLabel?.en) ||
    activeVariant.unit;
  const selectedUnitLabel = formatStandardUnit(rawSelectedUnit);
  const showUnitPill = shouldShowUnitLabel(displayName, selectedUnitLabel);
  const stockBadge = getLowStockBadge(activeOffer.stockQty, activeOffer.inStock, locale);

  const withTapGuard = (fn: () => void) => {
    if (tapLockRef.current) return;
    tapLockRef.current = true;
    try {
      fn();
    } finally {
      window.setTimeout(() => {
        tapLockRef.current = false;
      }, 140);
    }
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!activeOffer.storeIsOpen || !activeOffer.inStock) return;
    withTapGuard(() => {
      addItem({
        storeItemId: activeOffer.storeItemId,
        masterItemId: activeOffer.masterItemId || item.masterItemId || activeOffer.storeItemId,
        storeId: activeOffer.storeId,
        storeName: { en: activeOffer.storeNameEn, kn: activeOffer.storeNameKn },
        cityId,
        categoryId: item.categoryId,
        name: { en: item.nameEn, kn: item.nameKn },
        unit: activeOffer.unit,
        imageUrl: activeOffer.imageUrl,
        mrp: activeOffer.mrp,
        sellingPrice: activeOffer.sellingPrice,
        stockQty: activeOffer.stockQty,
        ...(item.isCombo ? { isCombo: true } : {}),
        ...(item.bundleId ? { bundleId: item.bundleId } : {}),
        ...(item.bundleConstituents ? { bundleConstituents: item.bundleConstituents } : {}),
      });
    });
  };

  const handleQty = (e: React.MouseEvent, delta: number) => {
    e.preventDefault();
    e.stopPropagation();
    withTapGuard(() => {
      updateQty(activeOffer.storeItemId, delta);
    });
  };

  const handleVariantKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIdx =
      e.key === 'ArrowRight'
        ? (idx + 1) % variants.length
        : (idx - 1 + variants.length) % variants.length;
    const nextVariant = variants[nextIdx];
    if (nextVariant) {
      setSelectedVariantKey(nextVariant.variantKey);
      setManualStoreId(null);
    }
  };

  const hasSufficientReviews = hasDisplayableRating(item.averageRating, item.reviewCount);
  const shownPrice =
    hasMultiStores && !manualStoreId && minOpenPrice < activeOffer.sellingPrice
      ? minOpenPrice
      : activeOffer.sellingPrice;

  return (
    <article
      className={`group relative flex h-full flex-col bg-transparent ${
        layout === 'carousel' ? 'w-[42%] shrink-0 snap-start sm:w-[152px]' : 'w-full min-w-0'
      }`}
    >
      {/* Compact Rounded Image Frame + Floating + Add / - qty + Control (CR-66) */}
      <div className="relative mb-3">
        <div className="relative h-[112px] overflow-hidden rounded-2xl border border-line bg-surface-subtle sm:h-[120px]">
          <Link href={productHref} className="block h-full w-full">
            <div className="relative flex h-full w-full items-center justify-center p-2">
              <SmoothImage
                src={resolveProductImage(activeOffer.imageUrl, 'medium')}
                fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
                alt={displayName}
                className="h-full w-full"
                imageClassName="object-contain transition-transform duration-200 ease-out group-hover:scale-105"
              />
            </div>
          </Link>

        {activeOffer.discountPercent > 0 ? (
          <span className="pointer-events-none absolute top-2 left-2 whitespace-nowrap rounded-full border border-accent/35 bg-accent-surface px-2 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink tabular-nums">
            {activeOffer.discountPercent}% {isKn ? 'ರಿಯಾಯಿತಿ' : 'OFF'}
          </span>
        ) : item.isCombo ? (
          <span className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-brand/25 bg-info-surface px-2 py-0.5 text-xs font-semibold leading-[1.5] text-brand dark:text-info">
            <Tag className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {isKn ? 'ಕಾಂಬೋ' : 'Combo'}
          </span>
        ) : (
          badge &&
          BadgeIcon && (
            <span
              className={`pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold leading-[1.5] ${badge.cls}`}
            >
              <BadgeIcon className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {isKn ? badge.kn : badge.en}
            </span>
          )
        )}

        {onQuickPreview && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onQuickPreview({
                ...item,
                id: activeOffer.storeItemId,
                storeId: activeOffer.storeId,
                storeNameEn: activeOffer.storeNameEn,
                storeNameKn: activeOffer.storeNameKn,
                storeIsOpen: activeOffer.storeIsOpen,
                unit: activeOffer.unit,
                mrp: activeOffer.mrp,
                sellingPrice: activeOffer.sellingPrice,
                discountPercent: activeOffer.discountPercent,
                savingsInr: activeOffer.savingsInr,
                imageUrl: activeOffer.imageUrl,
                stockQty: activeOffer.stockQty,
                inStock: activeOffer.inStock,
              });
            }}
            aria-label={isKn ? 'ತ್ವರಿತ ವೀಕ್ಷಣೆ' : 'Quick preview'}
            className="absolute right-2 bottom-2 hidden h-9 w-9 items-center justify-center rounded-full border border-line bg-surface/95 text-ink-secondary transition hover:border-line-strong hover:text-brand dark:hover:text-info sm:inline-flex sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}

        <div className="absolute top-1.5 right-1.5 z-10 flex flex-col gap-1">
          <WishlistButton
            itemId={activeOffer.storeItemId}
            locale={locale}
            className="h-8 w-8 border-line bg-surface/95"
          />
          {!hideShareButton && (
            <ShareProductButton
              productPath={`/${locale}/store/${encodeURIComponent(activeOffer.storeId)}/product/${encodeURIComponent(activeOffer.storeItemId)}`}
              productName={displayName}
              unit={activeOffer.unit}
              price={activeOffer.sellingPrice}
              locale={locale}
              className="h-8 w-8 border-line bg-surface/95"
            />
          )}
        </div>
        </div>

        {/* Floating + Add / - qty + Pill overlapping bottom-right corner of image */}
        <div className="absolute -bottom-2.5 right-1.5 z-10">
          {!activeOffer.storeIsOpen ? (
            <span className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-line bg-surface-subtle px-2.5 text-[11px] font-semibold text-muted shadow-xs">
              {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
            </span>
          ) : !activeOffer.inStock || activeOffer.stockQty === 0 ? (
            <span className="inline-flex h-7 items-center whitespace-nowrap rounded-full border border-danger/30 bg-danger-surface px-2.5 text-[11px] font-semibold text-danger shadow-xs">
              {isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Sold out'}
            </span>
          ) : qty > 0 ? (
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              aria-live="polite"
              aria-label={isKn ? `${qty} ಬುಟ್ಟಿಯಲ್ಲಿದೆ` : `${qty} in cart`}
              className="inline-flex h-7 shrink-0 items-center rounded-full shadow-xs"
              style={{
                backgroundColor: 'var(--hd-store-accent, var(--hd-brand))',
                color: 'var(--store-accent-fg, #FFFFFF)',
              }}
            >
              <button
                type="button"
                aria-label={isKn ? 'ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ' : 'Decrease quantity'}
                onClick={(e) => handleQty(e, -1)}
                className="flex h-7 w-7 items-center justify-center rounded-l-full hover:opacity-85 active:scale-95"
              >
                <Minus className="h-3 w-3" strokeWidth={2.25} aria-hidden="true" />
              </button>
              <span className="min-w-[1.1rem] text-center text-xs font-bold tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                aria-label={isKn ? 'ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ' : 'Increase quantity'}
                onClick={(e) => handleQty(e, 1)}
                className="flex h-7 w-7 items-center justify-center rounded-r-full hover:opacity-85 active:scale-95"
              >
                <Plus className="h-3 w-3" strokeWidth={2.25} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              aria-label={
                isKn
                  ? `${displayName} (${selectedUnitLabel}) ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿ`
                  : `Add ${displayName} (${selectedUnitLabel}) to cart`
              }
              className="inline-flex h-7 shrink-0 items-center justify-center gap-0.5 whitespace-nowrap rounded-full border bg-surface px-2.5 text-xs font-bold shadow-xs transition hover:bg-surface-subtle active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              style={{
                borderColor: 'var(--hd-store-accent, var(--hd-brand))',
                color: 'var(--hd-store-accent, var(--hd-brand))',
              }}
            >
              <Plus className="h-3 w-3 shrink-0" strokeWidth={2.4} aria-hidden="true" />
              <span>{isKn ? 'ಸೇರಿಸಿ' : 'Add'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Clean Text Stack Below Image */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-0.5">
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0">
          <span className="whitespace-nowrap text-sm font-bold leading-tight text-ink tabular-nums">
            ₹{shownPrice}
          </span>
          {activeOffer.mrp > activeOffer.sellingPrice && qty === 0 && activeOffer.inStock && activeOffer.stockQty !== 0 && (
            <span className="whitespace-nowrap text-[11px] font-medium leading-tight text-muted line-through tabular-nums">
              ₹{activeOffer.mrp}
            </span>
          )}
        </div>

        <div className="min-w-0 space-y-0.5">
          <Link
            href={productHref}
            className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="sr-only">{categoryName}</span>
            <h3
              title={displayName}
              className={`line-clamp-2 text-xs font-semibold text-ink transition group-hover:text-brand dark:group-hover:text-info ${
                isKn ? 'leading-[1.4]' : 'leading-snug'
              }`}
            >
              {displayName}
            </h3>
          </Link>

          {hideStoreLabel ? null : hideStoreSelector ? (
            <div className="min-w-0">
              <span
                title={storeName}
                className="inline-block max-w-full truncate rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-xs font-medium leading-[1.5] text-ink-secondary"
              >
                {storeName}
              </span>
            </div>
          ) : (
            <div ref={popoverRef} className="relative min-w-0">
              {hasMultiStores ? (
                <button
                  type="button"
                  aria-expanded={storeSheetOpen}
                  aria-label={
                    isKn
                      ? `ಲಭ್ಯವಿರುವ ${offers.length} ಅಂಗಡಿಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ`
                      : `Select store (${offers.length} stores carry this item)`
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setStoreSheetOpen((o) => !o);
                  }}
                  className="flex min-h-[32px] w-full min-w-0 items-center justify-between gap-1 rounded-lg border border-line bg-surface-subtle px-2 py-1 text-left text-xs font-medium leading-[1.5] text-ink-secondary transition hover:border-line-strong hover:text-brand dark:hover:text-info"
                >
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    <Store className="h-3.5 w-3.5 shrink-0 text-brand dark:text-info" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{storeName}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-brand tabular-nums dark:text-info">
                    +{offers.length - 1}
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                </button>
              ) : (
                <div className="flex min-w-0 items-center justify-between gap-1 text-xs font-medium leading-[1.5] text-ink-secondary">
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    <Store className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{storeName}</span>
                  </span>
                  {activeOffer.storeIsOpen ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-success tabular-nums">
                      <Clock3 className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      {activeOffer.pickupPrepMinutes
                        ? `${activeOffer.pickupPrepMinutes}m`
                        : isKn
                          ? 'ತೆರೆದಿದೆ'
                          : 'Open'}
                    </span>
                  ) : null}
                </div>
              )}

              {storeSheetOpen &&
                hasMultiStores &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={isKn ? 'ಅಂಗಡಿ ಆಯ್ಕೆ' : 'Choose store'}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setStoreSheetOpen(false);
                    }}
                    className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:items-center"
                  >
                    <div
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      className="w-full max-w-md overflow-hidden rounded-3xl border border-line bg-surface shadow-lg"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold leading-[1.5] text-muted tabular-nums">
                            {isKn
                              ? `${offers.length} ಅಂಗಡಿಗಳಲ್ಲಿ ಲಭ್ಯ`
                              : `Available at ${offers.length} stores`}
                          </p>
                          <p className="truncate text-sm font-bold leading-[1.5] text-ink">
                            {displayName}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close store list'}
                          onClick={() => setStoreSheetOpen(false)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface-subtle hover:text-ink"
                        >
                          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>

                      <div className="max-h-[60svh] space-y-1.5 overflow-y-auto p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                        {offers.map((offer) => {
                          const selected = offer.storeId === activeOffer.storeId;
                          const oName =
                            (isKn ? offer.storeNameKn : offer.storeNameEn) || offer.storeNameEn;
                          return (
                            <button
                              key={offer.storeItemId}
                              type="button"
                              onClick={() => {
                                setManualStoreId(offer.storeId);
                                setStoreSheetOpen(false);
                              }}
                              className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                                selected
                                  ? 'border-brand bg-info-surface text-brand dark:border-info dark:text-info'
                                  : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold leading-[1.5]">{oName}</p>
                                <p className="text-xs font-medium leading-[1.5] text-muted tabular-nums">
                                  {!offer.storeIsOpen
                                    ? isKn
                                      ? 'ಮುಚ್ಚಿದೆ'
                                      : 'Closed'
                                    : !offer.inStock
                                      ? isKn
                                        ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ'
                                        : 'Out of stock'
                                      : `~${offer.pickupPrepMinutes ?? 15}m pickup`}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="text-sm font-bold leading-[1.5] text-brand tabular-nums dark:text-info">
                                  ₹{offer.sellingPrice}
                                </span>
                                {selected && (
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-success-surface text-success">
                                    <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
            </div>
          )}

          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {variants.length > 1 ? (
              variants.length <= 4 ? (
                <div
                  role="radiogroup"
                  aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆಗಳು' : 'Select pack size'}
                  className="flex flex-nowrap gap-1"
                >
                  {variants.map((variant, idx) => {
                    const active = variant.variantKey === activeVariant.variantKey;
                    const label =
                      (isKn ? variant.variantLabel?.kn : variant.variantLabel?.en) ||
                      variant.unit;
                    return (
                      <button
                        key={variant.variantKey}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        aria-label={`Select size: ${label}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedVariantKey(variant.variantKey);
                          setManualStoreId(null);
                        }}
                        onKeyDown={(e) => handleVariantKeyDown(e, idx)}
                        className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-0.5 text-xs font-semibold leading-[1.5] transition focus-visible:outline-2 focus-visible:outline-accent ${
                          active
                            ? 'border-brand bg-brand text-white dark:border-info dark:bg-info dark:text-canvas'
                            : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <BrandedSelectField
                  aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆಮಾಡಿ' : 'Select pack size'}
                  value={activeVariant.variantKey}
                  onChange={(variantKey) => {
                    setSelectedVariantKey(variantKey);
                    setManualStoreId(null);
                  }}
                  title={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆಮಾಡಿ' : 'Select pack size'}
                  options={variants.map((variant) => {
                    const label = formatStandardUnit(
                      (isKn ? variant.variantLabel?.kn : variant.variantLabel?.en) ||
                        variant.unit
                    );
                    const vPrice = variant.storeOffers[0]?.sellingPrice ?? '';
                    return {
                      value: variant.variantKey,
                      label: `${label} ${vPrice ? `· ₹${vPrice}` : ''}`,
                    };
                  })}
                  className="min-h-7 rounded-lg border border-line-strong bg-info-surface px-2 py-0.5 text-xs font-semibold text-brand dark:text-info"
                />
              )
            ) : showUnitPill ? (
              <span className="truncate text-[11px] font-medium leading-tight text-muted tabular-nums">
                {selectedUnitLabel}
              </span>
            ) : null}

            {hasSufficientReviews && (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-accent-surface px-1.5 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink tabular-nums">
                {item.averageRating!.toFixed(1)}
                <Star className="h-3 w-3 fill-accent text-accent" strokeWidth={1.75} aria-hidden="true" />
                ({item.reviewCount})
              </span>
            )}
          </div>

          {!compactGrid && item.isCombo && item.bundleConstituents && item.bundleConstituents.length > 0 && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setBundleDetailsOpen((o) => !o);
                }}
                aria-expanded={bundleDetailsOpen}
                className="inline-flex items-center gap-1 text-xs font-semibold leading-[1.5] text-brand underline-offset-2 hover:underline dark:text-info"
              >
                {bundleDetailsOpen
                  ? isKn
                    ? 'ವಿವರ ಮುಚ್ಚಿ'
                    : 'Hide items'
                  : isKn
                    ? `${item.bundleConstituents.length} ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ`
                    : `View ${item.bundleConstituents.length} included items`}
              </button>
              {bundleDetailsOpen && (
                <ul className="mt-1 space-y-0.5 rounded-lg border border-line bg-surface-subtle px-2.5 py-1.5 text-xs leading-[1.5] text-ink-secondary">
                  {item.bundleConstituents.map((c) => (
                    <li key={c.storeItemId} className="truncate">
                      {c.qtyPerBundle}x {(isKn ? c.name.kn : c.name.en) || c.name.en} ({c.unit})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {stockBadge && stockBadge.tone !== 'out' && (
          <span
            className={`mt-0.5 inline-block w-fit whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium leading-tight tabular-nums ${
              stockBadge.tone === 'critical'
                ? 'bg-danger-surface text-danger'
                : 'bg-accent-surface text-accent-ink'
            }`}
          >
            {stockBadge.text}
          </span>
        )}
      </div>
    </article>
  );
}
