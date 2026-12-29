import type {
  CtaDestinationType,
  OfferAudience,
  OfferPlacement,
  OfferType,
} from '@/types/promotional-offers';

export type CampaignTemplateId =
  | 'new_user_welcome'
  | 'weekend_flash_sale'
  | 'free_delivery_promo'
  | 'festival_special'
  | 'store_spotlight'
  | 'counter_pickup_bonus';

export interface CampaignTemplate {
  id: CampaignTemplateId;
  label: string;
  tagline: string;
  audience: OfferAudience;
  placements: OfferPlacement[];
  offerType: OfferType;
  themeColor: string;
  priority: number;
  durationDays: number;
  userSegment: 'all' | 'new' | 'existing';
  couponCode: string;
  discountType: 'flat' | 'percent' | 'free_delivery';
  discountValue: number;
  minOrderValue: number;
  newUserOnly: boolean;
  ctaDestinationType: CtaDestinationType;
  ctaDestinationValue: string;
  campaignName: string;
  titleEn: string;
  subtitleEn: string;
  badgeEn: string;
  ctaLabelEn: string;
  altText: string;
}

/**
 * Pure-static, multi-town-safe Smart Campaign templates (zero Firestore reads,
 * zero hardcoded town names or PIN codes). Kannada copy is auto-translated on save.
 */
export const CAMPAIGN_TEMPLATES: ReadonlyArray<CampaignTemplate> = [
  {
    id: 'new_user_welcome',
    label: 'New-User Welcome',
    tagline: 'Flat ₹50 OFF first local order',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    offerType: 'new_user_offer',
    themeColor: '#1E3A8A',
    priority: 95,
    durationDays: 14,
    userSegment: 'new',
    couponCode: 'WELCOME50',
    discountType: 'flat',
    discountValue: 50,
    minOrderValue: 199,
    newUserOnly: true,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/stores',
    campaignName: 'New-User ₹50 Welcome Offer',
    titleEn: 'Flat ₹50 OFF Your First Order',
    subtitleEn: 'Order from trusted shops in your town with direct store UPI',
    badgeEn: 'New-User Offer',
    ctaLabelEn: 'Browse Stores',
    altText: 'Flat 50 rupees off your first local order',
  },
  {
    id: 'weekend_flash_sale',
    label: 'Weekend Flash Sale',
    tagline: '15% OFF limited-time banner',
    audience: 'customer',
    placements: ['customer_landing_carousel', 'customer_search_banner'],
    offerType: 'discount',
    themeColor: '#F59E0B',
    priority: 92,
    durationDays: 3,
    userSegment: 'all',
    couponCode: 'WEEKEND15',
    discountType: 'percent',
    discountValue: 15,
    minOrderValue: 149,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/categories',
    campaignName: 'Weekend Flash Sale 15% OFF',
    titleEn: '15% OFF Weekend Flash Sale',
    subtitleEn: 'Limited-time savings across daily essentials in your town',
    badgeEn: 'Flash Deal',
    ctaLabelEn: 'Shop Now',
    altText: 'Weekend flash sale 15 percent off local essentials',
  },
  {
    id: 'free_delivery_promo',
    label: 'Free Delivery Promo',
    tagline: 'Zero delivery fee threshold',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    offerType: 'free_delivery',
    themeColor: '#10B981',
    priority: 88,
    durationDays: 10,
    userSegment: 'all',
    couponCode: 'FREEDEL',
    discountType: 'free_delivery',
    discountValue: 0,
    minOrderValue: 199,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/stores',
    campaignName: 'Free Local Delivery Promo',
    titleEn: 'Free Delivery on Orders ₹199+',
    subtitleEn: 'Same shop prices with doorstep drop from nearby stores',
    badgeEn: 'Free Delivery',
    ctaLabelEn: 'Order Now',
    altText: 'Free local delivery on orders above 199 rupees',
  },
  {
    id: 'festival_special',
    label: 'Festival / Seasonal Special',
    tagline: 'Festive town-wide highlight',
    audience: 'customer',
    placements: ['customer_landing_carousel', 'customer_search_banner'],
    offerType: 'category_offer',
    themeColor: '#7C3AED',
    priority: 98,
    durationDays: 7,
    userSegment: 'all',
    couponCode: 'FESTIVE100',
    discountType: 'flat',
    discountValue: 100,
    minOrderValue: 599,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/categories',
    campaignName: 'Festival Special ₹100 OFF',
    titleEn: 'Festival Special · ₹100 OFF',
    subtitleEn: 'Sweets, gifts, pooja items & staples from trusted local shops',
    badgeEn: 'Festival Special',
    ctaLabelEn: 'Explore Offers',
    altText: 'Festival special 100 rupees off across local shops',
  },
  {
    id: 'store_spotlight',
    label: 'Store Spotlight',
    tagline: 'Open Now — featured local shops',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    offerType: 'store_spotlight',
    themeColor: '#0F172A',
    priority: 85,
    durationDays: 10,
    userSegment: 'all',
    couponCode: '',
    discountType: 'flat',
    discountValue: 0,
    minOrderValue: 0,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/stores',
    campaignName: 'Open Now Local Store Spotlight',
    titleEn: 'Featured Local Shops Open Now',
    subtitleEn: 'Discover top-rated neighborhood stores ready for orders',
    badgeEn: 'Open Now',
    ctaLabelEn: 'Browse Stores',
    altText: 'Featured local shops open now in your town',
  },
  {
    id: 'counter_pickup_bonus',
    label: 'Counter Pickup Bonus',
    tagline: 'Self-pickup savings highlight',
    audience: 'customer',
    placements: ['customer_landing_carousel'],
    offerType: 'discount',
    themeColor: '#1E3A8A',
    priority: 84,
    durationDays: 14,
    userSegment: 'all',
    couponCode: 'PICKUP25',
    discountType: 'flat',
    discountValue: 25,
    minOrderValue: 149,
    newUserOnly: false,
    ctaDestinationType: 'route',
    ctaDestinationValue: '/stores',
    campaignName: 'Counter Pickup ₹25 Bonus',
    titleEn: '₹25 OFF on Counter Pickup',
    subtitleEn: 'Skip the queue — order ahead and pick up at your nearby shop',
    badgeEn: 'Pickup Bonus',
    ctaLabelEn: 'Shop Now',
    altText: '25 rupees off self-pickup orders from local shops',
  },
];
