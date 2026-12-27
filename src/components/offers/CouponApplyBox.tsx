'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { formatInr } from '@/lib/format/currency';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';
import { evaluateOfferActiveWindow } from '@/lib/offers/coupon-active';
import type { PublicCouponCard } from '@/types/promotional-offers';
import { CopyChip } from '@/components/ui/glass-controls';

interface CouponApplyBoxProps {
  locale?: 'en' | 'kn';
  subtotal: number;
  deliveryFee?: number;
  pincode?: string | null;
  items?: Array<{ storeItemId: string; qty: number; isCombo?: boolean; sellingPrice?: number }>;
  appliedCoupon?: CouponValidationResult | null;
  defaultExpanded?: boolean;
  onApply: (result: CouponValidationResult) => void;
  onClear: () => void;
}

function getCsrfCookie(): string {
  if (typeof document === 'undefined') return '';
  const prefix = 'hylo_csrf=';
  const entry = document.cookie.split('; ').find((c) => c.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : '';
}

function evaluateCouponHint(
  coupon: PublicCouponCard,
  params: {
    eligibleSubtotal: number;
    hasOnlyCombos: boolean;
    deliveryFee: number;
    isKn: boolean;
  }
): { eligible: boolean; helperText: string; badgeText?: string } {
  const { eligibleSubtotal, hasOnlyCombos, deliveryFee, isKn } = params;

  const scheduleCheck = evaluateOfferActiveWindow({
    status: 'live',
    schedule: { endAt: coupon.endAt },
  });
  if (scheduleCheck.state === 'expired') {
    return {
      eligible: false,
      badgeText: isKn ? 'ಅವಧಿ ಮುಗಿದಿದೆ' : 'Expired',
      helperText: isKn ? 'ಈ ಕೂಪನ್ ಅವಧಿ ಮುಗಿದಿದೆ' : 'This coupon has expired',
    };
  }
  if (scheduleCheck.state === 'upcoming' && scheduleCheck.startMs !== null) {
    const startLabel = new Date(scheduleCheck.startMs).toLocaleDateString(
      isKn ? 'kn-IN' : 'en-IN',
      { day: 'numeric', month: 'short' }
    );
    return {
      eligible: false,
      badgeText: isKn ? `${startLabel} ರಂದು ಪ್ರಾರಂಭ` : `Starts ${startLabel}`,
      helperText: isKn ? `${startLabel} ರಂದು ಪ್ರಾರಂಭವಾಗುತ್ತದೆ` : `Starts ${startLabel}`,
    };
  }

  if (hasOnlyCombos) {
    return {
      eligible: false,
      helperText: isKn
        ? 'ಕಾಂಬೊ/ಬಂಡಲ್‌ಗಳಿಗೆ ಅನ್ವಯಿಸುವುದಿಲ್ಲ'
        : 'Not applicable to combo-only carts',
    };
  }

  if (coupon.discountType === 'free_delivery' && deliveryFee <= 0) {
    return {
      eligible: false,
      helperText: isKn
        ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗೆ ಡೆಲಿವರಿ ಈಗಾಗಲೇ ಉಚಿತವಾಗಿದೆ'
        : 'Delivery is already free on this order',
    };
  }

  if (coupon.minOrderValue > 0 && eligibleSubtotal < coupon.minOrderValue) {
    const shortfall = Math.ceil(coupon.minOrderValue - eligibleSubtotal);
    return {
      eligible: false,
      helperText: isKn
        ? `ಅನ್‌ಲಾಕ್ ಮಾಡಲು ಇನ್ನೂ ${formatInr(shortfall)} ಸಾಮಾನು ಸೇರಿಸಿ (ಕನಿಷ್ಠ ${formatInr(coupon.minOrderValue)})`
        : `Add items worth ${formatInr(shortfall)} more to unlock (min ${formatInr(coupon.minOrderValue)})`,
    };
  }

  if (coupon.discountType === 'percent' && coupon.discountValue > 0) {
    return {
      eligible: true,
      helperText: isKn
        ? `${coupon.discountValue}% ರಿಯಾಯಿತಿ${coupon.minOrderValue > 0 ? ` · ಕನಿಷ್ಠ ${formatInr(coupon.minOrderValue)}` : ''}`
        : `${coupon.discountValue}% off${coupon.minOrderValue > 0 ? ` · Min order ${formatInr(coupon.minOrderValue)}` : ''}`,
    };
  }

  if (coupon.discountType === 'free_delivery') {
    return {
      eligible: true,
      helperText: isKn ? 'ಉಚಿತ ಡೆಲಿವರಿ ಆಫರ್' : 'Free delivery waiver',
    };
  }

  return {
    eligible: true,
    helperText:
      coupon.discountValue > 0
        ? isKn
          ? `ಫ್ಲಾಟ್ ${formatInr(coupon.discountValue)} ರಿಯಾಯಿತಿ${coupon.minOrderValue > 0 ? ` · ಕನಿಷ್ಠ ${formatInr(coupon.minOrderValue)}` : ''}`
          : `Flat ${formatInr(coupon.discountValue)} off${coupon.minOrderValue > 0 ? ` · Min order ${formatInr(coupon.minOrderValue)}` : ''}`
        : coupon.subtitle,
  };
}

export function CouponApplyBox({
  locale = 'en',
  subtotal,
  deliveryFee = 0,
  pincode = '581205',
  items = [],
  appliedCoupon,
  defaultExpanded = false,
  onApply,
  onClear,
}: CouponApplyBoxProps) {
  const isKn = locale === 'kn';
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [codeInput, setCodeInput] = useState(appliedCoupon?.code || '');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [availableCoupons, setAvailableCoupons] = useState<PublicCouponCard[]>([]);
  const [termsCoupon, setTermsCoupon] = useState<PublicCouponCard | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      audience: 'customer',
      placement: 'customer_landing_carousel',
      locale,
      includeCoupons: '1',
    });
    if (pincode) params.set('pincode', pincode);

    fetch(`/api/v1/offers/public?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { coupons?: PublicCouponCard[] } | null) => {
        if (!active || !Array.isArray(data?.coupons)) return;
        setAvailableCoupons(data.coupons);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [locale, pincode]);

  const { eligibleSubtotal, hasOnlyCombos } = useMemo(() => {
    if (!items || items.length === 0) {
      return { eligibleSubtotal: subtotal, hasOnlyCombos: false };
    }
    let individualCount = 0;
    let individualSum = 0;
    let sawPrice = false;
    for (const item of items) {
      const isBundle = Boolean(item.isCombo) || String(item.storeItemId || '').startsWith('bnd_');
      if (!isBundle) {
        individualCount += 1;
        if (typeof item.sellingPrice === 'number') {
          sawPrice = true;
          individualSum += Math.max(0, item.sellingPrice) * Math.max(1, item.qty || 1);
        }
      }
    }
    return {
      eligibleSubtotal: sawPrice ? individualSum : subtotal,
      hasOnlyCombos: individualCount === 0,
    };
  }, [items, subtotal]);

  const evaluatedCoupons = useMemo(() => {
    return availableCoupons
      .map((coupon) => ({
        coupon,
        ...evaluateCouponHint(coupon, {
          eligibleSubtotal,
          hasOnlyCombos,
          deliveryFee,
          isKn,
        }),
      }))
      .sort((a, b) => Number(b.eligible) - Number(a.eligible));
  }, [availableCoupons, eligibleSubtotal, hasOnlyCombos, deliveryFee, isKn]);

  const eligibleCount = evaluatedCoupons.filter((c) => c.eligible).length;

  const validateCode = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;
    if (appliedCoupon?.valid && appliedCoupon.code === clean) return;

    setChecking(true);
    setErrorMsg(null);
    try {
      const csrf = getCsrfCookie();
      const res = await fetch('/api/v1/offers/validate-coupon', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify({
          code: clean,
          subtotal,
          deliveryFee,
          pincode,
          locale,
          items,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (CouponValidationResult & { error?: string })
        | null;

      if (!data) {
        setErrorMsg(
          isKn
            ? 'ಕೂಪನ್ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : "We couldn't verify this coupon right now. Please try again."
        );
        return;
      }

      if (!data.valid) {
        setErrorMsg(
          data.reason ||
            data.error ||
            (isKn
              ? 'ಈ ಕೂಪನ್ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
              : "We couldn't verify this coupon right now. Please try again.")
        );
        return;
      }

      setCodeInput(clean);
      onApply(data);
    } catch {
      setErrorMsg(
        isKn
          ? 'ಕೂಪನ್ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : "We couldn't verify this coupon right now. Please try again."
      );
    } finally {
      setChecking(false);
    }
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    await validateCode(codeInput);
  };

  const savedTotal = appliedCoupon?.valid
    ? appliedCoupon.totalSavingsAmount ??
      (appliedCoupon.waivesDelivery || appliedCoupon.discountType === 'free_delivery'
        ? Math.max(0, Number(appliedCoupon.deliveryDiscountAmount ?? deliveryFee))
        : Math.max(0, Number(appliedCoupon.itemDiscountAmount ?? appliedCoupon.discountAmount ?? 0)))
    : 0;

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]">
        {/* Collapsed-by-default Accordion Header Row */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="flex min-h-[38px] min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                appliedCoupon?.valid
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-[#10B981]'
                  : 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
              }`}
            >
              {appliedCoupon?.valid ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Tag className="h-4 w-4" aria-hidden="true" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              {appliedCoupon?.valid ? (
                <>
                  <p className="truncate text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                    {isKn ? 'ಅನ್ವಯಿಸಲಾಗಿದೆ:' : 'Applied:'}{' '}
                    <span className="font-code-id">{appliedCoupon.code}</span>{' '}
                    <span className="text-emerald-700 dark:text-emerald-300">({formatInr(-savedTotal)})</span>
                  </p>
                  <p className="truncate text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {appliedCoupon.excludedBundlesSubtotal && appliedCoupon.excludedBundlesSubtotal > 0
                      ? isKn
                        ? `ಕಾಂಬೊ ಹೊರತುಪಡಿಸಿ ${formatInr(appliedCoupon.eligibleSubtotal || 0)} ಸಾಮಾನುಗಳಿಗೆ`
                        : `Applied to ${formatInr(appliedCoupon.eligibleSubtotal || 0)} individual items`
                      : appliedCoupon.campaignName || (isKn ? 'ಕೂಪನ್ ಉಳಿತಾಯ ಸಕ್ರಿಯ' : 'Savings applied to your order')}
                  </p>
                </>
              ) : (
                <>
                  <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                    {isKn ? 'ಕೂಪನ್ ಅನ್ವಯಿಸಿ' : 'Apply Coupon'}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {availableCoupons.length > 0
                      ? isKn
                        ? `${availableCoupons.length} ಲಭ್ಯ (${eligibleCount} ಅರ್ಹ)`
                        : `${availableCoupons.length} available${eligibleCount < availableCoupons.length ? ` · ${eligibleCount} eligible` : ''}`
                      : isKn
                        ? 'ಪ್ರೋಮೋ ಕೋಡ್ ಇದ್ದರೆ ನಮೂದಿಸಿ'
                        : 'Have a promo code? Tap to enter'}
                  </p>
                </>
              )}
            </div>

            {expanded ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            )}
          </button>

          {appliedCoupon?.valid && (
            <button
              type="button"
              onClick={() => {
                setCodeInput('');
                setErrorMsg(null);
                onClear();
              }}
              aria-label={isKn ? 'ಕೂಪನ್ ತೆಗೆದುಹಾಕಿ' : 'Remove coupon'}
              className="hd-hit-expand inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 px-2 text-[11px] font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
            >
              <span>{isKn ? 'ತೆಗೆಯಿರಿ' : 'Remove'}</span>
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Expanded Body */}
        {expanded && (
          <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 p-3.5">
            {appliedCoupon?.valid && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/55 px-3 py-2 text-xs">
                <span className="font-bold text-emerald-900 dark:text-emerald-200">
                  {isKn ? `ನೀವು ${formatInr(savedTotal)} ಉಳಿಸಿದ್ದೀರಿ` : `You're saving ${formatInr(savedTotal)} with ${appliedCoupon.code}`}
                </span>
                <CopyChip
                  value={appliedCoupon.code || ''}
                  locale={locale}
                  label={isKn ? 'ನಕಲಿಸಿ' : 'Copy'}
                  className="!min-h-7 h-7 px-2"
                />
              </div>
            )}

            <form onSubmit={handleApply} className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Tag className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value.toUpperCase());
                    setErrorMsg(null);
                  }}
                  placeholder={isKn ? 'ಕೂಪನ್ ಕೋಡ್ ನಮೂದಿಸಿ' : 'Enter coupon code'}
                  className="font-code-id h-10 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pr-3 pl-8 text-base font-bold uppercase text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] sm:text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={checking || !codeInput.trim()}
                className="h-10 shrink-0 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-[#F59E0B] transition hover:bg-[#14295F] disabled:cursor-not-allowed disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400"
              >
                {checking ? (isKn ? 'ಪರಿಶೀಲುತ್ತಿದೆ…' : 'Checking…') : isKn ? 'ಅನ್ವಯಿಸಿ' : 'Apply'}
              </button>
            </form>

            {errorMsg && (
              <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/55 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
                {errorMsg}
              </p>
            )}

            {evaluatedCoupons.length > 0 && (
              <div className="space-y-2">
                <p className="inline-flex items-center gap-1 text-[11px] font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  <Sparkles className="h-3 w-3 text-[#F59E0B]" />
                  {isKn ? 'ಎಲ್ಲಾ ಕೂಪನ್‌ಗಳು' : 'Available & Upcoming Coupons'}
                </p>

                <div className="space-y-2">
                  {evaluatedCoupons.map(({ coupon, eligible, helperText, badgeText }) => {
                    const isApplied = appliedCoupon?.valid && appliedCoupon.code === coupon.code;
                    return (
                      <div
                        key={coupon.campaignId}
                        className={`rounded-xl border p-2.5 transition ${
                          isApplied
                            ? 'border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/75 dark:bg-emerald-950/45'
                            : eligible
                              ? 'border-dashed border-[#1E3A8A]/40 dark:border-blue-600/50 bg-white dark:bg-slate-900'
                              : 'border-dashed border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/55 opacity-85'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`font-code-id rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
                                  eligible
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-[#1E3A8A] dark:text-blue-300 ring-1 ring-amber-200 dark:ring-amber-700/60'
                                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {coupon.code}
                              </span>
                              <span
                                className={`text-xs font-extrabold ${
                                  eligible ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {coupon.title}
                              </span>
                              {badgeText && (
                                <span className="rounded-md bg-slate-200/90 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                  {badgeText}
                                </span>
                              )}
                            </div>
                            <p
                              className={`text-[11px] font-semibold ${
                                eligible ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {helperText}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            {isApplied ? (
                              <span className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/45 px-2 text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                {isKn ? 'ಸಕ್ರಿಯ' : 'Applied'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={!eligible || checking}
                                onClick={() => void validateCode(coupon.code)}
                                className={`hd-hit-expand h-7 rounded-lg px-2.5 text-[11px] font-extrabold transition ${
                                  eligible
                                    ? 'bg-[#1E3A8A] text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50'
                                    : 'cursor-not-allowed bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {isKn ? 'ಅನ್ವಯಿಸಿ' : 'Apply'}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setTermsCoupon(coupon)}
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#1E3A8A] dark:text-blue-300 underline-offset-2 hover:underline"
                            >
                              <FileText className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>T&amp;C</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Coupon Terms & Conditions Sheet */}
      {termsCoupon && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="coupon-terms-title"
          className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setTermsCoupon(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="min-w-0">
                <p className="font-code-id text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  {termsCoupon.code}
                </p>
                <h3 id="coupon-terms-title" className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  {isKn ? 'ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು' : 'Terms & Conditions'}
                </h3>
              </div>
              <button
                type="button"
                aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                onClick={() => setTermsCoupon(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-300">
              {termsCoupon.terms ? (
                <p className="leading-relaxed whitespace-pre-line">{termsCoupon.terms}</p>
              ) : null}

              <ul className="list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                {termsCoupon.minOrderValue > 0 && (
                  <li>
                    {isKn
                      ? `ಕನಿಷ್ಠ ಆರ್ಡರ್ ಮೌಲ್ಯ: ${formatInr(termsCoupon.minOrderValue)}`
                      : `Minimum order value must be ${formatInr(termsCoupon.minOrderValue)}.`}
                  </li>
                )}
                {termsCoupon.newUserOnly && (
                  <li>
                    {isKn
                      ? 'ಮೊದಲ ಆರ್ಡರ್‌ಗೆ ಮಾತ್ರ ಮಾನ್ಯವಾಗಿದೆ.'
                      : 'Valid on your first qualifying order only.'}
                  </li>
                )}
                <li>
                  {isKn
                    ? 'ಕಾಂಬೊಗಳು ಮತ್ತು ಬಂಡಲ್‌ಗಳಿಗೆ ಕೂಪನ್‌ಗಳು ಅನ್ವಯಿಸುವುದಿಲ್ಲ.'
                    : 'Applies to individual items only (combos & bundles excluded).'}
                </li>
                {termsCoupon.endAt && !Number.isNaN(Date.parse(termsCoupon.endAt)) && (
                  <li>
                    {isKn ? 'ಮಾನ್ಯ ಅವಧಿ:' : 'Valid until:'}{' '}
                    {new Date(termsCoupon.endAt).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </li>
                )}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setTermsCoupon(null)}
              className="mt-4 min-h-[42px] w-full rounded-xl bg-[#1E3A8A] text-xs font-extrabold text-[#F59E0B]"
            >
              {isKn ? 'ಸರಿ' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
