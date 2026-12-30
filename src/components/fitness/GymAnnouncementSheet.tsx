'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Megaphone, Tag } from 'lucide-react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { apiFetch } from '@/lib/api/client';
import type { GymAnnouncementKind, PublicServiceBusiness } from '@/lib/fitness/types';

export interface GymAnnouncementSheetProps {
  open: boolean;
  gym: PublicServiceBusiness;
  onClose: () => void;
  onSaved: (updated: PublicServiceBusiness) => void;
}

export function GymAnnouncementSheet({
  open,
  gym,
  onClose,
  onSaved,
}: GymAnnouncementSheetProps) {
  const t = useTranslations('fitness');
  const [kind, setKind] = useState<GymAnnouncementKind>('offer');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setError(null);
      setKind(gym.announcement?.kind || 'offer');
      setTitle(gym.announcement?.title || '');
      setBody(gym.announcement?.body || '');
      setExpiresAt(gym.announcement?.expiresAt || '');
    });
  }, [open, gym.announcement]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/fitness/gyms/${encodeURIComponent(gym.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_announcement',
          announcement: {
            kind,
            title: title.trim(),
            body: body.trim(),
            expiresAt: expiresAt.trim(),
          },
        }),
      });
      const json = (await res.json()) as { item?: PublicServiceBusiness; error?: string };
      if (!res.ok || !json.item) {
        setError(json.error || t('membersErrorMsg'));
        return;
      }
      onSaved(json.item);
      onClose();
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
      title={t('announcementSheetTitle')}
      subtitle={t('ownerAutoTranslateTip')}
      footer={
        <button
          type="submit"
          form="gym-announcement-form"
          disabled={busy}
          data-surface="fitness"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-sf-cta px-4 text-sm font-semibold text-white hover:bg-sf-cta-hover disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />}
          <span>{t('announcementSaveBtn')}</span>
        </button>
      }
    >
      <form id="gym-announcement-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-surface="fitness"
            onClick={() => setKind('offer')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold ${
              kind === 'offer'
                ? 'border-sf-cta bg-sf-cta text-white'
                : 'border-line bg-surface-subtle text-ink-secondary'
            }`}
          >
            <Tag className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            <span>{t('announcementKindOffer')}</span>
          </button>
          <button
            type="button"
            data-surface="fitness"
            onClick={() => setKind('notice')}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold ${
              kind === 'notice'
                ? 'border-sf-cta bg-sf-cta text-white'
                : 'border-line bg-surface-subtle text-ink-secondary'
            }`}
          >
            <Megaphone className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            <span>{t('announcementKindNotice')}</span>
          </button>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-ink-secondary">{t('announcementFieldTitle')}</span>
          <input
            type="text"
            required
            minLength={3}
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('announcementFieldTitlePlaceholder')}
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-ink-secondary">{t('announcementFieldBody')}</span>
          <textarea
            rows={2}
            maxLength={300}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t('announcementFieldBodyPlaceholder')}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm leading-[1.55] text-ink placeholder:text-muted"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-ink-secondary">{t('announcementFieldExpires')}</span>
          <input
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink tabular-nums"
          />
        </label>

        {error && (
          <p role="alert" className="text-xs font-semibold text-danger">
            {error}
          </p>
        )}
      </form>
    </ActionBottomSheet>
  );
}
