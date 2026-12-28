'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Minus,
  PackageCheck,
  Plus,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  Wallet,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { useCart } from '@/components/customer/CartProvider';
import { CouponApplyBox } from '@/components/offers/CouponApplyBox';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { computeDeliveryPricing } from '@/lib/orders/pricing';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { STORE_VERTICALS } from '@/lib/store/verticals';
import {
  readRecentlyViewed,
  type RecentlyViewedEntry,
} from '@/lib/customer/recentlyViewed';
import { CheckoutBlockerBanner } from '@/components/customer/CheckoutBlockerBanner';
import {
  validateCheckoutState,
  type LiveItemStockEntry,
} from '@/lib/orders/checkout-validation';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import {
  countOrderItems,
  estimateOrderEta,
  extractValidCoords,
  type EtaCoordinates,
} from '@/lib/logistics/eta';
import { SmoothImage } from '@/components/common/SmoothImage';
import type { StoreProfile } from '@/types/catalog';

export function CartPageClient() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const tEta = useTranslations('orderEta');
  const { user } = useAuthSession();
  const [cachedDeliveryCoords, setCachedDeliveryCoords] = useState<EtaCoordinates | null>(null);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(
          `hylodirect:last-checkout-address:${user?.uid || 'guest'}`
        );
        if (!raw) {
          setCachedDeliveryCoords(null);
          return;
        }
        const parsed = JSON.parse(raw) as { deliveryLocation?: unknown };
        setCachedDeliveryCoords(extractValidCoords(parsed?.deliveryLocation));
      } catch {
        setCachedDeliveryCoords(null);
      }
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);
  const {
    cart,
    cartReady,
    cartIssue,
    retryCartStorage,
    totalCount,
    subtotal,
    totalSavings,
    updateQty,
    removeItem,
  } = useCart();

  const [storeMeta, setStoreMeta] = useState<StoreProfile | null>(null);
  const [liveStockMap, setLiveStockMap] = useState<Record<string, LiveItemStockEntry>>({});
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [itemsExpanded, setItemsExpanded] = useState<boolean | null>(null);
  const [recentItems, setRecentItems] = useState<RecentlyViewedEntry[]>([]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setRecentItems(readRecentlyViewed(user?.uid, 4));
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const nonComboItemIdsKey = cart
    ? cart.items
        .filter((i) => !i.isCombo && i.storeItemId)
        .map((i) => i.storeItemId)
        .join(',')
    : '';

  useEffect(() => {
    let active = true;
    if (!nonComboItemIdsKey) {
      queueMicrotask(() => {
        if (active) setLiveStockMap({});
      });
      return () => {
        active = false;
      };
    }
    const itemIds = nonComboItemIdsKey.split(',').filter(Boolean).slice(0, 25);
    fetch('/api/v1/catalog/items/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemIds }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: Array<{ id: string; isAvailable?: boolean; stockQty?: number }> } | null) => {
        if (!active || !data?.items) return;
        const foundIds = new Set<string>();
        const next: Record<string, LiveItemStockEntry> = {};
        for (const row of data.items) {
          foundIds.add(row.id);
          next[row.id] = {
            isAvailable: row.isAvailable !== false,
            ...(typeof row.stockQty === 'number' ? { stockQty: row.stockQty } : {}),
          };
        }
        for (const id of itemIds) {
          if (!foundIds.has(id)) {
            next[id] = { isAvailable: false, stockQty: 0 };
          }
        }
        setLiveStockMap(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [nonComboItemIdsKey]);

  useEffect(() => {
    let active = true;
    if (!cart?.storeId) {
      queueMicrotask(() => {
        if (!active) return;
        setStoreMeta(null);
        setAppliedCoupon(null);
      });
      return () => {
        active = false;
      };
    }
    queueMicrotask(() => {
      if (!active || !cart?.storeId) return;
      try {
        const savedCoupon = window.sessionStorage.getItem(
          `hylodirect:checkout-coupon:${cart.storeId}`
        );
        if (savedCoupon) {
          const parsed = JSON.parse(savedCoupon) as CouponValidationResult;
          if (parsed?.valid && parsed.code) setAppliedCoupon(parsed);
        }
      } catch {
        // ignore storage errors
      }
    });
    fetch(`/api/v1/stores/${encodeURIComponent(cart.storeId)}?metaOnly=1`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { store?: StoreProfile | null } | null) => {
        if (active && data?.store) setStoreMeta(data.store);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [cart?.storeId]);

  const storeAvail = storeMeta ? evaluateStoreAvailability(storeMeta, locale) : null;
  const freeMin = Number(storeMeta?.freeDeliveryMinCart || 0);
  const isWaiverCoupon = Boolean(
    appliedCoupon?.valid &&
      (appliedCoupon.waivesDelivery || appliedCoupon.discountType === 'free_delivery')
  );
  const rawCouponItemDiscount =
    appliedCoupon?.valid && !isWaiverCoupon
      ? Math.max(0, Number(appliedCoupon.itemDiscountAmount ?? appliedCoupon.discountAmount ?? 0))
      : 0;
  const deliveryPricing = computeDeliveryPricing({
    itemsSellingSubtotal: subtotal,
    couponItemDiscount: rawCouponItemDiscount,
    freeDeliveryWaiverCoupon: isWaiverCoupon,
    couponDeliveryWaiverAmount: isWaiverCoupon
      ? Number(appliedCoupon?.deliveryDiscountAmount ?? storeMeta?.deliveryFee ?? 0)
      : 0,
    fulfillmentMode: 'STORE_DELIVERY',
    hasStoreOwnDelivery: Boolean(storeMeta?.hasOwnDelivery),
    storeDeliveryFee: Number(storeMeta?.deliveryFee || 0),
    freeDeliveryThreshold: freeMin,
  });
  const freeUnlocked = deliveryPricing.freeDeliveryUnlockedByThreshold;
  const freeGap = deliveryPricing.freeDeliveryGap;
  const estDeliveryFee = deliveryPricing.baseDeliveryFee;
  const couponDeliveryWaiver = deliveryPricing.deliveryDiscountAmount;
  const couponItemDiscount = deliveryPricing.couponItemDiscount;
  const effectiveDeliveryFee = deliveryPricing.effectiveDeliveryFee;
  const deliveryWaivedByCoupon = deliveryPricing.deliveryWaivedByCoupon;
  const estimatedPayable = Math.max(0, deliveryPricing.postCouponSubtotal + effectiveDeliveryFee);
  // Pre-coupon delivery fee is used when evaluating free-delivery waiver coupons in CouponApplyBox
  const preCouponEstDeliveryFee = computeDeliveryPricing({
    itemsSellingSubtotal: subtotal,
    fulfillmentMode: 'STORE_DELIVERY',
    hasStoreOwnDelivery: Boolean(storeMeta?.hasOwnDelivery),
    storeDeliveryFee: Number(storeMeta?.deliveryFee || 0),
    freeDeliveryThreshold: freeMin,
  }).baseDeliveryFee;

  const persistCouponForCheckout = (res: CouponValidationResult | null) => {
    if (!cart?.storeId || typeof window === 'undefined') return;
    const key = `hylodirect:checkout-coupon:${cart.storeId}`;
    try {
      if (res?.valid && res.code) {
        window.sessionStorage.setItem(key, JSON.stringify(res));
      } else {
        window.sessionStorage.removeItem(key);
      }
    } catch {
      // sessionStorage optional
    }
  };

  const checkoutValidation = validateCheckoutState({
    locale,
    store: storeMeta,
    items: cart?.items || [],
    subtotal,
    liveStockByItemId: liveStockMap,
    appliedCoupon,
    couponError: appliedCoupon && !appliedCoupon.valid ? appliedCoupon.reason || 'Invalid coupon' : null,
    checkStep2: false,
  });
  const canProceedToCheckout = checkoutValidation.canAdvanceFromStep1;
  const affectedOutOfStockIds = new Set(
    checkoutValidation.step1Blockers.flatMap((b) => b.affectedItemIds || [])
  );

  const canToggleItems = Boolean(cart && cart.items.length >= 2);
  const defaultItemsOpen =
    affectedOutOfStockIds.size > 0 || (cart ? cart.items.length <= 2 : false);
  const showItemsOpen = !canToggleItems || (itemsExpanded ?? defaultItemsOpen);

  const writeIssueNotice =
    cartIssue === 'write' ? (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3"
      >
        <p className="min-w-0 flex-1 text-xs font-semibold text-amber-950 dark:text-amber-200">
          {isKn
            ? 'ಬುಟ್ಟಿ ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿದಿಲ್ಲ. ನಿಮ್ಮ ಬದಲಾವಣೆಗಳನ್ನು ಮರುಪ್ರಯತ್ನಿಸಿ.'
            : 'Cart changes are not saved on this device yet. Retry persistence.'}
        </p>
        <button
          type="button"
          onClick={retryCartStorage}
          className="inline-flex h-8 shrink-0 items-center rounded-xl border border-amber-800/30 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-amber-950 dark:text-amber-200"
        >
          {isKn ? 'ಮತ್ತೆ ಉಳಿಸಿ' : 'Retry save'}
        </button>
      </div>
    ) : null;

  const content = !cartReady ? (
    <div role="status" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
      <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 dark:border-slate-800 border-t-[#1E3A8A]" />
      <p className="mt-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
        {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…' : 'Loading your cart…'}
      </p>
    </div>
  ) : cartIssue && cartIssue !== 'write' ? (
    <section
      role="alert"
      className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-6 text-center"
    >
      <AlertCircle className="mx-auto h-8 w-8 text-amber-800 dark:text-amber-300" aria-hidden="true" />
      <h2 className="mt-3 text-base font-bold text-slate-950 dark:text-slate-50">
        {isKn ? 'ಉಳಿಸಿದ ಬುಟ್ಟಿಯನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ' : 'Your saved cart could not be read'}
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-700 dark:text-slate-300">
        {cartIssue === 'invalid'
          ? isKn
            ? 'ಹಾನಿಗೊಂಡ ಸ್ಥಳೀಯ ಬುಟ್ಟಿ ಡೇಟಾವನ್ನು ತೆರವುಗೊಳಿಸಲಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Invalid local cart data was cleared. Retry to confirm your cart is available.'
          : isKn
            ? 'ಬ್ರೌಸರ್ ಸಂಗ್ರಹಣೆ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Browser storage is currently unavailable. Please retry.'}
      </p>
      <button
        type="button"
        onClick={retryCartStorage}
        className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1E3A8A] px-5 text-sm font-bold text-white"
      >
        {isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}
      </button>
    </section>
  ) : !cart || totalCount === 0 ? (
    <div className="space-y-4">
      {writeIssueNotice}

      {/* Polished Empty Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs dark:border-slate-700 dark:bg-slate-800 sm:p-8">
        <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-blue-100/70 blur-[2px] dark:bg-blue-900/40"
          />
          <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#1E3A8A] ring-1 ring-blue-200/70 dark:bg-blue-950/70 dark:text-blue-300 dark:ring-blue-800/60">
            <ShoppingBag className="h-7 w-7" aria-hidden="true" />
          </span>
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-200">
          {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿ ಖಾಲಿಯಾಗಿದೆ' : 'Your cart is empty'}
        </h2>
        <p className="mx-auto mt-1 max-w-xs text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
          {isKn
            ? 'ನಿಮ್ಮ ಹತ್ತಿರದ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ತಾಜಾ ವಸ್ತುಗಳನ್ನು ಸೇರಿಸಿ — 15–30 ನಿಮಿಷಗಳಲ್ಲಿ ಡೆಲಿವರಿ.'
            : 'Discover trusted neighborhood shops near you and get essentials delivered fast.'}
        </p>
        <div className="mt-5 flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
          <Link
            href={`/${locale}/stores`}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-5 text-sm font-medium text-white shadow-xs transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400 sm:w-auto"
          >
            <span>{isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Browse local stores'}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
          {user && (
            <Link
              href={`/${locale}/orders`}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 sm:w-auto"
            >
              <PackageCheck className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
              <span>{isKn ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಿ' : 'View your orders'}</span>
            </Link>
          )}
        </div>
      </section>

      {/* Compact 3-Item Trust Strip (Pan-India, zero reads) */}
      <section
        aria-label={isKn ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಭರವಸೆ' : 'Shopping benefits'}
        className="grid grid-cols-3 gap-2"
      >
        {[
          {
            key: 'delivery',
            icon: Truck,
            label: isKn ? '15–30 ನಿ. ಡೆಲಿವರಿ' : '15–30 min delivery',
            tint: 'text-[#1E3A8A] bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300',
          },
          {
            key: 'price',
            icon: Tag,
            label: isKn ? 'ಅದೇ ಅಂಗಡಿ ಬೆಲೆ' : 'Same shop price',
            tint: 'text-amber-700 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300',
          },
          {
            key: 'pay',
            icon: Wallet,
            label: isKn ? 'ಒಪ್ಪಿದ ನಂತರ ಪಾವತಿ' : 'Pay after acceptance',
            tint: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300',
          },
        ].map(({ key, icon: TrustIcon, label, tint }) => (
          <div
            key={key}
            className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-2 py-3 text-center shadow-2xs dark:border-slate-700 dark:bg-slate-800"
          >
            <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${tint}`}>
              <TrustIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="mt-1.5 text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-300">
              {label}
            </span>
          </div>
        ))}
      </section>

      {/* Quick Categories Row (Static cached verticals — zero Firestore reads) */}
      <section className="space-y-2">
        <h3 className="px-0.5 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
          {isKn ? 'ತ್ವರಿತ ವಿಭಾಗಗಳು' : 'Quick categories'}
        </h3>
        <div className="flex flex-wrap gap-2">
          {STORE_VERTICALS.filter((v) => v.id !== 'all').map((v) => (
            <Link
              key={v.id}
              href={`/${locale}/stores?vertical=${encodeURIComponent(v.id)}`}
              className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 shadow-2xs transition hover:border-[#1E3A8A]/40 hover:bg-blue-50/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isKn ? v.labelKn : v.labelEn}
            </Link>
          ))}
        </div>
      </section>

      {/* Recently Viewed from localStorage (Zero Firestore reads; hidden when empty) */}
      {recentItems.length > 0 && (
        <section className="space-y-2">
          <h3 className="px-0.5 text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-400">
            {isKn ? 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದವು' : 'Recently viewed'}
          </h3>
          <div className="-mx-3 flex gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
            {recentItems.map((entry) => (
              <Link
                key={`${entry.storeId}:${entry.itemId}`}
                href={`/${locale}/store/${encodeURIComponent(entry.storeId)}/product/${encodeURIComponent(entry.itemId)}`}
                className="flex w-40 shrink-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs transition hover:border-[#1E3A8A]/40 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-500/60"
              >
                <p className="line-clamp-2 text-xs font-medium leading-snug text-slate-900 dark:text-slate-200">
                  {(isKn ? entry.nameKn : entry.nameEn) || entry.nameEn || entry.nameKn}
                </p>
                <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-300">
                  <span>{isKn ? 'ನೋಡಿ & ಸೇರಿಸಿ' : 'View & add'}</span>
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  ) : (
    <div className="space-y-2.5">
      {writeIssueNotice}

      {checkoutValidation.step1Blockers.map((blocker) => (
        <CheckoutBlockerBanner
          key={blocker.code}
          blocker={blocker}
          locale={locale}
          storeId={cart.storeId}
          onAction={(action) => {
            if (action === 'ADJUST_CART') {
              setItemsExpanded(true);
            } else if (action === 'CLEAR_COUPON') {
              setAppliedCoupon(null);
              persistCouponForCheckout(null);
            }
          }}
        />
      ))}

      {/* Compact Store Header Card + Emerald Threshold Strip */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981]">
              <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {sanitizeCustomerDisplayLabel(
                  (isKn ? cart.storeName.kn : cart.storeName.en) || cart.storeName.en,
                  isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
                )}
              </h2>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span className={`inline-flex items-center gap-1 font-bold ${storeAvail?.isOpen === false ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${storeAvail?.isOpen === false ? 'bg-rose-500' : 'bg-[#10B981]'}`} />
                  {storeAvail?.isOpen === false ? (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed') : isKn ? 'ತೆರೆದಿದೆ' : 'Open'}
                </span>
                <span aria-hidden="true">•</span>
                {(() => {
                  const cartEta = estimateOrderEta({
                    fulfillmentType: 'DELIVERY',
                    storeCoords: extractValidCoords(storeMeta?.place?.location),
                    addressCoords: cachedDeliveryCoords,
                    prepMinutes: storeMeta?.pickupPrepMinutes,
                    itemCount: countOrderItems(cart?.items),
                  });
                  return (
                    <span>
                      {tEta('etaPreviewLabel')}: ~{cartEta.etaMinMinutes}–{cartEta.etaMaxMinutes}m
                      {cartEta.etaSource === 'COORDS' && typeof cartEta.distanceKm === 'number'
                        ? ` · ${tEta('kmAway', { km: cartEta.distanceKm.toFixed(1) })}`
                        : ''}
                    </span>
                  );
                })()}
              </p>
            </div>
          </div>
          <Link
            href={`/${locale}/store/${encodeURIComponent(cart.storeId)}`}
            className="hd-hit-expand inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
          >
            + {isKn ? 'ಇನ್ನಷ್ಟು' : 'Add more'}
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-emerald-100 bg-emerald-50/75 px-3 py-1.5 text-[11px] dark:border-emerald-700/70 dark:bg-emerald-950/75">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981] dark:text-emerald-400" aria-hidden="true" />
            <span className="truncate">
              {deliveryWaivedByCoupon
                ? isKn
                  ? `${appliedCoupon?.code} ಮೂಲಕ ಉಚಿತ ಡೆಲಿವರಿ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ!`
                  : `Free delivery unlocked with ${appliedCoupon?.code}!`
                : effectiveDeliveryFee === 0 && freeUnlocked
                  ? isKn
                    ? 'ಈ ಆರ್ಡರ್‌ಗೆ ಉಚಿತ ಡೆಲಿವರಿ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ!'
                    : 'Free delivery unlocked on this order!'
                  : effectiveDeliveryFee > 0 && freeGap > 0
                    ? isKn
                      ? `ಉಚಿತ ಡೆಲಿವರಿಗೆ ಇನ್ನೂ ${formatInr(freeGap)}`
                      : `Add ${formatInr(freeGap)} more for free delivery`
                    : isKn
                      ? 'ಉಚಿತ ಅಂಗಡಿ ಪಿಕಪ್ ಲಭ್ಯ'
                      : 'Free counter self-pickup available'}
            </span>
          </span>
          <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 dark:bg-emerald-900/70 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:text-emerald-200">
            {isKn ? 'ಗುಪ್ತ ಶುಲ್ಕವಿಲ್ಲ' : 'No markups'}
          </span>
        </div>
      </section>

      {/* Collapsible Items Card (Fits Step 1 cleanly on a single viewport) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]">
        {canToggleItems ? (
          <button
            type="button"
            aria-expanded={showItemsOpen}
            onClick={() => setItemsExpanded((prev) => !(prev ?? defaultItemsOpen))}
            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex -space-x-1.5">
                {cart.items.slice(0, 3).map((item) => (
                  <div
                    key={item.storeItemId}
                    className="h-8 w-8 overflow-hidden rounded-lg border border-white bg-slate-50 dark:bg-slate-800/80 ring-1 ring-slate-200/80 dark:ring-slate-700"
                  >
                    {item.imageUrl ? (
                      <SmoothImage
                        src={item.imageUrl}
                        fallbackSrc="/assets/placeholders/products/default-product.svg"
                        alt=""
                        className="h-full w-full"
                        imageClassName="object-contain p-0.5"
                      />
                    ) : (
                      <ShoppingBag className="m-auto h-4 w-4 text-slate-400" />
                    )}
                  </div>
                ))}
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                  {formatItemCount(totalCount, locale)} · {formatInr(subtotal)}
                </p>
                <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {showItemsOpen
                    ? isKn ? 'ಪ್ರಮಾಣ ಬದಲಿಸಲು − / + ಬಳಸಿ' : 'Tap − / + to adjust quantities'
                    : isKn ? 'ವಸ್ತುಗಳನ್ನು ನೋಡಲು / ಬದಲಿಸಲು ಒತ್ತಿ' : 'Tap to view or edit items'}
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
              <span>{showItemsOpen ? (isKn ? 'ಮುಚ್ಚಿ' : 'Hide') : isKn ? 'ತೋರಿಸಿ' : 'Edit'}</span>
              {showItemsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </span>
          </button>
        ) : (
          <div className="flex w-full items-center gap-2 px-3 py-2.5">
            <div className="flex -space-x-1.5">
              {cart.items.slice(0, 1).map((item) => (
                <div
                  key={item.storeItemId}
                  className="h-8 w-8 overflow-hidden rounded-lg border border-white bg-slate-50 dark:bg-slate-800/80 ring-1 ring-slate-200/80 dark:ring-slate-700"
                >
                  {item.imageUrl ? (
                    <SmoothImage
                      src={item.imageUrl}
                      fallbackSrc="/assets/placeholders/products/default-product.svg"
                      alt=""
                      className="h-full w-full"
                      imageClassName="object-contain p-0.5"
                    />
                  ) : (
                    <ShoppingBag className="m-auto h-4 w-4 text-slate-400" />
                  )}
                </div>
              ))}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                {formatItemCount(totalCount, locale)} · {formatInr(subtotal)}
              </p>
              <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isKn ? 'ಪ್ರಮಾಣ ಬದಲಿಸಲು − / + ಬಳಸಿ' : 'Tap − / + to adjust quantities'}
              </p>
            </div>
          </div>
        )}

        {showItemsOpen && (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {cart.items.map((item) => {
              const name = sanitizeCustomerDisplayLabel(
                (isKn ? item.name.kn : item.name.en) || item.name.en,
                isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
              );
              const productHref =
                item.isCombo && item.bundleId
                  ? `/${locale}/store/${encodeURIComponent(cart.storeId)}#bundle-${encodeURIComponent(item.bundleId)}`
                  : item.storeItemId
                    ? `/${locale}/store/${encodeURIComponent(cart.storeId)}/product/${encodeURIComponent(item.storeItemId)}`
                    : null;
              const thumbContent = item.imageUrl ? (
                <SmoothImage
                  src={item.imageUrl}
                  fallbackSrc="/assets/placeholders/products/default-product.svg"
                  alt=""
                  className="h-full w-full"
                  imageClassName="object-contain p-0.5"
                />
              ) : (
                <ShoppingBag className="m-auto h-5 w-5 text-slate-400" />
              );
              const itemSavings = Math.max(0, (item.mrp - item.sellingPrice) * item.qty);

              return (
                <li
                  key={item.storeItemId}
                  className={`px-3 py-2.5 ${affectedOutOfStockIds.has(item.storeItemId) ? 'bg-rose-50/60 dark:bg-rose-950/45' : ''}`}
                >
                  <div className="flex items-start gap-2.5">
                    {productHref ? (
                      <Link
                        href={productHref}
                        className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
                      >
                        {thumbContent}
                      </Link>
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80">
                        <ShoppingBag className="h-5 w-5 text-slate-400" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="line-clamp-1 text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
                            {name}
                          </h3>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {item.isCombo
                              ? isKn
                                ? `ಕಾಂಬೊ · ${formatItemCount(item.bundleConstituents?.length || 0, locale)}`
                                : `Combo · ${formatItemCount(item.bundleConstituents?.length || 0, locale)}`
                              : item.unit}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            removeItem(item.storeItemId);
                          }}
                          aria-label={isKn ? `${name} ತೆಗೆದುಹಾಕಿ` : `Remove ${name}`}
                          className="hd-hit-expand inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 dark:hover:bg-rose-900/35 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="whitespace-nowrap text-xs font-extrabold text-slate-950 dark:text-slate-50 tabular-nums sm:text-sm">
                            {formatInr(item.sellingPrice * item.qty)}
                          </span>
                          {item.mrp > item.sellingPrice && (
                            <>
                              <span className="whitespace-nowrap text-[11px] text-slate-400 line-through tabular-nums">
                                {formatInr(item.mrp * item.qty)}
                              </span>
                              <span className="whitespace-nowrap rounded bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                {isKn ? `${formatInr(itemSavings)} ಉಳಿತಾಯ` : `Save ${formatInr(itemSavings)}`}
                              </span>
                            </>
                          )}
                        </div>

                        <div
                          className="inline-flex h-7 shrink-0 items-center rounded-full border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              updateQty(item.storeItemId, -1);
                            }}
                            aria-label={isKn ? `${name} ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ` : `Decrease ${name} quantity`}
                            className="hd-hit-expand inline-flex h-7 w-7 items-center justify-center rounded-l-full text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span aria-live="polite" className="min-w-4 text-center text-xs font-extrabold text-slate-950 dark:text-slate-50 tabular-nums">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              updateQty(item.storeItemId, 1);
                            }}
                            aria-label={isKn ? `${name} ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ` : `Increase ${name} quantity`}
                            className="hd-hit-expand inline-flex h-7 w-7 items-center justify-center rounded-r-full text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Collapsible Coupons Section inside Soft Warm Gold/Cream Container */}
      <div className="rounded-2xl border border-amber-200/70 dark:border-amber-800/60 bg-[#FEF9EC] dark:bg-amber-950/35 p-2 sm:p-2.5">
        <CouponApplyBox
          locale={locale}
          subtotal={subtotal}
          deliveryFee={preCouponEstDeliveryFee}
          pincode={storeMeta?.pincodes?.[0] || '581205'}
          items={cart.items.map((item) => ({
            storeItemId: item.storeItemId,
            qty: item.qty,
            sellingPrice: item.sellingPrice,
            isCombo: Boolean(item.isCombo),
          }))}
          appliedCoupon={appliedCoupon}
          onApply={(res) => {
            setAppliedCoupon(res);
            persistCouponForCheckout(res);
          }}
          onClear={() => {
            setAppliedCoupon(null);
            persistCouponForCheckout(null);
          }}
        />
      </div>

      {/* Compact Order Summary Card */}
      <section className="space-y-2 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]">
        <div className="flex items-center gap-2 text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
          <Receipt className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
          <h2>{isKn ? 'ಆರ್ಡರ್ ಸಾರಾಂಶ' : 'Order Summary'}</h2>
        </div>

        <div className="space-y-1 text-xs">
          {(() => {
            const totalMrp = subtotal + totalSavings;
            const totalOrderSavings = totalSavings + couponItemDiscount + couponDeliveryWaiver;
            return (
              <>
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>
                    {totalSavings > 0
                      ? isKn
                        ? `ವಸ್ತುಗಳ ಮೊತ್ತ (MRP · ${formatItemCount(totalCount, locale)})`
                        : `Items total (MRP · ${formatItemCount(totalCount, locale)})`
                      : isKn
                        ? `ವಸ್ತುಗಳ ಮೊತ್ತ (${formatItemCount(totalCount, locale)})`
                        : `Items total (${formatItemCount(totalCount, locale)})`}
                  </span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatInr(totalMrp)}
                  </span>
                </div>
                {totalSavings > 0 && (
                  <div className="flex items-center justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>{isKn ? 'ವಸ್ತುಗಳ ರಿಯಾಯಿತಿ' : 'Item discount'}</span>
                    <span className="whitespace-nowrap font-extrabold tabular-nums">
                      {formatInr(-totalSavings)}
                    </span>
                  </div>
                )}
                {couponItemDiscount > 0 && (
                  <div className="flex items-center justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>
                      {isKn ? 'ಕೂಪನ್ ರಿಯಾಯಿತಿ' : 'Coupon discount'}{' '}
                      <span className="font-code-id">({appliedCoupon?.code})</span>
                    </span>
                    <span className="whitespace-nowrap font-extrabold tabular-nums">
                      {formatInr(-couponItemDiscount)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>{isKn ? 'ಡೆಲಿವರಿ / ಪಿಕಪ್' : 'Delivery / Pickup'}</span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                    {couponDeliveryWaiver > 0 ? (
                      <>
                        <span className="mr-1 font-medium text-slate-400 line-through">
                          {formatInr(estDeliveryFee)}
                        </span>
                        {isKn ? 'ಉಚಿತ' : 'FREE'}
                      </>
                    ) : freeUnlocked || !storeMeta?.hasOwnDelivery ? (
                      isKn ? 'ಉಚಿತ' : 'FREE'
                    ) : (
                      <span className="text-slate-900 dark:text-slate-100">{formatInr(effectiveDeliveryFee)}</span>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between border-t border-dashed border-slate-200 dark:border-slate-800 pt-2 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  <span>{isKn ? 'ಅಂದಾಜು ಒಟ್ಟು' : 'Estimated total'}</span>
                  <span className="whitespace-nowrap text-base tabular-nums">
                    {formatInr(estimatedPayable)}
                  </span>
                </div>

                {totalOrderSavings > 0 && (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200/90 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300">
                    <span aria-hidden="true">🎉</span>
                    <span>
                      {isKn
                        ? `ಈ ಆರ್ಡರ್‌ನಲ್ಲಿ ನೀವು ${formatInr(totalOrderSavings)} ಉಳಿಸುತ್ತೀರಿ`
                        : `You save ${formatInr(totalOrderSavings)} on this order`}
                    </span>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-blue-200/80 dark:border-blue-800/60 bg-[#EFF6FF] dark:bg-blue-950/45 px-2.5 py-1.5 text-[11px] font-semibold text-[#1E3A8A] dark:text-blue-300">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
          <span>
            {isKn
              ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಮೂಲಕ ಪಾವತಿಸಿ.'
              : 'Pay via UPI only after the store accepts.'}
          </span>
        </div>
      </section>
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#F8FAFC] dark:bg-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-3.5 sm:h-14 sm:px-6">
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <HyloDirectLogo className="h-7 w-7 shrink-0 sm:h-8 sm:w-8" />
            <span className="text-sm font-extrabold tracking-tight text-[#1E3A8A] dark:text-blue-300 sm:text-base">
              Hylo<span className="text-[#F59E0B]">Direct</span>
            </span>
          </Link>
        </div>
      </header>

      {/* Persistent 3-Step Horizontal Stepper (Step 1 Active) */}
      {totalCount > 0 && (
        <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2">
          <div className="mx-auto max-w-md">
            <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-1.5">
              <div className="flex flex-col items-center gap-0.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#F59E0B] bg-amber-50 dark:bg-amber-950/40 text-[11px] font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  1
                </span>
                <span className="whitespace-nowrap text-[10px] font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  {isKn ? '1. ಬುಟ್ಟಿ & ಕೂಪನ್' : '1. Cart & Coupons'}
                </span>
              </div>
              <div className="h-0.5 rounded-full bg-slate-200 dark:bg-slate-700" />
              {canProceedToCheckout ? (
                <Link href={`/${locale}/checkout`} className="flex flex-col items-center gap-0.5">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold text-slate-400">
                    2
                  </span>
                  <span className="whitespace-nowrap text-[10px] font-semibold text-slate-400">
                    {isKn ? '2. ಡೆಲಿವರಿ' : '2. Delivery'}
                  </span>
                </Link>
              ) : (
                <div aria-disabled="true" className="flex flex-col items-center gap-0.5 opacity-60">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-400">
                    2
                  </span>
                  <span className="whitespace-nowrap text-[10px] font-semibold text-slate-400">
                    {isKn ? '2. ಡೆಲಿವರಿ' : '2. Delivery'}
                  </span>
                </div>
              )}
              <div className="h-0.5 rounded-full bg-slate-200 dark:bg-slate-700" />
              <div className="flex flex-col items-center gap-0.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-[11px] font-bold text-slate-400">
                  3
                </span>
                <span className="whitespace-nowrap text-[10px] font-semibold text-slate-400">
                  {isKn ? '3. ದೃಢೀಕರಣ' : '3. Review'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-2.5 px-3 py-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-baseline justify-between gap-2">
          <h1 className="text-lg font-extrabold tracking-tight text-slate-950 dark:text-slate-50">
            {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿ' : 'Your Cart'}
          </h1>
          {totalCount > 0 && (
            <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>{formatItemCount(totalCount, locale)}</span>
              <BadgeCheck className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
              <span>{isKn ? 'ಪರಿಶೀಲಿತ ಅಂಗಡಿ' : 'verified store'}</span>
            </p>
          )}
        </div>
        {content}
      </main>

      {/* Unified Sticky Bottom Action Bar (Same across Steps 1, 2, 3 — no 5-tab dock) */}
      {totalCount > 0 && cart && (
        <div
          role="region"
          aria-label={isKn ? 'ಚೆಕ್‌ಔಟ್ ಕ್ರಿಯೆಗಳು' : 'Checkout actions'}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 px-3 pt-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] shadow-[0_-6px_20px_-14px_rgba(15,23,42,0.22)] backdrop-blur-md"
        >
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                {formatInr(estimatedPayable)}
              </p>
              <p className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {formatItemCount(totalCount, locale)}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href={`/${locale}/store/${encodeURIComponent(cart.storeId)}`}
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isKn ? 'ಅಂಗಡಿ' : 'Shop'}</span>
              </Link>
              {canProceedToCheckout ? (
                <Link
                  href={`/${locale}/checkout`}
                  className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F]"
                >
                  <span>{isKn ? 'ಮುಂದುವರಿಯಿರಿ' : 'Continue'}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex min-h-[44px] cursor-not-allowed items-center gap-1.5 whitespace-nowrap rounded-xl bg-slate-200 dark:bg-slate-700 px-4 text-xs font-extrabold text-slate-500 dark:text-slate-400"
                >
                  <span>{isKn ? 'ಮುಂದುವರಿಯಿರಿ' : 'Continue'}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
