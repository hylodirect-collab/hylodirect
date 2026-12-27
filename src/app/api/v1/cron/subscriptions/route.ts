import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { CACHE_TAGS, collectCursorBatches, revalidateCacheTags } from '@/lib/cache/firestore-cache.server';
import { getDefaultSubscriptionPlan } from '@/lib/platform/plans.server';

export async function GET(req: NextRequest) {
  try {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (!cronSecret) {
      return NextResponse.json(
        { error: 'CRON_SECRET is not configured.', code: 'CRON_NOT_CONFIGURED' },
        { status: 500 }
      );
    }
    const authHeader = req.headers.get('authorization') || '';
    const expected = Buffer.from(`Bearer ${cronSecret}`, 'utf8');
    const provided = Buffer.from(authHeader, 'utf8');
    if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
      return NextResponse.json({ error: 'Unauthorized cron call' }, { status: 401 });
    }

    const nowIso = new Date().toISOString();
    const defaultPlan = await getDefaultSubscriptionPlan();
    const boostedDocs = await collectCursorBatches(
      adminDb.collection('stores').where('searchBoostWeight', '>', 1),
      { batchSize: 50, maxDocs: 200 }
    );
    let expiredCount = 0;

    for (const docSnap of boostedDocs) {
      const data = docSnap.data();
      const snap = data.snapshotLimits;
      if (!snap?.graceUntil) continue;

      if (String(snap.graceUntil) <= nowIso && Number(data.searchBoostWeight || 1) > 1) {
        await docSnap.ref.set(
          {
            subscriptionPlanId: defaultPlan.id,
            searchBoostWeight: defaultPlan.searchBoostWeight,
            snapshotLimits: {
              ...snap,
              planId: defaultPlan.id,
              planNameEn: defaultPlan.nameEn,
              maxItems: defaultPlan.maxItems,
              searchBoostWeight: defaultPlan.searchBoostWeight,
            },
            updatedAt: nowIso,
          },
          { merge: true }
        );
        expiredCount++;
      }
    }

    if (expiredCount > 0) {
      revalidateCacheTags([CACHE_TAGS.STORES, CACHE_TAGS.CITY_CATALOG, CACHE_TAGS.ADMIN_OVERVIEW]);
    }

    return NextResponse.json({ ok: true, expiredCount, checkedAt: nowIso });
  } catch (error) {
    console.error('Subscription cron error:', error);
    return NextResponse.json({ error: 'Subscription cron failed' }, { status: 500 });
  }
}