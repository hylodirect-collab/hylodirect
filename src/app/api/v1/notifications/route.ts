import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import {
  invalidateMemoryCachePrefix,
  isFirestoreIndexError,
  withMemoryTtlCache,
} from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  inferNotificationAudience,
  type NotificationAudience,
} from '@/lib/notifications/dispatcher.server';
import type { UserNotificationRecord } from '@/types/platform';

const NOTIFICATION_CACHE_TTL_MS = 45_000;
const NOTIFICATION_LIST_LIMIT = 20;
const UNREAD_BADGE_LIMIT = 10;

function parseAudienceParam(raw: unknown): NotificationAudience | null {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'customer' || val === 'seller' || val === 'admin') {
    return val;
  }
  return null;
}

async function fetchUnreadBadgeCount(
  uid: string,
  audienceFilter: NotificationAudience | null
): Promise<number> {
  // Always start with a 1-read Firestore count() aggregation on (uid, read == false)
  const agg = await adminDb
    .collection('user_notifications')
    .where('uid', '==', uid)
    .where('read', '==', false)
    .count()
    .get();
  const totalUnread = Number(agg.data().count || 0);
  if (totalUnread === 0 || !audienceFilter) {
    return totalUnread;
  }

  // When audience-scoped and unread > 0, inspect at most 10 projected unread docs (never 50+)
  const snap = await adminDb
    .collection('user_notifications')
    .where('uid', '==', uid)
    .where('read', '==', false)
    .select('audience', 'actionHref', 'category', 'preferenceCategory')
    .limit(UNREAD_BADGE_LIMIT)
    .get();

  let scopedCount = 0;
  for (const d of snap.docs) {
    const raw = d.data() as Partial<UserNotificationRecord>;
    const resolvedAudience = inferNotificationAudience({
      audience: raw.audience,
      actionHref: raw.actionHref,
      category: raw.category,
      preferenceCategory: raw.preferenceCategory,
    });
    if (resolvedAudience === audienceFilter) scopedCount += 1;
  }
  return scopedCount;
}

async function fetchNotificationDocs(uid: string) {
  try {
    return await adminDb
      .collection('user_notifications')
      .where('uid', '==', uid)
      .orderBy('createdAt', 'desc')
      .limit(NOTIFICATION_LIST_LIMIT)
      .get();
  } catch (error) {
    if (!isFirestoreIndexError(error)) throw error;
    return await adminDb
      .collection('user_notifications')
      .where('uid', '==', uid)
      .limit(NOTIFICATION_LIST_LIMIT)
      .get();
  }
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const audienceFilter = parseAudienceParam(req.nextUrl.searchParams.get('audience'));
    const mode = req.nextUrl.searchParams.get('mode') === 'count' ? 'count' : 'list';
    const cacheKey = `notif:${identity.uid}:${audienceFilter || 'all'}:${mode}`;

    if (mode === 'count') {
      const unreadCount = await withMemoryTtlCache(
        cacheKey,
        { ttlMs: NOTIFICATION_CACHE_TTL_MS },
        () => fetchUnreadBadgeCount(identity.uid, audienceFilter)
      );
      return NextResponse.json(
        { unreadCount },
        {
          headers: {
            'Cache-Control': 'private, max-age=30',
          },
        }
      );
    }

    const payload = await withMemoryTtlCache(
      cacheKey,
      { ttlMs: NOTIFICATION_CACHE_TTL_MS },
      async () => {
        const snap = await fetchNotificationDocs(identity.uid);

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
          if (notifications.length >= NOTIFICATION_LIST_LIMIT) break;
        }

        const unreadCount = notifications.filter((n) => !n.read).length;
        return { notifications, unreadCount };
      }
    );

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'private, max-age=30',
      },
    });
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
        .limit(50)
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
      invalidateMemoryCachePrefix(`notif:${identity.uid}:`);
      return NextResponse.json({ ok: true });
    }

    if (body.notificationId && !body.notificationId.includes('/')) {
      const ref = adminDb.collection('user_notifications').doc(body.notificationId);
      const snap = await ref.get();
      if (snap.exists && snap.get('uid') === identity.uid) {
        await ref.update({ read: true });
        invalidateMemoryCachePrefix(`notif:${identity.uid}:`);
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
