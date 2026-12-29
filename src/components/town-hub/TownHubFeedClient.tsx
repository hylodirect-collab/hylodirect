'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  ChevronLeft,
  Home,
  Megaphone,
  Plus,
  Tag,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { EmptyState } from '@/components/common/EmptyState';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { readSavedTownChoice } from '@/components/storefront/TownDetectionPrompt';
import { TownHubPostWizard } from '@/components/town-hub/TownHubPostWizard';
import {
  ListingCard,
  ListingSkeleton,
  TodayInTownStrip,
  VerifiedNoticeCard,
  type TownStripSeverity,
} from '@/components/town-hub/ui';
import { createSignInHref } from '@/lib/auth/return-to';
import type {
  PublicTownListing,
  TownListingType,
  TownPulseSummary,
} from '@/lib/town-hub/types';
import { formatInrAmount } from '@/lib/town-hub/validation';

interface TownHubFeedClientProps {
  locale: 'en' | 'kn';
}

function formatUpdatedClock(iso: string | null | undefined, locale: 'en' | 'kn'): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString(locale === 'kn' ? 'kn-IN' : 'en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

export function TownHubFeedClient({ locale }: TownHubFeedClientProps) {
  const isKn = locale === 'kn';
  const t = useTranslations('townHub');
  const router = useRouter();
  const { user } = useAuthSession();
  const { config, ready: configReady } = usePublicConfig();

  const [townId, setTownId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<TownListingType>('update');
  const [items, setItems] = useState<PublicTownListing[]>([]);
  const [summary, setSummary] = useState<TownPulseSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardInitialMode, setWizardInitialMode] = useState<'rent' | 'flash_deal' | null>(null);
  const [guestSheetOpen, setGuestSheetOpen] = useState(false);
  const [guestPostMode, setGuestPostMode] = useState<'rent' | 'flash_deal'>('rent');
  const [toast, setToast] = useState<string | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, true>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const saved = readSavedTownChoice();
    const availableIds = Object.keys(config.cities || {});
    const resolved =
      (saved?.cityId && availableIds.includes(saved.cityId) ? saved.cityId : '') ||
      availableIds[0] ||
      '';
    if (!resolved) return;
    queueMicrotask(() => {
      setTownId((prev) => (prev === resolved ? prev : resolved));
    });
  }, [config.cities, configReady]);

  const townEntry = townId ? config.cities?.[townId] : undefined;
  const townName =
    (isKn ? townEntry?.name?.kn : townEntry?.name?.en) ||
    townEntry?.name?.en ||
    townId;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  useEffect(() => {
    if (!townId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setLoading(true);
        setError(false);
      }
    });

    void fetch(
      `/api/v1/town-hub/listings?townId=${encodeURIComponent(townId)}&type=${encodeURIComponent(activeTab)}&limit=15`,
      { cache: 'no-store' }
    )
      .then((res) => {
        if (!res.ok) throw new Error('Read failed');
        return res.json() as Promise<{
          items?: PublicTownListing[];
          summary?: TownPulseSummary;
        }>;
      })
      .then((data) => {
        if (!active) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        if (data.summary) setSummary(data.summary);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [townId, activeTab, reloadNonce]);

  const handleOpenPost = (mode: 'rent' | 'flash_deal' | null = null) => {
    const resolvedMode: 'rent' | 'flash_deal' = mode === 'flash_deal' ? 'flash_deal' : 'rent';
    if (!user) {
      setGuestPostMode(resolvedMode);
      setGuestSheetOpen(true);
      return;
    }
    setWizardInitialMode(resolvedMode);
    setWizardOpen(true);
  };

  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const postParam = new URLSearchParams(window.location.search).get('post');
    if (postParam === 'rent' || postParam === 'flash_deal') {
      queueMicrotask(() => {
        setWizardInitialMode(postParam);
        setWizardOpen(true);
      });
    }
  }, [user]);

  const handleShare = async (listing: PublicTownListing) => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/${locale}/town-hub/${listing.type}/${listing.id}`
        : `/${locale}/town-hub/${listing.type}/${listing.id}`;
    const text = `${listing.title} (${townName})`;
    try {
      if (navigator.share) {
        await navigator.share({ title: listing.title, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      showToast(t('shareCopied'));
    } catch {
      // user cancelled share
    }
  };

  const severity: TownStripSeverity =
    summary && summary.urgentUpdatesCount > 0
      ? 'urgent'
      : summary && summary.advisoryUpdatesCount > 0
        ? 'advisory'
        : 'calm';

  const updatedClock = formatUpdatedClock(summary?.latestUpdatedAt, locale);

  const pulseSummaryText =
    summary && (summary.activeUpdatesCount > 0 || summary.activeFlashDealsCount > 0)
      ? t('pulseSummary', {
          updates: summary.activeUpdatesCount,
          deals: summary.activeFlashDealsCount,
        })
      : t('pulseAllClear', { town: townName || '...' });

  const tabs: Array<{ id: TownListingType; label: string; icon: typeof Megaphone }> = [
    { id: 'update', label: t('tabUpdates'), icon: Megaphone },
    { id: 'rent', label: t('tabRentals'), icon: Home },
    { id: 'flash_deal', label: t('tabDeals'), icon: Tag },
  ];

  const expiryLabels = {
    expired: t('expiryExpired'),
    endsIn: t('expiryEndsIn'),
    days: t('expiryDays'),
    hours: t('expiryHours'),
    mins: t('expiryMins'),
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-canvas pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Link
              href={`/${locale}`}
              aria-label={t('backToHome')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold leading-[1.45] text-ink">
                {t('pageTitle')}
              </h1>
              <p className="truncate text-xs leading-[1.5] text-ink-secondary">
                {townName || t('pageSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleOpenPost(activeTab === 'flash_deal' ? 'flash_deal' : 'rent')}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-xs font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{t('postBtn')}</span>
          </button>
        </div>

        <nav
          aria-label={t('pageTitle')}
          className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap px-3.5 text-sm font-semibold leading-[1.5] transition duration-150 ease-out ${
                  active
                    ? 'text-brand dark:text-info'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
                <span>{tab.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-brand dark:bg-accent"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-3.5 pt-3.5 sm:px-6 sm:pt-5">
        {!townId ? (
          <ListingSkeleton variant="strip" count={1} />
        ) : (
          <TodayInTownStrip
            townId={townId}
            townName={townName}
            summary={pulseSummaryText}
            severity={severity}
            updatedAtLabel={updatedClock ? t('updatedAt', { time: updatedClock }) : t('noUpdatesToday')}
            ctaHref={`/${locale}/town-hub`}
            ariaLabel={t('pulseAria', { town: townName })}
          />
        )}

        {error ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-2xl border border-danger/30 bg-danger-surface p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.75} aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-[1.5] text-danger">
                  {t('errorTitle')}
                </p>
                <p className="text-xs leading-[1.5] text-ink-secondary">
                  {t('errorDesc')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl border border-danger/30 bg-surface px-4 text-xs font-semibold leading-[1.5] text-danger transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
            >
              {t('retryLabel')}
            </button>
          </div>
        ) : loading ? (
          activeTab === 'update' ? (
            <ListingSkeleton variant="notice" count={3} />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ListingSkeleton variant="listing" count={4} />
            </div>
          )
        ) : items.length === 0 ? (
          activeTab === 'update' ? (
            <EmptyState
              icon={Megaphone}
              title={t('emptyUpdatesTitle', { town: townName })}
              description={t('emptyUpdatesDesc')}
            />
          ) : activeTab === 'rent' ? (
            <EmptyState
              icon={Home}
              title={t('emptyRentalsTitle', { town: townName })}
              description={t('emptyRentalsDesc')}
              ctaLabel={t('postRentalCta')}
              onCta={() => handleOpenPost('rent')}
            />
          ) : (
            <EmptyState
              icon={Tag}
              title={t('emptyDealsTitle', { town: townName })}
              description={t('emptyDealsDesc')}
              ctaLabel={t('postDealCta')}
              onCta={() => handleOpenPost('flash_deal')}
            />
          )
        ) : activeTab === 'update' ? (
          <div className="space-y-3">
            {items.map((item) => {
              if (item.type !== 'update') return null;
              return (
                <VerifiedNoticeCard
                  key={item.id}
                  category={item.category}
                  categoryLabel={t(`categories.${item.category}`)}
                  verifiedLabel={t('verifiedBadge')}
                  inactiveLabel={t('inactiveBadge')}
                  isInactive={item.isInactive}
                  title={item.title}
                  body={item.body}
                  windowText={item.windowText}
                  sourceLabel={`${t('sourcePrefix')}: ${item.sourceLabel}`}
                  verifiedAtLabel={formatUpdatedClock(item.updatedAt, locale) || t('noUpdatesToday')}
                  partnerCredit={
                    item.partnerCredit
                      ? {
                          name: item.partnerCredit.name,
                          label: t('partnerCreditLabel'),
                          disclosureTitle: t('partnerDisclosureTitle'),
                          disclosureBody: item.partnerCredit.note || item.sourceLabel,
                        }
                      : undefined
                  }
                  shareLabel={t('shareLabel')}
                  reportLabel={t('reportLabel')}
                  onShare={() => void handleShare(item)}
                  onReport={() => setReportTargetId(item.id)}
                />
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item) => {
              if (item.type === 'rent') {
                return (
                  <ListingCard
                    key={item.id}
                    media={item.images}
                    mediaFallbackLabel={t('noPhoto')}
                    title={item.title}
                    priceLabel={t('rentPerMonth', {
                      amount: formatInrAmount(item.rentAmount),
                    })}
                    mrpLabel={
                      item.depositAmount
                        ? t('depositLabel', { amount: formatInrAmount(item.depositAmount) })
                        : undefined
                    }
                    metaPills={[t(`categories.${item.category}`)]}
                    trustChecks={[t('trustDirectOwner')]}
                    area={item.area}
                    expiresAt={item.expiresAt}
                    expiryNow={nowMs}
                    expiryLabels={expiryLabels}
                    isSaved={Boolean(savedIds[item.id])}
                    saveLabel={t('saveLabel')}
                    isInactive={item.isInactive}
                    onSave={() =>
                      setSavedIds((prev) => {
                        const next = { ...prev };
                        if (next[item.id]) delete next[item.id];
                        else next[item.id] = true;
                        return next;
                      })
                    }
                    onOpen={() => router.push(`/${locale}/town-hub/rent/${item.id}`)}
                  />
                );
              }
              if (item.type === 'flash_deal') {
                const discountPct =
                  item.mrpAmount && item.mrpAmount > item.priceAmount
                    ? Math.round(((item.mrpAmount - item.priceAmount) / item.mrpAmount) * 100)
                    : 0;
                return (
                  <ListingCard
                    key={item.id}
                    media={item.images}
                    mediaFallbackLabel={t('noPhoto')}
                    title={item.title}
                    priceLabel={formatInrAmount(item.priceAmount)}
                    mrpLabel={item.mrpAmount ? formatInrAmount(item.mrpAmount) : undefined}
                    discountLabel={discountPct > 0 ? t('offBadge', { pct: discountPct }) : undefined}
                    metaPills={[
                      item.storeName,
                      t('leftCount', { count: item.remainingCount }),
                    ]}
                    trustChecks={[t('trustCounterPickup')]}
                    area={item.area}
                    expiresAt={item.expiresAt}
                    expiryNow={nowMs}
                    expiryLabels={expiryLabels}
                    isSaved={Boolean(savedIds[item.id])}
                    saveLabel={t('saveLabel')}
                    isInactive={item.isInactive}
                    onSave={() =>
                      setSavedIds((prev) => {
                        const next = { ...prev };
                        if (next[item.id]) delete next[item.id];
                        else next[item.id] = true;
                        return next;
                      })
                    }
                    onOpen={() => router.push(`/${locale}/town-hub/flash_deal/${item.id}`)}
                  />
                );
              }
              return null;
            })}
          </div>
        )}
      </main>

      <TownHubPostWizard
        open={wizardOpen}
        locale={locale}
        townId={townId}
        townName={townName}
        initialMode={wizardInitialMode}
        onClose={() => setWizardOpen(false)}
        onCreated={({ type }) => {
          setActiveTab(type);
          setReloadNonce((n) => n + 1);
        }}
      />

      <ActionBottomSheet
        open={guestSheetOpen}
        onClose={() => setGuestSheetOpen(false)}
        title={t('guestPostTitle', { town: townName || t('pageTitle') })}
        subtitle={t('guestPostDesc', { town: townName || t('pageTitle') })}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link
              href={`/${locale}/login?mode=signup&next=${encodeURIComponent(`/${locale}/town-hub?post=${guestPostMode}`)}`}
              onClick={() => setGuestSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98] sm:w-auto"
            >
              {t('guestCreateCta')}
            </Link>
            <Link
              href={createSignInHref(locale, `/${locale}/town-hub?post=${guestPostMode}`)}
              onClick={() => setGuestSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-brand px-4 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] sm:w-auto"
            >
              {t('guestSignInCta')}
            </Link>
          </div>
        }
      >
        <p className="text-xs leading-[1.55] text-ink-secondary">
          {t('pageSubtitle')}
        </p>
      </ActionBottomSheet>

      <ActionBottomSheet
        open={Boolean(reportTargetId)}
        onClose={() => setReportTargetId(null)}
        title={t('reportTitle')}
        subtitle={t('reportSubtitle')}
      >
        <div className="space-y-2">
          {(['outdated', 'inaccurate', 'spam'] as const).map((reasonKey) => (
            <button
              key={reasonKey}
              type="button"
              onClick={() => {
                setReportTargetId(null);
                showToast(t('reportSubmitted'));
              }}
              className="flex min-h-[48px] w-full items-center rounded-xl border border-line bg-surface px-4 text-left text-sm font-medium leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
            >
              {t(`reportReasons.${reasonKey}`)}
            </button>
          ))}
        </div>
      </ActionBottomSheet>

      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-6 left-4 z-50 mx-auto max-w-sm rounded-xl border border-line bg-surface px-4 py-3 text-center text-xs font-semibold leading-[1.5] text-ink shadow-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
