import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { logServerEvent } from '@/lib/observability/logger.server';
import {
  isValidIndianMobile,
  normalizeIndianMobile,
} from '@/lib/verification/indian-tax';

export const dynamic = 'force-dynamic';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;
const RETRY_AFTER_SECONDS = String(Math.ceil(RATE_WINDOW_MS / 1000));
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    await enforceRateLimit({
      scope: 'town_waitlist',
      key: ip,
      limit: RATE_MAX_REQUESTS,
      windowMs: RATE_WINDOW_MS,
      errorMessage: 'Too many requests. Please try again in a few minutes.',
    });
  } catch (err) {
    if (err instanceof ApiAuthenticationError && err.status === 429) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 429, headers: { 'Retry-After': RETRY_AFTER_SECONDS } }
      );
    }
    logServerEvent('error', 'town_waitlist_rate_limit_error', { ip, error: err });
    return NextResponse.json(
      { error: 'Service temporarily unavailable. Please try again.' },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const townName = typeof body.townName === 'string' ? body.townName.trim().slice(0, 100) : '';
  if (townName.length < 2) {
    return NextResponse.json({ error: 'Please enter a valid town name.' }, { status: 400 });
  }

  const role = body.role === 'seller' ? 'seller' : body.role === 'customer' ? 'customer' : null;
  if (!role) {
    return NextResponse.json({ error: 'Please choose Customer or Seller.' }, { status: 400 });
  }

  const locale = body.locale === 'kn' ? 'kn' : 'en';
  const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const cleanPhone = rawPhone ? normalizeIndianMobile(rawPhone) : '';
  if (rawPhone && !isValidIndianMobile(cleanPhone)) {
    return NextResponse.json(
      { error: 'Please enter a valid 10-digit Indian mobile number.' },
      { status: 400 }
    );
  }

  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 160) : '';
  if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }

  if (!cleanPhone && !rawEmail) {
    return NextResponse.json(
      { error: 'Please provide a mobile number or email address.' },
      { status: 400 }
    );
  }

  const pincode =
    typeof body.pincode === 'string' ? body.pincode.replace(/\D/g, '').slice(0, 10) : '';
  const latNum = typeof body.lat === 'number' && Number.isFinite(body.lat) && body.lat >= -90 && body.lat <= 90
    ? Number(body.lat.toFixed(6))
    : undefined;
  const lngNum = typeof body.lng === 'number' && Number.isFinite(body.lng) && body.lng >= -180 && body.lng <= 180
    ? Number(body.lng.toFixed(6))
    : undefined;

  const entry: Record<string, unknown> = {
    townName,
    role,
    locale,
    status: 'NEW',
    source: 'landing_geolocation',
    createdAt: new Date().toISOString(),
  };
  if (cleanPhone) entry.phone = cleanPhone;
  if (rawEmail) entry.email = rawEmail;
  if (pincode) entry.pincode = pincode;
  if (latNum !== undefined) entry.lat = latNum;
  if (lngNum !== undefined) entry.lng = lngNum;

  try {
    const docRef = await adminDb.collection('town_waitlist').add(entry);
    return NextResponse.json({ ok: true, id: docRef.id }, { status: 201 });
  } catch (err) {
    console.error('[town-waitlist POST] error:', err);
    return NextResponse.json(
      { error: 'Could not save your request right now. Please try again.' },
      { status: 500 }
    );
  }
}
