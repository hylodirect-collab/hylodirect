import { NextRequest, NextResponse } from 'next/server';
import { requireSameOrigin } from '@/lib/api/auth';
import { getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(ip) || [];
  const active = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (active.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ip, active);
    return true;
  }
  active.push(now);
  rateBuckets.set(ip, active);
  if (rateBuckets.size > 500) {
    for (const [key, timestamps] of rateBuckets.entries()) {
      const kept = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (kept.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, kept);
    }
  }
  return false;
}

function firstNameOrShopName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 2) return null;
  return trimmed.slice(0, 60);
}

/**
 * Minimal, rate-limited pre-OTP seller lookup.
 * Returns ONLY `{ exists, displayName }` (shop name or owner first name).
 * Never leaks email, address, UID, GSTIN, or other PII.
 */
export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { exists: false, displayName: null, rateLimited: true },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const body = (await req.json().catch(() => null)) as { phone?: unknown } | null;
    const cleanPhone = normalizeIndianMobile(typeof body?.phone === 'string' ? body.phone : '');
    if (!isValidIndianMobile(cleanPhone)) {
      return NextResponse.json(
        { exists: false, displayName: null },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const e164 = `+91${cleanPhone}`;
    const phoneVariants = [cleanPhone, e164];

    // 1. Bounded lookup on live/approved stores
    const [storeByNormSnap, storeByOwnerSnap, storeByPhoneSnap] = await Promise.all([
      adminDb.collection('stores').where('phoneNormalized', 'in', phoneVariants).limit(1).get(),
      adminDb.collection('stores').where('ownerPhone', 'in', phoneVariants).limit(1).get(),
      adminDb.collection('stores').where('phone', 'in', phoneVariants).limit(1).get(),
    ]);

    const storeDoc =
      storeByNormSnap.docs[0] || storeByOwnerSnap.docs[0] || storeByPhoneSnap.docs[0];
    if (storeDoc) {
      const data = storeDoc.data() || {};
      const nameObj = data.name as { en?: string; kn?: string } | undefined;
      const displayName =
        firstNameOrShopName(nameObj?.en) ||
        firstNameOrShopName(data.storeName) ||
        firstNameOrShopName(data.ownerName);
      return NextResponse.json(
        { exists: true, displayName },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // 2. Bounded lookup on submitted/verified seller_onboarding drafts
    const onboardingSnap = await adminDb
      .collection('seller_onboarding')
      .where('verifiedPhone', 'in', phoneVariants)
      .limit(1)
      .get();

    if (!onboardingSnap.empty) {
      const data = onboardingSnap.docs[0].data() || {};
      const storeSetup = data.storeSetup as { storeNameEn?: string } | undefined;
      const status = String(data.status || '');
      if (['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(status)) {
        const displayName =
          firstNameOrShopName(storeSetup?.storeNameEn) ||
          firstNameOrShopName(data.ownerName);
        return NextResponse.json(
          { exists: true, displayName },
          { status: 200, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    return NextResponse.json(
      { exists: false, displayName: null },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    // Graceful non-blocking fallback so lookup issues never prevent login
    return NextResponse.json(
      { exists: false, displayName: null },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
