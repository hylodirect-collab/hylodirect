'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowRight, ShieldCheck, Store, TrendingUp } from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';
import { captureReferralCodeFromQuery, getPendingReferralCode } from '@/lib/referrals/client';

function PartnerReferralCapture({ onCaptured }: { onCaptured: (code: string | null) => void }) {
  const sp = useSearchParams();
  const refParam = sp.get('ref');
  useEffect(() => {
    const code = captureReferralCodeFromQuery(refParam) || getPendingReferralCode();
    onCaptured(code);
  }, [refParam, onCaptured]);
  return null;
}

export default function PartnerOnboardingPage() {
  const params = useParams();
  const locale: 'en' | 'kn' = params?.locale === 'kn' ? 'kn' : 'en';
  const isKn = locale === 'kn';
  const [refCode, setRefCode] = useState<string | null>(null);
  const refQuery = refCode ? `&ref=${encodeURIComponent(refCode)}` : '';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <Suspense fallback={null}>
        <PartnerReferralCapture onCaptured={setRefCode} />
      </Suspense>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <HyloDirectLogo className="h-9 w-9" />
            <div>
              <span className="block text-base font-extrabold text-[#1E3A8A]">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
              <span className="block text-xs font-semibold text-slate-500">
                {locale === 'kn' ? 'ಅಂಗಡಿ ಮಾಲೀಕರ ಪಾರ್ಟ್ನರ್ ಪೋರ್ಟಲ್' : 'Store Owner Partner Portal'}
              </span>
            </div>
          </Link>

          <Link
            href={`/${locale}/vendor?entry=seller${refQuery}`}
            className="inline-flex items-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-[#F59E0B]"
          >
            {locale === 'kn' ? 'ಲಾಗಿನ್ / ನೋಂದಣಿ' : 'Seller Login'}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        {/* Dynamic Store Owner Promotional Offers Carousel */}
        <PromotionalOffersCarousel
          audience="store_owner"
          placement="store_owner_landing_carousel"
          locale={locale}
          pincode="581205"
        />

        <div className="hd-surface p-5 sm:p-7">
        <span className="hd-eyebrow">{isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಗಾಗಿ' : 'For neighborhood retailers'}</span>
        <h1 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-slate-950 sm:text-3xl">
            {locale === 'kn'
              ? 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ'
              : 'Bring Your Shiggaon Store Online with HyloDirect'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            {locale === 'kn'
              ? 'ನಿಮ್ಮ ಗ್ರಾಹಕರಿಂದ ನೇರ ಆರ್ಡರ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸಿ, ನೇರ UPI ಪಾವತಿ ಪಡೆಯಿರಿ ಮತ್ತು ನಿಮ್ಮದೇ ಡೆಲಿವರಿ ಅಥವಾ ಸೆಲ್ಫ್-ಪಿಕಪ್ ಆಯ್ಕೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ.'
              : 'Receive local orders from Shiggaon families, get instant Direct UPI payouts, and control your own delivery fees or free self-pickup counter.'}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4">
              <Store className="h-5 w-5 text-[#1E3A8A]" />
              <p className="mt-2 text-sm font-bold text-slate-900">{isKn ? 'ಒಂದು-ಟ್ಯಾಪ್ ಕ್ಯಾಟಲಾಗ್' : 'One-tap catalog'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isKn ? 'ದ್ವಿಭಾಷೆಯ ಉತ್ಪನ್ನ ಪಟ್ಟಿಯಿಂದ ನಿಮ್ಮ ಅಂಗಡಿಯ ಶೆಲ್ಫ್‌ಗೆ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ.' : 'Add products to your live shelf from the bilingual product library.'}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50/80 p-4">
              <TrendingUp className="h-5 w-5 text-amber-700" />
              <p className="mt-2 text-sm font-bold text-slate-900">{isKn ? 'ನೇರ UPI' : 'Direct UPI'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isKn ? 'ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರ ಗ್ರಾಹಕರು ನಿಮ್ಮ ಅಂಗಡಿ UPIಗೆ ನೇರವಾಗಿ ಪಾವತಿಸುತ್ತಾರೆ.' : 'Customers pay directly to your store UPI after you accept the order.'}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/80 p-4">
              <ShieldCheck className="h-5 w-5 text-[#10B981]" />
              <p className="mt-2 text-sm font-bold text-slate-900">{isKn ? 'ನಿಮ್ಮ ನಿಯಂತ್ರಣ' : 'Your store, your rules'}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                {isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ, ಉಚಿತ ಡೆಲಿವರಿ ಮಿತಿ ಮತ್ತು ಕೆಲಸದ ಸಮಯವನ್ನು ನೀವೇ ಹೊಂದಿಸಿ.' : 'Set your delivery fees, free-delivery threshold, and opening hours.'}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <Link
              href={`/${locale}/vendor?entry=seller${refQuery}`}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#14295F]"
            >
              {locale === 'kn' ? 'ಮೊಬೈಲ್ OTP ಮೂಲಕ ಪ್ರಾರಂಭಿಸಿ' : 'Start with Mobile OTP'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href={`/${locale}/vendor?entry=owner&mode=signup${refQuery}`}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[#1E3A8A]/20 bg-[#1E3A8A]/5 px-4 py-3 text-sm font-extrabold text-[#1E3A8A] transition hover:bg-[#1E3A8A]/10"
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
