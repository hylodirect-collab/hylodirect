'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  Clock3,
  Flame,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import { HorizontalScrollArrows } from '@/components/common/HorizontalScrollArrows';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { formatStandardUnit, shouldShowUnitLabel } from '@/lib/catalog/display-helpers';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { trackProductInteraction } from '@/lib/ranking/personalizationTracker';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import type { CatalogSearchItem } from '@/types/inventory';

export interface RecommendationShelfItemDto {
  id: string;
  storeId: string;
  masterItemId?: string;
  categoryId: string;
  categoryNameEn?: string;
  categoryNameKn?: string;
  nameEn: string;
  nameKn: string;
  unit: string;
  imageUrl: string;
  sellingPrice: number;
  mrp: number;
  discountPercent: number;
  savingsInr?: number;
  stockQty?: number;
  inStock: boolean;
  storeNameEn: string;
  storeNameKn: string;
  storeIsOpen: boolean;
  hasOwnDelivery?: boolean;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  pickupPrepMinutes?: number;
  storeAcceptanceRate?: number;
  score?: number;
  badges?: CatalogSearchItem['badges'];
}

export interface RecommendationsShelvesPayload {
  buyAgain?: RecommendationShelfItemDto[];
  popularInTown?: RecommendationShelfItemDto[];
  fastAcceptance?: RecommendationShelfItemDto[];
  newInTown?: RecommendationShelfItemDto[];
  recommendedForYou?: RecommendationShelfItemDto[];
}

interface PersonalizedShelvesSectionProps {
  locale: 'en' | 'kn';
  cityId: string;
  cityName: string;
  returnTo: string;
  shelves: RecommendationsShelvesPayload | null | undefined;
  hideStoreLabel?: boolean;
  onQuickPreview?: (item: CatalogSearchItem) => void;
  className?: string;
  accentHex?: string;
  accentForegroundHex?: string;
  softSurfaceHex?: string;
}

type ShelfKind = 'buyAgain' | 'popularInTown' | 'fastAcceptance' | 'newInTown';

function toCatalogSearchItem(
  dto: RecommendationShelfItemDto
): CatalogSearchItem {
  const mrp = Math.max(dto.sellingPrice, dto.mrp || dto.sellingPrice);
  return {
    id: dto.id,
    storeId: dto.storeId,
    masterItemId: dto.masterItemId,
    stockQty: dto.stockQty,
    inStock: dto.inStock,
    storeNameEn: dto.storeNameEn,
    storeNameKn: dto.storeNameKn,
    storeIsOpen: dto.storeIsOpen,
    hasOwnDelivery: Boolean(dto.hasOwnDelivery),
    deliveryFee: Number(dto.deliveryFee ?? 0),
    freeDeliveryMinCart: Number(dto.freeDeliveryMinCart ?? 0),
    pickupPrepMinutes: dto.pickupPrepMinutes,
    categoryId: dto.categoryId,
    categoryNameEn: dto.categoryNameEn || 'General',
    categoryNameKn: dto.categoryNameKn || 'ಸಾಮಾನ್ಯ',
    nameEn: dto.nameEn,
    nameKn: dto.nameKn,
    unit: dto.unit,
    imageUrl: dto.imageUrl,
    searchTokensText: '',
    mrp,
    sellingPrice: dto.sellingPrice,
    discountPercent: dto.discountPercent,
    savingsInr: Math.max(0, dto.savingsInr ?? mrp - dto.sellingPrice),
    searchBoostWeight: 1,
    salesCount: 0,
    recentSalesCount: 0,
    viewCount: 0,
    cartAddCount: 0,
    averageRating: null,
    reviewCount: 0,
    updatedAt: '',
    badges: dto.badges || [],
  };
}

function ShelfProductTile({
  item,
  shelfKind,
  locale,
  cityId,
  returnTo,
  hideStoreLabel,
  onQuickPreview,
}: {
  item: RecommendationShelfItemDto;
  shelfKind: ShelfKind;
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  hideStoreLabel: boolean;
  onQuickPreview?: (item: CatalogSearchItem) => void;
}) {
  const t = useTranslations('home.shelves');
  const isKn = locale === 'kn';
  const { user } = useAuthSession();
  const { getItemQty, addItem, updateQty } = useCart();

  const qty = getItemQty(item.id);
  const displayName = sanitizeCustomerDisplayLabel(
    (isKn ? item.nameKn : item.nameEn) || item.nameEn,
    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
  );
  const storeName = sanitizeCustomerDisplayLabel(
    (isKn ? item.storeNameKn : item.storeNameEn) || item.storeNameEn,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );

  const unitLabel = formatStandardUnit(item.unit);
  const showUnit = shouldShowUnitLabel(displayName, unitLabel);
  const productHref = `/${locale}/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(returnTo)}`;
  const canOrder = item.storeIsOpen && item.inStock && item.stockQty !== 0;

  const trackView = () => {
    void trackProductInteraction({
      type: 'PRODUCT_VIEW',
      itemId: item.id,
      storeId: item.storeId,
      categoryId: item.categoryId || 'general',
      masterItemId: item.masterItemId,
      price: item.sellingPrice,
      userId: user?.uid,
    });
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canOrder) return;
    addItem({
      storeItemId: item.id,
      masterItemId: item.masterItemId || item.id,
      storeId: item.storeId,
      storeName: { en: item.storeNameEn, kn: item.storeNameKn },
      cityId,
      categoryId: item.categoryId,
      name: { en: item.nameEn, kn: item.nameKn },
      unit: item.unit,
      imageUrl: item.imageUrl,
      mrp: item.mrp || item.sellingPrice,
      sellingPrice: item.sellingPrice,
      stockQty: item.stockQty,
    });
  };

  const acceptancePct =
    typeof item.storeAcceptanceRate === 'number'
      ? Math.round(Math.min(1, Math.max(0, item.storeAcceptanceRate)) * 100)
      : null;

  return (
    <article className="group flex w-[156px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-[var(--hd-surface)] shadow-2xs transition hover:border-[var(--hd-shelf-accent,var(--hd-navy))]/45 motion-reduce:transition-none min-[375px]:w-[168px] sm:w-[188px]">
      <Link
        href={productHref}
        prefetch
        onClick={() => {
          trackView();
          if (onQuickPreview) {
            // Allow normal navigation; quick preview stays on dedicated trigger
          }
        }}
        className="relative block bg-slate-50/90 dark:bg-slate-800/80 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--hd-shelf-accent,var(--hd-navy))]"
      >
        <div className="relative flex aspect-square w-full items-center justify-center p-2.5">
          <SmoothImage
            src={resolveProductImage(item.imageUrl, 'medium')}
            fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
            alt={displayName}
            className="h-full w-full rounded-xl"
            imageClassName="object-contain transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </div>

        {shelfKind === 'newInTown' ? (
          <span className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-md bg-[var(--hd-saffron)] px-1.5 py-0.5 text-[10px] font-extrabold leading-tight text-[var(--hd-navy-deep)] dark:text-blue-200 shadow-2xs">
            <Sparkles className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            {t('newBadge')}
          </span>
        ) : shelfKind === 'fastAcceptance' && acceptancePct !== null ? (
          <span
            className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-extrabold leading-tight shadow-2xs"
            style={{
              backgroundColor: 'var(--hd-shelf-accent, var(--hd-navy))',
              color: 'var(--hd-shelf-accent-fg, #FFFFFF)',
            }}
          >
            <ShieldCheck className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
            {t('fastBadge', { rate: acceptancePct })}
          </span>
        ) : item.discountPercent > 0 ? (
          <span className="pointer-events-none absolute top-2 left-2 whitespace-nowrap rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10px] font-extrabold leading-tight text-white shadow-2xs">
            {item.discountPercent}% {isKn ? 'ರಿಯಾಯಿತಿ' : 'OFF'}
          </span>
        ) : null}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5">
        <Link
          href={productHref}
          onClick={trackView}
          className="block min-w-0 focus-visible:outline-2 focus-visible:outline-[var(--hd-navy)]"
        >
          <h3
            title={displayName}
            className="line-clamp-2 min-h-[2.25rem] text-xs font-extrabold leading-snug text-slate-950 dark:text-slate-50 group-hover:text-[var(--hd-navy)] dark:group-hover:text-blue-300 sm:text-sm"
          >
            {displayName}
          </h3>
        </Link>

        {!hideStoreLabel && (
          <div className="flex min-w-0 items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex min-w-0 items-center gap-1 truncate">
              <Store className="h-3 w-3 shrink-0 text-[var(--hd-navy)] dark:text-blue-300" aria-hidden="true" />
              <span className="truncate">{storeName}</span>
            </span>
            {typeof item.pickupPrepMinutes === 'number' && item.pickupPrepMinutes > 0 && (
              <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                <Clock3 className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                {t('prepBadge', { mins: item.pickupPrepMinutes })}
              </span>
            )}
          </div>
        )}

        <div className="flex min-h-[1.375rem] items-center gap-1.5">
          {showUnit ? (
            <span className="max-w-full truncate whitespace-nowrap rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
              {unitLabel}
            </span>
          ) : null}
        </div>

        <div className="mt-auto space-y-2 border-t border-slate-100 dark:border-slate-800 pt-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0">
            <span className="whitespace-nowrap text-sm font-extrabold text-slate-950 dark:text-slate-50 tabular-nums">
              ₹{item.sellingPrice}
            </span>
            {item.mrp > item.sellingPrice && (
              <span className="whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400 line-through tabular-nums">
                ₹{item.mrp}
              </span>
            )}
          </div>

          {!item.storeIsOpen ? (
            <span className="inline-flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl bg-slate-100 dark:bg-slate-800 px-2 text-xs font-bold text-slate-700 dark:text-slate-300">
              {t('closed')}
            </span>
          ) : !item.inStock || item.stockQty === 0 ? (
            <button
              type="button"
              disabled
              className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center whitespace-nowrap rounded-xl bg-rose-50 dark:bg-rose-950/40 px-2 text-xs font-bold text-rose-800 dark:text-rose-300 opacity-90"
            >
              {t('soldOut')}
            </button>
          ) : qty > 0 ? (
            <div
              role="group"
              aria-live="polite"
              aria-label={t('inCartAria', { count: qty })}
              className="flex min-h-[44px] w-full items-center justify-between rounded-xl shadow-2xs"
              style={{
                backgroundColor: 'var(--hd-shelf-accent, var(--hd-navy))',
                color: 'var(--hd-shelf-accent-fg, #FFFFFF)',
              }}
            >
              <button
                type="button"
                aria-label={t('decreaseAria', { name: displayName })}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  updateQty(item.id, -1);
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-l-xl transition hover:opacity-85 active:scale-95 motion-reduce:transition-none motion-reduce:transform-none"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="min-w-[1.25rem] text-center text-xs font-extrabold tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                aria-label={t('increaseAria', { name: displayName })}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  updateQty(item.id, 1);
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl transition hover:opacity-85 active:scale-95 motion-reduce:transition-none motion-reduce:transform-none"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleAdd}
              aria-label={t('addAria', { name: displayName, unit: unitLabel || item.unit || 'item' })}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold shadow-2xs transition hover:opacity-90 active:scale-95 motion-reduce:transition-none motion-reduce:transform-none"
              style={{
                backgroundColor: 'var(--hd-shelf-accent, var(--hd-navy))',
                color: 'var(--hd-shelf-accent-fg, #FFFFFF)',
              }}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{t('add')}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function PersonalizedShelvesSection({
  locale,
  cityId,
  cityName,
  returnTo,
  shelves,
  hideStoreLabel = false,
  onQuickPreview,
  className = '',
  accentHex,
  accentForegroundHex,
  softSurfaceHex,
}: PersonalizedShelvesSectionProps) {
  const t = useTranslations('home.shelves');

  if (!shelves) return null;

  const townLabel = cityName?.trim() || cityId;

  const shelfDefinitions: Array<{
    key: ShelfKind;
    items: RecommendationShelfItemDto[];
    eyebrow: string;
    title: string;
    subtitle: string;
    icon: ReactNode;
    surfaceCls: string;
    seeAllHref: string;
  }> = [
    {
      key: 'buyAgain',
      items: shelves.buyAgain || [],
      eyebrow: t('buyAgainEyebrow'),
      title: t('buyAgainTitle'),
      subtitle: t('buyAgainSubtitle'),
      icon: <RotateCcw className="h-4 w-4 shrink-0 text-[var(--hd-navy)] dark:text-blue-300" aria-hidden="true" />,
      surfaceCls: 'border-blue-200/80 dark:border-blue-800/60 bg-[#EFF6FF]/75 dark:bg-blue-950/40',
      seeAllHref: `/${locale}/orders`,
    },
    {
      key: 'popularInTown',
      items: shelves.popularInTown || [],
      eyebrow: t('popularInTownEyebrow'),
      title: t('popularInTownTitle', { town: townLabel }),
      subtitle: t('popularInTownSubtitle', { town: townLabel }),
      icon: <Flame className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />,
      surfaceCls: 'border-amber-200/80 dark:border-amber-800/60 bg-[#FFFBEB]/85 dark:bg-amber-950/35',
      seeAllHref: `/${locale}/categories`,
    },
    {
      key: 'fastAcceptance',
      items: shelves.fastAcceptance || [],
      eyebrow: t('fastAcceptanceEyebrow'),
      title: t('fastAcceptanceTitle'),
      subtitle: t('fastAcceptanceSubtitle'),
      icon: <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />,
      surfaceCls: 'border-emerald-200/80 dark:border-emerald-800/60 bg-[#ECFDF5]/80 dark:bg-emerald-950/35',
      seeAllHref: `/${locale}/stores`,
    },
    {
      key: 'newInTown',
      items: shelves.newInTown || [],
      eyebrow: t('newInTownEyebrow'),
      title: t('newInTownTitle'),
      subtitle: t('newInTownSubtitle', { town: townLabel }),
      icon: <Sparkles className="h-4 w-4 shrink-0 text-[var(--hd-navy)] dark:text-blue-300" aria-hidden="true" />,
      surfaceCls: 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900',
      seeAllHref: `/${locale}/categories`,
    },
  ];

  const nonEmptyShelves = shelfDefinitions.filter((s) => s.items.length > 0);
  if (nonEmptyShelves.length === 0) return null;

  const shelfThemeVars = accentHex
    ? ({
        '--hd-shelf-accent': accentHex,
        '--hd-shelf-accent-fg': accentForegroundHex || '#FFFFFF',
        ...(softSurfaceHex ? { '--hd-shelf-soft': softSurfaceHex } : {}),
      } as React.CSSProperties)
    : undefined;

  return (
    <div style={shelfThemeVars} className={`w-full max-w-full min-w-0 space-y-3 overflow-hidden ${className}`}>
      {nonEmptyShelves.map((shelf) => (
        <section
          key={shelf.key}
          aria-label={shelf.title}
          className={`w-full max-w-full min-w-0 overflow-hidden rounded-2xl border p-3 sm:rounded-3xl sm:p-4 ${shelf.surfaceCls}`}
        >
          <div className="mb-2.5 flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p
                className={`text-[11px] font-extrabold tracking-wide uppercase ${accentHex ? '' : 'text-[var(--hd-navy)] dark:text-blue-300'}`}
                style={accentHex ? { color: 'var(--hd-shelf-accent)' } : undefined}
              >
                {shelf.eyebrow}
              </p>
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                {shelf.icon}
                <h2 className="truncate text-base font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-lg">
                  {shelf.title}
                </h2>
              </div>
              <p className="mt-0.5 truncate text-xs font-medium text-slate-700 dark:text-slate-300">
                {shelf.subtitle}
              </p>
            </div>

            <Link
              href={shelf.seeAllHref}
              prefetch
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2 text-xs font-extrabold transition hover:bg-white/80 dark:hover:bg-slate-800/80 hover:underline motion-reduce:transition-none ${accentHex ? '' : 'text-[var(--hd-navy)] dark:text-blue-300'}`}
              style={accentHex ? { color: 'var(--hd-shelf-accent)' } : undefined}
            >
              <span>{t('seeAll')}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          <HorizontalScrollArrows
            locale={locale}
            scrollClassName="flex w-full max-w-full snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth pb-1 motion-reduce:scroll-auto"
          >
            {shelf.items.map((item) => (
              <ShelfProductTile
                key={`${shelf.key}:${item.id}`}
                item={item}
                shelfKind={shelf.key}
                locale={locale}
                cityId={cityId}
                returnTo={returnTo}
                hideStoreLabel={hideStoreLabel}
                onQuickPreview={onQuickPreview}
              />
            ))}
          </HorizontalScrollArrows>
        </section>
      ))}
    </div>
  );
}
