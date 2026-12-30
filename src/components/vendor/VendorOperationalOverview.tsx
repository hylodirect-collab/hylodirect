'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  compareOrdersNewestFirst,
  getOrderDisplayNumber,
  getOrderTimestampMs,
  isActionableCancellationRequest,
  isActionablePendingOrder,
  isActiveActionableOrder,
} from '@/lib/orders/order-queue';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  CheckCircle2,
  Clock,
  PackagePlus,
  PlusCircle,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Star,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { formatInr } from '@/lib/format/currency';
import { useLocale, useTranslations } from 'next-intl';
import type { StoreProfile } from '@/types/catalog';
import type { OrderRecord } from '@/types/order';
import { formatStoreTimestamp, hasActivePendingChanges } from '@/lib/store/pending-changes';
import { getTodayScheduleLabel } from '@/lib/store/schedule';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { RushModeControl } from '@/components/vendor/RushModeControl';
import { StatTile } from '@/components/common/BrandUI';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import { DashboardCardSkeleton } from '@/components/common/HyloSkeletons';
import { LowCatalogueWarningBanner } from '@/components/vendor/LowCatalogueWarningBanner';
import { SellerPaymentProofSheet } from '@/components/vendor/SellerPaymentProofSheet';

interface VendorOperationalOverviewProps {
  store: StoreProfile;
  refreshSignal: number;
  onNavigateTab: (
    tab: 'overview' | 'orders' | 'inventory' | 'plan' | 'settings',
    inventorySubTab?: 'shelf' | 'master' | 'create_sku' | 'bundles' | 'restock'
  ) => void;
  onOpenStoreSubView?: (subView: 'profile' | 'availability' | 'banners' | 'theme' | 'account') => void;
  onOpenAvailabilityModal?: () => void;
  onPendingActionsCount?: (count: number) => void;
  onStoreUpdated?: (updatedStore: StoreProfile) => void;
  recentRatings?: Array<{ orderId: string; stars: number; comment?: string; ratedAt: string }>;
}

interface ProgressSummary {
  productsCount: number;
  approvedCount: number;
  activeApprovedCount?: number;
  draftCount: number;
  pendingCount: number;
  changesRequestedCount: number;
  outOfStockCount: number;
  approvalStatus?: string;
  minProductsRequired?: number;
  storeProfileComplete?: boolean;
  canSubmit?: boolean;
  nextAction?: string;
}

function normalizeCount(value: unknown): number {
  const count = Number(value);
  return Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
}

interface DuesLedgerEntry {
  id: string;
  orderId?: string;
  commissionDue?: number;
  platformDeliveryDue?: number;
  totalAddedDues?: number;
  duesBalanceAfter?: number;
  createdAt?: string;
}

export function VendorOperationalOverview({
  store,
  refreshSignal,
  onNavigateTab,
  onOpenStoreSubView,
  onOpenAvailabilityModal,
  onPendingActionsCount,
  onStoreUpdated,
  recentRatings = [],
}: VendorOperationalOverviewProps) {
  const isKn = useLocale() === 'kn';
  const tPay = useTranslations('sellerPayments');
  const tRatings = useTranslations('sellerRatings');
  const { config: publicConfig } = usePublicConfig();
  const maxDuesLimit = Math.max(100, Number(publicConfig.maxPendingDuesInr ?? 2500));
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [pendingAcceptanceCount, setPendingAcceptanceCount] = useState(0);
  const [cancellationRequestCount, setCancellationRequestCount] = useState(0);
  const [progressStats, setProgressStats] = useState<ProgressSummary | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [duesSheetOpen, setDuesSheetOpen] = useState(false);
  const [payDuesOpen, setPayDuesOpen] = useState(false);
  const [duesLoading, setDuesLoading] = useState(false);
  const [duesError, setDuesError] = useState<string | null>(null);
  const [duesEntries, setDuesEntries] = useState<DuesLedgerEntry[]>([]);
  const [duesHasMore, setDuesHasMore] = useState(false);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);
  const [quickRejectOrder, setQuickRejectOrder] = useState<OrderRecord | null>(null);
  const [quickNotice, setQuickNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [activeKpiModal, setActiveKpiModal] = useState<
    null | 'catalogue' | 'attention' | 'active_orders' | 'delivered_sales'
  >(null);

  const loadOrders = useCallback(async () => {
    setOrdersError(null);
    try {
      const res = await apiFetch(`/api/v1/vendor/orders?storeId=${encodeURIComponent(store.id)}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        orders?: OrderRecord[];
        pendingAcceptanceCount?: number;
        cancellationRequestCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Could not load store metrics.');
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      setPendingAcceptanceCount(Number(data.pendingAcceptanceCount || 0));
      setCancellationRequestCount(Number(data.cancellationRequestCount || 0));
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Failed to load orders.');
    } finally {
      setLoadingOrders(false);
    }
  }, [store.id]);

  const loadProgress = useCallback(async () => {
    setProgressError(null);
    try {
      const response = await apiFetch('/api/v1/vendor/onboarding/progress', {
        cache: 'no-store',
      });
      const result = (await response.json()) as ProgressSummary & { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not load catalogue metrics.');
      setProgressStats({
        productsCount: normalizeCount(result.productsCount),
        approvedCount: normalizeCount(result.approvedCount),
        activeApprovedCount:
          typeof result.activeApprovedCount === 'number'
            ? normalizeCount(result.activeApprovedCount)
            : undefined,
        draftCount: normalizeCount(result.draftCount),
        pendingCount: normalizeCount(result.pendingCount),
        changesRequestedCount: normalizeCount(result.changesRequestedCount),
        outOfStockCount: normalizeCount(result.outOfStockCount),
        approvalStatus: typeof result.approvalStatus === 'string' ? result.approvalStatus : undefined,
        minProductsRequired:
          typeof result.minProductsRequired === 'number' ? result.minProductsRequired : undefined,
        storeProfileComplete:
          typeof result.storeProfileComplete === 'boolean' ? result.storeProfileComplete : undefined,
        canSubmit: typeof result.canSubmit === 'boolean' ? result.canSubmit : undefined,
        nextAction: typeof result.nextAction === 'string' ? result.nextAction : undefined,
      });
    } catch (error) {
      setProgressError(
        error instanceof Error ? error.message : 'Could not load catalogue metrics.'
      );
    }
  }, []);

  const loadDuesBreakdown = useCallback(async () => {
    setDuesLoading(true);
    setDuesError(null);
    try {
      const response = await apiFetch(
        `/api/v1/vendor/dues?storeId=${encodeURIComponent(store.id)}`,
        { cache: 'no-store' }
      );
      const result = (await response.json()) as {
        entries?: DuesLedgerEntry[];
        hasMore?: boolean;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || 'Could not load dues breakdown.');
      setDuesEntries(Array.isArray(result.entries) ? result.entries : []);
      setDuesHasMore(Boolean(result.hasMore));
    } catch (error) {
      setDuesError(error instanceof Error ? error.message : 'Could not load dues breakdown.');
    } finally {
      setDuesLoading(false);
    }
  }, [store.id]);

  const openDuesBreakdown = () => {
    setDuesSheetOpen(true);
    void loadDuesBreakdown();
  };

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoadingOrders(true);
      void loadOrders();
      void loadProgress();
    }, 0);

    // Real-time sync via server-verified API (orders collection stays locked in firestore.rules)
    const pollOrders = () => {
      if (document.visibilityState === 'visible') {
        void loadOrders();
      }
    };
    const pollId = window.setInterval(pollOrders, 10_000);
    const tickId = window.setInterval(() => setClockNow(Date.now()), 30_000);
    window.addEventListener('focus', pollOrders);
    document.addEventListener('visibilitychange', pollOrders);
    window.addEventListener('hylo:refresh-notifications', pollOrders);

    return () => {
      window.clearTimeout(id);
      window.clearInterval(pollId);
      window.clearInterval(tickId);
      window.removeEventListener('focus', pollOrders);
      document.removeEventListener('visibilitychange', pollOrders);
      window.removeEventListener('hylo:refresh-notifications', pollOrders);
    };
  }, [loadOrders, loadProgress, refreshSignal]);

  const handleQuickOrderAction = async (
    orderId: string,
    action: 'ACCEPT' | 'REJECT',
    reason?: string
  ) => {
    setQuickBusyId(orderId);
    setQuickNotice(null);
    try {
      const res = await apiFetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, action, ...(reason ? { reason } : {}) }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || `Could not ${action.toLowerCase()} order.`);
      setQuickNotice({
        tone: 'ok',
        text:
          action === 'ACCEPT'
            ? isKn ? 'ಆರ್ಡರ್ ಒಪ್ಪಿಕೊಳ್ಳಲಾಗಿದೆ!' : 'Order accepted! Customer can now pay via UPI.'
            : isKn ? 'ಆರ್ಡರ್ ನಿರಾಕರಿಸಲಾಗಿದೆ.' : 'Order rejected and stock restored.',
      });
      setQuickRejectOrder(null);
      window.dispatchEvent(new CustomEvent('hylo:refresh-notifications'));
      await loadOrders();
    } catch (err) {
      setQuickNotice({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Order update failed.',
      });
    } finally {
      setQuickBusyId(null);
    }
  };

  const nowMs = clockNow;
  const activeOrders = orders.filter((o) => isActiveActionableOrder(o, nowMs));
  const incomingPendingOrders = orders
    .filter((o) => isActionablePendingOrder(o, nowMs))
    .sort(compareOrdersNewestFirst);
  const pendingAcceptCount = incomingPendingOrders.length;
  const pendingCancellationCount = orders.filter((o) =>
    isActionableCancellationRequest(o, nowMs)
  ).length;
  const pendingActionCount = pendingAcceptCount + pendingCancellationCount;
  const deliveredOrders = orders.filter((o) => o.status === 'COMPLETED');
  const totalSalesInr = deliveredOrders.reduce((acc, o) => acc + Number(o.grandTotal || 0), 0);
  const outOfStockCount = progressStats?.outOfStockCount ?? 0;
  const reviewItemCount =
    (progressStats?.pendingCount ?? 0) + (progressStats?.changesRequestedCount ?? 0);
  const attentionCount = outOfStockCount + reviewItemCount;

  useEffect(() => {
    onPendingActionsCount?.(pendingActionCount);
  }, [onPendingActionsCount, pendingActionCount]);

  const pendingActionLabel = [
    pendingAcceptCount > 0
      ? `${pendingAcceptCount} ${pendingAcceptCount === 1 ? 'order needs' : 'orders need'} your action`
      : '',
    pendingCancellationCount > 0
      ? `${pendingCancellationCount} cancellation ${pendingCancellationCount === 1 ? 'request' : 'requests'}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const currentDues = Number(store.duesBalance || 0);
  const duesWarning =
    Boolean(store.isPausedForDues) || currentDues >= Math.round(maxDuesLimit * 0.8);
  const resolvedApprovalStatus =
    progressStats?.approvalStatus ||
    store.approvalStatus ||
    (store.isPausedForDues || store.isActive === false
      ? 'SUSPENDED'
      : store.isApproved
        ? 'APPROVED'
        : 'ONBOARDING_IN_PROGRESS');
  const hasPendingEdits = hasActivePendingChanges(store);
  const pendingEditsRejected = store.pendingChangesMeta?.status === 'changes_requested';
  const minRequired = progressStats?.minProductsRequired ?? store.requiredProductsSnapshot ?? 10;
  const eligibleHomeShelfCount =
    progressStats !== null
      ? store.isApproved
        ? (progressStats.activeApprovedCount ?? progressStats.approvedCount)
        : Math.max(0, progressStats.productsCount - progressStats.changesRequestedCount)
      : minRequired;
  const productCountNow = progressStats?.productsCount ?? 0;
  const productsShortfall = Math.max(0, minRequired - productCountNow);
  const submittedTimeFormatted = formatStoreTimestamp(
    store.pendingChangesMeta?.submittedAt || store.submittedAt || store.updatedAt,
    isKn ? 'kn' : 'en'
  );
  const resolvedLogoUrl = store.logoUrl || store.theme?.logoUrl || '';
  const todayHoursLabel = getTodayScheduleLabel(
    store,
    isKn ? 'kn' : 'en',
    new Date(clockNow),
    { compact: true }
  );

  return (
    <div className="space-y-3.5">
      {/* 1-Tap Rush Mode Control (All Plans: starter / growth / power) */}
      {!store.isPausedForDues && (
        <RushModeControl
          store={store}
          nowMs={clockNow}
          onStoreUpdated={onStoreUpdated}
        />
      )}

      {/* Reactive Store Submission / Approval Status Banner */}
      {resolvedApprovalStatus === 'SUSPENDED' || store.isPausedForDues ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-950 dark:text-rose-200 shadow-2xs"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-extrabold">
                {isKn ? 'ಅಂಗಡಿ ಅಮಾನತುಗೊಂಡಿದೆ' : 'Store Suspended'}
              </p>
              <p className="mt-0.5 text-rose-900 dark:text-rose-200">
                {store.adminFeedback ||
                  (store.isPausedForDues
                    ? isKn
                      ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ ಮಿತಿ ಮೀರಿದೆ. ಪುನಃ ಪ್ರಾರಂಭಿಸಲು ಬೆಂಬಲ ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ.'
                      : 'Storefront paused due to platform dues limit. Settle dues with Admin to resume.'
                    : isKn
                      ? 'ಹೆಚ್ಚಿನ ವಿವರಗಳಿಗಾಗಿ HyloDirect ಬೆಂಬಲವನ್ನು ಸಂಪರ್ಕಿಸಿ.'
                      : 'Storefront paused by Admin. Reach out to HyloDirect support for details.')}
              </p>
            </div>
          </div>
          <Link
            href={`/${isKn ? 'kn' : 'en'}/help`}
            className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl border border-rose-300 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-rose-800 dark:text-rose-300 hover:bg-rose-100"
          >
            {isKn ? 'ಬೆಂಬಲ ಸಂಪರ್ಕಿಸಿ' : 'Contact Support'}
          </Link>
        </div>
      ) : resolvedApprovalStatus === 'CHANGES_REQUESTED' || resolvedApprovalStatus === 'REJECTED' || pendingEditsRejected ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-orange-300 bg-orange-50 dark:bg-orange-950/40 px-3.5 py-2.5 text-xs text-orange-950 shadow-2xs"
        >
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">
              {isKn ? 'ತಿದ್ದುಪಡಿಗಳು ಅಗತ್ಯವಿದೆ' : 'Changes Requested by Admin'}
            </p>
            <p className="mt-0.5 text-orange-900">
              {store.pendingChangesMeta?.adminNote ||
                store.adminFeedback ||
                (isKn
                  ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿ ವಿವರಗಳನ್ನು ನವೀಕರಿಸಿ ಮತ್ತೆ ಸಲ್ಲಿಸಿ.'
                  : 'Review Admin feedback, update your store details, and resubmit.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenStoreSubView ? onOpenStoreSubView('profile') : onNavigateTab('settings')
            }
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
          >
            {isKn ? 'ಅಂಗಡಿ ನವೀಕರಿಸಿ' : 'Update Store'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : resolvedApprovalStatus === 'SUBMITTED' || resolvedApprovalStatus === 'UNDER_REVIEW' ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/55 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-200 shadow-2xs"
        >
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 font-extrabold">
              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              <span>
                {isKn ? 'ಸಲ್ಲಿಸಲಾಗಿದೆ · Admin ಪರಿಶೀಲನೆ ಬಾಕಿ' : 'Submitted · Pending Admin Review'}
              </span>
              {submittedTimeFormatted && (
                <span className="font-semibold text-amber-800 dark:text-amber-300">· {submittedTimeFormatted}</span>
              )}
            </p>
            <p className="mt-0.5 text-amber-900 dark:text-amber-200">
              {isKn
                ? 'Admin ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದ್ದಾರೆ. ನೀವು ಸಂಪಾದನೆಯನ್ನು ಮುಂದುವರಿಸಬಹುದು—ಬದಲಾವಣೆಗಳು ಪರಿಶೀಲನೆಗೆ ವಿಲೀನಗೊಳ್ಳುತ್ತವೆ.'
                : 'Admin is reviewing your store. You can keep editing—updates merge into your pending review.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenStoreSubView ? onOpenStoreSubView('profile') : onNavigateTab('settings')
            }
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-amber-100/70"
          >
            {isKn ? 'ವಿವರ ಸಂಪಾದಿಸಿ' : 'Edit Profile'}
          </button>
        </div>
      ) : resolvedApprovalStatus === 'APPROVED' || store.isApproved ? (
        <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#1E3A8A] via-[#1B3780] to-[#0D5C54] p-3.5 text-white shadow-[0_14px_30px_-18px_rgba(30,58,138,0.65)] sm:p-4">
          {/* Row 1: Store Logo (or HyloDirect fallback) + Store Name */}
          <div className="flex min-w-0 items-center gap-2.5">
            {resolvedLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedLogoUrl}
                alt={store.name?.en || 'Store logo'}
                className="h-10 w-10 shrink-0 rounded-xl border border-white/25 bg-white dark:bg-slate-900 object-cover shadow-2xs"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white dark:bg-slate-900 p-1 shadow-2xs">
                <HyloDirectLogo className="h-full w-full" />
              </span>
            )}
            <p className="min-w-0 flex-1 truncate text-base font-extrabold leading-tight text-white">
              {store.name?.en || store.name?.kn || 'Your Store'}
            </p>
          </div>

          {/* Row 2: Side-by-side Inline Status Badges */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-100 ring-1 ring-emerald-300/40">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
              {store.isOpen ? (isKn ? 'ತೆರೆದಿದೆ' : 'Open for Orders') : (isKn ? 'ಮುಚ್ಚಿದೆ' : 'Closed')}
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white/95">
              <CheckCircle2 className="h-3 w-3 text-[#F59E0B]" aria-hidden="true" />
              {isKn ? 'ಅನುಮೋದಿತ ಮತ್ತು ಲೈವ್' : 'Approved & Live'}
            </span>
            {hasPendingEdits && (
              <span className="whitespace-nowrap rounded-full bg-[#F59E0B] px-2 py-0.5 text-[10px] font-extrabold text-[#14295F]">
                {isKn ? 'ಬಾಕಿ ಪರಿಶೀಲನೆ' : 'Edits Pending'}
              </span>
            )}
          </div>

          {/* Row 3: Slim Platform Dues Progress Bar */}
          <button
            type="button"
            onClick={openDuesBreakdown}
            className="mt-3 block w-full rounded-xl bg-white/10 px-2.5 py-2 text-left transition hover:bg-white/15"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-bold text-blue-100">
                <Wallet className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                {isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ' : 'Platform Dues'}
              </span>
              <span className="font-extrabold text-white tabular-nums">
                {formatInr(currentDues)}{' '}
                <span className="font-medium text-blue-200">/ {formatInr(maxDuesLimit)}</span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className={`h-full rounded-full transition-all ${
                  duesWarning ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(currentDues > 0 ? 4 : 0, (currentDues / Math.max(1, maxDuesLimit)) * 100))}%`,
                }}
              />
            </div>
          </button>
        </section>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xs">
          <div className="min-w-0 flex-1">
            <p className="font-extrabold text-slate-950 dark:text-slate-50">
              {isKn ? 'ಕರಡು / ಆನ್‌ಬೋರ್ಡಿಂಗ್ ಪ್ರಗತಿಯಲ್ಲಿದೆ' : 'Draft / Onboarding in Progress'}
            </p>
            <p className="mt-0.5 text-slate-600 dark:text-slate-300">
              {progressStats?.storeProfileComplete === false
                ? isKn
                  ? 'ಪ್ರೊಫೈಲ್ ಮತ್ತು UPI ವಿವರಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.'
                  : 'Complete required store profile, address & UPI details.'
                : productsShortfall > 0
                  ? isKn
                    ? `ಪರಿಶೀಲನೆಗೆ ಕನಿಷ್ಠ ${minRequired} ಉತ್ಪನ್ನಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.`
                    : `Finish adding required shelf items to unlock store submission.`
                  : isKn
                    ? 'ಅಂಗಡಿ ಪರಿಶೀಲನೆಗೆ ಸಿದ್ಧವಾಗಿದೆ.'
                    : 'Your store is ready to submit for Admin approval.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (progressStats?.storeProfileComplete === false) {
                if (onOpenStoreSubView) onOpenStoreSubView('profile');
                else onNavigateTab('settings');
              } else {
                onNavigateTab('inventory', 'master');
              }
            }}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-[#1E3A8A] px-3 text-xs font-extrabold whitespace-nowrap text-[#F59E0B] hover:bg-[#14295F]"
          >
            {isKn ? 'ಸೆಟಪ್ ಮುಂದುವರಿಸಿ' : 'Continue Setup'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Persistent Low-Catalogue Warning (< minProductsBeforeSubmission) */}
      {progressStats && (
        <LowCatalogueWarningBanner
          currentCount={eligibleHomeShelfCount}
          minRequired={minRequired}
          totalShelfCount={progressStats.productsCount}
          isKn={isKn}
          isStoreApproved={Boolean(store.isApproved)}
          ctaLabel={
            store.isApproved
              ? isKn
                ? 'ಮಾಸ್ಟರ್‌ನಿಂದ ಸೇರಿಸಿ'
                : 'Add from Master Catalogue'
              : isKn
                ? 'ಸೆಟಪ್ ಮುಂದುವರಿಸಿ'
                : 'Continue Setup'
          }
          onAction={() => onNavigateTab('inventory', 'master')}
        />
      )}

      {quickNotice && (
        <div
          role={quickNotice.tone === 'err' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
            quickNotice.tone === 'ok'
              ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
              : 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
          }`}
        >
          <span>{quickNotice.text}</span>
          <button type="button" onClick={() => setQuickNotice(null)} aria-label="Dismiss notice">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {incomingPendingOrders.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/55 p-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-950 dark:text-amber-200">
              <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
              {isKn
                ? `ಹೊಸ ಆರ್ಡರ್‌ಗಳು (${incomingPendingOrders.length})`
                : `Incoming Orders (${incomingPendingOrders.length})`}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('orders')}
              className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:underline"
            >
              {isKn ? 'ಎಲ್ಲಾ ನೋಡಿ →' : 'View All →'}
            </button>
          </div>
          <div className="space-y-2">
            {incomingPendingOrders.slice(0, 3).map((ord) => {
              const deadlineMs = getOrderTimestampMs(ord.acceptDeadlineAt);
              const minsLeft =
                deadlineMs > nowMs ? Math.max(1, Math.ceil((deadlineMs - nowMs) / 60_000)) : null;
              const isPickup = ord.fulfillmentMode === 'SELF_PICKUP';
              const itemsPreview = (ord.items || [])
                .slice(0, 2)
                .map((i) => `${i.qty}× ${i.name?.en || 'Item'}`)
                .join(', ');
              const extraCount = Math.max(0, (ord.items?.length || 0) - 2);
              return (
                <div
                  key={ord.id}
                  className="space-y-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-3 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                          #{getOrderDisplayNumber(ord)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            isPickup
                              ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                              : 'bg-blue-100 dark:bg-blue-900/50 text-[#1E3A8A] dark:text-blue-300'
                          }`}
                        >
                          {isPickup ? 'Pickup' : 'Delivery'}
                        </span>
                        {minsLeft !== null && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            {minsLeft}m left
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                        {ord.customerName || 'Customer'}
                      </p>
                      <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {itemsPreview}
                        {extraCount > 0 ? ` +${extraCount} more` : ''}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                      {formatInr(ord.grandTotal)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      disabled={quickBusyId === ord.id}
                      onClick={() => void handleQuickOrderAction(ord.id, 'ACCEPT')}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg bg-[#10B981] px-2.5 text-xs font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50"
                    >
                      {isKn ? 'ಒಪ್ಪಿ' : 'Accept'}
                    </button>
                    <button
                      type="button"
                      disabled={quickBusyId === ord.id}
                      onClick={() => setQuickRejectOrder(ord)}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 disabled:opacity-50"
                    >
                      {isKn ? 'ತಿರಸ್ಕರಿಸಿ' : 'Reject'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('orders')}
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                    >
                      {isKn ? 'ನೋಡಿ →' : 'View →'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {pendingActionCount > 0 && incomingPendingOrders.length === 0 && (
        <button
          type="button"
          onClick={() => onNavigateTab('orders')}
          className="flex min-h-[56px] w-full flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-left shadow-xs"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4.5 w-4.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold text-amber-950 dark:text-amber-200">
                {pendingActionLabel}
              </span>
              <span className="block truncate text-xs font-medium text-amber-900 dark:text-amber-200">
                {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ತೆರೆಯಿರಿ' : 'Review pending orders and cancellation requests'}
              </span>
            </span>
          </span>
          <span className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl bg-amber-700 px-3 text-xs font-extrabold text-white">
            {isKn ? 'ತೆರೆಯಿರಿ' : 'Open Orders'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      )}

      {duesWarning && (
        <div className="space-y-2.5 rounded-2xl border border-accent/40 bg-accent-surface p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200">
                <Wallet className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  {isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ ಎಚ್ಚರಿಕೆ' : 'Platform Dues Warning'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {isKn
                    ? `${formatInr(maxDuesLimit)} ಮಿತಿಯ ಹತ್ತಿರವಿದೆ`
                    : `Near auto-pause limit of ${formatInr(maxDuesLimit)}`}
                </p>
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-extrabold text-amber-950 dark:text-amber-200">
              {store.isPausedForDues ? 'Paused' : 'Near limit'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-lg font-extrabold tabular-nums text-slate-950 dark:text-slate-50">
              {formatInr(currentDues)}{' '}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                / {formatInr(maxDuesLimit)}
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPayDuesOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#10B981] px-3.5 text-xs font-extrabold text-white hover:bg-[#059669]"
              >
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                {tPay('payHyloViaUpi')}
              </button>
              <button
                type="button"
                onClick={openDuesBreakdown}
                className="hd-hit-expand inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-xl border border-amber-300 dark:border-amber-700/60 bg-white dark:bg-slate-900 px-3 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 hover:bg-amber-50 dark:hover:bg-amber-900/35"
              >
                {isKn ? 'ವಿವರಗಳು' : 'Breakdown'}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
      {!duesWarning && !(resolvedApprovalStatus === 'APPROVED' || store.isApproved) && (
        <button
          type="button"
          onClick={openDuesBreakdown}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-2xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/45 dark:bg-emerald-950/45 px-3.5 py-2 text-left text-xs transition hover:bg-emerald-50 dark:hover:bg-emerald-900/35"
        >
          <span className="flex min-w-0 items-center gap-2 font-extrabold text-slate-900 dark:text-slate-100">
            <Wallet className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
            <span className="truncate tabular-nums">
              {isKn
                ? `ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ: ${formatInr(currentDues)} · ಮಿತಿ ${formatInr(maxDuesLimit)}`
                : `Platform Dues: ${formatInr(currentDues)} · Limit ${formatInr(maxDuesLimit)}`}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
        </button>
      )}

      {progressStats && progressStats.outOfStockCount > 0 && (
        <button
          type="button"
          onClick={() => onNavigateTab('inventory', 'restock')}
          className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-left"
        >
          <span className="text-xs font-bold text-rose-900 dark:text-rose-200">
            {progressStats.outOfStockCount} {isKn ? 'ಶೆಲ್ಫ್ ಐಟಂಗಳು ಸ್ಟಾಕ್ ಇಲ್ಲ' : `shelf ${progressStats.outOfStockCount === 1 ? 'item' : 'items'} out of stock`}
          </span>
          <span className="text-xs font-extrabold text-rose-800 dark:text-rose-300">
            {isKn ? 'ಸ್ಟಾಕ್ ತುಂಬಿಸಿ' : 'Restock Shelf →'}
          </span>
        </button>
      )}

      {/* Quick Operational Actions (Dense Flat 2-Col Grid) */}
      <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={() => onNavigateTab('inventory', 'master')}
          className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 text-left transition hover:border-brand/40 sm:p-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-info-surface text-brand dark:text-info">
            <PackagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold leading-snug text-ink [&:lang(kn)]:leading-[1.5]">
              {isKn ? 'ಮಾಸ್ಟರ್‌ನಿಂದ ಸೇರಿಸಿ' : 'Add from Master'}
            </p>
            <p className="truncate text-xs text-muted">1-click add</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('inventory', 'create_sku')}
          className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 text-left transition hover:border-success/40 sm:p-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-success-surface text-success">
            <PlusCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold leading-snug text-ink [&:lang(kn)]:leading-[1.5]">
              {isKn ? 'ಹೊಸ SKU ರಚಿಸಿ' : 'Create New SKU'}
            </p>
            <p className="truncate text-xs text-muted">Custom product</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenAvailabilityModal
              ? onOpenAvailabilityModal()
              : onOpenStoreSubView
                ? onOpenStoreSubView('availability')
                : onNavigateTab('settings')
          }
          className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 text-left transition hover:border-accent sm:p-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-surface text-accent-ink">
            <CalendarClock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold leading-snug text-ink [&:lang(kn)]:leading-[1.5]">
              {isKn ? 'ಅಂಗಡಿ ಸಮಯ' : 'Store Timings'}
            </p>
            <p className="truncate text-xs tabular-nums text-muted">
              {todayHoursLabel}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenStoreSubView
              ? onOpenStoreSubView('profile')
              : onNavigateTab('settings')
          }
          className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-surface p-2.5 text-left transition hover:border-line-strong sm:p-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-ink-secondary">
            <Settings2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold leading-snug text-ink [&:lang(kn)]:leading-[1.5]">
              {isKn ? 'ಅಂಗಡಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Store Settings'}
            </p>
            <p className="truncate text-xs text-muted">
              {isKn ? 'ಸಮಯ, ಪ್ರೊಫೈಲ್ & UPI' : 'Hours, profile & UPI'}
            </p>
          </div>
        </button>
      </div>

      {/* Live Executive KPIs */}
      {ordersError || progressError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-4 text-xs font-semibold text-red-700 dark:text-rose-300">
          <span>{ordersError || progressError}</span>
          <button
            type="button"
            onClick={() => {
              setLoadingOrders(true);
              void loadOrders();
              void loadProgress();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-slate-900 px-3 py-1.5 font-bold text-red-700 dark:text-rose-300 shadow-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : loadingOrders || !progressStats ? (
        <DashboardCardSkeleton count={4} />
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
          <StatTile
            label={isKn ? 'ಒಟ್ಟು ಉತ್ಪನ್ನಗಳು' : 'Catalogue'}
            value={progressStats.productsCount}
            subtext={
              isKn
                ? `${progressStats.approvedCount} ಸಕ್ರಿಯ · ${progressStats.draftCount} ಕರಡು`
                : `${progressStats.approvedCount} active · ${progressStats.draftCount} draft`
            }
            icon={<Boxes className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" />}
            onClick={() => setActiveKpiModal('catalogue')}
          />

          <StatTile
            label={isKn ? 'ಪರಿಶೀಲನೆ' : 'Attention'}
            value={attentionCount}
            tone={attentionCount > 0 ? 'amber' : 'emerald'}
            subtext={
              isKn
                ? `${outOfStockCount} ಸ್ಟಾಕ್ ಇಲ್ಲ · ${reviewItemCount} ಪರಿಶೀಲನೆಗೆ`
                : `${outOfStockCount} out of stock · ${reviewItemCount} review`
            }
            icon={
              <AlertTriangle
                className={`h-4 w-4 ${attentionCount > 0 ? 'text-amber-600' : 'text-[#10B981]'}`}
              />
            }
            onClick={() => setActiveKpiModal('attention')}
          />

          <StatTile
            label={isKn ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್' : 'Active Orders'}
            value={activeOrders.length}
            tone={pendingAcceptCount > 0 ? 'amber' : 'default'}
            subtext={
              pendingAcceptCount > 0
                ? `${pendingAcceptCount} pending accept`
                : 'No unaccepted orders'
            }
            icon={<Clock className="h-4 w-4 text-amber-600" />}
            onClick={() => setActiveKpiModal('active_orders')}
          />

          <StatTile
            label={isKn ? 'ಮಾರಾಟ' : 'Sales'}
            value={`₹${totalSalesInr.toLocaleString('en-IN')}`}
            tone="emerald"
            subtext={
              isKn
                ? `${deliveredOrders.length} ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್‌ಗಳು`
                : `${deliveredOrders.length} completed ${deliveredOrders.length === 1 ? 'order' : 'orders'}`
            }
            icon={<TrendingUp className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => setActiveKpiModal('delivered_sales')}
          />
        </div>
      )}

      {/* Compact Read-Only Store Ratings Summary Card (CR-16, zero live listeners) */}
      {(() => {
        const ratingCount = Math.max(
          0,
          Math.floor(Number(store.orderRatingCount ?? store.ratingCount ?? store.reviewCount ?? 0))
        );
        const ratingAvg = Number(store.averageRating ?? 0);
        return (
          <section
            aria-label={tRatings('title')}
            className="space-y-2.5 rounded-2xl border border-line bg-surface p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300">
                  <Star className="h-4 w-4 fill-accent text-accent" aria-hidden="true" />
                </span>
                <h3 className="truncate text-sm font-semibold leading-[1.4] text-ink">
                  {tRatings('title')}
                </h3>
              </div>
              {ratingCount > 0 && (
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-bold text-ink">
                    {ratingAvg.toFixed(1)} / 5
                  </span>
                  <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted">
                    {tRatings('countLabel', { count: ratingCount })}
                  </span>
                </div>
              )}
            </div>

            {ratingCount === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface-subtle px-3 py-3 text-center">
                <p className="text-xs font-semibold leading-[1.4] text-ink">
                  {tRatings('emptyTitle')}
                </p>
                <p className="mt-0.5 text-[11px] leading-[1.4] text-muted">
                  {tRatings('emptySubtitle')}
                </p>
              </div>
            ) : recentRatings.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-muted">{tRatings('recentLabel')}</p>
                <ul className="divide-y divide-line rounded-xl border border-line bg-surface-subtle">
                  {recentRatings.slice(0, 5).map((r) => (
                    <li key={r.orderId} className="space-y-1 px-3 py-2 text-xs leading-[1.4]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-0.5" aria-label={`${r.stars} out of 5`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`h-3.5 w-3.5 ${
                                star <= r.stars ? 'fill-accent text-accent' : 'text-slate-300 dark:text-slate-600'
                              }`}
                              aria-hidden="true"
                            />
                          ))}
                        </span>
                        {r.ratedAt && (
                          <span className="text-[10px] tabular-nums text-muted">
                            {new Date(r.ratedAt).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN')}
                          </span>
                        )}
                      </div>
                      {r.comment && (
                        <p className="break-words text-[11px] text-ink-secondary">
                          &ldquo;{r.comment}&rdquo;
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        );
      })()}

      <ConfirmModal
        open={Boolean(activeKpiModal)}
        onClose={() => setActiveKpiModal(null)}
        onConfirm={() => {
          const target = activeKpiModal;
          setActiveKpiModal(null);
          if (target === 'catalogue') onNavigateTab('inventory', 'shelf');
          else if (target === 'attention')
            onNavigateTab('inventory', outOfStockCount > 0 ? 'restock' : 'shelf');
          else if (target === 'active_orders' || target === 'delivered_sales')
            onNavigateTab('orders');
        }}
        title={
          activeKpiModal === 'catalogue'
            ? isKn
              ? 'ಉತ್ಪನ್ನಗಳ ಸಾರಾಂಶ'
              : 'Catalogue Breakdown'
            : activeKpiModal === 'attention'
              ? isKn
                ? 'ಗಮನ ಹರಿಸಬೇಕಾದವು'
                : 'Attention Items'
              : activeKpiModal === 'active_orders'
                ? isKn
                  ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳು'
                  : 'Active Orders Breakdown'
                : isKn
                  ? 'ಪೂರ್ಣಗೊಂಡ ಮಾರಾಟ'
                  : 'Delivered Sales Summary'
        }
        confirmLabel={
          activeKpiModal === 'catalogue' || activeKpiModal === 'attention'
            ? isKn
              ? 'ದಾಸ್ತಾನು ತೆರೆಯಿರಿ'
              : 'Open Inventory'
            : isKn
              ? 'ಆರ್ಡರ್‌ಗಳಿಗೆ ಹೋಗಿ'
              : 'Open Orders'
        }
        cancelLabel={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
        description={
          activeKpiModal === 'catalogue' && progressStats ? (
            <div className="space-y-1.5 text-xs">
              <p>Active live items: <strong>{progressStats.approvedCount}</strong></p>
              <p>Draft items: <strong>{progressStats.draftCount}</strong></p>
              <p>Pending review: <strong>{progressStats.pendingCount}</strong></p>
              <p>Out of stock: <strong>{progressStats.outOfStockCount}</strong></p>
            </div>
          ) : activeKpiModal === 'attention' && progressStats ? (
            <div className="space-y-1.5 text-xs">
              <p>Out-of-stock SKUs: <strong>{outOfStockCount}</strong></p>
              <p>Changes requested by Admin: <strong>{progressStats.changesRequestedCount}</strong></p>
              <p>Awaiting approval: <strong>{progressStats.pendingCount}</strong></p>
            </div>
          ) : activeKpiModal === 'active_orders' ? (
            <div className="space-y-1.5 text-xs">
              <p>Total active orders: <strong>{activeOrders.length}</strong></p>
              <p>Pending acceptance: <strong>{pendingAcceptCount}</strong></p>
              <p>Cancellation requests: <strong>{cancellationRequestCount}</strong></p>
              {activeOrders.slice(0, 5).map((ord) => (
                <p key={ord.id} className="truncate text-slate-600 dark:text-slate-300">
                  • #{getOrderDisplayNumber(ord)} · {ord.customerName} (₹{ord.grandTotal})
                </p>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5 text-xs">
              <p>Delivered orders loaded: <strong>{deliveredOrders.length}</strong></p>
              <p>Gross delivered sales: <strong>₹{totalSalesInr.toLocaleString('en-IN')}</strong></p>
              {deliveredOrders.slice(0, 5).map((ord) => (
                <p key={ord.id} className="truncate text-slate-600 dark:text-slate-300">
                  • #{getOrderDisplayNumber(ord)} · {ord.customerName} (₹{ord.grandTotal})
                </p>
              ))}
            </div>
          )
        }
      />

      {duesSheetOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close dues breakdown"
            onClick={() => setDuesSheetOpen(false)}
            className="absolute inset-0 cursor-default"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="vendor-dues-breakdown-title"
            className="relative z-10 flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white dark:bg-slate-900 shadow-2xl sm:rounded-3xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div>
                <h2 id="vendor-dues-breakdown-title" className="text-base font-extrabold text-slate-950 dark:text-slate-50">
                  {isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಬಾಕಿ ವಿವರ' : 'Platform Dues Breakdown'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {isKn ? 'ಇತ್ತೀಚಿನ 10 ಲೆಡ್ಜರ್ ದಾಖಲೆಗಳು' : 'Latest 10 ledger entries'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDuesSheetOpen(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            <div className="overflow-y-auto px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-[#1E3A8A]/5 dark:bg-blue-500/10 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    {tPay('purposeDues')}: {formatInr(currentDues)}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">{tPay('submitUtr')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayDuesOpen(true)}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#10B981] px-3.5 text-xs font-extrabold text-white hover:bg-[#059669]"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tPay('payHyloViaUpi')}</span>
                </button>
              </div>
              {duesLoading ? (
                <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  {isKn ? 'ಲೆಡ್ಜರ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ…' : 'Loading ledger…'}
                </div>
              ) : duesError ? (
                <div className="rounded-2xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-4 text-sm text-red-700 dark:text-rose-300">
                  <p>{duesError}</p>
                  <button
                    type="button"
                    onClick={() => void loadDuesBreakdown()}
                    className="mt-3 min-h-11 rounded-xl bg-white dark:bg-slate-900 px-4 font-bold text-red-700 dark:text-rose-300 shadow-xs"
                  >
                    {isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}
                  </button>
                </div>
              ) : duesEntries.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  {isKn ? 'ಇನ್ನೂ ಬಾಕಿ ದಾಖಲೆಗಳಿಲ್ಲ.' : 'No dues ledger entries yet.'}
                </p>
              ) : (
                <ul className="space-y-3">
                  {duesEntries.map((entry) => (
                    <li key={entry.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {isKn ? 'ಆರ್ಡರ್' : 'Order'} {entry.orderId || entry.id}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {entry.createdAt
                              ? new Date(entry.createdAt).toLocaleString(isKn ? 'kn-IN' : 'en-IN')
                              : isKn ? 'ದಿನಾಂಕ ಲಭ್ಯವಿಲ್ಲ' : 'Date unavailable'}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                          ₹{(Number.isFinite(Number(entry.totalAddedDues)) ? Math.max(0, Number(entry.totalAddedDues)) : 0).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        <span>
                          Fee ₹{(Number.isFinite(Number(entry.commissionDue)) ? Math.max(0, Number(entry.commissionDue)) : 0).toLocaleString('en-IN')}
                        </span>
                        <span>
                          Delivery ₹{(Number.isFinite(Number(entry.platformDeliveryDue)) ? Math.max(0, Number(entry.platformDeliveryDue)) : 0).toLocaleString('en-IN')}
                        </span>
                        {entry.duesBalanceAfter !== undefined && (
                          <span>
                            {isKn ? 'ಉಳಿಕೆ' : 'Balance'} ₹
                            {(Number.isFinite(Number(entry.duesBalanceAfter)) ? Number(entry.duesBalanceAfter) : 0).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!duesLoading && !duesError && duesHasMore && (
                <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isKn
                    ? 'ಹಳೆಯ ದಾಖಲೆಗಳನ್ನು ಇಲ್ಲಿ ಲೋಡ್ ಮಾಡಿಲ್ಲ.'
                    : 'Older history is not loaded here.'}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
      <ConfirmModal
        open={Boolean(quickRejectOrder)}
        onClose={() => setQuickRejectOrder(null)}
        busy={Boolean(quickBusyId)}
        severity="danger"
        title={isKn ? 'ಆರ್ಡರ್ ತಿರಸ್ಕರಿಸುವಿರಾ?' : 'Reject incoming order?'}
        entityName={quickRejectOrder ? `#${getOrderDisplayNumber(quickRejectOrder)} · ${formatInr(quickRejectOrder.grandTotal)}` : undefined}
        description={
          isKn
            ? 'ತಿರಸ್ಕರಿಸಿದರೆ ಗ್ರಾಹಕರಿಗೆ ಸೂಚನೆ ಹೋಗುತ್ತದೆ ಮತ್ತು ಸ್ಟಾಕ್ ಮರಳಿಸಲಾಗುತ್ತದೆ.'
            : 'The customer will be notified and deducted stock will be restored.'
        }
        showReasonInput
        reasonPlaceholder="Optional reason (e.g. Item out of stock)"
        confirmLabel={isKn ? 'ತಿರಸ್ಕರಿಸಿ' : 'Reject Order'}
        onConfirm={async (extra) => {
          if (quickRejectOrder) {
            await handleQuickOrderAction(quickRejectOrder.id, 'REJECT', extra?.reason);
          }
        }}
      />
      <HyloActionLoader
        open={Boolean(quickBusyId)}
        message={isKn ? 'ಆರ್ಡರ್ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Updating order status...'}
        submessage={isKn ? 'ಗ್ರಾಹಕರಿಗೆ ತಕ್ಷಣ ಸೂಚನೆ ಹೋಗುತ್ತದೆ.' : 'Notifying customer right away.'}
      />
      <SellerPaymentProofSheet
        open={payDuesOpen}
        onClose={() => setPayDuesOpen(false)}
        storeId={store.id}
        defaultPurpose="DUES"
        defaultAmount={currentDues > 0 ? currentDues : 100}
        duesBalance={currentDues}
        onSubmitted={() => {
          void loadDuesBreakdown();
        }}
      />
    </div>
  );
}
