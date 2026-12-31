'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Dumbbell,
  Flag,
  Home,
  Loader2,
  MapPin,
  Megaphone,
  Pin,
  Plus,
  Share2,
  ShoppingBag,
  Tag,
  Ticket,
  Users,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { StatusPill } from '@/components/common/BrandUI';
import { EmptyState } from '@/components/common/EmptyState';
import { TicketPassCard } from '@/components/common/TicketPassCard';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { GymsDirectorySection } from '@/components/fitness/GymsDirectorySection';
import { readSavedTownChoice } from '@/components/storefront/TownDetectionPrompt';
import { TownHubPostWizard } from '@/components/town-hub/TownHubPostWizard';
import { TownHubShareSheet } from '@/components/town-hub/TownHubShareSheet';
import { TownHubSmartStrip } from '@/components/town-hub/TownHubSmartStrip';
import {
  ExpiryBadge,
  ListingCard,
  ListingSkeleton,
  VerifiedNoticeCard,
} from '@/components/town-hub/ui';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import { getStaggerClass, type TownModuleKey } from '@/lib/design-config';
import type {
  PublicTownListing,
  TownEventListing,
  TownFeedbackVote,
  TownListingType,
  TownPulseSummary,
  TownReportReason,
} from '@/lib/town-hub/types';
import {
  computeHasUnseenAlerts,
  getSeenAlertIds,
  markAlertsAsSeen,
} from '@/lib/town-hub/seenAlerts';
import {
  formatInrAmount,
  formatSalaryRange,
  isValidListingType,
  VALID_REPORT_REASONS,
} from '@/lib/town-hub/validation';

interface TownHubFeedClientProps {
  locale: 'en' | 'kn';
}

type PostMode = 'rent' | 'flash_deal' | 'job' | 'buy_sell' | 'event' | 'alert';
type HubTabId = TownListingType | 'gyms';

function isValidHubTab(value: string | null): value is HubTabId {
  return value === 'gyms' || isValidListingType(value);
}

function tabToModuleKey(tab: HubTabId): TownModuleKey {
  switch (tab) {
    case 'update':
      return 'updates';
    case 'alert':
      return 'alerts';
    case 'event':
      return 'events';
    case 'flash_deal':
      return 'deals';
    case 'rent':
      return 'rentals';
    case 'job':
      return 'jobs';
    case 'buy_sell':
      return 'buy_sell';
    case 'gyms':
      return 'gyms';
  }
}

function getDealProgressPct(createdAt: string, expiresAt: string, nowMs: number): number {
  const start = Date.parse(createdAt);
  const end = Date.parse(expiresAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const remaining = Math.max(0, end - nowMs);
  return Math.min(100, Math.round((remaining / (end - start)) * 100));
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

function formatEventDateParts(iso: string, locale: 'en' | 'kn'): { day: string; month: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: '--', month: '', time: iso };
  const loc = locale === 'kn' ? 'kn-IN' : 'en-IN';
  const day = d.toLocaleDateString(loc, { day: '2-digit', timeZone: 'Asia/Kolkata' });
  const month = d.toLocaleDateString(loc, { month: 'short', timeZone: 'Asia/Kolkata' }).toUpperCase();
  const time = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  return { day, month, time };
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

export function TownHubFeedClient({ locale }: TownHubFeedClientProps) {
  const isKn = locale === 'kn';
  const t = useTranslations('townHub');
  const tHalls = useTranslations('functionHalls');
  const router = useRouter();
  const { user } = useAuthSession();
  const { config, ready: configReady } = usePublicConfig();

  const [townId, setTownId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<HubTabId>('update');
  const [seenAlertIds, setSeenAlertIds] = useState<Set<string>>(() => new Set());
  const [items, setItems] = useState<PublicTownListing[]>([]);
  const [summary, setSummary] = useState<TownPulseSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardInitialMode, setWizardInitialMode] = useState<PostMode | null>(null);
  const [guestSheetOpen, setGuestSheetOpen] = useState(false);
  const [guestIntent, setGuestIntent] = useState<'post' | 'report' | 'rsvp' | 'feedback'>('post');
  const [guestPostMode, setGuestPostMode] = useState<PostMode>('rent');
  const [shareListing, setShareListing] = useState<PublicTownListing | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportingBusy, setReportingBusy] = useState(false);
  const voteVersionRef = useRef<Record<string, number>>({});
  const [rsvpSheetEvent, setRsvpSheetEvent] = useState<(Omit<TownEventListing, 'ownerUid'> & { myRsvpPassCode?: string; hasRsvped?: boolean }) | null>(null);
  const [rsvpBusyId, setRsvpBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, true>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreMenuOpen]);

  // Hydrate initial active tab from URL ?tab=<type> on mount and browser back/forward
  useEffect(() => {
    const syncFromUrl = () => {
      const rawTab = new URLSearchParams(window.location.search).get('tab');
      if (isValidHubTab(rawTab)) {
        setActiveTab(rawTab);
      }
    };
    queueMicrotask(syncFromUrl);
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const selectTab = useCallback(
    (nextTab: HubTabId, options?: { scrollTop?: boolean }) => {
      setActiveTab(nextTab);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('tab', nextTab);
        window.history.replaceState(null, '', `${url.pathname}${url.search}`);
        if (options?.scrollTop) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    []
  );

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
    }, 2800);
  }, []);

  useEffect(() => {
    if (!townId || activeTab === 'gyms') return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setLoading(true);
        setError(false);
      }
    });

    const fetcher = user ? apiFetch : fetch;
    void fetcher(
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
  }, [townId, activeTab, reloadNonce, user]);

  const handleOpenPost = (mode: PostMode | null = null) => {
    const resolvedMode: PostMode = mode || 'rent';
    if (!user) {
      setGuestIntent('post');
      setGuestPostMode(resolvedMode);
      setGuestSheetOpen(true);
      return;
    }
    setWizardInitialMode(resolvedMode);
    setWizardOpen(true);
  };

  const handleOpenReport = (listingId: string) => {
    if (!user) {
      setGuestIntent('report');
      setGuestSheetOpen(true);
      return;
    }
    setReportTargetId(listingId);
  };

  const handleUpdateVote = async (listingId: string, vote: TownFeedbackVote) => {
    if (!user) {
      setGuestIntent('feedback');
      setGuestSheetOpen(true);
      return;
    }

    const current = items.find((entry) => entry.id === listingId);
    if (!current) return;

    const snapshot = {
      myFeedbackVote: current.myFeedbackVote ?? null,
      helpfulCount: Math.max(0, Number(current.helpfulCount ?? 0)),
      notHelpfulCount: Math.max(0, Number(current.notHelpfulCount ?? 0)),
    };

    let nextVote: TownFeedbackVote | null = vote;
    let nextHelpful = snapshot.helpfulCount;
    let nextNotHelpful = snapshot.notHelpfulCount;

    if (snapshot.myFeedbackVote === vote) {
      nextVote = null;
      if (vote === 'helpful') nextHelpful = Math.max(0, nextHelpful - 1);
      else nextNotHelpful = Math.max(0, nextNotHelpful - 1);
    } else if (snapshot.myFeedbackVote) {
      if (snapshot.myFeedbackVote === 'helpful') nextHelpful = Math.max(0, nextHelpful - 1);
      else nextNotHelpful = Math.max(0, nextNotHelpful - 1);
      if (vote === 'helpful') nextHelpful += 1;
      else nextNotHelpful += 1;
    } else {
      if (vote === 'helpful') nextHelpful += 1;
      else nextNotHelpful += 1;
    }

    const reqVersion = (voteVersionRef.current[listingId] ?? 0) + 1;
    voteVersionRef.current[listingId] = reqVersion;

    // 0ms optimistic update
    setItems((prev) =>
      prev.map((entry) =>
        entry.id === listingId
          ? {
              ...entry,
              myFeedbackVote: nextVote,
              helpfulCount: nextHelpful,
              notHelpfulCount: nextNotHelpful,
            }
          : entry
      )
    );

    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(listingId)}/feedback`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ vote }),
        }
      );
      const json = (await res.json()) as {
        myFeedbackVote?: TownFeedbackVote | null;
        helpfulCount?: number;
        notHelpfulCount?: number;
        error?: string;
      };
      if (voteVersionRef.current[listingId] !== reqVersion) return;
      if (!res.ok) {
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === listingId ? { ...entry, ...snapshot } : entry
          )
        );
        showToast(json.error || t('feedbackError'));
        return;
      }
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === listingId
            ? {
                ...entry,
                myFeedbackVote: json.myFeedbackVote ?? null,
                helpfulCount:
                  typeof json.helpfulCount === 'number' ? json.helpfulCount : entry.helpfulCount,
                notHelpfulCount:
                  typeof json.notHelpfulCount === 'number'
                    ? json.notHelpfulCount
                    : entry.notHelpfulCount,
              }
            : entry
        )
      );
    } catch {
      if (voteVersionRef.current[listingId] !== reqVersion) return;
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === listingId ? { ...entry, ...snapshot } : entry
        )
      );
      showToast(t('feedbackError'));
    }
  };

  const handleEventRsvp = async (ev: PublicTownListing) => {
    if (ev.type !== 'event') return;
    if (!user) {
      setGuestIntent('rsvp');
      setGuestSheetOpen(true);
      return;
    }
    if (ev.hasRsvped && ev.myRsvpPassCode) {
      setRsvpSheetEvent(ev);
      return;
    }
    setRsvpBusyId(ev.id);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(ev.id)}/rsvp`,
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
      const updated = {
        ...ev,
        hasRsvped: true,
        myRsvpPassCode: json.passCode,
        rsvpCount: typeof json.rsvpCount === 'number' ? json.rsvpCount : ev.rsvpCount + 1,
      };
      setItems((prev) => prev.map((entry) => (entry.id === ev.id ? updated : entry)));
      setRsvpSheetEvent(updated);
    } catch {
      showToast(t('rsvpError'));
    } finally {
      setRsvpBusyId(null);
    }
  };

  const handleCancelRsvp = async (eventId: string) => {
    setRsvpBusyId(eventId);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(eventId)}/rsvp`,
        { method: 'DELETE' }
      );
      const json = (await res.json()) as { rsvpCount?: number; error?: string };
      if (!res.ok) {
        showToast(json.error || t('rsvpError'));
        return;
      }
      setItems((prev) =>
        prev.map((entry) =>
          entry.id === eventId && entry.type === 'event'
            ? {
                ...entry,
                hasRsvped: false,
                myRsvpPassCode: undefined,
                rsvpCount:
                  typeof json.rsvpCount === 'number'
                    ? json.rsvpCount
                    : Math.max(0, entry.rsvpCount - 1),
              }
            : entry
        )
      );
      setRsvpSheetEvent(null);
      showToast(t('rsvpCancelled'));
    } catch {
      showToast(t('rsvpError'));
    } finally {
      setRsvpBusyId(null);
    }
  };

  const handleSubmitReport = async (reason: TownReportReason) => {
    if (!reportTargetId || reportingBusy) return;
    setReportingBusy(true);
    try {
      const res = await apiFetch(
        `/api/v1/town-hub/listings/${encodeURIComponent(reportTargetId)}/report`,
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
      setReportTargetId(null);
      if (json.alreadyReported) {
        showToast(t('reportAlreadySubmitted'));
      } else if (json.autoHidden) {
        showToast(t('reportAutoHidden'));
        setReloadNonce((n) => n + 1);
      } else {
        showToast(t('reportSubmitted'));
      }
    } catch {
      showToast(t('reportError'));
    } finally {
      setReportingBusy(false);
    }
  };

  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const postParam = new URLSearchParams(window.location.search).get('post');
    if (
      postParam === 'rent' ||
      postParam === 'flash_deal' ||
      postParam === 'job' ||
      postParam === 'buy_sell' ||
      postParam === 'event' ||
      postParam === 'alert'
    ) {
      queueMicrotask(() => {
        setWizardInitialMode(postParam);
        setWizardOpen(true);
      });
    }
  }, [user]);

  const urgentAlertCount = summary?.activeUrgentAlertsCount ?? 0;

  // Hydrate seen alert IDs per town from localStorage (zero Firestore cost).
  useEffect(() => {
    if (!townId) return;
    queueMicrotask(() => {
      setSeenAlertIds(getSeenAlertIds(townId));
    });
  }, [townId]);

  // Compute current active alert IDs from summary (plus loaded Alerts tab items).
  const activeAlertIds = Array.from(
    new Set([
      ...(summary?.activeAlertIds ?? []),
      ...(activeTab === 'alert'
        ? items
            .filter((entry) => entry.type === 'alert' && !entry.isInactive)
            .map((entry) => entry.id)
        : []),
    ])
  );

  // Immediately mark active alerts as seen once viewed on the Alerts tab.
  useEffect(() => {
    if (activeTab !== 'alert' || loading || !townId) return;
    const idsToMark = Array.from(
      new Set([
        ...(summary?.activeAlertIds ?? []),
        ...items
          .filter((entry) => entry.type === 'alert' && !entry.isInactive)
          .map((entry) => entry.id),
      ])
    );
    if (idsToMark.length === 0) return;
    const currentSeen = getSeenAlertIds(townId);
    if (!computeHasUnseenAlerts(idsToMark, currentSeen)) return;
    const updated = markAlertsAsSeen(townId, idsToMark);
    queueMicrotask(() => {
      setSeenAlertIds(updated);
    });
  }, [activeTab, loading, townId, items, summary]);

  const hasUnseenAlerts = computeHasUnseenAlerts(activeAlertIds, seenAlertIds);

  const tabs: Array<{ id: HubTabId; label: string; dockLabel?: string; icon: typeof Megaphone }> = [
    { id: 'update', label: t('tabUpdates'), icon: Megaphone },
    { id: 'rent', label: t('tabRentals'), icon: Home },
    { id: 'flash_deal', label: t('tabDeals'), dockLabel: t('tabDealsShort'), icon: Tag },
    { id: 'gyms', label: t('tabGyms'), icon: Dumbbell },
    { id: 'job', label: t('tabJobs'), icon: Briefcase },
    { id: 'buy_sell', label: t('tabBuySell'), icon: ShoppingBag },
    { id: 'event', label: t('tabEvents'), icon: Calendar },
    { id: 'alert', label: t('tabAlerts'), icon: AlertTriangle },
  ];

  const primaryDockIds: HubTabId[] = ['update', 'flash_deal', 'gyms', 'alert'];
  const primaryDockTabs = primaryDockIds
    .map((id) => tabs.find((entry) => entry.id === id))
    .filter((entry): entry is (typeof tabs)[number] => Boolean(entry));
  const isSecondaryTabActive = !primaryDockIds.includes(activeTab);

  const expiryLabels = {
    expired: t('expiryExpired'),
    endsIn: t('expiryEndsIn'),
    days: t('expiryDays'),
    hours: t('expiryHours'),
    mins: t('expiryMins'),
  };

  const guestReturnTarget =
    guestIntent === 'post'
      ? `/${locale}/town-hub?tab=${activeTab}&post=${guestPostMode}`
      : `/${locale}/town-hub?tab=${activeTab}`;

  const defaultPostMode: PostMode =
    activeTab === 'update' || activeTab === 'gyms' ? 'rent' : activeTab;

  const activeModule = tabToModuleKey(activeTab);

  return (
    <div
      data-surface={activeTab === 'gyms' ? 'fitness' : 'town'}
      data-module={activeModule}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-canvas pb-[calc(6.75rem+env(safe-area-inset-bottom))] text-ink"
    >
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Link
              href={`/${locale}`}
              aria-label={t('backToHome')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.95]"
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

          {activeTab === 'gyms' ? (
            <Link
              href={`/${locale}/partner/fitness`}
              className="hd-press-surface inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-sf-cta px-4 text-xs font-semibold leading-[1.5] text-white shadow-xs hover:bg-sf-cta-hover"
            >
              <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>{t('postBtn')}</span>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => handleOpenPost(defaultPostMode)}
              className="hd-press-surface inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-sf-cta px-4 text-xs font-semibold leading-[1.5] text-white shadow-xs hover:bg-sf-cta-hover"
            >
              <Plus className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>{t('postBtn')}</span>
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-3 px-3.5 pt-3 sm:px-6 sm:pt-4">
        {/* Function Halls Entry Tile (US-52, gated by globalConfig.features.functionHalls) */}
        {activeTab === 'update' &&
          config.globalConfig?.features.functionHalls !== false && (
            <Link
              href={`/${locale}/town-hub/halls`}
              className="flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3.5 py-2.5 transition hover:border-brand/40"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-surface text-accent-ink">
                <Building2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink [&:lang(kn)]:leading-[1.4]">
                  {tHalls('tileTitle')}
                </p>
                <p className="truncate text-xs text-ink-secondary">
                  {tHalls('tileSubtitle')}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          )}

        {/* Zero-AI-Cost Time-of-Day Smart Strip (hidden on Updates & Alerts — CR-59/CR-61) */}
        {townId && activeTab !== 'update' && activeTab !== 'alert' && (
          <TownHubSmartStrip
            townName={townName || '...'}
            activeTab={activeTab}
            urgentAlertsCount={urgentAlertCount}
            onJumpToTab={(target) => selectTab(target)}
            onShareAlert={() => {
              const firstAlert = items.find((entry) => entry.type === 'alert');
              if (firstAlert) setShareListing(firstAlert);
            }}
          />
        )}

        {activeTab === 'gyms' ? (
          townId ? (
            <GymsDirectorySection
              locale={locale}
              townId={townId}
              townName={townName}
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ListingSkeleton variant="listing" count={2} />
            </div>
          )
        ) : error ? (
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
          activeTab === 'update' || activeTab === 'alert' ? (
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
          ) : activeTab === 'flash_deal' ? (
            <EmptyState
              icon={Tag}
              title={t('emptyDealsTitle', { town: townName })}
              description={t('emptyDealsDesc')}
              ctaLabel={t('postDealCta')}
              onCta={() => handleOpenPost('flash_deal')}
            />
          ) : activeTab === 'job' ? (
            <EmptyState
              icon={Briefcase}
              title={t('emptyJobsTitle', { town: townName })}
              description={t('emptyJobsDesc')}
              ctaLabel={t('postJobCta')}
              onCta={() => handleOpenPost('job')}
            />
          ) : activeTab === 'buy_sell' ? (
            <EmptyState
              icon={ShoppingBag}
              title={t('emptyBuySellTitle', { town: townName })}
              description={t('emptyBuySellDesc')}
              ctaLabel={t('postBuySellCta')}
              onCta={() => handleOpenPost('buy_sell')}
            />
          ) : activeTab === 'event' ? (
            <EmptyState
              icon={Calendar}
              title={t('emptyEventsTitle', { town: townName })}
              description={t('emptyEventsDesc')}
              ctaLabel={t('postEventCta')}
              onCta={() => handleOpenPost('event')}
            />
          ) : (
            <EmptyState
              icon={AlertTriangle}
              title={t('emptyAlertsTitle', { town: townName })}
              description={t('emptyAlertsDesc')}
              ctaLabel={t('postAlertCta')}
              onCta={() => handleOpenPost('alert')}
            />
          )
        ) : activeTab === 'update' ? (
          <div key={`update-${townId}`} className="space-y-2.5">
            {items.map((item, idx) => {
              if (item.type !== 'update') return null;
              return (
                <div key={item.id} className={getStaggerClass(idx)}>
                  <VerifiedNoticeCard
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
                  helpfulLabel={t('helpfulLabel')}
                  notHelpfulLabel={t('notHelpfulLabel')}
                  helpfulCount={item.helpfulCount ?? 0}
                  notHelpfulCount={item.notHelpfulCount ?? 0}
                  myVote={item.myFeedbackVote ?? null}
                  onVote={(vote) => void handleUpdateVote(item.id, vote)}
                  onShare={() => setShareListing(item)}
                  onReport={() => handleOpenReport(item.id)}
                  />
                </div>
              );
            })}
          </div>
        ) : activeTab === 'job' ? (
          <div key={`job-${townId}`} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item, idx) => {
              if (item.type !== 'job') return null;
              const isInactive = Boolean(item.isInactive || item.status !== 'active');
              const salaryLabel = formatSalaryRange(
                item.salaryMin,
                item.salaryMax,
                item.salaryPeriod,
                {
                  perMonth: t('salaryPerMonth'),
                  perDay: t('salaryPerDay'),
                  negotiable: t('salaryNegotiable'),
                }
              );
              return (
                <article
                  key={item.id}
                  data-module="jobs"
                  className={`flex flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface shadow-xs transition duration-150 ease-out hover:border-sf-accent-border ${getStaggerClass(idx)} ${
                    isInactive ? 'opacity-75' : ''
                  }`}
                >
                  <Link
                    href={`/${locale}/town-hub/job/${item.id}?fromTab=job`}
                    className="block min-w-0"
                  >
                    <div className="hd-hero-jobs flex items-center justify-between gap-2 px-4 py-2.5 text-white">
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold leading-[1.4]">
                        <Briefcase className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span className="truncate">{item.businessName}</span>
                      </span>
                      {isInactive ? (
                        <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-xs font-semibold leading-[1.35]">
                          {t('jobFilledBadge')}
                        </span>
                      ) : item.isUrgentHiring ? (
                        <span className="shrink-0 rounded-full bg-white/95 px-2 py-0.5 text-xs font-semibold leading-[1.35] text-indigo-900">
                          {t('urgentHiringBadge')}
                        </span>
                      ) : null}
                    </div>
                    <div className="space-y-2.5 p-4 pb-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ExpiryBadge expiresAt={item.expiresAt} now={nowMs} labels={expiryLabels} />
                      </div>

                      <div className="min-w-0">
                        <h2 className="line-clamp-2 text-base font-bold leading-[1.5] text-ink">
                          {item.roleTitle}
                        </h2>
                      </div>

                      <p className="text-base font-bold leading-[1.5] text-sf-accent-ink tabular-nums">
                        {salaryLabel}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-[1.5] text-ink-secondary">
                        <span className="inline-flex min-w-0 items-center gap-1 tabular-nums">
                          <Clock className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{item.timings}</span>
                        </span>
                        <span className="inline-flex min-w-0 items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{item.area}</span>
                        </span>
                      </div>
                    </div>
                  </Link>

                  <div className="flex min-w-0 items-center justify-between gap-2 border-t border-line px-4 py-2.5">
                    <Link
                      href={`/${locale}/town-hub/job/${item.id}?fromTab=job`}
                      className="inline-flex min-h-[40px] min-w-0 items-center gap-1 rounded-lg text-xs font-semibold leading-[1.45] text-brand transition duration-150 ease-out hover:underline dark:text-info"
                    >
                      <span className="truncate">{t('viewDetailsLink')}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShareListing(item)}
                        aria-label={t('shareLabel')}
                        title={t('shareLabel')}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-subtle text-ink-secondary transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <Share2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenReport(item.id)}
                        aria-label={t('reportAriaLabel')}
                        title={t('reportShortLabel')}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted transition duration-150 ease-out hover:bg-danger-surface hover:text-danger active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <Flag className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : activeTab === 'event' ? (
          <div key={`event-${townId}`} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item, idx) => {
              if (item.type !== 'event') return null;
              const isBusy = rsvpBusyId === item.id;
              const dateParts = formatEventDateParts(item.eventDateTime, locale);
              return (
                <article
                  key={item.id}
                  data-module="events"
                  className={`flex flex-col justify-between overflow-hidden rounded-2xl border border-sf-accent-border bg-surface shadow-xs transition-colors duration-150 hover:border-sf-accent ${getStaggerClass(idx)}`}
                >
                  <Link href={`/${locale}/town-hub/event/${item.id}?fromTab=event`} className="block min-w-0">
                    {item.images.length > 0 ? (
                      <div className="aspect-[16/9] w-full overflow-hidden bg-surface-subtle">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.images[0].src}
                          alt={item.images[0].alt}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="hd-hero-events flex h-16 items-center justify-between px-4 text-white">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold leading-[1.4]">
                          <Calendar className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                          <span>{t('tabEvents')}</span>
                        </span>
                        <span className="rounded-full bg-white/18 px-2.5 py-0.5 text-xs font-semibold leading-[1.35] tabular-nums">
                          {dateParts.day} {dateParts.month}
                        </span>
                      </div>
                    )}
                    <div className="flex items-start gap-3 p-4 pb-3">
                      <div
                        aria-hidden="true"
                        className="flex w-13 shrink-0 flex-col items-center justify-center rounded-2xl border border-sf-accent-border bg-sf-accent-soft px-1.5 py-2 text-center"
                      >
                        <span className="text-lg font-bold leading-[1.2] text-sf-accent-ink tabular-nums">
                          {dateParts.day}
                        </span>
                        <span className="mt-0.5 text-xs font-bold leading-[1.2] tracking-wide text-sf-accent-ink/90">
                          {dateParts.month}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h2 className="line-clamp-2 text-base font-bold leading-[1.45] text-ink">
                          {item.title}
                        </h2>
                        <p className="truncate text-xs font-medium leading-[1.45] text-ink-secondary tabular-nums">
                          {dateParts.time} · {item.venue}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs font-semibold leading-[1.45] text-sf-accent-ink tabular-nums">
                          <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t('goingCount', { count: item.rsvpCount })}</span>
                        </div>
                      </div>
                    </div>
                  </Link>
                  {/* Ticket-stub perforated tear line */}
                  <div className="relative flex items-center bg-surface" aria-hidden="true">
                    <span className="hd-ticket-notch -ml-2.5 h-5 w-5 shrink-0 rounded-full border" />
                    <div className="mx-1 h-0 flex-1 border-t-2 border-dashed border-sf-accent-border" />
                    <span className="hd-ticket-notch -mr-2.5 h-5 w-5 shrink-0 rounded-full border" />
                  </div>
                  <div className="flex min-w-0 items-center justify-between gap-2 px-4 py-2.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleEventRsvp(item)}
                      className={`hd-press-surface inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold leading-[1.45] disabled:opacity-50 ${
                        item.hasRsvped
                          ? 'border border-sf-accent-border bg-sf-accent-soft text-sf-accent-ink'
                          : 'bg-sf-cta text-white hover:bg-sf-cta-hover'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Ticket className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span className="truncate">{item.hasRsvped ? t('viewPassBtn') : t('rsvpBtn')}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={t('shareLabel')}
                        title={t('shareLabel')}
                        onClick={() => setShareListing(item)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-subtle text-ink-secondary transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('reportAriaLabel')}
                        title={t('reportShortLabel')}
                        onClick={() => handleOpenReport(item.id)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-muted transition duration-150 ease-out hover:bg-danger-surface hover:text-danger active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <Flag className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : activeTab === 'alert' ? (
          <div key={`alert-${townId}`} className="space-y-2.5">
            {items.map((item, idx) => {
              if (item.type !== 'alert') return null;
              const isUrgent = item.alertTag === 'Blood Donor';
              const tone =
                isUrgent
                  ? 'danger'
                  : item.alertTag === 'Lost'
                    ? 'accent'
                    : 'info';
              return (
                <article
                  key={item.id}
                  data-module="alerts"
                  className={`relative overflow-hidden rounded-2xl border bg-surface p-3.5 pl-4 shadow-xs ${
                    isUrgent ? 'border-sf-accent-border' : 'border-line'
                  } ${getStaggerClass(idx)}`}
                >
                  {/* Subtle breathing Coral/Rose left accent rail (reserved strictly for Urgent Alerts) */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-0 bottom-0 left-0 w-1 ${
                      isUrgent ? 'hd-alert-rail-breathe bg-sf-accent' : 'bg-sf-accent/55'
                    }`}
                  />
                  <div className="space-y-2">
                    <Link href={`/${locale}/town-hub/alert/${item.id}?fromTab=alert`} className="block space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill tone={tone} className="leading-[1.35]">
                          {isUrgent && (
                            <span aria-hidden="true" className="hd-live-dot h-1.5 w-1.5 rounded-full bg-current" />
                          )}
                          <span>{t(`alertTags.${item.alertTag}`)}</span>
                        </StatusPill>
                        <ExpiryBadge expiresAt={item.expiresAt} now={nowMs} labels={expiryLabels} />
                      </div>
                      <h2 className="text-sm font-bold leading-[1.45] text-ink sm:text-base">
                        {item.title}
                      </h2>
                      <p className="line-clamp-3 text-sm leading-[1.5] text-ink-secondary">
                        {item.description}
                      </p>
                      <p className="inline-flex items-center gap-1 text-xs font-medium leading-[1.4] text-muted">
                        <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>{item.area}</span>
                      </p>
                    </Link>
                    <div className="flex min-w-0 items-center justify-between gap-2 border-t border-line pt-2">
                      <Link
                        href={`/${locale}/town-hub/alert/${item.id}?fromTab=alert`}
                        className="inline-flex min-h-[36px] min-w-0 items-center gap-1 rounded-lg text-xs font-semibold leading-[1.4] text-sf-accent-ink transition duration-150 ease-out hover:underline"
                      >
                        <span className="truncate">{t('viewDetailsLink')}</span>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setShareListing(item)}
                          aria-label={t('shareLabel')}
                          title={t('shareLabel')}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface-subtle text-ink-secondary transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenReport(item.id)}
                          aria-label={t('reportAriaLabel')}
                          title={t('reportShortLabel')}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-muted transition duration-150 ease-out hover:bg-danger-surface hover:text-danger active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <Flag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div key={`${activeTab}-${townId}`} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item, idx) => {
              if (item.type === 'rent') {
                return (
                  <div key={item.id} className={`relative ${getStaggerClass(idx)}`}>
                    {item.isPinned && (
                      <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-accent-surface px-2.5 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink">
                        <Pin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t('pinnedBadge')}</span>
                      </div>
                    )}
                    <ListingCard
                      media={item.images}
                      mediaFallbackLabel={t('noPhoto')}
                      emptyIcon={Home}
                      emptyTone="rentals"
                      title={item.title}
                      priceLabel={t('rentPerMonth', {
                        amount: formatInrAmount(item.rentAmount),
                      })}
                      secondaryPriceLabel={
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
                      onOpen={() => router.push(`/${locale}/town-hub/rent/${item.id}?fromTab=rent`)}
                    />
                  </div>
                );
              }
              if (item.type === 'buy_sell') {
                return (
                  <div key={item.id} className={`relative ${getStaggerClass(idx)}`}>
                    {item.isPinned && (
                      <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-accent-surface px-2.5 py-0.5 text-xs font-semibold leading-[1.5] text-accent-ink">
                        <Pin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t('pinnedBadge')}</span>
                      </div>
                    )}
                    <ListingCard
                      media={item.images}
                      mediaFallbackLabel={t('noPhoto')}
                      emptyIcon={ShoppingBag}
                      emptyTone="buy_sell"
                      title={item.title}
                      priceLabel={formatInrAmount(item.priceAmount)}
                      metaPills={[
                        t(`buySellCategories.${item.itemCategory}`),
                        t(`itemConditions.${item.condition}`),
                      ]}
                      trustChecks={[t('trustFaceToFacePickup')]}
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
                      onOpen={() => router.push(`/${locale}/town-hub/buy_sell/${item.id}?fromTab=buy_sell`)}
                    />
                  </div>
                );
              }
              if (item.type === 'flash_deal') {
                const discountPct =
                  item.mrpAmount && item.mrpAmount > item.priceAmount
                    ? Math.round(((item.mrpAmount - item.priceAmount) / item.mrpAmount) * 100)
                    : 0;
                const progressPct = getDealProgressPct(item.createdAt, item.expiresAt, nowMs);
                return (
                  <div key={item.id} data-module="deals" className={`space-y-1.5 ${getStaggerClass(idx)}`}>
                    <ListingCard
                      media={item.images}
                      mediaFallbackLabel={t('noPhoto')}
                      emptyIcon={Tag}
                      emptyTone="deals"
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
                      onOpen={() => router.push(`/${locale}/town-hub/flash_deal/${item.id}?fromTab=flash_deal`)}
                    />
                    {!item.isInactive && (
                      <div className="px-1">
                        <div
                          role="progressbar"
                          aria-valuenow={progressPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={t('dealEndsSoon')}
                          className="h-1.5 w-full overflow-hidden rounded-full bg-sf-accent-soft"
                        >
                          <div
                            style={{ transform: `scaleX(${progressPct / 100})` }}
                            className="h-full w-full origin-left rounded-full bg-sf-cta transition-transform duration-300 ease-out"
                          />
                        </div>
                      </div>
                    )}
                  </div>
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
          selectTab(type);
          setReloadNonce((n) => n + 1);
        }}
      />

      <TownHubShareSheet
        open={Boolean(shareListing)}
        locale={locale}
        listing={shareListing}
        onClose={() => setShareListing(null)}
        onFeedback={showToast}
      />

      <ActionBottomSheet
        open={Boolean(rsvpSheetEvent)}
        onClose={() => setRsvpSheetEvent(null)}
        title={t('rsvpPassTitle')}
        subtitle={rsvpSheetEvent?.title}
        footer={
          rsvpSheetEvent ? (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={rsvpBusyId === rsvpSheetEvent.id}
                onClick={() => void handleCancelRsvp(rsvpSheetEvent.id)}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-danger/30 bg-surface px-4 text-xs font-semibold leading-[1.5] text-danger hover:bg-danger-surface disabled:opacity-50 sm:w-auto"
              >
                {t('cancelRsvpBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const current = rsvpSheetEvent;
                  setRsvpSheetEvent(null);
                  setShareListing(current);
                }}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover sm:w-auto"
              >
                <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('shareLabel')}</span>
              </button>
            </div>
          ) : null
        }
      >
        {rsvpSheetEvent && (
          <TicketPassCard
            tone="events"
            passBadge={t('passEventBadge')}
            statusLabel={t('passActiveBadge')}
            title={rsvpSheetEvent.title}
            subtitle={rsvpSheetEvent.organizerName}
            slotLabel={formatEventDateTime(rsvpSheetEvent.eventDateTime, locale)}
            venueLabel={rsvpSheetEvent.venue}
            passCode={rsvpSheetEvent.myRsvpPassCode || '----'}
            codeLabel={t('rsvpPassCodeLabel')}
            codeHint={t('rsvpPassHint')}
            copyLabel={t('passCopyBtn')}
            copiedLabel={t('passCopiedBtn')}
            footerNote={t('passEventFooter')}
          />
        )}
      </ActionBottomSheet>

      <ActionBottomSheet
        open={guestSheetOpen}
        onClose={() => setGuestSheetOpen(false)}
        title={t('guestPostTitle', { town: townName || t('pageTitle') })}
        subtitle={
          guestIntent === 'report'
            ? t('guestReportDesc')
            : guestIntent === 'rsvp'
              ? t('guestRsvpDesc')
              : guestIntent === 'feedback'
                ? t('guestFeedbackDesc')
                : t('guestPostDesc', { town: townName || t('pageTitle') })
        }
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link
              href={`/${locale}/login?mode=signup&next=${encodeURIComponent(guestReturnTarget)}`}
              onClick={() => setGuestSheetOpen(false)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98] sm:w-auto"
            >
              {t('guestCreateCta')}
            </Link>
            <Link
              href={createSignInHref(locale, guestReturnTarget)}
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
        onClose={() => {
          if (!reportingBusy) setReportTargetId(null);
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

      {/* CR-61 Upward-Expanding 2x4 Module Menu Sheet */}
      {moreMenuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMoreMenuOpen(false)}
            className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[2px]"
          />
          <div
            role="dialog"
            aria-modal="false"
            aria-label={t('dockMenuTitle')}
            className="hd-dock-sheet-enter fixed right-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-3 z-50 mx-auto max-w-md rounded-3xl border border-line bg-surface p-3 shadow-lg"
          >
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-bold leading-[1.4] text-ink">
                {t('dockMenuTitle')}
              </p>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                aria-label={t('dockMenuClose')}
                className="rounded-full px-2.5 py-1 text-xs font-semibold leading-[1.3] text-ink-secondary hover:bg-surface-subtle hover:text-ink"
              >
                {t('dockMenuClose')}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {tabs.map((tab) => {
                const active = activeTab === tab.id;
                const Icon = tab.icon;
                const modKey = tabToModuleKey(tab.id);
                const showAlertDot =
                  tab.id === 'alert' && hasUnseenAlerts && activeTab !== 'alert';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-module={modKey}
                    aria-label={
                      showAlertDot
                        ? `${tab.label} (${t('alertUnseenAria')})`
                        : undefined
                    }
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      selectTab(tab.id, { scrollTop: true });
                    }}
                    className={`hd-press-surface relative flex min-h-[58px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sf-accent ${
                      active
                        ? 'bg-sf-cta text-white shadow-xs'
                        : 'bg-surface-subtle/60 text-ink-secondary hover:bg-sf-accent-soft hover:text-sf-accent-ink'
                    }`}
                  >
                    <span className="relative inline-flex shrink-0">
                      <Icon
                        className="h-4.5 w-4.5 shrink-0"
                        strokeWidth={active ? 2.1 : 1.75}
                        aria-hidden="true"
                      />
                      {showAlertDot && (
                        <span
                          aria-hidden="true"
                          className={`hd-live-dot absolute -top-1 -right-1.5 h-2 w-2 rounded-full ring-2 ${
                            active ? 'bg-white ring-sf-cta' : 'bg-danger ring-surface'
                          }`}
                        />
                      )}
                    </span>
                    <span className="line-clamp-2 w-full text-xs font-semibold leading-[1.25]">
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* CR-61 Floating 1-Row Town Hub Bottom Dock (4 Primary Tabs + More Toggle) */}
      <nav
        aria-label={t('pageTitle')}
        className="fixed right-2 bottom-[calc(0.65rem+env(safe-area-inset-bottom))] left-2 z-40 mx-auto max-w-md rounded-full border border-line/90 bg-surface/92 p-1 shadow-lg backdrop-blur-lg sm:right-3 sm:left-3"
      >
        <div className="grid grid-cols-5 gap-0.5">
          {primaryDockTabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.icon;
            const modKey = tabToModuleKey(tab.id);
            const showAlertDot =
              tab.id === 'alert' && hasUnseenAlerts && activeTab !== 'alert';
            const label = tab.dockLabel || tab.label;
            return (
              <button
                key={tab.id}
                type="button"
                data-module={modKey}
                aria-label={
                  showAlertDot
                    ? `${tab.label} (${t('alertUnseenAria')})`
                    : tab.label
                }
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setMoreMenuOpen(false);
                  selectTab(tab.id, { scrollTop: true });
                }}
                className={`hd-press-surface relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 py-1 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sf-accent ${
                  active
                    ? 'bg-sf-cta text-white shadow-xs'
                    : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                }`}
              >
                <span className="relative inline-flex shrink-0">
                  <Icon
                    className="h-4.5 w-4.5 shrink-0"
                    strokeWidth={active ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                  {showAlertDot && (
                    <span
                      aria-hidden="true"
                      className={`hd-live-dot absolute -top-1 -right-1.5 h-2 w-2 rounded-full ring-2 ${
                        active ? 'bg-white ring-sf-cta' : 'bg-danger ring-surface'
                      }`}
                    />
                  )}
                </span>
                <span className="w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs font-semibold leading-[1.25]">
                  {label}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            aria-expanded={moreMenuOpen}
            aria-haspopup="dialog"
            onClick={() => setMoreMenuOpen((open) => !open)}
            className={`hd-press-surface relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-0.5 py-1 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sf-accent ${
              moreMenuOpen
                ? 'bg-ink text-surface shadow-xs'
                : isSecondaryTabActive
                  ? 'bg-sf-accent-soft text-sf-accent-ink'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
            }`}
          >
            <span className="relative inline-flex shrink-0">
              <ChevronUp
                className={`h-4.5 w-4.5 shrink-0 transition-transform duration-200 ${
                  moreMenuOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={2}
                aria-hidden="true"
              />
              {isSecondaryTabActive && !moreMenuOpen && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1.5 h-1.5 w-1.5 rounded-full bg-sf-accent"
                />
              )}
            </span>
            <span className="w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs font-semibold leading-[1.25]">
              {t('tabMore')}
            </span>
          </button>
        </div>
      </nav>

      {toast && (
        <div
          role="status"
          className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] left-4 z-50 mx-auto max-w-sm rounded-xl border border-line bg-surface px-4 py-3 text-center text-xs font-semibold leading-[1.5] text-ink shadow-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
