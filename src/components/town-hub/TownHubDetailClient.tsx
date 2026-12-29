'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  BadgeCheck,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Flag,
  MapPin,
  Share2,
  Store,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill } from '@/components/common/BrandUI';
import { EmptyState } from '@/components/common/EmptyState';
import { TownHubShareSheet } from '@/components/town-hub/TownHubShareSheet';
import {
  ContactActionBar,
  ExpiryBadge,
  ListingSkeleton,
  MediaCarousel,
} from '@/components/town-hub/ui';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import { NOTICE_CATEGORY_STYLES, PLAN_BADGE_STYLES } from '@/lib/design-config';
import type {
  PublicTownListing,
  TownListingPatchAction,
  TownReportReason,
} from '@/lib/town-hub/types';
import { formatInrAmount, formatSalaryRange, VALID_REPORT_REASONS } from '@/lib/town-hub/validation';

interface TownHubDetailClientProps {
  locale: 'en' | 'kn';
  category: string;
  id: string;
}

export function TownHubDetailClient({
  locale,
  category,
  id,
}: TownHubDetailClientProps) {
  const t = useTranslations('townHub');
  const { user } = useAuthSession();
  const [item, setItem] = useState<PublicTownListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [guestSheetOpen, setGuestSheetOpen] = useState(false);
  const [reportingBusy, setReportingBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs] = useState<number>(() => Date.now());

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  useEffect(() => {
    let active = true;
    void fetch(`/api/v1/town-hub/listings/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    })
      .then((res) => {
        if (!res.ok) throw new Error('Not found');
        return res.json() as Promise<{ item?: PublicTownListing }>;
      })
      .then((data) => {
        if (!active) return;
        if (!data.item) setNotFound(true);
        else setItem(data.item);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setNotFound(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const handleAction = async (action: TownListingPatchAction) => {
    if (!item || actionBusy) return;
    setActionBusy(true);
    try {
      const res = await apiFetch(`/api/v1/town-hub/listings/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as { item?: PublicTownListing };
      if (!res.ok || !json.item) {
        showToast(t('actionError'));
        return;
      }
      setItem(json.item);
      showToast(t('actionSuccess'));
    } catch {
      showToast(t('actionError'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleSubmitReport = async (reason: TownReportReason) => {
    if (!item || reportingBusy) return;
    setReportingBusy(true);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(item.id)}/report`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        }
      );
      const json = (await res.json()) as {
        alreadyReported?: boolean;
        autoHidden?: boolean;
        error?: string;
      };
      if (!res.ok) {
        showToast(json.error || t('reportError'));
        return;
      }
      setReportOpen(false);
      if (json.alreadyReported) showToast(t('reportAlreadySubmitted'));
      else if (json.autoHidden) showToast(t('reportAutoHidden'));
      else showToast(t('reportSubmitted'));
    } catch {
      showToast(t('reportError'));
    } finally {
      setReportingBusy(false);
    }
  };

  const expiryLabels = {
    expired: t('expiryExpired'),
    endsIn: t('expiryEndsIn'),
    days: t('expiryDays'),
    hours: t('expiryHours'),
    mins: t('expiryMins'),
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas p-4">
        <div className="mx-auto max-w-2xl">
          <ListingSkeleton variant="listing" count={1} />
        </div>
      </div>
    );
  }

  if (notFound || !item) {
    return (
      <div className="min-h-screen bg-canvas px-4 py-12">
        <div className="mx-auto max-w-md space-y-4">
          <EmptyState
            icon={BadgeCheck}
            title={t('detailNotFoundTitle')}
            description={t('detailNotFoundDesc')}
          />
          <Link
            href={`/${locale}/town-hub`}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink"
          >
            {t('backToHub')}
          </Link>
        </div>
      </div>
    );
  }

  const isInactive = Boolean(item.isInactive || item.status !== 'active');
  const discountPct =
    item.type === 'flash_deal' && item.mrpAmount && item.mrpAmount > item.priceAmount
      ? Math.round(((item.mrpAmount - item.priceAmount) / item.mrpAmount) * 100)
      : 0;
  const returnPath = `/${locale}/town-hub/${category}/${id}`;

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3.5 py-2.5">
          <Link
            href={`/${locale}/town-hub`}
            aria-label={t('backToHub')}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <span className="min-w-0 flex-1 truncate text-center text-sm font-semibold leading-[1.5] text-ink">
            {item.townName}
          </span>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            aria-label={t('shareLabel')}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
          >
            <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-3.5 py-4">
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          {(item.type !== 'job' || item.images.length > 0) && (
            <MediaCarousel
              images={item.images}
              fallbackLabel={t('noPhoto')}
              priority
              imageClassName={isInactive ? 'grayscale-[0.6]' : ''}
            />
          )}

          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {item.type === 'update' ? (
                <>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium leading-[1.5] ${NOTICE_CATEGORY_STYLES[item.category]}`}
                  >
                    {t(`categories.${item.category}`)}
                  </span>
                  <StatusPill tone={isInactive ? 'neutral' : 'success'} className="leading-[1.5]">
                    <BadgeCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{isInactive ? t('inactiveBadge') : t('verifiedBadge')}</span>
                  </StatusPill>
                </>
              ) : item.type === 'rent' ? (
                <StatusPill tone={isInactive ? 'neutral' : 'info'} className="leading-[1.5]">
                  <span>{isInactive ? t('inactiveBadge') : t(`categories.${item.category}`)}</span>
                </StatusPill>
              ) : item.type === 'job' ? (
                <>
                  {isInactive ? (
                    <StatusPill tone="neutral" className="leading-[1.5]">
                      <span>{t('jobFilledBadge')}</span>
                    </StatusPill>
                  ) : item.isUrgentHiring ? (
                    <StatusPill tone="accent" className="leading-[1.5]">
                      <span>{t('urgentHiringBadge')}</span>
                    </StatusPill>
                  ) : (
                    <StatusPill tone="info" className="leading-[1.5]">
                      <Briefcase className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t('tabJobs')}</span>
                    </StatusPill>
                  )}
                </>
              ) : (
                <>
                  <StatusPill tone={isInactive ? 'neutral' : 'accent'} className="leading-[1.5]">
                    <span>{isInactive ? t('inactiveBadge') : t('leftCount', { count: item.remainingCount })}</span>
                  </StatusPill>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium leading-[1.5] ${
                      PLAN_BADGE_STYLES[item.planId] ?? PLAN_BADGE_STYLES.starter
                    }`}
                  >
                    {item.planId === 'power' ? 'Power' : 'Growth'}
                  </span>
                </>
              )}

              <ExpiryBadge expiresAt={item.expiresAt} now={nowMs} labels={expiryLabels} />
            </div>

            {item.type === 'rent' && (
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-xl font-bold leading-[1.45] text-ink tabular-nums">
                  {t('rentPerMonth', { amount: formatInrAmount(item.rentAmount) })}
                </span>
                {item.depositAmount !== undefined && (
                  <span className="text-xs font-medium leading-[1.5] text-ink-secondary tabular-nums">
                    {t('depositLabel', { amount: formatInrAmount(item.depositAmount) })}
                  </span>
                )}
              </div>
            )}

            {item.type === 'job' && (
              <div className="space-y-1">
                <p className="text-sm font-semibold leading-[1.5] text-brand dark:text-info">
                  {item.businessName}
                </p>
                <p className="text-xl font-bold leading-[1.45] text-ink tabular-nums">
                  {formatSalaryRange(item.salaryMin, item.salaryMax, item.salaryPeriod, {
                    perMonth: t('salaryPerMonth'),
                    perDay: t('salaryPerDay'),
                    negotiable: t('salaryNegotiable'),
                  })}
                </p>
              </div>
            )}

            {item.type === 'flash_deal' && (
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-xl font-bold leading-[1.45] text-ink tabular-nums">
                  {formatInrAmount(item.priceAmount)}
                </span>
                {item.mrpAmount && (
                  <span className="text-sm leading-[1.5] text-muted line-through tabular-nums">
                    {formatInrAmount(item.mrpAmount)}
                  </span>
                )}
                {discountPct > 0 && (
                  <span className="rounded-full border border-accent/35 bg-accent-surface px-2.5 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink tabular-nums">
                    {t('offBadge', { pct: discountPct })}
                  </span>
                )}
              </div>
            )}

            <h1 className="text-xl font-bold leading-[1.45] text-ink">
              {item.type === 'job' ? item.roleTitle : item.title}
            </h1>

            {item.type === 'update' && (
              <p className="text-sm leading-[1.6] text-ink-secondary">{item.body}</p>
            )}
            {(item.type === 'rent' || item.type === 'job') && item.description && (
              <p className="text-sm leading-[1.6] text-ink-secondary">{item.description}</p>
            )}

            {item.type === 'update' && item.windowText && (
              <p className="rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs font-semibold leading-[1.5] text-ink tabular-nums">
                {item.windowText}
              </p>
            )}

            {item.type === 'update' ? (
              <div className="space-y-2 border-t border-line pt-3 text-xs leading-[1.5] text-muted">
                <p>
                  {t('sourcePrefix')}: {item.sourceLabel}
                </p>
                {item.partnerCredit && (
                  <button
                    type="button"
                    onClick={() => setDisclosureOpen(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-medium leading-[1.5] text-ink-secondary underline underline-offset-2"
                  >
                    <CheckCircle2 className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {t('partnerCreditLabel')}: {item.partnerCredit.name}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-xs leading-[1.5] text-ink-secondary">
                {item.type === 'job' && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock className="h-4 w-4 text-muted" strokeWidth={1.75} aria-hidden="true" />
                    <span>{item.timings}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-muted" strokeWidth={1.75} aria-hidden="true" />
                  <span>{item.area}</span>
                </span>
              </div>
            )}

            {item.type === 'flash_deal' && (
              <Link
                href={`/${locale}/store/${item.storeId}`}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-brand transition duration-150 ease-out hover:bg-surface-subtle dark:text-info"
              >
                <Store className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  {t('visitStoreBtn')}: {item.storeName}
                </span>
              </Link>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98]"
              >
                <Share2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('shareLabel')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!user) setGuestSheetOpen(true);
                  else setReportOpen(true);
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink-secondary transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
              >
                <Flag className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('reportShortLabel')}</span>
              </button>
            </div>
          </div>
        </div>

        {item.canManage && (
          <div className="flex flex-wrap gap-2 rounded-2xl border border-line bg-surface p-3">
            {item.type === 'rent' && !isInactive && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('mark_rented')}
                className="min-h-[44px] flex-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink hover:bg-surface-subtle disabled:opacity-50"
              >
                {t('markRentedBtn')}
              </button>
            )}
            {item.type === 'rent' && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('renew_30d')}
                className="min-h-[44px] flex-1 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {t('renew30dBtn')}
              </button>
            )}
            {item.type === 'job' && !isInactive && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('mark_filled')}
                className="min-h-[44px] flex-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink hover:bg-surface-subtle disabled:opacity-50"
              >
                {t('markFilledBtn')}
              </button>
            )}
            {item.type === 'job' && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('renew_15d')}
                className="min-h-[44px] flex-1 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {t('renew15dBtn')}
              </button>
            )}
            {item.type === 'flash_deal' && !isInactive && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('end_deal')}
                className="min-h-[44px] flex-1 rounded-xl border border-danger/30 bg-danger-surface px-3 text-xs font-semibold leading-[1.5] text-danger disabled:opacity-50"
              >
                {t('endDealBtn')}
              </button>
            )}
            {!isInactive && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('archive')}
                className="min-h-[44px] flex-1 rounded-xl border border-line bg-surface-subtle px-3 text-xs font-semibold leading-[1.5] text-ink-secondary disabled:opacity-50"
              >
                {t('archiveBtn')}
              </button>
            )}
          </div>
        )}
      </main>

      {(item.type === 'rent' || item.type === 'flash_deal' || item.type === 'job') && (
        <ContactActionBar
          callLabel={t('callLabel')}
          whatsappLabel={item.type === 'job' ? t('applyWhatsappLabel') : t('whatsappLabel')}
          phoneHref={item.phoneHref}
          whatsappHref={item.whatsappHref}
          disabled={isInactive || (!item.phoneHref && !item.whatsappHref)}
          inactiveLabel={item.type === 'job' ? t('jobFilledNote') : t('inactiveContactNote')}
        />
      )}

      <TownHubShareSheet
        open={shareOpen}
        locale={locale}
        listing={item}
        onClose={() => setShareOpen(false)}
        onFeedback={showToast}
      />

      <ActionBottomSheet
        open={reportOpen}
        onClose={() => {
          if (!reportingBusy) setReportOpen(false);
        }}
        busy={reportingBusy}
        title={t('reportTitle')}
        subtitle={t('reportSubtitle')}
      >
        <div className="space-y-2">
          {VALID_REPORT_REASONS.map((reasonKey) => (
            <button
              key={reasonKey}
              type="button"
              disabled={reportingBusy}
              onClick={() => void handleSubmitReport(reasonKey)}
              className="flex min-h-[48px] w-full items-center rounded-xl border border-line bg-surface px-4 text-left text-sm font-medium leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98] disabled:opacity-50"
            >
              {t(`reportReasons.${reasonKey}`)}
            </button>
          ))}
        </div>
      </ActionBottomSheet>

      <ActionBottomSheet
        open={guestSheetOpen}
        onClose={() => setGuestSheetOpen(false)}
        title={t('guestPostTitle', { town: item.townName })}
        subtitle={t('guestReportDesc')}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link
              href={`/${locale}/login?mode=signup&next=${encodeURIComponent(returnPath)}`}
              onClick={() => setGuestSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink hover:bg-surface-subtle sm:w-auto"
            >
              {t('guestCreateCta')}
            </Link>
            <Link
              href={createSignInHref(locale, returnPath)}
              onClick={() => setGuestSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.5] text-white hover:bg-brand-hover sm:w-auto"
            >
              {t('guestSignInCta')}
            </Link>
          </div>
        }
      >
        <p className="text-xs leading-[1.55] text-ink-secondary">{t('pageSubtitle')}</p>
      </ActionBottomSheet>

      {item.type === 'update' && item.partnerCredit && (
        <ActionBottomSheet
          open={disclosureOpen}
          onClose={() => setDisclosureOpen(false)}
          title={t('partnerDisclosureTitle')}
          subtitle={item.partnerCredit.name}
        >
          <p className="text-sm leading-[1.6] text-ink-secondary">
            {item.partnerCredit.note || item.sourceLabel}
          </p>
        </ActionBottomSheet>
      )}

      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-24 left-4 z-50 mx-auto max-w-sm rounded-xl border border-line bg-surface px-4 py-3 text-center text-xs font-semibold leading-[1.5] text-ink shadow-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
