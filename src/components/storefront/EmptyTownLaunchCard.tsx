'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Bell, CheckCircle2, Share2, Store } from 'lucide-react';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { apiFetch } from '@/lib/api/client';

interface Props {
  townId: string;
  townName: string;
  district?: string;
  pinCode?: string;
}

export function EmptyTownLaunchCard({ townId, townName, district = '', pinCode = '' }: Props) {
  const locale = useLocale() === 'kn' ? 'kn' : 'en';
  const t = useTranslations('selfActivatingTowns');
  const { config } = usePublicConfig();
  const actions = config.globalConfig?.launch?.emptyTownBuyerActions ?? {
    notifyMeEnabled: true,
    inviteShopWhatsappEnabled: true,
  };

  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayTown = townName || townId;

  const handleNotify = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/towns/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          townId,
          townName: displayTown,
          district,
          pinCode,
          phoneOrEmail: contact.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || t('notifyError'));
      }
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('notifyError'));
    } finally {
      setSubmitting(false);
    }
  };

  const shareText = encodeURIComponent(
    t('whatsappInviteText', { town: displayTown })
  );
  const waHref = `https://wa.me/?text=${shareText}`;

  return (
    <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-5 text-center sm:p-6">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-info-surface text-brand dark:text-info">
        <Store className="h-6 w-6" aria-hidden="true" />
      </div>

      <h3 className="mt-3 text-base font-extrabold leading-[1.4] text-ink">
        {t('emptyHeading', { town: displayTown })}
      </h3>
      <p className="mx-auto mt-1 max-w-md text-xs font-medium leading-[1.4] text-muted">
        {t('emptySub')}
      </p>

      {actions.notifyMeEnabled && (
        <div className="mx-auto mt-4 max-w-md space-y-2">
          {saved ? (
            <div
              role="status"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-success/25 bg-success-surface px-4 text-xs font-extrabold leading-[1.4] text-success"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('notifySaved', { town: displayTown })}</span>
            </div>
          ) : (
            <>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={t('contactPlaceholder')}
                aria-label={t('contactPlaceholder')}
                className="min-h-[44px] w-full rounded-xl border border-line bg-surface-subtle px-3 text-sm font-medium text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleNotify()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-xs font-extrabold leading-[1.4] text-white hover:bg-brand-hover disabled:opacity-60"
              >
                <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitting ? t('notifySaving') : t('notifyBtn', { town: displayTown })}</span>
              </button>
            </>
          )}
          {error && (
            <p role="alert" className="text-xs font-bold leading-[1.4] text-danger">
              {error}
            </p>
          )}
        </div>
      )}

      <div className="mx-auto mt-3 flex max-w-md flex-col gap-2 sm:flex-row">
        {actions.inviteShopWhatsappEnabled && (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface-subtle px-3 text-xs font-extrabold leading-[1.4] text-ink hover:bg-line"
          >
            <Share2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>{t('inviteShopBtn')}</span>
          </a>
        )}
        <Link
          href={`/${locale}/vendor/onboarding`}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-accent bg-accent-surface px-3 text-xs font-extrabold leading-[1.4] text-accent-ink hover:opacity-90"
        >
          <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t('registerShopBtn')}</span>
        </Link>
      </div>
    </div>
  );
}
