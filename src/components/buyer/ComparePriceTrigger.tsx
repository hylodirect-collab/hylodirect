'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { Scale } from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import {
  formatMarketplacesBadge,
  getEnabledPriceCompareMarketplaces,
} from '@/lib/priceCompare/marketplaces';

const LazyComparePriceDrawer = dynamic(
  () => import('./ComparePriceDrawer').then((mod) => mod.ComparePriceDrawer),
  { ssr: false }
);

export interface ComparePriceTriggerProps {
  itemId: string;
  productName: string;
  displayName?: string;
  comparisonQuery?: string;
  localPrice: number;
  localMrp?: number;
  unit?: string;
  storeName?: string;
  hidePriceComparison?: boolean;
  className?: string;
}

export function ComparePriceTrigger({
  itemId,
  productName,
  displayName,
  comparisonQuery,
  localPrice,
  localMrp,
  unit,
  storeName,
  hidePriceComparison = false,
  className = '',
}: ComparePriceTriggerProps) {
  const t = useTranslations('priceComparison');
  const { config } = usePublicConfig();
  const [hasRequestedOpen, setHasRequestedOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const enabledMarketplaces = getEnabledPriceCompareMarketplaces(config.priceCompareMarketplaces);

  if (hidePriceComparison || !itemId || enabledMarketplaces.length === 0) {
    return null;
  }

  const badgeLabel = formatMarketplacesBadge(enabledMarketplaces);

  const handleOpen = () => {
    setHasRequestedOpen(true);
    setDrawerOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={`flex w-full items-center justify-between gap-2 rounded-2xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-white dark:bg-slate-900 px-4 py-2.5 text-left shadow-2xs transition hover:border-[#F59E0B] hover:bg-amber-50/40 dark:hover:bg-amber-900/35 ${className}`}
      >
        <span className="inline-flex min-w-0 items-center gap-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 sm:text-sm">
          <Scale className="h-4 w-4 shrink-0 text-[#F59E0B]" />
          <span className="truncate">{t('triggerLabel')}</span>
        </span>
        <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
          {badgeLabel}
        </span>
      </button>

      {hasRequestedOpen && (
        <LazyComparePriceDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          itemId={itemId}
          productName={productName}
          displayName={displayName}
          comparisonQuery={comparisonQuery}
          localPrice={localPrice}
          localMrp={localMrp}
          unit={unit}
          storeName={storeName}
        />
      )}
    </>
  );
}
