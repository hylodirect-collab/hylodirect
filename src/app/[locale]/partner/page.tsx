'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowRight, CheckCircle2, ShieldCheck, Store, TrendingUp } from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { captureReferralCodeFromQuery, getPendingReferralCode } from '@/lib/referrals/client';
import { getClaimedLeadPrefill, saveClaimedLeadPrefill } from '@/lib/leads/claim-client';
import type { ClaimedLeadPrefill } from '@/types/seller-lead';

function PartnerQueryCapture({
  onReferral,
  onClaimResult,
}: {
  onReferral: (code: string | null) => void;
  onClaimResult: (res: { prefill?: ClaimedLeadPrefill | null; error?: string | null }) => void;
}) {
  const sp = useSearchParams();
  const refParam = sp.get('ref');
  const leadId = sp.get('leadId');
  const placeId = sp.get('placeId');
  const exp = sp.get('exp');
  const sig = sp.get('sig');

  useEffect(() => {
    const code = captureReferralCodeFromQuery(refParam) || getPendingReferralCode();
    onReferral(code);
  }, [refParam, onReferral]);

  useEffect(() => {
    if (!leadId || !exp || !sig) {
      const existing = getClaimedLeadPrefill();
      if (existing) onClaimResult({ prefill: existing, error: null });
      return;
    }

    let active = true;
    void fetch('/api/v1/partner/claim-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId,
        placeId: placeId || '',
        exp: Number(exp),
        sig,
      }),
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          prefill?: ClaimedLeadPrefill;
          error?: string;
        } | null;
        if (!active) return;
        if (res.ok && json?.ok && json.prefill) {
          saveClaimedLeadPrefill(json.prefill);
          onClaimResult({ prefill: json.prefill, error: null });
        } else {
          onClaimResult({
            prefill: null,
            error: json?.error || 'Could not verify this store claim link.',
          });
        }
      })
      .catch(() => {
        if (active) {
          onClaimResult({
            prefill: null,
            error: 'Could not verify this store claim link right now.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [leadId, placeId, exp, sig, onClaimResult]);

  return null;
}

export default function PartnerOnboardingPage() {
  const params = useParams();
  const locale: 'en' | 'kn' = params?.locale === 'kn' ? 'kn' : 'en';
  const isKn = locale === 'kn';
  const [refCode, setRefCode] = useState<string | null>(null);
  const [claimedPrefill, setClaimedPrefill] = useState<ClaimedLeadPrefill | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  const handleClaimResult = useCallback(
    (res: { prefill?: ClaimedLeadPrefill | null; error?: string | null }) => {
      if (res.prefill) {
        setClaimedPrefill(res.prefill);
        setClaimError(null);
      } else if (res.error) {
        setClaimError(res.error);
      }
    },
    []
  );

  const extraQuery = [
    refCode ? `ref=${encodeURIComponent(refCode)}` : '',
    claimedPrefill ? 'claim=1' : '',
  ]
    .filter(Boolean)
    .join('&');
  const querySuffix = extraQuery ? `&${extraQuery}` : '';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Suspense fallback={null}>
        <PartnerQueryCapture onReferral={setRefCode} onClaimResult={handleClaimResult} />
      </Suspense>
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <HyloDirectLogo className="h-9 w-9" />
            <div>
              <span className="block text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
              <span className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                {locale === 'kn' ? 'ಅಂಗಡಿ ಮಾಲೀಕರ ಪಾರ್ಟ್ನರ್ ಪೋರ್ಟಲ್' : 'Store Owner Partner Portal'}
              </span>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher compact />
            <Link
              href={`/${locale}/vendor?entry=seller${querySuffix}`}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-[#F59E0B]"
            >
              {claimedPrefill
                ? locale === 'kn'
                  ? 'ಅಂಗಡಿ ಕ್ಲೈಮ್ ಮಾಡಿ'
                  : 'Claim Store'
                : locale === 'kn'
                  ? 'ಲಾಗಿನ್ / ನೋಂದಣಿ'
                  : 'Seller Login'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        {claimedPrefill && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-950 dark:text-emerald-200 shadow-2xs"
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold">
                  {isKn
                    ? `ನಿಮ್ಮ ಅಂಗಡಿ ವಿವರಗಳನ್ನು ಮೊದಲೇ ಭರ್ತಿ ಮಾಡಲಾಗಿದೆ: ${claimedPrefill.name}`
                    : `Store profile ready to claim: ${claimedPrefill.name}`}
                </p>
                <p className="mt-0.5 text-emerald-900 dark:text-emerald-200">
                  {claimedPrefill.address} {claimedPrefill.pincode ? `· ${claimedPrefill.pincode}` : ''}
                </p>
                <p className="mt-1 font-semibold text-emerald-800 dark:text-emerald-300">
                  {isKn
                    ? 'OTP ಅಥವಾ Google ಮೂಲಕ ಮುಂದುವರಿಸಿ — UPI ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಮಗಳನ್ನು ದೃಢೀಕರಿಸಿ.'
                    : 'Sign in with OTP or Google to claim and confirm your UPI ID & delivery settings.'}
                </p>
              </div>
            </div>
            <Link
              href={`/${locale}/vendor?entry=seller${querySuffix}`}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] hover:bg-[#14295F]"
            >
              <span>{isKn ? 'ಕ್ಲೈಮ್ ಮುಂದುವರಿಸಿ' : 'Continue Claim'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        {claimError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs font-semibold text-amber-950 dark:text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <span>{claimError}</span>
          </div>
        )}

        {/* Dynamic Store Owner Promotional Offers Carousel */}
        <PromotionalOffersCarousel
          audience="store_owner"
          placement="store_owner_landing_carousel"
          locale={locale}
          pincode="581205"
        />

        <div className="hd-surface p-5 sm:p-7">
        <span className="hd-eyebrow">{isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಗಾಗಿ' : 'For neighborhood retailers'}</span>
        <h1 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-slate-950 dark:text-slate-50 sm:text-3xl">
            {locale === 'kn'
              ? 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ'
              : 'Bring Your Shiggaon Store Online with HyloDirect'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {locale === 'kn'
              ? 'ನಿಮ್ಮ ಗ್ರಾಹಕರಿಂದ ನೇರ ಆರ್ಡರ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸಿ, ನೇರ UPI ಪಾವತಿ ಪಡೆಯಿರಿ ಮತ್ತು ನಿಮ್ಮದೇ ಡೆಲಿವರಿ ಅಥವಾ ಸೆಲ್ಫ್-ಪಿಕಪ್ ಆಯ್ಕೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ.'
              : 'Receive local orders from Shiggaon families, get instant Direct UPI payouts, and control your own delivery fees or free self-pickup counter.'}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 p-4">
              <Store className="h-5 w-5 text-[#1E3A8A] dark:text-blue-300" />
              <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">{isKn ? 'ಒಂದು-ಟ್ಯಾಪ್ ಕ್ಯಾಟಲಾಗ್' : 'One-tap catalog'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {isKn ? 'ದ್ವಿಭಾಷೆಯ ಉತ್ಪನ್ನ ಪಟ್ಟಿಯಿಂದ ನಿಮ್ಮ ಅಂಗಡಿಯ ಶೆಲ್ಫ್‌ಗೆ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ.' : 'Add products to your live shelf from the bilingual product library.'}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/80 dark:bg-amber-950/40 p-4">
              <TrendingUp className="h-5 w-5 text-amber-700 dark:text-amber-300" />
              <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">{isKn ? 'ನೇರ UPI' : 'Direct UPI'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {isKn ? 'ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರ ಗ್ರಾಹಕರು ನಿಮ್ಮ ಅಂಗಡಿ UPIಗೆ ನೇರವಾಗಿ ಪಾವತಿಸುತ್ತಾರೆ.' : 'Customers pay directly to your store UPI after you accept the order.'}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/80 dark:bg-emerald-950/40 p-4">
              <ShieldCheck className="h-5 w-5 text-[#10B981]" />
              <p className="mt-2 text-sm font-bold text-slate-900 dark:text-slate-100">{isKn ? 'ನಿಮ್ಮ ನಿಯಂತ್ರಣ' : 'Your store, your rules'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ, ಉಚಿತ ಡೆಲಿವರಿ ಮಿತಿ ಮತ್ತು ಕೆಲಸದ ಸಮಯವನ್ನು ನೀವೇ ಹೊಂದಿಸಿ.' : 'Set your delivery fees, free-delivery threshold, and opening hours.'}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <Link
              href={`/${locale}/vendor?entry=seller${querySuffix}`}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#14295F]"
            >
              {locale === 'kn' ? 'ಮೊಬೈಲ್ OTP ಮೂಲಕ ಪ್ರಾರಂಭಿಸಿ' : 'Start with Mobile OTP'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href={`/${locale}/vendor?entry=owner&mode=signup${querySuffix}`}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-4 py-3 text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 transition hover:bg-[#1E3A8A]/10 dark:hover:bg-blue-500/20"
            >
              {locale === 'kn' ? 'Store Owner ಖಾತೆ ತೆರೆಯಿರಿ' : 'Store Owner Email / Google'}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
