'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill } from '@/components/common/BrandUI';
import { EmptyState } from '@/components/common/EmptyState';
import { apiFetch } from '@/lib/api/client';
import type {
  FitnessMember,
  FitnessMemberCounts,
  FitnessMemberFilter,
  PublicServiceBusiness,
} from '@/lib/fitness/types';
import {
  addMonthsToYmd,
  buildRenewalWhatsAppHref,
  computeDaysUntilExpiry,
  formatYmdDisplay,
  getTodayIstYmd,
  inferMonthsFromPlanLabel,
  isSameIstDay,
} from '@/lib/fitness/validation';
import { formatInrAmount } from '@/lib/town-hub/validation';

export interface GymMembersTrackerPanelProps {
  gym: PublicServiceBusiness;
  locale: 'en' | 'kn';
  onFeedback: (kind: 'ok' | 'err', text: string) => void;
}

export function GymMembersTrackerPanel({
  gym,
  locale,
  onFeedback,
}: GymMembersTrackerPanelProps) {
  const t = useTranslations('fitness');
  const [filter, setFilter] = useState<FitnessMemberFilter>('active');
  const [autoPickedExpiring, setAutoPickedExpiring] = useState(false);
  const [members, setMembers] = useState<FitnessMember[]>([]);
  const [counts, setCounts] = useState<FitnessMemberCounts>({
    active: 0,
    expiring7d: 0,
    expired: 0,
  });
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add Member Sheet
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addPlanLabel, setAddPlanLabel] = useState(gym.plans[0]?.durationLabel || '1 Month');
  const [addCustomPlan, setAddCustomPlan] = useState('');
  const [addAmount, setAddAmount] = useState(String(gym.plans[0]?.priceInr ?? ''));
  const [addStart, setAddStart] = useState(getTodayIstYmd());
  const [addBatch, setAddBatch] = useState(gym.batches[0]?.label || 'General');
  const [addBusy, setAddBusy] = useState(false);

  // Renew Sheet
  const [renewTarget, setRenewTarget] = useState<FitnessMember | null>(null);
  const [renewPlan, setRenewPlan] = useState('');
  const [renewAmount, setRenewAmount] = useState('');
  const [renewBusy, setRenewBusy] = useState(false);

  // Overflow Menu & Delete Confirm
  const [menuTarget, setMenuTarget] = useState<FitnessMember | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FitnessMember | null>(null);

  const resolvedAddPlan = addPlanLabel === '__custom__' ? addCustomPlan.trim() || '1 Month' : addPlanLabel;
  const computedAddExpiry = addMonthsToYmd(addStart, inferMonthsFromPlanLabel(resolvedAddPlan));

  const loadPage = useCallback(
    async (targetFilter: FitnessMemberFilter, cursor: string | null = null, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({
          businessId: gym.id,
          filter: targetFilter,
        });
        if (cursor) params.set('cursor', cursor);
        const res = await apiFetch(`/api/v1/fitness/members?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!res.ok) {
          onFeedback('err', t('membersErrorMsg'));
          return;
        }
        const json = (await res.json()) as {
          items?: FitnessMember[];
          nextCursor?: string | null;
          counts?: FitnessMemberCounts;
        };
        const rows = Array.isArray(json.items) ? json.items : [];
        setMembers((prev) => (append ? [...prev, ...rows] : rows));
        setNextCursor(json.nextCursor ?? null);
        if (!append && json.counts) {
          setCounts(json.counts);
          if (!autoPickedExpiring && targetFilter === 'active' && json.counts.expiring7d > 0) {
            setAutoPickedExpiring(true);
            setFilter('expiring');
          } else if (!autoPickedExpiring) {
            setAutoPickedExpiring(true);
          }
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [gym.id, onFeedback, t, autoPickedExpiring]
  );

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadPage(filter, null, false);
    });
    return () => {
      active = false;
    };
  }, [filter, loadPage]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addBusy) return;
    setAddBusy(true);
    try {
      const res = await apiFetch('/api/v1/fitness/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessId: gym.id,
          name: addName.trim(),
          phone: addPhone.trim(),
          planLabel: resolvedAddPlan,
          amountPaidInr: Number(addAmount || 0),
          startDate: addStart,
          expiryDate: computedAddExpiry,
          batchLabel: addBatch,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        onFeedback('err', json.error || t('membersErrorMsg'));
        return;
      }
      setAddOpen(false);
      setAddName('');
      setAddPhone('');
      setAddCustomPlan('');
      onFeedback('ok', t('membersSavedMsg'));
      await loadPage(filter, null, false);
    } finally {
      setAddBusy(false);
    }
  };

  const handleRemind = async (member: FitnessMember) => {
    const href = buildRenewalWhatsAppHref({
      phone: member.phone,
      locale,
      gymName: gym.name,
      memberName: member.name,
      expiryDate: member.expiryDate,
      planLabel: member.planLabel,
      amountInr: member.amountPaidInr,
      upiId: gym.upiId,
    });
    if (href) {
      window.open(href, '_blank', 'noopener,noreferrer');
    }
    setBusyId(member.id);
    try {
      const res = await apiFetch(`/api/v1/fitness/members/${encodeURIComponent(member.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remind' }),
      });
      if (res.ok) {
        const json = (await res.json()) as { member?: FitnessMember };
        if (json.member) {
          setMembers((prev) => prev.map((m) => (m.id === member.id ? json.member! : m)));
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget || renewBusy) return;
    setRenewBusy(true);
    try {
      const res = await apiFetch(`/api/v1/fitness/members/${encodeURIComponent(renewTarget.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'renew',
          planLabel: renewPlan,
          amountPaidInr: Number(renewAmount || 0),
        }),
      });
      if (!res.ok) {
        onFeedback('err', t('membersErrorMsg'));
        return;
      }
      setRenewTarget(null);
      onFeedback('ok', t('membersRenewedMsg'));
      await loadPage(filter, null, false);
    } finally {
      setRenewBusy(false);
    }
  };

  const handleStatusToggle = async (member: FitnessMember, action: 'pause' | 'resume') => {
    setMenuTarget(null);
    setBusyId(member.id);
    try {
      const res = await apiFetch(`/api/v1/fitness/members/${encodeURIComponent(member.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        await loadPage(filter, null, false);
      } else {
        onFeedback('err', t('membersErrorMsg'));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/v1/fitness/members/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDeleteTarget(null);
        await loadPage(filter, null, false);
      } else {
        onFeedback('err', t('membersErrorMsg'));
      }
    } finally {
      setBusyId(null);
    }
  };

  const chips: Array<{ id: FitnessMemberFilter; label: string }> = [
    { id: 'expiring', label: t('membersFilterExpiring') },
    { id: 'active', label: t('membersFilterActive') },
    { id: 'expired', label: t('membersFilterExpired') },
    { id: 'paused', label: t('membersFilterPaused') },
  ];

  return (
    <div className="space-y-3.5">
      {/* Compact KPI Strip */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-sf-accent-border bg-sf-accent-soft p-3 text-center">
          <p className="text-xl font-bold leading-[1.2] text-sf-accent-ink tabular-nums">
            {counts.active}
          </p>
          <p className="mt-0.5 text-xs font-medium text-ink-secondary">
            {t('membersKpiActive')}
          </p>
        </div>
        <div className="rounded-2xl border border-accent/35 bg-accent-surface p-3 text-center">
          <p className="text-xl font-bold leading-[1.2] text-accent-ink tabular-nums">
            {counts.expiring7d}
          </p>
          <p className="mt-0.5 text-xs font-medium text-ink-secondary">
            {t('membersKpiExpiring')}
          </p>
        </div>
        <div className="rounded-2xl border border-danger/30 bg-danger-surface p-3 text-center">
          <p className="text-xl font-bold leading-[1.2] text-danger tabular-nums">
            {counts.expired}
          </p>
          <p className="mt-0.5 text-xs font-medium text-ink-secondary">
            {t('membersKpiExpired')}
          </p>
        </div>
      </div>

      {/* Filter Chips + Add Member */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="-mx-3.5 flex flex-1 gap-1.5 overflow-x-auto px-3.5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
          {chips.map((c) => {
            const active = filter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(c.id)}
                className={`hd-press-surface min-h-[38px] shrink-0 rounded-full border px-3 text-xs font-semibold ${
                  active
                    ? 'border-sf-cta bg-sf-cta text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-sf-accent-border hover:text-ink'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setAddStart(getTodayIstYmd());
            setAddOpen(true);
          }}
          className="hd-press-surface inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full bg-sf-cta px-3.5 text-xs font-semibold text-white hover:bg-sf-cta-hover"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{t('membersAddBtn')}</span>
        </button>
      </div>

      {/* Members List */}
      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
        </div>
      ) : members.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t('membersEmptyTitle')}
          description={t('membersEmptyDesc')}
          ctaLabel={t('membersAddBtn')}
          onCta={() => setAddOpen(true)}
        />
      ) : (
        <div className="space-y-2.5">
          {members.map((m) => {
            const daysLeft = computeDaysUntilExpiry(m.expiryDate);
            const remindedToday = isSameIstDay(m.lastReminderAt);
            const statusTone =
              m.status === 'paused'
                ? 'neutral'
                : daysLeft < 0
                  ? 'danger'
                  : daysLeft <= 7
                    ? 'accent'
                    : 'success';
            const expiryText =
              m.status === 'paused'
                ? t('membersFilterPaused')
                : daysLeft < 0
                  ? t('membersExpiredAgo', { days: Math.abs(daysLeft) })
                  : daysLeft === 0
                    ? t('membersExpiresToday')
                    : t('membersDaysLeft', { days: daysLeft });

            return (
              <div
                key={m.id}
                className="space-y-2.5 rounded-2xl border border-line bg-surface p-3.5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold leading-[1.4] text-ink">
                      {m.name}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-secondary tabular-nums">
                      {m.planLabel} · {m.batchLabel} · {formatYmdDisplay(m.expiryDate, locale)}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    <StatusPill tone={statusTone} className="tabular-nums">
                      {expiryText}
                    </StatusPill>
                    <span className="text-xs font-bold text-ink tabular-nums">
                      {formatInrAmount(m.amountPaidInr)}
                    </span>
                  </div>
                </div>

                {remindedToday && (
                  <p className="inline-flex items-center gap-1 rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-medium text-muted">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" strokeWidth={2} aria-hidden="true" />
                    <span>{t('membersRemindedToday')}</span>
                  </p>
                )}

                <div className="flex items-center gap-2 border-t border-line pt-2.5">
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => {
                      setRenewTarget(m);
                      setRenewPlan(m.planLabel);
                      const matched = gym.plans.find((p) => p.durationLabel === m.planLabel);
                      setRenewAmount(String(matched?.priceInr ?? m.amountPaidInr));
                    }}
                    className="hd-press-surface inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-sf-cta px-3 text-xs font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>{t('membersRenewBtn')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void handleRemind(m)}
                    className="hd-press-surface inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-success/35 bg-success-surface px-3 text-xs font-semibold text-success hover:opacity-90 disabled:opacity-50"
                  >
                    <MessageCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>{t('membersRemindBtn')}</span>
                  </button>

                  <button
                    type="button"
                    aria-label={t('membersMoreAria', { name: m.name })}
                    onClick={() => setMenuTarget(m)}
                    className="hd-press-surface inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-surface-subtle"
                  >
                    <MoreHorizontal className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}

          {nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadPage(filter, nextCursor, true)}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-subtle disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />}
              <span>{t('membersLoadMore')}</span>
            </button>
          )}
        </div>
      )}

      {/* Add Member Sheet */}
      <ActionBottomSheet
        open={addOpen}
        onClose={() => {
          if (!addBusy) setAddOpen(false);
        }}
        busy={addBusy}
        title={t('membersAddTitle')}
        subtitle={gym.name}
        footer={
          <button
            type="submit"
            form="add-fitness-member-form"
            disabled={addBusy}
            data-surface="fitness"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
          >
            {addBusy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />}
            <span>{addBusy ? t('membersSaving') : t('membersSaveBtn')}</span>
          </button>
        }
      >
        <form id="add-fitness-member-form" onSubmit={(e) => void handleAddMember(e)} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldName')}</span>
            <input
              type="text"
              required
              minLength={2}
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldPhone')}</span>
            <input
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={addPhone}
              onChange={(e) => setAddPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldPlan')}</span>
              <select
                value={addPlanLabel}
                onChange={(e) => {
                  const val = e.target.value;
                  setAddPlanLabel(val);
                  const found = gym.plans.find((p) => p.durationLabel === val);
                  if (found) setAddAmount(String(found.priceInr));
                }}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-sm text-ink"
              >
                {gym.plans.map((p) => (
                  <option key={p.durationLabel} value={p.durationLabel}>
                    {p.durationLabel}
                  </option>
                ))}
                <option value="__custom__">Custom</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldAmount')}</span>
              <input
                type="number"
                required
                min={0}
                value={addAmount}
                onChange={(e) => setAddAmount(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums"
              />
            </label>
          </div>
          {addPlanLabel === '__custom__' && (
            <input
              type="text"
              required
              value={addCustomPlan}
              onChange={(e) => setAddCustomPlan(e.target.value)}
              placeholder="e.g. 2 Months"
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
            />
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldStart')}</span>
              <input
                type="date"
                required
                value={addStart}
                onChange={(e) => setAddStart(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-sm text-ink tabular-nums"
              />
            </label>
            <div className="space-y-1">
              <span className="block text-xs font-semibold text-ink-secondary">{t('membersFieldExpiry')}</span>
              <p className="flex min-h-[44px] items-center rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 text-sm font-bold text-sf-accent-ink tabular-nums">
                {formatYmdDisplay(computedAddExpiry, locale)}
              </p>
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldBatch')}</span>
            <select
              value={addBatch}
              onChange={(e) => setAddBatch(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-2.5 text-sm text-ink"
            >
              {gym.batches.map((b) => (
                <option key={b.label} value={b.label}>
                  {b.label}
                </option>
              ))}
              <option value="General">General</option>
            </select>
          </label>
        </form>
      </ActionBottomSheet>

      {/* Renew Sheet */}
      <ActionBottomSheet
        open={Boolean(renewTarget)}
        onClose={() => {
          if (!renewBusy) setRenewTarget(null);
        }}
        busy={renewBusy}
        title={t('membersRenewTitle')}
        subtitle={renewTarget?.name}
        footer={
          <button
            type="submit"
            form="renew-fitness-member-form"
            disabled={renewBusy}
            data-surface="fitness"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
          >
            {renewBusy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />}
            <span>{t('membersRenewSubmit')}</span>
          </button>
        }
      >
        {renewTarget && (
          <form id="renew-fitness-member-form" onSubmit={(e) => void handleRenewSubmit(e)} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldPlan')}</span>
              <select
                value={renewPlan}
                onChange={(e) => {
                  const val = e.target.value;
                  setRenewPlan(val);
                  const found = gym.plans.find((p) => p.durationLabel === val);
                  if (found) setRenewAmount(String(found.priceInr));
                }}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
              >
                {gym.plans.map((p) => (
                  <option key={p.durationLabel} value={p.durationLabel}>
                    {p.durationLabel}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-ink-secondary">{t('membersFieldAmount')}</span>
              <input
                type="number"
                required
                min={0}
                value={renewAmount}
                onChange={(e) => setRenewAmount(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums"
              />
            </label>
            <p className="rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 py-2 text-xs font-semibold text-sf-accent-ink tabular-nums">
              {t('membersFieldExpiry')}:{' '}
              {formatYmdDisplay(
                addMonthsToYmd(
                  renewTarget.expiryDate >= getTodayIstYmd()
                    ? renewTarget.expiryDate
                    : getTodayIstYmd(),
                  inferMonthsFromPlanLabel(renewPlan)
                ),
                locale
              )}
            </p>
          </form>
        )}
      </ActionBottomSheet>

      {/* Overflow Actions Sheet */}
      <ActionBottomSheet
        open={Boolean(menuTarget)}
        onClose={() => setMenuTarget(null)}
        title={menuTarget?.name || ''}
      >
        {menuTarget && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() =>
                void handleStatusToggle(
                  menuTarget,
                  menuTarget.status === 'paused' ? 'resume' : 'pause'
                )
              }
              className="flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-subtle"
            >
              {menuTarget.status === 'paused' ? (
                <>
                  <Play className="h-4 w-4 text-sf-accent-ink" strokeWidth={2} aria-hidden="true" />
                  <span>{t('membersResumeBtn')}</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4 text-muted" strokeWidth={2} aria-hidden="true" />
                  <span>{t('membersPauseBtn')}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                const target = menuTarget;
                setMenuTarget(null);
                setDeleteTarget(target);
              }}
              className="flex min-h-[48px] w-full items-center gap-2.5 rounded-xl border border-danger/30 bg-danger-surface px-4 text-sm font-semibold text-danger"
            >
              <Trash2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>{t('membersDeleteBtn')}</span>
            </button>
          </div>
        )}
      </ActionBottomSheet>

      {/* Delete Confirm Sheet */}
      <ActionBottomSheet
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('membersDeleteTitle')}
        subtitle={
          deleteTarget ? t('membersDeleteDesc', { name: deleteTarget.name }) : undefined
        }
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="min-h-[44px] rounded-xl border border-line-strong bg-surface text-xs font-semibold text-ink"
            >
              {t('membersCancelBtn')}
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteConfirm()}
              className="min-h-[44px] rounded-xl bg-danger text-xs font-semibold text-white"
            >
              {t('membersDeleteConfirm')}
            </button>
          </div>
        }
      >
        <p className="text-xs leading-[1.55] text-ink-secondary">
          {deleteTarget?.phone} · {deleteTarget?.planLabel}
        </p>
      </ActionBottomSheet>
    </div>
  );
}
