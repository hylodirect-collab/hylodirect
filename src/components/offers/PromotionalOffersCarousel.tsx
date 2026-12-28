'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Clock, Copy, Sparkles } from 'lucide-react';
import { HyloCarouselBannerSkeleton, HyloShimmerImage } from '@/components/common/HyloSkeletons';
import type { OfferPlacement, PublicOfferCard } from '@/types/promotional-offers';

interface PromotionalOffersCarouselProps {
  audience: 'customer' | 'store_owner';
  placement: OfferPlacement;
  locale?: 'en' | 'kn';
  pincode?: string;
  storeStatus?: string;
  initialOffers?: PublicOfferCard[];
  ignoreDailyCap?: boolean;
  className?: string;
  onCtaNavigate?: (destination: string, card: PublicOfferCard) => boolean | void;
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function isWithinDailyCap(card: PublicOfferCard): boolean {
  if (!card.dailyImpressionCap || card.dailyImpressionCap <= 0) return true;
  if (typeof window === 'undefined') return true;
  try {
    const key = `hylo_offer_cap_${card.campaignId}_${getTodayKey()}`;
    const count = Number(window.localStorage.getItem(key) || '0');
    return count < card.dailyImpressionCap;
  } catch {
    return true;
  }
}

function recordSessionImpression(
  card: PublicOfferCard,
  audience: 'customer' | 'store_owner',
  placement: OfferPlacement
): void {
  if (typeof window === 'undefined') return;
  try {
    const sessionKey = `hylo_offer_seen_${card.campaignId}`;
    if (window.sessionStorage.getItem(sessionKey)) return;
    window.sessionStorage.setItem(sessionKey, '1');

    const capKey = `hylo_offer_cap_${card.campaignId}_${getTodayKey()}`;
    const prev = Number(window.localStorage.getItem(capKey) || '0');
    window.localStorage.setItem(capKey, String(prev + 1));

    fetch('/api/v1/offers/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerId: card.campaignId,
        event: 'impression',
        audience,
        placement,
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Ignore storage restrictions
  }
}

interface BannerVisualStyle {
  gradient: string;
  isLight: boolean;
}

function getBannerVisualStyle(themeColor: string, idx: number): BannerVisualStyle {
  const normalized = (themeColor || '').trim().toLowerCase();
  if (normalized === '#f59e0b' || normalized === '#fbbf24' || normalized === '#d97706') {
    return {
      gradient: 'linear-gradient(135deg, #F59E0B 0%, #FBBF24 52%, #FDE68A 100%)',
      isLight: true,
    };
  }
  if (normalized === '#10b981' || normalized === '#059669' || normalized === '#047857') {
    return {
      gradient: 'linear-gradient(135deg, #064E3B 0%, #059669 52%, #10B981 100%)',
      isLight: false,
    };
  }
  if (normalized && normalized !== '#1e3a8a') {
    return {
      gradient: `linear-gradient(135deg, ${themeColor} 0%, #1E3A8A 68%, #0F2359 100%)`,
      isLight: false,
    };
  }
  const presets: BannerVisualStyle[] = [
    {
      gradient: 'linear-gradient(135deg, #0F2359 0%, #1E3A8A 52%, #2563EB 100%)',
      isLight: false,
    },
    {
      gradient: 'linear-gradient(135deg, #1E1B4B 0%, #1E3A8A 54%, #0D9488 100%)',
      isLight: false,
    },
    {
      gradient: 'linear-gradient(135deg, #F59E0B 0%, #FBBF24 54%, #FDE68A 100%)',
      isLight: true,
    },
  ];
  return presets[idx % presets.length];
}

function formatOfferTiming(
  endDate: string,
  nowMs: number | null,
  isKn: boolean
): { label: string; isUrgent: boolean; expired: boolean } | null {
  if (!endDate) return null;
  const ts = Date.parse(endDate);
  if (Number.isNaN(ts)) return null;
  if (nowMs === null) {
    const formatted = new Date(ts).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
    });
    return {
      label: isKn ? `${formatted} ರವರೆಗೆ` : `Until ${formatted}`,
      isUrgent: false,
      expired: false,
    };
  }

  const diff = ts - nowMs;
  if (diff <= 0) {
    return { label: '', isUrgent: false, expired: true };
  }

  const seventyTwoHoursMs = 72 * 60 * 60 * 1000;
  if (diff <= seventyTwoHoursMs) {
    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;

    if (days >= 1) {
      return {
        label: isKn ? `${days}ದಿ ${hours}ಗಂ ಬಾಕಿ` : `${days}d ${hours}h left`,
        isUrgent: true,
        expired: false,
      };
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      label: isKn
        ? `${pad(hours)}:${pad(mins)}:${pad(secs)} ಬಾಕಿ`
        : `Ends in ${pad(hours)}:${pad(mins)}:${pad(secs)}`,
      isUrgent: true,
      expired: false,
    };
  }

  const formatted = new Date(ts).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
  return {
    label: isKn ? `${formatted} ರವರೆಗೆ` : `Valid till ${formatted}`,
    isUrgent: false,
    expired: false,
  };
}

export function PromotionalOffersCarousel({
  audience,
  placement,
  locale = 'en',
  pincode = '581205',
  storeStatus = '',
  initialOffers,
  ignoreDailyCap = false,
  className = '',
  onCtaNavigate,
}: PromotionalOffersCarouselProps) {
  const isKn = locale === 'kn';
  const hasInitial = Array.isArray(initialOffers) && initialOffers.length > 0;
  const [offers, setOffers] = useState<PublicOfferCard[]>(() => (hasInitial ? initialOffers : []));
  const [loading, setLoading] = useState(!hasInitial);
  const [activeIndex, setActiveIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ctaError, setCtaError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `hylo_offers_cache_${audience}_${placement}_${locale}_${pincode}_${storeStatus}`;

    if (hasInitial && initialOffers) {
      const eligible = ignoreDailyCap ? initialOffers : initialOffers.filter(isWithinDailyCap);
      try {
        window.sessionStorage.setItem(
          cacheKey,
          JSON.stringify({ savedAt: Date.now(), offers: initialOffers })
        );
      } catch {
        // ignore storage quota
      }
      queueMicrotask(() => {
        if (!cancelled) {
          setOffers(eligible);
          setLoading(false);
          setNowMs(Date.now());
          if (eligible[0]) recordSessionImpression(eligible[0], audience, placement);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const hydrateCache = () => {
      try {
        const raw = window.sessionStorage.getItem(cacheKey);
        if (!raw) return false;
        const parsed = JSON.parse(raw) as { savedAt: number; offers: PublicOfferCard[] };
        if (Date.now() - parsed.savedAt < 120_000 && Array.isArray(parsed.offers)) {
          const cachedEligible = ignoreDailyCap ? parsed.offers : parsed.offers.filter(isWithinDailyCap);
          setOffers(cachedEligible);
          setLoading(false);
          if (cachedEligible[0]) {
            recordSessionImpression(cachedEligible[0], audience, placement);
          }
          return true;
        }
      } catch {
        // ignore cache parse issues
      }
      return false;
    };

    const loadOffers = async () => {
      const hadCache = hydrateCache();
      if (!hadCache) setLoading(true);
      try {
        const params = new URLSearchParams({
          audience,
          placement,
          locale,
        });
        if (pincode) params.set('pincode', pincode);
        if (storeStatus) params.set('storeStatus', storeStatus);

        const res = await fetch(`/api/v1/offers/public?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { offers?: PublicOfferCard[] };
        if (cancelled) return;

        const rawOffers = data.offers || [];
        try {
          window.sessionStorage.setItem(
            cacheKey,
            JSON.stringify({ savedAt: Date.now(), offers: rawOffers })
          );
        } catch {
          // ignore storage quota
        }

        const eligible = ignoreDailyCap ? rawOffers : rawOffers.filter(isWithinDailyCap);
        setOffers(eligible);
        if (eligible[0]) {
          recordSessionImpression(eligible[0], audience, placement);
        }
      } catch {
        if (!cancelled && !hadCache) setOffers([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    queueMicrotask(() => {
      if (!cancelled) {
        setNowMs(Date.now());
        void loadOffers();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [audience, placement, locale, pincode, storeStatus, hasInitial, initialOffers, ignoreDailyCap]);

  useEffect(() => {
    const hasCountdownTarget = offers.some((o) => {
      const ts = Date.parse(o.endDate || '');
      return !Number.isNaN(ts) && ts > Date.now() && ts - Date.now() <= 72 * 60 * 60 * 1000;
    });
    if (!hasCountdownTarget) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [offers]);

  const activeOffers = offers.filter((card) => {
    const timing = formatOfferTiming(card.endDate, nowMs, isKn);
    return !timing?.expired;
  });

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || activeOffers.length <= 1) return;
    const cardWidth = el.clientWidth * 0.86;
    const idx = Math.min(activeOffers.length - 1, Math.max(0, Math.round(el.scrollLeft / cardWidth)));
    if (idx !== activeIndex) {
      setActiveIndex(idx);
      const visibleOffer = activeOffers[idx];
      if (visibleOffer) {
        recordSessionImpression(visibleOffer, audience, placement);
      }
    }
  };

  const handleCopyCoupon = (e: React.MouseEvent, card: PublicOfferCard) => {
    e.stopPropagation();
    if (!card.couponCode) return;
    navigator.clipboard?.writeText(card.couponCode).catch(() => undefined);
    setCopiedId(card.campaignId);
    setTimeout(() => setCopiedId((curr) => (curr === card.campaignId ? null : curr)), 1800);
  };

  const resolveCtaDestination = (rawDest: string): string => {
    const clean = (rawDest || '').trim();
    if (!clean) return `/${locale}`;
    if (clean.startsWith('http://') || clean.startsWith('https://')) return clean;
    const withSlash = clean.startsWith('/') ? clean : `/${clean}`;
    if (/^\/(en|kn)(\/|$)/.test(withSlash)) return withSlash;
    return `/${locale}${withSlash}`;
  };

  const handleCardClick = (card: PublicOfferCard) => {
    setCtaError(null);
    fetch('/api/v1/offers/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offerId: card.campaignId,
        event: 'click',
        audience,
        placement,
      }),
      keepalive: true,
    }).catch(() => undefined);

    const dest = resolveCtaDestination(card.ctaDestination);
    try {
      if (onCtaNavigate && onCtaNavigate(dest, card) === true) {
        return;
      }
      if (dest.startsWith('http://') || dest.startsWith('https://')) {
        const win = window.open(dest, '_blank', 'noopener,noreferrer');
        if (!win) {
          setCtaError(
            isKn
              ? 'ಪಾಪ್‌ಅಪ್ ಬ್ಲಾಕ್ ಆಗಿದೆ. ದಯವಿಟ್ಟು ಅನುಮತಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : 'Could not open link. Please allow popups and try again.'
          );
        }
      } else {
        router.push(dest);
      }
    } catch {
      setCtaError(
        isKn
          ? 'ಪುಟವನ್ನು ತೆರೆಯಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Unable to open destination right now. Please try again.'
      );
    }
  };

  if (loading) {
    return (
      <div className={`w-full ${className}`}>
        <HyloCarouselBannerSkeleton count={2} />
      </div>
    );
  }

  if (activeOffers.length === 0) return null;

  return (
    <section aria-label={isKn ? 'ಪ್ರಚಾರ ಆಫರ್‌ಗಳು' : 'Promotional offers'} className={`w-full ${className}`}>
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {activeOffers.map((card, idx) => {
          const { gradient, isLight } = getBannerVisualStyle(card.themeColor, idx);
          const timing = formatOfferTiming(card.endDate, nowMs, isKn);

          return (
            <div
              key={card.campaignId}
              role="button"
              tabIndex={0}
              onClick={() => handleCardClick(card)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleCardClick(card);
                }
              }}
              style={{ backgroundImage: gradient }}
              className={`hd-banner-ambient group relative flex min-h-[118px] shrink-0 snap-start cursor-pointer flex-col justify-between overflow-hidden rounded-2xl p-3 shadow-md ring-1 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.99] motion-reduce:transition-none sm:min-h-[132px] sm:p-3.5 ${
                isLight ? 'ring-amber-300/60' : 'ring-white/15'
              } ${activeOffers.length > 1 ? 'w-[86%] sm:w-[400px]' : 'w-full'}`}
            >
              {/* Ambient Floating Orbs & Soft Radial Highlight */}
              <div
                aria-hidden="true"
                className={`hd-banner-float pointer-events-none absolute -top-12 -right-10 h-36 w-36 rounded-full blur-[2px] ${
                  isLight ? 'bg-white/30' : 'bg-white/10'
                }`}
              />
              <div
                aria-hidden="true"
                className={`hd-banner-float-slow pointer-events-none absolute -bottom-10 left-12 h-24 w-24 rounded-full ${
                  isLight ? 'bg-[#1E3A8A]/10 dark:bg-blue-500/15' : 'bg-[#F59E0B]/15'
                }`}
              />
              {/* Periodic Subtle Sheen Sweep */}
              <div
                aria-hidden="true"
                className="hd-banner-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
              />

              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {card.badge && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold tracking-wide shadow-2xs ${
                          isLight
                            ? 'bg-[#1E3A8A] text-white'
                            : 'bg-[#F59E0B] text-[#1E3A8A]'
                        }`}
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        {card.badge}
                      </span>
                    )}
                    {timing && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold backdrop-blur-xs ${
                          timing.isUrgent
                            ? isLight
                              ? 'bg-rose-600 text-white'
                              : 'bg-white/20 text-amber-200 ring-1 ring-amber-300/40'
                            : isLight
                              ? 'bg-white/55 text-[#1E3A8A]'
                              : 'bg-white/12 text-blue-100'
                        }`}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {timing.label}
                      </span>
                    )}
                  </div>

                  <h3
                    className={`mt-1.5 line-clamp-2 text-sm font-extrabold leading-tight sm:text-base ${
                      isLight ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-white'
                    }`}
                  >
                    {card.title}
                  </h3>

                  {card.subtitle && (
                    <p
                      className={`mt-0.5 line-clamp-1 text-xs leading-snug ${
                        isLight ? 'text-slate-900/85' : 'text-blue-100/95'
                      }`}
                    >
                      {card.subtitle}
                    </p>
                  )}
                </div>

                {card.mediaType !== 'video_url' && Boolean(card.imageUrl?.trim()) && (
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/25 sm:h-16 sm:w-16">
                    <HyloShimmerImage
                      src={card.imageUrl}
                      alt={card.altText || card.title}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      className="h-full w-full"
                      imgClassName="object-cover"
                    />
                  </div>
                )}
              </div>

              <div className="relative z-10 mt-2 flex flex-wrap items-center justify-between gap-2">
                {card.couponCode ? (
                  <button
                    type="button"
                    onClick={(e) => handleCopyCoupon(e, card)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border border-dashed px-2.5 py-1.5 text-xs font-extrabold tracking-wider transition ${
                      isLight
                        ? 'border-[#1E3A8A]/50 bg-white/70 dark:bg-slate-900/70 text-[#1E3A8A] dark:text-blue-300 hover:bg-white dark:hover:bg-slate-800'
                        : 'border-white/50 bg-white/12 text-white hover:bg-white/20'
                    }`}
                  >
                    <span className="font-code-id">{card.couponCode}</span>
                    {copiedId === card.campaignId ? (
                      <Check className="h-3 w-3 text-emerald-300" />
                    ) : (
                      <Copy className="h-3 w-3 opacity-80" />
                    )}
                  </button>
                ) : (
                  <span />
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCardClick(card);
                  }}
                  className={`hd-hit-expand relative z-20 inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold shadow-sm transition active:scale-95 group-hover:translate-x-0.5 ${
                    isLight
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#F59E0B] text-[#14295F]'
                  }`}
                >
                  {card.ctaLabel}
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Dots */}
      {activeOffers.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5">
          {activeOffers.map((o, idx) => (
            <span
              key={o.campaignId}
              className={`h-1.5 w-5 origin-center rounded-full transition-[transform,opacity] duration-300 ${
                idx === activeIndex
                  ? 'scale-x-100 bg-[#1E3A8A] opacity-100'
                  : 'scale-x-[0.3] bg-slate-300 opacity-70'
              }`}
            />
          ))}
        </div>
      )}
      {ctaError && (
        <div role="alert" className="mt-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-bold text-rose-800 dark:text-rose-300">
          {ctaError}
        </div>
      )}
    </section>
  );
}
