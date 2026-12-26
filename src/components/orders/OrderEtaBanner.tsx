'use client';

import { Clock, Navigation } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import {
  DEFAULT_CITY_TIMEZONE,
  estimateOrderEta,
  formatEtaClock,
  countOrderItems,
  extractValidCoords,
} from '@/lib/logistics/eta';
import type { OrderRecord } from '@/types/order';

export const ACTIVE_ETA_STATUSES = new Set([
  'ACCEPTED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'OUT_FOR_DELIVERY',
]);

interface OrderEtaBannerProps {
  order: OrderRecord;
  timezone?: string;
  nowMs: number;
  compact?: boolean;
}

export function OrderEtaBanner({
  order,
  timezone,
  nowMs,
  compact = false,
}: OrderEtaBannerProps) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const t = useTranslations('orderEta');

  if (!ACTIVE_ETA_STATUSES.has(order.status)) {
    return null;
  }

  const isPickup = order.fulfillmentMode === 'SELF_PICKUP';
  const resolvedTz =
    (typeof order.cityTimezone === 'string' && order.cityTimezone.trim()) ||
    (typeof timezone === 'string' && timezone.trim()) ||
    DEFAULT_CITY_TIMEZONE;

  const fallbackEstimate =
    typeof order.etaMinMinutes === 'number' &&
    typeof order.etaMaxMinutes === 'number' &&
    (order.estimatedReadyAt || order.estimatedDeliveryAt)
      ? null
      : estimateOrderEta({
          fulfillmentType: order.fulfillmentMode,
          addressCoords: extractValidCoords(order.deliveryLocation),
          prepMinutes: order.pickupPrepMinutes,
          itemCount: countOrderItems(order.items),
          acceptedAt: order.acceptedAt || order.createdAt,
        });

  const etaMinMinutes =
    typeof order.etaMinMinutes === 'number'
      ? order.etaMinMinutes
      : (fallbackEstimate?.etaMinMinutes ?? (isPickup ? 15 : 25));
  const etaMaxMinutes =
    typeof order.etaMaxMinutes === 'number'
      ? order.etaMaxMinutes
      : (fallbackEstimate?.etaMaxMinutes ?? etaMinMinutes + (isPickup ? 5 : 10));

  const readyIso = order.estimatedReadyAt || fallbackEstimate?.estimatedReadyAtIso;
  const deliveryIso = order.estimatedDeliveryAt || fallbackEstimate?.estimatedDeliveryAtIso;
  const distanceKm =
    order.etaSource === 'COORDS' && typeof order.estimatedDistanceKm === 'number'
      ? order.estimatedDistanceKm
      : undefined;

  const hasLiveClock = Number.isFinite(nowMs) && nowMs > 0;
  const readyMs = readyIso ? Date.parse(readyIso) : NaN;
  const deliveryEndMs = deliveryIso ? Date.parse(deliveryIso) : NaN;
  const spanMins = Math.max(5, etaMaxMinutes - etaMinMinutes);
  const deliveryStartMs = Number.isFinite(deliveryEndMs)
    ? deliveryEndMs - spanMins * 60_000
    : NaN;

  let clockText = '';
  let countdownText = '';

  if (isPickup) {
    if (Number.isFinite(readyMs)) {
      const formatted = formatEtaClock(readyMs, resolvedTz, locale);
      if (formatted) {
        clockText = t('estimatedPickupAt', { time: formatted });
      }
    }
    if (order.status === 'READY_FOR_PICKUP') {
      countdownText = t('readyShortly');
    } else if (hasLiveClock && Number.isFinite(readyMs)) {
      const minsLeft = Math.ceil((readyMs - nowMs) / 60_000);
      countdownText = minsLeft <= 2 ? t('readyShortly') : t('readyInMins', { mins: minsLeft });
    } else {
      countdownText = t('readyInMins', { mins: etaMinMinutes });
    }
  } else {
    if (Number.isFinite(deliveryEndMs) && Number.isFinite(deliveryStartMs)) {
      const startClock = formatEtaClock(deliveryStartMs, resolvedTz, locale);
      const endClock = formatEtaClock(deliveryEndMs, resolvedTz, locale);
      if (startClock && endClock) {
        clockText = t('estimatedDeliveryWindow', { start: startClock, end: endClock });
      }
    }
    if (hasLiveClock && Number.isFinite(deliveryEndMs) && Number.isFinite(deliveryStartMs)) {
      const minLeft = Math.ceil((deliveryStartMs - nowMs) / 60_000);
      const maxLeft = Math.ceil((deliveryEndMs - nowMs) / 60_000);
      if (maxLeft <= 2) {
        countdownText = t('arrivingSoon');
      } else if (minLeft <= 1) {
        countdownText = t('arrivingInRange', { min: 1, max: Math.max(2, maxLeft) });
      } else {
        countdownText = t('arrivingInRange', {
          min: minLeft,
          max: Math.max(minLeft + 5, maxLeft),
        });
      }
    } else {
      countdownText = t('arrivingInRange', { min: etaMinMinutes, max: etaMaxMinutes });
    }
  }

  return (
    <div
      className={`rounded-xl border border-sky-200 bg-sky-50/90 text-sky-950 dark:border-sky-800/70 dark:bg-sky-950/45 dark:text-sky-100 ${
        compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Clock
            className="h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300"
            aria-hidden="true"
          />
          <span className="text-xs font-extrabold leading-snug text-sky-950 dark:text-sky-50">
            {clockText || countdownText}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {clockText && countdownText ? (
            <span className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-900 dark:bg-sky-900/75 dark:text-sky-100">
              {countdownText}
            </span>
          ) : null}
          {distanceKm !== undefined ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-sky-200/80 dark:bg-slate-900/70 dark:text-slate-200 dark:ring-sky-800/70">
              <Navigation className="h-3 w-3 shrink-0" aria-hidden="true" />
              {t('kmAway', { km: distanceKm.toFixed(1) })}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
