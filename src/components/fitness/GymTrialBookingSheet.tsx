'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Loader2, Ticket } from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { TicketPassCard } from '@/components/common/TicketPassCard';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import type { PublicServiceBusiness, ServiceLead } from '@/lib/fitness/types';
import { formatTime12h } from '@/lib/fitness/validation';

export interface GymTrialBookingSheetProps {
  open: boolean;
  gym: PublicServiceBusiness | null;
  locale: 'en' | 'kn';
  onClose: () => void;
  onBooked?: (lead: ServiceLead) => void;
}

export function GymTrialBookingSheet({
  open,
  gym,
  locale,
  onClose,
  onBooked,
}: GymTrialBookingSheetProps) {
  const isKn = locale === 'kn';
  const t = useTranslations('fitness');
  const tHub = useTranslations('townHub');
  const { user } = useAuthSession();

  const [userName, setUserName] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookedLead, setBookedLead] = useState<ServiceLead | null>(null);
  const [alreadyBooked, setAlreadyBooked] = useState(false);

  useEffect(() => {
    if (!open || !gym) return;
    queueMicrotask(() => {
      setError(null);
      setBookedLead(null);
      setAlreadyBooked(false);
      setUserName(user?.displayName || '');
      setUserPhone((user?.phone || '').replace(/\D/g, '').slice(-10));
      const first = gym.batches[0];
      setSelectedSlot(
        first
          ? `${first.label} (${formatTime12h(first.startTime)} – ${formatTime12h(first.endTime)})`
          : ''
      );
    });
  }, [open, gym, user]);

  if (!gym) return null;

  const displayName = (isKn && gym.nameKn ? gym.nameKn : gym.name) || gym.name;
  const returnPath = `/${locale}/town-hub?tab=gyms`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v1/fitness/gyms/${encodeURIComponent(gym.id)}/trial`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userName: userName.trim(),
            userPhone: userPhone.trim(),
            preferredSlot: selectedSlot,
          }),
        }
      );
      const json = (await res.json()) as {
        lead?: ServiceLead;
        alreadyBooked?: boolean;
        error?: string;
      };
      if (!res.ok || !json.lead) {
        setError(json.error || t('trialError'));
        return;
      }
      setBookedLead(json.lead);
      setAlreadyBooked(Boolean(json.alreadyBooked));
      onBooked?.(json.lead);
    } catch {
      setError(t('trialError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ActionBottomSheet
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      busy={busy}
      title={bookedLead ? t('trialPassBadge') : t('trialSheetTitle')}
      subtitle={displayName}
      footer={
        !user ? (
          <Link
            href={createSignInHref(locale, returnPath)}
            onClick={onClose}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.45] text-white hover:bg-brand-hover"
          >
            {t('signInCta')}
          </Link>
        ) : bookedLead ? (
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-sf-cta px-4 text-sm font-semibold leading-[1.45] text-white hover:bg-sf-cta-hover"
          >
            Done
          </button>
        ) : (
          <button
            type="submit"
            form="gym-trial-form"
            disabled={busy}
            data-surface="fitness"
            className="hd-press-surface flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold leading-[1.45] text-white hover:bg-sf-cta-hover disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Ticket className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{busy ? t('trialSubmitting') : t('trialSubmitBtn')}</span>
          </button>
        )
      }
    >
      {!user ? (
        <div className="space-y-2 py-2">
          <p className="text-sm font-semibold leading-[1.5] text-ink">
            {t('guestBookTitle')}
          </p>
          <p className="text-xs leading-[1.55] text-ink-secondary">
            {t('guestBookDesc')}
          </p>
        </div>
      ) : bookedLead ? (
        <div className="space-y-3">
          {alreadyBooked && (
            <p className="rounded-xl border border-sf-accent-border bg-sf-accent-soft px-3 py-2 text-center text-xs font-semibold leading-[1.45] text-sf-accent-ink">
              {t('trialAlreadyBooked')}
            </p>
          )}
          <TicketPassCard
            tone="fitness"
            passBadge={t('trialPassBadge')}
            statusLabel={tHub('passActiveBadge')}
            title={displayName}
            subtitle={gym.landmark || gym.address}
            slotLabel={bookedLead.preferredSlot}
            venueLabel={gym.address || gym.landmark}
            passCode={bookedLead.passCode}
            codeLabel={t('trialCodeLabel')}
            codeHint={t('trialCodeHint')}
            copyLabel={tHub('passCopyBtn')}
            copiedLabel={tHub('passCopiedBtn')}
            footerNote={t('trialPassFooter')}
          />
        </div>
      ) : (
        <form id="gym-trial-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <p className="text-xs leading-[1.55] text-ink-secondary">
            {t('trialSheetSubtitle')}
          </p>

          <label className="block space-y-1">
            <span className="text-xs font-semibold leading-[1.45] text-ink-secondary">
              {t('trialNameLabel')}
            </span>
            <input
              type="text"
              required
              minLength={2}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder={t('trialNamePlaceholder')}
              className="min-h-[46px] w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-muted focus:border-sf-accent focus:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold leading-[1.45] text-ink-secondary">
              {t('trialPhoneLabel')}
            </span>
            <input
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={userPhone}
              onChange={(e) => setUserPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder={t('trialPhonePlaceholder')}
              className="min-h-[46px] w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink tabular-nums placeholder:text-muted focus:border-sf-accent focus:outline-none"
            />
          </label>

          <fieldset className="space-y-1.5">
            <legend className="text-xs font-semibold leading-[1.45] text-ink-secondary">
              {t('trialSlotLabel')}
            </legend>
            <div className="space-y-1.5">
              {gym.batches.map((batch, idx) => {
                const value = `${batch.label} (${formatTime12h(batch.startTime)} – ${formatTime12h(batch.endTime)})`;
                const active = selectedSlot === value;
                const label = (isKn && batch.labelKn ? batch.labelKn : batch.label) || batch.label;
                return (
                  <button
                    key={`${batch.label}-${idx}`}
                    type="button"
                    data-surface="fitness"
                    onClick={() => setSelectedSlot(value)}
                    className={`flex min-h-[46px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors duration-150 ${
                      active
                        ? 'border-sf-accent bg-sf-accent-soft font-semibold text-sf-accent-ink'
                        : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                    }`}
                  >
                    <span className="min-w-0 truncate">{label}</span>
                    <span className="shrink-0 tabular-nums opacity-90">
                      {formatTime12h(batch.startTime)} – {formatTime12h(batch.endTime)}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-xl border border-danger/30 bg-danger-surface px-3 py-2 text-xs font-semibold leading-[1.45] text-danger">
              {error}
            </p>
          )}
        </form>
      )}
    </ActionBottomSheet>
  );
}
