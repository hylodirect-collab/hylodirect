import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import {
  isValidIndianMobile,
  normalizeIndianMobile,
} from '@/lib/verification/indian-tax';

export const dynamic = 'force-dynamic';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;

interface RateBucket {
  count: number;
  resetAt: number;
}

const g = globalThis as { __hyloTownWaitlistRates?: Map<string, RateBucket> };

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  if (!g.__hyloTownWaitlistRates) {
    g.__hyloTownWaitlistRates = new Map();
  }
  const map = g.__hyloTownWaitlistRates;
  if (map.size > 500) {
    for (const [k, v] of map.entries()) {
      if (v.resetAt <= now) map.delete(k);
    }
  }
  const current = map.get(ip);
  if (!current || current.resetAt <= now) {
    map.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_MAX_REQUESTS) {
    return false;
  }
  current.count += 1;
  return true;
}

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    return fwd.split(',')[0].trim().slice(0, 64) || 'unknown';
  }
  return req.headers.get('x-real-ip')?.trim().slice(0, 64) || 'unknown';
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: 'Too many requests. Please try again in a few minutes.' },
      { status: 429 }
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
