import type {
  StoreDayKey,
  StoreDaySchedule,
  StoreManualOverride,
  StoreWeeklySchedule,
} from '@/types/catalog';
import {
  formatRushRemainingLabel,
  resolveEffectiveRushMode,
  type StoreRushMode,
} from '@/lib/store/rush-mode';

export const STORE_DAY_KEYS: StoreDayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const STORE_DAY_LABELS: Record<
  StoreDayKey,
  { shortEn: string; fullEn: string; shortKn: string; fullKn: string }
> = {
  mon: { shortEn: 'Mon', fullEn: 'Monday', shortKn: 'ಸೋಮ', fullKn: 'ಸೋಮವಾರ' },
  tue: { shortEn: 'Tue', fullEn: 'Tuesday', shortKn: 'ಮಂಗಳ', fullKn: 'ಮಂಗಳವಾರ' },
  wed: { shortEn: 'Wed', fullEn: 'Wednesday', shortKn: 'ಬುಧ', fullKn: 'ಬುಧವಾರ' },
  thu: { shortEn: 'Thu', fullEn: 'Thursday', shortKn: 'ಗುರು', fullKn: 'ಗುರುವಾರ' },
  fri: { shortEn: 'Fri', fullEn: 'Friday', shortKn: 'ಶುಕ್ರ', fullKn: 'ಶುಕ್ರವಾರ' },
  sat: { shortEn: 'Sat', fullEn: 'Saturday', shortKn: 'ಶನಿ', fullKn: 'ಶನಿವಾರ' },
  sun: { shortEn: 'Sun', fullEn: 'Sunday', shortKn: 'ಭಾನು', fullKn: 'ಭಾನುವಾರ' },
};

export const DEFAULT_WEEKLY_SCHEDULE: StoreWeeklySchedule = {
  enabled: false,
  timezone: 'Asia/Kolkata',
  days: {
    mon: { enabled: true, open: '08:00', close: '21:00' },
    tue: { enabled: true, open: '08:00', close: '21:00' },
    wed: { enabled: true, open: '08:00', close: '21:00' },
    thu: { enabled: true, open: '08:00', close: '21:00' },
    fri: { enabled: true, open: '08:00', close: '21:00' },
    sat: { enabled: true, open: '08:00', close: '21:00' },
    sun: { enabled: true, open: '09:00', close: '20:00' },
  },
};

const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const JS_DAY_TO_KEY: StoreDayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function cloneDefaultWeeklySchedule(): StoreWeeklySchedule {
  return {
    enabled: DEFAULT_WEEKLY_SCHEDULE.enabled,
    timezone: DEFAULT_WEEKLY_SCHEDULE.timezone,
    days: {
      mon: { ...DEFAULT_WEEKLY_SCHEDULE.days.mon },
      tue: { ...DEFAULT_WEEKLY_SCHEDULE.days.tue },
      wed: { ...DEFAULT_WEEKLY_SCHEDULE.days.wed },
      thu: { ...DEFAULT_WEEKLY_SCHEDULE.days.thu },
      fri: { ...DEFAULT_WEEKLY_SCHEDULE.days.fri },
      sat: { ...DEFAULT_WEEKLY_SCHEDULE.days.sat },
      sun: { ...DEFAULT_WEEKLY_SCHEDULE.days.sun },
    },
  };
}

export function normalizeWeeklySchedule(
  raw: Partial<StoreWeeklySchedule> | null | undefined
): StoreWeeklySchedule {
  const base = cloneDefaultWeeklySchedule();
  if (!raw || typeof raw !== 'object') return base;
  base.enabled = Boolean(raw.enabled);
  base.timezone = typeof raw.timezone === 'string' && raw.timezone.trim() ? raw.timezone : 'Asia/Kolkata';

  const rawDays = (raw.days && typeof raw.days === 'object' ? raw.days : {}) as Record<
    string,
    Partial<StoreDaySchedule> | undefined
  >;
  const legacyIndexToKey: Record<string, StoreDayKey> = {
    '0': 'sun',
    '1': 'mon',
    '2': 'tue',
    '3': 'wed',
    '4': 'thu',
    '5': 'fri',
    '6': 'sat',
  };
  for (const key of STORE_DAY_KEYS) {
    const legacyIdx = Object.entries(legacyIndexToKey).find(([, v]) => v === key)?.[0];
    const d = rawDays[key] ?? (legacyIdx ? rawDays[legacyIdx] : undefined);
    if (!d) continue;
    const open = typeof d.open === 'string' && TIME_HHMM_RE.test(d.open) ? d.open : base.days[key].open;
    const close = typeof d.close === 'string' && TIME_HHMM_RE.test(d.close) ? d.close : base.days[key].close;
    base.days[key] = {
      enabled: typeof d.enabled === 'boolean' ? d.enabled : base.days[key].enabled,
      open,
      close,
    };
  }
  return base;
}

export function parseHhMmMinutes(hhmm: string): number {
  const m = hhmm.match(TIME_HHMM_RE);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function validateWeeklySchedule(raw: unknown): {
  valid: boolean;
  schedule?: StoreWeeklySchedule;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Invalid schedule object.' };
  }
  const input = raw as Partial<StoreWeeklySchedule>;
  const rawDays = (input.days && typeof input.days === 'object' ? input.days : null) as Record<
    string,
    Partial<StoreDaySchedule> | undefined
  > | null;
  if (!rawDays) {
    return { valid: false, error: 'Weekly schedule days are required.' };
  }

  const normalizedDays = {} as Record<StoreDayKey, StoreDaySchedule>;
  for (const key of STORE_DAY_KEYS) {
    const d = rawDays[key];
    if (!d || typeof d.enabled !== 'boolean') {
      return { valid: false, error: `Missing schedule entry for ${STORE_DAY_LABELS[key].fullEn}.` };
    }
    const open = typeof d.open === 'string' ? d.open.trim() : '';
    const close = typeof d.close === 'string' ? d.close.trim() : '';
    if (!TIME_HHMM_RE.test(open) || !TIME_HHMM_RE.test(close)) {
      return {
        valid: false,
        error: `Use valid HH:MM times for ${STORE_DAY_LABELS[key].fullEn}.`,
      };
    }
    if (d.enabled && parseHhMmMinutes(open) >= parseHhMmMinutes(close)) {
      return {
        valid: false,
        error: `Closing time must be after opening time on ${STORE_DAY_LABELS[key].fullEn}.`,
      };
    }
    normalizedDays[key] = { enabled: d.enabled, open, close };
  }

  return {
    valid: true,
    schedule: {
      enabled: Boolean(input.enabled),
      timezone: 'Asia/Kolkata',
      days: normalizedDays,
    },
  };
}

export function formatScheduleTime(
  hhmm: string,
  locale: 'en' | 'kn' = 'en',
  options?: { compact?: boolean }
): string {
  const mins = parseHhMmMinutes(hhmm);
  if (mins < 0) return hhmm;
  const h24 = Math.floor(mins / 60);
  const mm = String(mins % 60).padStart(2, '0');
  const periodEn = h24 >= 12 ? 'PM' : 'AM';
  const periodKn = h24 >= 12 ? 'ರಾತ್ರಿ/ಸಂಜೆ' : 'ಬೆಳಗ್ಗೆ';
  const h12 = h24 % 12 || 12;
  const timeCore = options?.compact && mm === '00' ? `${h12}` : `${h12}:${mm}`;
  if (locale === 'kn') {
    return `${timeCore} ${h24 >= 12 ? (h24 < 17 ? 'ಮಧ್ಯಾಹ್ನ' : 'ರಾತ್ರಿ') : periodKn}`;
  }
  return `${timeCore} ${periodEn}`;
}

export function formatScheduleSummary(
  schedule: StoreWeeklySchedule | null | undefined,
  locale: 'en' | 'kn' = 'en'
): string {
  if (!schedule || !schedule.enabled) return '';
  const openDays = STORE_DAY_KEYS.filter((k) => schedule.days[k]?.enabled);
  if (openDays.length === 0) {
    return locale === 'kn' ? 'ಸದ್ಯ ಎಲ್ಲಾ ದಿನಗಳು ಮುಚ್ಚಿವೆ' : 'All days closed by schedule';
  }
  const first = schedule.days[openDays[0]];
  const allSame = openDays.every(
    (k) => schedule.days[k].open === first.open && schedule.days[k].close === first.close
  );
  if (allSame && openDays.length === 7) {
    return `${formatScheduleTime(first.open, locale)} – ${formatScheduleTime(first.close, locale)}`;
  }
  return `${openDays.length} ${locale === 'kn' ? 'ದಿನಗಳು' : 'days/wk'} · ${formatScheduleTime(
    first.open,
    locale
  )} – ${formatScheduleTime(first.close, locale)}`;
}

export function getTodayScheduleLabel(
  store: {
    isOpen?: boolean;
    isPausedForDues?: boolean;
    schedule?: StoreWeeklySchedule | null;
    manualOverride?: StoreManualOverride | null;
    place?: { openingHours?: string } | null;
  } | null | undefined,
  locale: 'en' | 'kn' = 'en',
  now = new Date(),
  options?: { compact?: boolean }
): string {
  const isKn = locale === 'kn';
  const compact = Boolean(options?.compact);
  if (!store) return isKn ? 'ಸಮಯ ಹೊಂದಿಸಿ' : 'Set hours';
  if (store.isPausedForDues) return isKn ? 'ಇಂದು ವಿರಾಮದಲ್ಲಿದೆ' : 'Paused today';

  const override = store.manualOverride;
  const overrideValid =
    Boolean(override) &&
    (!override?.expiresAt || Date.parse(override.expiresAt) > now.getTime());
  if (overrideValid && override?.mode === 'closed') {
    return isKn ? 'ಇಂದು ಮುಚ್ಚಿದೆ' : 'Closed today';
  }

  if (store.schedule?.enabled) {
    const normalized = normalizeWeeklySchedule(store.schedule);
    const { dayKey } = getIstClockParts(now);
    const todayCfg = normalized.days[dayKey];
    if (!todayCfg?.enabled) {
      return isKn ? 'ಇಂದು ಮುಚ್ಚಿದೆ' : 'Closed today';
    }
    const openStr = formatScheduleTime(todayCfg.open, locale, { compact });
    const closeStr = formatScheduleTime(todayCfg.close, locale, { compact });
    if (compact) return `${openStr} – ${closeStr}`;
    return isKn ? `ಇಂದು: ${openStr} – ${closeStr}` : `Today: ${openStr} – ${closeStr}`;
  }

  if (!store.isOpen) {
    return isKn ? 'ಇಂದು ಮುಚ್ಚಿದೆ' : 'Closed today';
  }

  const fallbackHours = store.place?.openingHours?.trim();
  if (fallbackHours) {
    if (compact) return fallbackHours;
    return isKn ? `ಇಂದು: ${fallbackHours}` : `Today: ${fallbackHours}`;
  }

  return isKn ? 'ಇಂದು ತೆರೆದಿದೆ' : 'Open today';
}

function getIstClockParts(now: Date) {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const dayIdx = ist.getUTCDay();
  const hh = ist.getUTCHours();
  const mm = ist.getUTCMinutes();
  return {
    istMs: ist.getTime(),
    dayIdx,
    dayKey: JS_DAY_TO_KEY[dayIdx],
    minutesNow: hh * 60 + mm,
  };
}

export function computeNextScheduledOpenAt(
  schedule: StoreWeeklySchedule | null | undefined,
  now = new Date()
): { iso: string; dayOffset: number; dayKey: StoreDayKey; openTime: string } | null {
  if (!schedule || !schedule.enabled) return null;
  const { istMs, dayIdx, minutesNow } = getIstClockParts(now);

  for (let offset = 0; offset <= 7; offset++) {
    const checkIdx = (dayIdx + offset) % 7;
    const key = JS_DAY_TO_KEY[checkIdx];
    const dayCfg = schedule.days[key];
    if (!dayCfg || !dayCfg.enabled) continue;
    const openMin = parseHhMmMinutes(dayCfg.open);
    if (openMin < 0) continue;
    if (offset === 0 && openMin <= minutesNow) continue;

    // Compute exact UTC ISO timestamp for that IST date + openMin
    const istMidnightUtcMs =
      Math.floor(istMs / (24 * 60 * 60 * 1000)) * 24 * 60 * 60 * 1000 - IST_OFFSET_MS;
    const targetUtcMs = istMidnightUtcMs + offset * 24 * 60 * 60 * 1000 + openMin * 60 * 1000;
    return {
      iso: new Date(targetUtcMs).toISOString(),
      dayOffset: offset,
      dayKey: key,
      openTime: dayCfg.open,
    };
  }
  return null;
}

export interface StoreAvailabilityEvaluation {
  isOpen: boolean;
  source: 'paused_dues' | 'rush_paused' | 'manual_override' | 'schedule' | 'manual_legacy';
  overrideActive: boolean;
  overrideMode: 'open' | 'closed' | null;
  nextEventLabel: string;
  closedReason: string;
  rushMode: StoreRushMode;
  rushResumeAt: string | null;
  pickupOnly: boolean;
}

export function evaluateStoreAvailability(
  store: {
    isOpen?: boolean;
    closedNote?: string;
    isPausedForDues?: boolean;
    isApproved?: boolean;
    schedule?: StoreWeeklySchedule | null;
    manualOverride?: StoreManualOverride | null;
    rushMode?: StoreRushMode | null;
    rushResumeAt?: string | null;
  } | null | undefined,
  locale: 'en' | 'kn' = 'en',
  now = new Date()
): StoreAvailabilityEvaluation {
  const isKn = locale === 'kn';
  if (!store) {
    return {
      isOpen: false,
      source: 'manual_legacy',
      overrideActive: false,
      overrideMode: null,
      nextEventLabel: '',
      closedReason: '',
      rushMode: 'open',
      rushResumeAt: null,
      pickupOnly: false,
    };
  }

  if (store.isPausedForDues) {
    return {
      isOpen: false,
      source: 'paused_dues',
      overrideActive: false,
      overrideMode: null,
      nextEventLabel: isKn ? 'ಬಾಕಿ ಪಾವತಿಯ ಕಾರಣ ವಿರಾಮದಲ್ಲಿದೆ' : 'Paused pending dues settlement',
      closedReason: store.closedNote || '',
      rushMode: 'open',
      rushResumeAt: null,
      pickupOnly: false,
    };
  }

  const rush = resolveEffectiveRushMode(
    { rushMode: store.rushMode, rushResumeAt: store.rushResumeAt },
    now.getTime()
  );
  if (rush.active && rush.mode === 'paused') {
    const remaining = formatRushRemainingLabel(rush.remainingMinutes, locale);
    return {
      isOpen: false,
      source: 'rush_paused',
      overrideActive: false,
      overrideMode: null,
      nextEventLabel: remaining
        ? isKn
          ? `ವಿರಾಮದಲ್ಲಿದೆ · ${remaining} ನಂತರ ಮತ್ತೆ ತೆರೆಯುತ್ತದೆ`
          : `Paused · resumes in ~${remaining}`
        : isKn
          ? 'ತಾತ್ಕಾಲಿಕವಾಗಿ ವಿರಾಮದಲ್ಲಿದೆ'
          : 'Temporarily paused',
      closedReason: store.closedNote || '',
      rushMode: 'paused',
      rushResumeAt: rush.resumeAt,
      pickupOnly: false,
    };
  }

  const pickupOnly = rush.active && rush.mode === 'busy_pickup_only';
  const rushMode: StoreRushMode = pickupOnly ? 'busy_pickup_only' : 'open';
  const rushResumeAt = pickupOnly ? rush.resumeAt : null;
  const pickupOnlyLabel = (): string => {
    const remaining = formatRushRemainingLabel(rush.remainingMinutes, locale);
    return remaining
      ? isKn
        ? `ಪಿಕಪ್ ಮಾತ್ರ · ~${remaining} ಡೆಲಿವರಿ ವಿರಾಮ`
        : `Pickup only · delivery resumes in ~${remaining}`
      : isKn
        ? 'ಈಗ ಪಿಕಪ್ ಮಾತ್ರ ಲಭ್ಯ'
        : 'Self-pickup only right now';
  };

  const override = store.manualOverride;
  const overrideValid =
    Boolean(override) &&
    (!override?.expiresAt || Date.parse(override.expiresAt) > now.getTime());

  const schedule = store.schedule?.enabled ? normalizeWeeklySchedule(store.schedule) : null;

  const formatNextOpenLabel = (): string => {
    const next = computeNextScheduledOpenAt(schedule, now);
    if (!next) return '';
    const formattedTime = formatScheduleTime(next.openTime, locale);
    if (next.dayOffset === 0) {
      return isKn ? `ಇಂದು ${formattedTime} ಕ್ಕೆ ತೆರೆಯುತ್ತದೆ` : `Opens today at ${formattedTime}`;
    }
    if (next.dayOffset === 1) {
      return isKn ? `ನಾಳೆ ${formattedTime} ಕ್ಕೆ ತೆರೆಯುತ್ತದೆ` : `Opens tomorrow at ${formattedTime}`;
    }
    const dayName = isKn
      ? STORE_DAY_LABELS[next.dayKey].shortKn
      : STORE_DAY_LABELS[next.dayKey].shortEn;
    return isKn
      ? `${dayName} ${formattedTime} ಕ್ಕೆ ತೆರೆಯುತ್ತದೆ`
      : `Opens ${dayName} at ${formattedTime}`;
  };

  if (overrideValid && override) {
    const isOpen = override.mode === 'open';
    const nextOpenStr = !isOpen && override.autoResumeNextOpen ? formatNextOpenLabel() : '';
    return {
      isOpen,
      source: 'manual_override',
      overrideActive: true,
      overrideMode: override.mode,
      nextEventLabel: isOpen
        ? pickupOnly
          ? pickupOnlyLabel()
          : isKn
            ? 'ಮಾಲೀಕರಿಂದ ಕೈಯಾರೆ ತೆರೆಯಲಾಗಿದೆ'
            : 'Manually opened by store owner'
        : nextOpenStr ||
          (isKn
            ? 'ಮಾಲೀಕರು ತೆರೆಯುವವರೆಗೆ ಮುಚ್ಚಿರುತ್ತದೆ'
            : 'Closed until reopened manually'),
      closedReason: isOpen ? '' : override.reason || store.closedNote || '',
      rushMode: isOpen ? rushMode : 'open',
      rushResumeAt: isOpen ? rushResumeAt : null,
      pickupOnly: isOpen && pickupOnly,
    };
  }

  if (schedule) {
    const { dayKey, minutesNow } = getIstClockParts(now);
    const todayCfg = schedule.days[dayKey];
    const openMin = todayCfg?.enabled ? parseHhMmMinutes(todayCfg.open) : -1;
    const closeMin = todayCfg?.enabled ? parseHhMmMinutes(todayCfg.close) : -1;

    if (todayCfg?.enabled && openMin >= 0 && closeMin > openMin && minutesNow >= openMin && minutesNow < closeMin) {
      const closeFormatted = formatScheduleTime(todayCfg.close, locale);
      return {
        isOpen: true,
        source: 'schedule',
        overrideActive: false,
        overrideMode: null,
        nextEventLabel: pickupOnly
          ? pickupOnlyLabel()
          : isKn
            ? `ಇಂದು ${closeFormatted} ಕ್ಕೆ ಮುಚ್ಚುತ್ತದೆ`
            : `Closes today at ${closeFormatted}`,
        closedReason: '',
        rushMode,
        rushResumeAt,
        pickupOnly,
      };
    }

    const nextOpenStr = formatNextOpenLabel();
    return {
      isOpen: false,
      source: 'schedule',
      overrideActive: false,
      overrideMode: null,
      nextEventLabel: nextOpenStr || (isKn ? 'ನಿಗದಿತ ಸಮಯದ ಹೊರಗಿದೆ' : 'Outside scheduled hours'),
      closedReason: store.closedNote || '',
      rushMode: 'open',
      rushResumeAt: null,
      pickupOnly: false,
    };
  }

  const isOpen = Boolean(store.isOpen);
  return {
    isOpen,
    source: 'manual_legacy',
    overrideActive: false,
    overrideMode: null,
    nextEventLabel: isOpen
      ? pickupOnly
        ? pickupOnlyLabel()
        : isKn
          ? 'ಆರ್ಡರ್‌ಗಳಿಗೆ ತೆರೆದಿದೆ'
          : 'Accepting orders now'
      : isKn
        ? 'ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ'
        : 'Currently closed by store owner',
    closedReason: isOpen ? '' : store.closedNote || '',
    rushMode: isOpen ? rushMode : 'open',
    rushResumeAt: isOpen ? rushResumeAt : null,
    pickupOnly: isOpen && pickupOnly,
  };
}
