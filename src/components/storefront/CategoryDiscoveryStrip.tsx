'use client';

import { LayoutGrid } from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { HorizontalScrollArrows } from '@/components/common/HorizontalScrollArrows';
import type { CategoryConfig } from '@/types/admin';
import type { CatalogSearchItem } from '@/types/inventory';

interface Props {
  locale: 'en' | 'kn';
  title: string;
  subtitle?: string;
  categories: CategoryConfig[];
  items: CatalogSearchItem[];
  selectedCategory: string;
  featuredCategoryIds?: string[];
  onSelectCategory: (categoryId: string) => void;
}

export function CategoryDiscoveryStrip({
  locale,
  title,
  subtitle,
  categories,
  items,
  selectedCategory,
  featuredCategoryIds = [],
  onSelectCategory,
}: Props) {
  const isKn = locale === 'kn';

  if (categories.length === 0) return null;

  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.categoryId, (counts.get(item.categoryId) || 0) + 1);
  }

  const featuredSet = new Set(featuredCategoryIds);
  const orderedCategories = [...categories].sort((a, b) => {
    const aFeat = featuredSet.has(a.id) ? 0 : 1;
    const bFeat = featuredSet.has(b.id) ? 0 : 1;
    if (aFeat !== bFeat) return aFeat - bFeat;
    return (a.sortOrder ?? 99) - (b.sortOrder ?? 99);
  });

  return (
    <section aria-label={title} className="space-y-3 rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-lg">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {selectedCategory !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectCategory('')}
            className="text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
          >
            {isKn ? 'ಎಲ್ಲಾ ನೋಡಿ' : 'Show all'}
          </button>
        )}
      </div>

      <HorizontalScrollArrows
        locale={locale}
        size="sm"
        scrollClassName="flex gap-3 overflow-x-auto pb-1.5 sm:grid sm:grid-cols-6 sm:overflow-visible lg:grid-cols-8"
      >
        <button
          type="button"
          onClick={() => onSelectCategory('')}
          className="group flex w-[74px] shrink-0 flex-col items-center gap-1.5 text-center sm:w-auto"
        >
          <span
            className={`flex h-16 w-16 items-center justify-center rounded-2xl border transition sm:h-18 sm:w-18 ${
              selectedCategory === 'all'
                ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-[#F59E0B] shadow-sm ring-2 ring-[#1E3A8A]/20'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 group-hover:border-[#F59E0B]'
            }`}
          >
            <LayoutGrid className="h-6 w-6" />
          </span>
          <span
            className={`line-clamp-2 text-xs leading-tight ${
              selectedCategory === 'all' ? 'font-extrabold text-[#1E3A8A] dark:text-blue-300' : 'font-bold text-slate-700 dark:text-slate-300'
            }`}
          >
            {isKn ? 'ಎಲ್ಲಾ' : 'All Items'}
          </span>
        </button>

        {orderedCategories.map((cat) => {
          const active = selectedCategory === cat.id;
          const catName = (isKn ? cat.name?.kn : cat.name?.en) || cat.name?.en;
          const count = counts.get(cat.id) || 0;

          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(active ? '' : cat.id)}
              className="group flex w-[74px] shrink-0 flex-col items-center gap-1.5 text-center sm:w-auto"
            >
              <div
                className={`relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border bg-white dark:bg-slate-900 p-1.5 transition sm:h-18 sm:w-18 ${
                  active
                    ? 'border-[#1E3A8A] dark:border-blue-400 ring-2 ring-[#1E3A8A]/25 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 group-hover:border-[#F59E0B] group-hover:shadow-2xs'
                }`}
              >
                <HyloShimmerImage
                  src={cat.imageUrl}
                  fallbackSrc="/assets/placeholders/categories/default-category.svg"
                  alt={catName}
                  className="h-full w-full rounded-xl"
                  imgClassName="object-contain transition-transform duration-200 group-hover:scale-105"
                />
                {count > 0 && (
                  <span className="absolute right-1 bottom-1 z-10 rounded-md bg-slate-900/75 px-1 text-xs font-extrabold text-white tabular-nums">
                    {count}
                  </span>
                )}
              </div>
              <span
                className={`line-clamp-2 text-xs leading-tight ${
                  active ? 'font-extrabold text-[#1E3A8A] dark:text-blue-300' : 'font-semibold text-slate-700 dark:text-slate-300'
                }`}
              >
                {catName}
              </span>
            </button>
          );
        })}
      </HorizontalScrollArrows>
    </section>
  );
}
