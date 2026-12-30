import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { requireApiIdentity } from '@/lib/api/auth';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  isValidKarnatakaPin,
  normalizeKarnatakaTown,
} from '@/lib/towns/karnataka';
import { getTownPromoStatus, TOWNS_COLLECTION } from '@/lib/towns/towns.server';

export const dynamic = 'force-dynamic';

function hashContact(raw: string): string {
  return createHash('sha256').update(raw.trim().toLowerCase()).digest('hex').slice(0, 24);
}

/**
 * Single point-read endpoint exposing live remaining Launch Partner promo spots
 * for a given canonical town.
 */
export async function GET(req: NextRequest) {
  try {
    const rawTownId = (req.nextUrl.searchParams.get('townId') || '').trim();
    if (!rawTownId) {
      return NextResponse.json({ error: 'townId is required.' }, { status: 400 });
    }
    const status = await getTownPromoStatus(rawTownId);
    return NextResponse.json(status, {
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch (error) {
    console.error('[towns/interest GET] error:', error);
    return NextResponse.json(
      { error: 'Could not load town launch status.' },
      { status: 500 }
    );
  }
}

/**
 * Idempotent buyer Notify-Me endpoint.
 * Deduplicates by authenticated uid (or SHA-256 hash of normalized phone/email)
 * under `system_limits/town_interest_<townId>_<hash>` so repeated taps never inflate counts.
 */
export async function POST(req: NextRequest) {
  try {
    const globalConfig = await getGlobalConfig();
    if (!globalConfig.launch.emptyTownBuyerActions.notifyMeEnabled) {
      return NextResponse.json(
        { error: 'Town launch notifications are currently disabled.', code: 'NOTIFY_DISABLED' },
        { status: 403 }
      );
    }

    const identity = await requireApiIdentity(req).catch(() => null);
    const body = (await req.json().catch(() => ({}))) as {
      townId?: unknown;
      townName?: unknown;
      district?: unknown;
      pinCode?: unknown;
      phoneOrEmail?: unknown;
    };

    const norm = normalizeKarnatakaTown({
      townId: typeof body.townId === 'string' ? body.townId : null,
      townName: typeof body.townName === 'string' ? body.townName : null,
      district: typeof body.district === 'string' ? body.district : null,
      pinCode: typeof body.pinCode === 'string' ? body.pinCode : null,
    });

    if (!norm.valid || !norm.townId) {
      return NextResponse.json(
        { error: 'Please select a valid Karnataka town.', code: 'INVALID_TOWN' },
        { status: 400 }
      );
    }

    if (norm.pinCode && !isValidKarnatakaPin(norm.pinCode)) {
      return NextResponse.json(
        { error: 'Please enter a valid 6-digit Karnataka PIN code (560001-591346).', code: 'INVALID_PIN' },
        { status: 400 }
      );
    }

    const rawContact =
      typeof body.phoneOrEmail === 'string' ? body.phoneOrEmail.trim().slice(0, 160) : '';
    const dedupeSource = identity?.uid
      ? `uid:${identity.uid}`
      : rawContact
        ? `contact:${rawContact.toLowerCase()}`
        : '';

    if (!dedupeSource) {
      return NextResponse.json(
        {
          error: 'Sign in or enter your phone number / email to be notified.',
          code: 'CONTACT_REQUIRED',
        },
        { status: 400 }
      );
    }

    const contactHash = hashContact(dedupeSource);
    const dedupeRef = adminDb
      .collection('system_limits')
      .doc(`town_interest_${norm.townId}_${contactHash}`);
    const townRef = adminDb.collection(TOWNS_COLLECTION).doc(norm.townId);
    const nowIso = new Date().toISOString();

    const outcome = await adminDb.runTransaction(async (tx) => {
      const [dedupeSnap, townSnap] = await Promise.all([
        tx.get(dedupeRef),
        tx.get(townRef),
      ]);

      if (dedupeSnap.exists) {
        const count = townSnap.exists
          ? Math.max(0, Math.floor(Number(townSnap.get('interestCount')) || 0))
          : 0;
        return { alreadyRegistered: true, interestCount: count };
      }

      tx.set(dedupeRef, {
        townId: norm.townId,
        contactHash,
        authenticated: Boolean(identity?.uid),
        ...(norm.pinCode ? { pinCode: norm.pinCode } : {}),
        createdAt: nowIso,
      });

      if (townSnap.exists) {
        tx.update(townRef, {
          interestCount: FieldValue.increment(1),
          updatedAt: nowIso,
        });
        const prev = Math.max(0, Math.floor(Number(townSnap.get('interestCount')) || 0));
        return { alreadyRegistered: false, interestCount: prev + 1 };
      }

      tx.set(townRef, {
        townId: norm.townId,
        name: norm.name || norm.townId,
        district: norm.district || '',
        state: 'Karnataka',
        status: 'open_for_sellers',
        launchedAt: null,
        activeStoreCount: 0,
        promoSlotsClaimed: 0,
        interestCount: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      return { alreadyRegistered: false, interestCount: 1 };
    });

    return NextResponse.json({
      ok: true,
      townId: norm.townId,
      townName: norm.name || norm.townId,
      alreadyRegistered: outcome.alreadyRegistered,
      interestCount: outcome.interestCount,
    });
  } catch (error) {
    console.error('[towns/interest POST] error:', error);
    return NextResponse.json(
      { error: 'Could not save your launch alert request.' },
      { status: 500 }
    );
  }
}
