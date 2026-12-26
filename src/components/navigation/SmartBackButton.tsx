'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { navigateSmartBack } from '@/lib/navigation/smart-back';

interface SmartBackButtonProps {
  fallbackHref?: string;
  label: string;
  onClickOverride?: () => void;
  className?: string;
}

export function SmartBackButton({
  fallbackHref,
  label,
  onClickOverride,
  className = '',
}: SmartBackButtonProps) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => {
        if (onClickOverride) {
          onClickOverride();
          return;
        }
        navigateSmartBack(router, fallbackHref);
      }}
      className={`hd-hit-expand inline-flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-xl px-1.5 text-xs font-extrabold whitespace-nowrap text-[#1E3A8A] dark:text-blue-300 transition hover:bg-slate-100 dark:hover:bg-slate-700 hover:underline focus-visible:outline-2 focus-visible:outline-[#1E3A8A] ${className}`}
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
