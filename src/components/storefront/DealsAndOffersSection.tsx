'use client';

import { useState } from 'react';
import { CalendarClock, Check, Copy, Percent, Sparkles, Tag } from 'lucide-react';
import { GlowSection } from '@/components/common/GlowSystem';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import type { CatalogSearchItem } from '@/types/inventory';
import type { PublicOfferCard } from '@/types/promotional-offers';

interface Props {
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  title: string;
  subtitle?: string;
  offers: PublicOfferCard[];
  discountedItems: CatalogSearchItem[];
  onQuickPreview?: (item: CatalogSearchItem) => void;
}

function formatOfferValidity(endDate: string, isKn: boolean): string | null {
  const ts = Date.parse(endDate);
  if (Number.isNaN(ts)) return null;
  const formatted = new Date(ts).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
  return isKn ? `${formatted} ರವರೆಗೆ ಮಾನ್ಯ` : `Valid until ${formatted}`;
}

export function DealsAndOffersSection({
  locale,
  cityId,
  returnTo,
  title,
  subtitle,
  offers,
  discountedItems,
  onQuickPreview,
}: Props) {
  const isKn = locale === 'kn';
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const couponOffers = offers.filter((o) => o.couponCode || o.badge);
  if (couponOffers.length === 0 && discountedItems.length === 0) return null;

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode((curr) => (curr === code ? null : curr)), 1800);
  };

  return (
    <GlowSection
      variant="subtle"
      tone="amber"
      aria-label={title}
      className="relative space-y-4 overflow-hidden bg-gradient-to-br from-[#1E3A8A]/6 dark:from-blue-950/50 via-amber-50/75 dark:via-amber-950/35 to-emerald-50/55 dark:to-emerald-950/35 p-4 sm:p-5"
    >
      <div
        aria-hidden="true"
        className="hd-banner-float-slow pointer-events-none absolute -top-12 -right-10 h-32 w-32 rounded-full bg-[#F59E0B]/15 blur-xl"
      />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/20 px-2.5 py-0.5 text-xs font-extrabold text-[#14295F] dark:text-blue-200 uppercase">
            <Percent className="h-3 w-3" />
            {isKn ? 'ನೈಜ ಉಳಿತಾಯ' : 'Verified Savings'}
          </span>
          <h2 className="mt-1.5 text-lg font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-xl">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-slate-600 dark:text-slate-300">{subtitle}</p>}
        </div>
      </div>

      {couponOffers.length > 0 && (
        <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {couponOffers.map((offer) => {
            const validity = formatOfferValidity(offer.endDate, isKn);
            return (
              <div
                key={offer.campaignId}
                className="relative flex w-[260px] shrink-0 flex-col justify-between overflow-hidden rounded-2xl border border-blue-100/90 bg-gradient-to-br from-white dark:from-slate-900 via-blue-50/35 dark:via-blue-950/30 to-amber-50/50 dark:to-amber-950/35 p-3.5 shadow-2xs sm:w-[290px]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 dark:bg-blue-950/45 px-2 py-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                      <Sparkles className="h-2.5 w-2.5 text-[#F59E0B]" />
                      {offer.badge || (isKn ? 'ಆಫರ್' : 'Offer')}
                    </span>
                    {validity && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <CalendarClock className="h-3 w-3" />
                        {validity}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 line-clamp-1 text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {offer.title}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                    {offer.subtitle}
                  </p>
                </div>

                {offer.couponCode && (
                  <div className="mt-3 flex items-center justify-between rounded-xl border border-dashed border-[#1E3A8A]/30 dark:border-blue-700/60 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5">
                    <span className="font-code-id inline-flex items-center gap-1 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                      <Tag className="h-3 w-3 text-[#F59E0B]" />
                      {offer.couponCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyCode(offer.couponCode!)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#14295F]"
                    >
                      {copiedCode === offer.couponCode ? (
                        <>
                          <Check className="h-3 w-3 text-[#10B981]" />
                          {isKn ? 'ನಕಲಾಗಿದೆ' : 'Copied'}
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          {isKn ? 'ಕೋಡ್ ನಕಲಿಸಿ' : 'Copy'}
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {discountedItems.length > 0 && (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-4 [&::-webkit-scrollbar]:hidden">
          {discountedItems.map((item) => (
            <DiscoveryProductCard
              key={item.id}
              item={item}
              locale={locale}
              cityId={cityId}
              returnTo={returnTo}
              priorityBadge="best_value"
              onQuickPreview={onQuickPreview}
              layout="carousel"
            />
          ))}
        </div>
      )}
    </GlowSection>
  );
}
