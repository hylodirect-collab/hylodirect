'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Gift, Share2, Tag } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';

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
  const [copiedType, setCopiedType] = useState<'code' | string | null>(null);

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
    void Promise.resolve().then(load);
  }, [load]);

  if (loading) {
    return (
      <div
        aria-hidden="true"
        className="min-h-[168px] space-y-3 rounded-2xl border border-[#F59E0B]/25 bg-gradient-to-br from-amber-50/50 dark:from-amber-950/35 via-white dark:via-slate-900 to-amber-50/20 dark:to-amber-950/20 p-4 shadow-[0_2px_12px_-8px_rgba(245,158,11,0.18)] animate-pulse"
      >
        <div className="flex items-start gap-2.5">
          <div className="h-9 w-9 shrink-0 rounded-xl bg-amber-100/80 dark:bg-amber-900/50" />
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">
            <div className="h-4 w-48 max-w-full rounded-md bg-slate-200/80" />
            <div className="h-3 w-56 max-w-full rounded-md bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-10 w-28 rounded-xl bg-slate-100 dark:bg-slate-800" />
          <div className="h-10 w-32 rounded-xl bg-emerald-100/70 dark:bg-emerald-900/50" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-5 w-16 rounded-full bg-slate-100 dark:bg-slate-800" />
          <div className="h-5 w-16 rounded-full bg-emerald-50 dark:bg-emerald-950/40" />
        </div>
      </div>
    );
  }

  if (!data?.code || data.rules?.isActive === false) {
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
    <section className="space-y-3 rounded-2xl border border-[#F59E0B]/40 bg-gradient-to-br from-amber-50/75 dark:from-amber-950/40 via-white dark:via-slate-900 to-amber-50/35 dark:to-amber-950/30 p-4 shadow-[0_2px_12px_-8px_rgba(245,158,11,0.28)]">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/45 text-amber-700 dark:text-amber-300">
          <Gift className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
            {isKn
              ? `ಸ್ನೇಹಿತರನ್ನು ಆಹ್ವಾನಿಸಿ & ${formatInr(customerReward)} ಗಳಿಸಿ`
              : `Refer Friends & Earn ${formatInr(customerReward)}`}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isKn
              ? `ಅವರ ಮೊದಲ ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್ ಮೇಲೆ (${formatInr(minOrder)}+)`
              : `On their first completed order (${formatInr(minOrder)}+)`}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => copyValue(code, 'code')}
          aria-label={isKn ? 'ರೇಫರಲ್ ಕೋಡ್ ನಕಲಿಸಿ' : 'Copy referral code'}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-slate-900 dark:text-slate-100 transition hover:border-[#1E3A8A]/50 dark:hover:border-blue-600"
        >
          <span className="font-code-id tracking-wider">{code}</span>
          {copiedType === 'code' ? (
            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          )}
        </button>

        <a
          href={`https://wa.me/?text=${whatsappText}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-600"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isKn ? 'WhatsApp ನಲ್ಲಿ ಹಂಚಿ' : 'Share WhatsApp'}</span>
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
        <span className="rounded-full bg-white/90 dark:bg-slate-900/90 px-2.5 py-0.5 ring-1 ring-slate-200/80 dark:ring-slate-700 tabular-nums">
          {invitedCount} {isKn ? 'ಆಹ್ವಾನಿತ' : 'Invited'}
        </span>
        <span aria-hidden="true" className="text-slate-300">•</span>
        <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-200/80 dark:ring-emerald-800/60 tabular-nums">
          {qualifiedCount} {isKn ? 'ಅರ್ಹ' : 'Qualified'}
        </span>
      </div>

      {coupons.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/55 p-2.5">
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
            <Tag className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            <span>
              {isKn ? 'ನಿಮ್ಮ ಸಕ್ರಿಯ ರೇಫರಲ್ ಕೂಪನ್‌ಗಳು' : 'Unlocked Referral Coupons'}
            </span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {coupons.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => copyValue(c.code, c.code)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-white dark:bg-slate-900 px-2.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-200"
              >
                <span className="font-code-id">{c.code}</span>
                <span className="text-emerald-700 dark:text-emerald-300">· {formatInr(c.discountValue)} off</span>
                {copiedType === c.code ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-500 dark:text-slate-400" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="rounded-xl border border-amber-200/80 dark:border-amber-800/50 bg-white/80 dark:bg-slate-900/70 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
        <summary className="cursor-pointer font-bold text-slate-800 dark:text-slate-200 select-none">
          {isKn ? 'ರೇಫರಲ್ ನಿಯಮಗಳು & ಷರತ್ತುಗಳು' : 'Referral Terms & Conditions'}
        </summary>
        <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
          <li>
            {isKn
              ? 'ಹೊಸ ಗ್ರಾಹಕರು ಮಾತ್ರ ಅರ್ಹರು: ನಿಮ್ಮ ಕೋಡ್ ಬಳಸಿ ನೋಂದಾಯಿಸಿ, ಮೊದಲ ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಿದಾಗ ಮಾತ್ರ ಕ್ರೆಡಿಟ್ ಬಿಡುಗಡೆಯಾಗುತ್ತದೆ.'
              : 'New users only: Rewards unlock only after the invited friend signs up with your code and completes their first order.'}
          </li>
          <li>
            {isKn
              ? `ಕನಿಷ್ಠ ಆರ್ಡರ್ ಮೌಲ್ಯ ${formatInr(minOrder)}+ ಮತ್ತು ಪ್ರತಿ ಆರ್ಡರ್‌ಗೆ ಗರಿಷ್ಠ 20% (ಅಥವಾ ಚಾಲ್ತಿಯಲ್ಲಿರುವ ಕ್ಯಾಪ್) ವರೆಗೆ ಬಳಸಬಹುದು.`
              : `Minimum order value ${formatInr(minOrder)}+ applies; referral store credit usage is capped per order (up to 20% or active campaign cap).`}
          </li>
          <li>
            {isKn
              ? 'ಆರ್ಡರ್ ರದ್ದಾದರೆ ಅಥವಾ ಮರುಪಾವತಿಯಾದರೆ, ಸಂಬಂಧಿತ ರೇಫರಲ್ ರಿವಾರ್ಡ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಹಿಂಪಡೆಯಲಾಗುತ್ತದೆ.'
              : 'If a qualifying order is cancelled or refunded, the associated referral reward is automatically reversed.'}
          </li>
          <li>
            {isKn
              ? 'ರಿವಾರ್ಡ್‌ಗಳು ವರ್ಗಾಯಿಸಲಾಗದ ಅಂಗಡಿ ಕ್ರೆಡಿಟ್ ಆಗಿರುತ್ತವೆ, ನಗದಾಗಿ ಪಡೆಯಲಾಗುವುದಿಲ್ಲ ಮತ್ತು ಅವಧಿ ಮೀರುವ ದಿನಾಂಕಕ್ಕೆ ಒಳಪಟ್ಟಿರುತ್ತವೆ.'
              : 'Rewards are non-transferable, non-cashable HyloDirect store credit subject to active campaign validity.'}
          </li>
          <li>
            {isKn
              ? 'ಸ್ವಯಂ-ರೇಫರಲ್, ನಕಲಿ ಖಾತೆಗಳು ಅಥವಾ ದುರುಪಯೋಗ ಕಂಡುಬಂದಲ್ಲಿ ಕ್ರೆಡಿಟ್ ರದ್ದುಗೊಳಿಸುವ ಹಕ್ಕು HyloDirect ಗೆ ಇರುತ್ತದೆ.'
              : 'Self-referrals, duplicate accounts, or abusive orders are disqualified; HyloDirect may void rewards on abuse.'}
          </li>
        </ul>
      </details>
    </section>
  );
}
