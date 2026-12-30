import 'server-only';

import enMessages from '../../../messages/en.json';
import knMessages from '../../../messages/kn.json';
import { adminDb } from '@/lib/firebase/admin';
import {
  SERVICE_BUSINESSES_COLLECTION,
  SERVICE_LEADS_COLLECTION,
  type FitnessMember,
} from '@/lib/fitness/types';
import { formatYmdDisplay } from '@/lib/fitness/validation';
import { dispatchPersonalizedNotification } from '@/lib/notifications/dispatcher.server';
import { normalizeIndianPhoneDigits } from '@/lib/town-hub/validation';

export type FitnessMemberPushEvent =
  | 'activated'
  | 'renewed'
  | 'paused'
  | 'resumed'
  | 'cancelled';

export type EventRsvpPushEvent = 'confirmed' | 'cancelled';

type SupportedLocale = 'en' | 'kn';

interface ResolvedRecipient {
  uid: string;
  locale: SupportedLocale;
}

function resolveLocaleFromUserData(data: Record<string, unknown> | undefined): SupportedLocale {
  if (!data) return 'en';
  const raw = String(
    data.preferredLocale ?? data.preferredLanguage ?? data.locale ?? data.language ?? ''
  )
    .trim()
    .toLowerCase();
  return raw === 'kn' || raw.startsWith('kn-') ? 'kn' : 'en';
}

function formatTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');
}

function getPushDict(locale: SupportedLocale) {
  return locale === 'kn' ? knMessages.pushAlerts : enMessages.pushAlerts;
}

/**
 * Resolves a matched user UID + locale for a `fitness_members` doc without exposing PII.
 * 1. Prefers explicit `sourceLeadId -> service_leads/{id}.userUid` (1 doc read).
 * 2. Falls back to bounded `users` lookup by normalized 10-digit phone (`.limit(2)`),
 *    then E.164 `+91` `phoneNumber` only if empty.
 */
async function resolveMemberRecipient(member: FitnessMember): Promise<ResolvedRecipient | null> {
  if (member.sourceLeadId && !member.sourceLeadId.includes('/')) {
    const leadSnap = await adminDb
      .collection(SERVICE_LEADS_COLLECTION)
      .doc(member.sourceLeadId)
      .get();
    if (
      leadSnap.exists &&
      String(leadSnap.get('businessId') || '') === member.businessId
    ) {
      const leadUid = String(leadSnap.get('userUid') || '').trim();
      if (leadUid && !leadUid.includes('/')) {
        const userSnap = await adminDb.collection('users').doc(leadUid).get();
        return {
          uid: leadUid,
          locale: resolveLocaleFromUserData(
            userSnap.exists ? (userSnap.data() as Record<string, unknown>) : undefined
          ),
        };
      }
    }
  }

  const clean10 = normalizeIndianPhoneDigits(member.phone);
  if (!clean10) return null;

  let snap = await adminDb
    .collection('users')
    .where('phone', '==', clean10)
    .limit(2)
    .get();

  if (snap.empty) {
    snap = await adminDb
      .collection('users')
      .where('phoneNumber', '==', `+91${clean10}`)
      .limit(2)
      .get();
  }

  if (snap.empty) return null;

  // Prefer a verified-phone user doc when multiple docs match the same number.
  const chosen =
    snap.docs.find((d) => d.get('phoneVerified') === true) ?? snap.docs[0];
  return {
    uid: chosen.id,
    locale: resolveLocaleFromUserData(chosen.data() as Record<string, unknown>),
  };
}

async function resolveUserLocale(uid: string): Promise<SupportedLocale> {
  const userSnap = await adminDb.collection('users').doc(uid).get();
  return resolveLocaleFromUserData(
    userSnap.exists ? (userSnap.data() as Record<string, unknown>) : undefined
  );
}

/**
 * Fail-soft server-side FCM push (+ in-app mirror) on meaningful `fitness_members` transitions.
 * Never throws or blocks the primary membership write.
 */
export async function notifyFitnessMemberEvent(input: {
  event: FitnessMemberPushEvent;
  member: FitnessMember;
  gymName?: string;
  gymNameKn?: string;
}): Promise<void> {
  try {
    const recipient = await resolveMemberRecipient(input.member);
    if (!recipient) return;

    let gymNameEn = (input.gymName || '').trim();
    let gymNameKn = (input.gymNameKn || '').trim();

    // Only read the gym document when we have a confirmed recipient UID and no name was passed.
    if (!gymNameEn && input.member.businessId && !input.member.businessId.includes('/')) {
      const bizSnap = await adminDb
        .collection(SERVICE_BUSINESSES_COLLECTION)
        .doc(input.member.businessId)
        .get();
      if (bizSnap.exists) {
        gymNameEn = String(bizSnap.get('name') || '').trim();
        gymNameKn = gymNameKn || String(bizSnap.get('nameKn') || '').trim();
      }
    }

    const locale = recipient.locale;
    const dict = getPushDict(locale);
    const gymName =
      locale === 'kn' && gymNameKn ? gymNameKn : gymNameEn || (locale === 'kn' ? 'ನಿಮ್ಮ ಜಿಮ್' : 'your gym');
    const expiryDate = formatYmdDisplay(input.member.expiryDate, locale);
    const plan = input.member.planLabel || (locale === 'kn' ? 'ಸದಸ್ಯತ್ವ' : 'membership');
    const vars = { gymName, plan, expiryDate };

    let title = '';
    let message = '';
    let dedupeKey = '';
    const minuteBucket = new Date().toISOString().slice(0, 16);

    switch (input.event) {
      case 'activated':
        title = dict.gymActivatedTitle;
        message = formatTemplate(dict.gymActivatedBody, vars);
        dedupeKey = `gym_member_activated_${input.member.id}`;
        break;
      case 'renewed':
        title = dict.gymRenewedTitle;
        message = formatTemplate(dict.gymRenewedBody, vars);
        dedupeKey = `gym_member_renewed_${input.member.id}_${input.member.expiryDate}_${input.member.planLabel}`;
        break;
      case 'paused':
        title = dict.gymPausedTitle;
        message = formatTemplate(dict.gymPausedBody, vars);
        dedupeKey = `gym_member_paused_${input.member.id}_${minuteBucket}`;
        break;
      case 'resumed':
        title = dict.gymResumedTitle;
        message = formatTemplate(dict.gymResumedBody, vars);
        dedupeKey = `gym_member_resumed_${input.member.id}_${minuteBucket}`;
        break;
      case 'cancelled':
        title = dict.gymCancelledTitle;
        message = formatTemplate(dict.gymCancelledBody, vars);
        dedupeKey = `gym_member_cancelled_${input.member.id}`;
        break;
    }

    await dispatchPersonalizedNotification({
      uid: recipient.uid,
      audience: 'customer',
      category: 'support_help',
      title,
      message,
      referenceId: input.member.id,
      actionHref: `/${locale}/account`,
      critical: false,
      dedupeKey,
    });
  } catch (error) {
    console.warn(
      '[membership-alerts] Non-fatal fitness member notification error:',
      error instanceof Error ? error.message : error
    );
  }
}

/**
 * Fail-soft server-side FCM push (+ in-app mirror) on Town Hub Event RSVP creation/cancellation.
 * Never throws or blocks the primary RSVP transaction.
 */
export async function notifyEventRsvpChange(input: {
  event: EventRsvpPushEvent;
  uid: string;
  eventId: string;
  eventTitle: string;
  passCode?: string;
}): Promise<void> {
  try {
    const uid = (input.uid || '').trim();
    if (!uid || uid.includes('/')) return;

    const locale = await resolveUserLocale(uid);
    const dict = getPushDict(locale);
    const eventTitle =
      (input.eventTitle || '').trim() || (locale === 'kn' ? 'ಸ್ಥಳೀಯ ಕಾರ್ಯಕ್ರಮ' : 'Town Event');
    const vars = {
      eventTitle,
      passCode: (input.passCode || '').trim(),
    };
    const minuteBucket = new Date().toISOString().slice(0, 16);

    const isConfirmed = input.event === 'confirmed';
    const title = isConfirmed ? dict.rsvpConfirmedTitle : dict.rsvpCancelledTitle;
    const message = formatTemplate(
      isConfirmed ? dict.rsvpConfirmedBody : dict.rsvpCancelledBody,
      vars
    );
    const dedupeKey = isConfirmed
      ? `event_rsvp_confirmed_${input.eventId}_${vars.passCode}`
      : `event_rsvp_cancelled_${input.eventId}_${minuteBucket}`;

    await dispatchPersonalizedNotification({
      uid,
      audience: 'customer',
      category: 'support_help',
      title,
      message,
      referenceId: input.eventId,
      actionHref: `/${locale}/account`,
      critical: false,
      dedupeKey,
    });
  } catch (error) {
    console.warn(
      '[membership-alerts] Non-fatal event RSVP notification error:',
      error instanceof Error ? error.message : error
    );
  }
}
