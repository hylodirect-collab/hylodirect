'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Dumbbell, Megaphone, Share2, Sun, Sunset, Tag } from 'lucide-react';
import { getCurrentIstMinutes } from '@/lib/fitness/validation';

export interface TownHubSmartStripProps {
  townName: string;
  activeTab: string;
  urgentAlertsCount: number;
  onJumpToTab: (tab: 'update' | 'flash_deal' | 'gyms' | 'alert') => void;
  onShareAlert?: () => void;
}

/**
 * Zero-AI-cost Time-of-Day Smart Personalization Strip:
 * - Morning (05:30–10:30 IST): open morning batches + civic updates.
 * - Evening (16:30–21:30 IST): evening workouts + live Flash Deals.
 * - Alerts tab: urgent alert summary + quick share action.
 */
export function TownHubSmartStrip({
  townName,
  activeTab,
  urgentAlertsCount,
  onJumpToTab,
  onShareAlert,
}: TownHubSmartStripProps) {
  const t = useTranslations('townHub');

  const slot = useMemo(() => {
    const mins = getCurrentIstMinutes();
    if (mins >= 330 && mins < 630) return 'morning' as const; // 05:30–10:30
    if (mins >= 990 && mins <= 1290) return 'evening' as const; // 16:30–21:30
    return 'day' as const;
  }, []);

  if (activeTab === 'alert') {
    return (
      <div
        data-module="alerts"
        className="relative flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl border border-sf-accent-border bg-sf-accent-soft p-3"
      >
        <span
          aria-hidden="true"
          className={`h-full w-1 shrink-0 rounded-full bg-sf-accent ${
            urgentAlertsCount > 0 ? 'hd-alert-rail-breathe' : ''
          }`}
        />
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 shrink-0 rounded-full bg-sf-accent ${
            urgentAlertsCount > 0 ? 'hd-live-dot' : ''
          }`}
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold leading-[1.45] text-sf-accent-ink">
            {t('smartAlertsTitle')}
          </p>
          <p className="mt-0.5 text-xs leading-[1.5] text-ink-secondary">
            {urgentAlertsCount > 0
              ? t('smartAlertsCount', { count: urgentAlertsCount, town: townName })
              : t('smartAlertsClear', { town: townName })}
          </p>
        </div>
        {urgentAlertsCount > 0 && onShareAlert && (
          <button
            type="button"
            onClick={onShareAlert}
            className="hd-press-surface inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-sf-cta px-3 text-xs font-semibold leading-[1.4] text-white hover:bg-sf-cta-hover"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{t('smartAlertsShareBtn')}</span>
          </button>
        )}
      </div>
    );
  }

  if (slot === 'morning') {
    return (
      <div
        data-module="gyms"
        className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-sf-accent-border bg-sf-accent-soft p-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sf-cta text-white">
            <Sun className="h-4.5 w-4.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold leading-[1.45] text-sf-accent-ink">
              {t('smartMorningTitle')}
            </p>
            <p className="text-xs leading-[1.5] text-ink-secondary">
              {t('smartMorningBody', { town: townName })}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onJumpToTab('gyms')}
            className="hd-press-surface inline-flex min-h-[38px] items-center gap-1 rounded-full bg-sf-cta px-3 text-xs font-semibold leading-[1.4] text-white hover:bg-sf-cta-hover"
          >
            <Dumbbell className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{t('smartMorningCtaGyms')}</span>
          </button>
          <button
            type="button"
            onClick={() => onJumpToTab('update')}
            className="hd-press-surface inline-flex min-h-[38px] items-center gap-1 rounded-full border border-sf-accent-border bg-surface px-3 text-xs font-semibold leading-[1.4] text-ink hover:bg-surface-subtle"
          >
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('smartMorningCtaUpdates')}</span>
          </button>
        </div>
      </div>
    );
  }

  if (slot === 'evening') {
    return (
      <div
        data-module="deals"
        className="flex min-w-0 flex-col gap-2.5 rounded-2xl border border-sf-accent-border bg-sf-accent-soft p-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sf-cta text-white">
            <Sunset className="h-4.5 w-4.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold leading-[1.45] text-sf-accent-ink">
              {t('smartEveningTitle')}
            </p>
            <p className="text-xs leading-[1.5] text-ink-secondary">
              {t('smartEveningBody', { town: townName })}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => onJumpToTab('flash_deal')}
            className="hd-press-surface inline-flex min-h-[38px] items-center gap-1 rounded-full bg-sf-cta px-3 text-xs font-semibold leading-[1.4] text-white hover:bg-sf-cta-hover"
          >
            <Tag className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{t('smartEveningCtaDeals')}</span>
          </button>
          <button
            type="button"
            onClick={() => onJumpToTab('gyms')}
            className="hd-press-surface inline-flex min-h-[38px] items-center gap-1 rounded-full border border-sf-accent-border bg-surface px-3 text-xs font-semibold leading-[1.4] text-ink hover:bg-surface-subtle"
          >
            <Dumbbell className="h-3.5 w-3.5 shrink-0 text-sf-accent-ink" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('smartEveningCtaGyms')}</span>
          </button>
        </div>
      </div>
    );
  }

  // Calm daytime fallback only shown when urgent alerts exist
  if (urgentAlertsCount > 0) {
    return (
      <button
        type="button"
        data-module="alerts"
        onClick={() => onJumpToTab('alert')}
        className="hd-press-surface flex min-h-[44px] w-full items-center gap-2.5 rounded-2xl border border-sf-accent-border bg-sf-accent-soft px-3 py-2.5 text-left"
      >
        <span aria-hidden="true" className="hd-live-dot h-2.5 w-2.5 shrink-0 rounded-full bg-sf-accent" />
        <AlertTriangle className="h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
        <span className="min-w-0 flex-1 text-xs font-semibold leading-[1.45] text-sf-accent-ink">
          {t('smartAlertsCount', { count: urgentAlertsCount, town: townName })}
        </span>
      </button>
    );
  }

  return null;
}
