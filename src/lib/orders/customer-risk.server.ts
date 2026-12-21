import {
  DEFAULT_CUSTOMER_ORDER_RESTRICTIONS,
  type CustomerOrderRestrictions,
} from '@/types/platform';

export const MAX_CUSTOMER_RISK_INCIDENTS = 20;

export type CustomerRiskIncidentType = 'CUSTOMER_UNREACHABLE' | 'PICKUP_NO_SHOW';

export interface CustomerRiskIncident {
  orderId: string;
  reportedAt: string;
  type: CustomerRiskIncidentType;
  dismissed?: boolean;
}

export interface CustomerRiskState {
  incidents: CustomerRiskIncident[];
  restrictedUntil: string | null;
}

export function normalizeCustomerOrderRestrictions(value: unknown): CustomerOrderRestrictions {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  const readInteger = (
    key: keyof CustomerOrderRestrictions,
    min: number,
    max: number
  ): number => {
    const candidate = Number(raw[key]);
    return Number.isInteger(candidate) && candidate >= min && candidate <= max
      ? candidate
      : DEFAULT_CUSTOMER_ORDER_RESTRICTIONS[key];
  };

  return {
    noShowThreshold: readInteger('noShowThreshold', 1, MAX_CUSTOMER_RISK_INCIDENTS),
    noShowWindowDays: readInteger('noShowWindowDays', 1, 365),
    restrictionDays: readInteger('restrictionDays', 1, 365),
  };
}

function normalizeIncident(value: unknown): CustomerRiskIncident | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.orderId !== 'string' ||
    !raw.orderId ||
    typeof raw.reportedAt !== 'string' ||
    !Number.isFinite(Date.parse(raw.reportedAt)) ||
    (raw.type !== 'CUSTOMER_UNREACHABLE' && raw.type !== 'PICKUP_NO_SHOW')
  ) {
    return null;
  }
  return {
    orderId: raw.orderId,
    reportedAt: raw.reportedAt,
    type: raw.type,
    ...(raw.dismissed === true ? { dismissed: true } : {}),
  };
}

export function normalizeCustomerRiskState(value: unknown): CustomerRiskState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { incidents: [], restrictedUntil: null };
  }
  const raw = value as Record<string, unknown>;
  const incidents = Array.isArray(raw.incidents)
    ? raw.incidents.map(normalizeIncident).filter((incident): incident is CustomerRiskIncident => incident !== null)
    : [];
  const restrictedUntil =
    typeof raw.restrictedUntil === 'string' && Number.isFinite(Date.parse(raw.restrictedUntil))
      ? raw.restrictedUntil
      : null;
  return {
    incidents: incidents.slice(-MAX_CUSTOMER_RISK_INCIDENTS),
    restrictedUntil,
  };
}

export function countRecentCustomerRiskIncidents(
  incidents: CustomerRiskIncident[],
  settings: CustomerOrderRestrictions,
  now: Date
): number {
  const windowStart = now.getTime() - settings.noShowWindowDays * 24 * 60 * 60 * 1000;
  return incidents.filter(
    (incident) =>
      !incident.dismissed &&
      Date.parse(incident.reportedAt) >= windowStart &&
      Date.parse(incident.reportedAt) <= now.getTime()
  ).length;
}

export function recordCustomerRiskIncident(
  currentValue: unknown,
  incident: CustomerRiskIncident,
  settingsValue: unknown,
  now: Date
): { state: CustomerRiskState; activeCount: number; duplicate: boolean } {
  const state = normalizeCustomerRiskState(currentValue);
  const settings = normalizeCustomerOrderRestrictions(settingsValue);
  if (state.incidents.some((existing) => existing.orderId === incident.orderId)) {
    return {
      state,
      activeCount: countRecentCustomerRiskIncidents(state.incidents, settings, now),
      duplicate: true,
    };
  }

  const incidents = [...state.incidents, incident]
    .sort((left, right) => Date.parse(left.reportedAt) - Date.parse(right.reportedAt))
    .slice(-MAX_CUSTOMER_RISK_INCIDENTS);
  const activeCount = countRecentCustomerRiskIncidents(incidents, settings, now);
  let restrictedUntil = state.restrictedUntil;
  if (activeCount >= settings.noShowThreshold) {
    const nextRestriction = new Date(
      now.getTime() + settings.restrictionDays * 24 * 60 * 60 * 1000
    ).toISOString();
    if (!restrictedUntil || Date.parse(restrictedUntil) < Date.parse(nextRestriction)) {
      restrictedUntil = nextRestriction;
    }
  }

  return {
    state: { incidents, restrictedUntil },
    activeCount,
    duplicate: false,
  };
}

export function dismissCustomerRiskIncident(
  currentValue: unknown,
  orderId: string,
  settingsValue: unknown,
  now: Date
): { state: CustomerRiskState; activeCount: number; changed: boolean } {
  const state = normalizeCustomerRiskState(currentValue);
  const settings = normalizeCustomerOrderRestrictions(settingsValue);
  let changed = false;
  const incidents = state.incidents.map((incident) => {
    if (incident.orderId !== orderId || incident.dismissed) return incident;
    changed = true;
    return { ...incident, dismissed: true };
  });
  const activeCount = countRecentCustomerRiskIncidents(incidents, settings, now);
  return {
    state: {
      incidents,
      restrictedUntil:
        changed && activeCount < settings.noShowThreshold ? null : state.restrictedUntil,
    },
    activeCount,
    changed,
  };
}
