import type {
  CtaDestinationType,
  OfferAudience,
  OfferPlacement,
  OfferType,
  PromotionalOffer,
  StoreOwnerStatusTarget,
} from '@/types/promotional-offers';

export type CampaignGoalPresetId =
  | 'boost_new_signups'
  | 'clear_low_stock'
  | 'promote_open_now'
  | 'so_onboarding_drive'
  | 'festival_local_sale';

export type CampaignVerticalChoice = 'general' | 'hotels_tiffins' | 'kirana_groceries' | 'pharmacy_health';

export interface CampaignGoalPreset {
  id: CampaignGoalPresetId;
  label: string;
  tagline: string;
  audience: OfferAudience;
  placements: OfferPlacement[];
  offerType: OfferType;
  themeColor: string;
  priority: number;
  durationDays: number;
  userSegment: 'all' | 'new' | 'existing';
  pincodes: string;
  soStatuses: StoreOwnerStatusTarget[];
  couponCode: string;
  discountType: 'flat' | 'percent' | 'free_delivery';
  discountValue: number;
  minOrderValue: number;
  newUserOnly: boolean;
  ctaDestinationType: CtaDestinationType;
  ctaDestinationValue: string;
  campaignName: string;
  titleEn: string;
  titleKn: string;
  subtitleEn: string;
  subtitleKn: string;
  badgeEn: string;
  badgeKn: string;
  ctaLabelEn: string;
  ctaLabelKn: string;
  altText: string;
}

export const CAMPAIGN_GOAL_PRESETS: ReadonlyArray<CampaignGoalPreset> = [
  {
    id: 'boost_new_signups',
    label: 'Boost New Customer Signups',
    tagline: 'New Shiggaon 581205 shoppers · high priority onboarding hook',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    offerType: 'new_user_offer',
    themeColor: '#1E3A8A',
    priority: 95,
    durationDays: 14,
    userSegment: 'new',
    pincodes: '581205',
    soStatuses: [],
    couponCode: 'WELCOME50',
    discountType: 'flat',
    discountValue: 50,
    minOrderValue: 199,
    newUserOnly: true,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/stores',
    campaignName: 'Shiggaon New Customer ₹50 Welcome',
    titleEn: 'Flat ₹50 OFF Your 1st Local Order',
    titleKn: 'ನಿಮ್ಮ ಮೊದಲ ಸ್ಥಳೀಯ ಆರ್ಡರ್‌ಗೆ ₹50 ರಿಯಾಯಿತಿ',
    subtitleEn: 'Order from trusted Shiggaon shops · Pay via UPI after confirmation',
    subtitleKn: 'ಶಿಗ್ಗಾಂವ್ ವಿಶ್ವಾಸಾರ್ಹ ಅಂಗಡಿಗಳಿಂದ ಆರ್ಡರ್ ಮಾಡಿ',
    badgeEn: 'New User',
    badgeKn: 'ಹೊಸ ಬಳಕೆದಾರ',
    ctaLabelEn: 'Browse Stores',
    ctaLabelKn: 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ',
    altText: 'Flat 50 rupees off first order for new Shiggaon customers',
  },
  {
    id: 'clear_low_stock',
    label: 'Clear Low Stock & Flash Deals',
    tagline: 'Fast-moving markdown push on landing & search banners',
    audience: 'customer',
    placements: ['customer_landing_carousel', 'customer_search_banner'],
    offerType: 'discount',
    themeColor: '#F59E0B',
    priority: 90,
    durationDays: 5,
    userSegment: 'all',
    pincodes: '581205',
    soStatuses: [],
    couponCode: 'SAVE15',
    discountType: 'percent',
    discountValue: 15,
    minOrderValue: 149,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/categories',
    campaignName: 'Shiggaon Flash Stock Clearance 15% OFF',
    titleEn: 'Save Up to 15% on Fresh Stock Today',
    titleKn: 'ಇಂದಿನ ತಾಜಾ ದಾಸ್ತಾನಿನ ಮೇಲೆ 15% ವರೆಗೆ ಉಳಿಸಿ',
    subtitleEn: 'Limited daily quantities across neighbourhood stores',
    subtitleKn: 'ಸ್ಥಳೀಯ ಮಳಿಗೆಗಳಲ್ಲಿ ಸೀಮಿತ ದೈನಂದಿನ ದಾಸ್ತಾನು',
    badgeEn: 'Flash Deal',
    badgeKn: 'ಫ್ಲ್ಯಾಶ್ ಡೀಲ್',
    ctaLabelEn: 'View Catalogue',
    ctaLabelKn: 'ಕ್ಯಾಟಲಾಗ್ ನೋಡಿ',
    altText: '15 percent off limited stock deals across Shiggaon stores',
  },
  {
    id: 'promote_open_now',
    label: 'Promote Open Now Stores',
    tagline: 'Spotlights currently open local kitchens & daily shops',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    offerType: 'store_spotlight',
    themeColor: '#10B981',
    priority: 85,
    durationDays: 10,
    userSegment: 'all',
    pincodes: '581205',
    soStatuses: [],
    couponCode: 'OPENNOW',
    discountType: 'free_delivery',
    discountValue: 0,
    minOrderValue: 120,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/stores',
    campaignName: 'Open Now Storefront Spotlight',
    titleEn: 'Open Now · Fast Pickup & Local Delivery',
    titleKn: 'ಈಗ ತೆರೆದಿದೆ · ತ್ವರಿತ ಪಿಕಪ್ & ವಿತರಣೆ',
    subtitleEn: 'Live Shiggaon kitchens and kirana stores accepting orders now',
    subtitleKn: 'ಈಗ ಆರ್ಡರ್ ಸ್ವೀಕರಿಸುತ್ತಿರುವ ಶಿಗ್ಗಾಂವ್ ಅಂಗಡಿಗಳು',
    badgeEn: 'Open Now',
    badgeKn: 'ಈಗ ತೆರೆದಿದೆ',
    ctaLabelEn: 'View Menu',
    ctaLabelKn: 'ಮೆನು ನೋಡಿ',
    altText: 'Order from open stores in Shiggaon for quick pickup or delivery',
  },
  {
    id: 'so_onboarding_drive',
    label: 'Store Owner Onboarding Drive',
    tagline: 'Reaches unverified & new sellers in Partner Portal',
    audience: 'store_owner',
    placements: ['store_owner_landing_carousel', 'store_owner_dashboard_banner'],
    offerType: 'onboarding_incentive',
    themeColor: '#1E3A8A',
    priority: 92,
    durationDays: 21,
    userSegment: 'all',
    pincodes: '581205',
    soStatuses: ['unverified', 'new'],
    couponCode: '',
    discountType: 'flat',
    discountValue: 0,
    minOrderValue: 0,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/vendor/dashboard',
    campaignName: 'Shiggaon Seller Zero-Fee Onboarding Drive',
    titleEn: 'Complete Setup & Go Live in Shiggaon Today',
    titleKn: 'ಅಂಗಡಿ ಸೆಟಪ್ ಪೂರ್ಣಗೊಳಿಸಿ ಇಂದೇ ಲೈವ್ ಆಗಿ',
    subtitleEn: 'Zero commission on direct UPI orders · Add 10 items to unlock approval',
    subtitleKn: 'ನೇರ UPI ಆರ್ಡರ್‌ಗಳಿಗೆ ಶೂನ್ಯ ಕಮಿಷನ್',
    badgeEn: 'Partner Boost',
    badgeKn: 'ಪಾಲುದಾರ ಬೂಸ್ಟ್',
    ctaLabelEn: 'Finish Store Setup',
    ctaLabelKn: 'ಅಂಗಡಿ ಸೆಟಪ್ ಪೂರ್ಣಗೊಳಿಸಿ',
    altText: 'Store Owner onboarding drive for Shiggaon local merchants',
  },
  {
    id: 'festival_local_sale',
    label: 'Festival Local Sale',
    tagline: 'Town-wide celebration banner with high visibility',
    audience: 'customer',
    placements: ['customer_landing_carousel', 'customer_search_banner'],
    offerType: 'category_offer',
    themeColor: '#7C3AED',
    priority: 100,
    durationDays: 7,
    userSegment: 'all',
    pincodes: '581205',
    soStatuses: [],
    couponCode: 'UTSAV100',
    discountType: 'flat',
    discountValue: 100,
    minOrderValue: 599,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/',
    campaignName: 'Shiggaon Local Utsav ₹100 OFF',
    titleEn: 'Shiggaon Utsav · ₹100 OFF Festive Orders',
    titleKn: 'ಶಿಗ್ಗಾಂವ್ ಉತ್ಸವ · ₹100 ರಿಯಾಯಿತಿ',
    subtitleEn: 'Celebrate local shopping across sweets, staples & home essentials',
    subtitleKn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಲ್ಲಿ ಹಬ್ಬದ ಖರೀದಿಯ ಮೇಲೆ ವಿಶೇಷ ಕೊಡುಗೆ',
    badgeEn: 'Festival Offer',
    badgeKn: 'ಹಬ್ಬದ ಕೊಡುಗೆ',
    ctaLabelEn: 'View Catalogue',
    ctaLabelKn: 'ಕ್ಯಾಟಲಾಗ್ ನೋಡಿ',
    altText: 'Shiggaon festival local sale 100 rupees off banner',
  },
];

export function adaptCtaByVertical(
  vertical: CampaignVerticalChoice,
  locale: 'en' | 'kn' = 'en'
): string {
  const isKn = locale === 'kn';
  switch (vertical) {
    case 'hotels_tiffins':
      return isKn ? 'ಮೆನು ನೋಡಿ' : 'View Menu';
    case 'pharmacy_health':
      return isKn ? 'ಔಷಧಿಗಳನ್ನು ನೋಡಿ' : 'View Medicines';
    case 'kirana_groceries':
      return isKn ? 'ಕ್ಯಾಟಲಾಗ್ ನೋಡಿ' : 'View Catalogue';
    default:
      return isKn ? 'ಅಂಗಡಿ ನೋಡಿ' : 'Explore Offers';
  }
}

export interface CampaignGuardrailWarning {
  offerId: string;
  severity: 'error' | 'warning';
  code: 'EXPIRED' | 'EXHAUSTED' | 'OVERLAP' | 'DUPLICATE';
  message: string;
}

export function detectCampaignGuardrailWarnings(
  offers: PromotionalOffer[]
): Record<string, CampaignGuardrailWarning[]> {
  const map: Record<string, CampaignGuardrailWarning[]> = {};
  const nowMs = Date.now();
  const activeStatuses = new Set(['live', 'scheduled', 'pending_approval']);

  const pushWarning = (w: CampaignGuardrailWarning) => {
    if (!map[w.offerId]) map[w.offerId] = [];
    if (!map[w.offerId].some((x) => x.code === w.code)) {
      map[w.offerId].push(w);
    }
  };

  for (let i = 0; i < offers.length; i++) {
    const a = offers[i];
    if (a.status === 'archived') continue;

    const aStart = Date.parse(a.schedule?.startAt || '');
    const aEnd = Date.parse(a.schedule?.endAt || '');

    if ((a.status === 'live' || a.status === 'scheduled') && !Number.isNaN(aEnd) && aEnd < nowMs) {
      pushWarning({
        offerId: a.id,
        severity: 'error',
        code: 'EXPIRED',
        message: 'End date has passed while still marked active/scheduled.',
      });
    }

    const maxRed = Number(a.coupon?.maxRedemptions || 0);
    const usedRed = Number(a.coupon?.redemptionCount || 0);
    if (maxRed > 0 && usedRed >= maxRed && a.status === 'live') {
      pushWarning({
        offerId: a.id,
        severity: 'error',
        code: 'EXHAUSTED',
        message: `Redemption cap reached (${usedRed}/${maxRed}). Pause or raise cap.`,
      });
    }

    for (let j = i + 1; j < offers.length; j++) {
      const b = offers[j];
      if (b.status === 'archived') continue;

      const sameAudience = a.audience === b.audience || a.audience === 'both' || b.audience === 'both';
      const sharedPlacement = (a.placements || []).some((p) => (b.placements || []).includes(p));

      const bStart = Date.parse(b.schedule?.startAt || '');
      const bEnd = Date.parse(b.schedule?.endAt || '');
      const timesValid =
        !Number.isNaN(aStart) && !Number.isNaN(aEnd) && !Number.isNaN(bStart) && !Number.isNaN(bEnd);
      const overlaps = timesValid && aStart < bEnd && bStart < aEnd;

      const aCode = (a.coupon?.code || '').trim().toUpperCase();
      const bCode = (b.coupon?.code || '').trim().toUpperCase();
      const aTitle = (a.copy?.title?.en || a.campaignName || '').trim().toLowerCase();
      const bTitle = (b.copy?.title?.en || b.campaignName || '').trim().toLowerCase();

      if (
        ((aCode && bCode && aCode === bCode) || (aTitle && bTitle && aTitle === bTitle)) &&
        activeStatuses.has(a.status) &&
        activeStatuses.has(b.status)
      ) {
        const msg = aCode && aCode === bCode
          ? `Duplicate coupon code "${aCode}" with "${b.campaignName}".`
          : `Duplicate headline banner with "${b.campaignName}".`;
        const msgB = aCode && aCode === bCode
          ? `Duplicate coupon code "${aCode}" with "${a.campaignName}".`
          : `Duplicate headline banner with "${a.campaignName}".`;
        pushWarning({ offerId: a.id, severity: 'warning', code: 'DUPLICATE', message: msg });
        pushWarning({ offerId: b.id, severity: 'warning', code: 'DUPLICATE', message: msgB });
      } else if (
        sameAudience &&
        sharedPlacement &&
        overlaps &&
        activeStatuses.has(a.status) &&
        activeStatuses.has(b.status)
      ) {
        pushWarning({
          offerId: a.id,
          severity: 'warning',
          code: 'OVERLAP',
          message: `Schedule overlaps "${b.campaignName}" on the same placement.`,
        });
        pushWarning({
          offerId: b.id,
          severity: 'warning',
          code: 'OVERLAP',
          message: `Schedule overlaps "${a.campaignName}" on the same placement.`,
        });
      }
    }
  }

  return map;
}
