import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as {
      notificationId?: string;
      event?: 'opened' | 'clicked' | 'converted';
    };
    const notificationId = typeof body.notificationId === 'string' ? body.notificationId.trim() : '';
    const event = body.event;
    if (!notificationId || notificationId.includes('/') || !event || !['opened', 'clicked', 'converted'].includes(event)) {
      return NextResponse.json({ error: 'Provide notificationId and event.' }, { status: 400 });
    }

    const notifRef = adminDb.collection('user_notifications').doc(notificationId);
    const snap = await notifRef.get();
    if (!snap.exists || snap.get('uid') !== identity.uid) {
      return NextResponse.json({ error: 'Notification not found.' }, { status: 404 });
    }

    const prefCategory = String(snap.get('preferenceCategory') || 'orders');
    const nowIso = new Date().toISOString();
    const batch = adminDb.batch();
    batch.update(notifRef, {
      read: true,
      ...(event === 'clicked' ? { clickedAt: nowIso } : {}),
      ...(event === 'opened' ? { openedAt: nowIso } : {}),
    });
    batch.set(
      adminDb.collection('notification_analytics').doc(prefCategory),
      {
        category: prefCategory,
        [event]: FieldValue.increment(1),
        updatedAt: nowIso,
      },
      { merge: true }
    );
    await batch.commit();

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications/track POST] error:', error);
    return NextResponse.json({ error: 'Could not record notification event.' }, { status: 500 });
  }
}
