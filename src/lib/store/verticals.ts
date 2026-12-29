import type { PublicStoreSummary } from '@/types/inventory';

export type StoreVerticalId =
  | 'all'
  | 'hotels_tiffins'
  | 'kirana_groceries'
  | 'dairy_bakery'
  | 'farm_fresh'
  | 'gifts_novelty'
  | 'pharmacy_health'
  | 'hardware_electricals'
  | 'electronics_accessories'
  | 'stationery_books'
  | 'home_general';

export interface StoreVerticalMeta {
  id: StoreVerticalId;
  labelEn: string;
  labelKn: string;
  subtitleEn: string;
  iconKey:
    | 'all'
    | 'utensils'
    | 'shopping_basket'
    | 'milk'
    | 'sprout'
    | 'gift'
    | 'heart_pulse'
    | 'wrench'
    | 'cpu'
    | 'book_open'
    | 'home';
  accentBg: string;
  accentText: string;
}

export const STORE_VERTICALS: StoreVerticalMeta[] = [
  {
    id: 'all',
    labelEn: 'All Stores',
    labelKn: 'ಎಲ್ಲಾ ಮಳಿಗೆಗಳು',
    subtitleEn: 'Everything local',
    iconKey: 'all',
    accentBg: 'bg-[#1E3A8A]/10',
    accentText: 'text-[#1E3A8A]',
  },
  {
    id: 'hotels_tiffins',
    labelEn: 'Hotels & Tiffins',
    labelKn: 'ಹೋಟೆಲ್ & ಟಿಫಿನ್',
    subtitleEn: 'Meals, snacks & tea',
    iconKey: 'utensils',
    accentBg: 'bg-orange-100',
    accentText: 'text-orange-700',
  },
  {
    id: 'kirana_groceries',
    labelEn: 'Kirana & Groceries',
    labelKn: 'ಕಿರಾಣಿ & ದಿನಸಿ',
    subtitleEn: 'Staples & provisions',
    iconKey: 'shopping_basket',
    accentBg: 'bg-blue-100',
    accentText: 'text-[#1E3A8A]',
  },
  {
    id: 'dairy_bakery',
    labelEn: 'Dairy & Bakery',
    labelKn: 'ಹಾಲು & ಬೇಕರಿ',
    subtitleEn: 'Milk, curd & bakes',
    iconKey: 'milk',
    accentBg: 'bg-amber-100',
    accentText: 'text-amber-800',
  },
  {
    id: 'farm_fresh',
    labelEn: 'Fruits & Produce',
    labelKn: 'ಹಣ್ಣು & ತರಕಾರಿ',
    subtitleEn: 'Fruits & veggies',
    iconKey: 'sprout',
    accentBg: 'bg-success-surface',
    accentText: 'text-success',
  },
  {
    id: 'gifts_novelty',
    labelEn: 'Gifts & Novelty',
    labelKn: 'ಉಡುಗೊರೆಗಳು',
    subtitleEn: 'Gifts & occasions',
    iconKey: 'gift',
    accentBg: 'bg-accent-surface',
    accentText: 'text-accent-ink',
  },
  {
    id: 'pharmacy_health',
    labelEn: 'Pharmacy & Health',
    labelKn: 'ಮೆಡಿಕಲ್ & ಆರೋಗ್ಯ',
    subtitleEn: 'Medicines & wellness',
    iconKey: 'heart_pulse',
    accentBg: 'bg-danger-surface',
    accentText: 'text-danger',
  },
  {
    id: 'hardware_electricals',
    labelEn: 'Hardware & Electricals',
    labelKn: 'ಹಾರ್ಡ್‌ವೇರ್ & ಎಲೆಕ್ಟ್ರಿಕಲ್',
    subtitleEn: 'Tools & plumbing',
    iconKey: 'wrench',
    accentBg: 'bg-surface-subtle',
    accentText: 'text-ink-secondary',
  },
  {
    id: 'electronics_accessories',
    labelEn: 'Electronics & Accessories',
    labelKn: 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್',
    subtitleEn: 'Cables, chargers & gadgets',
    iconKey: 'cpu',
    accentBg: 'bg-info-surface',
    accentText: 'text-brand',
  },
  {
    id: 'stationery_books',
    labelEn: 'Stationery & Books',
    labelKn: 'ಸ್ಟೇಷನರಿ & ಪುಸ್ತಕ',
    subtitleEn: 'School, office & print',
    iconKey: 'book_open',
    accentBg: 'bg-indigo-100',
    accentText: 'text-indigo-800',
  },
  {
    id: 'home_general',
    labelEn: 'Home & General',
    labelKn: 'ಗೃಹೋಪಯೋಗಿ & ಜನರಲ್',
    subtitleEn: 'Household & utility',
    iconKey: 'home',
    accentBg: 'bg-teal-100',
    accentText: 'text-teal-800',
  },
];

export function matchVerticalFromText(rawText: string): StoreVerticalId | null {
  const s = (rawText || '').trim().toLowerCase();
  if (!s) return null;
  const exact = STORE_VERTICALS.find((v) => v.id === s);
  if (exact) return exact.id;
  if (/hotel|tiffin|darshini|restaurant|cafe|tea|chai|snack|biryani|dosa|idli|food|dining|sweet|chaat/.test(s)) {
    return 'hotels_tiffins';
  }
  if (/dairy|milk|bakery|bake|cake|bread|paneer|curd|ghee|ice\s*cream/.test(s)) {
    return 'dairy_bakery';
  }
  if (/farm|fresh|fruit|veg|vegetable|produce|organic|greens|flower/.test(s)) {
    return 'farm_fresh';
  }
  if (/pharma|medical|medicine|chemist|health|wellness|clinic|ayurved/.test(s)) {
    return 'pharmacy_health';
  }
  if (/hardware|electric|plumb|paint|tool|cement|wire|pipe|lighting/.test(s)) {
    return 'hardware_electricals';
  }
  if (/stationery|book|print|xerox|paper|school|pen|office/.test(s)) {
    return 'stationery_books';
  }
  if (/kirana|grocer|provision|supermarket|mart|staple|rice|atta|dal|oil|spice/.test(s)) {
    return 'kirana_groceries';
  }
  if (/gift|novelty|flower|bouquet|toy|party|decor/.test(s)) {
    return 'gifts_novelty';
  }
  if (/electronic|mobile|charger|cable|earphone|gadget|accessor|laptop|computer/.test(s)) {
    return 'electronics_accessories';
  }
  if (/home|kitchen|general|pooja|utensil|utility|cleaning/.test(s)) {
    return 'home_general';
  }
  return null;
}

export function resolveStoreVertical(store: PublicStoreSummary): StoreVerticalId {
  const explicit = matchVerticalFromText(store.storeCategory || '');
  if (explicit) return explicit;

  const byName = matchVerticalFromText(`${store.name?.en || ''} ${store.name?.kn || ''}`);
  if (byName) return byName;

  for (const cid of store.topCategoryIds || []) {
    const byCat = matchVerticalFromText(cid);
    if (byCat) return byCat;
  }

  return 'kirana_groceries';
}

export function getVerticalMeta(id: StoreVerticalId): StoreVerticalMeta {
  return STORE_VERTICALS.find((v) => v.id === id) || STORE_VERTICALS[0];
}

const STORE_SECTION_HEADINGS: Record<StoreVerticalId, { en: string; kn: string }> = {
  all: { en: 'Store Catalogue', kn: 'ಅಂಗಡಿ ಉತ್ಪನ್ನ ಪಟ್ಟಿ' },
  hotels_tiffins: { en: 'Menu', kn: 'ಮೆನು' },
  kirana_groceries: { en: 'Catalogue', kn: 'ಕಿರಾಣಿ & ಉತ್ಪನ್ನ ಪಟ್ಟಿ' },
  dairy_bakery: { en: 'Fresh Bakes & Dairy', kn: 'ತಾಜಾ ಹಾಲು & ಬೇಕರಿ' },
  farm_fresh: { en: 'Fruits & Fresh Produce', kn: 'ತಾಜಾ ಹಣ್ಣು & ತರಕಾರಿ' },
  gifts_novelty: { en: 'Gifts & Occasions', kn: 'ಉಡುಗೊರೆಗಳು' },
  pharmacy_health: { en: 'Medicines & Wellness', kn: 'ಔಷಧಿ & ಆರೋಗ್ಯ' },
  hardware_electricals: { en: 'Hardware & Supplies', kn: 'ಹಾರ್ಡ್‌ವೇರ್ & ಸಾಮಗ್ರಿ' },
  electronics_accessories: { en: 'Electronics & Accessories', kn: 'ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್ & ಸಾಮಗ್ರಿ' },
  stationery_books: { en: 'Books & Stationery', kn: 'ಪುಸ್ತಕ & ಸ್ಟೇಷನರಿ' },
  home_general: { en: 'Products & Essentials', kn: 'ಗೃಹೋಪಯೋಗಿ ಉತ್ಪನ್ನಗಳು' },
};

/**
 * Resolves a context-aware catalogue section heading based on store vertical/category.
 * Falls back to "Store Catalogue" for uncategorized or legacy stores.
 */
export function getStoreCatalogueHeading(
  store: {
    storeCategory?: string;
    name?: { en?: string; kn?: string };
    topCategoryIds?: string[];
  },
  locale: 'en' | 'kn'
): string {
  const matched =
    matchVerticalFromText(store.storeCategory || '') ||
    matchVerticalFromText(`${store.name?.en || ''} ${store.name?.kn || ''}`) ||
    (store.topCategoryIds || [])
      .map((cid) => matchVerticalFromText(cid))
      .find((v): v is StoreVerticalId => Boolean(v)) ||
    'all';
  const entry = STORE_SECTION_HEADINGS[matched] || STORE_SECTION_HEADINGS.all;
  return locale === 'kn' ? entry.kn : entry.en;
}
