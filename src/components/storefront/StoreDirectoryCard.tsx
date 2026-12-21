'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BadgePercent,
  Clock,
  ShoppingBag,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { formatStandardUnit } from '@/lib/catalog/display-helpers';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { getVerticalMeta, resolveStoreVertical } from '@/lib/store/verticals';
import type { PublicStoreSummary } from '@/types/inventory';

function getStoreCtaLabel(
  verticalId: ReturnType<typeof resolveStoreVertical>,
  itemCount: number | undefined,
  isKn: boolean
): string {
  const countSuffix = itemCount ? ` (${itemCount})` : '';
  switch (verticalId) {
    case 'hotels_tiffins':
      return isKn ? `ಮೆನು ನೋಡಿ${countSuffix}` : `View Menu${countSuffix}`;
    case 'kirana_groceries':
    case 'dairy_bakery':
    case 'farm_fresh':
      return isKn ? `ಕ್ಯಾಟಲಾಗ್ ನೋಡಿ${countSuffix}` : `View Catalogue${countSuffix}`;
    case 'pharmacy_health':
      return isKn ? `ಔಷಧಿಗಳನ್ನು ನೋಡಿ${countSuffix}` : `View Medicines${countSuffix}`;
    case 'hardware_electricals':
      return isKn ? `ಸಾಮಗ್ರಿ ನೋಡಿ${countSuffix}` : `View Supplies${countSuffix}`;
    case 'stationery_books':
      return isKn ? `ಪುಸ್ತಕಗಳನ್ನು ನೋಡಿ${countSuffix}` : `View Books${countSuffix}`;
    default:
      return isKn ? `ಅಂಗಡಿ ನೋಡಿ${countSuffix}` : `View Store${countSuffix}`;
  }
}

interface StoreDirectoryCardProps {
  store: PublicStoreSummary;
  locale: 'en' | 'kn';
  cityName: string;
  activeBannerBadge?: string;
}

export function StoreDirectoryCard({
  store,
  locale,
  cityName,
  activeBannerBadge,
}: StoreDirectoryCardProps) {
  const isKn = locale === 'kn';
  const storeName = sanitizeCustomerDisplayLabel(
    (isKn ? store.name.kn : store.name.en) || store.name.en,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );
  const avail = evaluateStoreAvailability(store, locale);
  const verticalId = resolveStoreVertical(store);
  const verticalMeta = getVerticalMeta(verticalId);

  const showRating = (store.reviewCount || 0) >= 3 && (store.averageRating || 0) > 0;
  const offerPill =
    activeBannerBadge ||
    ((store.maxDiscountPercent || 0) > 0
      ? isKn
        ? `${store.maxDiscountPercent}% ವರೆಗೆ ರಿಯಾಯಿತಿ`
        : `Up to ${store.maxDiscountPercent}% OFF`
      : null);

  const accent = store.accentHex || '#1E3A8A';
  const popularChips = (store.popularItems || []).slice(0, 2);

  return (
    <Link
      href={`/${locale}/store/${encodeURIComponent(store.id)}`}
      prefetch
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xs transition hover:-translate-y-0.5 hover:border-[#1E3A8A]/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] motion-reduce:transition-none"
    >
      {/* Card Top: High-Aspect Cover / Banner + Logo Badge + Offer Pill + Open/Closed Status */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
        {store.bannerUrl ? (
          <SmoothImage
            src={store.bannerUrl}
            alt=""
            fallbackSrc="/assets/placeholders/categories/default-category.svg"
            className="h-full w-full"
            imageClassName="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
          />
        ) : (
          <div
            className="flex h-full w-full flex-col justify-end p-4"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, #0F2359 68%, #1E3A8A 100%)`,
            }}
          >
            <span className="text-xs font-bold uppercase tracking-wider text-white/75">
              {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
            </span>
            <p className="mt-0.5 line-clamp-1 text-lg font-extrabold text-white">{storeName}</p>
          </div>
        )}

        <div
          aria-hidden="true"
          className="hd-gradient-edge pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-slate-950/72 via-slate-950/45 to-transparent"
        />

        {/* Single Primary Offer Pill */}
        {offerPill && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-[#F59E0B] px-2.5 py-1 text-xs font-extrabold text-[#14295F] shadow-sm">
            <BadgePercent className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[11rem] truncate">{offerPill}</span>
          </span>
        )}

        {/* Open / Closed Status Badge */}
        <span
          className={`absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold shadow-sm ${
            avail.isOpen
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900/85 text-amber-200 ring-1 ring-white/20'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${avail.isOpen ? 'bg-emerald-200' : 'bg-amber-300'}`}
          />
          {avail.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
        </span>

        {/* Store Logo Badge */}
        <div className="absolute bottom-2.5 left-3 flex items-center gap-2">
          {store.logoUrl ? (
            <SmoothImage
              src={store.logoUrl}
              alt=""
              fallbackSrc="/assets/placeholders/categories/default-category.svg"
              className="h-11 w-11 shrink-0 rounded-xl border-2 border-white bg-white shadow-md"
              imageClassName="rounded-xl object-cover"
            />
          ) : (
            <div
              className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-white bg-white text-[#1E3A8A] shadow-md"
              style={store.accentHex ? { color: store.accentHex } : undefined}
            >
              <Store className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
        </div>
      </div>

      {/* Card Body: Store Identity First */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                title={storeName}
                className="line-clamp-2 break-words text-base font-extrabold leading-snug text-slate-950 group-hover:text-[#1E3A8A]"
              >
                {storeName}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-extrabold ${verticalMeta.accentBg} ${verticalMeta.accentText}`}
                >
                  {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
                </span>
                <span className="truncate text-xs font-medium text-slate-600">
                  {!avail.isOpen && avail.nextEventLabel
                    ? avail.nextEventLabel
                    : store.addressLine || cityName}
                </span>
              </div>
            </div>

            {showRating && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2 py-1 text-xs font-extrabold text-white tabular-nums">
                {store.averageRating!.toFixed(1)}
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
              </span>
            )}
          </div>

          {/* Secondary Fulfillment Metadata Row */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-700">
            <span className="inline-flex items-center gap-1">
              <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
              {isKn
                ? `~${store.pickupPrepMinutes ?? 15} ನಿ. ಪಿಕಪ್`
                : `~${store.pickupPrepMinutes ?? 15}m pickup`}
            </span>
            {store.minOrderValue > 0 && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                {isKn ? `₹${store.minOrderValue} ಕನಿಷ್ಠ` : `₹${store.minOrderValue} min`}
              </span>
            )}
            {store.hasOwnDelivery && (
              <span className="inline-flex items-center gap-1 text-[#1E3A8A]">
                <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {store.freeDeliveryMinCart > 0
                  ? isKn
                    ? `₹${store.freeDeliveryMinCart}+ ಉಚಿತ ಡೆಲಿವರಿ`
                    : `Free delivery ₹${store.freeDeliveryMinCart}+`
                  : store.deliveryFee === 0
                    ? isKn
                      ? 'ಉಚಿತ ಡೆಲಿವರಿ'
                      : 'Free delivery'
                    : isKn
                      ? `ಡೆಲಿವರಿ ₹${store.deliveryFee}`
                      : `Delivery ₹${store.deliveryFee}`}
              </span>
            )}
          </div>

          {/* Optional Popular Items Preview Chips (max 3) */}
          {popularChips.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {popularChips.map((chip) => (
                <span
                  key={chip.id}
                  className="shrink-0 rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-700"
                >
                  {sanitizeCustomerDisplayLabel(
                    (isKn ? chip.nameKn : chip.nameEn) || chip.nameEn,
                    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
                  )}
                  {chip.unit && ` (${formatStandardUnit(chip.unit)})`} · ₹{chip.sellingPrice}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-h-[44px] items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-extrabold text-[#1E3A8A] transition group-hover:border-[#1E3A8A] group-hover:bg-[#1E3A8A] group-hover:text-[#F59E0B]">
          <span>{getStoreCtaLabel(verticalId, store.itemCount, isKn)}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </div>
      </div>
    </Link>
  );
}
