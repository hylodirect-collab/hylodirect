import 'server-only';

import { adminDb } from '@/lib/firebase/admin';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';

export type AdminStoreAlertKind =
  | 'new_store_submitted'
  | 'onboarding_submitted'
  | 'store_changes';

export async function notifyAdminsStoreEvent(input: {
  storeId: string;
  kind: AdminStoreAlertKind;
  title: string;
  message: string;
  actionHref?: string;
}): Promise<void> {
  try {
    const [primarySnap, multiRoleSnap] = await Promise.all([
      adminDb.collection('users').where('role', '==', 'admin').limit(20).get(),
      adminDb.collection('users').where('roles', 'array-contains', 'admin').limit(20).get(),
    ]);

    const adminIds = Array.from(
      new Set([
        ...primarySnap.docs.map((doc) => doc.id),
        ...multiRoleSnap.docs.map((doc) => doc.id),
      ])
    ).slice(0, 20);

    if (adminIds.length === 0) return;

    const actionHref =
      input.actionHref ||
      (input.kind === 'store_changes'
        ? '/en/admin?tab=stores&filter=CHANGES_REQUESTED'
        : '/en/admin?tab=stores&filter=NEEDS_REVIEW');

    await Promise.allSettled(
      adminIds.map((uid) =>
        dispatchPersonalizedNotification({
          uid,
          audience: 'admin',
          category: 'seller_onboarding',
          notificationDocId: `store_alert_${input.kind}_${input.storeId}_${uid}`,
          title: input.title,
          message: input.message,
          referenceId: input.storeId,
          actionHref,
          critical: true,
        })
      )
    );
  } catch (error) {
    console.error('[notifyAdminsStoreEvent] Failed non-fatally:', error);
  }
}
