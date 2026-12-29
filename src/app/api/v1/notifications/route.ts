import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import {
  inferNotificationAudience,
  type NotificationAudience,
} from '@/lib/notifications/dispatcher.server';
import type { UserNotificationRecord } from '@/types/platform';

function parseAudienceParam(raw: unknown): NotificationAudience | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'customer' || val === 'seller' || val === 'admin') {
    return val;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const audienceFilter = parseAudienceParam(req.nextUrl.searchParams.get('audience'));
    const snap = await adminDb
      .collection('user_notifications')
      .where('uid', '==', identity.uid)
      .limit(100)
      .get();

    const sorted: UserNotificationRecord[] = snap.docs
      .map((d) => {
        const data = d.data() as Omit<UserNotificationRecord, 'id'>;
        const resolvedAudience = inferNotificationAudience({
          audience: data.audience,
          actionHref: data.actionHref,
          category: data.category,
          preferenceCategory: data.preferenceCategory,
        });
        return {
          id: d.id,
          ...data,
          audience: resolvedAudience,
        };
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const scoped = audienceFilter
      ? sorted.filter((n) => n.audience === audienceFilter)
      : sorted;

    // Defensive dedupe so duplicate historical docs for the same event never appear twice
    const seen = new Set<string>();
    const notifications: UserNotificationRecord[] = [];
    for (const n of scoped) {
      const key = `${n.audience || ''}|${n.referenceId || ''}|${(n.title || '').trim().toLowerCase()}`;
      if (n.referenceId && seen.has(key)) continue;
      if (n.referenceId) seen.add(key);
      notifications.push(n);
      if (notifications.length >= 50) break;
    }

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
      audience?: string;
    };

    if (body.markAllRead) {
      const audienceFilter = parseAudienceParam(body.audience);
      const snap = await adminDb
        .collection('user_notifications')
        .where('uid', '==', identity.uid)
        .where('read', '==', false)
        .limit(100)
        .get();
      const targetDocs = audienceFilter
        ? snap.docs.filter((d) => {
            const raw = d.data() as Partial<UserNotificationRecord>;
            return (
              inferNotificationAudience({
                audience: raw.audience,
                actionHref: raw.actionHref,
                category: raw.category,
                preferenceCategory: raw.preferenceCategory,
              }) === audienceFilter
            );
          })
        : snap.docs;
      if (targetDocs.length > 0) {
        const batch = adminDb.batch();
        targetDocs.forEach((d) => batch.update(d.ref, { read: true }));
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
