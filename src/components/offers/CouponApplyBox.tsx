'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Sparkles, Tag, X } from 'lucide-react';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';
import type { PublicOfferCard } from '@/types/promotional-offers';
import { CopyChip } from '@/components/ui/glass-controls';

interface CouponApplyBoxProps {
  locale?: 'en' | 'kn';
  subtotal: number;
  deliveryFee?: number;
  pincode?: string | null;
  items?: Array<{ storeItemId: string; qty: number; isCombo?: boolean }>;
  appliedCoupon?: CouponValidationResult | null;
  onApply: (result: CouponValidationResult) => void;
  onClear: () => void;
}

function getCsrfCookie(): string {
  if (typeof document === 'undefined') return '';
  const prefix = 'hylo_csrf=';
  const entry = document.cookie.split('; ').find((c) => c.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : '';
}

export function CouponApplyBox({
  locale = 'en',
  subtotal,
  deliveryFee = 0,
  pincode = '581205',
  items = [],
  appliedCoupon,
  onApply,
  onClear,
}: CouponApplyBoxProps) {
  const isKn = locale === 'kn';
  const [codeInput, setCodeInput] = useState(appliedCoupon?.code || '');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [availableCoupons, setAvailableCoupons] = useState<PublicOfferCard[]>([]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      audience: 'customer',
      placement: 'customer_landing_carousel',
      locale,
    });
    if (pincode) params.set('pincode', pincode);

    fetch(`/api/v1/offers/public?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { offers?: PublicOfferCard[] } | null) => {
        if (!active || !data?.offers) return;
        setAvailableCoupons(data.offers.filter((o) => Boolean(o.couponCode)));
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [locale, pincode]);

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

  if (appliedCoupon?.valid) {
    const savedTotal =
      appliedCoupon.totalSavingsAmount ??
      (appliedCoupon.waivesDelivery || appliedCoupon.discountType === 'free_delivery'
        ? Math.max(0, Number(appliedCoupon.deliveryDiscountAmount ?? deliveryFee))
        : Math.max(0, Number(appliedCoupon.itemDiscountAmount ?? appliedCoupon.discountAmount ?? 0)));
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-3.5 py-3 text-xs">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <div className="min-w-0">
            <p className="font-extrabold text-emerald-900">
              {appliedCoupon.code} — {isKn ? `₹${savedTotal} ಉಳಿತಾಯ` : `Saved ₹${savedTotal}`}
            </p>
            <p className="text-xs text-emerald-700">
              {appliedCoupon.reason || appliedCoupon.campaignName}
            </p>
            {appliedCoupon.excludedBundlesSubtotal && appliedCoupon.excludedBundlesSubtotal > 0 ? (
              <p className="mt-0.5 text-[11px] font-medium text-emerald-800/90">
                {isKn
                  ? `ಕಾಂಬೊಗಳು ಪ್ರತ್ಯೇಕ (₹${appliedCoupon.excludedBundlesSubtotal}); ₹${appliedCoupon.eligibleSubtotal || 0} ಸಾಮಾನುಗಳಿಗೆ ಅನ್ವಯಿಸಲಾಗಿದೆ.`
                  : `Combos excluded (₹${appliedCoupon.excludedBundlesSubtotal}); applied to ₹${appliedCoupon.eligibleSubtotal || 0} individual items.`}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <CopyChip
            value={appliedCoupon.code || ''}
            locale={locale}
            label={isKn ? 'ಕೋಡ್ ನಕಲಿಸಿ' : 'Copy code'}
            className="min-h-11 px-2.5"
          />
          <button
            type="button"
            onClick={() => {
              setCodeInput('');
              setErrorMsg(null);
              onClear();
            }}
            aria-label={isKn ? 'ಕೂಪನ್ ತೆಗೆದುಹಾಕಿ' : 'Remove coupon'}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            <span>{isKn ? 'ತೆಗೆಯಿರಿ' : 'Remove'}</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
      <form onSubmit={handleApply} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Tag className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            value={codeInput}
            onChange={(e) => {
              setCodeInput(e.target.value.toUpperCase());
              setErrorMsg(null);
            }}
            placeholder={isKn ? 'ಪ್ರೋಮೋ ಕೋಡ್ ನಮೂದಿಸಿ (ಉದಾ: TEST50)' : 'Promo code (e.g. TEST50)'}
            className="font-code-id w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-8 text-xs font-bold uppercase text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
          />
        </div>
        <button
          type="submit"
          disabled={checking || !codeInput.trim()}
          className="rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-[#F59E0B] transition hover:bg-[#1E3A8A]/95 disabled:opacity-40"
        >
          {checking ? (isKn ? 'ಪರಿಶೀಲುತ್ತಿದೆ...' : 'Checking...') : isKn ? 'ಅನ್ವಯಿಸಿ' : 'Apply'}
        </button>
      </form>

      {errorMsg && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </p>
      )}

      {availableCoupons.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2">
          <p className="inline-flex items-center gap-1 text-xs font-extrabold tracking-wide text-slate-500 uppercase">
            <Sparkles className="h-3 w-3 text-[#F59E0B]" />
            {isKn ? 'ಲಭ್ಯವಿರುವ ಕೂಪನ್‌ಗಳು' : 'Available Coupons'}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {availableCoupons.map((offer) => (
              <button
                key={offer.campaignId}
                type="button"
                disabled={checking}
                onClick={() => void validateCode(offer.couponCode!)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[#1E3A8A]/30 bg-blue-50/60 px-2.5 py-1.5 text-left text-xs font-bold text-[#1E3A8A] transition hover:bg-blue-100 disabled:opacity-50"
              >
                <span className="font-code-id font-extrabold">{offer.couponCode}</span>
                <span className="text-slate-600">• {offer.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
