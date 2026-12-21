'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Minus, Plus, ShieldCheck, Sparkles, Tag, Truck } from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { WishlistButton } from '@/components/customer/WishlistButton';
import {
  formatStandardUnit,
  getLowStockBadge,
  shouldShowUnitLabel,
} from '@/lib/catalog/display-helpers';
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

export function StoreTemplateCatalogue({
  template,
  catalogueViewMode = 'grid',
  locale,
  storeId,
  storeIsApproved,
  storePausedForDues,
  storeIsOpen,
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
    const qty = getItemQty(item.id);
    const stockOut =
      !item.isAvailable || (typeof item.stockQty === 'number' && item.stockQty <= 0);
    const canOrder = storeIsApproved && !storePausedForDues && storeIsOpen && !stockOut;

    if (stockOut) {
      return (
        <button
          type="button"
          disabled
          className={`${fullWidth ? 'w-full' : 'px-3'} min-h-[44px] cursor-not-allowed rounded-xl bg-rose-50 py-2 text-center text-[11px] font-bold text-rose-700 opacity-85`}
        >
          {isKn ? 'ಸ್ಟಾಕ್ ಇಲ್ಲ' : 'Out of stock'}
        </button>
      );
    }
    if (!storeIsOpen) {
      return (
        <span
          className={`${fullWidth ? 'w-full' : 'px-3'} flex min-h-[44px] items-center justify-center rounded-xl bg-rose-50 text-[11px] font-bold text-rose-700`}
        >
          {isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed'}
        </span>
      );
    }
    if (qty === 0) {
      return (
        <button
          type="button"
          disabled={!canOrder}
          onClick={() => onUpdateQty(item, 1)}
          className={`${fullWidth ? 'w-full' : 'px-3.5'} inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-[#1E3A8A]/20 text-xs font-extrabold shadow-xs transition active:scale-95`}
          style={{ backgroundColor: themeAccent, color: themeAccentFg }}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span>{labelOverride || (isKn ? 'ಸೇರಿಸಿ' : 'Add')}</span>
        </button>
      );
    }
    return (
      <div
        className={`${fullWidth ? 'w-full' : 'min-w-[96px]'} inline-flex min-h-[44px] items-center justify-between rounded-xl px-2 shadow-xs`}
        style={{ backgroundColor: themeAccent, color: themeAccentFg }}
      >
        <button
          type="button"
          onClick={() => onUpdateQty(item, -1)}
          aria-label="Decrease quantity"
          className="flex h-9 w-8 items-center justify-center"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="text-xs font-extrabold tabular-nums">{qty}</span>
        <button
          type="button"
          onClick={() => onUpdateQty(item, 1)}
          aria-label="Increase quantity"
          className="flex h-9 w-8 items-center justify-center"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  const renderVariantPills = (group: MenuGroup, activeItem: StoreItem, itemName: string) => {
    const formattedUnit = formatStandardUnit(activeItem.unit);
    const showUnit = group.variants.length <= 1 && shouldShowUnitLabel(itemName, formattedUnit);
    if (group.variants.length <= 1) {
      return showUnit ? (
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
          {formattedUnit}
        </span>
      ) : null;
    }
    if (group.variants.length <= 3) {
      return (
        <div
          role="radiogroup"
          aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Choose variant'}
          className="flex flex-wrap gap-1"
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
                className={`min-h-11 rounded-md border px-1.5 text-[10px] font-extrabold transition ${
                  active ? 'shadow-2xs' : 'border-slate-200 bg-slate-50 text-slate-700'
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
    }
    return (
      <BrandedSelectField
        aria-label={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Select pack size'}
        value={activeItem.id}
        onChange={(itemId) => onSelectVariant(group.groupKey, itemId)}
        title={isKn ? 'ಗಾತ್ರ ಆಯ್ಕೆ' : 'Select pack size'}
        options={group.variants.map((variant) => {
          const label = formatStandardUnit(
            (isKn ? variant.variantLabel?.kn : variant.variantLabel?.en) || variant.unit
          );
          return {
            value: variant.id,
            label: `${label} · ₹${variant.sellingPrice}`,
          };
        })}
        className="min-h-11 w-full rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[11px] font-extrabold text-[#1E3A8A]"
      />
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
    const itemName =
      (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
    const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);

    return (
      <div
        key={group.groupKey}
        className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs transition hover:border-[#1E3A8A]/40 ${
          stockOut ? 'opacity-70' : ''
        }`}
      >
        <div className="min-w-0 space-y-2">
          <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
            <Link
              href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
              className="block h-full w-full"
            >
              <HyloShimmerImage
                src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                fallbackSrc="/assets/placeholders/products/default-product.svg"
                alt={itemName || 'Product'}
                className="h-full w-full"
                imgClassName="object-contain p-2"
              />
            </Link>
            <WishlistButton
              itemId={activeItem.id}
              locale={locale}
              className="absolute right-1.5 top-1.5 h-11 w-11 bg-white/95"
            />
            {discountPct > 0 && (
              <span className="absolute left-1.5 top-1.5 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow-2xs">
                {savingsInr >= 10 ? `Save ₹${savingsInr}` : `${discountPct}% OFF`}
              </span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <Link
              href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
              className="line-clamp-2 min-h-[2.25rem] text-xs font-extrabold leading-snug text-slate-950 hover:text-[#1E3A8A] hover:underline"
            >
              {itemName}
            </Link>
            <div className="flex flex-wrap items-center gap-1">
              {group.variants.length > 1
                ? renderVariantPills(group, activeItem, itemName)
                : (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      {formatStandardUnit(activeItem.unit)}
                    </span>
                  )}
              {stockBadge && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums ${
                    stockBadge.tone === 'out' || stockBadge.tone === 'critical'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {stockBadge.text}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-sm font-extrabold tabular-nums" style={{ color: themeAccent }}>
              ₹{activeItem.sellingPrice}
            </span>
            {activeItem.mrp > activeItem.sellingPrice && (
              <span className="text-[11px] text-slate-400 line-through tabular-nums">
                ₹{activeItem.mrp}
              </span>
            )}
          </div>
          {renderQtyAction(activeItem, true)}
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
            className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs font-bold text-emerald-950"
            role="status"
          >
            <span className="inline-flex items-center gap-1.5">
              <Truck className="h-4 w-4 shrink-0 text-emerald-700" />
              {remainingForFree > 0
                ? isKn
                  ? `ಉಚಿತ ವಿತರಣೆಗೆ ₹${remainingForFree} ಮಾತ್ರ ಬಾಕಿ`
                  : `Add ₹${remainingForFree} more for free store delivery`
                : isKn
                  ? 'ಉಚಿತ ಅಂಗಡಿ ವಿತರಣೆ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ!'
                  : 'Free store delivery unlocked!'}
            </span>
            <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 tabular-nums">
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
    const stageName = stageItem
      ? (isKn ? stageItem.name?.kn : stageItem.name?.en) || stageItem.name?.en
      : '';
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
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-[11px] font-extrabold text-slate-600">
              <span className="inline-flex items-center gap-1 text-[#1E3A8A]">
                <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                {isKn ? 'ಸ್ಪಾಟ್‌ಲೈಟ್ ರ್ಯಾಕ್' : 'Rack Spotlight'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 tabular-nums text-slate-800">
                {String(safeIdx + 1).padStart(2, '0')} / {String(menuGroups.length).padStart(2, '0')}
              </span>
            </div>

            <div className="grid gap-3 p-4 sm:grid-cols-[140px_1fr] sm:items-center">
              <Link
                href={`/${locale}/store/${storeId}/product/${stageItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                className="relative mx-auto aspect-square w-36 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50"
              >
                <HyloShimmerImage
                  src={stageItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                  fallbackSrc="/assets/placeholders/products/default-product.svg"
                  alt={stageName || 'Product'}
                  className="h-full w-full"
                  imgClassName="object-contain p-2"
                />
              </Link>

              <div className="min-w-0 space-y-2">
                <Link
                  href={`/${locale}/store/${storeId}/product/${stageItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                  className="line-clamp-2 text-base font-extrabold text-slate-950 hover:text-[#1E3A8A] hover:underline"
                >
                  {stageName}
                </Link>
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderVariantPills(stageGroup, stageItem, stageName)}
                  {stageStockBadge && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {stageStockBadge.text}
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg font-extrabold tabular-nums" style={{ color: themeAccent }}>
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
            <div className="flex gap-2 overflow-x-auto border-t border-slate-100 bg-slate-50/70 px-3 py-2.5 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {menuGroups.map((g, idx) => {
                const it = getActiveVariant(g);
                const selected = idx === safeIdx;
                const nm = (isKn ? it.name?.kn : it.name?.en) || it.name?.en;
                return (
                  <button
                    key={g.groupKey}
                    type="button"
                    onClick={() => setActiveRackIndex(idx)}
                    className={`flex min-h-[44px] w-36 shrink-0 snap-start items-center gap-2 rounded-xl border p-1.5 text-left transition ${
                      selected
                        ? 'border-[#1E3A8A] bg-white shadow-xs ring-2 ring-[#1E3A8A]/20'
                        : 'border-slate-200 bg-white/80 hover:bg-white'
                    }`}
                  >
                    <img
                      src={it.imageUrl || '/assets/placeholders/products/default-product.svg'}
                      alt={nm}
                      className="h-9 w-9 shrink-0 rounded-lg bg-slate-50 object-contain"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-bold text-slate-900">{nm}</p>
                      <p className="text-[10px] font-extrabold" style={{ color: themeAccent }}>
                        ₹{it.sellingPrice}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Subtle Reduced-Motion-Safe Trust Ticker */}
            <div className="flex items-center justify-center gap-3 border-t border-slate-100 bg-slate-900 px-3 py-1.5 text-[10.5px] font-bold text-amber-200">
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
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {menuGroups.map((group) => {
                const activeItem = getActiveVariant(group);
                const itemName =
                  (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
                return (
                  <div key={group.groupKey} className="flex items-center justify-between gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                        className="line-clamp-1 text-sm font-extrabold text-slate-950 hover:underline"
                      >
                        {itemName}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-700">{formatStandardUnit(activeItem.unit)}</span>
                        {renderVariantPills(group, activeItem, itemName)}
                        <span className="font-extrabold tabular-nums" style={{ color: themeAccent }}>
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
              (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
            const stockOut =
              !activeItem.isAvailable ||
              (typeof activeItem.stockQty === 'number' && activeItem.stockQty <= 0);
            const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);

            return (
              <div
                key={group.groupKey}
                className="flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xs"
                style={{ backgroundColor: softSurfaceHex }}
              >
                <div className="p-4 space-y-2.5">
                  <div className="flex items-start gap-3">
                    <Link
                      href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                      className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-white bg-white shadow-2xs"
                    >
                      <HyloShimmerImage
                        src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                        fallbackSrc="/assets/placeholders/products/default-product.svg"
                        alt={itemName}
                        className="h-full w-full"
                        imgClassName="object-contain p-1.5"
                      />
                    </Link>
                    <div className="min-w-0 flex-1 space-y-1">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold"
                        style={{ backgroundColor: themeAccent, color: themeAccentFg }}
                      >
                        <Tag className="h-2.5 w-2.5" />
                        {isKn ? 'ವಿಶೇಷ ಆಯ್ಕೆ' : 'Featured Pick'}
                      </span>
                      <Link
                        href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                        className="line-clamp-2 block text-sm font-extrabold text-slate-950 hover:underline"
                      >
                        {itemName}
                      </Link>
                      <p className="line-clamp-2 text-[11px] text-slate-600">
                        {activeItem.description || storeStory || storeTagline || (isKn ? 'ಸ್ಥಳೀಯ ವಿಶೇಷ ಉತ್ಪನ್ನ' : 'Curated local specialty')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-base font-extrabold tabular-nums" style={{ color: themeAccent }}>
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
                      {stockBadge && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {stockBadge.text}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="border-t border-slate-200/70 bg-white px-4 py-3">
                  {renderQtyAction(activeItem, true, isKn ? 'ಈಗ ಸೇರಿಸಿ' : 'Add to Order')}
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
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              {restGroups.map((group) => {
                const activeItem = getActiveVariant(group);
                const itemName =
                  (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
                return (
                  <div key={group.groupKey} className="flex items-center justify-between gap-3 p-3.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Link
                        href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                        className="line-clamp-1 text-sm font-extrabold text-slate-950 hover:underline"
                      >
                        {itemName}
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-extrabold tabular-nums" style={{ color: themeAccent }}>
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
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/75 px-3.5 py-2.5 text-xs font-bold text-emerald-950">
          <span>
            {cartSubtotal < freeDeliveryMinCart
              ? isKn
                ? `ಉಚಿತ ವಿತರಣೆಗೆ ₹${freeDeliveryMinCart - cartSubtotal} ಮಾತ್ರ ಬಾಕಿ`
                : `Add ₹${freeDeliveryMinCart - cartSubtotal} more for free store delivery`
              : isKn
                ? 'ಉಚಿತ ಅಂಗಡಿ ವಿತರಣೆ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ!'
                : 'Free store delivery unlocked!'}
          </span>
          <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 tabular-nums">
            ₹{Math.min(cartSubtotal, freeDeliveryMinCart)}/{freeDeliveryMinCart}
          </span>
        </div>
      )}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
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
          (isKn ? activeItem.name?.kn : activeItem.name?.en) || activeItem.name?.en;
        const stockBadge = getLowStockBadge(activeItem.stockQty, !stockOut, locale);

        if (isLedger) {
          return (
            <div
              key={group.groupKey}
              className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 transition hover:bg-slate-50/50 ${
                stockOut ? 'opacity-65' : ''
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <Link
                    href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                    className="line-clamp-1 text-sm font-extrabold text-slate-950 hover:text-[#1E3A8A] hover:underline"
                  >
                    {itemName}
                  </Link>
                  <span className="text-xs font-extrabold tabular-nums" style={{ color: themeAccent }}>
                    ₹{activeItem.sellingPrice}
                  </span>
                  {activeItem.mrp > activeItem.sellingPrice && (
                    <span className="text-[11px] text-slate-400 line-through tabular-nums">
                      ₹{activeItem.mrp}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderVariantPills(group, activeItem, itemName)}
                  {discountPct > 0 && (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                      {discountPct}% OFF
                    </span>
                  )}
                  {stockBadge && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {stockBadge.text}
                    </span>
                  )}
                </div>
              </div>
              <div className="w-24 shrink-0">{renderQtyAction(activeItem, true)}</div>
            </div>
          );
        }

        /* CLASSIC CARD FALLBACK */
        return (
          <div
            key={group.groupKey}
            className={`flex items-start justify-between gap-3.5 p-4 transition hover:bg-slate-50/50 ${
              stockOut ? 'opacity-65' : ''
            }`}
          >
            <div className="min-w-0 flex-1 space-y-1.5">
              <Link
                href={`/${locale}/store/${storeId}/product/${activeItem.id}?returnTo=${encodeURIComponent(returnPath)}`}
                className="line-clamp-2 text-sm font-extrabold leading-snug text-slate-950 hover:text-[#1E3A8A] hover:underline sm:text-base"
              >
                {itemName}
              </Link>

              {(activeItem.description || group.variants.length <= 1) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {renderVariantPills(group, activeItem, itemName)}
                  {activeItem.description && (
                    <p className="line-clamp-2 text-xs text-slate-600">{activeItem.description}</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-base font-extrabold tabular-nums" style={{ color: themeAccent }}>
                  ₹{activeItem.sellingPrice}
                </span>
                {activeItem.mrp > activeItem.sellingPrice && (
                  <span className="text-xs text-slate-400 line-through tabular-nums">
                    ₹{activeItem.mrp}
                  </span>
                )}
                {discountPct > 0 && (
                  <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                    {discountPct}% OFF
                  </span>
                )}
                {stockBadge && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      stockBadge.tone === 'out' || stockBadge.tone === 'critical'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-800'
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
                <img
                  src={activeItem.imageUrl || '/assets/placeholders/products/default-product.svg'}
                  alt={itemName || 'Product'}
                  className="h-24 w-24 rounded-2xl border border-slate-100 bg-slate-50 object-contain p-1.5"
                  onError={(event) => {
                    event.currentTarget.src = '/assets/placeholders/products/default-product.svg';
                  }}
                />
                <WishlistButton
                  itemId={activeItem.id}
                  locale={locale}
                  className="absolute -top-2 -right-2 h-8 w-8 bg-white/95"
                />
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
