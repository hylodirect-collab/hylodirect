'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, Sparkles, Tag, Truck } from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { ShareProductButton } from '@/components/customer/ShareProductButton';
import { CartStepper } from '@/components/ui/glass-controls';
import {
  formatStandardUnit,
  getLowStockBadge,
  shouldShowUnitLabel,
} from '@/lib/catalog/display-helpers';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import type { StorefrontDisplayTemplate } from '@/lib/store/display-templates';
import type { StoreItem } from '@/types/inventory';

export interface MenuGroup {
  groupKey: string;
  variants: StoreItem[];
}

interface StoreTemplateCatalogueProps {
  template: StorefrontDisplayTemplate;
  catalogueViewMode?: 'grid' | 'list';
  locale: 'en' | 'kn';
  storeId: string;
  storeIsApproved: boolean;
  storePausedForDues: boolean;
  storeIsOpen: boolean;
  storeClosedLabel?: string;
  previewMode?: boolean;
  freeDeliveryMinCart: number;
  cartSubtotal: number;
  hasOwnDelivery: boolean;
  storeTagline?: string;
  storeStory?: string;
  themeAccent: string;
  themeAccentFg: string;
  softSurfaceHex: string;
  menuGroups: MenuGroup[];
  selectedVariantByGroup: Record<string, string>;
  onSelectVariant: (groupKey: string, itemId: string) => void;
  getItemQty: (storeItemId: string) => number;
  onUpdateQty: (item: StoreItem, delta: number) => void;
  returnPath: string;
}

function getDisplayItemName(item: StoreItem, isKn: boolean): string {
  return sanitizeCustomerDisplayLabel(
    (isKn ? item.name?.kn : item.name?.en) || item.name?.en,
    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
  );
}

export function StoreTemplateCatalogue({
  template,
  catalogueViewMode = 'grid',
  locale,
  storeId,
  storeIsApproved,
  storePausedForDues,
  storeIsOpen,
  storeClosedLabel,
  previewMode = false,
  freeDeliveryMinCart,
  cartSubtotal,
  hasOwnDelivery,
  storeTagline,
  storeStory,
  themeAccent,
  themeAccentFg,
  softSurfaceHex,
  menuGroups,
  selectedVariantByGroup,
  onSelectVariant,
  getItemQty,
  onUpdateQty,
  returnPath,
}: StoreTemplateCatalogueProps) {
  const isKn = locale === 'kn';
  const [activeRackIndex, setActiveRackIndex] = useState(0);

  const getActiveVariant = (g: MenuGroup) => {
    const selectedId = selectedVariantByGroup[g.groupKey];
    return g.variants.find((v) => v.id === selectedId) || g.variants[0];
  };

  const renderQtyAction = (item: StoreItem, fullWidth = true, labelOverride?: string) => {
    const qty = previewMode ? 0 : getItemQty(item.id);
    const stockOut =
      !item.isAvailable || (typeof item.stockQty === 'number' && item.stockQty <= 0);
    const canOrder = !previewMode && storeIsApproved && !storePausedForDues && storeIsOpen && !stockOut;
    const openingTime = storeClosedLabel?.match(/\d{1,2}:\d{2}/)?.[0];
    const closedLabel = previewMode
      ? isKn ? 'ಪೂರ್ವವೀಕ್ಷಣೆ' : 'Preview'
      : !storeIsOpen
        ? `${isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}${
            openingTime ? ` · ${isKn ? 'ತೆರೆಯುವುದು' : 'Opens'} ${openingTime}` : ''
          }`
        : stockOut
          ? isKn
            ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ'
            : 'Out of stock'
          : undefined;

    return (
      <CartStepper
        qty={qty}
        maxStock={item.stockQty}
        disabled={qty === 0 && !canOrder}
        accentColor={themeAccent}
        accentForeground={themeAccentFg}
        closedLabel={closedLabel}
        addLabel={labelOverride || (isKn ? 'ಚೀಲಕ್ಕೆ ಸೇರಿಸಿ' : 'Add to Bag')}
        inBagLabel={isKn ? 'ಚೀಲದಲ್ಲಿ' : 'in bag'}
        decreaseLabel={isKn ? 'ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ' : 'Decrease quantity'}
        increaseLabel={isKn ? 'ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ' : 'Increase quantity'}
        className={fullWidth ? 'w-full' : 'min-w-[96px]'}
        onAdd={() => onUpdateQty(item, 1)}
        onIncrement={() => onUpdateQty(item, 1)}
        onDecrement={() => onUpdateQty(item, -1)}
      />
    );
  };

  const renderVariantPills = (group: MenuGroup, activeItem: StoreItem, itemName: string) => {
    const formattedUnit = formatStandardUnit(activeItem.unit);
    const showUnit = group.variants.length <= 1 && shouldShowUnitLabel(itemName, formattedUnit);
    if (group.variants.length <= 1) {
      return showUnit ? (
        <span className="inline-block whitespace-nowrap rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
          {formattedUnit}
        </span>
      ) : null;
    }
    return (
      <div
        role="radiogroup"
        aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Choose variant'}
        className="flex min-w-0 flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {group.variants.map((v) => {
          const active = v.id === activeItem.id;
          const label = formatStandardUnit(
            (isKn ? v.variantLabel?.kn : v.variantLabel?.en) || v.unit
          );
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectVariant(group.groupKey, v.id)}
              className={`h-6 shrink-0 whitespace-nowrap rounded-md border px-2 text-[10px] font-extrabold transition ${
                active
                  ? 'shadow-2xs'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
              style={
                active
                  ? { backgroundColor: themeAccent, borderColor: themeAccent, color: themeAccentFg }
                  : undefined
              }
            >
              {label}
            </button>
          );
        })}
      </div>
    );
  };

  const renderCompactGridCard = (group: MenuGroup) => {
    const activeItem = getActiveVariant(group);
    const stockOut =
      !activeItem.isAvailable ||
      (typeof activeItem.stockQty === 'number' && activeItem.stockQty <= 0);
    const savingsInr = Math.max(0, activeItem.mrp - activeItem.sellingPrice);
    const discountPct =
      activeItem.mrp > activeItem.sellingPrice && activeItem.mrp > 0
        ? Math.round((savingsInr / activeItem.mrp) * 100)
        : 0;
    const itemName = getDisplayItemName(activeItem, isKn);
    const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);
    const qty = getItemQty(activeItem.id);

    return (
      <div
        key={group.groupKey}
        className={`hd-elevation-card flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 transition hover:border-slate-300 ${
          stockOut ? 'opacity-70' : ''
        }`}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80">
            <Link
              href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
              className="block h-full w-full"
            >
              <SmoothImage
                src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                fallbackSrc="/assets/placeholders/products/default-product.svg"
                alt={itemName || 'Product'}
                className="h-full w-full"
                imageClassName="object-contain p-1.5"
              />
            </Link>
            <div className="absolute top-1.5 right-1.5 z-10 flex flex-col gap-1">
              <WishlistButton
                itemId={activeItem.id}
                locale={locale}
                className="h-7 w-7 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
              />
              <ShareProductButton
                productPath={`/${locale}/store/${encodeURIComponent(storeId)}/product/${encodeURIComponent(activeItem.id)}`}
                productName={itemName}
                unit={activeItem.unit}
                price={activeItem.sellingPrice}
                locale={locale}
                className="h-7 w-7 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
              />
            </div>
            {/* Single badge rule: discount pill OR low-stock (<10) */}
            {discountPct > 0 ? (
              <span className="pointer-events-none absolute left-1.5 top-1.5 whitespace-nowrap rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10px] font-extrabold leading-tight text-white shadow-2xs">
                {discountPct}% {isKn ? 'ರಿಯಾಯಿತಿ' : 'OFF'}
              </span>
            ) : stockBadge && stockBadge.tone !== 'out' ? (
              <span
                className={`pointer-events-none absolute left-1.5 top-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-extrabold leading-tight tabular-nums shadow-2xs ${
                  stockBadge.tone === 'critical'
                    ? 'bg-rose-600 text-white'
                    : 'bg-amber-500 text-[#14295F]'
                }`}
              >
                {stockBadge.text}
              </span>
            ) : null}
          </div>

          <div className="min-w-0 space-y-1">
            <Link
              href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
              className="line-clamp-2 min-h-[2rem] text-xs font-extrabold leading-snug text-slate-950 dark:text-slate-50 hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline"
            >
              {itemName}
            </Link>
            <div className="flex flex-wrap items-center gap-1">
              {group.variants.length > 1
                ? renderVariantPills(group, activeItem, itemName)
                : (
                    <span className="whitespace-nowrap rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {formatStandardUnit(activeItem.unit)}
                    </span>
                  )}
            </div>
          </div>
        </div>

        {/* Single-row Price + Compact Add / Stepper (Blinkit/Zepto density) */}
        <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-1.5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1 gap-y-0">
            <span className="hd-accent-text whitespace-nowrap text-sm font-extrabold tabular-nums">
              ₹{activeItem.sellingPrice}
            </span>
            {activeItem.mrp > activeItem.sellingPrice && qty === 0 && (
              <span className="whitespace-nowrap text-[11px] text-slate-400 line-through tabular-nums">
                ₹{activeItem.mrp}
              </span>
            )}
          </div>
          <div className={qty > 0 ? 'w-[86px] shrink-0' : 'shrink-0'}>
            {renderQtyAction(activeItem, qty > 0, isKn ? 'ಸೇರಿಸಿ' : 'Add')}
          </div>
        </div>
      </div>
    );
  };

  /* 1. BAZAAR GRID (or Combo Shelf grid body) */
  if (
    (template === 'bazaar_grid' || template === 'combo_shelf') &&
    catalogueViewMode === 'grid'
  ) {
    const remainingForFree =
      hasOwnDelivery && freeDeliveryMinCart > 0
        ? Math.max(0, freeDeliveryMinCart - cartSubtotal)
        : 0;

    return (
      <div className="space-y-3">
        {template === 'combo_shelf' && hasOwnDelivery && freeDeliveryMinCart > 0 && (
          <div
            className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/55 px-3.5 py-2.5 text-xs font-bold text-emerald-950 dark:text-emerald-200"
            role="status"
          >
            <span className="inline-flex items-center gap-1.5">
              <Truck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
              {remainingForFree > 0
                ? isKn
                  ? `ಉಚಿತ ವಿತರಣೆಗೆ ₹${remainingForFree} ಮಾತ್ರ ಬಾಕಿ`
                  : `Add ₹${remainingForFree} more for free store delivery`
                : isKn
                  ? 'ಉಚಿತ ಅಂಗಡಿ ವಿತರಣೆ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ!'
                  : 'Free store delivery unlocked!'}
            </span>
            <span className="shrink-0 rounded-full bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums">
              ₹{Math.min(cartSubtotal, freeDeliveryMinCart)}/{freeDeliveryMinCart}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
          {menuGroups.map(renderCompactGridCard)}
        </div>
      </div>
    );
  }

  /* 2. RACK SPOTLIGHT */
  if (template === 'rack_spotlight') {
    const safeIdx = Math.min(activeRackIndex, Math.max(0, menuGroups.length - 1));
    const stageGroup = menuGroups[safeIdx];
    const stageItem = stageGroup ? getActiveVariant(stageGroup) : null;
    const stageName = stageItem ? getDisplayItemName(stageItem, isKn) : '';
    const stageOut =
      stageItem &&
      (!stageItem.isAvailable ||
        (typeof stageItem.stockQty === 'number' && stageItem.stockQty <= 0));
    const stageStockBadge = stageItem
      ? getLowStockBadge(stageItem.stockQty, !stageOut, locale)
      : null;

    return (
      <div className="space-y-4">
        {stageGroup && stageItem && (
          <div className="overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-2 text-xs font-extrabold text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1 text-[#1E3A8A] dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                {isKn ? 'ಸ್ಪಾಟ್‌ಲೈಟ್ ರ್ಯಾಕ್' : 'Rack Spotlight'}
              </span>
              <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 tabular-nums text-slate-800 dark:text-slate-200">
                {String(safeIdx + 1).padStart(2, '0')} / {String(menuGroups.length).padStart(2, '0')}
              </span>
            </div>

            <div className="grid gap-3 p-4 sm:grid-cols-[140px_1fr] sm:items-center">
              <Link
                href={`/${locale}/store/${storeId}/product/${stageItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                className="relative mx-auto aspect-square w-36 overflow-hidden rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
              >
                <SmoothImage
                  src={stageItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                  fallbackSrc="/assets/placeholders/products/default-product.svg"
                  alt={stageName || 'Product'}
                  className="h-full w-full"
                  imageClassName="object-contain p-2"
                />
              </Link>

              <div className="min-w-0 space-y-2">
                <Link
                  href={`/${locale}/store/${storeId}/product/${stageItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                  className="line-clamp-2 text-base font-extrabold text-slate-950 dark:text-slate-50 hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline"
                >
                  {stageName}
                </Link>
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderVariantPills(stageGroup, stageItem, stageName)}
                  {stageStockBadge && stageStockBadge.tone !== 'out' && (
                    <span className="rounded bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                      {stageStockBadge.text}
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="hd-accent-text text-lg font-extrabold tabular-nums">
                    ₹{stageItem.sellingPrice}
                  </span>
                  {stageItem.mrp > stageItem.sellingPrice && (
                    <span className="text-xs text-slate-400 line-through tabular-nums">
                      ₹{stageItem.mrp}
                    </span>
                  )}
                </div>
                {renderQtyAction(stageItem, true, isKn ? 'ಬ್ಯಾಗ್‌ಗೆ ಸೇರಿಸಿ' : 'Add to Bag')}
              </div>
            </div>

            {/* Horizontal Scroll-Snap Rack Selector */}
            <div className="flex gap-2 overflow-x-auto border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2.5 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {menuGroups.map((g, idx) => {
                const it = getActiveVariant(g);
                const selected = idx === safeIdx;
                const nm = getDisplayItemName(it, isKn);
                return (
                  <button
                    key={g.groupKey}
                    type="button"
                    onClick={() => setActiveRackIndex(idx)}
                    className={`flex min-h-[44px] w-36 shrink-0 snap-start items-center gap-2 rounded-xl border p-1.5 text-left transition ${
                      selected
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 shadow-xs ring-2 ring-[#1E3A8A]/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 hover:bg-white dark:hover:bg-slate-800'
                    }`}
                  >
                    <SmoothImage
                      src={it.imageUrl || '/assets/placeholders/products/default-product.svg'}
                      alt=""
                      fallbackSrc="/assets/placeholders/products/default-product.svg"
                      className="h-9 w-9 shrink-0 rounded-lg bg-slate-50 dark:bg-slate-800/80"
                      imageClassName="rounded-lg object-contain"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">{nm}</p>
                      <p className="hd-accent-text text-xs font-extrabold">
                        ₹{it.sellingPrice}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Subtle Reduced-Motion-Safe Trust Ticker */}
            <div className="flex items-center justify-center gap-3 border-t border-slate-100 dark:border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-bold text-amber-200">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {isKn ? 'ಪರಿಶೀಲಿತ ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Verified Local Stock'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isKn ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ UPI ಪಾವತಿ' : 'Pay UPI After Store Accepts'}</span>
            </div>
          </div>
        )}

        {menuGroups.length > 0 &&
          (catalogueViewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {menuGroups.map(renderCompactGridCard)}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              {menuGroups.map((group) => {
                const activeItem = getActiveVariant(group);
                const itemName =
                  getDisplayItemName(activeItem, isKn);
                return (
                  <div key={group.groupKey} className="flex items-center justify-between gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                        className="line-clamp-1 text-sm font-extrabold text-slate-950 dark:text-slate-50 hover:underline"
                      >
                        {itemName}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-700 dark:text-slate-300">{formatStandardUnit(activeItem.unit)}</span>
                        {renderVariantPills(group, activeItem, itemName)}
                        <span className="hd-accent-text font-extrabold tabular-nums">
                          ₹{activeItem.sellingPrice}
                        </span>
                      </div>
                    </div>
                    <div className="w-24 shrink-0">{renderQtyAction(activeItem, true)}</div>
                  </div>
                );
              })}
            </div>
          ))}
      </div>
    );
  }

  /* 3. EDITORIAL HERO */
  if (template === 'editorial_hero') {
    const leadGroups = menuGroups.slice(0, 2);
    const restGroups = menuGroups.slice(2);

    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {leadGroups.map((group) => {
            const activeItem = getActiveVariant(group);
            const itemName =
              getDisplayItemName(activeItem, isKn);
            const stockOut =
              !activeItem.isAvailable ||
              (typeof activeItem.stockQty === 'number' && activeItem.stockQty <= 0);
            const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);

            return (
              <div
                key={group.groupKey}
                style={{ '--hd-soft-surface': softSurfaceHex } as React.CSSProperties}
                className="hd-soft-surface flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs"
              >
                <div className="p-4 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <Link
                      href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                      className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-white bg-white dark:bg-slate-900 shadow-2xs"
                    >
                      <SmoothImage
                        src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                        fallbackSrc="/assets/placeholders/products/default-product.svg"
                        alt={itemName}
                        className="h-full w-full"
                        imageClassName="object-contain p-1.5"
                      />
                    </Link>
                    <div className="min-w-0 flex-1 space-y-1">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold"
                        style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                      >
                        <Tag className="h-2.5 w-2.5" />
                        {isKn ? 'ವಿಶೇಷ ಆಯ್ಕೆ' : 'Featured Pick'}
                      </span>
                      <Link
                        href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                        className="line-clamp-2 block text-sm font-extrabold text-slate-950 dark:text-slate-50 hover:underline"
                      >
                        {itemName}
                      </Link>
                      <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                        {activeItem.description || storeStory || storeTagline || (isKn ? 'ಸ್ಥಳೀಯ ವಿಶೇಷ ಉತ್ಪನ್ನ' : 'Curated local specialty')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="hd-accent-text text-base font-extrabold tabular-nums">
                        ₹{activeItem.sellingPrice}
                      </span>
                      {activeItem.mrp > activeItem.sellingPrice && (
                        <span className="text-xs text-slate-400 line-through tabular-nums">
                          ₹{activeItem.mrp}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      {renderVariantPills(group, activeItem, itemName)}
                      {stockBadge && stockBadge.tone !== 'out' && (
                        <span className="rounded bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                          {stockBadge.text}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="border-t border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                  {renderQtyAction(activeItem, true, isKn ? 'ಚೀಲಕ್ಕೆ ಸೇರಿಸಿ' : 'Add to Bag')}
                </div>
              </div>
            );
          })}
        </div>

        {restGroups.length > 0 &&
          (catalogueViewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {restGroups.map(renderCompactGridCard)}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
              {restGroups.map((group) => {
                const activeItem = getActiveVariant(group);
                const itemName =
                  getDisplayItemName(activeItem, isKn);
                return (
                  <div key={group.groupKey} className="flex items-center justify-between gap-3 p-3.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Link
                        href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                        className="line-clamp-1 text-sm font-extrabold text-slate-950 dark:text-slate-50 hover:underline"
                      >
                        {itemName}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="hd-accent-text font-extrabold tabular-nums">
                          ₹{activeItem.sellingPrice}
                        </span>
                        {renderVariantPills(group, activeItem, itemName)}
                      </div>
                    </div>
                    <div className="w-24 shrink-0">{renderQtyAction(activeItem, true)}</div>
                  </div>
                );
              })}
            </div>
          ))}
      </div>
    );
  }

  /* 4. LEDGER LIST (High-density compact rows) vs 5. CLASSIC CARD */
  const isLedger = template === 'ledger_list';

  return (
    <div className="space-y-3">
      {template === 'combo_shelf' && hasOwnDelivery && freeDeliveryMinCart > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/55 px-3.5 py-2.5 text-xs font-bold text-emerald-950 dark:text-emerald-200">
          <span>
            {cartSubtotal < freeDeliveryMinCart
              ? isKn
                ? `ಉಚಿತ ವಿತರಣೆಗೆ ₹${freeDeliveryMinCart - cartSubtotal} ಮಾತ್ರ ಬಾಕಿ`
                : `Add ₹${freeDeliveryMinCart - cartSubtotal} more for free store delivery`
              : isKn
                ? 'ಉಚಿತ ಅಂಗಡಿ ವಿತರಣೆ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ!'
                : 'Free store delivery unlocked!'}
          </span>
          <span className="shrink-0 rounded-full bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-extrabold text-emerald-800 dark:text-emerald-300 tabular-nums">
            ₹{Math.min(cartSubtotal, freeDeliveryMinCart)}/{freeDeliveryMinCart}
          </span>
        </div>
      )}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
      {menuGroups.map((group) => {
        const activeItem = getActiveVariant(group);
        const stockOut =
          !activeItem.isAvailable ||
          (typeof activeItem.stockQty === 'number' && activeItem.stockQty <= 0);
        const discountPct =
          activeItem.mrp > activeItem.sellingPrice && activeItem.mrp > 0
            ? Math.round(((activeItem.mrp - activeItem.sellingPrice) / activeItem.mrp) * 100)
            : 0;
        const itemName =
          getDisplayItemName(activeItem, isKn);
        const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);

        if (isLedger) {
          const listQty = getItemQty(activeItem.id);
          return (
            <div
              key={group.groupKey}
              className={`flex items-center gap-2.5 px-3 py-2.5 transition hover:bg-slate-50/60 dark:hover:bg-slate-800/60 ${
                stockOut ? 'opacity-65' : ''
              }`}
            >
              {/* Left: Square Studio Thumbnail */}
              <Link
                href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80"
              >
                <SmoothImage
                  src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                  fallbackSrc="/assets/placeholders/products/default-product.svg"
                  alt={itemName || 'Product'}
                  className="h-full w-full"
                  imageClassName="object-contain p-1"
                />
              </Link>

              {/* Middle: Title + Variant Pills + Price/MRP/% OFF */}
              <div className="min-w-0 flex-1 space-y-1">
                <Link
                  href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                  className="line-clamp-2 text-[13px] font-extrabold leading-snug text-slate-950 dark:text-slate-50 hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline"
                >
                  {itemName}
                </Link>
                {renderVariantPills(group, activeItem, itemName)}
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="hd-accent-text whitespace-nowrap text-sm font-extrabold tabular-nums">
                    ₹{activeItem.sellingPrice}
                  </span>
                  {activeItem.mrp > activeItem.sellingPrice && (
                    <span className="whitespace-nowrap text-[11px] text-slate-400 line-through tabular-nums">
                      ₹{activeItem.mrp}
                    </span>
                  )}
                  {discountPct > 0 && (
                    <span className="whitespace-nowrap rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                      {discountPct}% OFF
                    </span>
                  )}
                  {stockBadge && stockBadge.tone !== 'out' && (
                    <span className="whitespace-nowrap rounded bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      {stockBadge.text}
                    </span>
                  )}
                </div>
              </div>

              {/* Right: Non-truncated + Add / − qty + stepper */}
              <div className={listQty > 0 ? 'w-[86px] shrink-0' : 'shrink-0'}>
                {renderQtyAction(activeItem, listQty > 0, isKn ? 'ಸೇರಿಸಿ' : 'Add')}
              </div>
            </div>
          );
        }

        /* CLASSIC CARD FALLBACK */
        return (
          <div
            key={group.groupKey}
            className={`flex items-start justify-between gap-3.5 p-4 transition hover:bg-slate-50/50 dark:hover:bg-slate-800/50 ${
              stockOut ? 'opacity-65' : ''
            }`}
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <Link
                href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                className="line-clamp-2 text-sm font-extrabold leading-snug text-slate-950 dark:text-slate-50 hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline sm:text-base"
              >
                {itemName}
              </Link>

              {(activeItem.description || group.variants.length <= 1) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderVariantPills(group, activeItem, itemName)}
                  {activeItem.description && (
                    <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">{activeItem.description}</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-baseline gap-2">
                <span className="hd-accent-text text-base font-extrabold tabular-nums">
                  ₹{activeItem.sellingPrice}
                </span>
                {activeItem.mrp > activeItem.sellingPrice && (
                  <span className="text-xs text-slate-400 line-through tabular-nums">
                    ₹{activeItem.mrp}
                  </span>
                )}
                {discountPct > 0 && (
                  <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                    {discountPct}% OFF
                  </span>
                )}
                {stockBadge && stockBadge.tone !== 'out' && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${
                      stockBadge.tone === 'critical'
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {stockBadge.text}
                  </span>
                )}
              </div>

              {group.variants.length > 1 && renderVariantPills(group, activeItem, itemName)}
            </div>

            <div className="relative flex w-24 shrink-0 flex-col items-center gap-2">
              <div className="relative h-24 w-24">
                <SmoothImage
                  src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                  fallbackSrc="/assets/placeholders/products/default-product.svg"
                  alt={itemName || 'Product'}
                  className="h-24 w-24 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                  imageClassName="object-contain p-1.5"
                />
                <div className="absolute -top-2 -right-2 z-10 flex flex-col gap-1">
                  <WishlistButton
                    itemId={activeItem.id}
                    locale={locale}
                    className="h-7 w-7 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
                  />
                  <ShareProductButton
                    productPath={`/${locale}/store/${encodeURIComponent(storeId)}/product/${encodeURIComponent(activeItem.id)}`}
                    productName={itemName}
                    unit={activeItem.unit}
                    price={activeItem.sellingPrice}
                    locale={locale}
                    className="h-7 w-7 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
                  />
                </div>
              </div>
              {renderQtyAction(activeItem, true)}
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
