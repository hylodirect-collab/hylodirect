'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, Copy, Sparkles } from 'lucide-react';
import type { OfferPlacement, PublicOfferCard } from '@/types/promotional-offers';

interface PromotionalOffersCarouselProps {
  audience: 'customer' | 'store_owner';
  placement: OfferPlacement;
  locale?: 'en' | 'kn';
  pincode?: string;
  storeStatus?: string;
  className?: string;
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

export function PromotionalOffersCarousel({
  audience,
  placement,
  locale = 'en',
  pincode = '581205',
  storeStatus = '',
  className = '',
}: PromotionalOffersCarouselProps) {
  const [offers, setOffers] = useState<PublicOfferCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    const loadOffers = async () => {
      setLoading(true);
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

        const eligible = (data.offers || []).filter(isWithinDailyCap);
        setOffers(eligible);

        // Session-deduplicated impression for the first visible card
        if (eligible[0]) {
          recordSessionImpression(eligible[0], audience, placement);
        }
      } catch {
        if (!cancelled) setOffers([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadOffers();
    return () => {
      cancelled = true;
    };
  }, [audience, placement, locale, pincode, storeStatus]);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || offers.length <= 1) return;
    const cardWidth = el.clientWidth * 0.86;
    const idx = Math.min(offers.length - 1, Math.max(0, Math.round(el.scrollLeft / cardWidth)));
    if (idx !== activeIndex) {
      setActiveIndex(idx);
      const visibleOffer = offers[idx];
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

  const handleCardClick = (card: PublicOfferCard) => {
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

    if (card.ctaDestination.startsWith('http://') || card.ctaDestination.startsWith('https://')) {
      window.open(card.ctaDestination, '_blank', 'noopener,noreferrer');
    } else {
      router.push(card.ctaDestination);
    }
  };

  if (loading) {
    return (
      <div className={`w-full ${className}`}>
        <div className="h-36 w-full animate-pulse rounded-2xl bg-slate-200/70" />
      </div>
    );
  }

  if (offers.length === 0) return null;

  return (
    <section aria-label="Promotional offers" className={`w-full ${className}`}>
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {offers.map((card) => {
          const isAmberTheme =
            card.themeColor.toLowerCase() === '#f59e0b' ||
            card.themeColor.toLowerCase() === '#fbbf24';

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
              style={{ backgroundColor: card.themeColor || '#1E3A8A' }}
              className={`relative flex min-h-[144px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl p-4 shadow-sm transition active:scale-[0.99] ${
                offers.length > 1 ? 'w-[86%] sm:w-[420px]' : 'w-full'
              }`}
            >
              {/* Subtle Decorative Accent */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-10 -right-10 h-32 w-32 rounded-full bg-white/10"
              />

              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {card.badge && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${
                        isAmberTheme
                          ? 'bg-[#1E3A8A] text-white'
                          : 'bg-[#F59E0B] text-[#1E3A8A]'
                      }`}
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      {card.badge}
                    </span>
                  )}

                  <h3
                    className={`mt-2 line-clamp-2 text-base font-extrabold leading-tight sm:text-lg ${
                      isAmberTheme ? 'text-[#1E3A8A]' : 'text-white'
                    }`}
                  >
                    {card.title}
                  </h3>

                  {card.subtitle && (
                    <p
                      className={`mt-1 line-clamp-2 text-xs leading-snug ${
                        isAmberTheme ? 'text-slate-900/80' : 'text-blue-100'
                      }`}
                    >
                      {card.subtitle}
                    </p>
                  )}
                </div>

                {card.imageUrl && card.mediaType !== 'video_url' && (
                  <img
                    src={card.imageUrl}
                    alt={card.altText}
                    className="h-20 w-20 shrink-0 rounded-xl bg-white/15 object-cover shadow-xs sm:h-24 sm:w-24"
                  />
                )}
              </div>

              <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-2">
                {card.couponCode ? (
                  <button
                    type="button"
                    onClick={(e) => handleCopyCoupon(e, card)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border border-dashed px-2.5 py-1 text-[11px] font-extrabold tracking-wider transition ${
                      isAmberTheme
                        ? 'border-[#1E3A8A]/50 bg-white/60 text-[#1E3A8A]'
                        : 'border-white/50 bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    <span>{card.couponCode}</span>
                    {copiedId === card.campaignId ? (
                      <Check className="h-3 w-3 text-emerald-300" />
                    ) : (
                      <Copy className="h-3 w-3 opacity-80" />
                    )}
                  </button>
                ) : (
                  <span />
                )}

                <span
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold shadow-2xs ${
                    isAmberTheme
                      ? 'bg-[#1E3A8A] text-white'
                      : 'bg-[#F59E0B] text-[#1E3A8A]'
                  }`}
                >
                  {card.ctaLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Dots */}
      {offers.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5">
          {offers.map((o, idx) => (
            <span
              key={o.campaignId}
              className={`h-1.5 rounded-full transition-all ${
                idx === activeIndex ? 'w-5 bg-[#1E3A8A]' : 'w-1.5 bg-slate-300'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
