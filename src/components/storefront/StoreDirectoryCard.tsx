'use client';

import Link from 'next/link';
import { Star, Store, Truck } from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { formatInr } from '@/lib/format/currency';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { getVerticalMeta, resolveStoreVertical } from '@/lib/store/verticals';
import type { PublicStoreSummary } from '@/types/inventory';

export interface StorePopularPreview {
  id: string;
  name: string;
  imageUrl: string;
}

interface StoreDirectoryCardProps {
  store: PublicStoreSummary;
  locale: 'en' | 'kn';
  cityName: string;
  activeBannerBadge?: string;
  popularPreviews?: StorePopularPreview[];
  subdued?: boolean;
}

export function StoreDirectoryCard({
  store,
  locale,
  cityName,
  activeBannerBadge,
  popularPreviews = [],
  subdued = false,
}: StoreDirectoryCardProps) {
  const isKn = locale === 'kn';
  const storeName = sanitizeCustomerDisplayLabel(
    (isKn ? store.name.kn : store.name.en) || store.name.en,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );
  const avail = evaluateStoreAvailability(store, locale);
  const verticalId = resolveStoreVertical(store);
  const verticalMeta = getVerticalMeta(verticalId);

  const hasTrustedRating = (store.reviewCount || 0) >= 5 && (store.averageRating || 0) > 0;
  const offerPill =
    activeBannerBadge ||
    ((store.maxDiscountPercent || 0) > 0
      ? isKn
        ? `${store.maxDiscountPercent}% ವರೆಗೆ`
        : `Up to ${store.maxDiscountPercent}% OFF`
      : null);

  const accent = store.accentHex || '#1E3A8A';
  const showThumbs = popularPreviews.slice(0, 8);
  const popularSummary = showThumbs
    .map((p) => p.name.split(/\s+/)[0])
    .filter(Boolean)
    .slice(0, 4)
    .join(' • ');

  return (
    <Link
      href={`/${locale}/store/${encodeURIComponent(store.id)}`}
      prefetch
      className={`group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_-8px_rgba(15,23,42,0.18)] transition hover:-translate-y-0.5 hover:border-[#1E3A8A]/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] motion-reduce:transition-none ${
        subdued || !avail.isOpen ? 'opacity-80' : ''
      }`}
    >
      {/* 16:9 Cover with Branded Fallback + Top-Right Open/Closed Pill */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
        {store.bannerUrl ? (
          <>
            <SmoothImage
              src={store.bannerUrl}
              alt=""
              fallbackSrc="/assets/placeholders/categories/default-category.svg"
              className="h-full w-full"
              imageClassName="object-cover object-center transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
            />
            <div aria-hidden="true" className="hd-scrim-bottom pointer-events-none absolute inset-0 opacity-45" />
          </>
        ) : (
          <div
            className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, #0F2359 78%, #1E3A8A 100%)`,
            }}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25">
              <Store className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="line-clamp-1 max-w-full text-[11px] font-extrabold text-white/95">
              {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
            </span>
          </div>
        )}

        <span
          className={`pointer-events-none absolute top-1.5 right-1.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold shadow-xs ${
            avail.isOpen
              ? 'bg-white/95 text-emerald-700 ring-1 ring-emerald-200/80'
              : 'bg-slate-900/90 text-amber-200 ring-1 ring-white/20'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${avail.isOpen ? 'bg-[#10B981]' : 'bg-amber-300'}`}
          />
          {avail.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
        </span>
      </div>

      {/* Store Info Body */}
      <div className="flex flex-1 flex-col gap-1 p-2 sm:p-2.5">
        <div className="min-w-0 space-y-0.5 sm:space-y-1">
          <h3
            title={storeName}
            className="line-clamp-1 text-xs font-extrabold leading-snug text-slate-950 group-hover:text-[#1E3A8A] sm:text-sm"
          >
            {storeName}
          </h3>

          {/* Category + Real Rating (>= 5 reviews) */}
          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
            <span
              className={`min-w-0 truncate rounded px-1.5 py-0.5 font-bold ${verticalMeta.accentBg} ${verticalMeta.accentText}`}
            >
              {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
            </span>
            {hasTrustedRating ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-extrabold text-slate-800 tabular-nums">
                <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                {store.averageRating!.toFixed(1)}
                <span className="font-semibold text-slate-400">({store.reviewCount})</span>
              </span>
            ) : (
              <span className="shrink-0 whitespace-nowrap font-bold text-slate-400">
                {isKn ? 'ಹೊಸದು' : 'New'}
              </span>
            )}
          </div>

          {/* Delivery / ETA Meta */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] font-semibold text-slate-600 sm:text-[11px]">
            {store.hasOwnDelivery ? (
              <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                <Truck className="h-3 w-3 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
                <span className="truncate">
                  {store.freeDeliveryMinCart > 0
                    ? isKn
                      ? `ಉಚಿತ ${formatInr(store.freeDeliveryMinCart)}+`
                      : `Free ${formatInr(store.freeDeliveryMinCart)}+`
                    : store.deliveryFee === 0
                      ? isKn
                        ? 'ಉಚಿತ'
                        : 'Free Delivery'
                      : formatInr(store.deliveryFee)}
                </span>
              </span>
            ) : (
              <span className="truncate">{store.addressLine || cityName}</span>
            )}
            <span aria-hidden="true" className="text-slate-300">•</span>
            <span className="shrink-0 whitespace-nowrap">~{store.pickupPrepMinutes ?? 15}m</span>
          </div>

          {offerPill && (
            <div className="pt-0.5">
              <span className="inline-block max-w-full truncate whitespace-nowrap rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 ring-1 ring-amber-200/80">
                {offerPill}
              </span>
            </div>
          )}
        </div>

        {/* Popular Items Horizontally Scrollable Strip (Gesture-Isolated from Outer Row & Card Link) */}
        {showThumbs.length > 0 && (
          <div
            className="mt-auto border-t border-slate-100 pt-1.5"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <p className="text-[10px] font-extrabold text-slate-500">
              {isKn ? 'ಜನಪ್ರಿಯ ಉತ್ಪನ್ನಗಳು' : 'Popular Items'}
            </p>
            <div className="mt-1 flex touch-pan-x snap-x snap-mandatory gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {showThumbs.map((thumb) => (
                <div
                  key={thumb.id}
                  className="h-9 w-9 shrink-0 snap-start overflow-hidden rounded-lg border border-slate-100 bg-slate-50 p-0.5 sm:h-10 sm:w-10"
                >
                  <SmoothImage
                    src={resolveProductImage(thumb.imageUrl, 'thumbnail')}
                    fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
                    alt={thumb.name}
                    className="h-full w-full"
                    imageClassName="object-contain"
                  />
                </div>
              ))}
            </div>
            {popularSummary && (
              <p className="mt-0.5 truncate text-[10px] font-medium text-slate-500">
                {popularSummary}
              </p>
            )}
          </div>
        )}
      </div>
    </Link>
  );
}
