'use client';

import Link from 'next/link';
import { ChevronRight, Star, Store, Truck } from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { formatInr } from '@/lib/format/currency';
import { hasDisplayableRating, resolveOrderRatingCount } from '@/lib/ratings/constants';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { getVerticalMeta, resolveStoreVertical } from '@/lib/store/verticals';
import type { PublicStoreSummary } from '@/types/inventory';

export interface StorePopularPreview {
  id: string;
  name: string;
  imageUrl: string;
  price?: number;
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

  const orderRatingCount = resolveOrderRatingCount(store);
  const hasTrustedRating = hasDisplayableRating(store.averageRating, orderRatingCount);
  const offerPill =
    activeBannerBadge ||
    ((store.maxDiscountPercent || 0) > 0
      ? isKn
        ? `${store.maxDiscountPercent}% ವರೆಗೆ`
        : `Up to ${store.maxDiscountPercent}% OFF`
      : null);

  const accent = store.accentHex || '#1E3A8A';
  const showThumbs = popularPreviews.slice(0, 10);
  const storeHref = `/${locale}/store/${encodeURIComponent(store.id)}`;

  return (
    <article
      className={`overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_12px_-8px_rgba(15,23,42,0.16)] transition hover:border-[#1E3A8A]/40 hover:shadow-md ${
        subdued || !avail.isOpen ? 'opacity-80' : ''
      }`}
    >
      {/* Top Compact Row: Brand Thumbnail + Full Store Name + Open Badge + Meta */}
      <Link
        href={storeHref}
        prefetch
        className="flex items-start gap-3 p-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E3A8A]"
      >
        <div
          className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900"
          style={
            !store.logoUrl
              ? {
                  background: `linear-gradient(135deg, ${accent} 0%, #0F2359 78%, #1E3A8A 100%)`,
                }
              : undefined
          }
        >
          {store.logoUrl ? (
            <SmoothImage
              src={store.logoUrl}
              alt={storeName}
              fallbackSrc="/assets/placeholders/categories/default-category.svg"
              className="h-full w-full"
              imageClassName="object-cover object-center"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-white">
              <Store className="h-6 w-6 opacity-90" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-extrabold leading-snug text-slate-950 dark:text-slate-50 sm:text-[15px]">
              {storeName}
            </h3>
            <span
              className={`mt-0.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                avail.isOpen
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-200/80 dark:ring-emerald-800/60'
                  : 'bg-slate-900/90 text-amber-200'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${avail.isOpen ? 'bg-[#10B981]' : 'bg-amber-300'}`}
              />
              {avail.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${verticalMeta.accentBg} ${verticalMeta.accentText}`}
            >
              {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
            </span>

            {hasTrustedRating ? (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 font-extrabold text-amber-900 dark:text-amber-200 tabular-nums">
                <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                {store.averageRating!.toFixed(1)}
                <span className="font-semibold text-amber-700/80 dark:text-amber-300/80">({orderRatingCount})</span>
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಹೊಸದು' : 'New'}
              </span>
            )}

            <span className="inline-flex items-center gap-1">
              {store.hasOwnDelivery ? (
                <>
                  <Truck className="h-3 w-3 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                  <span>
                    {store.freeDeliveryMinCart > 0
                      ? isKn
                        ? `ಉಚಿತ ${formatInr(store.freeDeliveryMinCart)}+`
                        : `Free ${formatInr(store.freeDeliveryMinCart)}+`
                      : store.deliveryFee === 0
                        ? isKn
                          ? 'ಉಚಿತ ಡೆಲಿವರಿ'
                          : 'Free Delivery'
                        : formatInr(store.deliveryFee)}
                  </span>
                </>
              ) : (
                <span>{store.addressLine || cityName}</span>
              )}
              <span aria-hidden="true" className="text-slate-300">•</span>
              <span className="whitespace-nowrap">~{store.pickupPrepMinutes ?? 15}m</span>
            </span>

            {offerPill && (
              <span className="whitespace-nowrap rounded-md bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-amber-300 ring-1 ring-amber-200/80">
                {offerPill}
              </span>
            )}
          </div>
        </div>
      </Link>

      {/* Horizontally Scrollable Popular Items Strip (Outside <Link>, allows vertical pan-y!) */}
      {showThumbs.length > 0 && (
        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/55 dark:bg-slate-800/50 px-3 pt-2 pb-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {isKn ? 'ಜನಪ್ರಿಯ ಉತ್ಪನ್ನಗಳು' : 'Popular Items'}
            </span>
            <Link
              href={storeHref}
              prefetch
              className="inline-flex items-center gap-0.5 text-[11px] font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:underline"
            >
              <span>{isKn ? 'ಅಂಗಡಿ ನೋಡಿ' : 'Visit'}</span>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-0.5 [scrollbar-width:none] [touch-action:pan-x_pan-y] [&::-webkit-scrollbar]:hidden">
            {showThumbs.map((thumb) => {
              const shortName = thumb.name.split(/\s+/).slice(0, 2).join(' ');
              return (
                <Link
                  key={thumb.id}
                  href={`/${locale}/store/${encodeURIComponent(store.id)}/product/${encodeURIComponent(thumb.id)}`}
                  prefetch={true}
                  className="flex w-[76px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 transition hover:border-[#1E3A8A]/40 active:scale-[0.97]"
                >
                  <div className="aspect-square w-full overflow-hidden rounded-lg bg-slate-50 dark:bg-slate-800/80 p-0.5">
                    <SmoothImage
                      src={resolveProductImage(thumb.imageUrl, 'thumbnail')}
                      fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
                      alt={thumb.name}
                      className="h-full w-full"
                      imageClassName="object-contain"
                    />
                  </div>
                  <p className="mt-1 truncate text-[10px] font-bold leading-tight text-slate-800 dark:text-slate-200">
                    {shortName}
                  </p>
                  {typeof thumb.price === 'number' && thumb.price > 0 && (
                    <p className="text-[10px] font-extrabold leading-tight text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                      {formatInr(thumb.price)}
                    </p>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}
