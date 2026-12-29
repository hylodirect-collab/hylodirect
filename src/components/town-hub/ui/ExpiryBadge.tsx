'use client';

import { Clock } from 'lucide-react';
import { StatusPill, type StatusTone } from '@/components/common/BrandUI';

export interface ExpiryBadgeLabels {
  expired: string;
  endsIn: string;
  days: string;
  hours: string;
  mins: string;
}

export interface ExpiryBadgeProps {
  expiresAt: string | number | Date;
  now: string | number | Date;
  labels: ExpiryBadgeLabels;
  className?: string;
}

const MS_PER_MIN = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MIN;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function toMs(input: string | number | Date): number {
  if (input instanceof Date) return input.getTime();
  if (typeof input === 'number') return input;
  const parsed = Date.parse(input);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Pure relative expiry pill using tabular-nums and semantic tones:
 * neutral (>48h), accent (<=48h), danger (<=6h or expired).
 */
export function ExpiryBadge({
  expiresAt,
  now,
  labels,
  className = '',
}: ExpiryBadgeProps) {
  const expMs = toMs(expiresAt);
  const nowMs = toMs(now);

  if (!Number.isFinite(expMs) || !Number.isFinite(nowMs)) {
    return null;
  }

  const remainingMs = expMs - nowMs;

  if (remainingMs <= 0) {
    return (
      <StatusPill tone="danger" className={`leading-[1.5] tabular-nums ${className}`}>
        <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>{labels.expired}</span>
      </StatusPill>
    );
  }

  const totalMinutes = Math.max(1, Math.ceil(remainingMs / MS_PER_MIN));
  const totalHours = remainingMs / MS_PER_HOUR;

  let tone: StatusTone = 'neutral';
  if (totalHours <= 6) {
    tone = 'danger';
  } else if (totalHours <= 48) {
    tone = 'accent';
  }

  let durationText: string;
  if (totalHours >= 48) {
    const days = Math.floor(remainingMs / MS_PER_DAY);
    durationText = `${days}${labels.days}`;
  } else if (totalHours >= 1) {
    const hours = Math.floor(remainingMs / MS_PER_HOUR);
    durationText = `${hours}${labels.hours}`;
  } else {
    durationText = `${totalMinutes}${labels.mins}`;
  }

  return (
    <StatusPill tone={tone} className={`leading-[1.5] tabular-nums ${className}`}>
      <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>
        {labels.endsIn} {durationText}
      </span>
    </StatusPill>
  );
}
