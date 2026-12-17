import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PRODUCT_PLACEHOLDER,
  resolveProductImage,
  type ProductImageVariant,
} from '@/lib/media/product-images';

interface ManifestRecord {
  slug: string;
  medium: string;
}

interface ProductImageManifest {
  items?: Record<string, ManifestRecord>;
}

let cachedManifest: ProductImageManifest | null = null;
let cachedMtime = 0;

function readManifest(): ProductImageManifest {
  const manifestPath = path.join(process.cwd(), 'public', 'assets', 'products', 'manifest.json');
  try {
    const stat = fs.statSync(manifestPath);
    if (cachedManifest && cachedMtime === stat.mtimeMs) {
      return cachedManifest;
    }
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ProductImageManifest;
    cachedManifest = parsed;
    cachedMtime = stat.mtimeMs;
    return parsed;
  } catch {
    return {};
  }
}

export function resolveServerProductImage(
  idOrMasterId?: string | null,
  existingUrl?: string | null,
  variant: ProductImageVariant = 'medium'
): string {
  const cleanExisting = (existingUrl || '').trim();
  if (cleanExisting && !cleanExisting.startsWith('http://')) {
    // Prefer local self-hosted manifest when available so external hotlinks never break.
    if (cleanExisting.startsWith('/assets/products/')) {
      return resolveProductImage(cleanExisting, variant);
    }
  }

  const key = (idOrMasterId || '').trim();
  if (key) {
    const manifest = readManifest();
    const match = manifest.items?.[key];
    if (match?.medium) {
      return resolveProductImage(match.medium, variant);
    }
  }

  if (cleanExisting) {
    return resolveProductImage(cleanExisting, variant);
  }

  return DEFAULT_PRODUCT_PLACEHOLDER;
}

export function resolveServerCategoryImage(categoryId: string, existingUrl?: string | null): string {
  const map: Record<string, string> = {
    'dairy-bakery': '/assets/illustrations/categories/dairy-bakery.svg',
    'dals-pulses': '/assets/illustrations/categories/dals-pulses.svg',
    'fresh-vegetables': '/assets/illustrations/categories/vegetables.svg',
    'groceries-kirana': '/assets/illustrations/categories/groceries.svg',
    'home-personal-care': '/assets/illustrations/categories/household.svg',
    'oils-ghee': '/assets/illustrations/categories/oils-ghee.svg',
    'pooja-daily-needs': '/assets/illustrations/categories/pooja-daily-needs.svg',
    'rice-atta-grains': '/assets/illustrations/categories/rice-atta-grains.svg',
    'sauces-pickles-instant': '/assets/illustrations/categories/sauces-pickles-instant.svg',
    'spices-masalas': '/assets/illustrations/categories/groceries.svg',
    'tea-coffee-snacks': '/assets/illustrations/categories/snacks.svg',
  };
  const clean = (existingUrl || '').trim();
  if (clean.startsWith('/assets/')) return clean;
  return map[categoryId] || clean || '/assets/placeholders/categories/default-category.svg';
}
