'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Gift, Share2, Tag } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';

interface ReferralMePayload {
  code?: string;
  summary?: {
    invitedCount?: number;
    qualifiedCount?: number;
    earnedInr?: number;
  };
  rewardCoupons?: Array<{
    code: string;
    discountValue: number;
    minOrderValue: number;
  }>;
  rules?: {
    isActive?: boolean;
    customerRewardInr?: number;
    storeRewardInr?: number;
    minOrderInr?: number;
  };
}

export function CustomerReferralCard({ locale }: { locale: 'en' | 'kn' }) {
  const isKn = locale === 'kn';
  const [data, setData] = useState<ReferralMePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/v1/referrals/me', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as ReferralMePayload;
      setData(json);
    } catch {
      // ignore gracefully on account overview
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || !data?.code || data.rules?.isActive === false) {
    return null;
  }

  const code = data.code;
  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/${locale}/login?ref=${encodeURIComponent(code)}`
      : `/${locale}/login?ref=${encodeURIComponent(code)}`;
  const customerReward = Number(data.rules?.customerRewardInr ?? 25);
  const minOrder = Number(data.rules?.minOrderInr ?? 149);
  const invitedCount = Number(data.summary?.invitedCount ?? 0);
  const qualifiedCount = Number(data.summary?.qualifiedCount ?? 0);
  const coupons = Array.isArray(data.rewardCoupons) ? data.rewardCoupons : [];
  const whatsappText = encodeURIComponent(
    isKn
      ? `HyloDirect ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ಆರ್ಡರ್ ಮಾಡಿ! ನನ್ನ ರೇಫರಲ್ ಕೋಡ್ ${code} ಬಳಸಿ: ${shareUrl}`
      : `Order from local stores on HyloDirect Shiggaon! Join with my referral code ${code}: ${shareUrl}`
  );

  const copyValue = (val: string, key: string) => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(val).then(() => {
      setCopiedType(key);
      window.setTimeout(() => setCopiedType(null), 1800);
    });
  };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
            <Gift className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-950">
              {isKn ? 'ಸ್ನೇಹಿತರನ್ನು ಆಹ್ವಾನಿಸಿ & ಬಹುಮಾನ ಪಡೆಯಿರಿ' : 'Refer Friends & Earn Coupons'}
            </h2>
            <p className="text-xs text-slate-600">
              {isKn
                ? `ಮೊದಲ ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್ (₹${minOrder}+) ನಂತರ ₹${customerReward} ಸಿಂಗಲ್-ಯೂಸ್ ಕೂಪನ್ ಪಡೆಯಿರಿ.`
                : `Earn a ₹${customerReward} single-use coupon when a friend completes their first order (₹${minOrder}+).`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-xs font-extrabold">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700 tabular-nums">
            {invitedCount} {isKn ? 'ಆಹ್ವಾನಿತ' : 'Invited'}
          </span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800 tabular-nums">
            {qualifiedCount} {isKn ? 'ಅರ್ಹ' : 'Qualified'}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#1E3A8A]/20 bg-blue-50/50 px-3">
          <span className="text-xs font-semibold text-slate-600">
            {isKn ? 'ಕೋಡ್:' : 'Code:'}
          </span>
          <span className="font-mono text-sm font-extrabold text-[#1E3A8A]">{code}</span>
          <button
            type="button"
            onClick={() => copyValue(code, 'code')}
            aria-label="Copy referral code"
            className="hd-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#1E3A8A] hover:bg-blue-100"
          >
            {copiedType === 'code' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={() => copyValue(shareUrl, 'link')}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-extrabold whitespace-nowrap text-[#1E3A8A] hover:bg-slate-50"
        >
          {copiedType === 'link' ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          <span>{copiedType === 'link' ? (isKn ? 'ನಕಲಾಗಿದೆ!' : 'Copied!') : (isKn ? 'ಲಿಂಕ್ ನಕಲಿಸಿ' : 'Copy Link')}</span>
        </button>

        <a
          href={`https://wa.me/?text=${whatsappText}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 text-xs font-extrabold whitespace-nowrap text-white hover:bg-emerald-600"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isKn ? 'WhatsApp ನಲ್ಲಿ ಹಂಚಿ' : 'Share on WhatsApp'}</span>
        </a>
      </div>

      {coupons.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950">
            <Tag className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>
              {isKn ? 'ನಿಮ್ಮ ಸಕ್ರಿಯ ರೇಫರಲ್ ಕೂಪನ್‌ಗಳು' : 'Your Unlocked Referral Coupons'}
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {coupons.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => copyValue(c.code, c.code)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 text-xs font-extrabold text-emerald-900 hover:bg-emerald-100/60"
              >
                <span className="font-mono">{c.code}</span>
                <span className="text-emerald-700">· ₹{c.discountValue} off</span>
                {copiedType === c.code ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-500" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        {isKn
          ? 'ಮೊದಲ ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್ / ಅಂಗಡಿ ಅನುಮೋದನೆಯ ನಂತರ ಬಹುಮಾನ ಸಿಗುತ್ತದೆ · ಸ್ವಯಂ-ರೇಫರಲ್ ಅನುಮತಿಸಲಾಗುವುದಿಲ್ಲ.'
          : 'Reward credited after first completed order or store approval · Self-referral not eligible.'}
      </p>
    </section>
  );
}
