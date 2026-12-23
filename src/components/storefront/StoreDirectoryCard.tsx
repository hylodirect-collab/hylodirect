'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BadgePercent,
  ShoppingBag,
  Star,
  Store,
  Truck,
} from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { formatInr } from '@/lib/format/currency';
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
      return isKn ? `ಮೆನು${countSuffix}` : `Menu${countSuffix}`;
    case 'kirana_groceries':
    case 'dairy_bakery':
    case 'farm_fresh':
      return isKn ? `ಕ್ಯಾಟಲಾಗ್${countSuffix}` : `Catalogue${countSuffix}`;
    case 'pharmacy_health':
      return isKn ? `ಔಷಧಿಗಳು${countSuffix}` : `Medicines${countSuffix}`;
    case 'hardware_electricals':
      return isKn ? `ಸಾಮಗ್ರಿ${countSuffix}` : `Supplies${countSuffix}`;
    case 'stationery_books':
      return isKn ? `ಪುಸ್ತಕಗಳು${countSuffix}` : `Books${countSuffix}`;
    default:
      return isKn ? `ಅಂಗಡಿ${countSuffix}` : `Shop${countSuffix}`;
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

  const hyloRated = (store.reviewCount || 0) >= 3 && (store.averageRating || 0) > 0;
  const offerPill =
    activeBannerBadge ||
    ((store.maxDiscountPercent || 0) > 0
      ? isKn
        ? `${store.maxDiscountPercent}% ರಿಯಾಯಿತಿ`
        : `Up to ${store.maxDiscountPercent}% OFF`
      : null);

  const accent = store.accentHex || '#1E3A8A';

  return (
    <Link
      href={`/${locale}/store/${encodeURIComponent(store.id)}`}
      prefetch
      className="group hd-elevation-card flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white transition hover:-translate-y-0.5 hover:border-[#1E3A8A]/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] motion-reduce:transition-none"
    >
      {/* Compact Zomato-style Cover Banner */}
      <div className="relative h-[78px] w-full overflow-hidden bg-slate-100 sm:h-[90px]">
        {store.bannerUrl ? (
          <>
            <SmoothImage
              src={store.bannerUrl}
              alt=""
              fallbackSrc="/assets/placeholders/categories/default-category.svg"
              className="h-full w-full"
              imageClassName="object-cover object-center transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none"
            />
            <div aria-hidden="true" className="hd-scrim-bottom pointer-events-none absolute inset-0 opacity-65" />
          </>
        ) : (
          <div
            className="flex h-full w-full items-center gap-2.5 px-3"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, #0F2359 75%, #1E3A8A 100%)`,
            }}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/20">
              <Store className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-white/80">
                {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
              </span>
              <span className="block truncate text-sm font-extrabold text-white">{storeName}</span>
            </span>
          </div>
        )}

        {/* Single Top Pill Row (Zero wrapping) */}
        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-2">
          {offerPill ? (
            <span className="inline-flex min-w-0 max-w-[66%] items-center gap-1 whitespace-nowrap rounded-full bg-[#F59E0B] px-2 py-0.5 text-[11px] font-extrabold text-[#14295F] shadow-sm">
              <BadgePercent className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{offerPill}</span>
            </span>
          ) : (
            <span aria-hidden="true" />
          )}

          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold shadow-sm ${
              avail.isOpen
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-900/90 text-amber-200 ring-1 ring-white/20'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${avail.isOpen ? 'bg-emerald-300' : 'bg-amber-300'}`}
            />
            {avail.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open') : isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
          </span>
        </div>
      </div>

      {/* Tight Store Identity + Metadata */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 sm:p-3">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3
              title={storeName}
              className="line-clamp-1 min-w-0 flex-1 text-sm font-extrabold leading-snug text-slate-950 group-hover:text-[#1E3A8A] sm:text-base"
            >
              {storeName}
            </h3>

            {hyloRated ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-md bg-emerald-700 px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums text-white">
                {store.averageRating!.toFixed(1)}
                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              </span>
            ) : (
              <span className="shrink-0 whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600">
                {isKn ? 'ಹೊಸದು' : 'New'}
              </span>
            )}
          </div>

          <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold">
            <span
              className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 font-extrabold ${verticalMeta.accentBg} ${verticalMeta.accentText}`}
            >
              {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
            </span>
            <span className="min-w-0 truncate text-slate-600">
              {!avail.isOpen && avail.nextEventLabel
                ? avail.nextEventLabel
                : store.addressLine || cityName}
            </span>
          </div>
        </div>

        {/* Clean Single Footer Row: Fulfillment ETA + CTA */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-bold text-slate-700">
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
              <ShoppingBag className="h-3 w-3 shrink-0 text-[#059669]" aria-hidden="true" />
              {isKn
                ? `~${store.pickupPrepMinutes ?? 15} ನಿ.`
                : `~${store.pickupPrepMinutes ?? 15}m`}
            </span>
            {store.hasOwnDelivery && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[#1E3A8A]">
                <Truck className="h-3 w-3 shrink-0" aria-hidden="true" />
                {store.freeDeliveryMinCart > 0
                  ? isKn
                    ? `ಉಚಿತ ${formatInr(store.freeDeliveryMinCart)}+`
                    : `Free ${formatInr(store.freeDeliveryMinCart)}+`
                  : store.deliveryFee === 0
                    ? isKn
                      ? 'ಉಚಿತ'
                      : 'Free'
                    : formatInr(store.deliveryFee)}
              </span>
            )}
            {store.minOrderValue > 0 && (
              <span className="shrink-0 whitespace-nowrap text-slate-500">
                {isKn ? `ಕನಿಷ್ಠ ${formatInr(store.minOrderValue)}` : `Min ${formatInr(store.minOrderValue)}`}
              </span>
            )}
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-extrabold text-[#1E3A8A] group-hover:translate-x-0.5 transition-transform">
            <span>{getStoreCtaLabel(verticalId, store.itemCount, isKn)}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
  );
}
