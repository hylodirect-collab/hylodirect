import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { ApiAuthenticationError, getIdentityRoles, requireApiIdentity } from '@/lib/api/auth';
import { pickPrimaryRole, sortRoles } from '@/lib/auth/rbac';
import { getClientIp } from '@/lib/api/rate-limit';
import { adminAuth, adminDb } from '@/lib/firebase/admin';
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

export async function GET(req: NextRequest) {
  try {
    const identity = await requireApiIdentity(req);
    const [onboardingSnap, userSnap, storeSnap, citiesSnap] = await Promise.all([
      adminDb.collection('seller_onboarding').doc(identity.uid).get(),
      adminDb.collection('users').doc(identity.uid).get(),
      adminDb.collection('stores').doc(identity.uid).get(),
      adminDb.collection('cities').where('isActive', '==', true).get(),
    ]);

    const userData = userSnap.exists ? userSnap.data()! : {};
    const existingData = onboardingSnap.exists ? onboardingSnap.data()! : {};
    const verifiedPhone =
      typeof existingData.verifiedPhone === 'string' && existingData.verifiedPhone
        ? existingData.verifiedPhone
        : userData.phoneVerified && typeof userData.phone === 'string'
          ? userData.phone
          : '';

    const defaultStep: OnboardingStep = verifiedPhone ? 2 : 1;
    const draft: SellerOnboardingDraft = {
      uid: identity.uid,
      status: existingData.status || (storeSnap.exists ? 'SUBMITTED' : 'IN_PROGRESS'),
      currentStep: onboardingSnap.exists ? clampStep(existingData.currentStep) : defaultStep,
      verifiedPhone,
      phoneVerifiedAt: existingData.phoneVerifiedAt || userData.verifiedPhoneAt || undefined,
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

    if (body.registrationType === 'gst_registered' || body.registrationType === 'non_gst') {
      patch.registrationType = body.registrationType;
    }

    if (body.gstData && typeof body.gstData === 'object') {
      const prevGst = (existing.gstData || {}) as Record<string, unknown>;
      const cleanGstin = normalizeGstin(body.gstData.gstin || String(prevGst.gstin || ''));
      patch.gstData = {
        ...prevGst,
        ...body.gstData,
        gstin: cleanGstin,
        gstinMasked: cleanGstin.length === 15 ? maskGstin(cleanGstin) : prevGst.gstinMasked || '',
        legalName: String(body.gstData.legalName ?? prevGst.legalName ?? '').trim().slice(0, 160),
        tradeName: String(body.gstData.tradeName ?? prevGst.tradeName ?? '').trim().slice(0, 160),
        registeredAddress: String(body.gstData.registeredAddress ?? prevGst.registeredAddress ?? '').trim().slice(0, 350),
        confirmedBySeller: Boolean(body.gstData.confirmedBySeller),
      };
    }

    if (body.panData && typeof body.panData === 'object') {
      const prevPan = (existing.panData || {}) as Record<string, unknown>;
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
        ...body.panData,
        pan: cleanPan,
        panMasked: cleanPan.length === 10 ? maskPan(cleanPan) : prevPan.panMasked || '',
        registeredName: String(body.panData.registeredName ?? prevPan.registeredName ?? '').trim().slice(0, 160),
        businessAddress: String(body.panData.businessAddress ?? prevPan.businessAddress ?? '').trim().slice(0, 350),
        landmark: String(body.panData.landmark ?? prevPan.landmark ?? '').trim().slice(0, 200),
        pincode: String(body.panData.pincode ?? prevPan.pincode ?? '').replace(/\D/g, '').slice(0, 6),
        ...(eligibility ? { eligibility } : {}),
        confirmedBySeller: Boolean(body.panData.confirmedBySeller),
      };
    }

    if (body.storeSetup && typeof body.storeSetup === 'object') {
      const s = body.storeSetup;
      patch.storeSetup = {
        storeNameEn: String(s.storeNameEn || '').trim().slice(0, 100),
        storeNameKn: String(s.storeNameKn || '').trim().slice(0, 100),
        upiId: String(s.upiId || '').trim().slice(0, 100),
        cityId: String(s.cityId || 'shiggaon').trim().slice(0, 60),
        pincode: String(s.pincode || '').replace(/\D/g, '').slice(0, 6),
        openingHours: String(s.openingHours || '07:30 AM - 09:30 PM').trim().slice(0, 100),
        hasOwnDelivery: Boolean(s.hasOwnDelivery),
        deliveryFee: Math.max(0, Number(s.deliveryFee) || 0),
        freeDeliveryMinCart: Math.max(0, Number(s.freeDeliveryMinCart) || 0),
        minOrderValue: Math.max(0, Number(s.minOrderValue) || 0),
        pickupPrepMinutes: Math.max(5, Math.min(120, Number(s.pickupPrepMinutes) || 15)),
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

    const verifiedPhone = normalizeIndianMobile(
      String(existingOnboarding.verifiedPhone || (userData.phoneVerified ? userData.phone : '') || '')
    );
    if (!isValidIndianMobile(verifiedPhone)) {
      return NextResponse.json(
        {
          error: 'Please verify your 10-digit mobile number via OTP before completing registration.',
          code: 'PHONE_VERIFICATION_REQUIRED',
        },
        { status: 400 }
      );
    }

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

    if (!storeSetup || !storeSetup.storeNameEn?.trim()) {
      return NextResponse.json(
        { error: 'Please provide your store display name.', code: 'STORE_NAME_REQUIRED' },
        { status: 400 }
      );
    }
    if (!storeSetup.upiId || !isValidUpiId(storeSetup.upiId)) {
      return NextResponse.json(
        { error: 'Please enter a valid UPI ID (e.g., mystore@okicici or 9845012345@ybl).', code: 'INVALID_UPI' },
        { status: 400 }
      );
    }
    const cityId = (storeSetup.cityId || 'shiggaon').trim();
    const citySnap = await adminDb.collection('cities').doc(cityId).get();
    if (!citySnap.exists || citySnap.get('isActive') !== true) {
      return NextResponse.json(
        { error: 'Please choose an active city for your store.', code: 'INVALID_CITY' },
        { status: 400 }
      );
    }
    const cleanPincode = String(storeSetup.pincode || '').replace(/\D/g, '');
    if (!/^\d{6}$/.test(cleanPincode)) {
      return NextResponse.json(
        { error: 'Please enter a valid 6-digit store pincode.', code: 'INVALID_PINCODE' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const taxRegistryKeysToClaim: Array<{ key: string; type: 'gstin' | 'pan'; masked: string }> = [];

    let kycSummary: Record<string, unknown>;
    let lifecycleStatus: 'SUBMITTED' | 'PENDING_REVIEW' = 'SUBMITTED';
    let addressLine = '';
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

      const taxStatus = gstInput.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'PENDING_PROVIDER';
      if (taxStatus !== 'VERIFIED') lifecycleStatus = 'PENDING_REVIEW';

      addressLine = gstInput.registeredAddress.trim();
      kycSummary = {
        registrationType: 'gst_registered',
        taxVerificationStatus: taxStatus,
        verificationSource: gstInput.verificationSource || 'checksum_and_review',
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

      const taxStatus =
        eligibilityOutcome === 'NEEDS_REVIEW'
          ? 'PENDING_REVIEW'
          : panInput.verificationStatus === 'VERIFIED'
            ? 'VERIFIED'
            : 'PENDING_PROVIDER';
      lifecycleStatus = 'PENDING_REVIEW';

      addressLine = panInput.businessAddress.trim();
      landmark = (panInput.landmark || '').trim();
      kycSummary = {
        registrationType: 'non_gst',
        taxVerificationStatus: taxStatus,
        verificationSource: panInput.verificationSource || 'checksum_and_review',
        panMasked: maskPan(panCheck.pan),
        legalName: panInput.registeredName.trim(),
        constitution: panCheck.entityType,
        eligibilityOutcome,
        submittedAt: nowIso,
      };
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
    const finalApprovalStatus = isExistingAdmin
      ? 'APPROVED'
      : 'PENDING_APPROVAL';

    const onboardingRef = adminDb.collection('seller_onboarding').doc(identity.uid);
    const storeRef = adminDb.collection('stores').doc(identity.uid);
    const userRef = adminDb.collection('users').doc(identity.uid);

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

      const existingStoreSnap = await tx.get(storeRef);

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
          updatedAt: nowIso,
        },
        { merge: true }
      );

      const storeNameEn = storeSetup.storeNameEn.trim().slice(0, 100);
      const storeNameKn = (storeSetup.storeNameKn?.trim() || storeNameEn).slice(0, 100);
      const hasOwnDelivery = Boolean(storeSetup.hasOwnDelivery);

      tx.set(
        storeRef,
        {
          ownerUid: identity.uid,
          ownerEmail: userData.email || identity.email || '',
          name: { en: storeNameEn, kn: storeNameKn },
          phone: verifiedPhone,
          upiId: storeSetup.upiId.trim().slice(0, 100),
          cityId,
          pincodes: [cleanPincode],
          hasOwnDelivery,
          deliveryFee: hasOwnDelivery ? Math.max(0, Number(storeSetup.deliveryFee) || 0) : 0,
          freeDeliveryMinCart: hasOwnDelivery ? Math.max(0, Number(storeSetup.freeDeliveryMinCart) || 0) : 0,
          minOrderValue: Math.max(0, Number(storeSetup.minOrderValue) || 0),
          selfPickupEnabled: true,
          pickupPrepMinutes: Math.max(5, Number(storeSetup.pickupPrepMinutes) || 15),
          systemDeliveryEnabled: !hasOwnDelivery,
          closedNote: '',
          kycSummary,
          place: {
            addressLine: addressLine.slice(0, 300),
            landmark: landmark.slice(0, 200),
            openingHours: (storeSetup.openingHours || '07:30 AM - 09:30 PM').slice(0, 100),
            googleMapsUrl: '',
            googlePlaceId: null,
            location: null,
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
            : {}),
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
          phoneVerified: true,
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
