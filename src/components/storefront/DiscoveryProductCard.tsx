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
  compactGrid?: boolean;
}

const BADGE_CONFIG: Record<
  ProductDiscoveryBadge,
  { en: string; kn: string; cls: string; icon: typeof Tag }
> = {
  best_value: {
    en: 'Best Value',
    kn: 'ಉತ್ತಮ ಮೌಲ್ಯ',
    cls: 'bg-emerald-600 text-white',
    icon: Tag,
  },
  trending: {
    en: 'Trending',
    kn: 'ಟ್ರೆಂಡಿಂಗ್',
    cls: 'bg-amber-500 text-[#14295F]',
    icon: Flame,
  },
  bestseller: {
    en: 'Bestseller',
    kn: 'ಬೆಸ್ಟ್‌ಸೆಲ್ಲರ್',
    cls: 'bg-[#1E3A8A] text-white',
    icon: TrendingUp,
  },
  new_arrival: {
    en: 'New',
    kn: 'ಹೊಸದು',
    cls: 'bg-sky-600 text-white',
    icon: Sparkles,
  },
  limited_offer: {
    en: 'Limited Offer',
    kn: 'ಸೀಮಿತ ಕೊಡುಗೆ',
    cls: 'bg-rose-600 text-white',
    icon: Tag,
  },
  popular_choice: {
    en: 'Top Rated',
    kn: 'ಜನಪ್ರಿಯ ಆಯ್ಕೆ',
    cls: 'bg-violet-600 text-white',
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

  // Strictly at most ONE subtle status tag per card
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

  return (
    <article
      className={`group relative flex h-full flex-col overflow-visible rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.16)] transition hover:border-[#1E3A8A]/35 dark:hover:border-blue-700 hover:shadow-md ${
        layout === 'carousel' ? 'w-[172px] shrink-0 snap-start sm:w-[216px]' : 'w-full min-w-0'
      }`}
    >
      {/* Studio-Framed Image Stage + Single Discount/Status Badge + Circular Heart */}
      <div className="relative overflow-hidden rounded-t-2xl">
        <Link href={productHref} className="block bg-slate-50/90 dark:bg-slate-800/80">
          <div className="relative flex aspect-square w-full items-center justify-center p-2">
            <SmoothImage
              src={resolveProductImage(activeOffer.imageUrl, 'medium')}
              fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
              alt={displayName}
              className="h-full w-full rounded-xl"
              imageClassName="object-contain transition-transform duration-300 group-hover:scale-105"
            />
          </div>
        </Link>

        {/* Single consolidated badge on image */}
        {activeOffer.discountPercent > 0 ? (
          <span className="pointer-events-none absolute top-1.5 left-1.5 whitespace-nowrap rounded-md bg-[#10B981] px-1.5 py-0.5 text-[10px] font-extrabold leading-tight text-white shadow-2xs">
            {activeOffer.discountPercent}% {isKn ? 'ರಿಯಾಯಿತಿ' : 'OFF'}
          </span>
        ) : item.isCombo ? (
          <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-md bg-[#1E3A8A] px-1.5 py-0.5 text-[10px] font-extrabold leading-tight text-[#F59E0B] shadow-2xs">
            <Tag className="h-2.5 w-2.5" aria-hidden="true" />
            {isKn ? 'ಕಾಂಬೋ' : 'Combo'}
          </span>
        ) : (
          badge &&
          BadgeIcon && (
            <span
              className={`pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-extrabold leading-tight shadow-2xs ${badge.cls}`}
            >
              <BadgeIcon className="h-2.5 w-2.5" aria-hidden="true" />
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
            className="absolute right-2 bottom-2 hidden h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 text-slate-700 dark:text-slate-300 shadow-xs transition hover:border-[#1E3A8A] dark:hover:border-blue-400 hover:text-[#1E3A8A] dark:hover:text-blue-300 sm:inline-flex sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Eye className="h-4 w-4" />
          </button>
        )}

        <div className="absolute top-1.5 right-1.5 z-10 flex flex-col gap-1">
          <WishlistButton
            itemId={activeOffer.storeItemId}
            locale={locale}
            className="h-7 w-7 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
          />
          <ShareProductButton
            productPath={`/${locale}/store/${encodeURIComponent(activeOffer.storeId)}/product/${encodeURIComponent(activeOffer.storeItemId)}`}
            productName={displayName}
            unit={activeOffer.unit}
            price={activeOffer.sellingPrice}
            locale={locale}
            className="h-7 w-7 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
          />
        </div>
      </div>

      {/* Info + Consolidated Store Chip + Inline Variant Picker + Anchored Footer */}
      <div className={`flex flex-1 flex-col ${compactGrid ? 'gap-1 p-2' : 'gap-1.5 p-2'}`}>
        <div className={compactGrid ? 'space-y-1' : 'space-y-1'}>
          {/* Primary Title + Hidden Screen-Reader Category */}
          <Link href={productHref} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]">
            <span className="sr-only">{categoryName}</span>
            <h3
              title={displayName}
              className={`line-clamp-2 font-extrabold leading-snug text-slate-950 dark:text-slate-50 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-300 ${
                compactGrid ? 'min-h-[1.85rem] text-[11px] sm:min-h-[2rem] sm:text-xs' : 'min-h-[2rem] text-xs sm:text-sm'
              }`}
            >
              {displayName}
            </h3>
          </Link>

          {/* Store Selector / Label Row (Omitted entirely when hideStoreLabel is true) */}
          {hideStoreLabel ? null : hideStoreSelector ? (
            <div className="min-w-0">
              <span
                title={storeName}
                className="inline-block max-w-full truncate rounded border border-slate-200/90 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-1.5 py-0.5 text-[10px] font-semibold leading-tight text-slate-600 dark:text-slate-300"
              >
                {storeName}
              </span>
            </div>
          ) : (
            <div ref={popoverRef} className="relative">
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
                  className="flex w-full items-center justify-between gap-1 rounded-md bg-slate-50 dark:bg-slate-800/80 px-1.5 py-0.5 text-left text-[10px] font-semibold text-slate-700 dark:text-slate-300 ring-1 ring-slate-200/80 dark:ring-slate-700 transition hover:bg-blue-50/70 dark:hover:bg-blue-900/45 hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:ring-[#1E3A8A]/30 sm:px-2 sm:py-1 sm:text-[11px]"
                >
                  <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                    <Store className="h-2.5 w-2.5 shrink-0 text-[#1E3A8A] dark:text-blue-300 sm:h-3 sm:w-3" aria-hidden="true" />
                    <span className="truncate">{storeName}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-bold text-[#1E3A8A] dark:text-blue-300">
                    +{offers.length - 1}
                    <ChevronDown className="h-2.5 w-2.5 sm:h-3 sm:w-3" aria-hidden="true" />
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-between gap-1 text-[10px] font-medium text-slate-600 dark:text-slate-300 sm:text-[11px]">
                  <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                    <Store className="h-2.5 w-2.5 shrink-0 text-slate-500 dark:text-slate-400 sm:h-3 sm:w-3" aria-hidden="true" />
                    <span className="truncate">{storeName}</span>
                  </span>
                  {activeOffer.storeIsOpen ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      <Clock3 className="h-2.5 w-2.5" aria-hidden="true" />
                      {activeOffer.pickupPrepMinutes
                        ? `${activeOffer.pickupPrepMinutes}m`
                        : isKn
                          ? 'ತೆರೆದಿದೆ'
                          : 'Open'}
                    </span>
                  ) : null}
                </div>
              )}

              {/* Full-Width Portal Bottom Sheet Multi-Store Picker (Never squeezed inside 3-col card) */}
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
                      className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                            {isKn
                              ? `${offers.length} ಅಂಗಡಿಗಳಲ್ಲಿ ಲಭ್ಯ`
                              : `Available at ${offers.length} stores`}
                          </p>
                          <p className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                            {displayName}
                          </p>
                        </div>
                        <button
                          type="button"
                          aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close store list'}
                          onClick={() => setStoreSheetOpen(false)}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <X className="h-4 w-4" />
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
                                  ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50/75 dark:bg-blue-950/60 text-[#1E3A8A] dark:text-blue-200'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-extrabold">{oName}</p>
                                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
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
                                <span className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                                  ₹{offer.sellingPrice}
                                </span>
                                {selected && (
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/45 text-[#10B981]">
                                    <Check className="h-3.5 w-3.5" strokeWidth={3} />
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

          {/* Inline Single-Row Pack/Size Variant Picker + Real Rating (>= 3 reviews only) */}
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:none] [touch-action:pan-x_pan-y] [&::-webkit-scrollbar]:hidden">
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
                        className={`shrink-0 whitespace-nowrap rounded-md border transition focus-visible:outline-2 ${
                          compactGrid ? 'px-1.5 py-0.5 text-[10px] font-extrabold' : 'min-h-7 rounded-lg px-2 py-0.5 text-xs font-extrabold'
                        } ${
                          active
                            ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B]'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-[#1E3A8A]/50 dark:hover:border-blue-600'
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
                  className="min-h-7 rounded-lg border border-[#1E3A8A]/30 dark:border-blue-700/60 bg-blue-50/70 dark:bg-blue-950/40 px-2 py-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300"
                />
              )
            ) : showUnitPill ? (
              <span className={compactGrid ? 'text-[10px] font-semibold text-slate-500 dark:text-slate-400' : 'rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300'}>
                {selectedUnitLabel}
              </span>
            ) : null}

            {hasSufficientReviews ? (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-xs font-extrabold text-amber-900 dark:text-amber-200 tabular-nums">
                {item.averageRating!.toFixed(1)}
                <Star className="h-2.5 w-2.5 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                ({item.reviewCount})
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಹೊಸದು' : 'New'}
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
                className="inline-flex items-center gap-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 underline-offset-2 hover:underline"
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
                <ul className="mt-1 space-y-0.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 px-2 py-1.5 text-xs text-slate-700 dark:text-slate-300 ring-1 ring-slate-200/70 dark:ring-slate-700">
                  {item.bundleConstituents.map((c) => (
                    <li key={c.storeItemId} className="truncate">
                      • {c.qtyPerBundle}× {(isKn ? c.name.kn : c.name.en) || c.name.en} ({c.unit})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Anchored Single-Row Price + Compact Solid Navy Add / Stepper Footer */}
        <div className={`mt-auto flex items-center justify-between gap-1 border-t border-slate-100 dark:border-slate-800 pt-1.5 ${compactGrid ? 'flex-wrap' : 'flex-wrap'}`}>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-1 gap-y-0">
              <span className={`whitespace-nowrap font-extrabold text-slate-950 dark:text-slate-50 tabular-nums ${compactGrid ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'}`}>
                ₹{hasMultiStores && !manualStoreId && minOpenPrice < activeOffer.sellingPrice ? minOpenPrice : activeOffer.sellingPrice}
              </span>
              {activeOffer.mrp > activeOffer.sellingPrice && qty === 0 && (
                <span className="whitespace-nowrap text-[10px] font-medium text-slate-400 line-through tabular-nums">
                  ₹{activeOffer.mrp}
                </span>
              )}
            </div>
            {stockBadge && stockBadge.tone !== 'out' && (
              <span
                className={`mt-0.5 inline-block whitespace-nowrap rounded px-1 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                  stockBadge.tone === 'critical'
                    ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                }`}
              >
                {stockBadge.text}
              </span>
            )}
          </div>

          {!activeOffer.storeIsOpen ? (
            <span className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full bg-slate-100 dark:bg-slate-800 px-2 text-[10px] font-bold text-slate-600 dark:text-slate-300">
              {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
            </span>
          ) : !activeOffer.inStock || activeOffer.stockQty === 0 ? (
            <button
              type="button"
              disabled
              className="inline-flex h-7 shrink-0 cursor-not-allowed items-center whitespace-nowrap rounded-full bg-rose-50 dark:bg-rose-950/40 px-2 text-[10px] font-bold text-rose-700 dark:text-rose-300 opacity-85"
            >
              {isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Sold out'}
            </button>
          ) : qty > 0 ? (
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              aria-live="polite"
              aria-label={isKn ? `${qty} ಬುಟ್ಟಿಯಲ್ಲಿದೆ` : `${qty} in cart`}
              className="inline-flex h-7 shrink-0 items-center rounded-full bg-[#1E3A8A] text-white shadow-xs"
            >
              <button
                type="button"
                aria-label={isKn ? 'ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ' : 'Decrease quantity'}
                onClick={(e) => handleQty(e, -1)}
                className="hd-hit-expand flex h-7 w-6 items-center justify-center rounded-l-full hover:bg-[#14295F]"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[0.9rem] text-center text-[11px] font-extrabold tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                aria-label={isKn ? 'ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ' : 'Increase quantity'}
                onClick={(e) => handleQty(e, 1)}
                className="hd-hit-expand flex h-7 w-6 items-center justify-center rounded-r-full hover:bg-[#14295F]"
              >
                <Plus className="h-3 w-3" />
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
              className={`hd-hit-expand inline-flex h-7 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full bg-[#1E3A8A] font-extrabold text-white shadow-xs transition hover:bg-[#14295F] active:scale-95 ${
                compactGrid ? 'px-2 text-[10px] sm:px-2.5 sm:text-[11px]' : 'px-2.5 text-[11px]'
              }`}
            >
              <Plus className="h-3 w-3 shrink-0" />
              <span>{isKn ? 'ಸೇರಿಸಿ' : 'Add'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
