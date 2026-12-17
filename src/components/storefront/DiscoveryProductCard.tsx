'use client';

import Link from 'next/link';
import {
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
} from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { useCart } from '@/components/customer/CartProvider';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import type { CatalogSearchItem } from '@/types/inventory';
import type { ProductDiscoveryBadge } from '@/types/merchandising';

interface Props {
  item: CatalogSearchItem;
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  priorityBadge?: ProductDiscoveryBadge;
  onQuickPreview?: (item: CatalogSearchItem) => void;
  layout?: 'grid' | 'carousel';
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
}: Props) {
  const isKn = locale === 'kn';
  const { getItemQty, addItem, updateQty } = useCart();
  const qty = getItemQty(item.id);

  const displayName = (isKn ? item.nameKn : item.nameEn) || item.nameEn;
  const storeName = (isKn ? item.storeNameKn : item.storeNameEn) || item.storeNameEn;
  const categoryName = (isKn ? item.categoryNameKn : item.categoryNameEn) || item.categoryNameEn;

  const chosenBadgeKey =
    priorityBadge && item.badges.includes(priorityBadge)
      ? priorityBadge
      : item.badges[0] || null;
  const badge = chosenBadgeKey ? BADGE_CONFIG[chosenBadgeKey] : null;
  const BadgeIcon = badge?.icon;

  const productHref = `/${locale}/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(returnTo)}`;

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!item.storeIsOpen) return;
    addItem({
      storeItemId: item.id,
      masterItemId: item.masterItemId || item.id,
      storeId: item.storeId,
      storeName: { en: item.storeNameEn, kn: item.storeNameKn },
      cityId,
      name: { en: item.nameEn, kn: item.nameKn },
      unit: item.unit,
      imageUrl: item.imageUrl,
      mrp: item.mrp,
      sellingPrice: item.sellingPrice,
    });
  };

  const handleQty = (e: React.MouseEvent, delta: number) => {
    e.preventDefault();
    e.stopPropagation();
    updateQty(item.id, delta);
  };

  return (
    <article
      className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs transition hover:border-[#F59E0B]/80 hover:shadow-md ${
        layout === 'carousel' ? 'w-[172px] shrink-0 snap-start sm:w-[216px]' : 'w-full'
      }`}
    >
      {/* Image Stage + Badges + Actions */}
      <div className="relative">
        <Link href={productHref} className="block overflow-hidden bg-slate-50/90">
          <div className="relative flex aspect-[4/3] w-full items-center justify-center p-2.5">
            <HyloShimmerImage
              src={resolveProductImage(item.imageUrl, 'medium')}
              fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
              alt={displayName}
              className="h-full w-full rounded-xl"
              imgClassName="object-contain transition-transform duration-300 group-hover:scale-105"
            />
          </div>
        </Link>

        {/* Top-left dynamic merchandising badge (backed strictly by real data) */}
        {badge && BadgeIcon && (
          <span
            className={`pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow-2xs ${badge.cls}`}
          >
            <BadgeIcon className="h-2.5 w-2.5" />
            {isKn ? badge.kn : badge.en}
          </span>
        )}

        {/* Discount ribbon if no top badge or shown alongside bottom-left of image */}
        {item.discountPercent > 0 && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-lg bg-[#10B981] px-2 py-0.5 text-[10px] font-extrabold text-white shadow-2xs">
            {item.discountPercent}% {isKn ? 'ರಿಯಾಯಿತಿ' : 'OFF'}
          </span>
        )}

        {/* Quick Preview button on hover/desktop */}
        {onQuickPreview && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onQuickPreview(item);
            }}
            aria-label={isKn ? 'ತ್ವರಿತ ವೀಕ್ಷಣೆ' : 'Quick preview'}
            className="absolute right-2 bottom-2 hidden h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-600 shadow-xs transition hover:border-[#1E3A8A] hover:text-[#1E3A8A] sm:inline-flex sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
        )}

        <WishlistButton
          itemId={item.id}
          locale={locale}
          className="absolute top-2 right-2 h-8 w-8 bg-white/95"
        />
      </div>

      {/* Info + Purchase Footer */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <Link href={productHref} className="block space-y-1">
          {/* Store & availability */}
          <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-500">
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <Store className="h-3 w-3 shrink-0 text-[#1E3A8A]" />
              <span className="truncate">{storeName}</span>
            </span>
            {item.storeIsOpen ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-emerald-700">
                <Clock3 className="h-2.5 w-2.5" />
                {item.pickupPrepMinutes ? `${item.pickupPrepMinutes}m` : isKn ? 'ತೆರೆದಿದೆ' : 'Open'}
              </span>
            ) : (
              <span className="shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
              </span>
            )}
          </div>

          {/* Product Name */}
          <h3 className="line-clamp-2 min-h-[2.25rem] text-xs font-extrabold leading-snug text-slate-900 group-hover:text-[#1E3A8A] sm:text-sm">
            {displayName}
          </h3>

          {/* Unit + Category + Rating */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
              {item.unit}
            </span>
            {item.variantGroupId && (
              <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
                {isKn ? 'ಆಯ್ಕೆಗಳಿವೆ' : 'Variants'}
              </span>
            )}
            {item.reviewCount > 0 && item.averageRating !== null ? (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                <Star className="h-2.5 w-2.5 fill-[#F59E0B] text-[#F59E0B]" />
                {item.averageRating.toFixed(1)} ({item.reviewCount})
              </span>
            ) : (
              <span className="truncate text-[10px] text-slate-400">{categoryName}</span>
            )}
          </div>
        </Link>

        {/* Price + Quick Add / Stepper */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
          <div className="min-w-0">
            <div className="flex items-baseline gap-1.5">
              <span className="text-sm font-extrabold text-[#1E3A8A] tabular-nums sm:text-base">
                ₹{item.sellingPrice}
              </span>
              {item.mrp > item.sellingPrice && (
                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                  ₹{item.mrp}
                </span>
              )}
            </div>
            {item.savingsInr > 0 && (
              <p className="text-[10px] font-bold text-emerald-700 tabular-nums">
                {isKn ? `₹${item.savingsInr} ಉಳಿಸಿ` : `Save ₹${item.savingsInr}`}
              </p>
            )}
          </div>

          {!item.storeIsOpen ? (
            <span className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-2 text-[10px] font-bold text-slate-500">
              {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
            </span>
          ) : qty > 0 ? (
            <div
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="inline-flex h-9 shrink-0 items-center rounded-xl bg-[#1E3A8A] text-white shadow-xs"
            >
              <button
                type="button"
                aria-label={isKn ? 'ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ' : 'Decrease quantity'}
                onClick={(e) => handleQty(e, -1)}
                className="flex h-full w-8 items-center justify-center rounded-l-xl hover:bg-[#14295F]"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[1.5rem] text-center text-xs font-extrabold tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                aria-label={isKn ? 'ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ' : 'Increase quantity'}
                onClick={(e) => handleQty(e, 1)}
                className="flex h-full w-8 items-center justify-center rounded-r-xl hover:bg-[#14295F]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[#1E3A8A]/20 bg-[#1E3A8A]/6 px-3 text-xs font-extrabold text-[#1E3A8A] transition hover:border-[#1E3A8A] hover:bg-[#1E3A8A] hover:text-[#F59E0B] active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isKn ? 'ಸೇರಿಸಿ' : 'Add'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
