import { NextRequest, NextResponse } from 'next/server';
import { doc, increment, setDoc } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase/client';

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
    const body = (await req.json()) as {
      offerId?: string;
      event?: TrackEventType;
      audience?: string;
      placement?: string;
    };

    const offerId = (body.offerId || '').trim();
    const event = body.event;

    if (!offerId || !event || offerId.startsWith('fallback-')) {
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

    await setDoc(
      doc(clientDb, 'promotional_offer_stats', statDocId),
      {
        offerId,
        date: dateStr,
        audience: body.audience || 'customer',
        placement: body.placement || 'customer_landing_carousel',
        [metricField]: increment(1),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('[offers/track] error:', error);
    // Never fail UX on analytics write error
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
