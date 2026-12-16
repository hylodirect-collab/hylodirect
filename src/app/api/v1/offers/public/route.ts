import { NextRequest, NextResponse } from 'next/server';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase/client';
import type {
  BilingualText,
  OfferAudience,
  OfferPlacement,
  PublicOfferCard,
} from '@/types/promotional-offers';

interface PublicOfferProjectionDoc {
  campaignId: string;
  audience: OfferAudience;
  placements: OfferPlacement[];
  status: 'scheduled' | 'live';
  priority: number;
  displayOrder: number;
  isFallback?: boolean;
  themeColor: string;
  copy: {
    title: BilingualText;
    subtitle: BilingualText;
    badge: BilingualText;
    ctaLabel: BilingualText;
  };
  cta: {
    destinationType: string;
    destinationValue: string;
  };
  media: {
    url: string;
    type: 'image' | 'gif' | 'video_url';
    altText: string;
  };
  couponCode?: string | null;
  pincodes?: string[];
  storeOwnerStatuses?: string[];
  dailyImpressionCap?: number | null;
  startAt: string;
  endAt: string;
}

function pickLocale(text: BilingualText | undefined, locale: 'en' | 'kn'): string {
  if (!text) return '';
  if (locale === 'kn' && text.kn && text.kn.trim().length > 0) {
    return text.kn;
  }
  return text.en || '';
}

function resolveDestination(
  cta: { destinationType: string; destinationValue: string },
  locale: 'en' | 'kn'
): string {
  const val = (cta?.destinationValue || '').trim();
  switch (cta?.destinationType) {
    case 'category':
      return `/${locale}?category=${encodeURIComponent(val)}`;
    case 'store':
      return `/${locale}/store/${encodeURIComponent(val)}`;
    case 'search':
      return `/${locale}?q=${encodeURIComponent(val)}`;
    case 'signup':
      return `/${locale}/login`;
    case 'external':
      return val || `/${locale}`;
    case 'route':
    default:
      if (!val) return `/${locale}`;
      if (val.startsWith('http://') || val.startsWith('https://')) return val;
      if (val.startsWith(`/${locale}`)) return val;
      return `/${locale}${val.startsWith('/') ? val : `/${val}`}`;
  }
}

function getDefaultFallbackCards(
  audience: 'customer' | 'store_owner',
  locale: 'en' | 'kn'
): PublicOfferCard[] {
  const endFallback = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

  if (audience === 'store_owner') {
    return [
      {
        campaignId: 'fallback-so-shiggaon',
        title:
          locale === 'kn'
            ? 'ಶಿಗ್ಗಾಂವ್ ಅಂಗಡಿಗಳನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ'
            : 'Grow Your Shiggaon Store Online',
        subtitle:
          locale === 'kn'
            ? 'ನೇರ UPI ಪಾವತಿ ಮತ್ತು ಶೂನ್ಯ ಕಮಿಷನ್ ಪೈಲಟ್ ಆಫರ್'
            : 'Direct UPI payouts & zero-commission pilot onboarding',
        badge: locale === 'kn' ? 'ಪಾರ್ಟ್ನರ್ ಆಫರ್' : 'Partner Offer',
        imageUrl: '',
        mediaType: 'image',
        altText: 'HyloDirect Store Owner Onboarding Offer',
        themeColor: '#1E3A8A',
        ctaLabel: locale === 'kn' ? 'ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ' : 'Register Store',
        ctaDestination: `/${locale}/vendor`,
        trackingId: 'trk_fallback_so',
        endDate: endFallback,
      },
    ];
  }

  return [
    {
      campaignId: 'fallback-cust-shiggaon',
      title:
        locale === 'kn'
          ? 'ಶಿಗ್ಗಾಂವ್ ಲೋಕಲ್ ಮಾರ್ಕೆಟ್ — ಮನೆ ಬಾಗಿಲಿಗೆ'
          : 'Shiggaon Local Market — Direct to Home',
      subtitle:
        locale === 'kn'
          ? 'ನಿಮ್ಮ ನಂಬಿಕೆಯ ಕಿರಾಣಿ ಅಂಗಡಿಗಳಿಂದ ತಾಜಾ ದಿನಸಿ ಆರ್ಡರ್ ಮಾಡಿ'
          : 'Order fresh groceries from trusted neighborhood stores',
      badge: locale === 'kn' ? 'ಲೋಕಲ್ ಡೀಲ್' : 'Local Market',
      imageUrl: '',
      mediaType: 'image',
      altText: 'HyloDirect Shiggaon Local Market Delivery',
      themeColor: '#1E3A8A',
      ctaLabel: locale === 'kn' ? 'ಈಗ ಖರೀದಿಸಿ' : 'Shop Now',
      ctaDestination: `/${locale}`,
      trackingId: 'trk_fallback_cust',
      endDate: endFallback,
    },
  ];
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const audienceParam = searchParams.get('audience') === 'store_owner' ? 'store_owner' : 'customer';
    const placementParam = (searchParams.get('placement') ||
      (audienceParam === 'store_owner'
        ? 'store_owner_landing_carousel'
        : 'customer_landing_carousel')) as OfferPlacement;
    const pincode = (searchParams.get('pincode') || '').trim();
    const storeStatus = (searchParams.get('storeStatus') || '').trim().toLowerCase();
    const locale: 'en' | 'kn' = searchParams.get('locale') === 'kn' ? 'kn' : 'en';

    const nowMs = Date.now();

    const [offersRes, configRes] = await Promise.allSettled([
      getDocs(collection(clientDb, 'public_promotional_offers')),
      getDoc(doc(clientDb, 'platform_settings', 'promo_carousel_config')),
    ]);

    const configData =
      configRes.status === 'fulfilled' && configRes.value.exists()
        ? configRes.value.data()
        : null;
    const maxCards =
      audienceParam === 'store_owner'
        ? Number(configData?.maxStoreOwnerCards || 5)
        : Number(configData?.maxCustomerCards || 6);

    const rawDocs: PublicOfferProjectionDoc[] =
      offersRes.status === 'fulfilled'
        ? offersRes.value.docs.map((d) => ({
            ...(d.data() as PublicOfferProjectionDoc),
            campaignId: d.id,
          }))
        : [];

    const matched: PublicOfferProjectionDoc[] = [];
    const fallbacks: PublicOfferProjectionDoc[] = [];

    for (const item of rawDocs) {
      if (item.status !== 'live' && item.status !== 'scheduled') continue;
      if (item.audience !== audienceParam && item.audience !== 'both') continue;
      if (Array.isArray(item.placements) && item.placements.length > 0) {
        if (!item.placements.includes(placementParam)) continue;
      }

      const startMs = Date.parse(item.startAt);
      const endMs = Date.parse(item.endAt);
      const inSchedule =
        (!Number.isNaN(startMs) ? nowMs >= startMs : true) &&
        (!Number.isNaN(endMs) ? nowMs <= endMs : true);

      if (!inSchedule) continue;

      if (pincode && Array.isArray(item.pincodes) && item.pincodes.length > 0) {
        if (!item.pincodes.includes(pincode)) continue;
      }

      if (
        audienceParam === 'store_owner' &&
        storeStatus &&
        Array.isArray(item.storeOwnerStatuses) &&
        item.storeOwnerStatuses.length > 0
      ) {
        if (!item.storeOwnerStatuses.includes(storeStatus)) continue;
      }

      if (item.isFallback) {
        fallbacks.push(item);
      } else {
        matched.push(item);
      }
    }

    const sortOffers = (list: PublicOfferProjectionDoc[]) =>
      list.sort((a, b) => {
        if ((b.priority ?? 0) !== (a.priority ?? 0)) {
          return (b.priority ?? 0) - (a.priority ?? 0);
        }
        return (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
      });

    const selected =
      matched.length > 0 ? sortOffers(matched).slice(0, maxCards) : sortOffers(fallbacks).slice(0, maxCards);

    const cards: PublicOfferCard[] =
      selected.length > 0
        ? selected.map((o) => ({
            campaignId: o.campaignId,
            title: pickLocale(o.copy?.title, locale),
            subtitle: pickLocale(o.copy?.subtitle, locale),
            badge: pickLocale(o.copy?.badge, locale),
            imageUrl: o.media?.url || '',
            mediaType: o.media?.type || 'image',
            altText: o.media?.altText || pickLocale(o.copy?.title, locale),
            themeColor: o.themeColor || '#1E3A8A',
            ctaLabel: pickLocale(o.copy?.ctaLabel, locale) || (locale === 'kn' ? 'ವೀಕ್ಷಿಸಿ' : 'Explore'),
            ctaDestination: resolveDestination(o.cta, locale),
            couponCode: o.couponCode || undefined,
            trackingId: `trk_${o.campaignId}`,
            endDate: o.endAt,
            dailyImpressionCap: o.dailyImpressionCap || undefined,
          }))
        : getDefaultFallbackCards(audienceParam, locale);

    return NextResponse.json(
      {
        audience: audienceParam,
        placement: placementParam,
        count: cards.length,
        offers: cards,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
        },
      }
    );
  } catch (error) {
    console.error('[offers/public] error:', error);
    return NextResponse.json(
      { audience: 'customer', placement: 'customer_landing_carousel', count: 0, offers: [] },
      { status: 200 }
    );
  }
}
