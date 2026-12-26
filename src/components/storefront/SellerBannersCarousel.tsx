'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Sparkles, Tag } from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import type { SellerOfferBanner } from '@/types/phase4';

interface Props {
  banners: SellerOfferBanner[];
  locale: 'en' | 'kn';
  variant?: 'store_hero' | 'homepage_strip';
  accentHex?: string;
  accentForegroundHex?: string;
}

function buildBannerHref(banner: SellerOfferBanner, locale: 'en' | 'kn'): string {
  const storeBase = `/${locale}/store/${encodeURIComponent(banner.storeId)}`;
  if (!banner.destination || banner.destination.kind === 'store') {
    return storeBase;
  }
  if (banner.destination.kind === 'product' && banner.destination.targetId) {
    return `${storeBase}/product/${encodeURIComponent(banner.destination.targetId)}`;
  }
  if (banner.destination.kind === 'category' && banner.destination.targetId) {
    return `${storeBase}?category=${encodeURIComponent(banner.destination.targetId)}`;
  }
  if (banner.destination.kind === 'bundle' && banner.destination.targetId) {
    return `${storeBase}#combo-${encodeURIComponent(banner.destination.targetId)}`;
  }
  return storeBase;
}

export function SellerBannersCarousel({
  banners,
  locale,
  variant = 'store_hero',
  accentHex = '#1E3A8A',
  accentForegroundHex = '#FFFFFF',
}: Props) {
  const [index, setIndex] = useState(0);
  const trackedRef = useRef<Set<string>>(new Set());
  const activeIndex = banners.length > 0 ? index % banners.length : 0;
  const active = banners[activeIndex];

  useEffect(() => {
    if (!active?.id || trackedRef.current.has(active.id)) return;
    trackedRef.current.add(active.id);
    fetch('/api/v1/storefront/banners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bannerId: active.id, event: 'impression' }),
      keepalive: true,
    }).catch(() => undefined);
  }, [active?.id]);

  if (banners.length === 0) return null;

  const trackClick = (bannerId: string) => {
    fetch('/api/v1/storefront/banners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bannerId, event: 'click' }),
      keepalive: true,
    }).catch(() => undefined);
  };

  if (variant === 'homepage_strip') {
    return (
      <section aria-label="Local store highlights" className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#F59E0B]" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {locale === 'kn' ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ ವಿಶೇಷ ಕೊಡುಗೆಗಳು' : 'Local Store Spotlights'}
          </h2>
        </div>
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {banners.slice(0, 6).map((b) => (
            <Link
              key={b.id}
              href={buildBannerHref(b, locale)}
              onClick={() => trackClick(b.id)}
              className="group relative block w-[82%] max-w-[360px] shrink-0 snap-start overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-2xs sm:w-[340px]"
            >
              <HyloShimmerImage
                src={b.imageUrl}
                alt={b.title}
                className="h-[116px] w-full sm:h-[132px]"
                imgClassName="object-cover object-center transition-opacity duration-200 motion-reduce:transition-none group-hover:opacity-95"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent p-3.5 flex flex-col justify-end">
                <div className="flex flex-wrap items-center gap-1.5">
                  {b.badgeText && (
                    <span className="rounded-full bg-[#F59E0B] px-2 py-0.5 text-xs font-extrabold text-[#14295F]">
                      {b.badgeText}
                    </span>
                  )}
                  <span className="truncate text-xs font-bold text-slate-200">
                    {b.storeNameEn}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-extrabold text-white">{b.title}</p>
                <p className="line-clamp-1 text-xs text-slate-200">{b.offerCopy}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Store promotions" className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 shadow-sm">
      <Link
        href={buildBannerHref(active, locale)}
        onClick={() => trackClick(active.id)}
        className="group relative block"
      >
        <HyloShimmerImage
          src={active.imageUrl}
          alt={active.title}
          className="h-[120px] w-full sm:h-[148px]"
          imgClassName="object-cover object-center transition-opacity duration-200 motion-reduce:transition-none group-hover:opacity-95"
        />
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/92 via-slate-950/48 to-transparent p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            {active.badgeText && (
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold shadow-2xs"
                style={{ backgroundColor: accentHex, color: accentForegroundHex }}
              >
                <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                {active.badgeText}
              </span>
            )}
            {active.promoCode && (
              <span className="rounded-md bg-white/95 dark:bg-slate-900/95 px-2 py-0.5 font-mono text-xs font-extrabold text-slate-900 dark:text-slate-100">
                CODE: {active.promoCode}
              </span>
            )}
          </div>
          <h2 className="mt-1.5 text-base font-extrabold text-white sm:text-lg">{active.title}</h2>
          <p className="line-clamp-2 max-w-2xl text-xs text-slate-100 sm:text-sm">
            {active.offerCopy}
          </p>
        </div>
      </Link>

      {banners.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous offer banner"
            onClick={() => setIndex((i) => (i - 1 + banners.length) % banners.length)}
            className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-white/90 dark:bg-slate-900/90 p-1.5 text-slate-900 dark:text-slate-100 shadow-sm hover:bg-white dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Next offer banner"
            onClick={() => setIndex((i) => (i + 1) % banners.length)}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-white/90 dark:bg-slate-900/90 p-1.5 text-slate-900 dark:text-slate-100 shadow-sm hover:bg-white dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <div className="absolute right-3 bottom-3 flex gap-1">
            {banners.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                aria-label={`Banner ${idx + 1}`}
                onClick={() => setIndex(idx)}
                className={`h-1.5 w-5 origin-center rounded-full transition-[transform,opacity] ${
                  idx === activeIndex
                    ? 'scale-x-100 bg-[#F59E0B] opacity-100'
                    : 'scale-x-[0.3] bg-white/60 dark:bg-slate-900/60 opacity-70'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
