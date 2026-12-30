'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Ban,
  BadgeCheck,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  LifeBuoy,
  Lock,
  MapPin,
  Phone,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import {
  StickyBar,
  StickyContainer,
} from '@/components/common/StickyActionSystem';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { apiFetch } from '@/lib/api/client';
import { compareOrdersNewestFirst, getOrderDisplayNumber } from '@/lib/orders/order-queue';
import { buildStoreUpiDeepLink, isValidUtrLast4 } from '@/lib/payments/upi';
import { OrderPaymentMethod, OrderRating, OrderRecord } from '@/types/order';
import type { SupportTicket } from '@/types/ticket';
import { RaiseConcernModal } from '@/components/tickets/RaiseConcernModal';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloActionLoader, HyloSpinner } from '@/components/common/HyloLoaders';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { getHyloMessage } from '@/lib/messages/catalog';
import { HyloOrderSkeleton } from '@/components/common/HyloSkeletons';
import { CopyChip } from '@/components/ui/glass-controls';
import { OrderPaymentFallbackCard } from '@/components/orders/OrderPaymentFallbackCard';
import { OrderSubstituteBanner } from '@/components/orders/OrderSubstituteBanner';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { RichItemDetails } from '@/components/common/RichItemDetails';
import { CodeText } from '@/components/common/CodeText';
import { createSignInHref } from '@/lib/auth/return-to';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusPill, type StatusTone } from '@/components/common/BrandUI';
import { CodeDigitStrip } from '@/components/ui/CodeDigitStrip';
import {
  DEFAULT_CITY_TIMEZONE,
  countOrderItems,
  estimateOrderEta,
  extractValidCoords,
  formatEtaClock,
} from '@/lib/logistics/eta';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { ACTIVE_ETA_STATUSES, OrderEtaBanner } from '@/components/orders/OrderEtaBanner';

type OrderQuickFilter = 'all' | 'active' | 'pickup' | 'delivery' | 'cancelled' | 'completed';

const CANCELLED_STATUSES = new Set(['CANCELLED', 'AUTO_CANCELLED', 'REJECTED', 'EXPIRED']);
const TERMINAL_PAYMENT_HIDE_STATUSES = new Set([
  'DELIVERED',
  'COMPLETED',
  'CANCELLED',
  'REJECTED',
  'AUTO_CANCELLED',
]);
const ACTIVE_STATUSES = new Set([
  'PENDING_ACCEPTANCE',
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
  'NO_SHOW_DISPUTED',
]);

function isCancelledStatus(status: string): boolean {
  return CANCELLED_STATUSES.has(String(status || '').toUpperCase());
}

function getCancellationReasonText(ord: OrderRecord, isKn: boolean): string {
  const custom = typeof ord.cancellationReason === 'string' ? ord.cancellationReason.trim() : '';
  if (custom) return custom;

  switch (ord.cancellationCode) {
    case 'SLA_TIMEOUT':
      return isKn
        ? 'ನಿಗದಿತ ಸಮಯದೊಳಗೆ ಅಂಗಡಿ ಆರ್ಡರ್ ದೃಢೀಕರಿಸಲಿಲ್ಲ.'
        : 'Store did not respond before the acceptance deadline.';
    case 'STORE_CLOSED':
      return isKn ? 'ಆರ್ಡರ್ ಸಮಯದಲ್ಲಿ ಅಂಗಡಿ ಮುಚ್ಚಿತ್ತು.' : 'Store was closed.';
    case 'CUSTOMER_CANCELLED':
      return isKn ? 'ಗ್ರಾಹಕರಿಂದ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' : 'Cancelled by customer.';
    case 'STORE_REJECTED':
      return isKn ? 'ಅಂಗಡಿ ಈ ಆರ್ಡರ್ ಅನ್ನು ತಿರಸ್ಕರಿಸಿದೆ.' : 'Rejected by Store.';
    case 'OUT_OF_STOCK':
      return isKn ? 'ಆಯ್ಕೆಮಾಡಿದ ಉತ್ಪನ್ನಗಳು ಸ್ಟಾಕ್‌ನಲ್ಲಿಲ್ಲ.' : 'Requested items were out of stock.';
    case 'PAYMENT_FAILED':
      return isKn ? 'ಪಾವತಿ ವಿಫಲವಾಗಿದೆ.' : 'Payment could not be completed.';
    case 'ADMIN_CANCELLED':
      return isKn ? 'ನಿರ್ವಾಹಕರಿಂದ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' : 'Cancelled by HyloDirect support.';
    default:
      return '';
  }
}

function getLocalizedStatusLabel(status: string, isKn: boolean): string {
  switch (String(status || '').toUpperCase()) {
    case 'PENDING_ACCEPTANCE':
      return isKn
        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0C97\u0CC6\u0C97\u0CC6 \u0C95\u0CBE\u0CAF\u0CC1\u0CA4\u0CCD\u0CA4\u0CBF\u0CA6\u0CC6'
        : 'Waiting for Store';
    case 'ACCEPTED':
    case 'PREPARING':
      return isKn
        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0C95\u0CCA\u0C82\u0CA1\u0CBF\u0CA6\u0CC6 (UPI \u0CAA\u0CBE\u0CB5\u0CA4\u0CBF\u0CB8\u0CBF)'
        : 'Accepted (Pay UPI)';
    case 'READY_FOR_PICKUP':
      return isKn
        ? '\u0CAA\u0CCD\u0CAF\u0CBE\u0C95\u0CCD \u0CB8\u0CBF\u0CA6\u0CCD\u0CA7\u0CB5\u0CBE\u0C97\u0CBF\u0CA6\u0CC6'
        : 'Ready at Counter';
    case 'OUT_FOR_DELIVERY':
      return isKn
        ? '\u0CA6\u0CBE\u0CB0\u0CBF\u0CAF\u0CB2\u0CCD\u0CB2\u0CBF\u0CA6\u0CC6'
        : 'Out for Delivery';
    case 'NO_SHOW_DISPUTED':
      return isKn ? 'ವಿತರಣೆ ವಿವಾದ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ' : 'No-Show / Disputed';
    case 'DELIVERED':
      return isKn ? 'ತಲುಪಿಸಲಾಗಿದೆ · ದೃಢೀಕರಿಸಿ' : 'Delivered · confirm receipt';
    case 'COMPLETED':
      return isKn ? 'ಪೂರ್ಣಗೊಂಡಿದೆ' : 'Completed';
    case 'AUTO_CANCELLED':
      return isKn
        ? '\u0CB8\u0CAE\u0CAF \u0CAE\u0CC0\u0CB0\u0CBF \u0CB0\u0CA6\u0CCD\u0CA6\u0CBE\u0C97\u0CBF\u0CA6\u0CC6'
        : 'Auto-Cancelled';
    case 'CANCELLED':
      return isKn ? 'ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ' : 'Cancelled';
    case 'REJECTED':
      return isKn
        ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0CA4\u0CBF\u0CB0\u0CB8\u0CCD\u0C95\u0CB0\u0CBF\u0CB8\u0CBF\u0CA6\u0CC6'
        : 'Rejected';
    case 'EXPIRED':
      return isKn ? 'ಅವಧಿ ಮುಗಿದಿದೆ' : 'Expired';
    default:
      return status;
  }
}

function getOrderBandClass(tone: StatusTone): string {
  switch (tone) {
    case 'success':
      return 'border-success/20 bg-success-surface text-success';
    case 'danger':
      return 'border-danger/20 bg-danger-surface text-danger';
    case 'accent':
      return 'border-accent/25 bg-accent-surface text-accent-ink';
    case 'info':
    case 'brand':
      return 'border-brand/15 bg-info-surface text-brand dark:border-info/25 dark:text-info';
    default:
      return 'border-line bg-surface-subtle text-ink-secondary';
  }
}

function getStatusPillMeta(status: string, isKn: boolean): {
  label: string;
  tone: StatusTone;
  dotClass: string;
} {
  const normalized = String(status || '').toUpperCase();
  switch (normalized) {
    case 'OUT_FOR_DELIVERY':
      return {
        label: isKn ? 'ದಾರಿಯಲ್ಲಿದೆ' : 'On the way',
        tone: 'info',
        dotClass: 'bg-info',
      };
    case 'READY_FOR_PICKUP':
      return {
        label: isKn ? 'ಪಿಕಪ್‌ಗೆ ಸಿದ್ಧ' : 'Ready for pickup',
        tone: 'success',
        dotClass: 'bg-success',
      };
    case 'PREPARING':
      return {
        label: isKn ? 'ಪ್ಯಾಕ್ ಆಗಿದೆ' : 'Packed',
        tone: 'brand',
        dotClass: 'bg-brand dark:bg-info',
      };
    case 'ACCEPTED':
      return {
        label: isKn ? 'ಒಪ್ಪಿಕೊಳ್ಳಲಾಗಿದೆ' : 'Accepted',
        tone: 'brand',
        dotClass: 'bg-brand dark:bg-info',
      };
    case 'PENDING_ACCEPTANCE':
      return {
        label: isKn ? 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ' : 'Pending',
        tone: 'accent',
        dotClass: 'bg-accent',
      };
    case 'DELIVERED':
      return {
        label: isKn ? 'ತಲುಪಿಸಲಾಗಿದೆ' : 'Delivered',
        tone: 'success',
        dotClass: 'bg-success',
      };
    case 'COMPLETED':
      return {
        label: isKn ? 'ಪೂರ್ಣಗೊಂಡಿದೆ' : 'Completed',
        tone: 'success',
        dotClass: 'bg-success',
      };
    case 'NO_SHOW_DISPUTED':
      return {
        label: isKn ? 'ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ' : 'Disputed',
        tone: 'accent',
        dotClass: 'bg-accent',
      };
    case 'AUTO_CANCELLED':
      return {
        label: isKn ? 'ಸಮಯ ಮೀರಿ ರದ್ದು' : 'Auto-Cancelled',
        tone: 'accent',
        dotClass: 'bg-accent',
      };
    case 'CANCELLED':
    case 'REJECTED':
    case 'EXPIRED':
      return {
        label: getLocalizedStatusLabel(normalized, isKn),
        tone: 'danger',
        dotClass: 'bg-danger',
      };
    default:
      return {
        label: getLocalizedStatusLabel(normalized, isKn),
        tone: 'neutral',
        dotClass: 'bg-muted',
      };
  }
}

function getOrderHeadlineMeta(
  ord: OrderRecord,
  timezone: string | undefined,
  nowMs: number,
  locale: 'en' | 'kn'
): { eyebrow: string; headline: string; subline?: string } {
  const isKn = locale === 'kn';
  const isPickup = ord.fulfillmentMode === 'SELF_PICKUP';

  if (ACTIVE_ETA_STATUSES.has(ord.status) && !TERMINAL_PAYMENT_HIDE_STATUSES.has(ord.status)) {
    const resolvedTz =
      (typeof ord.cityTimezone === 'string' && ord.cityTimezone.trim()) ||
      (typeof timezone === 'string' && timezone.trim()) ||
      DEFAULT_CITY_TIMEZONE;

    const fallbackEstimate =
      typeof ord.etaMinMinutes === 'number' &&
      typeof ord.etaMaxMinutes === 'number' &&
      (ord.estimatedReadyAt || ord.estimatedDeliveryAt)
        ? null
        : estimateOrderEta({
            fulfillmentType: ord.fulfillmentMode,
            addressCoords: extractValidCoords(ord.deliveryLocation),
            prepMinutes: ord.pickupPrepMinutes,
            itemCount: countOrderItems(ord.items),
            acceptedAt: ord.acceptedAt || ord.createdAt,
          });

    const etaMin =
      typeof ord.etaMinMinutes === 'number'
        ? ord.etaMinMinutes
        : (fallbackEstimate?.etaMinMinutes ?? (isPickup ? 15 : 25));
    const etaMax =
      typeof ord.etaMaxMinutes === 'number'
        ? ord.etaMaxMinutes
        : (fallbackEstimate?.etaMaxMinutes ?? etaMin + (isPickup ? 5 : 10));

    const readyIso = ord.estimatedReadyAt || fallbackEstimate?.estimatedReadyAtIso;
    const deliveryIso = ord.estimatedDeliveryAt || fallbackEstimate?.estimatedDeliveryAtIso;
    const hasLiveClock = Number.isFinite(nowMs) && nowMs > 0;

    if (isPickup) {
      const readyMs = readyIso ? Date.parse(readyIso) : NaN;
      const clock = Number.isFinite(readyMs) ? formatEtaClock(readyMs, resolvedTz, locale) : '';
      if (ord.status === 'READY_FOR_PICKUP') {
        return {
          eyebrow: isKn ? 'ಸ್ಥಿತಿ' : 'Status',
          headline: isKn ? 'ಕೌಂಟರ್‌ನಲ್ಲಿ ಸಿದ್ಧವಾಗಿದೆ' : 'Ready at counter',
          subline: clock ? (isKn ? `ಅಂದಾಜು ${clock}` : `Est. ${clock}`) : undefined,
        };
      }
      const minsLeft =
        hasLiveClock && Number.isFinite(readyMs)
          ? Math.ceil((readyMs - nowMs) / 60_000)
          : etaMin;
      return {
        eyebrow: isKn ? 'ಪಿಕಪ್‌ಗೆ ಸಿದ್ಧವಾಗುವ ಸಮಯ' : 'Ready for pickup in',
        headline:
          minsLeft <= 2
            ? (isKn ? 'ಶೀಘ್ರದಲ್ಲೇ ಸಿದ್ಧ' : 'Ready shortly')
            : (isKn ? `${minsLeft} ನಿಮಿಷ` : `${minsLeft} min`),
        subline: clock ? (isKn ? `ಅಂದಾಜು ${clock}` : `Est. by ${clock}`) : undefined,
      };
    }

    const deliveryEndMs = deliveryIso ? Date.parse(deliveryIso) : NaN;
    const spanMins = Math.max(5, etaMax - etaMin);
    const deliveryStartMs = Number.isFinite(deliveryEndMs)
      ? deliveryEndMs - spanMins * 60_000
      : NaN;
    const startClock = Number.isFinite(deliveryStartMs)
      ? formatEtaClock(deliveryStartMs, resolvedTz, locale)
      : '';
    const endClock = Number.isFinite(deliveryEndMs)
      ? formatEtaClock(deliveryEndMs, resolvedTz, locale)
      : '';

    let headline: string;
    if (hasLiveClock && Number.isFinite(deliveryEndMs) && Number.isFinite(deliveryStartMs)) {
      const minLeft = Math.ceil((deliveryStartMs - nowMs) / 60_000);
      const maxLeft = Math.ceil((deliveryEndMs - nowMs) / 60_000);
      if (maxLeft <= 2) headline = isKn ? 'ಶೀಘ್ರದಲ್ಲೇ ತಲುಪುತ್ತದೆ' : 'Arriving soon';
      else if (minLeft <= 1) headline = isKn ? `1–${Math.max(2, maxLeft)} ನಿಮಿಷ` : `1–${Math.max(2, maxLeft)} min`;
      else headline = isKn ? `${minLeft}–${Math.max(minLeft + 5, maxLeft)} ನಿಮಿಷ` : `${minLeft}–${Math.max(minLeft + 5, maxLeft)} min`;
    } else {
      headline = isKn ? `${etaMin}–${etaMax} ನಿಮಿಷ` : `${etaMin}–${etaMax} min`;
    }

    return {
      eyebrow: isKn ? 'ತಲುಪುವ ಸಮಯ' : 'Arriving in',
      headline,
      subline:
        startClock && endClock
          ? `${startClock} – ${endClock}`
          : undefined,
    };
  }

  return {
    eyebrow: isKn ? 'ಸ್ಥಿತಿ' : 'Status',
    headline: getLocalizedStatusLabel(ord.status, isKn),
    subline: ord.createdAt
      ? new Date(ord.createdAt).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN', {
          day: 'numeric',
          month: 'short',
        })
      : undefined,
  };
}

export default function CustomerOrdersPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const tPay = useTranslations('ordersPayment');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready } = useAuthSession();
  const { getCityRule } = usePublicConfig();
  const { cart, addItem, clearActiveCart } = useCart();
  const placedOrderId = searchParams.get('placed') === '1' ? searchParams.get('orderId') : null;

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeFilter, setActiveFilter] = useState<OrderQuickFilter>('active');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'cancelled'>('all');
  const [fulfillmentFilter, setFulfillmentFilter] = useState<'all' | 'delivery' | 'pickup'>('all');
  const [draftStatusFilter, setDraftStatusFilter] = useState<'all' | 'completed' | 'cancelled'>('all');
  const [draftFulfillmentFilter, setDraftFulfillmentFilter] = useState<'all' | 'delivery' | 'pickup'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [dismissedOrderId, setDismissedOrderId] = useState<string | null>(null);
  const placedToastDismissed = Boolean(placedOrderId && dismissedOrderId === placedOrderId);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<OrderRecord | null>(null);
  const [detailsOrderTarget, setDetailsOrderTarget] = useState<OrderRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [nudgeBusyOrderId, setNudgeBusyOrderId] = useState<string | null>(null);
  const [nudgeRetryAt, setNudgeRetryAt] = useState<Record<string, number>>({});
  const [clockNow, setClockNow] = useState(0);
  const [etaNowMs, setEtaNowMs] = useState(0);
  const [confirmingReceiptId, setConfirmingReceiptId] = useState<string | null>(null);
  const [cancelRequestOrderId, setCancelRequestOrderId] = useState<string | null>(null);
  const [cancelRequestReason, setCancelRequestReason] = useState('');
  const [confirmCancellationRequestOrder, setConfirmCancellationRequestOrder] =
    useState<OrderRecord | null>(null);
  const [requestingCancellation, setRequestingCancellation] = useState(false);
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [reorderConflictOrder, setReorderConflictOrder] = useState<OrderRecord | null>(null);
  const [reorderNotice, setReorderNotice] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [ticketsByOrderId, setTicketsByOrderId] = useState<Record<string, SupportTicket>>({});
  const [concernOrder, setConcernOrder] = useState<OrderRecord | null>(null);
  const [ratingDraftStars, setRatingDraftStars] = useState<Record<string, number>>({});
  const [ratingDraftComments, setRatingDraftComments] = useState<Record<string, string>>({});
  const [submittingRatingId, setSubmittingRatingId] = useState<string | null>(null);
  const [dismissedRatingIds, setDismissedRatingIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('hd_dismissed_ratings_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const dismissRatingNudge = (orderId: string) => {
    setDismissedRatingIds((prev) => {
      if (prev.includes(orderId)) return prev;
      const next = [...prev, orderId].slice(-100);
      try {
        window.localStorage.setItem('hd_dismissed_ratings_v1', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [methodInputs, setMethodInputs] = useState<Record<string, OrderPaymentMethod>>({});
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);

  const hasActiveEtaOrders = useMemo(
    () => orders.some((o) => ACTIVE_ETA_STATUSES.has(o.status)),
    [orders]
  );

  useEffect(() => {
    if (!hasActiveEtaOrders) return;
    queueMicrotask(() => setEtaNowMs(Date.now()));
    const timer = window.setInterval(() => setEtaNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasActiveEtaOrders]);

  useEffect(() => {
    if (!placedOrderId) return;
    const timer = window.setTimeout(() => setDismissedOrderId(placedOrderId), 10_000);
    return () => window.clearTimeout(timer);
  }, [placedOrderId]);

  useEffect(() => {
    if (Object.keys(nudgeRetryAt).length === 0) return;
    queueMicrotask(() => setClockNow(Date.now()));
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [nudgeRetryAt]);

  const loadOrdersPage = useCallback(async (cursor?: string | null) => {
    const qs = cursor ? `?limit=20&cursor=${encodeURIComponent(cursor)}` : '?limit=20';
    const response = await apiFetch(`/api/v1/customer/orders${qs}`);
    const result = (await response.json()) as {
      orders?: OrderRecord[];
      nextCursor?: string | null;
      hasMore?: boolean;
      error?: string;
    };
    if (!response.ok) throw new Error(result.error || 'Could not load your orders.');
    return {
      orders: result.orders || [],
      nextCursor: result.nextCursor || null,
      hasMore: Boolean(result.hasMore),
    };
  }, []);

  const handleConfirmCancelOrder = async () => {
    if (!cancelOrderTarget) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: cancelOrderTarget.id, action: 'CANCEL' }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not cancel order.');
      setOrders((prev) =>
        prev.map((o) =>
          o.id === cancelOrderTarget.id
            ? {
                ...o,
                status: 'CANCELLED',
                paymentStatus: 'AUTO_CANCELLED',
                cancellationCode: 'CUSTOMER_CANCELLED',
                isLockedForCancel: true,
                isLockedForEdit: true,
              }
            : o
        )
      );
      setCancelOrderTarget(null);
    } catch (cancelErr) {
      setError(cancelErr instanceof Error ? cancelErr.message : 'Could not cancel order.');
    } finally {
      setCancelling(false);
    }
  };

  const handleRequestCancellation = async (order: OrderRecord) => {
    setRequestingCancellation(true);
    setError(null);
    try {
      const response = await apiFetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          action: 'REQUEST_CANCELLATION',
          cancellationReason: cancelRequestReason.trim(),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not request cancellation.');
      setOrders((previous) =>
        previous.map((entry) =>
          entry.id === order.id
            ? {
                ...entry,
                cancellationRequested: true,
                cancellationRequestReason: cancelRequestReason.trim(),
                cancellationRequestedAt: new Date().toISOString(),
                cancellationDeclined: false,
              }
            : entry
        )
      );
      setCancelRequestOrderId(null);
      setCancelRequestReason('');
      setConfirmCancellationRequestOrder(null);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not request cancellation.'
      );
    } finally {
      setRequestingCancellation(false);
    }
  };

  const handleNudgeSeller = async (order: OrderRecord) => {
    setNudgeBusyOrderId(order.id);
    try {
      const response = await apiFetch('/api/v1/orders/nudge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        nudgedAt?: string;
        retryAfterAt?: string;
      };
      if (result.retryAfterAt) {
        setNudgeRetryAt((previous) => ({
          ...previous,
          [order.id]: Date.parse(result.retryAfterAt!),
        }));
      }
      if (!response.ok) {
        if (response.status !== 429) throw new Error(result.error || 'Could not nudge the store.');
        return;
      }
      if (result.nudgedAt) {
        setNudgeRetryAt((previous) => ({
          ...previous,
          [order.id]: Date.parse(result.nudgedAt!) + 5 * 60_000,
        }));
      }
    } catch (nudgeError) {
      setError(nudgeError instanceof Error ? nudgeError.message : 'Could not nudge the store.');
    } finally {
      setNudgeBusyOrderId(null);
    }
  };

  const handleConfirmReceived = async (order: OrderRecord) => {
    setConfirmingReceiptId(order.id);
    setError(null);
    try {
      const response = await apiFetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, action: 'CONFIRM_RECEIVED' }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not confirm receipt.');
      setOrders((previous) =>
        previous.map((entry) =>
          entry.id === order.id
            ? {
                ...entry,
                status: 'COMPLETED',
                receivedAt: new Date().toISOString(),
                completedAt: new Date().toISOString(),
              }
            : entry
        )
      );
    } catch (receiptError) {
      setError(receiptError instanceof Error ? receiptError.message : 'Could not confirm receipt.');
    } finally {
      setConfirmingReceiptId(null);
    }
  };

  const handleSubmitRating = async (order: OrderRecord) => {
    const stars = ratingDraftStars[order.id] || 0;
    if (stars < 1 || stars > 5) return;
    setSubmittingRatingId(order.id);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/orders/rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          stars,
          comment: (ratingDraftComments[order.id] || '').trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; rating?: OrderRating };
      if (!res.ok || !data.rating) {
        throw new Error(data.error || (isKn ? 'ರೇಟಿಂಗ್ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not save rating.'));
      }
      setOrders((prev) =>
        prev.map((entry) => (entry.id === order.id ? { ...entry, rating: data.rating } : entry))
      );
    } catch (rateErr) {
      setError(rateErr instanceof Error ? rateErr.message : 'Could not save rating.');
    } finally {
      setSubmittingRatingId(null);
    }
  };

  const handleMarkPaid = async (ord: OrderRecord) => {
    const rawUtr = (utrInputs[ord.id] || '').trim();
    if (rawUtr && !isValidUtrLast4(rawUtr)) {
      setError(tPay('INVALID_UTR'));
      return;
    }
    const chosenMethod: OrderPaymentMethod =
      ord.fulfillmentMode === 'SELF_PICKUP' && ord.allowCashOnPickup === true
        ? methodInputs[ord.id] || ord.paymentMethod || 'UPI'
        : 'UPI';
    setMarkingPaidId(ord.id);
    setError(null);
    try {
      const response = await apiFetch('/api/v1/orders/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: ord.id,
          action: 'MARK_PAID',
          paymentVerification: 'MARKED_PAID',
          paymentMethod: chosenMethod,
          ...(rawUtr && chosenMethod !== 'CASH' ? { utrLast4: rawUtr } : {}),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };
      if (!response.ok) {
        const errCode = result.code || result.error || '';
        throw new Error(
          errCode === 'INVALID_UTR'
            ? tPay('INVALID_UTR')
            : result.error || 'Could not update payment status.'
        );
      }
      setOrders((prev) =>
        prev.map((entry) =>
          entry.id === ord.id
            ? {
                ...entry,
                paymentVerification: 'MARKED_PAID',
                paymentMethod: chosenMethod,
                ...(rawUtr && chosenMethod !== 'CASH' ? { utrLast4: rawUtr } : {}),
                paymentMarkedAt: new Date().toISOString(),
              }
            : entry
        )
      );
    } catch (payError) {
      setError(payError instanceof Error ? payError.message : 'Could not mark payment.');
    } finally {
      setMarkingPaidId(null);
    }
  };

  const renderNudgeButton = (order: OrderRecord) => {
    const retryAt = nudgeRetryAt[order.id] || 0;
    const secondsLeft = retryAt > 0 && clockNow > 0 ? Math.max(0, Math.ceil((retryAt - clockNow) / 1000)) : 0;
    const cooldownLabel = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
    return (
      <button
        type="button"
        disabled={nudgeBusyOrderId === order.id || secondsLeft > 0}
        onClick={() => void handleNudgeSeller(order)}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {nudgeBusyOrderId === order.id
          ? (isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Sending...')
          : secondsLeft > 0
            ? `${isKn ? 'ವಿನಂತಿಸಲಾಗಿದೆ' : 'Nudged'} · ${isKn ? 'ಮತ್ತೆ' : 'Retry in'} ${cooldownLabel}`
            : (isKn ? 'ಅಂಗಡಿಗೆ ನೆನಪಿಸಿ' : 'Nudge Seller')}
      </button>
    );
  };

  const applyReorderItems = (ord: OrderRecord, replaceExisting: boolean) => {
    if (replaceExisting) {
      clearActiveCart();
    }
    const items = ord.items || [];
    for (const item of items) {
      addItem({
        storeItemId: item.storeItemId,
        masterItemId: item.masterItemId || item.storeItemId,
        storeId: ord.storeId,
        storeName: ord.storeName,
        cityId: ord.cityId || '',
        name: item.name,
        unit: item.unit,
        imageUrl: item.imageUrl || '',
        mrp: item.mrp || item.unitPrice,
        sellingPrice: item.unitPrice,
        ...(item.isCombo ? { isCombo: true } : {}),
        ...(item.bundleId ? { bundleId: item.bundleId } : {}),
        ...(item.bundleConstituents ? { bundleConstituents: item.bundleConstituents } : {}),
      });
    }
    setReorderNotice({
      tone: 'success',
      text: isKn
        ? 'ವಸ್ತುಗಳನ್ನು ಬುಟ್ಟಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.'
        : 'Items added to your cart.',
    });
    router.push(`/${locale}/cart`);
  };

  const handleReorder = async (ord: OrderRecord) => {
    if (!ord.items || ord.items.length === 0) return;
    setReorderNotice(null);
    setReorderingId(ord.id);
    try {
      const res = await fetch(`/api/v1/stores/${encodeURIComponent(ord.storeId)}?metaOnly=1`);
      if (!res.ok) {
        setReorderNotice({
          tone: 'error',
          text: isKn ? 'ಅಂಗಡಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not check store status right now.',
        });
        return;
      }
      const data = (await res.json()) as { store?: { isOpen?: boolean; isApproved?: boolean; isPausedForDues?: boolean } | null };
      if (!data.store || data.store.isApproved === false || data.store.isPausedForDues || data.store.isOpen === false) {
        setReorderNotice({
          tone: 'error',
          text: isKn
            ? 'ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ ಅಥವಾ ಆರ್ಡರ್‌ಗಳಿಗೆ ಲಭ್ಯವಿಲ್ಲ.'
            : 'This store is currently closed or unavailable for reordering.',
        });
        return;
      }

      if (cart && cart.items.length > 0 && cart.storeId !== ord.storeId) {
        setReorderConflictOrder(ord);
        return;
      }
      applyReorderItems(ord, false);
    } catch {
      setReorderNotice({
        tone: 'error',
        text: isKn ? 'ಮರು-ಆರ್ಡರ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Unable to reorder right now. Please try again.',
      });
    } finally {
      setReorderingId(null);
    }
  };

  const pendingPayOrder = orders.find(
    (o) =>
      o.status === 'ACCEPTED' &&
      o.paymentVerification !== 'VERIFIED' &&
      Boolean(o.storeUpiId)
  );
  const hasActiveOrders = useMemo(
    () => orders.some((o) => ACTIVE_STATUSES.has(o.status)),
    [orders]
  );

  const filterCounts = useMemo(() => {
    let active = 0;
    let pickup = 0;
    let delivery = 0;
    let cancelled = 0;
    let completed = 0;
    for (const o of orders) {
      if (ACTIVE_STATUSES.has(o.status)) active++;
      if (o.fulfillmentMode === 'SELF_PICKUP') pickup++;
      else delivery++;
      if (isCancelledStatus(o.status)) cancelled++;
      if (o.status === 'DELIVERED' || o.status === 'COMPLETED') completed++;
    }
    return {
      all: orders.length,
      active,
      pickup,
      delivery,
      cancelled,
      completed,
    };
  }, [orders]);

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) + (fulfillmentFilter !== 'all' ? 1 : 0);

  const filteredOrders = useMemo(() => {
    const sortNewestFirst = (list: OrderRecord[]) => [...list].sort(compareOrdersNewestFirst);
    let base =
      activeFilter === 'active'
        ? orders.filter((o) => ACTIVE_STATUSES.has(o.status))
        : orders.filter((o) => !ACTIVE_STATUSES.has(o.status));

    if (activeFilter !== 'active') {
      if (statusFilter === 'completed') {
        base = base.filter((o) => o.status === 'DELIVERED' || o.status === 'COMPLETED');
      } else if (statusFilter === 'cancelled') {
        base = base.filter((o) => isCancelledStatus(o.status));
      }
    }

    if (fulfillmentFilter === 'pickup') {
      base = base.filter((o) => o.fulfillmentMode === 'SELF_PICKUP');
    } else if (fulfillmentFilter === 'delivery') {
      base = base.filter((o) => o.fulfillmentMode !== 'SELF_PICKUP');
    }

    return sortNewestFirst(base);
  }, [orders, activeFilter, statusFilter, fulfillmentFilter]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace(createSignInHref(locale, `/${locale}/orders`));
      return;
    }

    let active = true;
    const initLoad = async () => {
      try {
        const [page, ticketRes] = await Promise.all([
          loadOrdersPage(null),
          apiFetch('/api/v1/tickets?portal=customer&limit=50').catch(() => null),
        ]);
        if (active) {
          setOrders(page.orders);
          setNextCursor(page.nextCursor);
          setHasMore(page.hasMore);
          if (
            page.orders.length > 0 &&
            !page.orders.some((o) => ACTIVE_STATUSES.has(o.status))
          ) {
            setActiveFilter('all');
          }
          if (ticketRes && ticketRes.ok) {
            const ticketData = (await ticketRes.json().catch(() => ({}))) as {
              tickets?: SupportTicket[];
            };
            const map: Record<string, SupportTicket> = {};
            for (const ticket of ticketData.tickets || []) {
              const existing = map[ticket.orderId];
              if (
                !existing ||
                ((existing.status === 'RESOLVED' || existing.status === 'CLOSED') &&
                  ticket.status !== 'RESOLVED' &&
                  ticket.status !== 'CLOSED')
              ) {
                map[ticket.orderId] = ticket;
              }
            }
            setTicketsByOrderId(map);
          }
        }
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load your orders.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void initLoad();

    return () => {
      active = false;
    };
  }, [locale, ready, router, user, loadOrdersPage]);

  // Poll page 1 only while visible AND active orders are in flight (saves Firestore reads)
  useEffect(() => {
    if (!ready || !user || !hasActiveOrders) return;
    let active = true;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const page = await loadOrdersPage(null);
        if (!active) return;
        setOrders((prev) => {
          const refreshedIds = new Set(page.orders.map((o) => o.id));
          const older = prev.filter((o) => !refreshedIds.has(o.id));
          return [...page.orders, ...older];
        });
      } catch {
        // silent background refresh failure
      }
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [ready, user, hasActiveOrders, loadOrdersPage]);

  const handleLoadMoreOrders = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await loadOrdersPage(nextCursor);
      setOrders((prev) => {
        const seen = new Set(prev.map((o) => o.id));
        const appended = page.orders.filter((o) => !seen.has(o.id));
        return [...prev, ...appended];
      });
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (loadErr: unknown) {
      setError(loadErr instanceof Error ? loadErr.message : 'Could not load older orders.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <StickyContainer
      hasBottomBar={false}
      className="bg-canvas min-h-screen pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-20"
    >
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-2 px-3.5 sm:px-4">
          <SmartBackButton
            fallbackHref={`/${locale}`}
            label={isKn ? 'ಹಿಂದಕ್ಕೆ' : 'Back'}
          />
          <Link href={`/${locale}`} className="flex items-center gap-1.5">
            <HyloDirectLogo className="h-6 w-6 shrink-0" />
            <span className="text-sm font-bold tracking-tight text-brand dark:text-info">
              Hylo<span className="text-accent">Direct</span>
            </span>
          </Link>
        </div>
      </header>

      {pendingPayOrder && (
        <StickyBar position="top" maxWidthClass="max-w-4xl" ariaLabel="Pending UPI Payment">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-brand dark:text-info">
              <ShieldCheck className="h-4 w-4 shrink-0 text-success" />
              <span className="truncate">
                {isKn
                  ? `ಪಾವತಿ ಬಾಕಿ: ${formatInr(pendingPayOrder.grandTotal)} · UPI`
                  : `Store accepted! Pay ${formatInr(pendingPayOrder.grandTotal)} via UPI`}
              </span>
            </div>
            <CopyChip
              value={pendingPayOrder.storeUpiId || ''}
              locale={isKn ? 'kn' : 'en'}
              label={isKn ? 'UPI ನಕಲಿಸಿ' : 'Copy UPI'}
              className="min-h-11"
            />
            <a
              href={`#order-${pendingPayOrder.id}`}
              className="inline-flex min-h-11 items-center rounded-xl bg-success px-3 py-1.5 text-xs font-bold text-white"
            >
              {isKn ? 'ಈಗ ಪಾವತಿಸಿ' : 'Pay Now'}
            </a>
          </div>
        </StickyBar>
      )}

      <main className="mx-auto max-w-4xl space-y-3.5 p-3.5 sm:p-6">
        {error && <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        {reorderNotice && (
          <p
            role={reorderNotice.tone === 'error' ? 'alert' : 'status'}
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
              reorderNotice.tone === 'error'
                ? 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                : 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            {reorderNotice.text}
          </p>
        )}
        {placedOrderId && !placedToastDismissed && (
          <section
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 shadow-xs sm:p-4"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    {isKn ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗಿದೆ!' : 'Order placed successfully'}
                  </h2>
                  <p className="mt-0.5 text-xs text-emerald-900/85">
                    {isKn
                      ? 'ಅಂಗಡಿಯ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯಿರಿ. ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ UPI ಪಾವತಿಸಿ.'
                      : 'Your store is confirming availability. Pay by UPI only after it accepts.'}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(placedOrderId).catch(() => {});
                        setCopiedRef(true);
                        window.setTimeout(() => setCopiedRef(false), 1800);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/45"
                    >
                      {copiedRef ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                      <span className="font-mono">
                        {copiedRef
                          ? isKn ? 'ನಕಲಿಸಲಾಗಿದೆ' : 'Copied'
                          : `#${(() => {
                              const match = orders.find((o) => o.id === placedOrderId);
                              return match ? getOrderDisplayNumber(match) : placedOrderId.slice(-4).toUpperCase();
                            })()}`}
                      </span>
                    </button>
                    <Link
                      href={`/${locale}`}
                      className="inline-flex min-h-[36px] items-center rounded-xl bg-brand px-3.5 text-xs font-bold text-accent hover:bg-brand-hover"
                    >
                      {isKn ? 'ಖರೀದಿ ಮುಂದುವರಿಸಿ' : 'Continue Shopping'}
                    </Link>
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={isKn ? 'ಸಂದೇಶ ಮುಚ್ಚಿ' : 'Dismiss order notice'}
                onClick={() => setDismissedOrderId(placedOrderId)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-emerald-800/70 hover:bg-emerald-100 hover:text-emerald-950"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}
        <div>
          <h1 className="text-xl font-bold text-brand dark:text-info">
            {isKn ? '\u0CA8\u0CA8\u0CCD\u0CA8 \u0C86\u0CB0\u0CCD\u0CA1\u0CB0\u0CCD\u200C\u0C97\u0CB3\u0CC1' : 'My Orders'}
          </h1>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
            <span>
              {isKn
                ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ UPI ಐಡಿ ಮತ್ತು ಲೈವ್ ಸ್ಥಿತಿ ಕಾಣಿಸುತ್ತದೆ'
                : 'Store UPI ID & live status appear after order acceptance'}
            </span>
          </p>
        </div>

        {loading ? (
          <HyloOrderSkeleton count={4} />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={Store}
            title={isKn ? 'ಇನ್ನೂ ಯಾವುದೇ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ' : 'No orders yet'}
            description={getHyloMessage('order', 'empty', locale)}
            ctaLabel={isKn ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Browse Stores'}
            onCta={() => router.push(`/${locale}/stores`)}
          />
        ) : (
          <div className="space-y-3.5">
            {/* Clean 2-tab underline switcher: Active | Past + compact Filter button */}
            <div className="flex items-stretch border-b border-line">
              <div
                role="tablist"
                aria-label={isKn ? 'ಆರ್ಡರ್ ಫಿಲ್ಟರ್‌ಗಳು' : 'Filter orders'}
                className="grid min-w-0 flex-1 grid-cols-2"
              >
                {(
                  [
                    { id: 'active', labelEn: 'Active', labelKn: 'ಸಕ್ರಿಯ', count: filterCounts.active },
                    { id: 'completed', labelEn: 'Past', labelKn: 'ಹಿಂದಿನವು', count: Math.max(0, orders.length - filterCounts.active) },
                  ] as const
                ).map((tab) => {
                  const selected =
                    tab.id === 'active'
                      ? activeFilter === 'active'
                      : activeFilter !== 'active';
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveFilter(tab.id)}
                      className={`relative inline-flex min-h-[44px] items-center justify-center gap-2 text-sm font-semibold leading-[1.5] transition ${
                        selected
                          ? 'text-brand dark:text-info'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <span>{isKn ? tab.labelKn : tab.labelEn}</span>
                      <StatusPill tone={selected ? 'brand' : 'neutral'} className="tabular-nums">
                        {tab.count}
                      </StatusPill>
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute right-4 bottom-0 left-4 h-0.5 rounded-full bg-brand dark:bg-accent"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label={isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ಫಿಲ್ಟರ್ ಮಾಡಿ' : 'Filter orders'}
                onClick={() => {
                  setDraftStatusFilter(statusFilter);
                  setDraftFulfillmentFilter(fulfillmentFilter);
                  setFilterSheetOpen(true);
                }}
                className={`relative flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition hover:bg-surface-subtle ${
                  activeFilterCount > 0 ? 'text-brand dark:text-info' : 'text-ink-secondary'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {activeFilterCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-brand dark:bg-accent"
                  />
                )}
              </button>
            </div>

            {activeFilterCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-subtle px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-secondary">
                  <StatusPill tone="brand" className="tabular-nums">
                    {isKn ? `${activeFilterCount} ಫಿಲ್ಟರ್` : `${activeFilterCount} active`}
                  </StatusPill>
                  {statusFilter !== 'all' && (
                    <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-ink border border-line">
                      {statusFilter === 'completed'
                        ? isKn
                          ? 'ಪೂರ್ಣಗೊಂಡವು'
                          : 'Completed'
                        : isKn
                          ? 'ರದ್ದಾದವು'
                          : 'Cancelled'}
                    </span>
                  )}
                  {fulfillmentFilter !== 'all' && (
                    <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-ink border border-line">
                      {fulfillmentFilter === 'pickup'
                        ? isKn
                          ? 'ಪಿಕಪ್'
                          : 'Pickup'
                        : isKn
                          ? 'ವಿತರಣೆ'
                          : 'Delivery'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setFulfillmentFilter('all');
                  }}
                  className="text-xs font-semibold text-brand hover:underline dark:text-info"
                >
                  {isKn ? 'ತೆರವುಗೊಳಿಸಿ' : 'Clear'}
                </button>
              </div>
            )}

            {filteredOrders.length === 0 ? (
              <EmptyState
                icon={Clock}
                title={
                  activeFilter === 'active'
                    ? isKn
                      ? 'ಪ್ರಸ್ತುತ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.'
                      : 'No active orders right now.'
                    : isKn
                      ? 'ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳಿಲ್ಲ.'
                      : 'No past orders yet.'
                }
                description={
                  activeFilter === 'active'
                    ? isKn
                      ? 'ಹಳೆಯ ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಿ ಅಥವಾ ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳನ್ನು ಅನ್ವೇಷಿಸಿ.'
                      : 'Check your past orders or browse local stores.'
                    : isKn
                      ? 'ನಿಮ್ಮ ಸಕ್ರಿಯ ಆರ್ಡರ್‌ಗಳು ಪೂರ್ಣಗೊಂಡಾಗ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.'
                      : 'Completed and cancelled orders will appear here.'
                }
                ctaLabel={
                  activeFilter === 'active'
                    ? isKn
                      ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ'
                      : 'Browse Stores'
                    : isKn
                      ? 'ಸಕ್ರಿಯ ಆರ್ಡರ್ ನೋಡಿ'
                      : 'View Active Orders'
                }
                onCta={() => {
                  if (activeFilter === 'active') router.push(`/${locale}/stores`);
                  else setActiveFilter('active');
                }}
              />
            ) : (
              filteredOrders.map((ord) => {
                const storeLabel = sanitizeCustomerDisplayLabel(
                  (isKn ? ord.storeName.kn : ord.storeName.en) || ord.storeName.en,
                  isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
                );
                const storePhone = ord.storePhone?.replace(/[^\d+]/g, '');
                const whatsappPhone = storePhone?.replace(/\D/g, '');
                const normalizedWhatsappPhone =
                  whatsappPhone && whatsappPhone.length === 10
                    ? `91${whatsappPhone}`
                    : whatsappPhone;
                const cancelled = isCancelledStatus(ord.status);
                const paymentCaptured = ord.paymentStatus === 'PAID_CONFIRMED';
                const isPickup = ord.fulfillmentMode === 'SELF_PICKUP';
                const progressSteps = isPickup
                  ? isKn
                    ? ['ಇಟ್ಟಿದೆ', 'ಒಪ್ಪಿದೆ', 'ತಯಾರಿದೆ', 'ಪಡೆಯಿರಿ']
                    : ['Placed', 'Accepted', 'Ready', 'Picked Up']
                  : isKn
                    ? ['ಇಟ್ಟಿದೆ', 'ಒಪ್ಪಿದೆ', 'ಹೊರಟಿದೆ', 'ತಲುಪಿದೆ']
                    : ['Placed', 'Accepted', 'Out for Delivery', 'Delivered'];
                const progressStep =
                  ord.status === 'PENDING_ACCEPTANCE'
                    ? 1
                    : ord.status === 'ACCEPTED' || ord.status === 'PREPARING'
                      ? 2
                      : ord.status === 'READY_FOR_PICKUP' || ord.status === 'OUT_FOR_DELIVERY'
                        ? 3
                        : progressSteps.length;
                const statusMeta = getStatusPillMeta(ord.status, isKn);
                const headlineMeta = getOrderHeadlineMeta(
                  ord,
                  getCityRule(ord.cityId)?.timezone,
                  etaNowMs,
                  locale
                );
                const progressPct = Math.min(
                  100,
                  Math.max(12, Math.round((progressStep / progressSteps.length) * 100))
                );
                const isActiveCard = ACTIVE_STATUSES.has(ord.status) && !cancelled;
                return (
                  <div
                    key={ord.id}
                    id={`order-${ord.id}`}
                    className="scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs"
                  >
                    {/* Compact Semantic Status Header Band over Pure White/Dark Body (CR-62C) */}
                    <div
                      className={`flex items-center justify-between gap-2 border-b px-3.5 py-2 sm:px-4 ${getOrderBandClass(statusMeta.tone)}`}
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold leading-[1.4]">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`}
                        />
                        <span className="truncate">{statusMeta.label}</span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap font-code-id text-xs font-semibold opacity-90 tabular-nums">
                        #{getOrderDisplayNumber(ord)} · {formatItemCount(ord.items.length, locale)}
                      </span>
                    </div>

                    {/* 100% Pure Crisp White/Dark Card Body */}
                    <div className="space-y-3 bg-surface p-3.5 sm:p-4">
                      {/* Answer-First Order Header + Thin Progress Bar */}
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="text-xs font-medium leading-[1.45] text-muted">
                              {headlineMeta.eyebrow}
                            </p>
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <p className="text-lg font-bold leading-[1.35] text-ink tabular-nums">
                                {headlineMeta.headline}
                              </p>
                              {headlineMeta.subline && (
                                <span className="text-xs font-medium leading-[1.45] text-ink-secondary tabular-nums">
                                  {headlineMeta.subline}
                                </span>
                              )}
                            </div>
                          </div>

                          <StatusPill tone={statusMeta.tone} className="shrink-0 leading-[1.45]">
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
                            />
                            <span>{isPickup ? (isKn ? 'ಪಿಕಪ್' : 'Pickup') : isKn ? 'ಡೆಲಿವರಿ' : 'Delivery'}</span>
                          </StatusPill>
                        </div>

                      {!cancelled && ord.status !== 'NO_SHOW_DISPUTED' && (
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                          role="progressbar"
                          aria-label={isKn ? 'ಆರ್ಡರ್ ಪ್ರಗತಿ' : 'Order progress'}
                          aria-valuemin={1}
                          aria-valuemax={progressSteps.length}
                          aria-valuenow={progressStep}
                        >
                          <div
                            className={`h-full rounded-full transition-all duration-300 ease-out ${
                              ord.status === 'DELIVERED' ||
                              ord.status === 'COMPLETED' ||
                              ord.status === 'READY_FOR_PICKUP'
                                ? 'bg-success'
                                : isActiveCard
                                  ? 'bg-brand dark:bg-info'
                                  : 'bg-line-strong'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <p
                          className={`font-store-display flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-bold tracking-[-0.005em] text-ink ${
                            isKn ? 'leading-[1.4]' : 'leading-[1.32]'
                          }`}
                        >
                          <Store className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                          <span className="truncate">{storeLabel}</span>
                          <BadgeCheck className="h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-label={isKn ? 'ಪರಿಶೀಲಿತ ಅಂಗಡಿ' : 'Verified store'} />
                        </p>
                        <span className="shrink-0 whitespace-nowrap text-base font-bold leading-[1.45] text-ink tabular-nums">
                          {formatInr(ord.grandTotal)}
                        </span>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <CopyChip
                          value={getOrderDisplayNumber(ord)}
                          locale={isKn ? 'kn' : 'en'}
                          label={`#${getOrderDisplayNumber(ord)}`}
                          className="!min-h-7 h-7 rounded-md border-line bg-surface-subtle px-2 font-code-id text-xs tabular-nums"
                        />
                        {ticketsByOrderId[ord.id] && (
                          <Link
                            href={`/${locale}/account/tickets`}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-brand/25 bg-info-surface px-1.5 py-0.5 text-xs font-bold leading-[1.45] text-brand hover:opacity-90 dark:border-info/35 dark:text-info"
                          >
                            <LifeBuoy className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{ticketsByOrderId[ord.id].ticketNo}</span>
                            <span>
                              ·{' '}
                              {ticketsByOrderId[ord.id].status === 'RESOLVED'
                                ? isKn ? 'ಪರಿಹರಿಸಲಾಗಿದೆ' : 'Resolved'
                                : ticketsByOrderId[ord.id].status === 'CLOSED'
                                  ? isKn ? 'ಮುಚ್ಚಲಾಗಿದೆ' : 'Closed'
                                  : ticketsByOrderId[ord.id].status === 'IN_PROGRESS'
                                    ? isKn ? 'ಪ್ರಗತಿಯಲ್ಲಿ' : 'In Progress'
                                    : isKn ? 'ತೆರೆದಿದೆ' : 'Open'}
                            </span>
                          </Link>
                        )}
                        <span className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold leading-[1.45] ${isPickup ? 'bg-success-surface text-success' : 'bg-info-surface text-brand dark:text-info'}`}>
                          {isPickup ? (isKn ? 'ಪಿಕಪ್' : 'Pickup') : isKn ? 'ಡೆಲಿವರಿ' : 'Delivery'}
                        </span>
                        {ord.couponCode && (
                          <span className="shrink-0 whitespace-nowrap rounded-md bg-success-surface px-1.5 py-0.5 text-xs font-semibold leading-[1.45] text-success tabular-nums">
                            <CodeText>{ord.couponCode}</CodeText>{' '}
                            {ord.deliveryDiscountAmount && !(ord.discountAmount)
                              ? isKn ? '· ಉಚಿತ' : '· Free'
                              : `· ${formatInr(-((ord.discountAmount || 0) + (ord.deliveryDiscountAmount || 0)))}`}
                          </span>
                        )}
                        {(ord.referralCreditUsed || 0) > 0 && (
                          <span className="shrink-0 whitespace-nowrap rounded-md bg-accent-surface px-1.5 py-0.5 text-xs font-semibold leading-[1.45] text-accent-ink tabular-nums">
                            {tPay('referralCreditApplied')} · {formatInr(-(ord.referralCreditUsed || 0))}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 1-Line Address / Pickup Row */}
                    {isPickup ? (
                      <p className="flex items-center gap-1.5 truncate text-xs font-medium leading-[1.45] text-ink-secondary">
                        <User className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">
                          {[isKn ? 'ಪಿಕಪ್' : 'Pickup', ord.customerName, ord.deliveryContactPhone || ord.customerPhone]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </p>
                    ) : ord.deliveryAddress ? (
                      <p className="flex items-center gap-1.5 truncate text-xs font-medium leading-[1.45] text-ink-secondary">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">
                          {ord.deliveryAddress}
                          {ord.pincode ? ` · ${ord.pincode}` : ''}
                        </span>
                      </p>
                    ) : null}

                    {/* Notice Strip for Disputed / Cancelled / Auto-Cancelled */}
                    {ord.status === 'NO_SHOW_DISPUTED' && (
                      <div className="space-y-1 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-950 dark:text-amber-200">
                        <p className="font-bold">
                          {isKn ? 'ಆರ್ಡರ್ ವಿವಾದ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ' : 'Order marked No-Show / Disputed'}
                        </p>
                        <p>
                          {ord.noShowType === 'PICKUP_NO_SHOW'
                            ? (isKn ? 'ಅಂಗಡಿಯ ವರದಿ: ಆರ್ಡರ್ ಅನ್ನು ಪಿಕಪ್ ಮಾಡಲಾಗಿಲ್ಲ.' : 'Store report: the order was not picked up.')
                            : (isKn ? 'ಅಂಗಡಿಯ ವರದಿ: ವಿತರಣೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲಾಗಲಿಲ್ಲ.' : 'Store report: delivery could not be completed.')}
                        </p>
                      </div>
                    )}

                    {cancelled ? (() => {
                      const reasonText = getCancellationReasonText(ord, isKn);
                      return (
                        <div
                          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                            ord.status === 'AUTO_CANCELLED'
                              ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/85 dark:bg-amber-950/55 text-amber-950 dark:text-amber-200'
                              : 'border-rose-200 dark:border-rose-800/60 bg-rose-50/75 dark:bg-rose-950/55 text-rose-900 dark:text-rose-200'
                          }`}
                        >
                          <Ban className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${ord.status === 'AUTO_CANCELLED' ? 'text-amber-700 dark:text-amber-300' : 'text-rose-600'}`} />
                          <span>
                            {reasonText
                              ? isKn
                                ? `${reasonText} · ಯಾವುದೇ ಪಾವತಿ ಕಡಿತವಾಗಿಲ್ಲ`
                                : `${reasonText} · No payment charged`
                              : isKn
                                ? 'ಆರ್ಡರ್ ರದ್ದುಗೊಂಡಿದೆ · ಯಾವುದೇ ಪಾವತಿ ಕಡಿತವಾಗಿಲ್ಲ'
                                : 'Order cancelled · No payment charged'}
                          </span>
                        </div>
                      );
                    })() : (
                      <>
                        {ord.status === 'PENDING_ACCEPTANCE' && (
                          <div className="space-y-2">
                            <p className="flex items-center gap-1.5 rounded-xl bg-accent-surface px-3 py-2 text-xs text-brand dark:text-info">
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {isKn ? (
                                  <>
                                    {'\u0C85\u0C82\u0C97\u0CA1\u0CBF\u0CAF\u0CB5\u0CB0\u0CC1 \u0CAA\u0CB0\u0CBF\u0CB6\u0CC0\u0CB2\u0CBF\u0CB8\u0CC1\u0CA4\u0CCD\u0CA4\u0CBF\u0CA6\u0CCD\u0CA6\u0CBE\u0CB0\u0CC6 ('}
                                    <strong>
                                      {new Date(ord.acceptDeadlineAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </strong>
                                    {' \u0C92\u0CB3\u0C97\u0CC6 \u0C92\u0CAA\u0CCD\u0CAA\u0CA6\u0CBF\u0CA6\u0CCD\u0CA6\u0CB0\u0CC6 \u0CA4\u0CBE\u0CA8\u0CBE\u0C97\u0CBF\u0CAF\u0CC7 \u0CB0\u0CA6\u0CCD\u0CA6\u0CBE\u0C97\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6).'}
                                  </>
                                ) : (
                                  <>
                                    Waiting for store acceptance (auto-cancels if unaccepted by{' '}
                                    <strong>
                                      {new Date(ord.acceptDeadlineAt).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </strong>
                                    ).
                                  </>
                                )}
                              </span>
                            </p>
                            <div className="flex min-w-0 items-center gap-2 pt-0.5">
                              {!ord.isLockedForCancel && (
                                <button
                                  type="button"
                                  onClick={() => setCancelOrderTarget(ord)}
                                  className="min-h-[40px] flex-1 whitespace-nowrap rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                                >
                                  {isKn ? 'ಆರ್ಡರ್ ರದ್ದುಮಾಡಿ' : 'Cancel Order'}
                                </button>
                              )}
                              <div className="flex-1 whitespace-nowrap">{renderNudgeButton(ord)}</div>
                            </div>
                          </div>
                        )}

                        {Array.isArray(ord.substitutions) && ord.substitutions.length > 0 && (
                          <OrderSubstituteBanner
                            order={ord}
                            onOrderUpdated={(orderId, patch) => {
                              setOrders((prev) =>
                                prev.map((row) =>
                                  row.id === orderId
                                    ? {
                                        ...row,
                                        items: patch.items,
                                        substitutions: patch.substitutions,
                                        itemsSubtotal: patch.itemsSubtotal,
                                        grandTotal: patch.grandTotal,
                                      }
                                    : row
                                )
                              );
                            }}
                          />
                        )}

                        {(() => {
                          const canShowPaymentActionBox =
                            ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(
                              ord.status
                            ) &&
                            !TERMINAL_PAYMENT_HIDE_STATUSES.has(ord.status) &&
                            ord.paymentVerification !== 'VERIFIED' &&
                            Boolean(
                              ord.storeUpiId ||
                                ord.storeUpiQrImageUrl ||
                                (ord.fulfillmentMode === 'SELF_PICKUP' && ord.allowCashOnPickup) ||
                                ord.paymentVerification
                            );

                          if (!canShowPaymentActionBox) {
                            if (ord.paymentVerification === 'VERIFIED') {
                              return (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/40 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                                    <span className="truncate">
                                      {tPay('paymentVerifiedBadge')}
                                      {ord.utrLast4 ? ` · UTR ****${ord.utrLast4}` : ''}
                                    </span>
                                  </span>
                                  <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-900/45 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                                    {tPay('verified')}
                                  </span>
                                </div>
                              );
                            }
                            return null;
                          }

                          const verificationStatus = ord.paymentVerification ?? 'UNPAID';
                          const canChooseCash =
                            ord.fulfillmentMode === 'SELF_PICKUP' && ord.allowCashOnPickup === true;
                          const selectedMethod: OrderPaymentMethod = canChooseCash
                            ? methodInputs[ord.id] || ord.paymentMethod || 'UPI'
                            : 'UPI';
                          const directUpiLink = buildStoreUpiDeepLink({
                            upiId: ord.storeUpiId || '',
                            storeName: storeLabel,
                            payableAmount: ord.grandTotal,
                            orderId: ord.id,
                            orderNumber: ord.orderNumber,
                          });
                          const canMarkPaid =
                            verificationStatus === 'UNPAID' &&
                            ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(
                              ord.status
                            );

                          return (
                            <div className="space-y-3 rounded-xl border border-line-strong dark:border-blue-700/50 bg-info-surface dark:bg-blue-500/10 px-3 py-3 text-xs text-brand dark:text-info">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2">
                                  <Wallet className="h-4 w-4 shrink-0 text-success" />
                                  <span className="min-w-0 font-semibold">
                                    {selectedMethod === 'CASH'
                                      ? tPay('cashOnPickup')
                                      : ord.storeUpiId
                                        ? isKn
                                          ? (
                                              <>
                                                {'ನೇರವಾಗಿ UPI ಮೂಲಕ '}
                                                <strong>{formatInr(ord.grandTotal)}</strong>
                                                {' ಪಾವತಿಸಿ'}
                                              </>
                                            )
                                          : (
                                              <>
                                                Pay <strong>{formatInr(ord.grandTotal)}</strong> directly via UPI
                                              </>
                                            )
                                        : formatInr(ord.grandTotal)}
                                  </span>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                                    verificationStatus === 'MARKED_PAID'
                                      ? 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                                      : 'bg-slate-200/80 text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  {verificationStatus === 'MARKED_PAID'
                                    ? tPay('markedPaid')
                                    : tPay('unpaid')}
                                </span>
                              </div>

                              {(ord.paymentMethod === 'CASH' || ord.utrLast4) && (
                                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {ord.paymentMethod === 'CASH' && (
                                    <span className="rounded-md bg-white dark:bg-slate-900 px-2 py-0.5 border border-slate-200 dark:border-slate-800">
                                      {tPay('cashOnPickup')}
                                    </span>
                                  )}
                                  {ord.utrLast4 && (
                                    <span className="rounded-md bg-white dark:bg-slate-900 px-2 py-0.5 border border-slate-200 dark:border-slate-800 font-code-id">
                                      UTR: ****{ord.utrLast4}
                                    </span>
                                  )}
                                </div>
                              )}

                              {selectedMethod !== 'CASH' && (ord.storeUpiId || ord.storeUpiQrImageUrl) && (
                                <div className="space-y-2.5">
                                  {directUpiLink && (
                                    <a
                                      href={directUpiLink}
                                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-brand-hover"
                                    >
                                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                                      <span>
                                        {tPay('payViaUpiApp')} · {formatInr(ord.grandTotal)}
                                      </span>
                                    </a>
                                  )}
                                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                    {tPay('upiDeclineHint')}
                                  </p>
                                  <OrderPaymentFallbackCard
                                    locale={isKn ? 'kn' : 'en'}
                                    upiId={ord.storeUpiId || ''}
                                    payableAmount={ord.grandTotal}
                                    upiDeepLink={directUpiLink}
                                    merchantQrImageUrl={ord.storeUpiQrImageUrl}
                                    orderDisplayRef={getOrderDisplayNumber(ord)}
                                  />
                                </div>
                              )}

                              {verificationStatus === 'MARKED_PAID' && (
                                <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                                  {tPay('awaitingSellerVerification')}
                                </p>
                              )}

                              {canMarkPaid && (
                                <div className="space-y-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 p-2.5">
                                  {canChooseCash && (
                                    <div className="flex flex-wrap gap-2">
                                      {(['UPI', 'CASH'] as const).map((methodOption) => {
                                        const activeMethod = selectedMethod === methodOption;
                                        return (
                                          <button
                                            key={methodOption}
                                            type="button"
                                            onClick={() =>
                                              setMethodInputs((prev) => ({
                                                ...prev,
                                                [ord.id]: methodOption,
                                              }))
                                            }
                                            className={`min-h-9 rounded-lg border px-3 text-xs font-bold transition ${
                                              activeMethod
                                                ? 'border-brand dark:border-blue-400 bg-brand text-white'
                                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                            }`}
                                          >
                                            {methodOption === 'CASH' ? tPay('cashOnPickup') : tPay('payViaUpi')}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-end gap-2">
                                    {selectedMethod !== 'CASH' && (
                                      <label className="min-w-[140px] flex-1">
                                        <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                                          {tPay('utrLast4Label')}
                                        </span>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          maxLength={4}
                                          pattern="[0-9]{4}"
                                          value={utrInputs[ord.id] || ''}
                                          onChange={(event) =>
                                            setUtrInputs((prev) => ({
                                              ...prev,
                                              [ord.id]: event.target.value.replace(/[^0-9]/g, '').slice(0, 4),
                                            }))
                                          }
                                          placeholder={tPay('utrLast4Placeholder')}
                                          className="min-h-11 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold tracking-widest text-slate-900 dark:text-slate-100 placeholder:tracking-normal focus:border-brand dark:focus:border-accent focus:outline-none"
                                        />
                                      </label>
                                    )}
                                    <button
                                      type="button"
                                      disabled={markingPaidId === ord.id}
                                      onClick={() => void handleMarkPaid(ord)}
                                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-60"
                                    >
                                      {markingPaidId === ord.id ? (
                                        <HyloSpinner size="sm" label={null} />
                                      ) : (
                                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      )}
                                      {tPay('ivePaid')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {ord.status === 'DELIVERED' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                                {isKn
                                  ? 'ಆರ್ಡರ್ ತಲುಪಿಸಲಾಗಿದೆ. ಸ್ವೀಕರಿಸಿದ ನಂತರ ದೃಢೀಕರಿಸಿ.'
                                  : 'Order delivered. Confirm receipt to complete & unlock rewards.'}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={confirmingReceiptId === ord.id}
                              onClick={() => void handleConfirmReceived(ord)}
                              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              {confirmingReceiptId === ord.id
                                ? (isKn ? 'ದೃಢೀಕರಿಸಲಾಗುತ್ತಿದೆ...' : 'Confirming...')
                                : (isKn ? 'ಸ್ವೀಕರಿಸಲಾಗಿದೆ' : 'Confirm Received')}
                            </button>
                          </div>
                        )}

                        {ord.status === 'COMPLETED' && (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/55 px-3 py-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                              {isKn ? 'ತಲುಪಿಸಲಾಗಿದೆ & ಪೂರ್ಣಗೊಂಡಿದೆ' : 'Delivered'}
                            </span>
                            {ord.completedAt && (
                              <span className="text-xs font-semibold text-emerald-800/80">
                                {new Date(ord.completedAt).toLocaleDateString(isKn ? 'kn-IN' : 'en-IN')}
                              </span>
                            )}
                          </div>
                        )}

                        {(ord.status === 'DELIVERED' || ord.status === 'COMPLETED') && (
                          ord.rating ? (
                            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/35 px-3 py-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <Star
                                      key={star}
                                      className={`h-4 w-4 ${
                                        star <= (ord.rating?.stars || 0)
                                          ? 'fill-accent text-accent'
                                          : 'text-slate-300'
                                      }`}
                                      aria-hidden="true"
                                    />
                                  ))}
                                  <span className="ml-1 text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                    {ord.rating.stars}/5
                                  </span>
                                </div>
                                <span className="text-xs font-bold leading-[1.4] text-amber-900 dark:text-amber-200">
                                  {isKn ? 'ಧನ್ಯವಾದಗಳು · ರೇಟಿಂಗ್ ಸಲ್ಲಿಸಲಾಗಿದೆ' : 'Thank you · Rated'}
                                </span>
                              </div>
                              {ord.rating.comment && (
                                <p className="mt-1 text-xs leading-[1.4] text-slate-700 dark:text-slate-300">&ldquo;{ord.rating.comment}&rdquo;</p>
                              )}
                            </div>
                          ) : !dismissedRatingIds.includes(ord.id) && (
                            <div className="space-y-2 rounded-xl border border-line bg-surface-subtle p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold leading-[1.4] text-ink">
                                  {isKn ? 'ಈ ಆರ್ಡರ್‌ಗೆ ರೇಟಿಂಗ್ ನೀಡಿ' : 'Rate this order'}
                                </span>
                                <div className="flex items-center gap-0.5" role="group" aria-label={isKn ? 'ನಕ್ಷತ್ರ ರೇಟಿಂಗ್' : 'Star rating'}>
                                  {[1, 2, 3, 4, 5].map((star) => {
                                    const active = (ratingDraftStars[ord.id] || 0) >= star;
                                    return (
                                      <button
                                        key={star}
                                        type="button"
                                        aria-label={`${star} ${star === 1 ? 'star' : 'stars'}`}
                                        onClick={() =>
                                          setRatingDraftStars((prev) => ({ ...prev, [ord.id]: star }))
                                        }
                                        className="flex h-11 w-11 items-center justify-center rounded-xl transition hover:bg-amber-50 dark:hover:bg-amber-900/35"
                                      >
                                        <Star
                                          className={`h-5 w-5 transition ${
                                            active ? 'fill-accent text-accent' : 'text-slate-300 dark:text-slate-600'
                                          }`}
                                          aria-hidden="true"
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              {(ratingDraftStars[ord.id] || 0) > 0 ? (
                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                  <input
                                    type="text"
                                    maxLength={240}
                                    value={ratingDraftComments[ord.id] || ''}
                                    onChange={(e) =>
                                      setRatingDraftComments((prev) => ({
                                        ...prev,
                                        [ord.id]: e.target.value,
                                      }))
                                    }
                                    placeholder={isKn ? 'ಚಿಕ್ಕ ವಿಮರ್ಶೆ ಬರೆಯಿರಿ (ಐಚ್ಛಿಕ)...' : 'Add a short note (optional)...'}
                                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink placeholder:text-muted focus:border-brand dark:focus:border-accent focus:outline-none"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => dismissRatingNudge(ord.id)}
                                      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink-secondary"
                                    >
                                      {isKn ? 'ಈಗ ಬೇಡ' : 'Not now'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={submittingRatingId === ord.id}
                                      onClick={() => void handleSubmitRating(ord)}
                                      className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-brand px-3.5 text-xs font-bold text-white hover:bg-brand-hover disabled:opacity-50"
                                    >
                                      {submittingRatingId === ord.id
                                        ? isKn ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Saving...'
                                        : isKn ? 'ರೇಟಿಂಗ್ ಸಲ್ಲಿಸಿ' : 'Submit Rating'}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => dismissRatingNudge(ord.id)}
                                    className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-medium text-muted hover:text-ink"
                                  >
                                    {isKn ? 'ಈಗ ಬೇಡ' : 'Not now'}
                                  </button>
                                </div>
                              )}
                            </div>
                          )
                        )}

                        {['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'NO_SHOW_DISPUTED'].includes(
                          ord.status
                        ) && (
                          <section className="space-y-2">
                            {/* Single-Row Store Contact Footer */}
                            <div className="flex min-w-0 items-center justify-between gap-2.5 rounded-2xl border border-line bg-surface-subtle p-2.5">
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-brand dark:text-info">
                                  <Store className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold leading-[1.45] text-ink">
                                    {storeLabel}
                                  </p>
                                  <p className="truncate text-xs font-normal leading-[1.45] text-muted">
                                    {isKn ? 'ಅಂಗಡಿ ಸಂಪರ್ಕ' : 'Store contact'}
                                  </p>
                                </div>
                              </div>

                              <div className="flex shrink-0 items-center gap-1.5">
                                {(ord.cancellationRequested ||
                                  ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP'].includes(ord.status)) && (
                                  <div className="shrink-0 whitespace-nowrap">{renderNudgeButton(ord)}</div>
                                )}
                                {storePhone && (
                                  <a
                                    href={`tel:${storePhone}`}
                                    aria-label={isKn ? `${storeLabel} ಗೆ ಕರೆ ಮಾಡಿ` : `Call ${storeLabel}`}
                                    title={isKn ? 'ಕರೆ' : 'Call'}
                                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-brand transition duration-150 ease-out hover:border-line-strong active:scale-[0.94] dark:text-info"
                                  >
                                    <Phone className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </div>

                            {normalizedWhatsappPhone && (
                              <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted">
                                <span className="truncate">
                                  {isKn ? 'ಒಪ್ಪಿಗೆಯ ನಂತರ ಐಟಂ ಬದಲಾವಣೆ ಲಾಕ್ ಆಗಿದೆ.' : 'Item edits locked after acceptance.'}
                                </span>
                                <a
                                  href={`https://wa.me/${normalizedWhatsappPhone}?text=${encodeURIComponent(`Order #${getOrderDisplayNumber(ord)}: `)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="shrink-0 font-semibold text-success hover:underline"
                                >
                                  WhatsApp
                                </a>
                              </div>
                            )}

                            {ord.status !== 'NO_SHOW_DISPUTED' && (ord.cancellationRequested ? (
                              <p className="rounded-xl border border-accent/35 bg-accent-surface px-3 py-2 text-xs font-semibold leading-[1.45] text-accent-ink">
                                {isKn
                                  ? 'ರದ್ದತಿ ವಿನಂತಿಸಲಾಗಿದೆ · ಅಂಗಡಿಯ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯುತ್ತಿದೆ'
                                  : 'Cancellation Requested · Awaiting Store Approval'}
                              </p>
                            ) : (
                              <>
                                {(ord.cancellationRejected || ord.cancellationDeclined) && (
                                  <p className="rounded-xl border border-danger/30 bg-danger-surface px-3 py-2 text-xs font-semibold leading-[1.45] text-danger">
                                    {isKn ? 'ಅಂಗಡಿಯು ರದ್ದತಿ ವಿನಂತಿಯನ್ನು ನಿರಾಕರಿಸಿದೆ.' : 'Store declined cancellation request'}
                                    {ord.cancellationRejectionNote ? ` · ${ord.cancellationRejectionNote}` : ''}
                                    {isKn
                                      ? ' ಸಹಾಯಕ್ಕಾಗಿ ಅಂಗಡಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.'
                                      : '. Contact the store if you need help.'}
                                  </p>
                                )}
                                {ord.cancellationRejected || ord.cancellationDeclined ? null : cancelRequestOrderId === ord.id ? (
                                  <form
                                    onSubmit={(event) => {
                                      event.preventDefault();
                                      setConfirmCancellationRequestOrder(ord);
                                    }}
                                    className="space-y-2 rounded-xl border border-line bg-surface-subtle p-3"
                                  >
                                    <label
                                      htmlFor={`cancel-reason-${ord.id}`}
                                      className="block text-xs font-semibold text-ink-secondary"
                                    >
                                      {isKn ? 'ಕಾರಣ (ಐಚ್ಛಿಕ)' : 'Reason (optional)'}
                                    </label>
                                    <textarea
                                      id={`cancel-reason-${ord.id}`}
                                      maxLength={240}
                                      rows={2}
                                      value={cancelRequestReason}
                                      onChange={(event) => setCancelRequestReason(event.target.value)}
                                      className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand dark:focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:focus-visible:ring-accent"
                                    />
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="submit"
                                        disabled={requestingCancellation}
                                        className="min-h-11 rounded-xl bg-danger px-3.5 text-xs font-bold text-white disabled:opacity-50"
                                      >
                                        {requestingCancellation
                                          ? (isKn ? 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Submitting...')
                                          : (isKn ? 'ವಿನಂತಿ ಕಳುಹಿಸಿ' : 'Submit Request')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setCancelRequestOrderId(null);
                                          setCancelRequestReason('');
                                        }}
                                        className="min-h-11 rounded-xl border border-line-strong bg-surface px-3.5 text-xs font-bold text-ink-secondary"
                                      >
                                        {isKn ? 'ರದ್ದುಮಾಡಿ' : 'Keep Order'}
                                      </button>
                                    </div>
                                  </form>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCancelRequestOrderId(ord.id)}
                                    className="inline-flex min-h-[40px] items-center rounded-lg px-1 text-xs font-semibold text-danger hover:underline"
                                  >
                                    {isKn ? 'ರದ್ದತಿಗೆ ವಿನಂತಿಸಿ' : 'Request Cancellation'}
                                  </button>
                                )}
                              </>
                            ))}
                          </section>
                        )}

                        {ord.fulfillmentMode === 'SELF_PICKUP' &&
                          ord.pickupCode &&
                          ACTIVE_STATUSES.has(ord.status) && (
                          <CodeDigitStrip
                            code={ord.pickupCode}
                            label={isKn ? 'ಪಿಕಪ್ ಕೋಡ್' : 'Pickup Code'}
                            sublabel={isKn ? 'ಕೌಂಟರ್‌ನಲ್ಲಿ ತೋರಿಸಿ' : 'Share at the counter'}
                            tone="accent"
                            action={
                              <CopyChip
                                value={ord.pickupCode}
                                locale={isKn ? 'kn' : 'en'}
                                label={isKn ? 'ನಕಲಿಸಿ' : 'Copy code'}
                                className="!min-h-8 h-8 rounded-lg border-accent/35 bg-surface px-2.5 text-xs"
                              />
                            }
                          />
                        )}

                        {ACTIVE_STATUSES.has(ord.status) &&
                          (ord.isLockedForEdit || ord.isLockedForCancel) &&
                          !['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'NO_SHOW_DISPUTED'].includes(ord.status) && (
                          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                            <Lock className="h-3.5 w-3.5" />
                            <span>
                              {isKn
                                ? '\u0C85\u0C82\u0C97\u0CA1\u0CBF \u0C92\u0CAA\u0CCD\u0CAA\u0CBF\u0CA6 \u0CA8\u0C82\u0CA4\u0CB0 \u0C86\u0C87\u0C9F\u0C82 \u0CAC\u0CA6\u0CB2\u0CBE\u0CB5\u0CA3\u0CC6 \u0CB2\u0CBE\u0C95\u0CCD \u0C86\u0C97\u0CBF\u0CB0\u0CC1\u0CA4\u0CCD\u0CA4\u0CA6\u0CC6.'
                                : 'Item edits are locked after acceptance; request cancellation for store approval.'}
                            </span>
                          </p>
                        )}
                      </>
                    )}

                    {/* Bottom Row: View Details (X items) › + Raise Concern + Reorder */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2">
                      <button
                        type="button"
                        onClick={() => setDetailsOrderTarget(ord)}
                        className="hd-hit-expand inline-flex h-8 items-center gap-0.5 whitespace-nowrap text-xs font-bold text-slate-900 dark:text-slate-100 hover:text-brand dark:hover:text-info"
                      >
                        <span>
                          {isKn
                            ? `ವಿವರಗಳು (${formatItemCount(ord.items?.length || 0, locale)})`
                            : `View Details (${formatItemCount(ord.items?.length || 0, locale)})`}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConcernOrder(ord)}
                          className="hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          <LifeBuoy className="h-3.5 w-3.5 text-brand dark:text-info" aria-hidden="true" />
                          <span>{isKn ? 'ದೂರು ನೀಡಿ' : 'Raise Concern'}</span>
                        </button>

                        {!ACTIVE_STATUSES.has(ord.status) && (
                          <button
                            type="button"
                            disabled={reorderingId === ord.id}
                            onClick={() => void handleReorder(ord)}
                            className="hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-line-strong bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-brand dark:text-info transition hover:bg-blue-50 dark:hover:bg-blue-900/45 disabled:opacity-50"
                          >
                            <RotateCcw className={`h-3.5 w-3.5 ${reorderingId === ord.id ? 'animate-spin' : ''}`} aria-hidden="true" />
                            <span>{isKn ? 'ಮರು-ಆರ್ಡರ್' : 'Reorder'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    </div>
                  </div>
                );
              })
            )}

            {hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadMoreOrders()}
                className="min-h-[44px] w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-brand dark:text-info shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                {loadingMore
                  ? isKn
                    ? 'ಲೋಡ್ ಆಗುತ್ತಿದೆ...'
                    : 'Loading older orders...'
                  : isKn
                    ? 'ಹಳೆಯ ಆರ್ಡರ್‌ಗಳನ್ನು ನೋಡಿ'
                    : 'Load Older Orders'}
              </button>
            )}
          </div>
        )}
        <HyloTrustFooter locale={locale} variant="customer" compact className="mt-6" />
      </main>

      <HyloActionLoader
        open={cancelling || Boolean(nudgeBusyOrderId) || requestingCancellation}
        message={
          cancelling
            ? isKn
              ? 'ಆರ್ಡರ್ ರದ್ದುಗೊಳಿಸಲಾಗುತ್ತಿದೆ...'
              : 'Cancelling order & restoring stock...'
            : requestingCancellation
              ? isKn
                ? 'ರದ್ದತಿ ವಿನಂತಿ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...'
                : 'Submitting cancellation request...'
              : isKn
                ? 'ಅಂಗಡಿಗೆ ನೆನಪಿಸಲಾಗುತ್ತಿದೆ...'
                : 'Sending reminder to the store...'
        }
      />
      <CustomerBottomDock
        locale={locale}
        activeTab="orders"
        user={user}
        userRole={user?.role || 'customer'}
      />
      <ConfirmModal
        open={Boolean(confirmCancellationRequestOrder)}
        onClose={() => setConfirmCancellationRequestOrder(null)}
        onConfirm={async () => {
          if (confirmCancellationRequestOrder) {
            await handleRequestCancellation(confirmCancellationRequestOrder);
          }
        }}
        busy={requestingCancellation}
        severity="warning"
        title={isKn ? 'ರದ್ದತಿ ವಿನಂತಿಯನ್ನು ದೃಢೀಕರಿಸಿ' : 'Confirm cancellation request'}
        entityName={
          confirmCancellationRequestOrder
            ? `#${getOrderDisplayNumber(confirmCancellationRequestOrder)}`
            : undefined
        }
        description={
          <div className="space-y-2">
            <p>
              {isKn
                ? 'ಅನ್ಯಾಯಸಮ್ಮತವಾಗಿ ಪದೇಪದೇ ರದ್ದುಮಾಡುವುದು ಅಥವಾ ಪಿಕಪ್‌ಗೆ ಹಾಜರಾಗದಿರುವುದು HyloDirect ನಲ್ಲಿ ನಿಮ್ಮ ಆರ್ಡರ್ ಮಾಡುವ ಹಕ್ಕನ್ನು ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿರ್ಬಂಧಿಸಬಹುದು.'
                : 'Frequent unjustified cancellations or pickup no-shows may temporarily restrict your ordering privileges on HyloDirect.'}
            </p>
            <p>
              {isKn
                ? 'ಸಂಕ್ಷಿಪ್ತ ಕಾರಣವನ್ನು ಸೇರಿಸುವುದು ಐಚ್ಛಿಕ, ಆದರೆ ಅಂಗಡಿಗೆ ಸಹಾಯಕವಾಗುತ್ತದೆ.'
                : 'A brief reason is optional, but helps the store review your request.'}
            </p>
          </div>
        }
        confirmLabel={isKn ? 'ರದ್ದತಿ ವಿನಂತಿ ಕಳುಹಿಸಿ' : 'Request Cancellation'}
        cancelLabel={isKn ? 'ಆರ್ಡರ್ ಉಳಿಸಿ' : 'Keep Order'}
      />
      <ConfirmModal
        open={Boolean(cancelOrderTarget)}
        onClose={() => setCancelOrderTarget(null)}
        onConfirm={handleConfirmCancelOrder}
        busy={cancelling}
        severity="danger"
        title={
          isKn
            ? 'ಆರ್ಡರ್ ರದ್ದುಮಾಡುವಿರಾ?'
            : `Cancel order from "${sanitizeCustomerDisplayLabel(cancelOrderTarget?.storeName?.en, 'Local store')}"?`
        }
        entityName={cancelOrderTarget ? `#${getOrderDisplayNumber(cancelOrderTarget)} · ${formatInr(cancelOrderTarget.grandTotal)}` : undefined}
        description={
          isKn
            ? 'ಒಮ್ಮೆ ರದ್ದುಗೊಳಿಸಿದರೆ ಈ ಆರ್ಡರ್ ಅನ್ನು ಪುನಃ ಸಕ್ರಿಯಗೊಳಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.'
            : 'Once cancelled, the store will not accept or pack this order.'
        }
        confirmLabel={isKn ? 'ಆರ್ಡರ್ ರದ್ದುಮಾಡಿ' : 'Yes, Cancel Order'}
        cancelLabel={isKn ? 'ಬೇಡ, ಮುಂದುವರಿಸಿ' : 'Keep Order'}
      />
      <ConfirmModal
        open={Boolean(reorderConflictOrder)}
        onClose={() => setReorderConflictOrder(null)}
        severity="warning"
        title={isKn ? 'ಬುಟ್ಟಿಯನ್ನು ಬದಲಾಯಿಸುವಿರಾ?' : 'Replace items in cart?'}
        entityName={reorderConflictOrder ? sanitizeCustomerDisplayLabel(reorderConflictOrder.storeName?.en, 'Local store') : undefined}
        description={
          isKn
            ? 'ಒಂದು ಆರ್ಡರ್‌ನಲ್ಲಿ ಒಂದು ಅಂಗಡಿಯ ವಸ್ತುಗಳು ಮಾತ್ರ ಇರುತ್ತವೆ. ಪ್ರಸ್ತುತ ಬುಟ್ಟಿಯನ್ನು ತೆರವುಗೊಳಿಸಿ ಈ ಆರ್ಡರ್‌ನ ವಸ್ತುಗಳನ್ನು ಸೇರಿಸುವಿರಾ?'
            : 'Each order is from one local store. Clear your current cart and add items from this previous order?'
        }
        confirmLabel={isKn ? 'ಬದಲಿಸಿ ಮತ್ತು ಸೇರಿಸಿ' : 'Replace & Reorder'}
        cancelLabel={isKn ? 'ಹಳೆಯದೇ ಇರಲಿ' : 'Keep Current Cart'}
        onConfirm={() => {
          if (reorderConflictOrder) {
            const ord = reorderConflictOrder;
            setReorderConflictOrder(null);
            applyReorderItems(ord, true);
          }
        }}
      />
      {detailsOrderTarget && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 p-3 sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailsOrderTarget(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-details-title"
            className="w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white dark:bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-lg sm:max-h-[85dvh] sm:rounded-2xl"
          >
            <div className="sticky top-0 z-10 -mx-4 -mt-4 border-b border-line bg-surface">
              {(() => {
                const detailMeta = getStatusPillMeta(detailsOrderTarget.status, isKn);
                return (
                  <div
                    className={`flex items-center justify-between gap-2 border-b px-4 py-2 ${getOrderBandClass(detailMeta.tone)}`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold leading-[1.4]">
                      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${detailMeta.dotClass}`} />
                      <span className="truncate">{detailMeta.label}</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-code-id text-xs font-semibold tabular-nums">
                      #{getOrderDisplayNumber(detailsOrderTarget)} · {formatInr(detailsOrderTarget.grandTotal)}
                    </span>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <h2 id="order-details-title" className="text-base font-bold text-ink">
                    {isKn ? 'ಆರ್ಡರ್ ವಿವರಗಳು' : 'Order Details'}
                  </h2>
                  <p className="truncate text-xs text-muted tabular-nums">
                    {formatItemCount(detailsOrderTarget.items.length, locale)}
                    {detailsOrderTarget.createdAt
                      ? ` · ${new Date(detailsOrderTarget.createdAt).toLocaleString(locale === 'kn' ? 'kn-IN' : 'en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailsOrderTarget(null)}
                  className="min-h-11 shrink-0 rounded-xl border border-line-strong bg-surface px-3 text-xs font-bold text-ink-secondary hover:bg-surface-subtle"
                >
                  {isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              {!isCancelledStatus(detailsOrderTarget.status) &&
                detailsOrderTarget.status !== 'NO_SHOW_DISPUTED' && (() => {
                  const detailPickup = detailsOrderTarget.fulfillmentMode === 'SELF_PICKUP';
                  const detailSteps = detailPickup
                    ? isKn
                      ? ['ಇಟ್ಟಿದೆ', 'ಒಪ್ಪಿದೆ', 'ತಯಾರಿದೆ', 'ಪಡೆಯಿರಿ']
                      : ['Placed', 'Accepted', 'Ready', 'Picked Up']
                    : isKn
                      ? ['ಇಟ್ಟಿದೆ', 'ಒಪ್ಪಿದೆ', 'ಹೊರಟಿದೆ', 'ತಲುಪಿದೆ']
                      : ['Placed', 'Accepted', 'Out for Delivery', 'Delivered'];
                  const detailStep =
                    detailsOrderTarget.status === 'PENDING_ACCEPTANCE'
                      ? 1
                      : detailsOrderTarget.status === 'ACCEPTED' || detailsOrderTarget.status === 'PREPARING'
                        ? 2
                        : detailsOrderTarget.status === 'READY_FOR_PICKUP' || detailsOrderTarget.status === 'OUT_FOR_DELIVERY'
                          ? 3
                          : detailSteps.length;
                  return (
                    <div
                      className="grid w-full grid-cols-4 gap-1.5 rounded-2xl border border-line bg-surface-subtle p-3"
                      role="progressbar"
                      aria-label={isKn ? 'ಆರ್ಡರ್ ಪ್ರಗತಿ' : 'Order progress'}
                      aria-valuemin={1}
                      aria-valuemax={detailSteps.length}
                      aria-valuenow={detailStep}
                    >
                      {detailSteps.map((step, index) => (
                        <div key={`detail-step-${index}`} className="min-w-0">
                          <div className={`h-1.5 rounded-full ${index < detailStep ? 'bg-success' : 'bg-line-strong'}`} />
                          <p
                            className={`mt-1.5 text-center text-xs font-semibold leading-[1.35] break-words ${
                              index < detailStep ? 'text-success' : 'text-muted'
                            }`}
                          >
                            {step}
                          </p>
                        </div>
                      ))}
                    </div>
                  );
                })()}

              {detailsOrderTarget.fulfillmentMode === 'SELF_PICKUP' &&
                detailsOrderTarget.pickupCode &&
                ACTIVE_STATUSES.has(detailsOrderTarget.status) && (
                <div className="overflow-hidden rounded-2xl border-2 border-dashed border-accent/55 bg-accent-surface/65 p-1">
                  <CodeDigitStrip
                    code={detailsOrderTarget.pickupCode}
                    label={isKn ? 'ಪಿಕಪ್ ಕೋಡ್' : 'Pickup Code'}
                    sublabel={isKn ? 'ಕೌಂಟರ್‌ನಲ್ಲಿ ತೋರಿಸಿ' : 'Share at the counter'}
                    tone="accent"
                    action={
                      <CopyChip
                        value={detailsOrderTarget.pickupCode}
                        locale={isKn ? 'kn' : 'en'}
                        label={isKn ? 'ನಕಲಿಸಿ' : 'Copy code'}
                        className="!min-h-8 h-8 rounded-lg border-accent/35 bg-surface px-2.5 text-xs"
                      />
                    }
                  />
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {detailsOrderTarget.items.map((item, index) => {
                  const name = sanitizeCustomerDisplayLabel(
                    (isKn ? item.name?.kn : item.name?.en) || item.name?.en,
                    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
                  );
                  return (
                    <div
                      key={`${item.storeItemId}-${index}`}
                      className="p-3"
                    >
                      <RichItemDetails
                        locale={isKn ? 'kn' : 'en'}
                        storeId={detailsOrderTarget.storeId}
                        productId={item.isCombo ? undefined : item.storeItemId}
                        bundleId={item.bundleId}
                        name={name}
                        unit={item.unit}
                        qty={item.qty}
                        unitPrice={item.unitPrice}
                        mrp={item.mrp}
                        imageUrl={item.imageUrl}
                        isCombo={item.isCombo}
                        bundleConstituents={item.bundleConstituents}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-3 text-xs">
                <div className="flex justify-between gap-3">
                  <span>{isKn ? 'ಐಟಂ ಮೊತ್ತ' : 'Item total'}</span>
                  <strong className="whitespace-nowrap tabular-nums">{formatInr(detailsOrderTarget.itemsSubtotal)}</strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span>{isKn ? 'ವಿತರಣಾ ಶುಲ್ಕ' : 'Delivery fee'}</span>
                  <strong className="whitespace-nowrap tabular-nums">
                    {detailsOrderTarget.deliveryDiscountAmount && detailsOrderTarget.deliveryFee === 0
                      ? isKn
                        ? `ಉಚಿತ (${formatInr(detailsOrderTarget.deliveryDiscountAmount)} ಉಳಿತಾಯ)`
                        : `FREE (Saved ${formatInr(detailsOrderTarget.deliveryDiscountAmount)})`
                      : formatInr(detailsOrderTarget.deliveryFee)}
                  </strong>
                </div>
                <div className="flex justify-between gap-3">
                  <span>{isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಶುಲ್ಕ' : 'Platform fee'}</span>
                  <strong className="whitespace-nowrap tabular-nums">{formatInr(detailsOrderTarget.platformFee || 0)}</strong>
                </div>
                {detailsOrderTarget.couponCode && (detailsOrderTarget.discountAmount || 0) > 0 && (
                  <div className="flex justify-between gap-3 text-emerald-800 dark:text-emerald-300">
                    <span><CodeText>{detailsOrderTarget.couponCode}</CodeText></span>
                    <strong className="whitespace-nowrap tabular-nums">{formatInr(-(detailsOrderTarget.discountAmount || 0))}</strong>
                  </div>
                )}
                {(detailsOrderTarget.referralCreditUsed || 0) > 0 && (
                  <div className="flex justify-between gap-3 text-amber-800 dark:text-amber-300">
                    <span>{tPay('referralCreditApplied')}</span>
                    <strong className="whitespace-nowrap tabular-nums">{formatInr(-(detailsOrderTarget.referralCreditUsed || 0))}</strong>
                  </div>
                )}
                <div className="flex justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-2 text-sm">
                  <span className="font-bold">{isKn ? 'ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ' : 'Total payable'}</span>
                  <strong className="whitespace-nowrap tabular-nums">{formatInr(detailsOrderTarget.grandTotal)}</strong>
                </div>
              </div>

              <div className="space-y-1 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-700 dark:text-slate-300">
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ಪಾವತಿ' : 'Payment'}: {detailsOrderTarget.paymentStatus === 'PAID_CONFIRMED'
                    ? detailsOrderTarget.status === 'COMPLETED'
                      ? (isKn ? 'ಪಾವತಿಸಲಾಗಿದೆ · ಪೂರ್ಣಗೊಂಡಿದೆ' : 'Paid · Completed')
                      : (isKn ? 'ಪಾವತಿಸಲಾಗಿದೆ' : 'Paid')
                    : (isKn ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ UPI ಮೂಲಕ ಪಾವತಿಸಿ' : 'Pay via UPI after acceptance')}
                </p>
                {detailsOrderTarget.paymentVerification && (
                  <p>
                    {tPay('payViaUpi')}:{' '}
                    <strong>
                      {detailsOrderTarget.paymentVerification === 'VERIFIED'
                        ? tPay('verified')
                        : detailsOrderTarget.paymentVerification === 'MARKED_PAID'
                          ? tPay('markedPaid')
                          : tPay('unpaid')}
                    </strong>
                    {detailsOrderTarget.paymentMethod === 'CASH'
                      ? ` · ${tPay('cashOnPickup')}`
                      : ''}
                    {detailsOrderTarget.utrLast4
                      ? ` · UTR ****${detailsOrderTarget.utrLast4}`
                      : ''}
                  </p>
                )}
                {ACTIVE_ETA_STATUSES.has(detailsOrderTarget.status) &&
                  !TERMINAL_PAYMENT_HIDE_STATUSES.has(detailsOrderTarget.status) && (
                  <OrderEtaBanner
                    order={detailsOrderTarget}
                    timezone={getCityRule(detailsOrderTarget.cityId)?.timezone}
                    nowMs={etaNowMs}
                    compact
                  />
                )}
                {detailsOrderTarget.storeUpiId &&
                  ['ACCEPTED', 'PREPARING', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY'].includes(detailsOrderTarget.status) &&
                  !TERMINAL_PAYMENT_HIDE_STATUSES.has(detailsOrderTarget.status) &&
                  detailsOrderTarget.paymentVerification !== 'VERIFIED' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p>
                      {isKn ? 'ಅಂಗಡಿ UPI ID:' : 'Store UPI ID:'}{' '}
                      <CodeText>{detailsOrderTarget.storeUpiId}</CodeText>
                    </p>
                    <CopyChip
                      value={detailsOrderTarget.storeUpiId}
                      locale={isKn ? 'kn' : 'en'}
                      label={isKn ? 'UPI ನಕಲಿಸಿ' : 'Copy UPI'}
                      className="min-h-11"
                    />
                  </div>
                )}
                <p>
                  {detailsOrderTarget.fulfillmentMode === 'SELF_PICKUP'
                    ? `${isKn ? 'ಪಿಕಪ್ ಸ್ಥಳ:' : 'Pickup location:'} ${detailsOrderTarget.storePickupAddress || sanitizeCustomerDisplayLabel(detailsOrderTarget.storeName?.en, isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store')}`
                    : `${isKn ? 'ವಿತರಣೆ ವಿಳಾಸ:' : 'Delivery address:'} ${detailsOrderTarget.deliveryAddress}, ${detailsOrderTarget.pincode}`}
                </p>
              </div>

              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                {[
                  { label: 'Placed', value: detailsOrderTarget.createdAt },
                  { label: 'Accepted', value: detailsOrderTarget.acceptedAt },
                  { label: 'Ready for pickup', value: detailsOrderTarget.readyForPickupAt },
                  { label: 'Out for delivery', value: detailsOrderTarget.outForDeliveryAt },
                  { label: 'Delivered', value: detailsOrderTarget.deliveredAt },
                  { label: 'Completed', value: detailsOrderTarget.completedAt },
                  { label: 'Rejected', value: detailsOrderTarget.rejectedAt },
                  { label: 'Last updated', value: detailsOrderTarget.updatedAt },
                ].map(({ label, value }) =>
                  value ? (
                    <p key={label}>
                      {label}: {new Date(value).toLocaleString(isKn ? 'kn-IN' : 'en-IN')}
                    </p>
                  ) : null
                )}
              </div>
              {(detailsOrderTarget.cancellationReason || detailsOrderTarget.rejectionReason) && (
                <p className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-900 dark:text-rose-200">
                  <strong>
                    {detailsOrderTarget.status === 'REJECTED'
                      ? (isKn ? 'ಅಂಗಡಿ ನಿರಾಕರಿಸಿದೆ:' : 'Rejected by Store:')
                      : (isKn ? 'ರದ್ದತಿ ಕಾರಣ:' : 'Cancellation reason:')}
                  </strong>{' '}
                  {detailsOrderTarget.rejectionReason ||
                    detailsOrderTarget.cancellationReason ||
                    getCancellationReasonText(detailsOrderTarget, isKn)}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
      <RaiseConcernModal
        order={concernOrder}
        locale={locale}
        onClose={() => setConcernOrder(null)}
        onCreated={(ticket) => {
          setTicketsByOrderId((prev) => ({ ...prev, [ticket.orderId]: ticket }));
        }}
      />

      <ActionBottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title={isKn ? 'ಆರ್ಡರ್ ಫಿಲ್ಟರ್‌ಗಳು' : 'Filter Orders'}
        subtitle={
          isKn
            ? 'ಸ್ಥಿತಿ ಅಥವಾ ವಿತರಣೆ ವಿಧಾನದ ಮೂಲಕ ಆಯ್ಕೆಮಾಡಿ'
            : 'Filter by order status or fulfillment type'
        }
        footer={
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDraftStatusFilter('all');
                setDraftFulfillmentFilter('all');
                setStatusFilter('all');
                setFulfillmentFilter('all');
                setFilterSheetOpen(false);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-line-strong bg-surface px-4 text-xs font-semibold leading-[1.5] text-ink hover:bg-surface-subtle"
            >
              {isKn ? 'ಫಿಲ್ಟರ್ ತೆರವು' : 'Clear Filters'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter(draftStatusFilter);
                setFulfillmentFilter(draftFulfillmentFilter);
                if (draftStatusFilter !== 'all' && activeFilter === 'active') {
                  setActiveFilter('completed');
                }
                setFilterSheetOpen(false);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.5] text-white hover:bg-brand-hover"
            >
              {isKn ? 'ಅನ್ವಯಿಸಿ' : 'Apply'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold leading-[1.5] text-ink-secondary">
              {isKn ? 'ಸ್ಥಿತಿ' : 'Status'}
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', labelEn: 'All', labelKn: 'ಎಲ್ಲಾ' },
                  { id: 'completed', labelEn: 'Completed', labelKn: 'ಪೂರ್ಣಗೊಂಡವು' },
                  {
                    id: 'cancelled',
                    labelEn: 'Cancelled / Auto-Cancelled',
                    labelKn: 'ರದ್ದಾದ / ಸ್ವಯಂ ರದ್ದಾದವು',
                  },
                ] as const
              ).map((opt) => {
                const selected = draftStatusFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDraftStatusFilter(opt.id)}
                    className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold leading-[1.5] transition ${
                      selected
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface-subtle text-ink hover:border-line-strong'
                    }`}
                  >
                    {isKn ? opt.labelKn : opt.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold leading-[1.5] text-ink-secondary">
              {isKn ? 'ವಿತರಣಾ ವಿಧಾನ' : 'Fulfillment'}
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', labelEn: 'All', labelKn: 'ಎಲ್ಲಾ' },
                  { id: 'delivery', labelEn: 'Delivery', labelKn: 'ವಿತರಣೆ' },
                  { id: 'pickup', labelEn: 'Pickup', labelKn: 'ಪಿಕಪ್' },
                ] as const
              ).map((opt) => {
                const selected = draftFulfillmentFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setDraftFulfillmentFilter(opt.id)}
                    className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold leading-[1.5] transition ${
                      selected
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-surface-subtle text-ink hover:border-line-strong'
                    }`}
                  >
                    {isKn ? opt.labelKn : opt.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ActionBottomSheet>
    </StickyContainer>
  );
}
