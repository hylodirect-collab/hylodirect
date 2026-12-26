'use client';

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { HelpCircle, ChevronDown, ChevronUp } from 'lucide-react';

export interface GuideStep {
  stepNumber: string;
  titleKn: string;
  titleEn: string;
  hintKn: string;
  hintEn: string;
}

interface Props {
  headingKn: string;
  headingEn: string;
  steps: GuideStep[];
  defaultOpen?: boolean;
}

export function BilingualGuideBanner({
  headingKn,
  headingEn,
  steps,
  defaultOpen = true,
}: Props) {
  const locale = useLocale();
  const isKn = locale === 'kn';
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="rounded-2xl border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-white dark:bg-slate-900 p-4 shadow-2xs">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
          <p className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
            {isKn ? headingKn : headingEn}
          </p>
        </div>

        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300">
          {open ? (
            <>
              {isKn ? '\u0CAE\u0CC1\u0C9A\u0CCD\u0C9A\u0CBF' : 'Hide'}{' '}
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              {isKn ? '\u0CB8\u0CB9\u0CBE\u0CAF' : 'Guide'}{' '}
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </span>
      </button>

      {open && (
        <div className="mt-3 grid gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-3 sm:grid-cols-3">
          {steps.map((s) => (
            <div
              key={s.stepNumber}
              className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 p-3"
            >
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1E3A8A] text-xs font-extrabold text-white">
                  {s.stepNumber}
                </span>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? s.titleKn : s.titleEn}
                </p>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {isKn ? s.hintKn : s.hintEn}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}