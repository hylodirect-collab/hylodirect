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

  const hyloRated = (store.reviewCount || 0) >= 3 && (store.averageRating || 0) > 0;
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
      <div className="relative h-[92px] w-full overflow-hidden sm:h-[104px]">
        {store.bannerUrl ? (
          <SmoothImage
            src={store.bannerUrl}
            alt=""
            fallbackSrc="/assets/placeholders/categories/default-category.svg"
            className="h-full w-full"
            imageClassName="object-cover object-center transition-opacity duration-200 group-hover:opacity-95 motion-reduce:transition-none"
          />
        ) : (
          <div
            className="flex h-full w-full items-center gap-3 px-3"
            style={{
              background: `linear-gradient(135deg, ${accent} 0%, #0F2359 72%, #1E3A8A 100%)`,
            }}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white">
              <Store className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-white/80">
                {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
              </span>
              <span className="block truncate text-sm font-extrabold text-white">{storeName}</span>
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-2">
          {offerPill ? (
            <span className="inline-flex min-w-0 max-w-[65%] items-center gap-1 rounded-full bg-[#F59E0B] px-2 py-0.5 text-[11px] font-extrabold text-[#14295F] shadow-sm">
              <BadgePercent className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{offerPill}</span>
            </span>
          ) : (
            <span aria-hidden="true" />
          )}

          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold shadow-sm ${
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
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-2 p-3">
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                title={storeName}
                className="line-clamp-1 break-words text-base font-extrabold leading-snug text-slate-950 group-hover:text-[#1E3A8A]"
              >
                {storeName}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-extrabold ${verticalMeta.accentBg} ${verticalMeta.accentText}`}
                >
                  {isKn ? verticalMeta.labelKn : verticalMeta.labelEn}
                </span>
                <span className="truncate text-[11px] font-medium text-slate-600">
                  {!avail.isOpen && avail.nextEventLabel
                    ? avail.nextEventLabel
                    : store.addressLine || cityName}
                </span>
              </div>
            </div>

            {hyloRated ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-1.5 py-1 text-[11px] font-extrabold tabular-nums text-white">
                {store.averageRating!.toFixed(1)}
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
              </span>
            ) : (
              <span className="shrink-0 pt-0.5 text-[11px] font-semibold text-slate-500">
                {isKn ? 'ಹೊಸದು' : 'New'}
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

          {/* Optional Popular Items Preview Chips (bounded cleanly without clipping) */}
          {popularChips.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {popularChips.map((chip) => (
                <span
                  key={chip.id}
                  className="inline-block max-w-full truncate rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700"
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

        <div className="flex min-h-11 items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-extrabold text-[#1E3A8A] transition group-hover:border-[#1E3A8A] group-hover:bg-[#1E3A8A] group-hover:text-[#F59E0B]">
          <span>{getStoreCtaLabel(verticalId, store.itemCount, isKn)}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </div>
      </div>
    </Link>
  );
}
