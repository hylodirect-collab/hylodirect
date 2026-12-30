export type StoreRushMode = 'open' | 'busy_pickup_only' | 'paused';
export type RushPauseDuration = '30m' | '1h' | 'today';

export interface EffectiveRushState {
  mode: StoreRushMode;
  active: boolean;
  resumeAt: string | null;
  remainingMinutes: number;
  expired: boolean;
}

export function isValidStoreRushMode(value: unknown): value is StoreRushMode {
  return value === 'open' || value === 'busy_pickup_only' || value === 'paused';
}

export function isValidRushPauseDuration(value: unknown): value is RushPauseDuration {
  return value === '30m' || value === '1h' || value === 'today';
}

function parseTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Resolves the effective rush mode on-read with zero cron/polling required.
 * When `rushResumeAt <= nowMs`, automatically resumes to `'open'`.
 */
export function resolveEffectiveRushMode(
  store: {
    rushMode?: unknown;
    rushResumeAt?: unknown;
  } | null | undefined,
  nowMs = Date.now()
): EffectiveRushState {
  const rawMode = store?.rushMode;
  const mode: StoreRushMode = isValidStoreRushMode(rawMode) ? rawMode : 'open';
  if (mode === 'open') {
    return {
      mode: 'open',
      active: false,
      resumeAt: null,
      remainingMinutes: 0,
      expired: false,
    };
  }

  const resumeMs = parseTimestampMs(store?.rushResumeAt);
  if (resumeMs !== null && resumeMs <= nowMs) {
    return {
      mode: 'open',
      active: false,
      resumeAt: null,
      remainingMinutes: 0,
      expired: true,
    };
  }

  const remainingMinutes =
    resumeMs !== null ? Math.max(1, Math.ceil((resumeMs - nowMs) / 60_000)) : 0;

  return {
    mode,
    active: true,
    resumeAt: resumeMs !== null ? new Date(resumeMs).toISOString() : null,
    remainingMinutes,
    expired: false,
  };
}

/**
 * Computes the ISO auto-resume timestamp for a rush mode duration.
 * `'today'` ends at 23:59:59.999 IST (+05:30).
 */
export function computeRushResumeAtIso(
  duration: RushPauseDuration,
  now = new Date()
): string {
  if (duration === '30m') {
    return new Date(now.getTime() + 30 * 60_000).toISOString();
  }
  if (duration === '1h') {
    return new Date(now.getTime() + 60 * 60_000).toISOString();
  }
  const IST_OFFSET_MS = 330 * 60_000;
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const endOfIstDayUtcMs =
    Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate(),
      23,
      59,
      59,
      999
    ) - IST_OFFSET_MS;
  return new Date(endOfIstDayUtcMs).toISOString();
}

export function formatRushRemainingLabel(
  remainingMinutes: number,
  locale: 'en' | 'kn'
): string {
  if (remainingMinutes <= 0) return '';
  const hours = Math.floor(remainingMinutes / 60);
  const mins = remainingMinutes % 60;
  if (hours > 0) {
    if (locale === 'kn') {
      return mins > 0 ? `${hours}ಗಂ ${mins}ನಿ` : `${hours}ಗಂ`;
    }
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return locale === 'kn' ? `${mins}ನಿ` : `${mins}m`;
}
