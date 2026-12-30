'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  BadgeCheck,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  Flag,
  Home,
  Loader2,
  MapPin,
  Pin,
  Share2,
  ShoppingBag,
  Store,
  Tag,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill } from '@/components/common/BrandUI';
import { EmptyState } from '@/components/common/EmptyState';
import { TicketPassCard } from '@/components/common/TicketPassCard';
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
  TownListingType,
  TownPinPaymentInfo,
  TownReportReason,
} from '@/lib/town-hub/types';
import {
  formatInrAmount,
  formatSalaryRange,
  isValidListingType,
  VALID_REPORT_REASONS,
} from '@/lib/town-hub/validation';

interface TownHubDetailClientProps {
  locale: 'en' | 'kn';
  category: string;
  id: string;
}

function formatEventDateTime(iso: string, locale: 'en' | 'kn'): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale === 'kn' ? 'kn-IN' : 'en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  });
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
  const [guestReason, setGuestReason] = useState<'report' | 'rsvp'>('report');
  const [reportingBusy, setReportingBusy] = useState(false);
  const [rsvpSheetOpen, setRsvpSheetOpen] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [pinConfig, setPinConfig] = useState<TownPinPaymentInfo | null>(null);
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [pinUtr, setPinUtr] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [fromTab, setFromTab] = useState<TownListingType | null>(null);
  const [nowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('fromTab');
    if (isValidListingType(raw)) {
      queueMicrotask(() => setFromTab(raw));
    }
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  useEffect(() => {
    let active = true;
    const fetcher = user ? apiFetch : fetch;
    void fetcher(`/api/v1/town-hub/listings/${encodeURIComponent(id)}`, {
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
  }, [id, user]);

  useEffect(() => {
    if (!item || !item.canManage || (item.type !== 'rent' && item.type !== 'buy_sell')) return;
    if (item.isInactive || item.status !== 'active' || item.isPinned) return;
    let active = true;
    void fetch(`/api/v1/town-hub/listings/${encodeURIComponent(item.id)}/pin-request`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { pinConfig?: TownPinPaymentInfo } | null) => {
        if (active && data?.pinConfig) setPinConfig(data.pinConfig);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [item]);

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

  const handleRsvp = async () => {
    if (!item || item.type !== 'event') return;
    if (!user) {
      setGuestReason('rsvp');
      setGuestSheetOpen(true);
      return;
    }
    if (item.hasRsvped && item.myRsvpPassCode) {
      setRsvpSheetOpen(true);
      return;
    }
    setRsvpBusy(true);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(item.id)}/rsvp`,
        { method: 'POST' }
      );
      const json = (await res.json()) as {
        passCode?: string;
        rsvpCount?: number;
        error?: string;
      };
      if (!res.ok || !json.passCode) {
        showToast(json.error || t('rsvpError'));
        return;
      }
      setItem({
        ...item,
        hasRsvped: true,
        myRsvpPassCode: json.passCode,
        rsvpCount: typeof json.rsvpCount === 'number' ? json.rsvpCount : item.rsvpCount + 1,
      });
      setRsvpSheetOpen(true);
    } catch {
      showToast(t('rsvpError'));
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleCancelRsvp = async () => {
    if (!item || item.type !== 'event') return;
    setRsvpBusy(true);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(item.id)}/rsvp`,
        { method: 'DELETE' }
      );
      const json = (await res.json()) as { rsvpCount?: number; error?: string };
      if (!res.ok) {
        showToast(json.error || t('rsvpError'));
        return;
      }
      setItem({
        ...item,
        hasRsvped: false,
        myRsvpPassCode: undefined,
        rsvpCount:
          typeof json.rsvpCount === 'number'
            ? json.rsvpCount
            : Math.max(0, item.rsvpCount - 1),
      });
      setRsvpSheetOpen(false);
      showToast(t('rsvpCancelled'));
    } catch {
      showToast(t('rsvpError'));
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleSubmitPinRequest = async () => {
    if (!item || pinBusy) return;
    const cleanUtr = pinUtr.replace(/\D/g, '').slice(0, 12);
    if (cleanUtr.length !== 12) {
      setPinError(t('pinUtrInvalid'));
      return;
    }
    setPinBusy(true);
    setPinError(null);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(item.id)}/pin-request`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ utr: cleanUtr }),
        }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setPinError(json.error || t('pinSubmitError'));
        return;
      }
      setPinSheetOpen(false);
      setPinUtr('');
      showToast(t('pinSubmitted'));
    } catch {
      setPinError(t('pinSubmitError'));
    } finally {
      setPinBusy(false);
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
            href={`/${locale}/town-hub?tab=${fromTab || (isValidListingType(category) ? category : 'update')}`}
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
  const returnPath = `/${locale}/town-hub/${category}/${id}${fromTab ? `?fromTab=${fromTab}` : ''}`;
  const backTab: TownListingType = fromTab || item.type;
  const backHref = `/${locale}/town-hub?tab=${backTab}`;
  const canShowPinCta = Boolean(
    item.canManage &&
      !isInactive &&
      !item.isPinned &&
      (item.type === 'rent' || item.type === 'buy_sell') &&
      pinConfig?.isConfigured
  );

  const itemModule =
    item.type === 'update'
      ? 'updates'
      : item.type === 'alert'
        ? 'alerts'
        : item.type === 'event'
          ? 'events'
          : item.type === 'flash_deal'
            ? 'deals'
            : item.type === 'rent'
              ? 'rentals'
              : item.type === 'job'
                ? 'jobs'
                : 'buy_sell';

  return (
    <div
      data-surface="town"
      data-module={itemModule}
      className="flex min-h-screen flex-col bg-canvas text-ink"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3.5 py-2.5">
          <Link
            href={backHref}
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
          {((item.type !== 'job' && item.type !== 'alert') || item.images.length > 0) && (
            <MediaCarousel
              images={item.images}
              fallbackLabel={t('noPhoto')}
              emptyIcon={
                item.type === 'rent'
                  ? Home
                  : item.type === 'buy_sell'
                    ? ShoppingBag
                    : item.type === 'flash_deal'
                      ? Tag
                      : item.type === 'event'
                        ? Calendar
                        : BadgeCheck
              }
              emptyTone={
                item.type === 'flash_deal'
                  ? 'deals'
                  : item.type === 'event'
                    ? 'events'
                    : item.type === 'rent'
                      ? 'rentals'
                      : item.type === 'buy_sell'
                        ? 'buy_sell'
                        : item.type === 'job'
                          ? 'jobs'
                          : item.type === 'alert'
                            ? 'alerts'
                            : 'updates'
              }
              emptyHeightClass="h-28"
              priority
              imageClassName={isInactive ? 'grayscale-[0.6]' : ''}
            />
          )}

          <div className="space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {item.isPinned && (
                <StatusPill tone="accent" className="leading-[1.5]">
                  <Pin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t('pinnedBadge')}</span>
                </StatusPill>
              )}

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
              ) : item.type === 'buy_sell' ? (
                <>
                  <StatusPill tone={isInactive ? 'neutral' : 'info'} className="leading-[1.5]">
                    <span>{isInactive ? t('soldBadge') : t(`buySellCategories.${item.itemCategory}`)}</span>
                  </StatusPill>
                  {!isInactive && (
                    <StatusPill tone="neutral" className="leading-[1.5]">
                      <span>{t(`itemConditions.${item.condition}`)}</span>
                    </StatusPill>
                  )}
                </>
              ) : item.type === 'event' ? (
                <StatusPill tone={isInactive ? 'neutral' : 'success'} className="leading-[1.5]">
                  <Calendar className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span className="tabular-nums">{formatEventDateTime(item.eventDateTime, locale)}</span>
                </StatusPill>
              ) : item.type === 'alert' ? (
                <StatusPill
                  tone={
                    isInactive
                      ? 'neutral'
                      : item.alertTag === 'Blood Donor'
                        ? 'danger'
                        : item.alertTag === 'Lost'
                          ? 'accent'
                          : 'info'
                  }
                  className="leading-[1.5]"
                >
                  <span>{t(`alertTags.${item.alertTag}`)}</span>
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

            {item.type === 'buy_sell' && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-bold leading-[1.45] text-ink tabular-nums">
                  {formatInrAmount(item.priceAmount)}
                </span>
                <StatusPill tone="success" className="leading-[1.5]">
                  <span>{t('trustFaceToFacePickup')}</span>
                </StatusPill>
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
            {(item.type === 'rent' ||
              item.type === 'job' ||
              item.type === 'buy_sell' ||
              item.type === 'event' ||
              item.type === 'alert') &&
              item.description && (
                <p className="text-sm leading-[1.6] text-ink-secondary">{item.description}</p>
              )}

            {item.type === 'update' && item.windowText && (
              <p className="rounded-xl border border-line bg-surface-subtle px-3 py-2 text-xs font-semibold leading-[1.5] text-ink tabular-nums">
                {item.windowText}
              </p>
            )}

            {item.type === 'event' && (
              <div className="space-y-2 rounded-xl border border-line bg-surface-subtle p-3 text-xs leading-[1.5] text-ink-secondary">
                <p className="font-semibold text-ink">{item.venue}</p>
                <p>{item.organizerName}</p>
                <div className="flex items-center gap-1.5 font-semibold text-brand dark:text-info tabular-nums">
                  <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t('goingCount', { count: item.rsvpCount })}</span>
                </div>
              </div>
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
                {item.type === 'event' && item.partnerCredit && (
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
            )}

            {item.type === 'event' && !isInactive && (
              <button
                type="button"
                disabled={rsvpBusy}
                onClick={() => void handleRsvp()}
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold leading-[1.5] transition duration-150 ease-out active:scale-[0.98] disabled:opacity-50 ${
                  item.hasRsvped
                    ? 'border border-success/40 bg-success-surface text-success'
                    : 'bg-brand text-white hover:bg-brand-hover'
                }`}
              >
                {rsvpBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Ticket className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{item.hasRsvped ? t('viewPassBtn') : t('rsvpBtn')}</span>
              </button>
            )}

            <div className="flex min-w-0 items-center justify-between gap-2 border-t border-line pt-2.5">
              {item.type === 'flash_deal' ? (
                <Link
                  href={`/${locale}/store/${item.storeId}`}
                  className="inline-flex min-h-[40px] min-w-0 items-center gap-1.5 rounded-xl border border-brand/25 bg-info-surface px-3 text-xs font-semibold leading-[1.45] text-brand transition duration-150 ease-out hover:opacity-90 active:scale-[0.98] dark:border-info/35 dark:text-info"
                >
                  <Store className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{t('visitStoreBtn')}</span>
                </Link>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium leading-[1.45] text-muted">
                  <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">
                    {item.type === 'update' ? item.sourceLabel : item.area}
                  </span>
                </span>
              )}

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  aria-label={t('shareLabel')}
                  title={t('shareLabel')}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-subtle text-ink-secondary transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Share2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      setGuestReason('report');
                      setGuestSheetOpen(true);
                    } else {
                      setReportOpen(true);
                    }
                  }}
                  aria-label={t('reportAriaLabel')}
                  title={t('reportShortLabel')}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted transition duration-150 ease-out hover:bg-danger-surface hover:text-danger active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Flag className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {item.canManage && (
          <div className="flex flex-wrap gap-2 rounded-2xl border border-line bg-surface p-3">
            {canShowPinCta && (
              <button
                type="button"
                onClick={() => setPinSheetOpen(true)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-accent/40 bg-accent-surface px-3 text-xs font-semibold leading-[1.5] text-accent-ink hover:opacity-90"
              >
                <Pin className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('pinToTopBtn', { fee: pinConfig?.feeInr ?? 49 })}</span>
              </button>
            )}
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
            {(item.type === 'rent' || item.type === 'buy_sell') && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('renew_30d')}
                className="min-h-[44px] flex-1 rounded-xl bg-brand px-3 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover disabled:opacity-50"
              >
                {t('renew30dBtn')}
              </button>
            )}
            {item.type === 'buy_sell' && !isInactive && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleAction('mark_sold')}
                className="min-h-[44px] flex-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold leading-[1.5] text-ink hover:bg-surface-subtle disabled:opacity-50"
              >
                {t('markSoldBtn')}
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

      {(item.type === 'rent' ||
        item.type === 'flash_deal' ||
        item.type === 'job' ||
        item.type === 'buy_sell' ||
        item.type === 'alert') && (
        <ContactActionBar
          callLabel={t('callLabel')}
          whatsappLabel={item.type === 'job' ? t('applyWhatsappLabel') : t('whatsappLabel')}
          phoneHref={item.phoneHref}
          whatsappHref={item.whatsappHref}
          disabled={isInactive || (!item.phoneHref && !item.whatsappHref)}
          inactiveLabel={
            isInactive
              ? item.type === 'job'
                ? t('jobFilledNote')
                : item.type === 'buy_sell'
                  ? t('soldNote')
                  : t('inactiveContactNote')
              : t('contactUnavailableNote')
          }
        />
      )}

      <TownHubShareSheet
        open={shareOpen}
        locale={locale}
        listing={item}
        onClose={() => setShareOpen(false)}
        onFeedback={showToast}
      />

      {item.type === 'event' && (
        <ActionBottomSheet
          open={rsvpSheetOpen}
          onClose={() => setRsvpSheetOpen(false)}
          title={t('rsvpPassTitle')}
          subtitle={item.title}
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={rsvpBusy}
                onClick={() => void handleCancelRsvp()}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-danger/30 bg-surface px-4 text-xs font-semibold leading-[1.5] text-danger hover:bg-danger-surface disabled:opacity-50 sm:w-auto"
              >
                {t('cancelRsvpBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRsvpSheetOpen(false);
                  setShareOpen(true);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover sm:w-auto"
              >
                <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('shareLabel')}</span>
              </button>
            </div>
          }
        >
          <TicketPassCard
            tone="events"
            passBadge={t('passEventBadge')}
            statusLabel={t('passActiveBadge')}
            title={item.title}
            subtitle={item.organizerName}
            slotLabel={formatEventDateTime(item.eventDateTime, locale)}
            venueLabel={item.venue}
            passCode={item.myRsvpPassCode || '----'}
            codeLabel={t('rsvpPassCodeLabel')}
            codeHint={t('rsvpPassHint')}
            copyLabel={t('passCopyBtn')}
            copiedLabel={t('passCopiedBtn')}
            footerNote={t('passEventFooter')}
          />
        </ActionBottomSheet>
      )}

      {pinConfig && (
        <ActionBottomSheet
          open={pinSheetOpen}
          onClose={() => {
            if (!pinBusy) setPinSheetOpen(false);
          }}
          busy={pinBusy}
          title={t('pinSheetTitle')}
          subtitle={t('pinSheetSubtitle', { fee: pinConfig.feeInr, days: pinConfig.pinDays })}
          footer={
            <button
              type="button"
              disabled={pinBusy}
              onClick={() => void handleSubmitPinRequest()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.5] text-white hover:bg-brand-hover disabled:opacity-50"
            >
              {pinBusy && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />}
              <span>{t('pinSubmitBtn')}</span>
            </button>
          }
        >
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-surface-subtle p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted">{t('pinUpiLabel')}</p>
                  <p className="truncate text-sm font-bold leading-[1.5] text-ink">
                    {pinConfig.upiId}
                  </p>
                  <p className="text-xs text-ink-secondary">{pinConfig.upiName}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(pinConfig.upiId);
                    showToast(t('pinUpiCopied'));
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-line-strong bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas"
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t('copyLabel')}</span>
                </button>
              </div>
              {pinConfig.qrImageUrl && (
                <div className="mx-auto flex h-44 w-44 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pinConfig.qrImageUrl}
                    alt={pinConfig.upiName}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                {t('pinUtrLabel')}
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                value={pinUtr}
                onChange={(e) => setPinUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                placeholder="123456789012"
                className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold tracking-widest text-ink tabular-nums placeholder:text-muted focus:border-brand focus:outline-none"
              />
            </label>

            {pinError && (
              <p role="alert" className="text-xs font-semibold leading-[1.5] text-danger">
                {pinError}
              </p>
            )}
          </div>
        </ActionBottomSheet>
      )}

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
        subtitle={guestReason === 'rsvp' ? t('guestRsvpDesc') : t('guestReportDesc')}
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

      {(item.type === 'update' || item.type === 'event') && item.partnerCredit && (
        <ActionBottomSheet
          open={disclosureOpen}
          onClose={() => setDisclosureOpen(false)}
          title={t('partnerDisclosureTitle')}
          subtitle={item.partnerCredit.name}
        >
          <p className="text-sm leading-[1.6] text-ink-secondary">
            {item.partnerCredit.note || (item.type === 'update' ? item.sourceLabel : item.organizerName)}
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
