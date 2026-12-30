'use client';

import { useEffect, useState } from 'react';
import { Award } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import {
  formatLoyaltyRewardLabel,
  type LoyaltyCardRecord,
  type StoreLoyaltyConfig,
} from '@/lib/loyalty/stamp-cards';

interface StoreStampCardBannerProps {
  storeId: string;
  authenticated: boolean;
  orderSubtotal?: number;
  applyReward?: boolean;
  onToggleApply?: (apply: boolean, discountPreview: number) => void;
}

export function StoreStampCardBanner({
  storeId,
  authenticated,
  orderSubtotal = 0,
  applyReward = false,
  onToggleApply,
}: StoreStampCardBannerProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('stampCards');
  const [config, setConfig] = useState<StoreLoyaltyConfig | null>(null);
  const [card, setCard] = useState<LoyaltyCardRecord | null>(null);

  useEffect(() => {
    if (!authenticated || !storeId) return;
    let active = true;
    void apiFetch(`/api/v1/loyalty/my-cards?storeId=${encodeURIComponent(storeId)}`)
      .then(async (res) => {
        if (!res.ok || !active) return;
        const json = (await res.json()) as {
          loyaltyConfig?: StoreLoyaltyConfig | null;
          card?: LoyaltyCardRecord | null;
        };
        if (!active) return;
        setConfig(json.loyaltyConfig ?? null);
        setCard(json.card ?? null);
      })
      .catch(() => {
        // fail soft
      });
    return () => {
      active = false;
    };
  }, [authenticated, storeId]);

  if (!authenticated || !config || !config.enabled) return null;

  const stamps = card?.stamps ?? 0;
  const required = config.stampsRequired;
  const rewardReady = Boolean(card?.rewardReady);
  const meetsMin = orderSubtotal >= config.minOrderAmount;
  const rewardText = formatLoyaltyRewardLabel(config, locale);

  const previewDiscount =
    config.rewardType === 'percent'
      ? Math.min(
          Math.max(20, config.maxDiscountAmount || 100),
          Math.round((orderSubtotal * config.rewardValue) / 100)
        )
      : Math.round(config.rewardValue);

  return (
    <div className="space-y-2 rounded-2xl border border-accent/45 bg-accent-soft p-3 text-xs text-ink">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Award className="h-4 w-4 shrink-0 text-amber-700 dark:text-accent" aria-hidden="true" />
          <span className="font-bold [&:lang(kn)]:leading-[1.4]">
            {rewardReady ? t('rewardReadyTitle', { reward: rewardText }) : t('bannerTitle')}
          </span>
        </div>
        <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[11px] font-bold tabular-nums">
          {stamps} / {required}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5" aria-hidden="true">
        {Array.from({ length: required }).map((_, idx) => (
          <span
            key={idx}
            className={`h-3.5 w-3.5 rounded-full border ${
              idx < stamps
                ? 'border-brand bg-brand dark:border-accent dark:bg-accent'
                : 'border-slate-400/70 bg-surface'
            }`}
          />
        ))}
      </div>

      <p className="text-[11px] text-muted tabular-nums [&:lang(kn)]:leading-[1.4]">
        {t('bannerSubline', {
          reward: rewardText,
          minOrder: config.minOrderAmount,
        })}
      </p>

      {onToggleApply && rewardReady && (
        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3">
          <span className="text-xs font-semibold text-ink [&:lang(kn)]:leading-[1.4]">
            {meetsMin
              ? t('applyRewardToggle', { amount: previewDiscount })
              : t('minOrderNotMetHint', { minOrder: config.minOrderAmount })}
          </span>
          <input
            type="checkbox"
            disabled={!meetsMin}
            checked={applyReward && meetsMin}
            onChange={(e) => onToggleApply(e.target.checked, e.target.checked ? previewDiscount : 0)}
            className="h-5 w-5 accent-brand disabled:opacity-40"
          />
        </label>
      )}
    </div>
  );
}
