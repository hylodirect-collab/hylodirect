'use client';

import Link from 'next/link';
import { ChevronRight, Star, Store, Truck } from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { HorizontalScrollArrows } from '@/components/common/HorizontalScrollArrows';
import { formatInr } from '@/lib/format/currency';
import { hasDisplayableRating, resolveOrderRatingCount } from '@/lib/ratings/constants';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { getReadableForegroundHex } from '@/lib/store/theme-guardrails';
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
  featuredSheen?: boolean;
}

export function StoreDirectoryCard({
  store,
  locale,
  cityName,
  activeBannerBadge,
  popularPreviews = [],
  subdued = false,
  featuredSheen = false,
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

  const accent = store.accentHex;
  const accentFg = accent ? getReadableForegroundHex(accent) : undefined;
  const showThumbs = popularPreviews.slice(0, 10);
  const storeHref = `/${locale}/store/${encodeURIComponent(store.id)}`;

  const accentStyle = (
    accent
      ? { '--store-accent': accent, '--store-accent-fg': accentFg }
      : undefined
  ) as React.CSSProperties | undefined;

  return (
    <article
      style={accentStyle}
      className={`overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-xs transition hover:border-line-strong ${
        subdued || !avail.isOpen ? 'opacity-80' : ''
      }`}
    >
      <Link
        href={storeHref}
        prefetch
        className="block focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand"
      >
        {/* Crisp ~36px Seller Gradient Header Band */}
        <div
          className={`hd-seller-band flex h-9 items-center justify-between gap-2 px-3.5 ${
            featuredSheen ? 'hd-border-sheen' : ''
          }`}
        >
          <span className="min-w-0 truncate text-xs font-semibold leading-none tracking-[0.01em] opacity-95">
            {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold leading-none ${
              avail.isOpen ? 'hd-band-status-open' : 'hd-band-status-closed'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${avail.isOpen ? 'bg-success' : 'bg-accent'}`}
              aria-hidden="true"
            />
            {avail.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
          </span>
        </div>

        {/* 100% Pure Crisp White/Dark Body */}
        <div className="flex items-start gap-3 bg-surface px-3.5 py-3">
          <div
            className={`hd-store-logo-ring relative h-13 w-13 shrink-0 overflow-hidden rounded-xl ${
              store.logoUrl ? 'bg-surface' : 'bg-brand'
            }`}
            style={!store.logoUrl && accent ? { backgroundColor: accent } : undefined}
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
              <div
                className="flex h-full w-full items-center justify-center"
                style={{ color: accentFg || '#FFFFFF' }}
              >
                <Store className="h-5 w-5 opacity-95" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-start justify-between gap-2.5">
              <h3
                className={`font-store-display min-w-0 text-[15px] font-bold tracking-[-0.005em] text-ink ${
                  isKn ? 'leading-[1.4]' : 'leading-[1.32]'
                }`}
              >
                {storeName}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold leading-relaxed text-ink-secondary">
              {hasTrustedRating ? (
                <span className="inline-flex items-center gap-0.5 rounded-md bg-accent-surface px-1.5 py-0.5 font-bold text-accent-ink tabular-nums">
                  <Star className="h-3 w-3 fill-accent text-accent" aria-hidden="true" />
                  {store.averageRating!.toFixed(1)}
                  <span className="font-medium opacity-80">({orderRatingCount})</span>
                </span>
              ) : (
                <span className="inline-flex items-center rounded-md bg-surface-subtle px-1.5 py-0.5 text-xs font-semibold text-ink-secondary">
                  {isKn ? 'ಹೊಸದು' : 'New'}
                </span>
              )}

              <span className="inline-flex items-center gap-1 tabular-nums">
                {store.hasOwnDelivery ? (
                  <>
                    <Truck className="h-3 w-3 shrink-0 text-ink-secondary" aria-hidden="true" />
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
                <span aria-hidden="true" className="text-muted/60">•</span>
                <span className="whitespace-nowrap">~{store.pickupPrepMinutes ?? 15}m</span>
              </span>

              {offerPill && (
                <span className="whitespace-nowrap rounded-md bg-accent-surface px-1.5 py-0.5 text-xs font-semibold text-accent-ink tabular-nums">
                  {offerPill}
                </span>
              )}
            </div>
          </div>
        </div>
      </Link>

      {/* Horizontally Scrollable Popular Items Strip (Clean Neutral Surface) */}
      {showThumbs.length > 0 && (
        <div className="border-t border-line/60 bg-surface-subtle/60 px-3 pt-2 pb-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-muted">
              {isKn ? 'ಜನಪ್ರಿಯ ಉತ್ಪನ್ನಗಳು' : 'Popular Items'}
            </span>
            <Link
              href={storeHref}
              prefetch
              className="hd-store-link inline-flex items-center gap-0.5 text-xs font-semibold hover:underline"
            >
              <span>{isKn ? 'ಅಂಗಡಿ ನೋಡಿ' : 'Visit'}</span>
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          <HorizontalScrollArrows
            locale={locale}
            size="sm"
            scrollClassName="flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain pb-0.5 [touch-action:pan-x_pan-y]"
          >
            {showThumbs.map((thumb) => {
              const shortName = thumb.name.split(/\s+/).slice(0, 2).join(' ');
              return (
                <Link
                  key={thumb.id}
                  href={`/${locale}/store/${encodeURIComponent(store.id)}/product/${encodeURIComponent(thumb.id)}`}
                  prefetch={true}
                  className="flex w-[80px] shrink-0 snap-start flex-col overflow-hidden rounded-xl bg-surface p-1.5 shadow-2xs transition active:scale-[0.97]"
                >
                  <div className="aspect-square w-full overflow-hidden rounded-lg bg-surface-subtle p-0.5">
                    <SmoothImage
                      src={resolveProductImage(thumb.imageUrl, 'thumbnail')}
                      fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
                      alt={thumb.name}
                      className="h-full w-full"
                      imageClassName="object-contain"
                    />
                  </div>
                  <p className="mt-1 truncate text-xs font-medium leading-[1.35] text-ink">
                    {shortName}
                  </p>
                  {typeof thumb.price === 'number' && thumb.price > 0 && (
                    <p className="text-xs font-bold leading-[1.35] text-brand tabular-nums dark:text-info">
                      {formatInr(thumb.price)}
                    </p>
                  )}
                </Link>
              );
            })}
          </HorizontalScrollArrows>
        </div>
      )}
    </article>
  );
}
