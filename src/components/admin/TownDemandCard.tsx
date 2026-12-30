'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MapPin, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api/client';

interface TownDemandRow {
  townId: string;
  name: string;
  district: string;
  status: 'open_for_sellers' | 'live';
  launchedAt: string | null;
  activeStoreCount: number;
  promoSlotsClaimed: number;
  firstNSellers: number;
  promoPlan: 'growth' | 'power';
  interestCount: number;
}

export function TownDemandCard() {
  const t = useTranslations('selfActivatingTowns');
  const [towns, setTowns] = useState<TownDemandRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDemand = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/admin/town-demand', { cache: 'no-store' });
      const data = (await res.json()) as { towns?: TownDemandRow[]; error?: string };
      if (!res.ok) throw new Error(data.error || t('demandError'));
      setTowns(Array.isArray(data.towns) ? data.towns : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('demandError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      await loadDemand();
    });
    return () => {
      active = false;
    };
  }, [loadDemand]);

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-extrabold leading-[1.4] text-brand dark:text-info">
            <MapPin className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <span className="truncate">{t('demandTitle')}</span>
          </h3>
          <p className="text-xs font-medium leading-[1.4] text-muted">{t('demandSubtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => void loadDemand()}
          aria-label={t('demandRefresh')}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-surface-subtle text-ink hover:bg-line"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs font-bold text-danger">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-3 space-y-2">
          <div className="h-12 animate-pulse rounded-xl bg-surface-subtle motion-reduce:animate-none" />
          <div className="h-12 animate-pulse rounded-xl bg-surface-subtle motion-reduce:animate-none" />
        </div>
      ) : towns.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-line-strong bg-surface-subtle px-3 py-4 text-center text-xs font-medium text-muted">
          {t('demandEmpty')}
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {towns.map((row) => (
            <div
              key={row.townId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle px-3 py-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-extrabold text-ink">{row.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                      row.status === 'live'
                        ? 'bg-success-surface text-success'
                        : 'bg-accent-surface text-accent-ink'
                    }`}
                  >
                    {row.status === 'live' ? t('statusLive') : t('statusOpen')}
                  </span>
                </div>
                {row.district && <p className="mt-0.5 truncate text-muted">{row.district}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 font-bold tabular-nums text-ink-secondary">
                <span>{t('demandWaiting', { count: row.interestCount })}</span>
                <span>·</span>
                <span>{t('demandShops', { count: row.activeStoreCount })}</span>
                <span>·</span>
                <span>
                  {row.promoSlotsClaimed}/{row.firstNSellers}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
