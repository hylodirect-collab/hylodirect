'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { SellerPlan } from '@/lib/plans/entitlements';

interface PlanGateBadgeProps {
  requiredPlan: SellerPlan;
  className?: string;
}

export function PlanGateBadge({ requiredPlan, className = '' }: PlanGateBadgeProps) {
  const t = useTranslations('planFeatures');
  if (requiredPlan === 'STARTER') return null;

  const isPower = requiredPlan === 'POWER';
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ring-1 ${
        isPower
          ? 'bg-violet-50 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200 ring-violet-200 dark:ring-violet-700/70'
          : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 ring-amber-200 dark:ring-amber-700/70'
      } ${className}`}
    >
      <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
      <span>{isPower ? t('tierUltra') : t('tierPro')}</span>
    </span>
  );
}
