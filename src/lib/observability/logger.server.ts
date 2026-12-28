import 'server-only';
import { createHash } from 'node:crypto';

export type ServerLogLevel = 'info' | 'warn' | 'error';

const SENSITIVE_KEY_RE = /(password|secret|token|apikey|privatekey|authorization|cookie)/i;
const PHONE_KEY_RE = /^(phone|mobile|customerphone|placephone|phone10|normalizedphone)$/i;
const EMAIL_KEY_RE = /^(email|owneremail|customeremail|actoremail|targetemail)$/i;
const UPI_KEY_RE = /^(upi|upiid|storeupiid)$/i;

function getObservabilitySalt(): string {
  return (
    process.env.OBSERVABILITY_SALT?.trim() ||
    process.env.LEAD_CLAIM_SECRET?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ||
    'hylodirect-obs-salt'
  );
}

export function hashIp(rawIp: string | null | undefined): string | null {
  const clean = typeof rawIp === 'string' ? rawIp.trim() : '';
  if (!clean) return null;
  return createHash('sha256')
    .update(`${getObservabilitySalt()}:${clean}`)
    .digest('hex')
    .slice(0, 16);
}

export function maskPhone(raw: string | null | undefined): string {
  const clean = typeof raw === 'string' ? raw.replace(/\s+/g, '') : '';
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function maskEmail(raw: string | null | undefined): string {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean ? '***' : '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

export function maskUpi(raw: string | null | undefined): string {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean ? '***' : '';
  return `${clean.slice(0, 2)}***@${clean.slice(atIdx + 1)}`;
}

export function redactPii(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > 300 ? `${value.slice(0, 300)}...` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((entry) => redactPii(entry, depth + 1));
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message.slice(0, 200) };
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = '[redacted]';
      } else if (PHONE_KEY_RE.test(key) && typeof val === 'string') {
        out[key] = maskPhone(val);
      } else if (EMAIL_KEY_RE.test(key) && typeof val === 'string') {
        out[key] = maskEmail(val);
      } else if (UPI_KEY_RE.test(key) && typeof val === 'string') {
        out[key] = maskUpi(val);
      } else if (key === 'ip' && typeof val === 'string') {
        out.ipHash = hashIp(val);
      } else {
        out[key] = redactPii(val, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

const ALERT_DEDUPE_WINDOW_MS = 60 * 1000;
const ALERT_MAX_KEYS = 100;
const recentAlertSentAt = new Map<string, number>();

function dispatchErrorWebhook(
  event: string,
  ts: string,
  redactedData?: Record<string, unknown>
): void {
  const webhookUrl = process.env.ERROR_ALERT_WEBHOOK_URL?.trim();
  if (!webhookUrl || !/^https?:\/\//i.test(webhookUrl)) return;

  const now = Date.now();
  const lastSent = recentAlertSentAt.get(event) || 0;
  if (now - lastSent < ALERT_DEDUPE_WINDOW_MS) return;

  if (recentAlertSentAt.size >= ALERT_MAX_KEYS) {
    for (const [key, sentAt] of recentAlertSentAt.entries()) {
      if (now - sentAt >= ALERT_DEDUPE_WINDOW_MS) {
        recentAlertSentAt.delete(key);
      }
    }
    if (recentAlertSentAt.size >= ALERT_MAX_KEYS) {
      const oldestKey = recentAlertSentAt.keys().next().value;
      if (oldestKey) recentAlertSentAt.delete(oldestKey);
    }
  }
  recentAlertSentAt.set(event, now);

  const summary = `[HyloDirect ERROR] ${event} (${ts})`;
  const body = JSON.stringify({
    content: summary,
    text: summary,
    ts,
    level: 'error',
    event,
    ...(redactedData ? { details: redactedData } : {}),
  });

  void fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(3000),
  }).catch(() => {
    // Non-blocking alert failure must never disrupt API responses
  });
}

export function logServerEvent(
  level: ServerLogLevel,
  event: string,
  data?: Record<string, unknown>
): void {
  const ts = new Date().toISOString();
  const redacted = data ? (redactPii(data) as Record<string, unknown>) : undefined;
  const payload = JSON.stringify({
    ts,
    level,
    event,
    ...(redacted || {}),
  });
  if (level === 'error') {
    console.error(payload);
    dispatchErrorWebhook(event, ts, redacted);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}
