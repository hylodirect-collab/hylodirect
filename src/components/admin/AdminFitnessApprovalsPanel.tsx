'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BadgeCheck,
  Check,
  Database,
  Dumbbell,
  Loader2,
  Pause,
  Play,
  Trash2,
} from 'lucide-react';
import { StatusPill } from '@/components/common/BrandUI';
import { apiFetch } from '@/lib/api/client';
import type { PublicServiceBusiness } from '@/lib/fitness/types';
import { formatInrAmount } from '@/lib/town-hub/validation';

export interface AdminFitnessApprovalsPanelProps {
  townId: string;
  townName: string;
}

export function AdminFitnessApprovalsPanel({
  townId,
  townName,
}: AdminFitnessApprovalsPanelProps) {
  const [items, setItems] = useState<Array<PublicServiceBusiness & { ownerUid?: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadGyms = useCallback(async (targetTownId: string) => {
    if (!targetTownId) return;
    setLoading(true);
    try {
      const res = await apiFetch(
        `/api/v1/fitness/gyms?townId=${encodeURIComponent(targetTownId)}&admin=1`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          items?: Array<PublicServiceBusiness & { ownerUid?: string }>;
        };
        setItems(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!townId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) void loadGyms(townId);
    });
    return () => {
      active = false;
    };
  }, [townId, loadGyms]);

  const handleAction = async (id: string, action: 'approve' | 'pause' | 'activate') => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await apiFetch(`/api/v1/fitness/gyms/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await loadGyms(townId);
        setMsg(
          action === 'approve'
            ? 'Gym approved and verified.'
            : action === 'pause'
              ? 'Gym paused.'
              : 'Gym reactivated.'
        );
      } else {
        setMsg('Action failed. Please try again.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleSeed = async () => {
    if (!townId || seeding) return;
    setSeeding(true);
    setMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/fitness/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ townId, townName }),
      });
      if (res.ok) {
        setMsg(`Seeded 2 sample gyms for ${townName}.`);
        await loadGyms(townId);
      } else {
        setMsg('Could not seed sample gyms.');
      }
    } finally {
      setSeeding(false);
    }
  };

  const handleClearSeed = async () => {
    if (!townId || clearing) return;
    setClearing(true);
    setMsg(null);
    try {
      const res = await apiFetch(
        `/api/v1/admin/fitness/seed?townId=${encodeURIComponent(townId)}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        const json = (await res.json()) as { deleted?: number };
        setMsg(`Removed ${json.deleted ?? 0} sample gyms from ${townName}.`);
        await loadGyms(townId);
      }
    } finally {
      setClearing(false);
    }
  };

  return (
    <div data-surface="fitness" data-module="gyms" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-3.5">
        <div className="flex items-center gap-2">
          <Dumbbell className="h-4.5 w-4.5 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold text-ink">Gyms & Fitness Approvals</h3>
            <p className="text-xs text-ink-secondary">{townName}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seeding || !townId}
            onClick={() => void handleSeed()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 text-xs font-semibold text-sf-accent-ink hover:opacity-90 disabled:opacity-50"
          >
            {seeding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Database className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>Seed 2 Test Gyms</span>
          </button>
          <button
            type="button"
            disabled={clearing || !townId}
            onClick={() => void handleClearSeed()}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold text-danger hover:bg-danger-surface disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Clear Test</span>
          </button>
        </div>
      </div>

      {msg && (
        <p role="status" className="rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3.5 py-2 text-xs font-semibold text-sf-accent-ink">
          {msg}
        </p>
      )}

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-6 text-center text-xs text-muted">
          No gyms submitted yet for {townName}.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((gym) => (
            <div
              key={gym.id}
              className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-bold text-ink">{gym.name}</span>
                  {gym.isVerified && (
                    <BadgeCheck className="h-4 w-4 shrink-0 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                  )}
                  <StatusPill
                    tone={
                      gym.status === 'active'
                        ? 'success'
                        : gym.status === 'pending'
                          ? 'accent'
                          : 'neutral'
                    }
                  >
                    {gym.status}
                  </StatusPill>
                  {gym.isSeedData && (
                    <StatusPill tone="info">Test</StatusPill>
                  )}
                </div>
                <p className="text-xs text-ink-secondary">
                  {gym.landmark || gym.address} · {gym.phone}
                  {gym.instagram ? ` · ${gym.instagram}` : ''}
                </p>
                {typeof gym.lowestMonthlyInr === 'number' && (
                  <p className="text-xs font-medium text-muted tabular-nums">
                    From {formatInrAmount(gym.lowestMonthlyInr)}/mo · {gym.batches.length} batches
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {gym.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === gym.id}
                    onClick={() => void handleAction(gym.id, 'approve')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-sf-cta px-3.5 text-xs font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                )}
                {gym.status === 'active' && (
                  <button
                    type="button"
                    disabled={busyId === gym.id}
                    onClick={() => void handleAction(gym.id, 'pause')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50"
                  >
                    <Pause className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Pause</span>
                  </button>
                )}
                {gym.status === 'paused' && (
                  <button
                    type="button"
                    disabled={busyId === gym.id}
                    onClick={() => void handleAction(gym.id, 'activate')}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 text-xs font-semibold text-sf-accent-ink hover:opacity-90 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Activate</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
