import { NextRequest, NextResponse } from 'next/server';
import { ApiAuthenticationError, requireApiIdentity, requireStoreOwnerRole } from '@/lib/api/auth';
import {
  CACHE_TAGS,
  cityCatalogTag,
  getCachedCities,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { adminDb } from '@/lib/firebase/admin';
import { isValidGoogleMapsUrl } from '@/lib/maps';
import { notifyAdminsStoreEvent } from '@/lib/notifications/admin-alerts.server';
import {
  isValidDisplayTemplate,
  isValidTemplateAccent,
  normalizeDisplayTemplate,
  normalizeTemplateAccent,
} from '@/lib/store/display-templates';
import { normalizeStoreThemeConfig, sanitizeSafeImageUrl } from '@/lib/store/theme-guardrails';
import { findInlineBase64ImagePath, INLINE_BASE64_IMAGE_ERROR } from '@/lib/media/image-guard';
import { getConfiguredCloudinaryCloudName, isTrustedCloudinaryUrl } from '@/lib/payments/upi';
import {
  computeNextScheduledOpenAt,
  evaluateStoreAvailability,
  formatScheduleSummary,
  validateWeeklySchedule,
} from '@/lib/store/schedule';
import {
  computeRushResumeAtIso,
  isValidRushPauseDuration,
  isValidStoreRushMode,
  type RushPauseDuration,
} from '@/lib/store/rush-mode';
import type { StoreManualOverride, StoreWeeklySchedule } from '@/types/catalog';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[vendor/dashboard] Request failed:', error);
  return NextResponse.json({ error: 'Could not load or update your store.' }, { status: 500 });
}

async function requireVendorOrAdmin(req: NextRequest) {
  const identity = await requireApiIdentity(req);
  requireStoreOwnerRole(identity);
  return identity;
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireVendorOrAdmin(req);
    const [storeSnapshot, cachedCities, ordersSnap] = await Promise.all([
      adminDb.collection('stores').doc(identity.uid).get(),
      getCachedCities(),
      adminDb
        .collection('orders')
        .where('storeId', '==', identity.uid)
        .limit(25)
        .get()
        .catch(() => null),
    ]);

    const recentRatings = (ordersSnap?.docs || [])
      .map((docSnap) => {
        const d = docSnap.data() || {};
        const r = d.rating && typeof d.rating === 'object' ? (d.rating as Record<string, unknown>) : null;
        const stars = Number(r?.stars || 0);
        if (!r || !Number.isInteger(stars) || stars < 1 || stars > 5) return null;
        return {
          orderId: docSnap.id,
          stars,
          ...(typeof r.comment === 'string' && r.comment.trim() ? { comment: r.comment.trim().slice(0, 240) } : {}),
          ratedAt: typeof r.ratedAt === 'string' ? r.ratedAt : '',
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => Date.parse(b.ratedAt || '') - Date.parse(a.ratedAt || ''))
      .slice(0, 5);

    return NextResponse.json(
      {
        store: storeSnapshot.exists
          ? { id: storeSnapshot.id, ...storeSnapshot.data() }
          : null,
        recentRatings,
        cities: cachedCities.filter((city) => city.isActive !== false),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireVendorOrAdmin(req);
    const body = (await req.json()) as Record<string, unknown>;
    const name =
      typeof body.name === 'object' && body.name !== null
        ? (body.name as { en?: unknown; kn?: unknown })
        : {};
    const cityId = typeof body.cityId === 'string' ? body.cityId.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const upiId = typeof body.upiId === 'string' ? body.upiId.trim() : '';
    const pincodes = Array.isArray(body.pincodes)
      ? body.pincodes.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter(Boolean)
      : [];
    const city = cityId ? await adminDb.collection('cities').doc(cityId).get() : null;

    if (
      typeof name.en !== 'string' ||
      !name.en.trim() ||
      typeof name.kn !== 'string' ||
      !phone ||
      !upiId ||
      !city?.exists ||
      city.get('isActive') !== true ||
      pincodes.length === 0 ||
      pincodes.length > 20 ||
      pincodes.some((value) => !/^\d{6}$/.test(value))
    ) {
      return NextResponse.json({ error: 'Provide valid store details and an active city.' }, { status: 400 });
    }

    const numericFields = ['deliveryFee', 'freeDeliveryMinCart', 'minOrderValue', 'pickupPrepMinutes'] as const;
    const numericValues: Record<(typeof numericFields)[number], number> = {
      deliveryFee: Number(body.deliveryFee),
      freeDeliveryMinCart: Number(body.freeDeliveryMinCart),
      minOrderValue: Number(body.minOrderValue),
      pickupPrepMinutes: Number(body.pickupPrepMinutes),
    };
    if (
      numericFields.some((field) => !Number.isFinite(numericValues[field]) || numericValues[field] < 0) ||
      typeof body.hasOwnDelivery !== 'boolean' ||
      typeof body.systemDeliveryEnabled !== 'boolean' ||
      typeof body.selfPickupEnabled !== 'boolean'
    ) {
      return NextResponse.json({ error: 'Provide valid fulfillment settings.' }, { status: 400 });
    }

    let validatedSchedule: StoreWeeklySchedule | undefined;
    if (body.schedule !== undefined && body.schedule !== null) {
      const check = validateWeeklySchedule(body.schedule);
      if (!check.valid || !check.schedule) {
        return NextResponse.json({ error: check.error || 'Invalid store schedule.' }, { status: 400 });
      }
      validatedSchedule = check.schedule;
    }

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const existing = await storeRef.get();
    const now = new Date().toISOString();
    const placeInput =
      typeof body.place === 'object' && body.place !== null
        ? (body.place as Record<string, unknown>)
        : {};
    const derivedHours =
      validatedSchedule?.enabled
        ? formatScheduleSummary(validatedSchedule, 'en')
        : '';
    const liveData = existing.exists ? existing.data() || {} : {};
    const existingPlace =
      liveData.place && typeof liveData.place === 'object'
        ? (liveData.place as Record<string, unknown>)
        : {};
    const rawMapsUrl =
      typeof placeInput.googleMapsUrl === 'string' ? placeInput.googleMapsUrl.trim().slice(0, 500) : '';
    if (rawMapsUrl && !isValidGoogleMapsUrl(rawMapsUrl)) {
      return NextResponse.json(
        {
          error: 'Use a valid https:// Google Maps link (maps.app.goo.gl, google.com/maps, or maps.google.com).',
          code: 'INVALID_MAPS_URL',
        },
        { status: 400 }
      );
    }
    const place = {
      ...existingPlace,
      addressLine: typeof placeInput.addressLine === 'string' ? placeInput.addressLine.slice(0, 300) : '',
      landmark: typeof placeInput.landmark === 'string' ? placeInput.landmark.slice(0, 200) : '',
      openingHours:
        derivedHours ||
        (typeof placeInput.openingHours === 'string' ? placeInput.openingHours.slice(0, 100) : ''),
      googleMapsUrl: rawMapsUrl,
    };
    const existingBank =
      liveData.bankDetails && typeof liveData.bankDetails === 'object'
        ? (liveData.bankDetails as Record<string, unknown>)
        : null;
    const bankDetailsPatch = (() => {
      if (typeof body.bankDetails !== 'object' || body.bankDetails === null) return {};
      const b = body.bankDetails as Record<string, unknown>;
      const holder = typeof b.accountHolderName === 'string' ? b.accountHolderName.trim().slice(0, 80) : '';
      const rawAcct = typeof b.accountNumber === 'string' ? b.accountNumber.trim() : '';
      const acctDigits = rawAcct.replace(/\D/g, '');
      const ifsc = typeof b.ifsc === 'string' ? b.ifsc.trim().toUpperCase().slice(0, 11) : '';
      const bankName = typeof b.bankName === 'string' ? b.bankName.trim().slice(0, 60) : '';
      if (!holder || !ifsc || acctDigits.length < 4) return {};
      const masked = `••••${acctDigits.slice(-4)}`;
      const nextBank = {
        accountHolderName: holder,
        accountNumberMasked: masked,
        ifsc,
        bankName,
      };
      if (
        existingBank &&
        String(existingBank.accountHolderName || '') === nextBank.accountHolderName &&
        String(existingBank.accountNumberMasked || '') === nextBank.accountNumberMasked &&
        String(existingBank.ifsc || '') === nextBank.ifsc &&
        String(existingBank.bankName || '') === nextBank.bankName
      ) {
        return {};
      }
      return { bankDetails: nextBank };
    })();

    const cloudName = getConfiguredCloudinaryCloudName();
    let upiQrPatch: { upiQrImageUrl?: string } = {};
    if (body.upiQrImageUrl !== undefined) {
      if (typeof body.upiQrImageUrl !== 'string') {
        return NextResponse.json(
          { error: 'Invalid UPI QR image URL.', code: 'INVALID_UPI_QR_URL' },
          { status: 400 }
        );
      }
      const cleanQr = body.upiQrImageUrl.trim();
      if (cleanQr && !isTrustedCloudinaryUrl(cleanQr, cloudName)) {
        return NextResponse.json(
          {
            error: 'Shop UPI QR must be uploaded through HyloDirect media uploader.',
            code: 'INVALID_UPI_QR_URL',
          },
          { status: 400 }
        );
      }
      upiQrPatch = { upiQrImageUrl: cleanQr };
    }

    const base64Hit =
      findInlineBase64ImagePath(body.logoUrl, 'logoUrl') ||
      findInlineBase64ImagePath(body.bannerUrl, 'bannerUrl') ||
      findInlineBase64ImagePath(body.theme, 'theme');
    if (base64Hit) {
      return NextResponse.json(
        { error: INLINE_BASE64_IMAGE_ERROR, code: 'INLINE_BASE64_NOT_ALLOWED', field: base64Hit },
        { status: 400 }
      );
    }

    const logoUrlPatch =
      typeof body.logoUrl === 'string'
        ? { logoUrl: body.logoUrl.trim() ? sanitizeSafeImageUrl(body.logoUrl) : '' }
        : {};
    const bannerUrlPatch =
      typeof body.bannerUrl === 'string'
        ? { bannerUrl: body.bannerUrl.trim() ? sanitizeSafeImageUrl(body.bannerUrl) : '' }
        : {};
    const displayTemplatePatch =
      isValidDisplayTemplate(body.displayTemplate)
        ? { displayTemplate: normalizeDisplayTemplate(body.displayTemplate) }
        : {};
    const templateAccentPatch =
      isValidTemplateAccent(body.templateAccent)
        ? { templateAccent: normalizeTemplateAccent(body.templateAccent) }
        : {};
    const themePatch =
      body.theme && typeof body.theme === 'object' && !Array.isArray(body.theme)
        ? {
            theme: normalizeStoreThemeConfig({
              ...(liveData.theme && typeof liveData.theme === 'object'
                ? (liveData.theme as Record<string, unknown>)
                : {}),
              ...(body.theme as Record<string, unknown>),
              ...(typeof logoUrlPatch.logoUrl === 'string' ? { logoUrl: logoUrlPatch.logoUrl } : {}),
              ...(typeof bannerUrlPatch.bannerUrl === 'string'
                ? { coverBannerUrl: bannerUrlPatch.bannerUrl }
                : {}),
              updatedAt: now,
            }),
          }
        : {};

    const payload = {
      ownerUid: identity.uid,
      ownerEmail: identity.email || '',
      name: { en: name.en.trim().slice(0, 100), kn: name.kn.trim().slice(0, 100) },
      phone: phone.slice(0, 30),
      phoneNormalized: phone.replace(/\D/g, '').slice(-10),
      ownerPhone: phone.replace(/\D/g, '').slice(-10),
      upiId: upiId.slice(0, 100),
      ...upiQrPatch,
      cityId,
      pincodes: [...new Set(pincodes)],
      hasOwnDelivery: body.hasOwnDelivery,
      deliveryFee: body.hasOwnDelivery ? numericValues.deliveryFee : 0,
      freeDeliveryMinCart: body.hasOwnDelivery ? numericValues.freeDeliveryMinCart : 0,
      minOrderValue: numericValues.minOrderValue,
      selfPickupEnabled: body.selfPickupEnabled,
      pickupPrepMinutes: Math.max(1, numericValues.pickupPrepMinutes),
      systemDeliveryEnabled: body.systemDeliveryEnabled,
      ...(typeof body.closedNote === 'string' ? { closedNote: body.closedNote.slice(0, 200) } : {}),
      storeCategory: typeof body.storeCategory === 'string' ? body.storeCategory.slice(0, 60) : existing.get('storeCategory') || 'kirana',
      ...logoUrlPatch,
      ...bannerUrlPatch,
      ...displayTemplatePatch,
      ...templateAccentPatch,
      ...themePatch,
      ...bankDetailsPatch,
      place,
      ...(validatedSchedule ? { schedule: validatedSchedule } : {}),
      updatedAt: now,
      ...(!existing.exists
        ? {
            isOpen: true,
            isApproved: false,
            approvalStatus: 'ONBOARDING_IN_PROGRESS',
            isPausedForDues: false,
            duesBalance: 0,
            searchBoostWeight: 1,
            storeVersion: 1,
            createdAt: now,
          }
        : {}),
    };
    const previousCityId = String(liveData.cityId || '').trim();
    const isAlreadyLiveApproved =
      existing.exists &&
      (liveData.isApproved === true || String(liveData.approvalStatus || '') === 'APPROVED');
    if (isAlreadyLiveApproved) {
      const live = liveData;
      const { ownerUid: _ownerUid, ownerEmail: _ownerEmail, updatedAt: _updatedAt, ...candidate } = payload;
      const previousPending =
        live.pendingChanges && typeof live.pendingChanges === 'object'
          ? (live.pendingChanges as Record<string, unknown>)
          : {};
      const merged = { ...previousPending, ...candidate };
      const normalizeForDiff = (key: string, val: unknown): unknown => {
        if (key === 'place' && val && typeof val === 'object') {
          const p = val as Record<string, unknown>;
          return {
            addressLine: String(p.addressLine || ''),
            landmark: String(p.landmark || ''),
            openingHours: String(p.openingHours || ''),
            googleMapsUrl: String(p.googleMapsUrl || ''),
          };
        }
        if (key === 'name' && val && typeof val === 'object') {
          const n = val as Record<string, unknown>;
          return {
            en: String(n.en || ''),
            kn: String(n.kn || ''),
          };
        }
        if (key === 'theme' && val && typeof val === 'object') {
          const t = val as Record<string, unknown>;
          return {
            presetId: String(t.presetId || ''),
            accentHex: String(t.accentHex || ''),
            accentForegroundHex: String(t.accentForegroundHex || ''),
            softSurfaceHex: String(t.softSurfaceHex || ''),
            fontPreset: String(t.fontPreset || ''),
            layoutTemplate: String(t.layoutTemplate || ''),
            tagline: String(t.tagline || ''),
            story: String(t.story || ''),
            highlightBadges: Array.isArray(t.highlightBadges) ? t.highlightBadges : [],
            logoUrl: String(t.logoUrl || ''),
            coverBannerUrl: String(t.coverBannerUrl || ''),
          };
        }
        if (key === 'logoUrl' || key === 'bannerUrl' || key === 'closedNote') {
          return String(val || '');
        }
        return val ?? null;
      };
      const deepEqual = (key: string, a: unknown, b: unknown) =>
        JSON.stringify(normalizeForDiff(key, a)) === JSON.stringify(normalizeForDiff(key, b));
      const pending = Object.fromEntries(
        Object.entries(merged).filter(([key, value]) => {
          // Never emit redundant derived phone fields or empty image fields when live store has none
          if (key === 'phoneNormalized' || key === 'ownerPhone') {
            return false;
          }
          const liveValue = key === 'place' ? live.place : live[key];
          if ((key === 'logoUrl' || key === 'bannerUrl') && !String(value || '').trim() && !String(liveValue || '').trim()) {
            return false;
          }
          return !deepEqual(key, value, liveValue);
        })
      );
      const nowMeta = new Date().toISOString();
      if (Object.keys(pending).length > 0) {
        const changedFields = Object.keys(pending).sort();
        await storeRef.set(
          {
            pendingChanges: pending,
            pendingChangesMeta: {
              status: 'pending_admin_approval',
              submittedAt: nowMeta,
              submittedBy: identity.uid,
              submittedByEmail: identity.email || '',
              changeCount: changedFields.length,
              changedFields,
            },
            hasPendingChanges: true,
            updatedAt: nowMeta,
          },
          { merge: true }
        );

        await notifyAdminsStoreEvent({
          storeId: identity.uid,
          kind: 'store_changes',
          title: 'Store changes pending approval',
          message: `${String(live.name?.en || name.en.trim() || 'A store')} submitted ${changedFields.length} store change(s) for review.`,
          actionHref: '/en/admin?tab=stores&filter=CHANGES_REQUESTED',
        });
      } else {
        await storeRef.set(
          {
            pendingChanges: null,
            pendingChangesMeta: null,
            hasPendingChanges: false,
            updatedAt: nowMeta,
          },
          { merge: true }
        );
      }
    } else {
      await storeRef.set(
        {
          ...payload,
          ...(existing.exists
            ? {
                pendingChanges: null,
                pendingChangesMeta: null,
                hasPendingChanges: false,
              }
            : {}),
        },
        { merge: true }
      );
      const st = String(liveData.approvalStatus || '');
      if (st === 'SUBMITTED' || st === 'UNDER_REVIEW' || st === 'CHANGES_REQUESTED') {
        await notifyAdminsStoreEvent({
          storeId: identity.uid,
          kind: 'new_store_submitted',
          title: 'Store application updated',
          message: `${name.en.trim()} updated its profile while awaiting Admin review.`,
          actionHref: '/en/admin?tab=stores&filter=NEEDS_REVIEW',
        });
      }
    }
    if (validatedSchedule) {
      await adminDb.collection('store_audit_logs').add({
        storeId: identity.uid,
        actorUid: identity.uid,
        action: 'SCHEDULE_UPDATED',
        summary: validatedSchedule.enabled
          ? `Enabled weekly schedule (${formatScheduleSummary(validatedSchedule, 'en')})`
          : 'Disabled weekly schedule (manual mode)',
        createdAt: now,
      });
    }
    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.CITY_CATALOG,
      CACHE_TAGS.ADMIN_OVERVIEW,
      storeTag(identity.uid),
      cityCatalogTag(cityId),
      ...(previousCityId && previousCityId !== cityId ? [cityCatalogTag(previousCityId)] : []),
    ]);
    const saved = await storeRef.get();
    return NextResponse.json(
      { store: { id: saved.id, ...saved.data() } },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const identity = await requireVendorOrAdmin(req);
    const body = (await req.json()) as {
      isOpen?: unknown;
      closedNote?: unknown;
      autoResumeNextOpen?: unknown;
      clearOverride?: unknown;
      schedule?: unknown;
      rushMode?: unknown;
      rushDuration?: unknown;
    };

    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const store = await storeRef.get();
    if (!store.exists) return NextResponse.json({ error: 'Store profile not found.' }, { status: 404 });

    const existingData = store.data() || {};
    const storeCityId = String(existingData.cityId || 'shiggaon');
    const now = new Date().toISOString();

    if (body.rushMode !== undefined) {
      if (!isValidStoreRushMode(body.rushMode)) {
        return NextResponse.json({ error: 'Invalid rush mode value.' }, { status: 400 });
      }
      const nextRushMode = body.rushMode;
      const schedule = (existingData.schedule as StoreWeeklySchedule | undefined) || null;
      let rushResumeAt: string | null = null;
      let updatePatch: Record<string, unknown>;

      if (nextRushMode === 'open') {
        const nextEval = evaluateStoreAvailability({
          ...existingData,
          schedule,
          rushMode: 'open',
          rushResumeAt: null,
        });
        updatePatch = {
          rushMode: 'open',
          rushResumeAt: null,
          isOpen: schedule?.enabled ? nextEval.isOpen : true,
          closedNote: '',
          updatedAt: now,
        };
      } else if (nextRushMode === 'busy_pickup_only') {
        rushResumeAt = computeRushResumeAtIso('30m');
        updatePatch = {
          rushMode: 'busy_pickup_only',
          rushResumeAt,
          isOpen: true,
          closedNote: '',
          updatedAt: now,
        };
      } else {
        const duration: RushPauseDuration = isValidRushPauseDuration(body.rushDuration)
          ? body.rushDuration
          : '30m';
        rushResumeAt = computeRushResumeAtIso(duration);
        updatePatch = {
          rushMode: 'paused',
          rushResumeAt,
          updatedAt: now,
        };
      }

      await storeRef.update(updatePatch);
      await adminDb.collection('store_audit_logs').add({
        storeId: identity.uid,
        actorUid: identity.uid,
        action: 'RUSH_MODE_UPDATED',
        summary:
          nextRushMode === 'open'
            ? 'Rush mode cleared — store open for delivery and pickup'
            : nextRushMode === 'busy_pickup_only'
              ? `Busy mode enabled (pickup only until ${rushResumeAt})`
              : `Orders paused until ${rushResumeAt}`,
        createdAt: now,
      });
      revalidateCacheTags([CACHE_TAGS.STORES, CACHE_TAGS.CITY_CATALOG, cityCatalogTag(storeCityId)]);
      const updatedSnap = await storeRef.get();
      return NextResponse.json({ ok: true, store: { id: updatedSnap.id, ...updatedSnap.data() } });
    }

    if (body.schedule !== undefined) {
      const check = validateWeeklySchedule(body.schedule);
      if (!check.valid || !check.schedule) {
        return NextResponse.json({ error: check.error || 'Invalid weekly schedule.' }, { status: 400 });
      }
      const nextEval = evaluateStoreAvailability({
        ...existingData,
        schedule: check.schedule,
      });
      await storeRef.update({
        schedule: check.schedule,
        isOpen: nextEval.isOpen,
        'place.openingHours': check.schedule.enabled
          ? formatScheduleSummary(check.schedule, 'en')
          : existingData.place?.openingHours || '',
        updatedAt: now,
      });
      await adminDb.collection('store_audit_logs').add({
        storeId: identity.uid,
        actorUid: identity.uid,
        action: 'SCHEDULE_UPDATED',
        summary: check.schedule.enabled
          ? `Updated weekly schedule (${formatScheduleSummary(check.schedule, 'en')})`
          : 'Switched availability to manual open/close mode',
        createdAt: now,
      });
      revalidateCacheTags([CACHE_TAGS.STORES, CACHE_TAGS.CITY_CATALOG, cityCatalogTag(storeCityId)]);
      const updatedSnap = await storeRef.get();
      return NextResponse.json({ ok: true, store: { id: updatedSnap.id, ...updatedSnap.data() } });
    }

    if (body.clearOverride === true) {
      const schedule = (existingData.schedule as StoreWeeklySchedule | undefined) || null;
      const nextEval = evaluateStoreAvailability({
        ...existingData,
        schedule,
        manualOverride: null,
      });
      await storeRef.update({
        manualOverride: null,
        isOpen: nextEval.isOpen,
        closedNote: nextEval.isOpen ? '' : existingData.closedNote || '',
        updatedAt: now,
      });
      await adminDb.collection('store_audit_logs').add({
        storeId: identity.uid,
        actorUid: identity.uid,
        action: 'AVAILABILITY_OVERRIDE_CLEARED',
        summary: 'Resumed automatic weekly schedule',
        createdAt: now,
      });
      revalidateCacheTags([CACHE_TAGS.STORES, CACHE_TAGS.CITY_CATALOG, cityCatalogTag(storeCityId)]);
      const updatedSnap = await storeRef.get();
      return NextResponse.json({ ok: true, store: { id: updatedSnap.id, ...updatedSnap.data() } });
    }

    if (typeof body.isOpen !== 'boolean') {
      return NextResponse.json({ error: 'A valid store availability value is required.' }, { status: 400 });
    }

    const schedule = (existingData.schedule as StoreWeeklySchedule | undefined) || null;
    const closedReason = body.isOpen
      ? ''
      : typeof body.closedNote === 'string' && body.closedNote.trim()
        ? body.closedNote.trim().slice(0, 200)
        : 'Temporarily closed by store owner';

    let manualOverride: StoreManualOverride | null = null;
    if (schedule?.enabled) {
      const autoResumeNextOpen = body.autoResumeNextOpen !== false;
      const nextOpen =
        !body.isOpen && autoResumeNextOpen ? computeNextScheduledOpenAt(schedule) : null;
      manualOverride = {
        mode: body.isOpen ? 'open' : 'closed',
        autoResumeNextOpen,
        updatedAt: now,
        reason: closedReason || undefined,
        expiresAt: nextOpen ? nextOpen.iso : null,
      };
    }

    await storeRef.update({
      isOpen: body.isOpen,
      closedNote: closedReason,
      manualOverride,
      rushMode: 'open',
      rushResumeAt: null,
      updatedAt: now,
    });
    await adminDb.collection('store_audit_logs').add({
      storeId: identity.uid,
      actorUid: identity.uid,
      action: 'AVAILABILITY_OVERRIDE',
      summary: body.isOpen
        ? 'Store manually opened by owner'
        : `Store manually closed${manualOverride?.expiresAt ? ` (auto-resumes ${manualOverride.expiresAt})` : ''}`,
      createdAt: now,
    });
    revalidateCacheTags([CACHE_TAGS.STORES, CACHE_TAGS.CITY_CATALOG, cityCatalogTag(storeCityId)]);
    const updatedSnap = await storeRef.get();
    return NextResponse.json({ ok: true, store: { id: updatedSnap.id, ...updatedSnap.data() } });
  } catch (error) {
    return failure(error);
  }
}
