export interface DefaultCategorySeed {
  id: string;
  en: string;
  kn: string;
  iconKey: string;
  sortOrder: number;
  isActive: boolean;
  showOnHome: boolean;
  /** Existing Firestore category IDs that satisfy this entry without creating a duplicate. */
  mergeTargetIds?: readonly string[];
}

/**
 * Canonical expanded default categories for HyloDirect.
 * Safe for idempotent Firestore seeding: skips any entry whose `id` or
 * `mergeTargetIds` already exists (e.g., `pooja-daily-needs` satisfies `Flowers & Pooja`).
 */
export const EXPANDED_DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  // Fresh & Food
  {
    id: 'fruits',
    en: 'Fruits',
    kn: 'ಹಣ್ಣುಗಳು',
    iconKey: 'apple',
    sortOrder: 11,
    isActive: true,
    showOnHome: true,
  },
  {
    id: 'bakery-sweets',
    en: 'Bakery & Sweets',
    kn: 'ಬೇಕರಿ ಮತ್ತು ಸಿಹಿತಿಂಡಿಗಳು',
    iconKey: 'cake',
    sortOrder: 12,
    isActive: true,
    showOnHome: true,
  },
  {
    id: 'tiffin-snacks',
    en: 'Tiffin & Snacks',
    kn: 'ಟಿಫಿನ್ ಮತ್ತು ತಿಂಡಿಗಳು',
    iconKey: 'utensils',
    sortOrder: 13,
    isActive: true,
    showOnHome: true,
  },
  // Gifting & Lifestyle
  {
    id: 'gifts',
    en: 'Gifts',
    kn: 'ಉಡುಗೊರೆಗಳು',
    iconKey: 'gift',
    sortOrder: 14,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'stationery',
    en: 'Stationery',
    kn: 'ಸ್ಟೇಷನರಿ',
    iconKey: 'pen',
    sortOrder: 15,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'books',
    en: 'Books',
    kn: 'ಪುಸ್ತಕಗಳು',
    iconKey: 'book',
    sortOrder: 16,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'toys-games',
    en: 'Toys & Games',
    kn: 'ಆಟಿಕೆಗಳು ಮತ್ತು ಆಟಗಳು',
    iconKey: 'gamepad',
    sortOrder: 17,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'flowers-pooja',
    en: 'Flowers & Pooja',
    kn: 'ಹೂವು ಮತ್ತು ಪೂಜಾ ಸಾಮಗ್ರಿ',
    iconKey: 'flower',
    sortOrder: 18,
    isActive: true,
    showOnHome: false,
    mergeTargetIds: ['pooja-daily-needs', 'flowers-pooja'],
  },
  // Everyday Tech & Home
  {
    id: 'mobile-accessories',
    en: 'Mobile & Accessories',
    kn: 'ಮೊಬೈಲ್ ಮತ್ತು ಸಾಮಗ್ರಿಗಳು',
    iconKey: 'smartphone',
    sortOrder: 19,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'home-kitchen',
    en: 'Home & Kitchen',
    kn: 'ಮನೆ ಮತ್ತು ಅಡುಗೆಮನೆ',
    iconKey: 'home',
    sortOrder: 20,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'pet-care',
    en: 'Pet Care',
    kn: 'ಸಾಕುಪ್ರಾಣಿ ಆರೈಕೆ',
    iconKey: 'paw',
    sortOrder: 21,
    isActive: true,
    showOnHome: false,
  },
  {
    id: 'baby-care',
    en: 'Baby Care',
    kn: 'ಶಿಶು ಆರೈಕೆ',
    iconKey: 'baby',
    sortOrder: 22,
    isActive: true,
    showOnHome: false,
  },
];

/**
 * Resolves a default category seed's matching existing ID (or null if missing).
 */
export function findMatchingCategoryId(
  seed: DefaultCategorySeed,
  existingIds: ReadonlySet<string>
): string | null {
  if (existingIds.has(seed.id)) return seed.id;
  for (const alias of seed.mergeTargetIds || []) {
    if (existingIds.has(alias)) return alias;
  }
  return null;
}
