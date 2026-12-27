export type ProductImageVariant = 'thumbnail' | 'medium' | 'detail';

const VARIANT_FOLDER: Record<ProductImageVariant, string> = {
  thumbnail: 'thumbnails',
  medium: 'medium',
  detail: 'detail',
};

export const DEFAULT_PRODUCT_PLACEHOLDER = '/assets/placeholders/products/default-product.svg';
export const DEFAULT_CATEGORY_PLACEHOLDER = '/assets/placeholders/categories/default-category.svg';

/**
 * Rewrites any self-hosted `/assets/products/{thumbnails|medium|detail}/<slug>.webp` URL
 * to the requested variant size, ensures `f_auto,q_auto` on Cloudinary URLs,
 * or returns a safe local/remote fallback without broken empties.
 */
export function resolveProductImage(
  existingUrl?: string | null,
  variant: ProductImageVariant = 'medium'
): string {
  const clean = (existingUrl || '').trim();
  if (!clean) return DEFAULT_PRODUCT_PLACEHOLDER;

  if (clean.includes('res.cloudinary.com') && clean.includes('/image/upload/')) {
    const marker = '/image/upload/';
    const idx = clean.indexOf(marker);
    const prefix = clean.slice(0, idx + marker.length);
    const rest = clean.slice(idx + marker.length);
    if (!rest.includes('f_auto') || !rest.includes('q_auto')) {
      return `${prefix}f_auto,q_auto/${rest}`;
    }
    return clean;
  }

  const folder = VARIANT_FOLDER[variant];
  const localVariantMatch = clean.match(
    /^(\/assets\/products\/)(thumbnails|medium|detail)(\/[^?#]+)$/
  );
  if (localVariantMatch) {
    return `${localVariantMatch[1]}${folder}${localVariantMatch[3]}`;
  }

  return clean;
}
