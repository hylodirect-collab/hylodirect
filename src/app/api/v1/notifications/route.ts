import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import type { UserNotificationRecord } from '@/types/platform';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const snap = await adminDb
      .collection('user_notifications')
      .where('uid', '==', identity.uid)
      .limit(50)
      .get();

    const notifications: UserNotificationRecord[] = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<UserNotificationRecord, 'id'>) }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const unreadCount = notifications.filter((n) => !n.read).length;
    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications GET] error:', error);
    return NextResponse.json({ error: 'Could not load notifications.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json().catch(() => ({}))) as {
      notificationId?: string;
      markAllRead?: boolean;
    };

    if (body.markAllRead) {
      const snap = await adminDb
        .collection('user_notifications')
        .where('uid', '==', identity.uid)
        .where('read', '==', false)
        .limit(100)
        .get();
      if (!snap.empty) {
        const batch = adminDb.batch();
        snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
        await batch.commit();
      }
      return NextResponse.json({ ok: true });
    }

    if (body.notificationId && !body.notificationId.includes('/')) {
      const ref = adminDb.collection('user_notifications').doc(body.notificationId);
      const snap = await ref.get();
      if (snap.exists && snap.get('uid') === identity.uid) {
        await ref.update({ read: true });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications PATCH] error:', error);
    return NextResponse.json({ error: 'Could not update notifications.' }, { status: 500 });
  }
}
