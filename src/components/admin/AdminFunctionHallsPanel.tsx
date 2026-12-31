'use client';

import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Building2, Check, Loader2, Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { apiFetch } from '@/lib/api/client';
import type { FunctionHall, HallPlanId } from '@/lib/halls/types';
import { formatInrAmount } from '@/lib/town-hub/validation';

interface AdminFunctionHallsPanelProps {
  townId: string;
}

export function AdminFunctionHallsPanel({ townId }: AdminFunctionHallsPanelProps) {
  const t = useTranslations('functionHalls');
  const [items, setItems] = useState<FunctionHall[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async (targetTownId: string) => {
    setLoading(true);
    try {
      const qs = targetTownId ? `?townId=${encodeURIComponent(targetTownId)}` : '';
      const res = await apiFetch(`/api/v1/admin/halls${qs}`, { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as { items?: FunctionHall[] };
        setItems(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load(townId);
    });
    return () => {
      active = false;
    };
  }, [townId, load]);

  const mutate = async (
    hallId: string,
    action: 'approve' | 'suspend' | 'activate' | 'toggle_verified' | 'set_plan',
    planId?: HallPlanId
  ) => {
    setBusyId(hallId);
    setMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/halls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hallId, action, ...(planId ? { planId } : {}) }),
      });
      if (res.ok) {
        await load(townId);
        setMsg('Updated.');
      } else {
        setMsg('Update failed.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      {msg && (
        <p className="rounded-xl bg-info-surface px-3 py-2 text-xs font-semibold text-brand dark:text-info">
          {msg}
        </p>
      )}
      {loading ? (
        <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-line bg-surface">
          <Loader2 className="h-5 w-5 animate-spin text-brand dark:text-info" aria-hidden="true" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center text-xs text-ink-secondary">
          <Building2 className="mx-auto mb-2 h-6 w-6 text-muted" aria-hidden="true" />
          <p>{t('adminEmpty')}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((hall) => {
            const busy = busyId === hall.hallId;
            return (
              <div
                key={hall.hallId}
                className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-bold text-ink">{hall.nameEn}</p>
                    {hall.isVerified && (
                      <BadgeCheck className="h-4 w-4 text-brand dark:text-info" aria-hidden="true" />
                    )}
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-ink-secondary">
                      {hall.status === 'approved'
                        ? t('verified')
                        : hall.status === 'pending'
                          ? t('pendingApproval')
                          : t('suspended')}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary tabular-nums">
                    {hall.townName} · {t('guestsShort', { count: hall.capacity })} ·{' '}
                    {formatInrAmount(hall.startingTariffInr)} · {hall.phone}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Hall plan"
                    disabled={busy}
                    value={hall.planId}
                    onChange={(e) =>
                      void mutate(hall.hallId, 'set_plan', e.target.value as HallPlanId)
                    }
                    className="min-h-[40px] rounded-xl border border-line bg-surface-subtle px-2 text-xs font-semibold text-ink"
                  >
                    <option value="starter">{t('planStarter')}</option>
                    <option value="growth">{t('planGrowth')}</option>
                    <option value="power">{t('planPower')}</option>
                  </select>

                  {hall.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void mutate(hall.hallId, 'approve')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-success px-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('adminApprove')}</span>
                    </button>
                  )}

                  {hall.status === 'approved' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void mutate(hall.hallId, 'suspend')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-warning/40 bg-warning-surface px-3 text-xs font-semibold text-warning disabled:opacity-50"
                    >
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('adminSuspend')}</span>
                    </button>
                  )}

                  {hall.status === 'suspended' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void mutate(hall.hallId, 'activate')}
                      className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-brand px-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('adminActivate')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
