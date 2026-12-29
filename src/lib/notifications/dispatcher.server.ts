import { createHash } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import { FieldValue } from 'firebase-admin/firestore';
import { invalidateMemoryCachePrefix } from '@/lib/cache/ttl-memory-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import {
  buildDefaultNotificationPreferences,
  NOTIFICATION_CATEGORY_CATALOG,
  type NotificationCategoryId,
  type NotificationPreferencesRecord,
  type QuietHoursConfig,
} from '@/types/notifications';

const CATEGORY_META_MAP = new Map(NOTIFICATION_CATEGORY_CATALOG.map((c) => [c.id, c]));

export async function getUserNotificationPreferences(uid: string): Promise<NotificationPreferencesRecord> {
  const defaults = buildDefaultNotificationPreferences(uid);
  if (!uid) return defaults;
  const snap = await adminDb.collection('notification_preferences').doc(uid).get();
  if (!snap.exists) return defaults;
  const raw = snap.data() || {};
  return {
    ...defaults,
    ...raw,
    uid,
    globalOptOut: Boolean(raw.globalOptOut),
    categories: {
      ...defaults.categories,
      ...(typeof raw.categories === 'object' && raw.categories ? raw.categories : {}),
    },
    channels: {
      ...defaults.channels,
      ...(typeof raw.channels === 'object' && raw.channels ? raw.channels : {}),
    },
    quietHours: {
      ...defaults.quietHours,
      ...(typeof raw.quietHours === 'object' && raw.quietHours ? raw.quietHours : {}),
    },
  };
}

function parseMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function isWithinQuietHours(quiet: QuietHoursConfig, now = new Date()): boolean {
  if (!quiet.enabled) return false;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: quiet.timezone || 'Asia/Kolkata',
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const currentMin = hour * 60 + minute;
    const startMin = parseMinutes(quiet.startTime || '22:00');
    const endMin = parseMinutes(quiet.endTime || '07:00');
    if (startMin === endMin) return false;
    if (startMin < endMin) {
      return currentMin >= startMin && currentMin < endMin;
    }
    // Overnight quiet hours e.g. 22:00 -> 07:00
    return currentMin >= startMin || currentMin < endMin;
  } catch {
    return false;
  }
}

export function renderPersonalizedTemplate(
  template: string,
  tokens: Record<string, string | number | undefined>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const val = tokens[key];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

async function incrementCategoryMetric(
  category: NotificationCategoryId,
  field: 'sent' | 'delivered' | 'opened' | 'clicked' | 'converted' | 'suppressed' | 'failed' | 'deferred',
  delta = 1
): Promise<void> {
  if (delta <= 0) return;
  await adminDb
    .collection('notification_analytics')
    .doc(category)
    .set(
      {
        category,
        [field]: FieldValue.increment(delta),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    )
    .catch(() => undefined);
}

export type NotificationAudience = 'customer' | 'seller' | 'admin';

export function inferNotificationAudience(input: {
  audience?: string | null;
  actionHref?: string | null;
  category?: string | null;
  preferenceCategory?: string | null;
}): NotificationAudience {
  const explicit = String(input.audience || '').trim().toLowerCase();
  if (explicit === 'customer' || explicit === 'seller' || explicit === 'admin') {
    return explicit;
  }
  const href = String(input.actionHref || '').toLowerCase();
  if (href.includes('/admin')) return 'admin';
  if (href.includes('/vendor') || href.includes('/seller')) return 'seller';
  const cat = String(input.preferenceCategory || input.category || '').toLowerCase();
  if (cat === 'seller_onboarding' || cat === 'product_approvals' || cat === 'store_approval' || cat === 'product_moderation' || cat === 'sku_sync') {
    return 'seller';
  }
  return 'customer';
}

export interface DispatchNotificationInput {
  uid: string;
  audience?: NotificationAudience;
  category: NotificationCategoryId;
  title: string;
  message: string;
  notificationDocId?: string;
  referenceId?: string;
  actionHref?: string;
  critical?: boolean;
  dedupeKey?: string;
  tokens?: Record<string, string | number | undefined>;
  simulatedTime?: Date;
}

export interface DispatchNotificationOutcome {
  ok: boolean;
  status: 'delivered' | 'fallback_in_app' | 'deferred_quiet_hours' | 'suppressed_preference' | 'deduplicated';
  notificationId?: string;
  pushTokensTargeted: number;
  pushTokensSucceeded: number;
  prunedTokens: number;
}

export async function dispatchPersonalizedNotification(
  input: DispatchNotificationInput
): Promise<DispatchNotificationOutcome> {
  if (!input.uid) {
    return { ok: false, status: 'suppressed_preference', pushTokensTargeted: 0, pushTokensSucceeded: 0, prunedTokens: 0 };
  }

  const nowDate = input.simulatedTime || new Date();
  const nowIso = nowDate.toISOString();

  const resolvedAudience = inferNotificationAudience({
    audience: input.audience,
    actionHref: input.actionHref,
    category: input.category,
  });

  // 1. Optional deduplication guard (scoped by uid + audience + dedupeKey)
  if (input.dedupeKey) {
    const dedupeHash = createHash('sha256')
      .update(`${input.uid}:${resolvedAudience}:${input.dedupeKey}`)
      .digest('hex');
    const dedupeRef = adminDb.collection('notification_dedupe').doc(dedupeHash);
    const existing = await dedupeRef.get();
    if (existing.exists) {
      return { ok: true, status: 'deduplicated', pushTokensTargeted: 0, pushTokensSucceeded: 0, prunedTokens: 0 };
    }
    await dedupeRef.set({
      uid: input.uid,
      audience: resolvedAudience,
      dedupeKey: input.dedupeKey,
      createdAt: nowIso,
    });
  }

  // 2. Load recipient profile & preferences for personalization and consent checks
  const [userSnap, prefs] = await Promise.all([
    adminDb.collection('users').doc(input.uid).get(),
    getUserNotificationPreferences(input.uid),
  ]);
  const userName = String(userSnap.get('displayName') || userSnap.get('name') || 'there').split(' ')[0];
  const mergedTokens = {
    recipientName: userName,
    customerName: userName,
    sellerName: userName,
    ...(input.tokens || {}),
  };

  const finalTitle = renderPersonalizedTemplate(input.title, mergedTokens).trim();
  const finalMessage = renderPersonalizedTemplate(input.message, mergedTokens).trim();
  const meta = CATEGORY_META_MAP.get(input.category);
  const isCritical = Boolean(input.critical || meta?.critical);

  // 3. Preference gating (critical alerts are NEVER dropped silently)
  const categoryAllowed = prefs.categories[input.category] !== false;
  if (!isCritical && (prefs.globalOptOut || !categoryAllowed)) {
    await incrementCategoryMetric(input.category, 'suppressed', 1);
    await adminDb.collection('notification_delivery_logs').add({
      uid: input.uid,
      category: input.category,
      title: finalTitle,
      status: 'suppressed_preference',
      reason: prefs.globalOptOut ? 'global_opt_out' : 'category_disabled',
      createdAt: nowIso,
    });
    return {
      ok: true,
      status: 'suppressed_preference',
      pushTokensTargeted: 0,
      pushTokensSucceeded: 0,
      prunedTokens: 0,
    };
  }

  // 4. Write in-app notification mirror (always recorded if critical or inApp enabled)
  const legacyCategory =
    input.category === 'seller_onboarding'
      ? 'store_approval'
      : input.category === 'product_approvals'
        ? 'product_moderation'
        : input.category === 'orders' || input.category === 'delivery_updates'
          ? 'orders'
          : 'system';

  const safeDocId =
    typeof input.notificationDocId === 'string' &&
    input.notificationDocId.trim() &&
    !input.notificationDocId.includes('/')
      ? input.notificationDocId.trim().slice(0, 120)
      : '';
  const notifRef = safeDocId
    ? adminDb.collection('user_notifications').doc(safeDocId)
    : adminDb.collection('user_notifications').doc();
  const notifPayload = {
    uid: input.uid,
    audience: resolvedAudience,
    title: finalTitle,
    message: finalMessage,
    category: legacyCategory,
    preferenceCategory: input.category,
    referenceId: input.referenceId || '',
    actionHref: input.actionHref || (resolvedAudience === 'seller' ? '/en/vendor/dashboard' : resolvedAudience === 'admin' ? '/en/admin' : '/en/account/notifications'),
    priority: isCritical ? 'high' : 'normal',
    read: false,
    createdAt: nowIso,
  };
  if (safeDocId) {
    await notifRef.set(notifPayload, { merge: true });
  } else {
    await notifRef.set(notifPayload);
  }
  invalidateMemoryCachePrefix(`notif:${input.uid}:`);

  await incrementCategoryMetric(input.category, 'sent', 1);

  // 5. Quiet hours check for push channel (non-critical push deferred while in-app preserved)
  const quietActive = !isCritical && isWithinQuietHours(prefs.quietHours, nowDate);
  if (quietActive || (!isCritical && !prefs.channels.push)) {
    await incrementCategoryMetric(input.category, quietActive ? 'deferred' : 'delivered', 1);
    await adminDb.collection('notification_delivery_logs').add({
      uid: input.uid,
      notificationId: notifRef.id,
      category: input.category,
      title: finalTitle,
      status: quietActive ? 'deferred_quiet_hours' : 'fallback_in_app',
      createdAt: nowIso,
    });
    return {
      ok: true,
      status: quietActive ? 'deferred_quiet_hours' : 'fallback_in_app',
      notificationId: notifRef.id,
      pushTokensTargeted: 0,
      pushTokensSucceeded: 0,
      prunedTokens: 0,
    };
  }

  // 6. Fetch active FCM push tokens & dispatch with retries + stale token pruning
  const tokenSnap = await adminDb
    .collection('push_tokens')
    .where('uid', '==', input.uid)
    .where('isActive', '==', true)
    .limit(20)
    .get();

  const tokenDocs = tokenSnap.docs.filter((d) => typeof d.get('token') === 'string' && d.get('token'));
  if (tokenDocs.length === 0) {
    await incrementCategoryMetric(input.category, 'delivered', 1);
    await adminDb.collection('notification_delivery_logs').add({
      uid: input.uid,
      notificationId: notifRef.id,
      category: input.category,
      title: finalTitle,
      status: 'fallback_in_app',
      createdAt: nowIso,
    });
    return {
      ok: true,
      status: 'fallback_in_app',
      notificationId: notifRef.id,
      pushTokensTargeted: 0,
      pushTokensSucceeded: 0,
      prunedTokens: 0,
    };
  }

  let succeeded = 0;
  let pruned = 0;
  let finalPushStatus: 'delivered' | 'fallback_in_app' = 'fallback_in_app';

  try {
    const messaging = getMessaging();
    const tokens = tokenDocs.map((d) => String(d.get('token')));
    let attempt = 0;
    let response;
    while (attempt < 3) {
      try {
        response = await messaging.sendEachForMulticast({
          tokens,
          notification: {
            title: finalTitle,
            body: finalMessage,
          },
          data: {
            notificationId: notifRef.id,
            category: input.category,
            actionHref: input.actionHref || '/en',
            referenceId: input.referenceId || '',
          },
          webpush: {
            fcmOptions: {
              link: input.actionHref || '/en',
            },
          },
        });
        break;
      } catch (err) {
        attempt++;
        if (attempt >= 3) throw err;
        await new Promise((r) => setTimeout(r, 150 * attempt));
      }
    }

    if (response) {
      succeeded = response.successCount;
      const staleRefs: FirebaseFirestore.DocumentReference[] = [];
      response.responses.forEach((resp, idx) => {
        const code = resp.error?.code || '';
        if (
          !resp.success &&
          (code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token')
        ) {
          staleRefs.push(tokenDocs[idx].ref);
          pruned++;
        }
      });
      if (staleRefs.length > 0) {
        const b = adminDb.batch();
        staleRefs.forEach((ref) => b.update(ref, { isActive: false, prunedAt: nowIso }));
        await b.commit();
      }
      finalPushStatus = succeeded > 0 ? 'delivered' : 'fallback_in_app';
    }
  } catch (err) {
    console.warn('[dispatcher] Web Push fallback to in-app:', err instanceof Error ? err.message : err);
    await incrementCategoryMetric(input.category, 'failed', 1);
  }

  await incrementCategoryMetric(input.category, 'delivered', 1);
  await adminDb.collection('notification_delivery_logs').add({
    uid: input.uid,
    notificationId: notifRef.id,
    category: input.category,
    title: finalTitle,
    status: finalPushStatus,
    pushTokensTargeted: tokenDocs.length,
    pushTokensSucceeded: succeeded,
    prunedTokens: pruned,
    createdAt: nowIso,
  });

  return {
    ok: true,
    status: finalPushStatus,
    notificationId: notifRef.id,
    pushTokensTargeted: tokenDocs.length,
    pushTokensSucceeded: succeeded,
    prunedTokens: pruned,
  };
}

export interface NotifyOrderParticipantsInput {
  orderId: string;
  customerUid?: string;
  storeOwnerUid?: string;
  title: string;
  customerMessage: string;
  sellerMessage?: string;
  category?: 'orders' | 'delivery_updates';
  actionHref?: string;
  critical?: boolean;
  dedupeKey?: string;
}

export async function notifyOrderParticipants(
  input: NotifyOrderParticipantsInput
): Promise<void> {
  const recipients: Array<{
    uid: string;
    audience: NotificationAudience;
    message: string;
    actionHref: string;
  }> = [];
  if (input.customerUid) {
    recipients.push({
      uid: input.customerUid,
      audience: 'customer',
      message: input.customerMessage,
      actionHref: input.actionHref || '/en/orders',
    });
  }
  if (input.storeOwnerUid) {
    recipients.push({
      uid: input.storeOwnerUid,
      audience: 'seller',
      message: input.sellerMessage || input.customerMessage,
      actionHref: '/en/vendor/dashboard',
    });
  }
  const results = await Promise.allSettled(
    recipients.map((recipient) => {
      const eventKey = input.dedupeKey || `${input.orderId}_${input.title}`;
      const scopedDedupeKey = `${recipient.audience}_${eventKey}`;
      const docHash = createHash('sha256')
        .update(`${recipient.uid}:${recipient.audience}:${input.orderId}:${eventKey}`)
        .digest('hex')
        .slice(0, 32);
      return dispatchPersonalizedNotification({
        uid: recipient.uid,
        audience: recipient.audience,
        category: input.category || 'orders',
        title: input.title,
        message: recipient.message,
        notificationDocId: `ord_${recipient.audience}_${docHash}`,
        referenceId: input.orderId,
        actionHref: recipient.actionHref,
        critical: input.critical ?? true,
        dedupeKey: scopedDedupeKey,
      });
    })
  );
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      console.error('[orders/notification] Non-blocking notification failed:', {
        orderId: input.orderId,
        recipientUid: recipients[index].uid,
        error: result.reason,
      });
    }
  });
}
