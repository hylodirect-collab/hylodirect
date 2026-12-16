import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { ApiAuthenticationError, requireSameOrigin } from '@/lib/api/auth';

type TrackEventType =
  | 'impression'
  | 'click'
  | 'signup'
  | 'onboarding_start'
  | 'verification_complete'
  | 'plan_upgrade';

function getTodayIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffsetMs);
  return istDate.toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  try {
    requireSameOrigin(req);
    const body = (await req.json()) as {
      offerId?: string;
      event?: TrackEventType;
      audience?: string;
      placement?: string;
    };

    const offerId = (body.offerId || '').trim();
    const event = body.event;

    if (!offerId || offerId.includes('/') || offerId.length > 150 || !event || offerId.startsWith('fallback-')) {
      return NextResponse.json({ ok: true, skipped: true }, { status: 200 });
    }

    const fieldMap: Record<TrackEventType, string> = {
      impression: 'impressions',
      click: 'clicks',
      signup: 'signups',
      onboarding_start: 'onboardingStarts',
      verification_complete: 'verificationsCompleted',
      plan_upgrade: 'planUpgrades',
    };

    const metricField = fieldMap[event];
    if (!metricField) {
      return NextResponse.json({ ok: false, error: 'Invalid event type' }, { status: 400 });
    }

    const dateStr = getTodayIST();
    const statDocId = `${offerId}_${dateStr}`;

    await adminDb
      .collection('promotional_offer_stats')
      .doc(statDocId)
      .set(
      {
        offerId,
        date: dateStr,
        audience: body.audience || 'customer',
        placement: body.placement || 'customer_landing_carousel',
        [metricField]: FieldValue.increment(1),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[offers/track] error:', error);
    // Never fail UX on analytics write error
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
