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
 * to the requested variant size, or returns a safe local/remote fallback without broken empties.
 */
export function resolveProductImage(
  existingUrl?: string | null,
  variant: ProductImageVariant = 'medium'
): string {
  const clean = (existingUrl || '').trim();
  if (!clean) return DEFAULT_PRODUCT_PLACEHOLDER;

  const folder = VARIANT_FOLDER[variant];
  const localVariantMatch = clean.match(
    /^(\/assets\/products\/)(thumbnails|medium|detail)(\/[^?#]+)$/
  );
  if (localVariantMatch) {
    return `${localVariantMatch[1]}${folder}${localVariantMatch[3]}`;
  }

  return clean;
}
