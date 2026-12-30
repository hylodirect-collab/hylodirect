import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import type { Query } from 'firebase-admin/firestore';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import { getClientIp } from '@/lib/api/rate-limit';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
import {
  CACHE_TAGS,
  cityCatalogTag,
  revalidateCacheTags,
  storeTag,
} from '@/lib/cache/firestore-cache.server';
import { notifyAdminsStoreEvent } from '@/lib/notifications/admin-alerts.server';
import { sanitizeDeliveryLocation } from '@/lib/location/delivery-pin';
import { getGlobalConfig } from '@/lib/config/globalConfig.server';
import { getFulfillmentSettings } from '@/lib/platform/fulfillment-settings.server';
import { isValidKarnatakaPin, normalizeKarnatakaTown } from '@/lib/towns/karnataka';
import { ensureTownDoc } from '@/lib/towns/towns.server';
import { getPhoneOtpVerificationSettings } from '@/lib/platform/verification-settings.server';
import { getConfiguredCloudinaryCloudName, isTrustedCloudinaryUrl } from '@/lib/payments/upi';
import { verifyLeadClaimToken } from '@/lib/leads/claim-token.server';
import { recordVerificationAudit } from '@/lib/verification/audit';
import {
  evaluateNonGstEligibility,
  hashTaxIdentifier,
  isValidIndianMobile,
  isValidUpiId,
  maskGstin,
  maskPan,
  normalizeGstin,
  normalizeIndianMobile,
  normalizePan,
  validateGstin,
  validatePan,
} from '@/lib/verification/indian-tax';
import type {
  OnboardingStep,
  SellerOnboardingDraft,
  SellerRegistrationType,
} from '@/types/seller-onboarding';
import type { UserRole } from '@/types/domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function failure(error: unknown) {
  if (error instanceof ApiAuthenticationError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  console.error('[seller/onboarding] Error:', error);
  return NextResponse.json(
    { error: 'Could not save or load your onboarding progress.', code: 'ONBOARDING_ERROR' },
    { status: 500, headers: { 'Cache-Control': 'no-store' } }
  );
}

function clampStep(step: unknown): OnboardingStep {
  const num = Number(step);
  if (num >= 1 && num <= 5) return Math.round(num) as OnboardingStep;
  return 1;
}

function normalizePlacePhone(value: string): string {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('0091')) digits = digits.slice(2);
  if (digits.startsWith('91') && digits.length > 10) return digits;
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 10 ? `91${digits}` : digits.slice(0, 15);
}

function normalizePlaceAddress(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}

function isGoogleMapsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === '443') &&
      ['maps.app.goo.gl', 'goo.gl', 'google.com', 'www.google.com', 'maps.google.com', 'google.co.in', 'www.google.co.in', 'maps.google.co.in'].includes(url.hostname.toLowerCase()) &&
      (url.hostname.toLowerCase() === 'maps.app.goo.gl' ||
        (url.hostname.toLowerCase() === 'goo.gl' && /^\/maps(?:\/|$)/i.test(url.pathname)) ||
        (url.hostname.toLowerCase().startsWith('maps.google.') &&
          (url.pathname === '/' || /^\/maps(?:\/|$)/i.test(url.pathname))) ||
        /^\/maps(?:\/|$)/i.test(url.pathname))
    );
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const [onboardingSnap, userSnap, storeSnap, citiesSnap] = await Promise.all([
      adminDb.collection('seller_onboarding').doc(identity.uid).get(),
      adminDb.collection('users').doc(identity.uid).get(),
      adminDb.collection('stores').doc(identity.uid).get(),
      adminDb.collection('cities').where('isActive', '==', true).limit(50).get(),
    ]);

    const userData = userSnap.exists ? userSnap.data()! : {};
    const existingData = onboardingSnap.exists ? onboardingSnap.data()! : {};
    const verifiedPhone =
      typeof existingData.verifiedPhone === 'string' && existingData.verifiedPhone
        ? existingData.verifiedPhone
        : userData.phoneVerified && typeof userData.phone === 'string'
          ? userData.phone
          : '';
    const phoneVerificationStatus =
      existingData.phoneVerificationStatus ||
      (verifiedPhone ? (userData.phoneVerified === false ? 'temporary_review' : 'verified') : undefined);
    const phoneVerificationMethod =
      existingData.phoneVerificationMethod ||
      (verifiedPhone && userData.phoneVerified !== false ? 'otp' : undefined);

    const defaultStep: OnboardingStep = verifiedPhone ? 2 : 1;
    const draft: SellerOnboardingDraft = {
      uid: identity.uid,
      status: existingData.status || (storeSnap.exists ? 'SUBMITTED' : 'IN_PROGRESS'),
      currentStep: onboardingSnap.exists ? clampStep(existingData.currentStep) : defaultStep,
      verifiedPhone,
      phoneVerifiedAt: existingData.phoneVerifiedAt || userData.verifiedPhoneAt || undefined,
      phoneVerificationStatus,
      phoneVerificationMethod,
      ownerName:
        existingData.ownerName ||
        userData.displayName ||
        identity.name ||
        '',
      ownerEmail:
        existingData.ownerEmail ||
        userData.email ||
        identity.email ||
        '',
      registrationType: existingData.registrationType || undefined,
      gstData: existingData.gstData || undefined,
      panData: existingData.panData || undefined,
      storeSetup: existingData.storeSetup || undefined,
      submittedAt: existingData.submittedAt || undefined,
      createdAt: existingData.createdAt || new Date().toISOString(),
      updatedAt: existingData.updatedAt || new Date().toISOString(),
    };

    return NextResponse.json(
      {
        onboarding: draft,
        hasStore: storeSnap.exists,
        store: storeSnap.exists ? { id: storeSnap.id, ...storeSnap.data() } : null,
        cities: citiesSnap.docs.map((c) => ({ id: c.id, ...c.data() })),
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as Partial<SellerOnboardingDraft>;
    const ref = adminDb.collection('seller_onboarding').doc(identity.uid);
    const existingSnap = await ref.get();
    const existing = existingSnap.exists ? existingSnap.data()! : {};
    const nowIso = new Date().toISOString();

    const patch: Record<string, unknown> = {
      uid: identity.uid,
      updatedAt: nowIso,
      status:
        existing.status && ['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(existing.status)
          ? existing.status
          : 'IN_PROGRESS',
    };

    if (!existingSnap.exists) {
      patch.createdAt = nowIso;
    }

    if (body.currentStep !== undefined) {
      patch.currentStep = clampStep(body.currentStep);
    }

    if (typeof body.ownerName === 'string') {
      patch.ownerName = body.ownerName.trim().slice(0, 120);
    }
    if (typeof body.ownerEmail === 'string') {
      patch.ownerEmail = body.ownerEmail.trim().slice(0, 160);
    }

    if (typeof body.verifiedPhone === 'string' && !existing.verifiedPhone) {
      const candidatePhone = normalizeIndianMobile(body.verifiedPhone);
      if (isValidIndianMobile(candidatePhone)) {
        const verification = await getPhoneOtpVerificationSettings();
        const method =
          body.phoneVerificationMethod === 'wa_assisted' ||
          verification.phoneOtpProvider === 'wa_assisted'
            ? 'wa_assisted'
            : 'manual_fallback';
        const status =
          body.phoneVerificationStatus === 'unverified' ? 'unverified' : 'temporary_review';
        if (!verification.phoneOtpEnabled || verification.phoneOtpProvider === 'none' || verification.phoneOtpProvider === 'wa_assisted') {
          patch.verifiedPhone = candidatePhone;
          patch.phoneVerificationStatus = status;
          patch.phoneVerificationMethod = method;
          patch.phoneVerifiedAt = existing.phoneVerifiedAt || nowIso;
        }
      }
    }

    if (body.registrationType === 'gst_registered' || body.registrationType === 'non_gst') {
      patch.registrationType = body.registrationType;
    }

    if (body.gstData && typeof body.gstData === 'object') {
      const prevGst = (existing.gstData || {}) as Record<string, unknown>;
      const incomingGst = { ...body.gstData } as Record<string, unknown>;
      // Never trust client-supplied verification status or source.
      delete incomingGst.verificationStatus;
      delete incomingGst.verificationSource;
      const cleanGstin = normalizeGstin(body.gstData.gstin || String(prevGst.gstin || ''));
      patch.gstData = {
        ...prevGst,
        ...incomingGst,
        gstin: cleanGstin,
        gstinMasked: cleanGstin.length === 15 ? maskGstin(cleanGstin) : prevGst.gstinMasked || '',
        legalName: String(body.gstData.legalName ?? prevGst.legalName ?? '').trim().slice(0, 160),
        tradeName: String(body.gstData.tradeName ?? prevGst.tradeName ?? '').trim().slice(0, 160),
        registeredAddress: String(body.gstData.registeredAddress ?? prevGst.registeredAddress ?? '').trim().slice(0, 350),
        verificationStatus:
          typeof prevGst.verificationStatus === 'string' && prevGst.verificationStatus
            ? prevGst.verificationStatus
            : 'PENDING_PROVIDER',
        verificationSource:
          typeof prevGst.verificationSource === 'string' && prevGst.verificationSource
            ? prevGst.verificationSource
            : 'checksum_and_review',
        confirmedBySeller: Boolean(body.gstData.confirmedBySeller),
      };
    }

    if (body.panData && typeof body.panData === 'object') {
      const prevPan = (existing.panData || {}) as Record<string, unknown>;
      const incomingPan = { ...body.panData } as Record<string, unknown>;
      // Never trust client-supplied verification status or source.
      delete incomingPan.verificationStatus;
      delete incomingPan.verificationSource;
      const cleanPan = normalizePan(body.panData.pan || String(prevPan.pan || ''));
      const incomingElig = body.panData.eligibility;
      const eligibility = incomingElig
        ? {
            turnoverBand: incomingElig.turnoverBand,
            supplyScope: incomingElig.supplyScope,
            notCompulsoryCategory: Boolean(incomingElig.notCompulsoryCategory),
            eligibilityOutcome: evaluateNonGstEligibility({
              turnoverBand: incomingElig.turnoverBand,
              supplyScope: incomingElig.supplyScope,
              notCompulsoryCategory: Boolean(incomingElig.notCompulsoryCategory),
            }),
            declarationAccepted: Boolean(incomingElig.declarationAccepted),
            declaredAt: incomingElig.declarationAccepted ? nowIso : undefined,
          }
        : prevPan.eligibility;

      patch.panData = {
        ...prevPan,
        ...incomingPan,
        pan: cleanPan,
        panMasked: cleanPan.length === 10 ? maskPan(cleanPan) : prevPan.panMasked || '',
        registeredName: String(body.panData.registeredName ?? prevPan.registeredName ?? '').trim().slice(0, 160),
        businessAddress: String(body.panData.businessAddress ?? prevPan.businessAddress ?? '').trim().slice(0, 350),
        landmark: String(body.panData.landmark ?? prevPan.landmark ?? '').trim().slice(0, 200),
        pincode: String(body.panData.pincode ?? prevPan.pincode ?? '').replace(/\D/g, '').slice(0, 6),
        ...(eligibility ? { eligibility } : {}),
        verificationStatus:
          typeof prevPan.verificationStatus === 'string' && prevPan.verificationStatus
            ? prevPan.verificationStatus
            : 'PENDING_PROVIDER',
        verificationSource:
          typeof prevPan.verificationSource === 'string' && prevPan.verificationSource
            ? prevPan.verificationSource
            : 'checksum_and_review',
        confirmedBySeller: Boolean(body.panData.confirmedBySeller),
      };
    }

    if (body.storeSetup && typeof body.storeSetup === 'object') {
      const s = body.storeSetup;
      const previous = (existing.storeSetup || {}) as Record<string, unknown>;
      const resolveAmount = (value: unknown, fallback: unknown): number | undefined => {
        const candidate = value === undefined ? fallback : value;
        if (candidate === undefined || candidate === null || candidate === '') return undefined;
        const amount = Number(candidate);
        if (!Number.isFinite(amount) || amount < 0) {
          throw new ApiAuthenticationError('Store amounts must be valid non-negative numbers.', 400, 'INVALID_STORE_AMOUNT');
        }
        return amount;
      };
      const hasOwnDelivery =
        typeof s.hasOwnDelivery === 'boolean'
          ? s.hasOwnDelivery
          : typeof previous.hasOwnDelivery === 'boolean'
            ? previous.hasOwnDelivery
            : undefined;
      const locationInput = s.location === undefined ? previous.location : s.location;
      const location = locationInput ? sanitizeDeliveryLocation(locationInput) : undefined;
      const locationConfirmed =
        typeof s.locationConfirmed === 'boolean'
          ? s.locationConfirmed
          : previous.locationConfirmed === true;
      if (locationInput && !location) {
        throw new ApiAuthenticationError('Enter a valid store map location.', 400, 'INVALID_STORE_LOCATION');
      }
      const deliveryFee = resolveAmount(s.deliveryFee, previous.deliveryFee);
      const freeDeliveryMinCart = resolveAmount(
        s.freeDeliveryMinCart,
        previous.freeDeliveryMinCart
      );
      const minOrderValue = resolveAmount(s.minOrderValue, previous.minOrderValue);

      const rawQrUrl = s.upiQrImageUrl;
      let normalizedQrUrl: string | undefined;
      if (typeof rawQrUrl === 'string') {
        const cleanQr = rawQrUrl.trim();
        if (cleanQr) {
          if (!isTrustedCloudinaryUrl(cleanQr, getConfiguredCloudinaryCloudName())) {
            throw new ApiAuthenticationError(
              'Shop UPI QR must be uploaded via HyloDirect media uploader.',
              400,
              'INVALID_UPI_QR_URL'
            );
          }
          normalizedQrUrl = cleanQr;
        } else {
          normalizedQrUrl = '';
        }
      } else if (typeof previous.upiQrImageUrl === 'string') {
        normalizedQrUrl = previous.upiQrImageUrl;
      }

      patch.storeSetup = {
        storeNameEn: String(s.storeNameEn || '').trim().slice(0, 100),
        storeNameKn: String(s.storeNameKn || '').trim().slice(0, 100),
        upiId: String(s.upiId || '').trim().slice(0, 100),
        ...(normalizedQrUrl !== undefined ? { upiQrImageUrl: normalizedQrUrl } : {}),
        cityId: String(s.cityId || 'shiggaon').trim().slice(0, 60),
        pincode: String(s.pincode || '').replace(/\D/g, '').slice(0, 6),
        openingHours: String(s.openingHours ?? previous.openingHours ?? '').trim().slice(0, 1000),
        ...(hasOwnDelivery !== undefined ? { hasOwnDelivery } : {}),
        ...(deliveryFee !== undefined ? { deliveryFee } : {}),
        ...(freeDeliveryMinCart !== undefined ? { freeDeliveryMinCart } : {}),
        ...(minOrderValue !== undefined ? { minOrderValue } : {}),
        pickupPrepMinutes: Math.max(5, Math.min(120, Number(s.pickupPrepMinutes ?? previous.pickupPrepMinutes) || 15)),
        addressLine: String(s.addressLine ?? previous.addressLine ?? '').trim().slice(0, 300),
        ...(typeof s.googlePlaceId === 'string'
          ? { googlePlaceId: s.googlePlaceId.trim().slice(0, 300) }
          : typeof previous.googlePlaceId === 'string'
            ? { googlePlaceId: previous.googlePlaceId }
            : {}),
        ...(typeof s.googleMapsUrl === 'string'
          ? { googleMapsUrl: s.googleMapsUrl.trim().slice(0, 2048) }
          : typeof previous.googleMapsUrl === 'string'
            ? { googleMapsUrl: previous.googleMapsUrl }
            : {}),
        ...(location ? { location: { lat: location.lat, lng: location.lng } } : {}),
        locationConfirmed,
        placePhone: String(s.placePhone ?? previous.placePhone ?? '').trim().slice(0, 40),
        ...(typeof s.vertical === 'string' && s.vertical.trim()
          ? { vertical: s.vertical.trim().slice(0, 60) }
          : typeof previous.vertical === 'string'
            ? { vertical: previous.vertical }
            : {}),
        ...(typeof s.claimedLeadId === 'string' && s.claimedLeadId.trim()
          ? { claimedLeadId: s.claimedLeadId.trim().slice(0, 80) }
          : typeof previous.claimedLeadId === 'string'
            ? { claimedLeadId: previous.claimedLeadId }
            : {}),
        ...(typeof s.claimedPlaceId === 'string' && s.claimedPlaceId.trim()
          ? { claimedPlaceId: s.claimedPlaceId.trim().slice(0, 200) }
          : typeof previous.claimedPlaceId === 'string'
            ? { claimedPlaceId: previous.claimedPlaceId }
            : {}),
      };
    }

    await ref.set(patch, { merge: true });
    const updated = await ref.get();

    return NextResponse.json(
      { onboarding: updated.data() },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  try {
    const identity = await requireApiIdentity(req);
    const body = (await req.json()) as Partial<SellerOnboardingDraft>;

    const [userSnap, onboardingSnap] = await Promise.all([
      adminDb.collection('users').doc(identity.uid).get(),
      adminDb.collection('seller_onboarding').doc(identity.uid).get(),
    ]);

    const userData = userSnap.exists ? userSnap.data()! : {};
    const existingOnboarding = onboardingSnap.exists ? onboardingSnap.data()! : {};

    const candidateFromBody =
      typeof body.verifiedPhone === 'string' ? normalizeIndianMobile(body.verifiedPhone) : '';
    const existingPhone = normalizeIndianMobile(
      String(existingOnboarding.verifiedPhone || (userData.phoneVerified ? userData.phone : '') || '')
    );
    const verifiedPhone = isValidIndianMobile(existingPhone) ? existingPhone : candidateFromBody;

    const verificationSettings = await getPhoneOtpVerificationSettings();
    const allowFallbackPhone =
      !verificationSettings.phoneOtpEnabled ||
      verificationSettings.phoneOtpProvider === 'none' ||
      verificationSettings.phoneOtpProvider === 'wa_assisted' ||
      existingOnboarding.phoneVerificationStatus === 'temporary_review' ||
      existingOnboarding.phoneVerificationStatus === 'unverified';

    const phoneIsOtpVerified =
      Boolean(userData.phoneVerified) ||
      existingOnboarding.phoneVerificationStatus === 'verified' ||
      existingOnboarding.phoneVerificationMethod === 'otp';

    if (!isValidIndianMobile(verifiedPhone) || (!phoneIsOtpVerified && !allowFallbackPhone)) {
      return NextResponse.json(
        {
          error: 'Please enter or verify your 10-digit mobile number before completing registration.',
          code: 'PHONE_VERIFICATION_REQUIRED',
        },
        { status: 400 }
      );
    }

    const finalPhoneVerificationStatus = phoneIsOtpVerified
      ? 'verified'
      : existingOnboarding.phoneVerificationStatus ||
        body.phoneVerificationStatus ||
        'temporary_review';
    const finalPhoneVerificationMethod = phoneIsOtpVerified
      ? 'otp'
      : existingOnboarding.phoneVerificationMethod ||
        body.phoneVerificationMethod ||
        (verificationSettings.phoneOtpProvider === 'wa_assisted' ? 'wa_assisted' : 'manual_fallback');

    const registrationType = (body.registrationType || existingOnboarding.registrationType) as
      | SellerRegistrationType
      | undefined;
    if (registrationType !== 'gst_registered' && registrationType !== 'non_gst') {
      return NextResponse.json(
        { error: 'Please select whether your business is GST registered or non-GST.', code: 'REGISTRATION_TYPE_REQUIRED' },
        { status: 400 }
      );
    }

    const gstInput = body.gstData || existingOnboarding.gstData;
    const panInput = body.panData || existingOnboarding.panData;
    const storeSetup = body.storeSetup || existingOnboarding.storeSetup;
    const storeNameEn =
      typeof storeSetup?.storeNameEn === 'string' ? storeSetup.storeNameEn.trim() : '';
    const storeAddressLine =
      typeof storeSetup?.addressLine === 'string' ? storeSetup.addressLine.trim() : '';
    const storeOpeningHours =
      typeof storeSetup?.openingHours === 'string' ? storeSetup.openingHours.trim() : '';

    if (!storeSetup || !storeNameEn) {
      return NextResponse.json(
        { error: 'Please provide your store display name.', code: 'STORE_NAME_REQUIRED' },
        { status: 400 }
      );
    }
    if (!storeAddressLine) {
      return NextResponse.json(
        { error: 'Please provide your store address.', code: 'STORE_ADDRESS_REQUIRED' },
        { status: 400 }
      );
    }
    if (!storeSetup.upiId || !isValidUpiId(storeSetup.upiId)) {
      return NextResponse.json(
        { error: 'Please enter a valid UPI ID (e.g., mystore@okicici or 9845012345@ybl).', code: 'INVALID_UPI' },
        { status: 400 }
      );
    }
    const cleanSubmittedQrUrl =
      typeof storeSetup.upiQrImageUrl === 'string' ? storeSetup.upiQrImageUrl.trim() : '';
    if (
      cleanSubmittedQrUrl &&
      !isTrustedCloudinaryUrl(cleanSubmittedQrUrl, getConfiguredCloudinaryCloudName())
    ) {
      return NextResponse.json(
        {
          error: 'Shop UPI QR must be uploaded via HyloDirect media uploader.',
          code: 'INVALID_UPI_QR_URL',
        },
        { status: 400 }
      );
    }
    const globalConfig = await getGlobalConfig();
    const rawCityInput = (storeSetup.cityId || '').trim();
    const cleanPincode = String(storeSetup.pincode || '').replace(/\D/g, '');
    const normTown = normalizeKarnatakaTown({
      townId: rawCityInput,
      townName: rawCityInput,
      pinCode: cleanPincode,
    });
    const cityId = normTown.townId || rawCityInput.toLowerCase();
    const citySnap = cityId ? await adminDb.collection('cities').doc(cityId).get() : null;
    const isActiveCity = Boolean(citySnap && citySnap.exists && citySnap.get('isActive') === true);
    if (!isActiveCity) {
      if (!globalConfig.launch.openStatewideRegistration || !normTown.valid || !isValidKarnatakaPin(cleanPincode)) {
        return NextResponse.json(
          { error: 'Please choose an active city or valid Karnataka town and PIN code.', code: 'INVALID_CITY' },
          { status: 400 }
        );
      }
      await ensureTownDoc(cityId, {
        name: normTown.name,
        district: normTown.district,
        pinCode: cleanPincode,
      });
    }
    if (!/^\d{6}$/.test(cleanPincode)) {
      return NextResponse.json(
        { error: 'Please enter a valid 6-digit store pincode.', code: 'INVALID_PINCODE' },
        { status: 400 }
      );
    }
    if (!storeOpeningHours) {
      return NextResponse.json(
        { error: 'Please provide the store opening hours.', code: 'OPENING_HOURS_REQUIRED' },
        { status: 400 }
      );
    }
    if (typeof storeSetup.hasOwnDelivery !== 'boolean') {
      return NextResponse.json(
        { error: 'Please choose how orders will be fulfilled.', code: 'DELIVERY_MODE_REQUIRED' },
        { status: 400 }
      );
    }
    const requiredAmounts = [
      storeSetup.deliveryFee,
      storeSetup.freeDeliveryMinCart,
      storeSetup.minOrderValue,
    ];
    if (
      requiredAmounts.some(
        (amount) => typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0
      )
    ) {
      return NextResponse.json(
        { error: 'Enter valid delivery and minimum-order amounts. Use 0 when not applicable.', code: 'INVALID_STORE_AMOUNT' },
        { status: 400 }
      );
    }
    const storeLocation = sanitizeDeliveryLocation(storeSetup.location);
    if (!storeLocation) {
      return NextResponse.json(
        { error: 'Please confirm the store location using the map pin.', code: 'STORE_LOCATION_REQUIRED' },
        { status: 400 }
      );
    }
    if (storeSetup.locationConfirmed !== true) {
      return NextResponse.json(
        { error: 'Please confirm the store location using the OpenStreetMap pin.', code: 'STORE_LOCATION_UNCONFIRMED' },
        { status: 400 }
      );
    }
    const googlePlaceId =
      typeof storeSetup.googlePlaceId === 'string' ? storeSetup.googlePlaceId.trim() : '';
    const googleMapsUrl =
      typeof storeSetup.googleMapsUrl === 'string' ? storeSetup.googleMapsUrl.trim() : '';
    if (googlePlaceId && !/^[A-Za-z0-9_-]{10,300}$/.test(googlePlaceId)) {
      return NextResponse.json(
        { error: 'The Google Place ID is invalid.', code: 'INVALID_PLACE_ID' },
        { status: 400 }
      );
    }
    if (googleMapsUrl && !isGoogleMapsUrl(googleMapsUrl)) {
      return NextResponse.json(
        { error: 'The Google Maps URL is invalid.', code: 'INVALID_MAPS_URL' },
        { status: 400 }
      );
    }

    const normalizedPlacePhone = normalizePlacePhone(String(storeSetup.placePhone || ''));
    const normalizedPlaceAddress = normalizePlaceAddress(storeAddressLine);
    const dedupQueries: Query[] = [];
    if (googlePlaceId) {
      dedupQueries.push(
        adminDb.collection('store_dedup_registry').where('placeId', '==', googlePlaceId).limit(1),
        adminDb.collection('stores').where('place.googlePlaceId', '==', googlePlaceId).limit(1)
      );
    }
    if (normalizedPlacePhone) {
      dedupQueries.push(
        adminDb.collection('store_dedup_registry')
          .where('normalizedPhone', '==', normalizedPlacePhone)
          .limit(1),
        adminDb.collection('stores')
          .where('place.normalizedPhone', '==', normalizedPlacePhone)
          .limit(1),
        adminDb.collection('stores')
          .where('place.phone', '==', String(storeSetup.placePhone || '').trim())
          .limit(1)
      );
      if (normalizedPlacePhone.startsWith('91') && normalizedPlacePhone.length === 12) {
        dedupQueries.push(
          adminDb.collection('stores')
            .where('phone', '==', normalizedPlacePhone.slice(2))
            .limit(1)
        );
      }
    }
    if (normalizedPlaceAddress) {
      dedupQueries.push(
        adminDb.collection('store_dedup_registry')
          .where('normalizedAddress', '==', normalizedPlaceAddress)
          .limit(1),
        adminDb.collection('stores')
          .where('place.normalizedAddress', '==', normalizedPlaceAddress)
          .limit(1),
        adminDb.collection('stores')
          .where('place.addressLine', '==', storeAddressLine)
          .limit(1)
      );
    }
    const claimedLeadId =
      typeof storeSetup.claimedLeadId === 'string' && !storeSetup.claimedLeadId.includes('/')
        ? storeSetup.claimedLeadId.trim()
        : '';
    const claimedPlaceId =
      typeof storeSetup.claimedPlaceId === 'string' ? storeSetup.claimedPlaceId.trim() : '';

    if (claimedLeadId) {
      const rawClaim = (body as Record<string, unknown>).leadClaimToken;
      const claimObj =
        rawClaim && typeof rawClaim === 'object' ? (rawClaim as Record<string, unknown>) : null;
      const setupRec = storeSetup as unknown as Record<string, unknown>;
      const claimExp = Number(claimObj?.exp ?? setupRec.leadClaimExp ?? NaN);
      const claimSig = String(claimObj?.sig ?? setupRec.leadClaimSig ?? '').trim();
      const validClaim = verifyLeadClaimToken({
        leadId: claimedLeadId,
        placeId: claimedPlaceId,
        exp: claimExp,
        sig: claimSig,
      });
      if (!validClaim) {
        return NextResponse.json(
          {
            error: 'A valid signed lead claim token is required to claim this listing.',
            code: 'INVALID_LEAD_CLAIM_TOKEN',
          },
          { status: 403, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    const duplicateSnapshots = await Promise.all(dedupQueries.map((query) => query.get()));
    const duplicateStoreIds = Array.from(
      new Set(
        duplicateSnapshots
          .flatMap((snapshot) =>
            snapshot.docs.map((document) =>
              typeof document.get('storeId') === 'string'
                ? String(document.get('storeId'))
                : document.id
            )
          )
          .filter((storeId) => storeId !== identity.uid)
      )
    );
    let claimableDraftStoreId: string | null = null;
    for (const candidateId of duplicateStoreIds) {
      const candidateSnap = await adminDb.collection('stores').doc(candidateId).get();
      const candidateData = candidateSnap.data() || {};
      const isClaimableDraft =
        Boolean(claimedLeadId) &&
        candidateData.isApproved === false &&
        !candidateData.ownerUid &&
        String(candidateData.sourceLeadId || '') === claimedLeadId;
      if (isClaimableDraft) {
        claimableDraftStoreId = candidateId;
        continue;
      }
      return NextResponse.json(
        {
          error: 'A store with matching details is already registered. Contact HyloDirect support before creating another listing.',
          code: 'DUPLICATE_STORE',
          duplicate: {
            storeId: candidateId,
            status: String(candidateData.approvalStatus || (candidateData.isApproved ? 'APPROVED' : 'PENDING_REVIEW')),
          },
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const nowIso = new Date().toISOString();
    const taxRegistryKeysToClaim: Array<{ key: string; type: 'gstin' | 'pan'; masked: string }> = [];

    let kycSummary: Record<string, unknown>;
    let lifecycleStatus: 'SUBMITTED' | 'PENDING_REVIEW' = 'SUBMITTED';
    let landmark = '';

    if (registrationType === 'gst_registered') {
      const gstCheck = validateGstin(gstInput?.gstin || '');
      if (!gstCheck.valid) {
        return NextResponse.json(
          { error: 'Please enter and verify a valid 15-character GSTIN.', code: 'INVALID_GSTIN' },
          { status: 400 }
        );
      }
      if (!gstInput?.legalName?.trim() && !gstInput?.tradeName?.trim()) {
        return NextResponse.json(
          { error: 'Please confirm your business legal or trade name.', code: 'BUSINESS_NAME_REQUIRED' },
          { status: 400 }
        );
      }
      if (!gstInput?.registeredAddress?.trim()) {
        return NextResponse.json(
          { error: 'Please confirm your registered business address.', code: 'ADDRESS_REQUIRED' },
          { status: 400 }
        );
      }

      taxRegistryKeysToClaim.push({
        key: hashTaxIdentifier('gstin', gstCheck.gstin),
        type: 'gstin',
        masked: maskGstin(gstCheck.gstin),
      });
      if (gstCheck.embeddedPan) {
        taxRegistryKeysToClaim.push({
          key: hashTaxIdentifier('pan', gstCheck.embeddedPan),
          type: 'pan',
          masked: maskPan(gstCheck.embeddedPan),
        });
      }

      // Only trust server-persisted verification state; ignore client-supplied VERIFIED/source.
      const serverGst = (existingOnboarding.gstData || {}) as Record<string, unknown>;
      const taxStatus =
        serverGst.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING_PROVIDER';
      if (taxStatus !== 'VERIFIED') lifecycleStatus = 'PENDING_REVIEW';

      kycSummary = {
        registrationType: 'gst_registered',
        taxVerificationStatus: taxStatus,
        verificationSource:
          typeof serverGst.verificationSource === 'string' && serverGst.verificationSource
            ? serverGst.verificationSource
            : 'checksum_and_review',
        gstinMasked: maskGstin(gstCheck.gstin),
        panMasked: gstCheck.embeddedPan ? maskPan(gstCheck.embeddedPan) : undefined,
        legalName: gstInput.legalName?.trim() || gstInput.tradeName?.trim(),
        tradeName: gstInput.tradeName?.trim() || gstInput.legalName?.trim(),
        gstStatus: gstInput.gstStatus || 'Pending Verification',
        stateName: gstCheck.stateName,
        constitution: gstCheck.constitution,
        submittedAt: nowIso,
      };
    } else {
      const panCheck = validatePan(panInput?.pan || '');
      if (!panCheck.valid) {
        return NextResponse.json(
          { error: 'Please enter a valid 10-character PAN.', code: 'INVALID_PAN' },
          { status: 400 }
        );
      }
      if (!panInput?.registeredName?.trim()) {
        return NextResponse.json(
          { error: 'Please confirm the business or proprietor name as per PAN.', code: 'BUSINESS_NAME_REQUIRED' },
          { status: 400 }
        );
      }
      if (!panInput?.businessAddress?.trim()) {
        return NextResponse.json(
          { error: 'Please enter your store or business address.', code: 'ADDRESS_REQUIRED' },
          { status: 400 }
        );
      }
      if (!panInput.eligibility?.declarationAccepted) {
        return NextResponse.json(
          { error: 'Please confirm the GST eligibility declaration.', code: 'DECLARATION_REQUIRED' },
          { status: 400 }
        );
      }

      const eligibilityOutcome = evaluateNonGstEligibility({
        turnoverBand: panInput.eligibility.turnoverBand,
        supplyScope: panInput.eligibility.supplyScope,
        notCompulsoryCategory: panInput.eligibility.notCompulsoryCategory,
      });

      if (eligibilityOutcome === 'GST_REQUIRED') {
        return NextResponse.json(
          {
            error:
              'Based on Indian GST rules for your turnover or inter-state supplies, a GSTIN is required. Please switch to "GST Registered Business".',
            code: 'GST_REQUIRED',
          },
          { status: 400 }
        );
      }

      taxRegistryKeysToClaim.push({
        key: hashTaxIdentifier('pan', panCheck.pan),
        type: 'pan',
        masked: maskPan(panCheck.pan),
      });

      // Only trust server-persisted verification state; ignore client-supplied VERIFIED/source.
      const serverPan = (existingOnboarding.panData || {}) as Record<string, unknown>;
      const taxStatus =
        eligibilityOutcome === 'NEEDS_REVIEW'
          ? 'PENDING_REVIEW'
          : serverPan.verificationStatus === 'VERIFIED'
            ? 'VERIFIED'
            : 'PENDING_PROVIDER';
      lifecycleStatus = 'PENDING_REVIEW';

      landmark = (panInput.landmark || '').trim();
      kycSummary = {
        registrationType: 'non_gst',
        taxVerificationStatus: taxStatus,
        verificationSource:
          typeof serverPan.verificationSource === 'string' && serverPan.verificationSource
            ? serverPan.verificationSource
            : 'checksum_and_review',
        panMasked: maskPan(panCheck.pan),
        legalName: panInput.registeredName.trim(),
        constitution: panCheck.entityType,
        eligibilityOutcome,
        submittedAt: nowIso,
      };
    }

    const fulfillmentSettings = await getFulfillmentSettings();
    const hasOwnDelivery = Boolean(storeSetup.hasOwnDelivery);
    if (
      !(hasOwnDelivery && fulfillmentSettings.storeDeliveryEnabled) &&
      !(fulfillmentSettings.runnerEnabled && !hasOwnDelivery) &&
      !fulfillmentSettings.selfPickupEnabled
    ) {
      return NextResponse.json(
        {
          error: 'This store has no fulfillment mode enabled. Update the store delivery selection or contact support.',
          code: 'FULFILLMENT_DISABLED',
        },
        { status: 400 }
      );
    }

    const identityRoles = getIdentityRoles(identity);
    const storedRoles = Array.isArray(userData.roles)
      ? userData.roles.filter((r): r is UserRole => typeof r === 'string')
      : [];
    const currentPrimaryRole = typeof userData.role === 'string' ? userData.role : 'customer';
    const isExistingAdmin =
      identityRoles.includes('admin') ||
      storedRoles.includes('admin') ||
      currentPrimaryRole === 'admin' ||
      (typeof userData.adminRole === 'string' && userData.adminRole.trim().length > 0);
    const combinedRoles = sortRoles([
      ...identityRoles,
      ...storedRoles,
      ...(currentPrimaryRole === 'customer' || currentPrimaryRole === 'runner' || currentPrimaryRole === 'admin'
        ? [currentPrimaryRole as UserRole]
        : []),
      'vendor',
    ]);
    const finalRole: UserRole = pickPrimaryRole(combinedRoles);
    const finalApprovalStatus =
      isExistingAdmin && !claimedLeadId ? 'APPROVED' : 'PENDING_APPROVAL';

    const onboardingRef = adminDb.collection('seller_onboarding').doc(identity.uid);
    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const dedupRef = adminDb.collection('store_dedup_registry').doc(identity.uid);
    const userRef = adminDb.collection('users').doc(identity.uid);
    const claimedLeadRef = claimedLeadId
      ? adminDb.collection('seller_leads').doc(claimedLeadId)
      : null;
    const claimableDraftRef = claimableDraftStoreId
      ? adminDb.collection('stores').doc(claimableDraftStoreId)
      : null;

    await adminDb.runTransaction(async (tx) => {
      for (const item of taxRegistryKeysToClaim) {
        const regRef = adminDb.collection('seller_tax_registry').doc(item.key);
        const regSnap = await tx.get(regRef);
        if (regSnap.exists && regSnap.get('uid') !== identity.uid) {
          throw new ApiAuthenticationError(
            item.type === 'gstin'
              ? 'This GSTIN is already registered with another HyloDirect seller.'
              : 'This PAN is already registered with another HyloDirect seller.',
            409,
            item.type === 'gstin' ? 'DUPLICATE_GSTIN' : 'DUPLICATE_PAN'
          );
        }
      }

      const [existingStoreSnap, claimedLeadSnap, claimableDraftSnap, ...currentDedupSnapshots] =
        await Promise.all([
          tx.get(storeRef),
          claimedLeadRef ? tx.get(claimedLeadRef) : Promise.resolve(null),
          claimableDraftRef ? tx.get(claimableDraftRef) : Promise.resolve(null),
          ...dedupQueries.map((query) => tx.get(query)),
        ]);
      const concurrentDuplicate = currentDedupSnapshots
        .flatMap((snapshot) =>
          snapshot.docs.map((document) =>
            typeof document.get('storeId') === 'string'
              ? String(document.get('storeId'))
              : document.id
          )
        )
        .find((storeId) => storeId !== identity.uid && storeId !== claimableDraftStoreId);
      if (concurrentDuplicate) {
        throw new ApiAuthenticationError(
          'A store with matching details is already registered. Contact HyloDirect support before creating another listing.',
          409,
          'DUPLICATE_STORE'
        );
      }

      for (const item of taxRegistryKeysToClaim) {
        const regRef = adminDb.collection('seller_tax_registry').doc(item.key);
        tx.set(regRef, {
          uid: identity.uid,
          type: item.type,
          masked: item.masked,
          updatedAt: nowIso,
        });
      }

      tx.set(
        onboardingRef,
        {
          uid: identity.uid,
          status: lifecycleStatus,
          currentStep: 5,
          verifiedPhone,
          ownerName: (body.ownerName || existingOnboarding.ownerName || userData.displayName || '').trim(),
          ownerEmail: (body.ownerEmail || existingOnboarding.ownerEmail || userData.email || '').trim(),
          registrationType,
          ...(registrationType === 'gst_registered' && gstInput ? { gstData: { ...gstInput, confirmedBySeller: true } } : {}),
          ...(registrationType === 'non_gst' && panInput ? { panData: { ...panInput, confirmedBySeller: true } } : {}),
          storeSetup,
          submittedAt: nowIso,
          phoneVerificationStatus: finalPhoneVerificationStatus,
          phoneVerificationMethod: finalPhoneVerificationMethod,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      const storeNameEn = storeSetup.storeNameEn.trim().slice(0, 100);
      const storeNameKn = (storeSetup.storeNameKn?.trim() || storeNameEn).slice(0, 100);
      const storeCategory =
        typeof storeSetup.vertical === 'string' && storeSetup.vertical.trim()
          ? storeSetup.vertical.trim().slice(0, 60)
          : undefined;
      tx.set(
        storeRef,
        {
          ownerUid: identity.uid,
          ownerEmail: userData.email || identity.email || '',
          name: { en: storeNameEn, kn: storeNameKn },
          ...(storeCategory ? { storeCategory } : {}),
          ...(claimedLeadId ? { sourceLeadId: claimedLeadId } : {}),
          phone: verifiedPhone,
          phoneNormalized: verifiedPhone,
          ownerPhone: verifiedPhone,
          phoneVerificationStatus: finalPhoneVerificationStatus,
          upiId: storeSetup.upiId.trim().slice(0, 100),
          ...(cleanSubmittedQrUrl ? { upiQrImageUrl: cleanSubmittedQrUrl } : {}),
          cityId,
          pincodes: [cleanPincode],
          hasOwnDelivery,
          deliveryFee: hasOwnDelivery ? Math.max(0, Number(storeSetup.deliveryFee) || 0) : 0,
          freeDeliveryMinCart: hasOwnDelivery ? Math.max(0, Number(storeSetup.freeDeliveryMinCart) || 0) : 0,
          minOrderValue: Math.max(0, Number(storeSetup.minOrderValue) || 0),
          selfPickupEnabled: fulfillmentSettings.selfPickupEnabled,
          pickupPrepMinutes: Math.max(5, Number(storeSetup.pickupPrepMinutes) || 15),
          systemDeliveryEnabled: !hasOwnDelivery && fulfillmentSettings.runnerEnabled,
          closedNote: '',
          kycSummary,
          place: {
            addressLine: storeAddressLine.slice(0, 300),
            landmark: landmark.slice(0, 200),
            openingHours: storeOpeningHours.slice(0, 1000),
            googleMapsUrl: googleMapsUrl || null,
            googlePlaceId: googlePlaceId || null,
            location: { lat: storeLocation.lat, lng: storeLocation.lng },
            phone: String(storeSetup.placePhone || '').trim().slice(0, 40),
          },
          updatedAt: nowIso,
          ...(!existingStoreSnap.exists
            ? {
                isOpen: true,
                isApproved: false,
                approvalStatus: 'ONBOARDING_IN_PROGRESS',
                isPausedForDues: false,
                duesBalance: 0,
                searchBoostWeight: 1,
                createdAt: nowIso,
              }
            : claimedLeadId
              ? {
                  isApproved: false,
                }
              : {}),
        },
        { merge: true }
      );
      if (claimableDraftRef && claimableDraftSnap?.exists && claimableDraftRef.id !== storeRef.id) {
        tx.delete(claimableDraftRef);
      }
      if (claimedLeadRef && claimedLeadSnap?.exists) {
        const leadData = claimedLeadSnap.data() || {};
        const matchesPlace =
          !claimedPlaceId || !leadData.placeId || String(leadData.placeId) === claimedPlaceId;
        if (matchesPlace && !leadData.optedOut && leadData.leadStatus !== 'rejected') {
          const prevHistory = Array.isArray(leadData.outreachHistory) ? leadData.outreachHistory : [];
          tx.update(claimedLeadRef, {
            leadStatus: 'converted',
            convertedStoreId: identity.uid,
            outreachHistory: [
              ...prevHistory,
              {
                at: nowIso,
                channel: 'system',
                actorUid: identity.uid,
                note: `Merchant claimed and completed onboarding (${identity.uid})`,
              },
            ].slice(-15),
            updatedAt: nowIso,
          });
        }
      }
      tx.set(
        dedupRef,
        {
          storeId: identity.uid,
          ownerUid: identity.uid,
          placeId: googlePlaceId || '',
          normalizedPhone: normalizedPlacePhone,
          normalizedAddress: normalizedPlaceAddress,
          updatedAt: nowIso,
        },
        { merge: true }
      );

      tx.set(
        userRef,
        {
          uid: identity.uid,
          role: finalRole,
          roles: combinedRoles,
          approvalStatus: finalApprovalStatus,
          phone: verifiedPhone,
          phoneNormalized: verifiedPhone,
          ...(phoneIsOtpVerified
            ? {
                phoneNumber: `+91${verifiedPhone}`,
                normalizedPhone: `+91${verifiedPhone}`,
              }
            : {}),
          phoneVerified: phoneIsOtpVerified,
          phoneVerificationStatus: finalPhoneVerificationStatus,
          cityId,
          pincode: cleanPincode,
          displayName:
            (body.ownerName || existingOnboarding.ownerName || userData.displayName || storeNameEn).trim(),
          updatedAt: nowIso,
        },
        { merge: true }
      );
    });

    const fbUser = await adminAuth.getUser(identity.uid);
    await adminAuth.setCustomUserClaims(identity.uid, {
      ...fbUser.customClaims,
      role: finalRole,
      roles: combinedRoles,
      approvalStatus: finalApprovalStatus,
    });

    const needsSessionClaimRefresh =
      !identityRoles.includes('vendor') || identity.role !== finalRole;
    const customToken = needsSessionClaimRefresh
      ? await adminAuth.createCustomToken(identity.uid, {
          role: finalRole,
          roles: combinedRoles,
          approvalStatus: finalApprovalStatus,
        })
      : null;

    await recordVerificationAudit({
      uid: identity.uid,
      event: 'ONBOARDING_COMPLETED',
      outcome: lifecycleStatus === 'SUBMITTED' ? 'SUCCESS' : 'PENDING_REVIEW',
      maskedSubject: String(kycSummary.gstinMasked || kycSummary.panMasked || ''),
      ip,
      details: {
        registrationType,
        lifecycleStatus,
        cityId,
      },
    });

    await notifyAdminsStoreEvent({
      storeId: identity.uid,
      kind: 'onboarding_submitted',
      title: 'New store onboarding completed',
      message: `${storeSetup.storeNameEn.trim().slice(0, 100)} completed seller registration and awaits review.`,
      actionHref: '/en/admin?tab=stores&filter=NEEDS_REVIEW',
    });

    revalidateCacheTags([
      CACHE_TAGS.STORES,
      CACHE_TAGS.ADMIN_OVERVIEW,
      CACHE_TAGS.CITY_CATALOG,
      storeTag(identity.uid),
      cityCatalogTag(cityId),
    ]);

    try {
      revalidatePath('/en', 'layout');
      revalidatePath('/kn', 'layout');
      revalidatePath(`/api/v1/catalog/${cityId}`);
    } catch {
      // Non-fatal in route handlers without static shell.
    }

    const savedStoreSnap = await storeRef.get();
    return NextResponse.json(
      {
        ok: true,
        status: lifecycleStatus,
        role: finalRole,
        customToken,
        store: { id: savedStoreSnap.id, ...savedStoreSnap.data() },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    if (error instanceof ApiAuthenticationError && error.status === 409) {
      await recordVerificationAudit({
        event: 'DUPLICATE_TAX_BLOCKED',
        outcome: 'BLOCKED',
        ip,
        details: { code: error.code },
      });
    }
    return failure(error);
  }
}
