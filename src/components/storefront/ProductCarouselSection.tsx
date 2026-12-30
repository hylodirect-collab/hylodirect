'use client';

import type { ReactNode } from 'react';
import { DiscoveryProductCard } from '@/components/storefront/DiscoveryProductCard';
import { HorizontalScrollArrows } from '@/components/common/HorizontalScrollArrows';
import type { CatalogSearchItem } from '@/types/inventory';
import type { ProductDiscoveryBadge } from '@/types/merchandising';

interface Props {
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  items: CatalogSearchItem[];
  priorityBadge?: ProductDiscoveryBadge;
  onQuickPreview?: (item: CatalogSearchItem) => void;
  action?: ReactNode;
  displayMode?: 'carousel' | 'grid';
  hideStoreSelector?: boolean;
  hideStoreLabel?: boolean;
  compactGrid?: boolean;
  className?: string;
}

export function ProductCarouselSection({
  locale,
  cityId,
  returnTo,
  eyebrow,
  title,
  subtitle,
  icon,
  items,
  priorityBadge,
  onQuickPreview,
  action,
  displayMode = 'carousel',
  hideStoreSelector = false,
  hideStoreLabel = false,
  compactGrid = false,
  className = '',
}: Props) {
  if (items.length === 0) return null;

  return (
    <section aria-label={title} className={`space-y-2.5 ${className}`}>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          {eyebrow && <p className="hd-eyebrow">{eyebrow}</p>}
          <div className="flex items-center gap-1.5">
            {icon}
            <h2 className="truncate text-base font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-lg">
              {title}
            </h2>
          </div>
          {subtitle && <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {action}
      </div>

      {displayMode === 'grid' ? (
        <div
          className={
            compactGrid
              ? 'grid grid-cols-3 gap-x-2 gap-y-4 sm:gap-3 lg:grid-cols-4'
              : 'grid grid-cols-2 gap-x-3 gap-y-4 min-[390px]:grid-cols-3 sm:gap-4 lg:grid-cols-4'
          }
        >
          {items.map((item) => (
            <DiscoveryProductCard
              key={item.id}
              item={item}
              locale={locale}
              cityId={cityId}
              returnTo={returnTo}
              priorityBadge={priorityBadge}
              onQuickPreview={onQuickPreview}
              layout="grid"
              hideStoreSelector={hideStoreSelector}
              hideStoreLabel={hideStoreLabel}
              compactGrid={compactGrid}
            />
          ))}
        </div>
      ) : (
        <HorizontalScrollArrows
          locale={locale}
          scrollClassName="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1.5 sm:grid sm:grid-cols-3 sm:overflow-visible lg:grid-cols-4"
        >
          {items.map((item) => (
            <DiscoveryProductCard
              key={item.id}
              item={item}
              locale={locale}
              cityId={cityId}
              returnTo={returnTo}
              priorityBadge={priorityBadge}
              onQuickPreview={onQuickPreview}
              layout="carousel"
              hideStoreSelector={hideStoreSelector}
              hideStoreLabel={hideStoreLabel}
              compactGrid={compactGrid}
            />
          ))}
        </HorizontalScrollArrows>
      )}
    </section>
  );
}
