'use client';

import { useState } from 'react';
import { CheckCircle2, Tag, X } from 'lucide-react';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';

interface CouponApplyBoxProps {
  subtotal: number;
  deliveryFee?: number;
  userId?: string | null;
  pincode?: string | null;
  appliedCoupon?: CouponValidationResult | null;
  onApply: (result: CouponValidationResult) => void;
  onClear: () => void;
}

export function CouponApplyBox({
  subtotal,
  deliveryFee = 0,
  userId = null,
  pincode = '581205',
  appliedCoupon,
  onApply,
  onClear,
}: CouponApplyBoxProps) {
  const [codeInput, setCodeInput] = useState(appliedCoupon?.code || '');
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!clean) return;

    setChecking(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/offers/validate-coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean, subtotal, deliveryFee, userId, pincode }),
      });
      const data = (await res.json()) as CouponValidationResult;
      if (!data.valid) {
        setErrorMsg(data.reason || 'Coupon is not eligible for this order.');
        return;
      }
      onApply(data);
    } catch {
      setErrorMsg('Could not verify coupon. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  if (appliedCoupon?.valid) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
          <div>
            <p className="font-extrabold text-emerald-900">
              {appliedCoupon.code} applied — Saved ₹{appliedCoupon.discountAmount}
            </p>
            <p className="text-[11px] text-emerald-700">{appliedCoupon.campaignName}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setCodeInput('');
            setErrorMsg(null);
            onClear();
          }}
          aria-label="Remove coupon"
          className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs">
      <form onSubmit={handleApply} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Tag className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="Promo code (e.g. TEST50)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pr-3 pl-8 text-xs font-bold uppercase text-slate-900 focus:border-[#1E3A8A] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={checking || !codeInput.trim()}
          className="rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-[#F59E0B] transition hover:bg-[#1E3A8A]/95 disabled:opacity-40"
        >
          {checking ? 'Checking...' : 'Apply'}
        </button>
      </form>
      {errorMsg && <p className="text-[11px] font-semibold text-rose-600">{errorMsg}</p>}
    </div>
  );
}
