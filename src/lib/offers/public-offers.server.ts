import { unstable_cache } from 'next/cache';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS } from '@/lib/cache/firestore-cache.server';
import { evaluateOfferActiveWindow } from './coupon-active';
import type {
  BilingualText,
  OfferAudience,
  OfferPlacement,
  PublicCouponCard,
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
  targetCategoryIds?: string[];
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
      return `/${locale}/categories/${encodeURIComponent(val)}`;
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

export function getDefaultFallbackOfferCards(
  audience: 'customer' | 'store_owner',
  locale: 'en' | 'kn'
): PublicOfferCard[] {
  const endFallback = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

  if (audience === 'store_owner') {
    return [
      {
        campaignId: 'fallback-so-local',
        title:
          locale === 'kn'
            ? 'ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ'
            : 'Grow Your Local Store Online',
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
      campaignId: 'fallback-cust-local',
      title:
        locale === 'kn'
          ? 'ಸ್ಥಳೀಯ ಮಾರುಕಟ್ಟೆ — ಮನೆ ಬಾಗಿಲಿಗೆ'
          : 'Local Market — Direct to Home',
      subtitle:
        locale === 'kn'
          ? 'ನಿಮ್ಮ ನಂಬಿಕೆಯ ಕಿರಾಣಿ ಅಂಗಡಿಗಳಿಂದ ತಾಜಾ ದಿನಸಿ ಆರ್ಡರ್ ಮಾಡಿ'
          : 'Order fresh groceries from trusted neighborhood stores',
      badge: locale === 'kn' ? 'ಲೋಕಲ್ ಡೀಲ್' : 'Local Market',
      imageUrl: '',
      mediaType: 'image',
      altText: 'HyloDirect Local Market Delivery',
      themeColor: '#1E3A8A',
      ctaLabel: locale === 'kn' ? 'ಈಗ ಖರೀದಿಸಿ' : 'Shop Now',
      ctaDestination: `/${locale}/stores`,
      trackingId: 'trk_fallback_cust',
      endDate: endFallback,
    },
  ];
}

const getRawPublicOffersBundle = unstable_cache(
  async () => {
    const [offersRes, configRes] = await Promise.allSettled([
      adminDb.collection('public_promotional_offers').limit(50).get(),
      adminDb.collection('platform_settings').doc('promo_carousel_config').get(),
    ]);

    const configData =
      configRes.status === 'fulfilled' && configRes.value.exists
        ? configRes.value.data()
        : null;
    const rawDocs: PublicOfferProjectionDoc[] =
      offersRes.status === 'fulfilled'
        ? offersRes.value.docs.map((d) => ({
            ...(d.data() as PublicOfferProjectionDoc),
            campaignId: d.id,
          }))
        : [];

    return { configData, rawDocs };
  },
  ['hylo-cached-raw-public-offers-v1'],
  { tags: [CACHE_TAGS.CITY_CATALOG, 'public_offers'], revalidate: 900 }
);

export async function getCachedPublicOfferCards({
  audience = 'customer',
  placement = 'customer_landing_carousel',
  pincode = '',
  categoryId = '',
  storeStatus = '',
  locale = 'en',
}: {
  audience?: 'customer' | 'store_owner';
  placement?: OfferPlacement;
  pincode?: string;
  categoryId?: string;
  storeStatus?: string;
  locale?: 'en' | 'kn';
}): Promise<PublicOfferCard[]> {
  const { configData, rawDocs } = await getRawPublicOffersBundle();
  const maxCards =
    audience === 'store_owner'
      ? Number(configData?.maxStoreOwnerCards || 5)
      : Number(configData?.maxCustomerCards || 6);
  const nowMs = Date.now();
  const matched: PublicOfferProjectionDoc[] = [];
  const fallbacks: PublicOfferProjectionDoc[] = [];

  for (const item of rawDocs) {
    if (item.status !== 'live' && item.status !== 'scheduled') continue;
    if (item.audience !== audience && item.audience !== 'both') continue;
    if (Array.isArray(item.placements) && item.placements.length > 0) {
      if (!item.placements.includes(placement)) continue;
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
      categoryId &&
      Array.isArray(item.targetCategoryIds) &&
      item.targetCategoryIds.length > 0
    ) {
      if (!item.targetCategoryIds.includes(categoryId)) continue;
    }

    if (
      audience === 'store_owner' &&
      storeStatus &&
      Array.isArray(item.storeOwnerStatuses) &&
      item.storeOwnerStatuses.length > 0
    ) {
      if (!item.storeOwnerStatuses.includes(storeStatus)) continue;
    }

    if (item.isFallback) fallbacks.push(item);
    else matched.push(item);
  }

  const sortOffers = (list: PublicOfferProjectionDoc[]) =>
    list.sort((a, b) => {
      if ((b.priority ?? 0) !== (a.priority ?? 0)) {
        return (b.priority ?? 0) - (a.priority ?? 0);
      }
      return (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
    });

  const selected =
    matched.length > 0
      ? sortOffers(matched).slice(0, maxCards)
      : sortOffers(fallbacks).slice(0, maxCards);

  if (selected.length === 0) {
    return getDefaultFallbackOfferCards(audience, locale);
  }

  return selected.map((o) => ({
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
  }));
}

interface RawLiveCouponDoc {
  campaignId: string;
  audience?: OfferAudience;
  status?: string;
  priority?: number;
  displayOrder?: number;
  copy?: {
    title?: BilingualText;
    subtitle?: BilingualText;
    badge?: BilingualText;
    terms?: BilingualText;
  };
  coupon?: {
    code?: string;
    discountType?: 'flat' | 'percent' | 'free_delivery';
    discountValue?: number;
    minOrderValue?: number;
    newUserOnly?: boolean;
  };
  targeting?: {
    pincodes?: string[];
    restrictedToUid?: string;
  };
  schedule?: {
    startAt?: string;
    endAt?: string;
  };
}

const getCachedRawLiveCoupons = unstable_cache(
  async () => {
    const snap = await adminDb
      .collection('promotional_offers')
      .where('status', '==', 'live')
      .limit(30)
      .get();
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<RawLiveCouponDoc, 'campaignId'>),
      campaignId: d.id,
    }));
  },
  ['hylo-cached-raw-live-coupons-v1'],
  { tags: [CACHE_TAGS.CITY_CATALOG, 'public_offers'], revalidate: 300 }
);

export async function getCachedPublicCoupons({
  pincode = '',
  locale = 'en',
}: {
  pincode?: string;
  locale?: 'en' | 'kn';
}): Promise<PublicCouponCard[]> {
  const rawDocs = await getCachedRawLiveCoupons();
  const nowMs = Date.now();
  const cleanPincode = pincode.trim();

  return rawDocs
    .filter((doc) => {
      if (doc.audience && doc.audience !== 'customer' && doc.audience !== 'both') return false;
      // Never expose personal/UID-restricted referral coupons publicly
      if (doc.targeting?.restrictedToUid) return false;
      const code = (doc.coupon?.code || '').trim().toUpperCase();
      if (!code) return false;
      const windowCheck = evaluateOfferActiveWindow(doc, nowMs);
      if (!windowCheck.active) return false;
      const allowedPins = (doc.targeting?.pincodes || []).map((p) => p.trim()).filter(Boolean);
      if (cleanPincode && allowedPins.length > 0 && !allowedPins.includes(cleanPincode)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if ((b.priority ?? 0) !== (a.priority ?? 0)) return (b.priority ?? 0) - (a.priority ?? 0);
      return (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
    })
    .map((doc) => ({
      campaignId: doc.campaignId,
      code: (doc.coupon?.code || '').trim().toUpperCase(),
      title: pickLocale(doc.copy?.title, locale) || (doc.coupon?.code || '').trim().toUpperCase(),
      subtitle: pickLocale(doc.copy?.subtitle, locale),
      badge: pickLocale(doc.copy?.badge, locale),
      discountType: doc.coupon?.discountType || 'flat',
      discountValue: Math.max(0, Number(doc.coupon?.discountValue || 0)),
      minOrderValue: Math.max(0, Number(doc.coupon?.minOrderValue || 0)),
      newUserOnly: Boolean(doc.coupon?.newUserOnly),
      terms: pickLocale(doc.copy?.terms, locale),
      endAt: doc.schedule?.endAt || '',
    }));
}
