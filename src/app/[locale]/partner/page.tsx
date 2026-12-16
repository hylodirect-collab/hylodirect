'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight, ShieldCheck, Store, TrendingUp } from 'lucide-react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { PromotionalOffersCarousel } from '@/components/offers/PromotionalOffersCarousel';

export default function PartnerOnboardingPage() {
  const params = useParams();
  const locale: 'en' | 'kn' = params?.locale === 'kn' ? 'kn' : 'en';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <HyloDirectLogo className="h-9 w-9" />
            <div>
              <span className="block text-base font-extrabold text-[#1E3A8A]">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
              <span className="block text-[10px] font-semibold text-slate-500">
                {locale === 'kn' ? 'ಅಂಗಡಿ ಮಾಲೀಕರ ಪಾರ್ಟ್ನರ್ ಪೋರ್ಟಲ್' : 'Store Owner Partner Portal'}
              </span>
            </div>
          </Link>

          <Link
            href={`/${locale}/vendor`}
            className="inline-flex items-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 py-2 text-xs font-bold text-[#F59E0B]"
          >
            {locale === 'kn' ? 'ಲಾಗಿನ್ / ನೋಂದಣಿ' : 'Store Login'}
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

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h1 className="text-xl font-extrabold text-slate-900">
            {locale === 'kn'
              ? 'ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಆನ್‌ಲೈನ್‌ಗೆ ತನ್ನಿ'
              : 'Bring Your Shiggaon Store Online with HyloDirect'}
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {locale === 'kn'
              ? 'ನಿಮ್ಮ ಗ್ರಾಹಕರಿಂದ ನೇರ ಆರ್ಡರ್‌ಗಳನ್ನು ಸ್ವೀಕರಿಸಿ, ನೇರ UPI ಪಾವತಿ ಪಡೆಯಿರಿ ಮತ್ತು ನಿಮ್ಮದೇ ಡೆಲಿವರಿ ಅಥವಾ ಸೆಲ್ಫ್-ಪಿಕಪ್ ಆಯ್ಕೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ.'
              : 'Receive local orders from Shiggaon families, get instant Direct UPI payouts, and control your own delivery fees or free self-pickup counter.'}
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-blue-50/70 p-3">
              <Store className="h-5 w-5 text-[#1E3A8A]" />
              <p className="mt-1.5 text-xs font-bold text-slate-900">1-Tap Catalog</p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Pick products directly from the bilingual Master Library.
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/80 p-3">
              <TrendingUp className="h-5 w-5 text-amber-700" />
              <p className="mt-1.5 text-xs font-bold text-slate-900">Direct UPI</p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Customers pay directly to your store UPI after acceptance.
              </p>
            </div>
            <div className="rounded-xl bg-emerald-50/80 p-3">
              <ShieldCheck className="h-5 w-5 text-[#10B981]" />
              <p className="mt-1.5 text-xs font-bold text-slate-900">Full Control</p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Set your own delivery fee, free-delivery threshold, and hours.
              </p>
            </div>
          </div>

          <Link
            href={`/${locale}/vendor`}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-xs font-extrabold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95"
          >
            {locale === 'kn' ? 'ಈಗಲೇ ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ' : 'Register Your Store Now'}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>
    </div>
  );
}
