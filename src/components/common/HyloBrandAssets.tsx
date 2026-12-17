'use client';

import type { ImgHTMLAttributes } from 'react';

export type HyloAssetKind =
  | 'default-product'
  | 'default-category'
  | 'default-avatar'
  | 'empty-cart'
  | 'empty-wishlist'
  | 'empty-orders'
  | 'no-search-results'
  | 'no-notifications'
  | 'generic-error'
  | 'network-error'
  | 'page-not-found'
  | 'access-denied'
  | 'order-success';

const assetPaths: Record<HyloAssetKind, string> = {
  'default-product': '/assets/placeholders/products/default-product.svg',
  'default-category': '/assets/placeholders/categories/default-category.svg',
  'default-avatar': '/assets/placeholders/profiles/default-avatar.svg',
  'empty-cart': '/assets/illustrations/empty-states/empty-cart.svg',
  'empty-wishlist': '/assets/illustrations/empty-states/empty-wishlist.svg',
  'empty-orders': '/assets/illustrations/empty-states/empty-orders.svg',
  'no-search-results': '/assets/illustrations/empty-states/no-search-results.svg',
  'no-notifications': '/assets/illustrations/empty-states/no-notifications.svg',
  'generic-error': '/assets/illustrations/errors/generic-error.svg',
  'network-error': '/assets/illustrations/errors/network-error.svg',
  'page-not-found': '/assets/illustrations/errors/page-not-found.svg',
  'access-denied': '/assets/illustrations/errors/access-denied.svg',
  'order-success': '/assets/illustrations/success/order-success.svg',
};

export function HyloAsset({
  kind,
  alt,
  className = '',
  ...props
}: {
  kind: HyloAssetKind;
  alt: string;
  className?: string;
} & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'className'>) {
  return (
    <img
      src={assetPaths[kind]}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      {...props}
    />
  );
}
