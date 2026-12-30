'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock3,
  Edit3,
  FileCheck2,
  HelpCircle,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { HyloButtonLoader, HyloSpinner } from '@/components/common/HyloLoaders';
import { FormSkeleton } from '@/components/common/HyloSkeletons';
import {
  StickyBar,
  StickyBottomBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { GstinAssistanceDrawer } from '@/components/vendor/GstinAssistanceDrawer';
import { GoogleMapsPlaceImporter, type ImportedGooglePlace } from '@/components/vendor/GoogleMapsPlaceImporter';
import { LaunchPartnerBanner } from '@/components/vendor/LaunchPartnerBanner';
import { MobileOtpWidget, type OtpVerifiedPayload } from '@/components/vendor/MobileOtpWidget';
import { KARNATAKA_TOWNS } from '@/lib/towns/karnataka';
import { UpiQrUploadField } from '@/components/vendor/UpiQrUploadField';
import { apiFetch } from '@/lib/api/client';
import {
  clearClaimedLeadPrefill,
  clearClaimedLeadToken,
  getClaimedLeadPrefill,
  getClaimedLeadToken,
} from '@/lib/leads/claim-client';
import {
  evaluateNonGstEligibility,
  extractPincodeFromAddress,
  isValidUpiId,
  maskMobile,
  normalizeGstin,
  normalizePan,
  validateGstin,
  validatePan,
} from '@/lib/verification/indian-tax';
import type { CityConfig } from '@/types/admin';
import type {
  EligibilityDeclarationDraft,
  GstDetailsDraft,
  NonGstBusinessType,
  OnboardingStep,
  PanDetailsDraft,
  PhoneVerificationMethod,
  PhoneVerificationStatus,
  SellerOnboardingDraft,
  SellerRegistrationType,
  SellerStoreSetupDraft,
} from '@/types/seller-onboarding';
import type { DeliveryLocation } from '@/types/order';

const DeliveryMapPickerModal = dynamic(
  () =>
    import('@/components/customer/DeliveryMapPickerModal').then(
      (module) => module.DeliveryMapPickerModal
    ),
  { ssr: false }
);

interface Props {
  locale: 'en' | 'kn';
  onCompleted?: () => void;
}

const DEFAULT_STORE_SETUP: SellerStoreSetupDraft = {
  storeNameEn: '',
  storeNameKn: '',
  upiId: '',
  cityId: 'shiggaon',
  pincode: '581205',
  openingHours: '',
  pickupPrepMinutes: 15,
  locationConfirmed: false,
};

const DEFAULT_ELIGIBILITY: EligibilityDeclarationDraft = {
  turnoverBand: 'under_limit',
  supplyScope: 'intra_state',
  notCompulsoryCategory: true,
  eligibilityOutcome: 'ELIGIBLE_NON_GST',
  declarationAccepted: false,
};

const BUSINESS_TYPES: Array<{ id: NonGstBusinessType; en: string; kn: string }> = [
  { id: 'kirana_retail', en: 'Kirana / General Store', kn: 'ಕಿರಾಣಿ / ಜನರಲ್ ಸ್ಟೋರ್' },
  { id: 'sole_proprietor', en: 'Sole Proprietorship', kn: 'ಏಕ ಮಾಲೀಕತ್ವದ ವ್ಯಾಪಾರ' },
  { id: 'fresh_produce', en: 'Fruits, Vegetables & Dairy', kn: 'ಹಣ್ಣು, ತರಕಾರಿ ಮತ್ತು ಹಾಲು' },
  { id: 'bakery_dairy', en: 'Bakery & Snacks', kn: 'ಬೇಕರಿ ಮತ್ತು ತಿಂಡಿಗಳು' },
  { id: 'home_business', en: 'Home-based Seller', kn: 'ಮನೆಯಿಂದಲೇ ವ್ಯಾಪಾರ' },
  { id: 'partnership', en: 'Partnership Firm', kn: 'ಪಾಲುದಾರಿಕೆ ಸಂಸ್ಥೆ' },
];

export function SellerOnboardingWizard({ locale, onCompleted }: Props) {
  const isKn = locale === 'kn';
  const tAuth = useTranslations('sellerAuth');
  const { config: publicConfig, ready: publicConfigReady } = usePublicConfig();
  const fulfillmentSettings = publicConfig.fulfillment;
  const defaultStoreSetup = useMemo<SellerStoreSetupDraft>(
    () => ({
      ...DEFAULT_STORE_SETUP,
      deliveryFee: fulfillmentSettings.defaultDeliveryFee,
      freeDeliveryMinCart: fulfillmentSettings.defaultFreeDeliveryMinCart,
      pickupPrepMinutes: fulfillmentSettings.defaultPickupPrepMinutes,
    }),
    [
      fulfillmentSettings.defaultDeliveryFee,
      fulfillmentSettings.defaultFreeDeliveryMinCart,
      fulfillmentSettings.defaultPickupPrepMinutes,
    ]
  );
  const defaultStoreSetupRef = useRef(defaultStoreSetup);
  useEffect(() => {
    defaultStoreSetupRef.current = defaultStoreSetup;
  }, [defaultStoreSetup]);
  const router = useRouter();
  const { user, completeCustomTokenSignIn, refreshSession } = useAuthSession();

  const [loading, setLoading] = useState(true);
  const [savingDraft, setSavingDraft] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [verifyingTax, setVerifyingTax] = useState(false);
  const [assistOpen, setAssistOpen] = useState(false);
  const [showWhyMobile, setShowWhyMobile] = useState(false);
  const [showWhyTax, setShowWhyTax] = useState(false);
  const [showWhyUpi, setShowWhyUpi] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);

  const [cities, setCities] = useState<CityConfig[]>([]);
  const [step, setStep] = useState<OnboardingStep>(1);
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [phoneVerificationStatus, setPhoneVerificationStatus] = useState<
    PhoneVerificationStatus | undefined
  >(undefined);
  const [phoneVerificationMethod, setPhoneVerificationMethod] = useState<
    PhoneVerificationMethod | undefined
  >(undefined);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [registrationType, setRegistrationType] = useState<SellerRegistrationType | undefined>(undefined);

  const [gstinInput, setGstinInput] = useState('');
  const [gstData, setGstData] = useState<GstDetailsDraft | null>(null);

  const [panInput, setPanInput] = useState('');
  const [panData, setPanData] = useState<PanDetailsDraft | null>(null);
  const [businessType, setBusinessType] = useState<NonGstBusinessType>('kirana_retail');
  const [registeredName, setRegisteredName] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [panPincode, setPanPincode] = useState('581205');
  const [eligibility, setEligibility] = useState<EligibilityDeclarationDraft>(DEFAULT_ELIGIBILITY);

  const [storeSetup, setStoreSetup] = useState<SellerStoreSetupDraft>(defaultStoreSetup);
  const [leadClaimToken, setLeadClaimToken] = useState<{ exp: number; sig: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const applyImportedPlace = useCallback((place: ImportedGooglePlace) => {
    setStoreSetup((current) => ({
      ...current,
      storeNameEn: place.nameEn,
      storeNameKn: place.nameKn,
      addressLine: place.formattedAddress,
      pincode: place.pincode || current.pincode,
      openingHours: place.openingHours,
      googlePlaceId: place.placeId,
      googleMapsUrl: place.googleMapsUri,
      location: { lat: place.lat, lng: place.lng },
      locationConfirmed: false,
      placePhone: place.phone,
    }));
    setNoticeMsg(
      locale === 'kn'
        ? 'ಸ್ಥಳದ ವಿವರಗಳನ್ನು ಸೇರಿಸಲಾಗಿದೆ. ಮುಂದುವರಿಯುವ ಮೊದಲು ಎಲ್ಲವನ್ನೂ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ನಕ್ಷೆಯ ಪಿನ್ ದೃಢೀಕರಿಸಿ.'
        : 'Place details added. Review everything and confirm the map pin before continuing.'
    );
    setErrorMsg(null);
  }, [locale]);

  const [completedWelcome, setCompletedWelcome] = useState<{
    storeName: string;
    status: string;
  } | null>(null);

  const draftStorageKey = user ? `hylodirect_seller_draft_${user.uid}` : null;
  const hydratedRef = useRef(false);

  const buildCurrentDraftPayload = useCallback(
    (overrideStep?: OnboardingStep): Partial<SellerOnboardingDraft> => ({
      currentStep: overrideStep ?? step,
      verifiedPhone: verifiedPhone || undefined,
      phoneVerificationStatus,
      phoneVerificationMethod,
      ownerName,
      ownerEmail,
      registrationType,
      gstData: gstData ?? undefined,
      panData:
        panData || panInput
          ? {
              pan: normalizePan(panInput),
              verificationStatus: panData?.verificationStatus || 'UNVERIFIED',
              verificationSource: panData?.verificationSource,
              registeredName: registeredName.trim(),
              panEntityType: panData?.panEntityType || '',
              businessType,
              businessAddress: businessAddress.trim(),
              landmark: landmark.trim(),
              pincode: panPincode,
              eligibility: {
                ...eligibility,
                eligibilityOutcome: evaluateNonGstEligibility({
                  turnoverBand: eligibility.turnoverBand,
                  supplyScope: eligibility.supplyScope,
                  notCompulsoryCategory: eligibility.notCompulsoryCategory,
                }),
              },
              confirmedBySeller: Boolean(panData?.confirmedBySeller),
              notice: panData?.notice,
            }
          : undefined,
      storeSetup,
    }),
    [
      businessAddress,
      businessType,
      eligibility,
      gstData,
      landmark,
      ownerEmail,
      ownerName,
      panData,
      panInput,
      panPincode,
      phoneVerificationMethod,
      phoneVerificationStatus,
      registrationType,
      registeredName,
      step,
      storeSetup,
      verifiedPhone,
    ]
  );

  const saveDraftToServer = useCallback(
    async (overrideStep?: OnboardingStep) => {
      if (!user) return;
      const payload = buildCurrentDraftPayload(overrideStep);
      if (draftStorageKey && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(draftStorageKey, JSON.stringify(payload));
        } catch {
          // Ignore storage quota issues.
        }
      }
      setSavingDraft(true);
      try {
        await apiFetch('/api/v1/seller/onboarding', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      } catch {
        // Non-blocking background auto-save.
      } finally {
        setSavingDraft(false);
      }
    },
    [buildCurrentDraftPayload, draftStorageKey, user]
  );

  useEffect(() => {
    if (!user || !publicConfigReady) return;
    let active = true;

    const hydrate = async () => {
      setLoading(true);
      try {
        const res = await apiFetch('/api/v1/seller/onboarding');
        const data = (await res.json()) as {
          onboarding?: SellerOnboardingDraft;
          cities?: CityConfig[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Could not load onboarding progress.');
        if (!active) return;

        setCities(data.cities || []);
        const remote = data.onboarding;

        let localBackup: Partial<SellerOnboardingDraft> | null = null;
        if (draftStorageKey && typeof window !== 'undefined') {
          try {
            const raw = window.localStorage.getItem(draftStorageKey);
            if (raw) localBackup = JSON.parse(raw) as Partial<SellerOnboardingDraft>;
          } catch {
            localBackup = null;
          }
        }

        const verified = remote?.verifiedPhone || (user.phoneVerified ? user.phone || '' : '');
        setVerifiedPhone(verified);
        setPhoneVerificationStatus(
          remote?.phoneVerificationStatus || (user.phoneVerified ? 'verified' : undefined)
        );
        setPhoneVerificationMethod(
          remote?.phoneVerificationMethod || (user.phoneVerified ? 'otp' : undefined)
        );
        setOwnerName(remote?.ownerName || localBackup?.ownerName || user.displayName || '');
        setOwnerEmail(remote?.ownerEmail || localBackup?.ownerEmail || user.email || '');

        const chosenType = remote?.registrationType || localBackup?.registrationType;
        if (chosenType) setRegistrationType(chosenType);

        const gData = remote?.gstData || localBackup?.gstData;
        if (gData) {
          setGstData(gData);
          setGstinInput(gData.gstin || '');
        }

        const pData = remote?.panData || localBackup?.panData;
        if (pData) {
          setPanData(pData);
          setPanInput(pData.pan || '');
          setRegisteredName(pData.registeredName || '');
          if (pData.businessType) setBusinessType(pData.businessType);
          setBusinessAddress(pData.businessAddress || '');
          setLandmark(pData.landmark || '');
          setPanPincode(pData.pincode || '581205');
          if (pData.eligibility) setEligibility(pData.eligibility);
        }

        const sSetup = remote?.storeSetup || localBackup?.storeSetup;
        const claimed = getClaimedLeadPrefill();
        let pendingSignup: { shopName?: string; ownerName?: string } | null = null;
        if (typeof window !== 'undefined') {
          try {
            const rawPending = window.sessionStorage.getItem('hd_pending_seller_signup_v1');
            if (rawPending) pendingSignup = JSON.parse(rawPending) as { shopName?: string; ownerName?: string };
          } catch {
            pendingSignup = null;
          }
        }
        if (sSetup && sSetup.storeNameEn) {
          setStoreSetup({ ...defaultStoreSetupRef.current, ...sSetup });
          const existingLeadId =
            typeof sSetup.claimedLeadId === 'string' ? sSetup.claimedLeadId.trim() : '';
          if (existingLeadId) {
            const storedToken = getClaimedLeadToken(existingLeadId);
            setLeadClaimToken(
              storedToken ? { exp: storedToken.exp, sig: storedToken.sig } : null
            );
          } else {
            setLeadClaimToken(null);
          }
        } else if (claimed && !sSetup?.storeNameEn) {
          const digits10 = claimed.phoneE164.replace(/\D/g, '').slice(-10);
          const storedToken = getClaimedLeadToken(claimed.leadId);
          setLeadClaimToken(
            storedToken ? { exp: storedToken.exp, sig: storedToken.sig } : null
          );
          setStoreSetup({
            ...defaultStoreSetupRef.current,
            ...(sSetup || {}),
            storeNameEn: claimed.name || '',
            storeNameKn: claimed.nameKnSuggested || claimed.name || '',
            cityId: claimed.city || data.cities?.[0]?.id || 'shiggaon',
            pincode: claimed.pincode || data.cities?.[0]?.pincodes?.[0] || '581205',
            addressLine: claimed.address || '',
            googlePlaceId: claimed.placeId || undefined,
            googleMapsUrl: claimed.googleMapsUrl || undefined,
            placePhone: digits10 || claimed.phoneE164 || undefined,
            vertical: claimed.vertical || undefined,
            claimedLeadId: claimed.leadId,
            claimedPlaceId: storedToken ? storedToken.placeId : claimed.placeId || undefined,
            ...(typeof claimed.lat === 'number' && typeof claimed.lng === 'number'
              ? {
                  location: { lat: claimed.lat, lng: claimed.lng },
                  locationConfirmed: true,
                }
              : {}),
          });
        } else if (sSetup) {
          const existingLeadId =
            typeof sSetup.claimedLeadId === 'string' ? sSetup.claimedLeadId.trim() : '';
          if (existingLeadId) {
            const storedToken = getClaimedLeadToken(existingLeadId);
            setLeadClaimToken(
              storedToken ? { exp: storedToken.exp, sig: storedToken.sig } : null
            );
          } else {
            setLeadClaimToken(null);
          }
          setStoreSetup({
            ...defaultStoreSetupRef.current,
            ...sSetup,
            ...(pendingSignup?.shopName && !sSetup.storeNameEn
              ? { storeNameEn: pendingSignup.shopName }
              : {}),
          });
        } else if (pendingSignup?.shopName) {
          setLeadClaimToken(null);
          setStoreSetup({
            ...defaultStoreSetupRef.current,
            storeNameEn: pendingSignup.shopName,
          });
        } else {
          setLeadClaimToken(null);
          setStoreSetup((prev) => ({
            ...defaultStoreSetupRef.current,
            ...prev,
            ...(data.cities?.[0] ? { cityId: data.cities[0].id } : {}),
          }));
        }

        const restoredStep = (remote?.currentStep || localBackup?.currentStep || (verified ? 3 : 1)) as OnboardingStep;
        setStep(verified && restoredStep <= 2 ? 3 : restoredStep === 2 ? 3 : restoredStep);
        hydratedRef.current = true;
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load your saved progress.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void hydrate();
    return () => {
      active = false;
    };
  }, [draftStorageKey, publicConfigReady, user]);

  // Pre-fill Step 4 Store Setup smartly whenever verified GST/PAN info becomes available.
  const applySmartDefaultsToStoreSetup = useCallback(
    (typeOverride?: SellerRegistrationType) => {
      const activeType = typeOverride || registrationType;
      setStoreSetup((prev) => {
        const next = { ...prev };
        if (activeType === 'gst_registered' && gstData) {
          if (!next.storeNameEn.trim()) {
            next.storeNameEn = (gstData.tradeName || gstData.legalName || '').trim();
          }
          const pin = gstData.detectedPincode || extractPincodeFromAddress(gstData.registeredAddress || '');
          if (pin && (!next.pincode || next.pincode === '581205')) {
            next.pincode = pin;
          }
        } else if (activeType === 'non_gst') {
          if (!next.storeNameEn.trim() && registeredName.trim()) {
            next.storeNameEn = registeredName.trim();
          }
          if (panPincode && (!next.pincode || next.pincode === '581205')) {
            next.pincode = panPincode;
          }
        }
        return next;
      });
    },
    [gstData, panPincode, registeredName, registrationType]
  );

  const gstFormatHint = useMemo(() => {
    if (!gstinInput) return null;
    return validateGstin(gstinInput);
  }, [gstinInput]);

  const panFormatHint = useMemo(() => {
    if (!panInput) return null;
    return validatePan(panInput);
  }, [panInput]);

  const currentEligibilityOutcome = useMemo(
    () =>
      evaluateNonGstEligibility({
        turnoverBand: eligibility.turnoverBand,
        supplyScope: eligibility.supplyScope,
        notCompulsoryCategory: eligibility.notCompulsoryCategory,
      }),
    [eligibility.notCompulsoryCategory, eligibility.supplyScope, eligibility.turnoverBand]
  );

  const handleStep1PhoneLinked = async (payload: OtpVerifiedPayload) => {
    setVerifiedPhone(payload.verifiedPhone);
    setPhoneVerificationStatus(payload.verificationStatus || 'verified');
    setPhoneVerificationMethod(payload.verificationMethod || 'otp');
    setErrorMsg(null);
    setNoticeMsg(
      isKn
        ? `ಮೊಬೈಲ್ ಸಂಖ್ಯೆ +91 ${payload.verifiedPhone} ಯಶಸ್ವಿಯಾಗಿ ಪರಿಶೀಲಿಸಲಾಗಿದೆ.`
        : `Mobile number +91 ${payload.verifiedPhone} verified!`
    );
    await refreshSession();
    setStep(3);
    await saveDraftToServer(3);
  };

  const handleStep1UnverifiedPhone = async (payload: {
    phone: string;
    verificationStatus: 'unverified' | 'temporary_review';
    verificationMethod: 'wa_assisted' | 'manual_fallback';
  }) => {
    setVerifiedPhone(payload.phone);
    setPhoneVerificationStatus(payload.verificationStatus);
    setPhoneVerificationMethod(payload.verificationMethod);
    setErrorMsg(null);
    setNoticeMsg(
      isKn
        ? `ಮೊಬೈಲ್ ಸಂಖ್ಯೆ +91 ${payload.phone} ಉಳಿಸಲಾಗಿದೆ (ಅನುಮೋದನೆಯ ಸಮಯದಲ್ಲಿ ಪರಿಶೀಲಿಸಲಾಗುತ್ತದೆ).`
        : `Mobile number +91 ${payload.phone} saved for review. You can finish setup now.`
    );
    if (user) {
      await apiFetch('/api/v1/seller/onboarding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildCurrentDraftPayload(3),
          currentStep: 3,
          verifiedPhone: payload.phone,
          phoneVerificationStatus: payload.verificationStatus,
          phoneVerificationMethod: payload.verificationMethod,
        }),
      }).catch(() => undefined);
    }
    setStep(3);
  };

  const handleSelectRegistrationType = async (type: SellerRegistrationType) => {
    setRegistrationType(type);
    setErrorMsg(null);
    setNoticeMsg(null);
    // Preserve reusable info when switching between GST and Non-GST!
    if (type === 'non_gst' && !panInput && gstData?.embeddedPan) {
      setPanInput(gstData.embeddedPan);
    }
    if (type === 'non_gst' && !registeredName && (gstData?.legalName || ownerName)) {
      setRegisteredName(gstData?.legalName || ownerName);
    }
    setStep(3);
    await saveDraftToServer(3);
  };

  const handleVerifyGstin = async (overrideGstin?: string) => {
    const candidate = normalizeGstin(overrideGstin ?? gstinInput);
    setGstinInput(candidate);
    setVerifyingTax(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiFetch('/api/v1/seller/verification/gstin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gstin: candidate }),
      });
      const data = (await res.json().catch(() => null)) as {
        result?: GstDetailsDraft;
        error?: string;
      } | null;
      if (!res.ok || !data?.result) {
        throw new Error(data?.error || 'Could not verify GSTIN.');
      }
      setGstData(data.result);
      setNoticeMsg(
        data.result.verificationStatus === 'VERIFIED'
          ? isKn
            ? 'GSTIN ಪರಿಶೀಲಿಸಲಾಗಿದೆ ಮತ್ತು ವ್ಯಾಪಾರ ವಿವರಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಭರ್ತಿ ಮಾಡಲಾಗಿದೆ!'
            : 'GSTIN verified and business details fetched automatically!'
          : isKn
            ? 'GSTIN ಸ್ವರೂಪ ಮತ್ತು ಚೆಕ್ ಡಿಜಿಟ್ ಸರಿಯಾಗಿದೆ. ದಯವಿಟ್ಟು ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ದೃಢೀಕರಿಸಿ.'
            : 'GSTIN format & checksum verified. Please review and confirm your business details below.'
      );
      await saveDraftToServer(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify GSTIN.');
    } finally {
      setVerifyingTax(false);
    }
  };

  const handleVerifyPan = async () => {
    const candidate = normalizePan(panInput);
    setPanInput(candidate);
    setVerifyingTax(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await apiFetch('/api/v1/seller/verification/pan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pan: candidate }),
      });
      const data = (await res.json().catch(() => null)) as {
        result?: Partial<PanDetailsDraft>;
        error?: string;
      } | null;
      if (!res.ok || !data?.result) {
        throw new Error(data?.error || 'Could not verify PAN.');
      }

      const nextPanDraft: PanDetailsDraft = {
        pan: data.result.pan || candidate,
        panMasked: data.result.panMasked,
        verificationStatus: data.result.verificationStatus || 'PENDING_PROVIDER',
        verificationSource: data.result.verificationSource,
        registeredName: data.result.registeredName || registeredName || ownerName,
        panEntityType: data.result.panEntityType || '',
        businessType:
          candidate[3] === 'F'
            ? 'partnership'
            : businessType,
        businessAddress,
        landmark,
        pincode: panPincode,
        eligibility: {
          ...eligibility,
          eligibilityOutcome: currentEligibilityOutcome,
        },
        confirmedBySeller: false,
        verifiedAt: data.result.verifiedAt,
        notice: data.result.notice,
      };
      setPanData(nextPanDraft);
      if (data.result.registeredName) {
        setRegisteredName(data.result.registeredName);
      } else if (!registeredName && ownerName) {
        setRegisteredName(ownerName);
      }
      if (candidate[3] === 'F') setBusinessType('partnership');

      setNoticeMsg(
        data.result.verificationStatus === 'VERIFIED'
          ? isKn
            ? 'PAN ಪರಿಶೀಲಿಸಲಾಗಿದೆ! ಹೆಸರನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತರಲಾಗಿದೆ.'
            : 'PAN verified! Registered name retrieved automatically.'
          : isKn
            ? 'PAN ಸ್ವರೂಪ ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು PAN ಕಾರ್ಡ್ ಮೇಲಿರುವ ಹೆಸರನ್ನು ದೃಢೀಕರಿಸಿ.'
            : 'PAN structure verified. Confirm the name printed on your PAN card below.'
      );
      await saveDraftToServer(3);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify PAN.');
    } finally {
      setVerifyingTax(false);
    }
  };

  const effectiveRegType: SellerRegistrationType = registrationType || 'gst_registered';
  const phase = step === 1 ? 1 : step <= 3 ? 2 : step === 4 ? 3 : 4;
  const phaseToServerStep: ReadonlyArray<OnboardingStep> = [1, 3, 4, 5];

  const handleContinueFromStep3 = async () => {
    setErrorMsg(null);
    if (effectiveRegType === 'gst_registered') {
      if (!gstData || !validateGstin(gstData.gstin).valid) {
        setErrorMsg(
          isKn
            ? 'ದಯವಿಟ್ಟು ಮೊದಲು ಮಾನ್ಯವಾದ 15-ಅಂಕಿಯ GSTIN ಅನ್ನು ಪರಿಶೀಲಿಸಿ.'
            : 'Please enter and verify a valid 15-digit GSTIN first.'
        );
        return;
      }
      if (!gstData.legalName.trim() && !gstData.tradeName.trim()) {
        setErrorMsg(
          isKn
            ? 'ದಯವಿಟ್ಟು ಕಾನೂನುಬದ್ಧ ಅಥವಾ ವ್ಯಾಪಾರದ ಹೆಸರನ್ನು ದೃಢೀಕರಿಸಿ.'
            : 'Please confirm your legal or trade business name.'
        );
        return;
      }
      if (!gstData.registeredAddress.trim()) {
        setErrorMsg(
          isKn
            ? 'ದಯವಿಟ್ಟು ನೋಂದಾಯಿತ ವ್ಯಾಪಾರ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.'
            : 'Please confirm your registered business address.'
        );
        return;
      }
      setGstData({ ...gstData, confirmedBySeller: true });
      applySmartDefaultsToStoreSetup('gst_registered');
      setStep(4);
      await saveDraftToServer(4);
      return;
    }

    const panCheck = validatePan(panInput);
    if (!panCheck.valid) {
      setErrorMsg(
        isKn
          ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ PAN ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-character PAN.'
      );
      return;
    }
    if (!registeredName.trim()) {
      setErrorMsg(
        isKn
          ? 'ದಯವಿಟ್ಟು PAN ನಲ್ಲಿರುವ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter the business or individual name as on your PAN.'
      );
      return;
    }
    if (!businessAddress.trim()) {
      setErrorMsg(
        isKn
          ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಅಂಗಡಿ ಅಥವಾ ವ್ಯಾಪಾರದ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter your store or business address.'
      );
      return;
    }
    if (!/^\d{6}$/.test(panPincode)) {
      setErrorMsg(
        isKn ? 'ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Please enter a valid 6-digit pincode.'
      );
      return;
    }
    if (currentEligibilityOutcome === 'GST_REQUIRED') {
      setErrorMsg(
        isKn
          ? 'ಭಾರತೀಯ GST ನಿಯಮಗಳ ಪ್ರಕಾರ ನಿಮ್ಮ ವ್ಯಾಪಾರಕ್ಕೆ GSTIN ಅಗತ್ಯವಿದೆ. ದಯವಿಟ್ಟು GST ನೋಂದಾಯಿತ ಆಯ್ಕೆಗೆ ಬದಲಿಸಿ.'
          : 'Based on Indian GST rules for your turnover or inter-state supply, a GSTIN is required. Switch to GST Registered Business above.'
      );
      return;
    }
    if (!eligibility.declarationAccepted) {
      setErrorMsg(
        isKn
          ? 'ದಯವಿಟ್ಟು GST ಅರ್ಹತಾ ಘೋಷಣೆಯನ್ನು ದೃಢೀಕರಿಸಿ.'
          : 'Please tick the GST eligibility confirmation box to proceed.'
      );
      return;
    }

    setPanData((prev) => ({
      pan: panCheck.pan,
      panMasked: prev?.panMasked,
      verificationStatus: prev?.verificationStatus || 'FORMAT_VALID',
      verificationSource: prev?.verificationSource || 'checksum_and_review',
      registeredName: registeredName.trim(),
      panEntityType: prev?.panEntityType || panCheck.entityType || '',
      businessType,
      businessAddress: businessAddress.trim(),
      landmark: landmark.trim(),
      pincode: panPincode,
      eligibility: {
        ...eligibility,
        eligibilityOutcome: currentEligibilityOutcome,
      },
      confirmedBySeller: true,
      notice: prev?.notice,
    }));

    applySmartDefaultsToStoreSetup('non_gst');
    setStep(4);
    await saveDraftToServer(4);
  };

  const handleContinueFromStep4 = async () => {
    setErrorMsg(null);
    if (!storeSetup.storeNameEn.trim()) {
      setErrorMsg(
        isKn ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಅಂಗಡಿಯ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your store display name.'
      );
      return;
    }
    if (!storeSetup.addressLine?.trim()) {
      setErrorMsg(isKn ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ವಿಳಾಸ ನಮೂದಿಸಿ.' : 'Please enter the store address.');
      return;
    }
    if (!isValidUpiId(storeSetup.upiId)) {
      setErrorMsg(
        isKn
          ? 'ಮಾನ್ಯವಾದ UPI ID ನಮೂದಿಸಿ (ಉದಾ: myshop@ybl ಅಥವಾ 9845012345@okicici).'
          : 'Please enter a valid UPI ID (e.g., myshop@ybl or 9845012345@okicici).'
      );
      return;
    }
    if (!storeSetup.openingHours.trim()) {
      setErrorMsg(isKn ? 'ಅಂಗಡಿಯ ತೆರೆಯುವ ಸಮಯ ನಮೂದಿಸಿ.' : 'Please enter the store opening hours.');
      return;
    }
    if (!/^\d{6}$/.test(storeSetup.pincode)) {
      setErrorMsg(
        isKn ? 'ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Please enter a valid 6-digit delivery pincode.'
      );
      return;
    }
    if (!storeSetup.location || storeSetup.locationConfirmed !== true) {
      setErrorMsg(
        isKn
          ? 'ದಯವಿಟ್ಟು OSM ನಕ್ಷೆಯಲ್ಲಿ ಅಂಗಡಿಯ ಸ್ಥಳವನ್ನು ಪರಿಶೀಲಿಸಿ ಉಳಿಸಿ.'
          : 'Please confirm and save the store location on the OpenStreetMap pin.'
      );
      return;
    }
    if (typeof storeSetup.hasOwnDelivery !== 'boolean') {
      setErrorMsg(
        isKn ? 'ಡೆಲಿವರಿ ವಿಧಾನವನ್ನು ಆಯ್ಕೆಮಾಡಿ.' : 'Please choose how orders will be fulfilled.'
      );
      return;
    }
    const manualAmounts = [
      storeSetup.deliveryFee,
      storeSetup.freeDeliveryMinCart,
      storeSetup.minOrderValue,
    ];
    if (manualAmounts.some((amount) => typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0)) {
      setErrorMsg(
        isKn
          ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ, ಉಚಿತ ಡೆಲಿವರಿ ಮಿತಿ ಮತ್ತು ಕನಿಷ್ಠ ಆರ್ಡರ್ ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.'
          : 'Enter the delivery fee, free-delivery threshold, and minimum order value. Use 0 when not applicable.'
      );
      return;
    }
    setStep(5);
    await saveDraftToServer(5);
  };

  const handleCompleteRegistration = async () => {
    if (submitting) return;
    const hasAvailableMode =
      (storeSetup.hasOwnDelivery === true && fulfillmentSettings.storeDeliveryEnabled) ||
      fulfillmentSettings.selfPickupEnabled ||
      (storeSetup.hasOwnDelivery !== true && fulfillmentSettings.runnerEnabled);
    if (!hasAvailableMode) {
      setErrorMsg(
        isKn
          ? 'ಈ ಅಂಗಡಿಗೆ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿರುವ ಪೂರೈಕೆ ವಿಧಾನವಿಲ್ಲ. ಅಂಗಡಿ ಡೆಲಿವರಿ, ಪಿಕಪ್ ಅಥವಾ ರನ್ನರ್ ಲಭ್ಯವಾಗುವವರೆಗೆ ಕಾಯಿರಿ.'
          : 'This store has no available fulfillment mode. Choose store delivery or wait until pickup/runner service is enabled.'
      );
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const basePayload = buildCurrentDraftPayload(5);
      const activeClaimLeadId =
        typeof storeSetup.claimedLeadId === 'string' ? storeSetup.claimedLeadId.trim() : '';
      const effectiveClaimToken = activeClaimLeadId
        ? leadClaimToken ?? getClaimedLeadToken(activeClaimLeadId)
        : null;
      const payload =
        activeClaimLeadId && effectiveClaimToken
          ? {
              ...basePayload,
              leadClaimToken: {
                exp: effectiveClaimToken.exp,
                sig: effectiveClaimToken.sig,
              },
            }
          : basePayload;
      const res = await apiFetch('/api/v1/seller/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        status?: string;
        customToken?: string | null;
        store?: { name?: { en?: string } };
        error?: string;
        code?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        if (data?.code === 'INVALID_LEAD_CLAIM_TOKEN') {
          clearClaimedLeadToken();
          setLeadClaimToken(null);
          throw new Error(tAuth('claimInvalidOrExpired'));
        }
        const message =
          data?.code === 'DUPLICATE_STORE'
            ? isKn
              ? 'ಇದೇ ರೀತಿಯ ವಿವರಗಳ ಅಂಗಡಿ ಈಗಾಗಲೇ ನೋಂದಾಯಿತವಾಗಿದೆ. ಬೆಂಬಲ ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ.'
              : 'A store with matching details is already registered. Contact HyloDirect support.'
            : data?.error || 'Could not complete seller registration.';
        throw new Error(message);
      }

      if (data.customToken) {
        await completeCustomTokenSignIn(data.customToken, { requestedRole: 'vendor' });
      } else {
        await refreshSession();
      }

      if (draftStorageKey && typeof window !== 'undefined') {
        window.localStorage.removeItem(draftStorageKey);
      }
      clearClaimedLeadPrefill();
      setLeadClaimToken(null);

      setCompletedWelcome({
        storeName: data.store?.name?.en || storeSetup.storeNameEn,
        status: data.status || 'SUBMITTED',
      });

      window.setTimeout(() => {
        if (onCompleted) {
          onCompleted();
        } else {
          router.replace(`/${locale}/vendor/dashboard`);
        }
      }, 1100);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not finish registration. Please review your details.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const phaseLabels = isKn
    ? ['ಮೊಬೈಲ್', 'ಗುರುತು & GST/PAN', 'ಅಂಗಡಿ & UPI', 'ಲೈವ್ ಮಾಡಿ']
    : ['Mobile', 'Identity & Tax', 'Store & UPI', 'Go Live'];

  if (loading) {
    return (
      <div className="space-y-3">
        <FormSkeleton fields={4} />
        <p className="text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
          {isKn ? 'ನಿಮ್ಮ ಉಳಿಸಿದ ನೋಂದಣಿ ವಿವರಗಳನ್ನು ತರುತ್ತಿದ್ದೇವೆ...' : 'Restoring your saved onboarding progress...'}
        </p>
      </div>
    );
  }

  if (completedWelcome) {
    return (
      <div className="hd-surface space-y-4 p-6 text-center sm:p-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/45 text-[#10B981]">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h2 className="text-xl font-extrabold text-[#1E3A8A] dark:text-blue-300">
          {isKn
            ? `ಸ್ವಾಗತ, ${completedWelcome.storeName}!`
            : `Welcome to HyloDirect, ${completedWelcome.storeName}!`}
        </h2>
        <p className="mx-auto max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {isKn
            ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧವಾಗಿದೆ! ಮುಂದಿನ ಹಂತಕ್ಕಾಗಿ ಮಾರಾಟಗಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಕರೆದೊಯ್ಯುತ್ತಿದ್ದೇವೆ: ಮಾಸ್ಟರ್ ಕ್ಯಾಟಲಾಗ್‌ನಿಂದ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ ಅಥವಾ ಹೊಸ SKU ರಚಿಸಿ, ನಂತರ ಅನುಮೋದನೆಗೆ ಸಲ್ಲಿಸಿ.'
            : 'Your store profile is saved! Opening your Seller Portal checklist so you can add products from the Master Catalogue or create custom SKUs and submit your store for Admin approval.'}
        </p>
        <div className="flex justify-center pt-1">
          <HyloSpinner size="sm" label={null} />
        </div>
      </div>
    );
  }

  return (
    <StickyContainer hasBottomBar className="space-y-4">
      {/* Single Unified Onboarding Progress Header */}
      <StickyBar
        position="top"
        maxWidthClass="max-w-4xl"
        ariaLabel={isKn ? 'ನೋಂದಣಿ ಪ್ರಗತಿ' : 'Onboarding progress'}
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 sm:text-sm">
                {isKn
                  ? `ಹಂತ ${phase} / 4 · ${phaseLabels[phase - 1]}`
                  : `Phase ${phase} of 4 · ${phaseLabels[phase - 1]}`}
              </span>
              <span className="shrink-0 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                {phase}/4 · {Math.round((phase / 4) * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              {verifiedPhone && (
                <span className="hidden items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 sm:inline-flex">
                  <BadgeCheck className="h-3.5 w-3.5 text-[#10B981]" />
                  +91 {maskMobile(verifiedPhone)}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                {savingDraft ? (
                  <>
                    <Clock3 className="h-3 w-3 animate-spin" />
                    {isKn ? 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...' : 'Saving...'}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
                    {lastSavedAt
                      ? isKn
                        ? `ಉಳಿಸಲಾಗಿದೆ ${lastSavedAt}`
                        : `Saved ${lastSavedAt}`
                      : isKn
                        ? 'ಸ್ವಯಂ-ಉಳಿತಾಯ'
                        : 'Auto-saved'}
                  </>
                )}
              </span>
            </div>
          </div>

          <div
            role="progressbar"
            aria-valuenow={Math.round((phase / 4) * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
          >
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-[#1E3A8A] to-[#F59E0B] transition-transform duration-300"
              style={{ transform: `scaleX(${Math.round((phase / 4) * 100) / 100})` }}
            />
          </div>

          <div className="grid grid-cols-4 gap-1.5 pt-0.5">
            {phaseLabels.map((label, idx) => {
              const phaseNum = idx + 1;
              const targetStep = phaseToServerStep[idx];
              const isDone = phaseNum < phase || (phaseNum === 1 && Boolean(verifiedPhone));
              const isCurrent = phaseNum === phase;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={phaseNum > phase || (phaseNum === 1 && Boolean(verifiedPhone))}
                  onClick={() => {
                    if (phaseNum < phase && !(phaseNum === 1 && verifiedPhone)) {
                      setStep(targetStep);
                      setErrorMsg(null);
                    }
                  }}
                  className="inline-flex min-w-0 items-center gap-1 text-left disabled:cursor-default"
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                      isCurrent
                        ? 'bg-[#1E3A8A] text-[#F59E0B]'
                        : isDone
                          ? 'bg-[#10B981] text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {isDone ? '✓' : phaseNum}
                  </span>
                  <span
                    className={`truncate text-xs font-bold ${
                      isCurrent
                        ? 'text-[#1E3A8A] dark:text-blue-300'
                        : isDone
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-400'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </StickyBar>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium leading-[1.4] text-rose-900 dark:border-rose-700/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <span className="min-w-0 break-words">{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {/* STEP 1: Verify Mobile Number (Skipped automatically if already OTP verified) */}
      {step === 1 && (
        <div className="hd-surface space-y-4 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {isKn ? 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ದೃಢೀಕರಿಸಿ' : 'Verify Your Mobile Number'}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {isKn
                  ? 'ನೀವು ಮುಂದುವರಿಯುವ ಮೊದಲು ಒಮ್ಮೆ ಮಾತ್ರ OTP ಮೂಲಕ ಪರಿಶೀಲಿಸಿ.'
                  : 'Quick one-time OTP verification so you can manage orders seamlessly.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowWhyMobile((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#F59E0B]" />
              {isKn ? 'ಏಕೆ?' : 'Why?'}
            </button>
          </div>

          {showWhyMobile && (
            <div className="rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/40 p-3 text-xs leading-relaxed text-[#1E3A8A] dark:text-blue-300">
              {isKn
                ? 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯು ನಕಲಿ ಅಂಗಡಿಗಳನ್ನು ತಡೆಯುತ್ತದೆ, ಆರ್ಡರ್ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಕಳುಹಿಸುತ್ತದೆ ಮತ್ತು ಮುಂದೆ OTP ಮೂಲಕ ತ್ವರಿತ ಲಾಗಿನ್ ನೀಡುತ್ತದೆ.'
                : 'Your mobile number protects your store from duplicate listings, receives instant customer order alerts, and enables 1-tap OTP login later.'}
            </div>
          )}

          <MobileOtpWidget
            locale={locale}
            mode="link"
            initialPhone={verifiedPhone}
            otpEnabled={publicConfig.verification?.phoneOtpEnabled ?? false}
            otpProvider={publicConfig.verification?.phoneOtpProvider ?? 'none'}
            onVerified={handleStep1PhoneLinked}
            onContinueUnverified={handleStep1UnverifiedPhone}
          />
        </div>
      )}

      {/* PHASE 2: Consolidated Tax & Business Verification (GST Registered or Non-GST PAN toggle) */}
      {phase === 2 && (
        <div className="hd-surface space-y-4 p-4 sm:p-6">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {isKn ? 'ವ್ಯಾಪಾರ ಮತ್ತು ತೆರಿಗೆ ಗುರುತು' : 'Business & Tax Verification'}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'GSTIN ಇದ್ದರೆ ವಿವರಗಳು ಸ್ವಯಂ-ಭರ್ತಿಯಾಗುತ್ತವೆ. ಇಲ್ಲದಿದ್ದರೆ PAN ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ.'
                : 'Have a GSTIN? Details auto-fill instantly. Eligible small stores can continue with PAN.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => void handleSelectRegistrationType('gst_registered')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold transition ${
                effectiveRegType === 'gst_registered'
                  ? 'bg-[#1E3A8A] text-[#F59E0B] shadow-xs'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
              }`}
            >
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span>{isKn ? 'GST ನೋಂದಾಯಿತ' : 'GST Registered'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSelectRegistrationType('non_gst')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-extrabold transition ${
                effectiveRegType === 'non_gst'
                  ? 'bg-[#10B981] text-white shadow-xs'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950'
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
              <span>{isKn ? 'GST ಇಲ್ಲ (PAN)' : 'No GST (PAN)'}</span>
            </button>
          </div>
        </div>
      )}

      {/* PHASE 2A: GSTIN Verification & Auto-Populate */}
      {phase === 2 && effectiveRegType === 'gst_registered' && (
        <div className="hd-surface space-y-4 p-5 sm:p-6">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {isKn ? 'ನಿಮ್ಮ GSTIN ಪರಿಶೀಲಿಸಿ' : 'Verify Your GSTIN'}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'ಕೇವಲ ಒಂದು ಸಂಖ್ಯೆ — ನಿಮ್ಮ ವ್ಯಾಪಾರದ ಮಾಹಿತಿಯನ್ನು ನಾವು ಪಡೆಯುತ್ತೇವೆ.'
                : 'Just one input — we validate and retrieve your business details for confirmation.'}
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="gstin-input" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isKn ? '15-ಅಂಕಿಯ GSTIN ಸಂಖ್ಯೆ' : '15-Character GSTIN Number'}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="gstin-input"
                type="text"
                maxLength={15}
                value={gstinInput}
                onChange={(e) => {
                  setGstinInput(normalizeGstin(e.target.value));
                  setErrorMsg(null);
                }}
                placeholder="29ABCDE1234F1Z5"
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-3 font-mono text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] focus:ring-2 focus:ring-[#1E3A8A]/15"
              />
              <button
                type="button"
                disabled={verifyingTax || !gstFormatHint?.valid}
                onClick={() => void handleVerifyGstin()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-3 text-xs font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
              >
                {verifyingTax ? (
                  <HyloButtonLoader label={isKn ? 'ಪರಿಶೀಲಿಸುತ್ತಿದೆ...' : 'Fetching...'} />
                ) : (
                  <span>{isKn ? 'ಪರಿಶೀಲಿಸಿ & ವಿವರ ಪಡೆಯಿರಿ' : 'Verify & Fetch Details'}</span>
                )}
              </button>
            </div>

            {gstFormatHint && (
              <div className="text-xs font-semibold">
                {gstFormatHint.valid ? (
                  <span className="inline-flex items-center gap-1.5 text-[#10B981]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isKn
                      ? `ಮಾನ್ಯ ಸ್ವರೂಪ · ${gstFormatHint.stateName} · ${gstFormatHint.constitution}`
                      : `Valid checksum · ${gstFormatHint.stateName} · ${gstFormatHint.constitution}`}
                  </span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300">
                    {gstFormatHint.errorCode === 'LENGTH'
                      ? isKn
                        ? `${gstinInput.length}/15 ಅಕ್ಷರಗಳು`
                        : `${gstinInput.length}/15 characters entered`
                      : gstFormatHint.errorCode === 'CHECKSUM'
                        ? isKn
                          ? 'ಕೊನೆಯ ಅಕ್ಷರ (15ನೇ ಚೆಕ್ ಡಿಜಿಟ್) ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ — ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ.'
                          : 'The 15th check digit does not match — double-check for a typo.'
                        : isKn
                          ? 'ಉದಾ: 29ABCDE1234F1Z5 (ಮೊದಲ 2 ಅಂಕಿ ರಾಜ್ಯ ಕೋಡ್)'
                          : 'Format: 2 state digits + 10-char PAN + entity + Z + check digit'}
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setAssistOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1E3A8A]/25 dark:border-blue-700/55 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 shadow-2xs transition hover:border-[#1E3A8A] dark:hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/45 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A]"
            >
              <HelpCircle className="h-4 w-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
              <span className="underline decoration-[#1E3A8A]/40 underline-offset-2">
                {isKn
                  ? 'ನಿಮ್ಮ GSTIN ಗೊತ್ತಿಲ್ಲವೇ? ಇಲ್ಲಿ ಹುಡುಕಿ'
                  : "Don't know your GSTIN? Find it here"}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {gstData && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/75 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                  <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    {isKn ? 'GST ವ್ಯಾಪಾರ ದೃಢೀಕರಣ ಕಾರ್ಡ್' : 'Business Confirmation Card'}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                    gstData.verificationStatus === 'VERIFIED'
                      ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  {gstData.verificationStatus === 'VERIFIED'
                    ? isKn
                      ? 'ಅಧಿಕೃತವಾಗಿ ಪರಿಶೀಲಿಸಲಾಗಿದೆ'
                      : 'Verified via GST Registry'
                    : isKn
                      ? 'ಸ್ವರೂಪ ಪರಿಶೀಲಿತ · ವಿಮರ್ಶೆಗೆ ಬಾಕಿ'
                      : 'Checksum Verified · Pending Portal Sync'}
                </span>
              </div>

              {gstData.notice && (
                <p className="rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/45 px-3 py-2 text-xs leading-relaxed text-[#1E3A8A] dark:text-blue-300">
                  {gstData.notice}
                </p>
              )}

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2.5 ring-1 ring-slate-200/80 dark:ring-slate-700">
                  <span className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isKn ? 'ರಾಜ್ಯ' : 'State'}
                  </span>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {gstData.stateName} ({gstData.stateCode})
                  </span>
                </div>
                <div className="rounded-xl bg-white dark:bg-slate-900 p-2.5 ring-1 ring-slate-200/80 dark:ring-slate-700">
                  <span className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isKn ? 'ವ್ಯಾಪಾರ ರಚನೆ' : 'Business Constitution'}
                  </span>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{gstData.constitution}</span>
                </div>
              </div>

              {gstData.verificationStatus === 'VERIFIED' ? (
                <div className="space-y-2 rounded-xl bg-white dark:bg-slate-900 p-3 ring-1 ring-emerald-200">
                  <div>
                    <span className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
                      {isKn ? 'ಕಾನೂನುಬದ್ಧ ವ್ಯಾಪಾರದ ಹೆಸರು' : 'Legal Business Name'}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{gstData.legalName}</span>
                  </div>
                  {gstData.tradeName && (
                    <div>
                      <span className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
                        {isKn ? 'ವ್ಯಾಪಾರದ ಹೆಸರು (Trade Name)' : 'Trade Name'}
                      </span>
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{gstData.tradeName}</span>
                    </div>
                  )}
                  <div>
                    <span className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase">
                      {isKn ? 'ನೋಂದಾಯಿತ ವಿಳಾಸ' : 'Registered Business Address'}
                    </span>
                    <span className="text-xs text-slate-700 dark:text-slate-300">{gstData.registeredAddress}</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isKn ? 'ಕಾನೂನುಬದ್ಧ ವ್ಯಾಪಾರದ ಹೆಸರು' : 'Legal Business Name (as on GST Certificate)'}
                    </label>
                    <input
                      value={gstData.legalName}
                      onChange={(e) => setGstData({ ...gstData, legalName: e.target.value })}
                      placeholder={isKn ? 'ಉದಾ: ಶ್ರೀ ಸಿದ್ಧಾರ್ಥ ಕಿರಾಣಿ ಸ್ಟೋರ್' : 'e.g. Sri Siddharth Enterprises'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isKn ? 'ವ್ಯಾಪಾರದ ಹೆಸರು (Trade Name)' : 'Trade Name (optional if same)'}
                    </label>
                    <input
                      value={gstData.tradeName}
                      onChange={(e) => setGstData({ ...gstData, tradeName: e.target.value })}
                      placeholder={isKn ? 'ಗ್ರಾಹಕರಿಗೆ ಕಾಣಿಸುವ ಹೆಸರು' : 'Storefront / trade name'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                      {isKn ? 'ನೋಂದಾಯಿತ ವ್ಯಾಪಾರ ವಿಳಾಸ' : 'Registered Business Address'}
                    </label>
                    <textarea
                      rows={2}
                      value={gstData.registeredAddress}
                      onChange={(e) =>
                        setGstData({
                          ...gstData,
                          registeredAddress: e.target.value,
                          detectedPincode: extractPincodeFromAddress(e.target.value) || gstData.detectedPincode,
                        })
                      }
                      placeholder={isKn ? 'ರಸ್ತೆ, ಪ್ರದೇಶ, ನಗರ, ಪಿನ್‌ಕೋಡ್' : 'Street, Area, City, Pincode'}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PHASE 2B: Non-GST PAN & Eligibility Flow */}
      {phase === 2 && effectiveRegType === 'non_gst' && (
        <div className="hd-surface space-y-4 p-5 sm:p-6">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {isKn ? 'PAN ಪರಿಶೀಲನೆ ಮತ್ತು GST ಅರ್ಹತೆ' : 'PAN Verification & GST Eligibility'}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'ನಾವು PAN ಮೂಲಕ ನಿಮ್ಮ ಗುರುತನ್ನು ಪರಿಶೀಲಿಸುತ್ತೇವೆ ಮತ್ತು GST ನಿಯಮದ ಅರ್ಹತೆಯನ್ನು ಖಚಿತಪಡಿಸುತ್ತೇವೆ.'
                : 'We verify your PAN identity and confirm whether your business qualifies without GST.'}
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="pan-input" className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isKn ? '10-ಅಂಕಿಯ PAN ಸಂಖ್ಯೆ' : '10-Character PAN Number'}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="pan-input"
                type="text"
                maxLength={10}
                value={panInput}
                onChange={(e) => {
                  setPanInput(normalizePan(e.target.value));
                  setErrorMsg(null);
                }}
                placeholder="ABCDE1234F"
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-3 font-mono text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-100 focus:border-[#1E3A8A] dark:focus:border-[#F59E0B] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] focus:ring-2 focus:ring-[#1E3A8A]/15"
              />
              <button
                type="button"
                disabled={verifyingTax || !panFormatHint?.valid}
                onClick={() => void handleVerifyPan()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-3 text-xs font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
              >
                {verifyingTax ? (
                  <HyloButtonLoader label={isKn ? 'ಪರಿಶೀಲಿಸುತ್ತಿದೆ...' : 'Verifying...'} />
                ) : (
                  <span>{isKn ? 'PAN ಪರಿಶೀಲಿಸಿ' : 'Verify PAN'}</span>
                )}
              </button>
            </div>

            {panFormatHint && (
              <p className={`text-xs font-semibold ${panFormatHint.valid ? 'text-[#10B981]' : 'text-amber-700 dark:text-amber-300'}`}>
                {panFormatHint.valid
                  ? isKn
                    ? `ಮಾನ್ಯ PAN · ${panFormatHint.entityType}`
                    : `Valid PAN · ${panFormatHint.entityType}`
                  : isKn
                    ? '5 ಅಕ್ಷರಗಳು + 4 ಅಂಕಿಗಳು + 1 ಅಕ್ಷರ (ಉದಾ: ABCDE1234F)'
                    : 'Format: 5 letters + 4 digits + 1 letter (e.g., ABCDE1234F)'}
              </p>
            )}
          </div>

          {panData?.notice && (
            <p className="rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/45 px-3 py-2 text-xs leading-relaxed text-[#1E3A8A] dark:text-blue-300">
              {panData.notice}
            </p>
          )}

          <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ವ್ಯಾಪಾರ / ಮಾಲೀಕರ ಹೆಸರು (PAN ನಲ್ಲಿರುವಂತೆ)' : 'Business / Individual Name (as per PAN)'}
              </label>
              <input
                value={registeredName}
                readOnly={panData?.verificationStatus === 'VERIFIED' && Boolean(panData.registeredName)}
                onChange={(e) => setRegisteredName(e.target.value)}
                placeholder={isKn ? 'PAN ಕಾರ್ಡ್‌ನಲ್ಲಿರುವ ಪೂರ್ಣ ಹೆಸರು' : 'Full name as printed on PAN card'}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 read-only:bg-emerald-50/40 read-only:font-bold"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ವ್ಯಾಪಾರದ ಪ್ರಕಾರ' : 'Business Type'}
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {BUSINESS_TYPES.map((bt) => (
                  <button
                    key={bt.id}
                    type="button"
                    onClick={() => setBusinessType(bt.id)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      businessType === bt.id
                        ? 'border-[#1E3A8A] dark:border-blue-400 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isKn ? bt.kn : bt.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isKn ? 'ಅಂಗಡಿ / ವ್ಯಾಪಾರದ ವಿಳಾಸ' : 'Business / Shop Address'}
                </label>
                <input
                  value={businessAddress}
                  onChange={(e) => setBusinessAddress(e.target.value)}
                  placeholder={isKn ? 'ಮುಖ್ಯ ರಸ್ತೆ, ಮಾರುಕಟ್ಟೆ' : 'e.g. Main Market Road'}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isKn ? 'ಪಿನ್‌ಕೋಡ್' : 'Pincode'}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={panPincode}
                  onChange={(e) => setPanPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit pincode"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* GST Eligibility Quick Check */}
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ತ್ವರಿತ GST ಅರ್ಹತಾ ಪರಿಶೀಲನೆ' : 'Quick GST Exemption Check'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {isKn
                      ? 'ಭಾರತೀಯ GST ನಿಯಮಗಳಿಗೆ ಅನುಸಾರವಾಗಿರಲು 3 ಸರಳ ಪ್ರಶ್ನೆಗಳು.'
                      : '3 simple questions to keep your store compliant with Indian GST rules.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWhyTax((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700"
                >
                  <HelpCircle className="h-3 w-3 text-[#F59E0B]" />
                  {isKn ? 'ಏಕೆ?' : 'Why?'}
                </button>
              </div>

              {showWhyTax && (
                <p className="rounded-xl bg-white dark:bg-slate-900 p-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700">
                  {isKn
                    ? 'GST ಇಲ್ಲದಿರುವುದರಿಂದಲೇ ವಿನಾಯಿತಿ ಸಿಗುವುದಿಲ್ಲ — ವಾರ್ಷಿಕ ವಹಿವಾಟು ಮತ್ತು ಅಂತರ-ರಾಜ್ಯ ಪೂರೈಕೆಗೆ ಅನುಗುಣವಾಗಿ ಅರ್ಹತೆ ನಿರ್ಧರಿಸಲಾಗುತ್ತದೆ.'
                    : 'Not having a GSTIN does not automatically make a business GST-exempt. Thresholds (generally ₹40L goods / ₹20L services) and intra-state rules apply.'}
                </p>
              )}

              <div>
                <p className="mb-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isKn ? '1. ನಿಮ್ಮ ವಾರ್ಷಿಕ ವಹಿವಾಟು (Turnover)?' : '1. Estimated annual business turnover?'}
                </p>
                <div className="grid gap-1.5 sm:grid-cols-3">
                  {[
                    { id: 'under_limit' as const, en: 'Within GST limit (≤ ₹40L)', kn: 'ಮಿತಿಯ ಒಳಗೆ (≤ ₹40L)' },
                    { id: 'unsure' as const, en: 'Not sure right now', kn: 'ಖಚಿತವಾಗಿಲ್ಲ' },
                    { id: 'above_limit' as const, en: 'Above GST threshold', kn: 'ಮಿತಿಗಿಂತ ಹೆಚ್ಚು' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEligibility({ ...eligibility, turnoverBand: opt.id })}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        eligibility.turnoverBand === opt.id
                          ? 'border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs'
                          : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isKn ? opt.kn : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isKn ? '2. ನೀವು ಎಲ್ಲಿ ಮಾರಾಟ ಮಾಡುತ್ತೀರಿ?' : '2. Where do you sell & ship orders?'}
                </p>
                <div className="grid gap-1.5 sm:grid-cols-3">
                  {[
                    { id: 'intra_state' as const, en: 'Within my state only', kn: 'ನನ್ನ ರಾಜ್ಯದೊಳಗೆ ಮಾತ್ರ' },
                    { id: 'unsure' as const, en: 'Not sure', kn: 'ಖಚಿತವಾಗಿಲ್ಲ' },
                    { id: 'inter_state' as const, en: 'Across other states', kn: 'ಇತರ ರಾಜ್ಯಗಳಿಗೂ' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEligibility({ ...eligibility, supplyScope: opt.id })}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        eligibility.supplyScope === opt.id
                          ? 'border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 text-[#1E3A8A] dark:text-blue-300 shadow-2xs'
                          : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isKn ? opt.kn : opt.en}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl bg-white dark:bg-slate-900 p-3 text-xs text-slate-700 dark:text-slate-300 ring-1 ring-slate-200 dark:ring-slate-700">
                <input
                  type="checkbox"
                  checked={eligibility.notCompulsoryCategory}
                  onChange={(e) =>
                    setEligibility({ ...eligibility, notCompulsoryCategory: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-[#1E3A8A] dark:text-blue-300"
                />
                <span>
                  {isKn
                    ? 'ನನ್ನ ವ್ಯಾಪಾರವು ಕಡ್ಡಾಯ GST ನೋಂದಣಿ ವರ್ಗದ ಅಡಿಯಲ್ಲಿ ಬರುವುದಿಲ್ಲ ಎಂದು ದೃಢೀಕರಿಸುತ್ತೇನೆ.'
                    : 'I confirm my business is not in a category requiring compulsory GST registration regardless of turnover.'}
                </span>
              </label>

              {currentEligibilityOutcome === 'GST_REQUIRED' ? (
                <div className="space-y-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-300">
                  <div className="flex items-start gap-2 font-bold">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>
                      {isKn
                        ? 'ನಿಮ್ಮ ಆಯ್ಕೆಗಳ ಪ್ರಕಾರ GSTIN ನೋಂದಣಿ ಅಗತ್ಯವಿದೆ.'
                        : 'Based on your answers, Indian GST rules require a valid GSTIN.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRegistrationType('gst_registered');
                      setAssistOpen(true);
                    }}
                    className="rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    {isKn ? 'GST ನೋಂದಾಯಿತ ಆಯ್ಕೆಗೆ ಬದಲಿಸಿ →' : 'Switch to GST Registered & Find GSTIN →'}
                  </button>
                </div>
              ) : currentEligibilityOutcome === 'NEEDS_REVIEW' ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <span>
                    {isKn
                      ? 'ಚಿಂತಿಸಬೇಡಿ — ನೀವು ನೋಂದಣಿಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಬಹುದು. ನಮ್ಮ ತಂಡವು ನಿಮ್ಮ ಅರ್ಹತೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಸಹಾಯ ಮಾಡುತ್ತದೆ.'
                      : 'No problem — you can finish setup now and our compliance team will review your GST eligibility with you.'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                  <span>
                    {isKn
                      ? 'PAN ಆಧಾರಿತ ನೋಂದಣಿಗೆ ಅರ್ಹವಾಗಿದೆ.'
                      : 'Eligible for simplified PAN-based registration.'}
                  </span>
                </div>
              )}

              {currentEligibilityOutcome !== 'GST_REQUIRED' && (
                <label className="flex items-start gap-2.5 rounded-xl bg-white dark:bg-slate-900 p-3 text-xs font-semibold text-slate-800 dark:text-slate-200 ring-1 ring-slate-200 dark:ring-slate-700">
                  <input
                    type="checkbox"
                    checked={eligibility.declarationAccepted}
                    onChange={(e) =>
                      setEligibility({ ...eligibility, declarationAccepted: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700 text-[#10B981]"
                  />
                  <span>
                    {isKn
                      ? 'ನೀಡಿರುವ ವ್ಯಾಪಾರ ಮತ್ತು PAN ವಿವರಗಳು ನಿಜವಾಗಿವೆ ಎಂದು ನಾನು ಘೋಷಿಸುತ್ತೇನೆ. ಭವಿಷ್ಯದಲ್ಲಿ GST ಮಿತಿ ದಾಟಿದರೆ GSTIN ಅಪ್‌ಡೇಟ್ ಮಾಡುತ್ತೇನೆ. '
                      : 'I declare that the business details provided are true, and I will update a GSTIN if my business becomes liable under GST law. '}
                    <a
                      href={`/${isKn ? 'kn' : 'en'}/partner-terms`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#1E3A8A] underline underline-offset-2 dark:text-blue-300"
                    >
                      {isKn ? 'ಪಾಲುದಾರ ಅಂಗಡಿ ನಿಯಮಗಳು' : 'Partner Store Terms'}
                    </a>
                  </span>
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PHASE 3: Confirm Storefront Essentials */}
      {phase === 3 && (
        <div className="hd-surface space-y-4 p-5 sm:p-6">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {isKn ? 'ಅಂಗಡಿ ಮತ್ತು ಪಾವತಿ ವಿವರಗಳು' : 'Store Essentials & Payout UPI'}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'ಅಂಗಡಿಯ ಹೆಸರು, UPI, ವಿಳಾಸ ಮತ್ತು ಡೆಲಿವರಿ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ. ಸ್ಥಳವನ್ನು ನಕ್ಷೆಯಲ್ಲಿ ದೃಢೀಕರಿಸಿ.'
                : 'Enter your store name, UPI and delivery choices. Confirm the location on the map; logo, banner and bank details can be added later.'}
            </p>
          </div>

          <GoogleMapsPlaceImporter onApply={applyImportedPlace} />

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ಅಂಗಡಿಯ ಹೆಸರು (English)' : 'Store Display Name (English)'}
              </label>
              <input
                value={storeSetup.storeNameEn}
                onChange={(e) => setStoreSetup({ ...storeSetup, storeNameEn: e.target.value })}
                placeholder="e.g. Siddharth Kirana Store"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ಅಂಗಡಿಯ ಹೆಸರು (ಕನ್ನಡ - ಐಚ್ಛಿಕ)' : 'Store Name in Kannada (Optional)'}
              </label>
              <input
                value={storeSetup.storeNameKn}
                onChange={(e) => setStoreSetup({ ...storeSetup, storeNameKn: e.target.value })}
                placeholder={isKn ? 'ಉದಾ: ಸಿದ್ಧಾರ್ಥ್ ಕಿರಾಣಿ ಅಂಗಡಿ' : 'Auto-uses English name if left blank'}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ಅಂಗಡಿಯ ವಿಳಾಸ' : 'Store Address'}
              </label>
              <input
                value={storeSetup.addressLine || ''}
                onChange={(e) =>
                  setStoreSetup({
                    ...storeSetup,
                    addressLine: e.target.value,
                    locationConfirmed: false,
                  })
                }
                autoComplete="street-address"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ವ್ಯಾಪಾರದ ಫೋನ್ (ಐಚ್ಛಿಕ)' : 'Business Phone (Optional)'}
              </label>
              <input
                type="tel"
                value={storeSetup.placePhone || ''}
                onChange={(e) => setStoreSetup({ ...storeSetup, placePhone: e.target.value })}
                autoComplete="tel"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ಅಂಗಡಿಯ ತೆರೆಯುವ ಸಮಯ' : 'Store Opening Hours'}
              </label>
              <input
                value={storeSetup.openingHours}
                onChange={(e) => setStoreSetup({ ...storeSetup, openingHours: e.target.value })}
                placeholder={isKn ? 'ಉದಾ: ಬೆಳಿಗ್ಗೆ 9 - ರಾತ್ರಿ 9' : 'e.g. 9:00 AM - 9:00 PM'}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <p className="mb-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ಅಂಗಡಿಯ ನಿಖರ ಸ್ಥಳ' : 'Exact Store Location'}
              </p>
              {storeSetup.location ? (
                <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
                  {storeSetup.location.lat.toFixed(5)}, {storeSetup.location.lng.toFixed(5)}
                  {' • '}
                  {storeSetup.locationConfirmed
                    ? isKn
                      ? 'ನಕ್ಷೆಯಲ್ಲಿ ದೃಢೀಕರಿಸಲಾಗಿದೆ'
                      : 'confirmed on map'
                    : isKn
                      ? 'ನಕ್ಷೆಯಲ್ಲಿ ದೃಢೀಕರಿಸಿ'
                      : 'confirmation required on map'}
                </p>
              ) : (
                <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
                  {isKn
                    ? 'OSM ನಕ್ಷೆಯಲ್ಲಿ ಅಂಗಡಿಯ ಸ್ಥಳವನ್ನು ಪಿನ್ ಮಾಡಿ.'
                    : 'Pin the store on the OpenStreetMap fallback map.'}
                </p>
              )}
              <button
                type="button"
                onClick={() => setMapPickerOpen(true)}
                className="min-h-11 rounded-xl border border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 px-4 text-sm font-bold text-[#1E3A8A] dark:text-blue-300"
              >
                {isKn ? 'ನಕ್ಷೆಯಲ್ಲಿ ಸ್ಥಳ ಪಿನ್ ಮಾಡಿ' : 'Pin or confirm on map'}
              </button>
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isKn ? 'ನೇರ ಪಾವತಿಗೆ ಅಂಗಡಿ UPI ID' : 'Store UPI ID for Direct Customer Payments'}
                </label>
                <button
                  type="button"
                  onClick={() => setShowWhyUpi((p) => !p)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                >
                  <HelpCircle className="h-3 w-3 text-[#F59E0B]" />
                  {isKn ? 'ಏಕೆ?' : 'Why we ask?'}
                </button>
              </div>
              <input
                value={storeSetup.upiId}
                onChange={(e) => setStoreSetup({ ...storeSetup, upiId: e.target.value.trim() })}
                placeholder="shopname@ybl or 9845012345@okicici"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
              {showWhyUpi && (
                <p className="mt-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/45 px-3 py-2 text-xs text-[#1E3A8A] dark:text-blue-300">
                  {isKn
                    ? 'ನೀವು ಆರ್ಡರ್ ಒಪ್ಪಿಕೊಂಡ ನಂತರ ಗ್ರಾಹಕರು ನೇರವಾಗಿ ಈ UPI ID ಗೆ ಪಾವತಿಸುತ್ತಾರೆ — ಮಧ್ಯವರ್ತಿ ವಿಳಂಬವಿಲ್ಲ.'
                    : 'Customers pay straight to this UPI ID once you accept their order — instant direct settlement.'}
                </p>
              )}
              <div className="mt-3">
                <UpiQrUploadField
                  value={storeSetup.upiQrImageUrl || ''}
                  onChange={(upiQrImageUrl) =>
                    setStoreSetup((prev) => ({ ...prev, upiQrImageUrl }))
                  }
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ನಗರ' : 'City'}
              </label>
              <BrandedSelectField
                value={storeSetup.cityId}
                onChange={(cityId) => setStoreSetup({ ...storeSetup, cityId })}
                title={isKn ? 'ನಗರ ಆಯ್ಕೆಮಾಡಿ' : 'Select city'}
                searchable
                options={(() => {
                  const seen = new Set<string>();
                  const merged: Array<{ value: string; label: string }> = [];
                  for (const city of cities) {
                    const key = city.id.trim().toLowerCase();
                    if (!key || seen.has(key)) continue;
                    seen.add(key);
                    merged.push({
                      value: city.id,
                      label: `${city.name?.en || city.id}${city.name?.kn ? ` (${city.name.kn})` : ''}`,
                    });
                  }
                  for (const kt of KARNATAKA_TOWNS) {
                    if (seen.has(kt.townId)) continue;
                    seen.add(kt.townId);
                    merged.push({
                      value: kt.townId,
                      label: `${kt.name} — ${kt.district}`,
                    });
                  }
                  return merged;
                })()}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
              {storeSetup.cityId && (
                <div className="mt-2">
                  <LaunchPartnerBanner townId={storeSetup.cityId} />
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                {isKn ? 'ಡೆಲಿವರಿ ಪಿನ್‌ಕೋಡ್' : 'Delivery Pincode'}
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={storeSetup.pincode}
                  onChange={(e) =>
                    setStoreSetup({
                      ...storeSetup,
                      pincode: e.target.value.replace(/\D/g, '').slice(0, 6),
                      locationConfirmed: false,
                    })
                  }
                  placeholder="6-digit pincode"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 py-2.5 pr-3.5 pl-9 text-sm font-bold text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 p-3.5">
            <p className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
              {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ಹೇಗೆ ಪೂರೈಸುತ್ತೀರಿ?' : 'How will you fulfill orders?'}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!fulfillmentSettings.storeDeliveryEnabled}
                onClick={() => setStoreSetup({ ...storeSetup, hasOwnDelivery: true })}
                aria-pressed={storeSetup.hasOwnDelivery === true}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                  storeSetup.hasOwnDelivery === true
                    ? 'border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 shadow-2xs'
                    : 'border-slate-200 dark:border-slate-800 bg-transparent text-slate-600 dark:text-slate-300'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ಅಂಗಡಿ ಡೆಲಿವರಿ + ಸೆಲ್ಫ್-ಪಿಕಪ್' : 'Store Delivery + Self-Pickup'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isKn
                      ? 'ನಿಮ್ಮ ಸಿಬ್ಬಂದಿಯಿಂದ ಡೆಲಿವರಿ ಮಾಡಿ ಮತ್ತು ಡೆಲಿವರಿ ಶುಲ್ಕವನ್ನು ಉಳಿಸಿಕೊಳ್ಳಿ.'
                      : 'Deliver with your staff and keep 100% of delivery fees.'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={!fulfillmentSettings.selfPickupEnabled && !fulfillmentSettings.runnerEnabled}
                onClick={() => setStoreSetup({ ...storeSetup, hasOwnDelivery: false })}
                aria-pressed={storeSetup.hasOwnDelivery === false}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                  storeSetup.hasOwnDelivery === false
                    ? 'border-[#10B981] bg-white dark:bg-slate-900 shadow-2xs'
                    : 'border-slate-200 dark:border-slate-800 bg-transparent text-slate-600 dark:text-slate-300'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {fulfillmentSettings.runnerEnabled
                      ? (isKn ? 'ಸೆಲ್ಫ್-ಪಿಕಪ್ + ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್' : 'Self-Pickup + HyloDirect Runner')
                      : (isKn ? 'ಸೆಲ್ಫ್-ಪಿಕಪ್ ಮಾತ್ರ' : 'Self-Pickup Only')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isKn
                      ? (fulfillmentSettings.runnerEnabled
                          ? 'ಕೌಂಟರ್ ಪಿಕಪ್ ಅಥವಾ ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್ ಮೂಲಕ ಡೆಲಿವರಿ.'
                          : 'ಕೌಂಟರ್‌ನಿಂದ ಮಾತ್ರ ಪಿಕಪ್; ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ.')
                      : (fulfillmentSettings.runnerEnabled
                          ? 'Shoppers pick up at store or HyloDirect assigns a runner.'
                          : 'Shoppers collect orders at your counter; runner delivery is currently disabled.')}
                  </p>
                </div>
              </button>
            </div>
            {!fulfillmentSettings.runnerEnabled && (
              <p role="status" className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
                {isKn
                  ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ; ಬೆಂಬಲಿತ ಅಂಗಡಿ ಡೆಲಿವರಿ ಅಥವಾ ಪಿಕಪ್‌ಗಾಗಿ ನೋಂದಣಿ ಮುಂದುವರಿಸಬಹುದು.'
                  : 'HyloDirect Runner is currently unavailable. You can continue onboarding for supported store delivery or pickup.'}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <ManualAmountField
                label={isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ (₹)' : 'Delivery Fee (INR)'}
                value={storeSetup.deliveryFee}
                onChange={(value) => setStoreSetup({ ...storeSetup, deliveryFee: value })}
              />
              <ManualAmountField
                label={isKn ? 'ಉಚಿತ ಡೆಲಿವರಿಯ ಕನಿಷ್ಠ ಕಾರ್ಟ್ (₹)' : 'Free Delivery Minimum Cart (INR)'}
                value={storeSetup.freeDeliveryMinCart}
                onChange={(value) => setStoreSetup({ ...storeSetup, freeDeliveryMinCart: value })}
              />
              <ManualAmountField
                label={isKn ? 'ಕನಿಷ್ಠ ಆರ್ಡರ್ ಮೊತ್ತ (₹)' : 'Minimum Order Value (INR)'}
                value={storeSetup.minOrderValue}
                onChange={(value) => setStoreSetup({ ...storeSetup, minOrderValue: value })}
              />
            </div>
          </div>
        </div>
      )}

      {/* PHASE 4: Registration Summary & Go Live */}
      {phase === 4 && (
        <div className="hd-surface space-y-4 p-5 sm:p-6">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {isKn ? 'ಪರಿಶೀಲಿಸಿ & ಲೈವ್ ಮಾಡಿ' : 'Review & Launch Your Store'}
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isKn
                ? 'ಯಾವುದೇ ವಿವರ ತಪ್ಪಾಗಿದ್ದರೆ ಒಂದೇ ಟ್ಯಾಪ್‌ನಲ್ಲಿ ತಿದ್ದುಪಡಿ ಮಾಡಿ.'
                : 'Check your details below — tap Edit on any section if you need to adjust something.'}
            </p>
          </div>

          <div className="space-y-3">
            {/* Identity Summary */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  {isKn ? 'ಮಾಲೀಕರ ಗುರುತು & ಸಂಪರ್ಕ' : 'Account & Verified Contact'}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#10B981]">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  {isKn ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿತ' : 'Mobile Verified'}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                <strong>+91 {verifiedPhone}</strong>
                {ownerName ? ` • ${ownerName}` : ''}
                {ownerEmail ? ` • ${ownerEmail}` : ''}
              </p>
            </div>

            {/* Tax Summary */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  {registrationType === 'gst_registered'
                    ? isKn
                      ? 'GST ನೋಂದಾಯಿತ ವ್ಯಾಪಾರ'
                      : 'GST Registered Business'
                    : isKn
                      ? 'PAN ಆಧಾರಿತ ವ್ಯಾಪಾರ (Non-GST)'
                      : 'PAN-Based Business (Non-GST)'}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                >
                  <Edit3 className="h-3 w-3" />
                  {isKn ? 'ತಿದ್ದುಪಡಿ' : 'Edit'}
                </button>
              </div>
              {registrationType === 'gst_registered' && gstData ? (
                <div className="mt-1.5 space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                  <p>
                    GSTIN: <strong className="font-mono">{gstData.gstin}</strong> ({gstData.stateName})
                  </p>
                  <p>
                    {gstData.legalName}
                    {gstData.tradeName && gstData.tradeName !== gstData.legalName
                      ? ` (${gstData.tradeName})`
                      : ''}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">{gstData.registeredAddress}</p>
                </div>
              ) : (
                <div className="mt-1.5 space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                  <p>
                    PAN: <strong className="font-mono">{normalizePan(panInput)}</strong> •{' '}
                    {registeredName}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {businessAddress} ({panPincode})
                  </p>
                  <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                    {currentEligibilityOutcome === 'NEEDS_REVIEW'
                      ? isKn
                        ? 'GST ಅರ್ಹತೆ: ವಿಮರ್ಶೆಗೆ ಬಾಕಿ'
                        : 'GST Eligibility: Flagged for quick review'
                      : isKn
                        ? 'GST ಅರ್ಹತೆ: PAN ನೋಂದಣಿಗೆ ಅರ್ಹ'
                        : 'GST Eligibility: Eligible (Declaration accepted)'}
                  </p>
                </div>
              )}
            </div>

            {/* Storefront Summary */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300">
                  <Store className="h-3.5 w-3.5" />
                  {isKn ? 'ಅಂಗಡಿ ಮತ್ತು ಪಾವತಿ' : 'Storefront & Payout'}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
                >
                  <Edit3 className="h-3 w-3" />
                  {isKn ? 'ತಿದ್ದುಪಡಿ' : 'Edit'}
                </button>
              </div>
              <div className="mt-1.5 space-y-0.5 text-xs text-slate-700 dark:text-slate-300">
                <p>
                  <strong>{storeSetup.storeNameEn}</strong> • UPI: <strong className="font-code-id">{storeSetup.upiId}</strong>
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  {storeSetup.cityId} ({storeSetup.pincode}) •{' '}
                  {storeSetup.hasOwnDelivery
                    ? isKn
                      ? 'ಅಂಗಡಿ ಡೆಲಿವರಿ + ಸೆಲ್ಫ್-ಪಿಕಪ್'
                      : 'Store Delivery + Self-Pickup'
                    : isKn
                      ? (fulfillmentSettings.runnerEnabled
                          ? 'ಸೆಲ್ಫ್-ಪಿಕಪ್ + ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್'
                          : 'ಸೆಲ್ಫ್-ಪಿಕಪ್ ಮಾತ್ರ')
                      : (fulfillmentSettings.runnerEnabled
                          ? 'Self-Pickup + HyloDirect Runner'
                          : 'Self-Pickup Only')}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-[#1E3A8A]/[0.03] p-4 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            <p className="font-bold text-[#1E3A8A] dark:text-blue-300">
              {isKn
                ? 'ಮುಂದೆ ಏನಾಗುತ್ತದೆ? (ಪ್ರಗತಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಉಳಿಯುತ್ತದೆ)'
                : 'What happens next? (Your progress is saved automatically)'}
            </p>
            <p className="mt-1">
              {isKn
                ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧವಾದ ತಕ್ಷಣ, ಮಾರಾಟಗಾರರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ಕನಿಷ್ಠ ಅಗತ್ಯವಿರುವ ಉತ್ಪನ್ನಗಳನ್ನು (ಮಾಸ್ಟರ್ ಕ್ಯಾಟಲಾಗ್ ಅಥವಾ ಹೊಸ SKU) ಸೇರಿಸಿ ಮತ್ತು ನಿರ್ವಾಹಕರ ಅನುಮೋದನೆಗೆ ಸಲ್ಲಿಸಿ. ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ವಿರಾಮ ತೆಗೆದುಕೊಂಡು ಮತ್ತೆ ಮುಂದುವರಿಸಬಹುದು.'
                : 'After creating your store profile, your Seller Dashboard checklist will show the active minimum products required before submitting for Admin approval. You can pause and resume any time without losing data.'}
            </p>
          </div>
        </div>
      )}

      <GstinAssistanceDrawer
        locale={locale}
        open={assistOpen}
        onClose={() => setAssistOpen(false)}
        verifiedPhone={verifiedPhone}
        initialPan={panInput || gstData?.embeddedPan || ''}
        onSelectGstin={(foundGstin) => {
          setRegistrationType('gst_registered');
          setStep(3);
          void handleVerifyGstin(foundGstin);
        }}
        onSwitchToNonGst={(prefillPan) => {
          setRegistrationType('non_gst');
          if (prefillPan) setPanInput(prefillPan);
          setStep(3);
          void saveDraftToServer(3);
        }}
      />

      <DeliveryMapPickerModal
        key={`${storeSetup.location?.lat ?? ''}:${storeSetup.location?.lng ?? ''}`}
        open={mapPickerOpen}
        locale={locale}
        addressQuery={
          storeSetup.googlePlaceId ? '' : storeSetup.addressLine || storeSetup.storeNameEn
        }
        pincode={storeSetup.pincode}
        cityId={storeSetup.cityId}
        defaultLabelChip="Shop"
        initialLocation={
          storeSetup.location && storeSetup.locationConfirmed
            ? {
                ...storeSetup.location,
                label: storeSetup.googlePlaceId
                  ? ''
                  : storeSetup.addressLine || storeSetup.storeNameEn,
              }
            : null
        }
        onClose={() => setMapPickerOpen(false)}
        onSave={(location: DeliveryLocation, details) => {
          setStoreSetup((current) => ({
            ...current,
            location: { lat: location.lat, lng: location.lng },
            locationConfirmed: true,
            ...(details?.combinedAddressLine && !current.googlePlaceId
              ? { addressLine: details.combinedAddressLine }
              : {}),
            ...(details?.pincode && /^\d{6}$/.test(details.pincode)
              ? { pincode: details.pincode }
              : {}),
          }));
          setMapPickerOpen(false);
        }}
      />

      {phase >= 2 && (
        <StickyBottomBar
          visible
          maxWidthClass="max-w-4xl"
          ariaLabel={isKn ? 'ನೋಂದಣಿ ಹಂತ ನಿಯಂತ್ರಣಗಳು' : 'Registration step controls'}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {phase > 2 || !verifiedPhone ? (
                <StickyButton
                  variant="secondary"
                  onClick={() => {
                    setErrorMsg(null);
                    const prevPhase = Math.max(verifiedPhone ? 2 : 1, phase - 1);
                    setStep(phaseToServerStep[prevPhase - 1]);
                  }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಹಿಂದೆ' : 'Back'}</span>
                </StickyButton>
              ) : null}

              <StickyButton
                variant="ghost"
                loading={savingDraft}
                loadingLabel={isKn ? 'ಉಳಿಸುತ್ತಿದೆ...' : 'Saving...'}
                onClick={() => void saveDraftToServer(phaseToServerStep[phase - 1])}
              >
                <span>{isKn ? 'ಡ್ರಾಫ್ಟ್ ಉಳಿಸಿ' : 'Save Draft'}</span>
              </StickyButton>
            </div>

            {phase === 2 && (
              <StickyButton variant="success" onClick={() => void handleContinueFromStep3()}>
                <span>{isKn ? 'ದೃಢೀಕರಿಸಿ & ಮುಂದುವರಿಯಿರಿ' : 'Save & Continue'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </StickyButton>
            )}
            {phase === 3 && (
              <StickyButton variant="primary" onClick={() => void handleContinueFromStep4()}>
                <span>{isKn ? 'ಸಾರಾಂಶ ಪರಿಶೀಲಿಸಿ' : 'Save & Review'}</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#F59E0B]" />
              </StickyButton>
            )}
            {phase === 4 && (
              <StickyButton
                variant="primary"
                loading={submitting}
                loadingLabel={isKn ? 'ಸಿದ್ಧಪಡಿಸುತ್ತಿದೆ...' : 'Creating Store...'}
                onClick={() => void handleCompleteRegistration()}
                className="text-[#F59E0B]"
              >
                <span>{isKn ? 'ಅಂಗಡಿ ಪ್ರಾರಂಭಿಸಿ' : 'Complete & Go Live'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </StickyButton>
            )}
          </div>
        </StickyBottomBar>
      )}
    </StickyContainer>
  );
}

function ManualAmountField({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: number;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <label>
      <span className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">{label}</span>
      <input
        type="number"
        min="0"
        step="0.01"
        inputMode="decimal"
        value={value ?? ''}
        onChange={(event) => {
          const raw = event.target.value;
          onChange(raw === '' ? undefined : Number(raw));
        }}
        className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 text-sm text-slate-900 dark:text-slate-100"
      />
    </label>
  );
}
