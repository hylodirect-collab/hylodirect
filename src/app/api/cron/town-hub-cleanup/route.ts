import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase/admin';
import { invalidateTownHubCache } from '@/lib/town-hub/store.server';
import {
  TOWN_HUB_MEDIA_GRACE_DAYS,
  TOWN_LISTINGS_COLLECTION,
  type TownListing,
} from '@/lib/town-hub/types';

export const dynamic = 'force-dynamic';

const DAY_MS = 24 * 60 * 60 * 1000;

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

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const mediaGraceCutoffIso = new Date(
      nowMs - TOWN_HUB_MEDIA_GRACE_DAYS * DAY_MS
    ).toISOString();

    // 1. Flip active listings past expiresAt to expired (bounded batch)
    const expSnap = await adminDb
      .collection(TOWN_LISTINGS_COLLECTION)
      .where('status', '==', 'active')
      .where('expiresAt', '<=', nowIso)
      .limit(200)
      .get();

    let expiredCount = 0;
    if (!expSnap.empty) {
      const batch = adminDb.batch();
      for (const doc of expSnap.docs) {
        batch.update(doc.ref, { status: 'expired', updatedAt: nowIso });
        expiredCount += 1;
      }
      await batch.commit();
    }

    // 2. Queue Cloudinary assets from expired/inactive listings past 14-day grace period
    let queuedMediaCount = 0;
    for (const staleStatus of ['expired', 'inactive'] as const) {
      const staleSnap = await adminDb
        .collection(TOWN_LISTINGS_COLLECTION)
        .where('status', '==', staleStatus)
        .where('expiresAt', '<=', mediaGraceCutoffIso)
        .limit(100)
        .get();

      if (staleSnap.empty) continue;

      const batch = adminDb.batch();
      let dirty = 0;
      for (const doc of staleSnap.docs) {
        const data = doc.data() as TownListing;
        if (data.mediaCleanupQueuedAt) continue;
        const images = Array.isArray(data.images) ? data.images : [];
        const publicIds = images
          .map((img) => (typeof img.publicId === 'string' ? img.publicId.trim() : ''))
          .filter((pid) => pid.startsWith('hylodirect/town-hub/'));
        const urls = images
          .filter((img) => typeof img.publicId === 'string' && img.publicId.startsWith('hylodirect/town-hub/'))
          .map((img) => img.src);

        if (publicIds.length > 0) {
          const queueRef = adminDb.collection('media_cleanup_queue').doc();
          batch.set(queueRef, {
            status: 'pending',
            source: 'town_hub_cron',
            listingId: doc.id,
            townId: data.townId,
            urls,
            publicIds,
            queuedAt: FieldValue.serverTimestamp(),
          });
          queuedMediaCount += publicIds.length;
        }
        batch.update(doc.ref, { mediaCleanupQueuedAt: nowIso });
        dirty += 1;
      }
      if (dirty > 0) await batch.commit();
    }

    // 3. Unpin any listing where isPinned == true && pinnedUntil <= now
    const unpinSnap = await adminDb
      .collection(TOWN_LISTINGS_COLLECTION)
      .where('isPinned', '==', true)
      .where('pinnedUntil', '<=', nowIso)
      .limit(200)
      .get();

    let unpinnedCount = 0;
    if (!unpinSnap.empty) {
      const batch = adminDb.batch();
      for (const doc of unpinSnap.docs) {
        batch.update(doc.ref, {
          isPinned: false,
          pinnedUntil: FieldValue.delete(),
          updatedAt: nowIso,
        });
        unpinnedCount += 1;
      }
      await batch.commit();
    }

    if (expiredCount > 0 || unpinnedCount > 0) {
      invalidateTownHubCache();
    }

    return NextResponse.json({
      ok: true,
      expiredCount,
      unpinnedCount,
      queuedMediaCount,
      checkedAt: nowIso,
    });
  } catch (error) {
    console.error('[cron/town-hub-cleanup] error:', error);
    return NextResponse.json(
      { error: 'Town Hub cleanup cron failed', code: 'CRON_FAILED' },
      { status: 500 }
    );
  }
}
