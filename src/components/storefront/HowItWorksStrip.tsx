'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, ChevronUp, ShieldCheck, Store, Truck } from 'lucide-react';
import { GlowBadge, GlowCard, GlowSection } from '@/components/common/GlowSystem';

interface HowItWorksStripProps {
  locale: 'en' | 'kn';
  defaultExpanded?: boolean;
}

export const HOW_IT_WORKS_CUSTOMER_STEPS = [
  {
    stepNumber: '1',
    icon: Store,
    titleEn: 'Explore local stores, hotels & menus',
    titleKn: 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು, ಹೋಟೆಲ್ & ಮೆನುಗಳನ್ನು ನೋಡಿ',
    hintEn: 'Shop across neighbourhood hotels, kirana, dairy, pharmacy & local shops in town.',
    hintKn: 'ನಿಮ್ಮ ಊರಿನ ಹೋಟೆಲ್, ಕಿರಾಣಿ, ಡೈರಿ, ಮೆಡಿಕಲ್ ಮತ್ತು ಇತರ ಮಳಿಗೆಗಳಿಂದ ಖರೀದಿಸಿ.',
  },
  {
    stepNumber: '2',
    icon: Truck,
    titleEn: 'Pick home delivery or free pickup',
    titleKn: 'ಮನೆ ಡೆಲಿವರಿ ಅಥವಾ ಉಚಿತ ಪಿಕಪ್ ಆರಿಸಿ',
    hintEn: 'Fast local delivery to your doorstep or zero-fee pickup at the shop counter.',
    hintKn: 'ಮನೆ ಬಾಗಿಲಿಗೆ ಡೆಲಿವರಿ ಅಥವಾ ಅಂಗಡಿ ಕೌಂಟರ್‌ನಲ್ಲಿ ಉಚಿತ ಪಿಕಪ್.',
  },
  {
    stepNumber: '3',
    icon: ShieldCheck,
    titleEn: 'Pay UPI only after store accepts',
    titleKn: 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿ',
    hintEn: 'Zero advance risk — pay directly via UPI only after the shop confirms stock.',
    hintKn: 'ಮುಂಗಡ ಹಣದ ಅಪಾಯವಿಲ್ಲ — ಅಂಗಡಿಯವರು ದೃಢೀಕರಿಸಿದ ನಂತರ ಪಾವತಿಸಿ.',
  },
] as const;

function trackDiscoveryEvent(event: 'how_it_works_expand' | 'how_it_works_cta') {
  fetch('/api/v1/storefront/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event }),
    keepalive: true,
  }).catch(() => undefined);
}

export function HowItWorksStrip({ locale, defaultExpanded = false }: HowItWorksStripProps) {
  const isKn = locale === 'kn';
  const [expanded, setExpanded] = useState(defaultExpanded);

  const handleToggle = () => {
    setExpanded((prev) => {
      if (!prev) trackDiscoveryEvent('how_it_works_expand');
      return !prev;
    });
  };

  return (
    <GlowSection
      variant="subtle"
      aria-labelledby="how-it-works-heading"
      className="p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <GlowBadge tone="emerald">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {isKn ? 'ಸರಳ ಪ್ರಕ್ರಿಯೆ' : 'Simple & Risk-Free'}
            </GlowBadge>
            <h2
              id="how-it-works-heading"
              className="text-sm font-extrabold tracking-tight text-slate-950 dark:text-slate-50 sm:text-base"
            >
              {isKn ? 'HyloDirect ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ?' : 'How HyloDirect Works'}
            </h2>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-300">
            {isKn
              ? 'ಸ್ಥಳೀಯ ಮಳಿಗೆ ಹುಡುಕಿ → ಡೆಲಿವರಿ ಅಥವಾ ಪಿಕಪ್ ಆರಿಸಿ → ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ UPI ಪಾವತಿ.'
              : 'Pick a local shop or hotel → Choose delivery or free pickup → Pay UPI only after acceptance.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="how-it-works-steps"
            onClick={handleToggle}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 transition hover:bg-slate-100 dark:hover:bg-slate-700 focus-visible:outline-2"
          >
            <span>{expanded ? (isKn ? 'ಕಡಿಮೆ ನೋಡಿ' : 'Hide steps') : isKn ? 'ಹಂತಗಳನ್ನು ನೋಡಿ' : 'See steps'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>

          <Link
            href={`/${locale}/how-it-works`}
            onClick={() => trackDiscoveryEvent('how_it_works_cta')}
            className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-extrabold text-[#F59E0B] transition hover:bg-[#14295F] focus-visible:outline-2"
          >
            <span>{isKn ? 'ಪೂರ್ಣ ಮಾರ್ಗದರ್ಶಿ' : 'Full guide'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {expanded && (
        <div
          id="how-it-works-steps"
          className="mt-4 flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] sm:grid sm:grid-cols-3 sm:overflow-visible [&::-webkit-scrollbar]:hidden"
        >
          {HOW_IT_WORKS_CUSTOMER_STEPS.map((st) => {
            const StepIcon = st.icon;
            return (
              <GlowCard
                key={st.stepNumber}
                variant="subtle"
                className="w-[240px] shrink-0 p-3.5 sm:w-auto"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1E3A8A] text-xs font-extrabold text-[#F59E0B]">
                    {st.stepNumber}
                  </span>
                  <StepIcon className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                  <h3 className="text-xs font-extrabold text-slate-950 dark:text-slate-50">
                    {isKn ? st.titleKn : st.titleEn}
                  </h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {isKn ? st.hintKn : st.hintEn}
                </p>
              </GlowCard>
            );
          })}
        </div>
      )}
    </GlowSection>
  );
}
