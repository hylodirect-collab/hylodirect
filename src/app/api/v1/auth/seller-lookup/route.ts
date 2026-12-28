import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';
import { enforceRateLimit, getClientIp } from '@/lib/api/rate-limit';
import { adminDb } from '@/lib/firebase/admin';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 20;
const RETRY_AFTER_SECONDS = String(Math.ceil(RATE_WINDOW_MS / 1000));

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
    await enforceRateLimit({
      scope: 'seller_lookup',
      key: ip,
      limit: RATE_MAX_REQUESTS,
      windowMs: RATE_WINDOW_MS,
      errorMessage: 'Too many requests. Please try again in a few minutes.',
    });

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
  } catch (err) {
    if (err instanceof ApiAuthenticationError && err.status === 429) {
      return NextResponse.json(
        { exists: false, displayName: null, rateLimited: true },
        {
          status: 429,
          headers: { 'Cache-Control': 'no-store', 'Retry-After': RETRY_AFTER_SECONDS },
        }
      );
    }
    // Graceful non-blocking fallback so lookup issues never prevent login
    return NextResponse.json(
      { exists: false, displayName: null },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
