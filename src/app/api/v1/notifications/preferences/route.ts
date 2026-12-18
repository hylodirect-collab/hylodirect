import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity } from '@/lib/api/auth';
import { adminDb } from '@/lib/firebase/admin';
import { getUserNotificationPreferences } from '@/lib/notifications/dispatcher.server';
import {
  buildDefaultNotificationPreferences,
  NOTIFICATION_CATEGORY_CATALOG,
  type NotificationCategoryId,
  type NotificationChannel,
  type NotificationPreferencesRecord,
} from '@/types/notifications';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const preferences = await getUserNotificationPreferences(identity.uid);
    return NextResponse.json({
      preferences,
      catalog: NOTIFICATION_CATEGORY_CATALOG,
    });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications/preferences GET] error:', error);
    return NextResponse.json({ error: 'Could not load notification preferences.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as Partial<NotificationPreferencesRecord>;
    const current = await getUserNotificationPreferences(identity.uid);
    const defaults = buildDefaultNotificationPreferences(identity.uid);
    const nowIso = new Date().toISOString();

    const nextCategories = { ...current.categories };
    if (body.categories && typeof body.categories === 'object') {
      for (const meta of NOTIFICATION_CATEGORY_CATALOG) {
        const key = meta.id as NotificationCategoryId;
        if (typeof body.categories[key] === 'boolean') {
          nextCategories[key] = body.categories[key]!;
        }
      }
    }

    const nextChannels = { ...current.channels };
    if (body.channels && typeof body.channels === 'object') {
      for (const ch of ['push', 'inApp', 'email', 'sms'] as NotificationChannel[]) {
        if (typeof body.channels[ch] === 'boolean') {
          nextChannels[ch] = body.channels[ch]!;
        }
      }
    }

    const quietRaw = body.quietHours || current.quietHours || defaults.quietHours;
    const nextPrefs: NotificationPreferencesRecord = {
      uid: identity.uid,
      globalOptOut:
        typeof body.globalOptOut === 'boolean' ? body.globalOptOut : current.globalOptOut,
      categories: nextCategories,
      channels: nextChannels,
      quietHours: {
        enabled: Boolean(quietRaw.enabled),
        startTime: typeof quietRaw.startTime === 'string' && /^\d{2}:\d{2}$/.test(quietRaw.startTime) ? quietRaw.startTime : '22:00',
        endTime: typeof quietRaw.endTime === 'string' && /^\d{2}:\d{2}$/.test(quietRaw.endTime) ? quietRaw.endTime : '07:00',
        timezone: typeof quietRaw.timezone === 'string' && quietRaw.timezone ? quietRaw.timezone : 'Asia/Kolkata',
      },
      consentStatus:
        body.consentStatus === 'granted' || body.consentStatus === 'denied' || body.consentStatus === 'default'
          ? body.consentStatus
          : current.consentStatus,
      consentCapturedAt:
        body.consentStatus === 'granted' && current.consentStatus !== 'granted'
          ? nowIso
          : current.consentCapturedAt,
      updatedAt: nowIso,
    };

    await adminDb.collection('notification_preferences').doc(identity.uid).set(nextPrefs, { merge: true });
    return NextResponse.json({ ok: true, preferences: nextPrefs });
  } catch (error) {
    if (error instanceof ApiAuthenticationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    console.error('[notifications/preferences PUT] error:', error);
    return NextResponse.json({ error: 'Could not save notification preferences.' }, { status: 500 });
  }
}
