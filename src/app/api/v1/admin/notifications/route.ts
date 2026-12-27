import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireAdminRole, requireApiIdentity } from '@/lib/api/auth';
import { getCallerAdminPermissions } from '@/lib/auth/admin-permissions.server';
import { adminDb } from '@/lib/firebase/admin';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import { NOTIFICATION_CATEGORY_CATALOG, type NotificationCategoryId } from '@/types/notifications';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole, permissions } = await getCallerAdminPermissions(identity);
    if (!permissions.canManageSettings && !permissions.canApproveStores && !permissions.canManageUsers) {
      throw new ApiAuthenticationError(
        `Your admin role (${subRole}) does not have permission to view notification analytics.`,
        403,
        'ADMIN_PERMISSION_DENIED'
      );
    }

    const [analyticsSnap, prefsSnap, logsSnap, tokensSnap] = await Promise.all([
      adminDb.collection('notification_analytics').limit(50).get(),
      adminDb.collection('notification_preferences').limit(100).get(),
      adminDb
        .collection('notification_delivery_logs')
        .orderBy('createdAt', 'desc')
        .limit(50)
        .get()
        .catch(() => ({ docs: [] })),
      adminDb.collection('push_tokens').where('isActive', '==', true).limit(100).get(),
    ]);

    const optOutByCategory: Record<string, number> = {};
    let globalOptOutCount = 0;
    for (const p of prefsSnap.docs) {
      if (p.get('globalOptOut') === true) globalOptOutCount++;
      const cats = (p.get('categories') || {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(cats)) {
        if (v === false) {
          optOutByCategory[k] = (optOutByCategory[k] || 0) + 1;
        }
      }
    }

    const analyticsById = new Map(analyticsSnap.docs.map((d) => [d.id, d.data()]));
    const categoryStats = NOTIFICATION_CATEGORY_CATALOG.map((meta) => {
      const a = analyticsById.get(meta.id) || {};
      const sent = Number(a.sent || 0);
      const delivered = Number(a.delivered || 0);
      const opened = Number(a.opened || 0);
      const clicked = Number(a.clicked || 0);
      const converted = Number(a.converted || 0);
      const suppressed = Number(a.suppressed || 0);
      const deferred = Number(a.deferred || 0);
      const failed = Number(a.failed || 0);
      const totalPrefs = Math.max(1, prefsSnap.size);
      const optedOut = optOutByCategory[meta.id] || 0;
      return {
        category: meta.id,
        label: meta.labelEn,
        critical: Boolean(meta.critical),
        sent,
        delivered,
        opened,
        clicked,
        converted,
        suppressed,
        deferred,
        failed,
        openRatePct: sent > 0 ? Math.round((opened / sent) * 1000) / 10 : 0,
        clickRatePct: sent > 0 ? Math.round((clicked / sent) * 1000) / 10 : 0,
        optOutRatePct: prefsSnap.size > 0 ? Math.round((optedOut / totalPrefs) * 1000) / 10 : 0,
      };
    });

    return NextResponse.json({
      summary: {
        activePushTokens: tokensSnap.size,
        usersWithPreferences: prefsSnap.size,
        globalOptOutCount,
      },
      categoryStats,
      recentLogs: logsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/notifications GET] error:', error);
    return NextResponse.json({ error: 'Could not load notification analytics.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    requireAdminRole(identity);
    const { subRole } = await getCallerAdminPermissions(identity);
    if (subRole === 'analyst') {
      return NextResponse.json(
        { error: 'Read-only Admin Analyst cannot send notifications.', code: 'ADMIN_PERMISSION_DENIED' },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      audience?: 'customers' | 'vendors' | 'admins' | 'user';
      targetUid?: string;
      category?: NotificationCategoryId;
      title?: string;
      message?: string;
      actionHref?: string;
      critical?: boolean;
    };

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 400) : '';
    const category = body.category || 'offers_promotions';
    if (!title || !message) {
      return NextResponse.json({ error: 'Title and message are required.' }, { status: 400 });
    }

    let targetUids: string[] = [];
    if (body.audience === 'user' && body.targetUid) {
      targetUids = [body.targetUid];
    } else {
      const usersSnap = await adminDb.collection('users').limit(300).get();
      targetUids = usersSnap.docs
        .filter((d) => {
          const roles = Array.isArray(d.get('roles')) ? (d.get('roles') as string[]) : [String(d.get('role') || 'customer')];
          if (body.audience === 'vendors') return roles.includes('vendor');
          if (body.audience === 'admins') return roles.includes('admin');
          return roles.includes('customer');
        })
        .map((d) => d.id);
    }

    const outcomes = await Promise.all(
      targetUids.slice(0, 100).map((uid) =>
        dispatchPersonalizedNotification({
          uid,
          category,
          title,
          message,
          actionHref: body.actionHref || '/en',
          critical: Boolean(body.critical),
        })
      )
    );

    const summary = outcomes.reduce(
      (acc, o) => {
        acc[o.status] = (acc[o.status] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>
    );

    return NextResponse.json({ ok: true, targetedCount: targetUids.slice(0, 100).length, summary });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[admin/notifications POST] error:', error);
    return NextResponse.json({ error: 'Could not dispatch notifications.' }, { status: 500 });
  }
}
