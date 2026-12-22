'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Landmark,
  Save,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useLocale } from 'next-intl';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import {
  StickyBar,
  StickyBottomBar,
  StickyButton,
  StickyContainer,
  StickyProgress,
} from '@/components/common/StickyActionSystem';
import {
  clearStorePreviewDraft,
  formatStoreTimestamp,
  hasActivePendingChanges,
  mergeStoreWithChanges,
  saveStorePreviewDraft,
} from '@/lib/store/pending-changes';
import type { CityConfig } from '@/types/admin';
import type { StoreProfile } from '@/types/catalog';

interface VendorStoreSettingsPanelProps {
  store: StoreProfile | null;
  cities: CityConfig[];
  onSaved: (updatedStore?: StoreProfile | null) => Promise<void>;
}

const STORE_CATEGORIES = [
  'Grocery & Kirana',
  'Fruits & Vegetables',
  'Dairy & Bakery',
  'Pharmacy & Wellness',
  'Personal Care',
  'Electronics & Accessories',
  'Home & Kitchen',
  'General Merchandise',
];

function canonicalStoreCategory(raw: unknown): string {
  const normalized = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  return (
    STORE_CATEGORIES.find(
      (category) =>
        category.toLowerCase().replace(/[^a-z0-9]+/g, '') === normalized
    ) || ''
  );
}

const DRAFT_STORAGE_KEY = 'hylodirect:store_profile_wizard_draft_v1';

type SetupStep = 1 | 2 | 3 | 4 | 5;

const SETUP_STEPS: ReadonlyArray<{ step: SetupStep; en: string; kn: string }> = [
  { step: 1, en: 'Store Identity & Branding', kn: 'ಅಂಗಡಿ ಗುರುತು & ಬ್ರ್ಯಾಂಡಿಂಗ್' },
  { step: 2, en: 'Contact & Location', kn: 'ಸಂಪರ್ಕ & ಸ್ಥಳ' },
  { step: 3, en: 'Hours & Fulfillment', kn: 'ಸಮಯ & ವಿತರಣೆ' },
  { step: 4, en: 'Payments & Payouts', kn: 'ಪಾವತಿ & UPI' },
  { step: 5, en: 'Account & Preferences', kn: 'ಖಾತೆ & ಆದ್ಯತೆಗಳು' },
];

export function VendorStoreSettingsPanel({
  store,
  cities,
  onSaved,
}: VendorStoreSettingsPanelProps) {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const isWizard = !store;
  const { config: publicConfig } = usePublicConfig();
  const fulfillmentSettings = publicConfig.fulfillment;

  const [syncedStore, setSyncedStore] = useState<StoreProfile | null>(store);

  const effectiveStore = useMemo<StoreProfile | null>(() => {
    const src = syncedStore || store;
    if (!src) return null;
    return hasActivePendingChanges(src)
      ? mergeStoreWithChanges(src, src.pendingChanges)
      : src;
  }, [syncedStore, store]);

  const extractSnapshot = useCallback(
    (src: StoreProfile | null) => ({
      nameEn: src?.name?.en || '',
      nameKn: src?.name?.kn || '',
      storeCategory:
        canonicalStoreCategory(src?.storeCategory) ||
        (src?.storeCategory ? src.storeCategory : 'Grocery & Kirana'),
      phone: src?.phone || '',
      upiId: src?.upiId || '',
      cityId: src?.cityId || 'shiggaon',
      pincodesRaw: (src?.pincodes && src.pincodes.length > 0 ? src.pincodes : ['581205']).join(', '),
      addressLine: src?.place?.addressLine || '',
      landmark: src?.place?.landmark || '',
      openingHours: src?.place?.openingHours || '07:30 AM - 09:30 PM',
      googleMapsUrl: src?.place?.googleMapsUrl || '',
      hasOwnDelivery: src ? Boolean(src.hasOwnDelivery) : true,
      minOrderValue: String(src?.minOrderValue ?? 0),
      deliveryFee: String(src?.deliveryFee ?? fulfillmentSettings.defaultDeliveryFee),
      freeDeliveryMinCart: String(src?.freeDeliveryMinCart ?? fulfillmentSettings.defaultFreeDeliveryMinCart),
      pickupPrepMinutes: String(src?.pickupPrepMinutes ?? fulfillmentSettings.defaultPickupPrepMinutes),
      logoUrl: src?.logoUrl || '',
      bannerUrl: src?.bannerUrl || '',
      bankHolderName: src?.bankDetails?.accountHolderName || '',
      bankAccountNumber: src?.bankDetails?.accountNumberMasked || '',
      bankIfsc: src?.bankDetails?.ifsc || '',
      bankName: src?.bankDetails?.bankName || '',
    }),
    [
      fulfillmentSettings.defaultDeliveryFee,
      fulfillmentSettings.defaultFreeDeliveryMinCart,
      fulfillmentSettings.defaultPickupPrepMinutes,
    ]
  );

  const [wizardStep, setWizardStep] = useState<SetupStep>(1);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [showOptionalBank, setShowOptionalBank] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const statusBannerRef = useRef<HTMLDivElement | null>(null);

  const initialSnap = extractSnapshot(effectiveStore);
  const [nameEn, setNameEn] = useState(initialSnap.nameEn);
  const [nameKn, setNameKn] = useState(initialSnap.nameKn);
  const [storeCategory, setStoreCategory] = useState(initialSnap.storeCategory);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const leaveTargetRef = useRef<Element | null>(null);
  const allowLeaveClickRef = useRef(false);
  const [phone, setPhone] = useState(initialSnap.phone);
  const [upiId, setUpiId] = useState(initialSnap.upiId);
  const [cityId, setCityId] = useState(initialSnap.cityId);
  const [pincodesRaw, setPincodesRaw] = useState(initialSnap.pincodesRaw);
  const [addressLine, setAddressLine] = useState(initialSnap.addressLine);
  const [landmark, setLandmark] = useState(initialSnap.landmark);
  const [openingHours, setOpeningHours] = useState(initialSnap.openingHours);
  const [googleMapsUrl, setGoogleMapsUrl] = useState(initialSnap.googleMapsUrl);
  const [hasOwnDelivery, setHasOwnDelivery] = useState(initialSnap.hasOwnDelivery);
  const [minOrderValue, setMinOrderValue] = useState(initialSnap.minOrderValue);
  const [deliveryFee, setDeliveryFee] = useState(initialSnap.deliveryFee);
  const [freeDeliveryMinCart, setFreeDeliveryMinCart] = useState(initialSnap.freeDeliveryMinCart);
  const [pickupPrepMinutes, setPickupPrepMinutes] = useState(initialSnap.pickupPrepMinutes);
  const [logoUrls, setLogoUrls] = useState<string[]>(initialSnap.logoUrl ? [initialSnap.logoUrl] : []);
  const [bannerUrls, setBannerUrls] = useState<string[]>(initialSnap.bannerUrl ? [initialSnap.bannerUrl] : []);

  const [bankHolderName, setBankHolderName] = useState(initialSnap.bankHolderName);
  const [bankAccountNumber, setBankAccountNumber] = useState(initialSnap.bankAccountNumber);
  const [bankIfsc, setBankIfsc] = useState(initialSnap.bankIfsc);
  const [bankName, setBankName] = useState(initialSnap.bankName);

  const [baselineFingerprint, setBaselineFingerprint] = useState(() => JSON.stringify(initialSnap));
  const prevHasPendingRef = useRef<boolean>(hasActivePendingChanges(store));

  const applySnapshotToForm = useCallback((snap: ReturnType<typeof extractSnapshot>) => {
    setNameEn(snap.nameEn);
    setNameKn(snap.nameKn);
    setStoreCategory(snap.storeCategory);
    setPhone(snap.phone);
    setUpiId(snap.upiId);
    setCityId(snap.cityId);
    setPincodesRaw(snap.pincodesRaw);
    setAddressLine(snap.addressLine);
    setLandmark(snap.landmark);
    setOpeningHours(snap.openingHours);
    setGoogleMapsUrl(snap.googleMapsUrl);
    setHasOwnDelivery(snap.hasOwnDelivery);
    setMinOrderValue(snap.minOrderValue);
    setDeliveryFee(snap.deliveryFee);
    setFreeDeliveryMinCart(snap.freeDeliveryMinCart);
    setPickupPrepMinutes(snap.pickupPrepMinutes);
    setLogoUrls(snap.logoUrl ? [snap.logoUrl] : []);
    setBannerUrls(snap.bannerUrl ? [snap.bannerUrl] : []);
    setBankHolderName(snap.bankHolderName);
    setBankAccountNumber(snap.bankAccountNumber);
    setBankIfsc(snap.bankIfsc);
    setBankName(snap.bankName);
    setBaselineFingerprint(JSON.stringify(snap));
  }, []);

  // Hydrate saved draft once for new store setup
  useEffect(() => {
    if (!isWizard || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (typeof d.nameEn === 'string') setNameEn(d.nameEn);
      if (typeof d.nameKn === 'string') setNameKn(d.nameKn);
      if (typeof d.storeCategory === 'string') {
        setStoreCategory(canonicalStoreCategory(d.storeCategory) || d.storeCategory);
      }
      if (typeof d.phone === 'string') setPhone(d.phone);
      if (typeof d.upiId === 'string') setUpiId(d.upiId);
      if (typeof d.cityId === 'string') setCityId(d.cityId);
      if (typeof d.pincodesRaw === 'string') setPincodesRaw(d.pincodesRaw);
      if (typeof d.addressLine === 'string') setAddressLine(d.addressLine);
      if (typeof d.landmark === 'string') setLandmark(d.landmark);
      if (typeof d.openingHours === 'string') setOpeningHours(d.openingHours);
      if (typeof d.googleMapsUrl === 'string') setGoogleMapsUrl(d.googleMapsUrl);
      if (typeof d.hasOwnDelivery === 'boolean') setHasOwnDelivery(d.hasOwnDelivery);
      if (typeof d.minOrderValue === 'string') setMinOrderValue(d.minOrderValue);
      if (typeof d.deliveryFee === 'string') setDeliveryFee(d.deliveryFee);
      if (typeof d.freeDeliveryMinCart === 'string') setFreeDeliveryMinCart(d.freeDeliveryMinCart);
      if (typeof d.pickupPrepMinutes === 'string') setPickupPrepMinutes(d.pickupPrepMinutes);
      if (Array.isArray(d.logoUrls)) setLogoUrls(d.logoUrls.filter((x): x is string => typeof x === 'string'));
      if (Array.isArray(d.bannerUrls)) setBannerUrls(d.bannerUrls.filter((x): x is string => typeof x === 'string'));
      if (typeof d.bankHolderName === 'string') setBankHolderName(d.bankHolderName);
      if (typeof d.bankAccountNumber === 'string') setBankAccountNumber(d.bankAccountNumber);
      if (typeof d.bankIfsc === 'string') setBankIfsc(d.bankIfsc);
      if (typeof d.bankName === 'string') setBankName(d.bankName);
      if (typeof d.wizardStep === 'number' && d.wizardStep >= 1 && d.wizardStep <= 5) {
        setWizardStep(d.wizardStep as SetupStep);
      }
    } catch {
      // ignore corrupted draft
    }
  }, [isWizard]);

  const currentFingerprint = JSON.stringify({
    nameEn,
    nameKn,
    storeCategory,
    phone,
    upiId,
    cityId,
    pincodesRaw,
    addressLine,
    landmark,
    openingHours,
    googleMapsUrl,
    hasOwnDelivery,
    minOrderValue,
    deliveryFee,
    freeDeliveryMinCart,
    pickupPrepMinutes,
    logoUrl: logoUrls[0] || '',
    bannerUrl: bannerUrls[0] || '',
    bankHolderName,
    bankAccountNumber,
    bankIfsc,
    bankName,
  });

  const activeStore = syncedStore || store;
  const hasPendingApproval = hasActivePendingChanges(activeStore);
  const isDirty = !activeStore || currentFingerprint !== baselineFingerprint;

  // Sync local store & form baseline whenever live store props refresh (e.g. after Admin approval)
  useEffect(() => {
    if (!store) return;
    setSyncedStore(store);
    const nextPending = hasActivePendingChanges(store);
    const pendingClearedByAdmin = prevHasPendingRef.current && !nextPending;
    prevHasPendingRef.current = nextPending;

    if (pendingClearedByAdmin) {
      clearStorePreviewDraft(store.id);
    }

    const nextEffective = nextPending
      ? mergeStoreWithChanges(store, store.pendingChanges)
      : store;
    const nextSnap = extractSnapshot(nextEffective);
    const nextFp = JSON.stringify(nextSnap);

    if (!isDirty || pendingClearedByAdmin) {
      if (nextFp !== baselineFingerprint || pendingClearedByAdmin) {
        applySnapshotToForm(nextSnap);
      }
    }
    // Intentionally omit isDirty/baselineFingerprint from triggering loops; run when store prop changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, extractSnapshot, applySnapshotToForm]);

  const discardChanges = () => {
    const snap = extractSnapshot(effectiveStore);
    applySnapshotToForm(snap);
    setErrorMsg(null);
  };

  const handlePreviewStore = () => {
    if (!activeStore) return;
    const pincodes = pincodesRaw
      .split(',')
      .map((p) => p.trim())
      .filter((p) => /^\d{6}$/.test(p));
    saveStorePreviewDraft(activeStore.id, {
      name: {
        en: nameEn.trim() || activeStore.name?.en || '',
        kn: (nameKn || nameEn).trim() || activeStore.name?.kn || '',
      },
      storeCategory,
      phone: phone.trim(),
      upiId: upiId.trim(),
      cityId,
      pincodes: pincodes.length > 0 ? pincodes : activeStore.pincodes,
      place: {
        addressLine: addressLine.trim(),
        landmark: landmark.trim(),
        openingHours: openingHours.trim(),
        googleMapsUrl: googleMapsUrl.trim(),
      },
      hasOwnDelivery,
      minOrderValue: Number(minOrderValue || 0),
      deliveryFee: hasOwnDelivery ? Number(deliveryFee || 0) : 0,
      freeDeliveryMinCart: hasOwnDelivery ? Number(freeDeliveryMinCart || 0) : 0,
      pickupPrepMinutes: Number(pickupPrepMinutes || 15),
      logoUrl: logoUrls[0] || '',
      bannerUrl: bannerUrls[0] || '',
      savedAt: new Date().toISOString(),
    });
    router.push(`/${locale}/store/${encodeURIComponent(activeStore.id)}?preview=1`);
  };

  useEffect(() => {
    if (!isDirty || !activeStore) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const onInternalNavigation = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest('a, button');
      if (!control) return;
      if (control.getAttribute('data-preview-trigger') === 'true') {
        return;
      }
      if (
        control instanceof HTMLButtonElement &&
        (control.type === 'submit' ||
          control.form?.id === 'vendor-store-settings-form' ||
          control.closest('#vendor-store-settings-form'))
      ) {
        return;
      }
      if (allowLeaveClickRef.current) {
        allowLeaveClickRef.current = false;
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      leaveTargetRef.current = control;
      setLeaveConfirmOpen(true);
    };
    document.addEventListener('click', onInternalNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onInternalNavigation, true);
    };
  }, [isDirty, isKn, activeStore]);

  const persistWizardDraft = (nextStep: SetupStep = wizardStep) => {
    if (!isWizard || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          wizardStep: nextStep,
          nameEn,
          nameKn,
          storeCategory,
          phone,
          upiId,
          cityId,
          pincodesRaw,
          addressLine,
          landmark,
          openingHours,
          googleMapsUrl,
          hasOwnDelivery,
          minOrderValue,
          deliveryFee,
          freeDeliveryMinCart,
          pickupPrepMinutes,
          logoUrls,
          bannerUrls,
          bankHolderName,
          bankAccountNumber,
          bankIfsc,
          bankName,
        })
      );
      setDraftSavedAt(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const validateWizardStep = (stepToCheck: SetupStep): string | null => {
    if (stepToCheck === 1) {
      if (!nameEn.trim()) {
        return isKn ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ಇಂಗ್ಲಿಷ್ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your Shop Name in English.';
      }
    }
    if (stepToCheck === 2) {
      const phoneDigits = phone.replace(/\D/g, '');
      if (phoneDigits.length < 10) {
        return isKn ? 'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.' : 'Please enter a valid 10-digit WhatsApp / mobile number.';
      }
      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d{6}$/.test(p));
      if (pincodes.length === 0) {
        return isKn ? 'ಕನಿಷ್ಠ ಒಂದು ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Please enter at least one valid 6-digit delivery pincode.';
      }
      if (!addressLine.trim()) {
        return isKn ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your shop street address.';
      }
    }
    if (stepToCheck === 4) {
      if (!upiId.trim() || !upiId.includes('@')) {
        return isKn ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಅಂಗಡಿ UPI ID (ಉದಾ: shop@ybl) ನಮೂದಿಸಿ.' : 'Please enter a valid Shop UPI ID (e.g. shop@ybl).';
      }
    }
    return null;
  };

  const handleWizardNext = () => {
    const err = validateWizardStep(wizardStep);
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    const next = Math.min(5, wizardStep + 1) as SetupStep;
    setWizardStep(next);
    persistWizardDraft(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleWizardBack = () => {
    setErrorMsg(null);
    const prev = Math.max(1, wizardStep - 1) as SetupStep;
    setWizardStep(prev);
    persistWizardDraft(prev);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveStoreProfile = async () => {
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const step1Err = validateWizardStep(1);
      if (step1Err) throw new Error(step1Err);
      const step2Err = validateWizardStep(2);
      if (step2Err) throw new Error(step2Err);
      const step4Err = validateWizardStep(4);
      if (step4Err) throw new Error(step4Err);

      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d{6}$/.test(p));

      const accountDigits = bankAccountNumber.replace(/\D/g, '');

      const payload: Record<string, unknown> = {
        name: { en: nameEn.trim(), kn: (nameKn || nameEn).trim() },
        storeCategory,
        phone: phone.trim(),
        upiId: upiId.trim(),
        cityId,
        pincodes,
        place: {
          addressLine: addressLine.trim(),
          landmark: landmark.trim(),
          openingHours: openingHours.trim(),
          googleMapsUrl: googleMapsUrl.trim(),
        },
        hasOwnDelivery,
        systemDeliveryEnabled: fulfillmentSettings.runnerEnabled,
        selfPickupEnabled: fulfillmentSettings.selfPickupEnabled,
        minOrderValue: Number(minOrderValue || 0),
        deliveryFee: hasOwnDelivery ? Number(deliveryFee || 0) : 0,
        freeDeliveryMinCart: hasOwnDelivery ? Number(freeDeliveryMinCart || 0) : 0,
        pickupPrepMinutes: Number(pickupPrepMinutes || 15),
        logoUrl: logoUrls[0] || '',
        bannerUrl: bannerUrls[0] || '',
      };

      if (bankHolderName.trim() && accountDigits.length >= 4 && bankIfsc.trim()) {
        payload.bankDetails = {
          accountHolderName: bankHolderName.trim(),
          accountNumber: accountDigits,
          ifsc: bankIfsc.trim().toUpperCase(),
          bankName: bankName.trim() || undefined,
        };
      }

      if (!store) {
        payload.isOpen = true;
        payload.isActive = true;
        payload.isApproved = false;
      }

      const res = await apiFetch('/api/v1/vendor/dashboard', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save store profile.');
      }

      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(DRAFT_STORAGE_KEY);
        } catch {
          // ignore
        }
      }

      const savedStore = (data.store || null) as StoreProfile | null;
      if (savedStore) {
        setSyncedStore(savedStore);
        prevHasPendingRef.current = hasActivePendingChanges(savedStore);
        const mergedSaved = hasActivePendingChanges(savedStore)
          ? mergeStoreWithChanges(savedStore, savedStore.pendingChanges)
          : savedStore;
        applySnapshotToForm(extractSnapshot(mergedSaved));
      } else {
        setBaselineFingerprint(currentFingerprint);
      }

      const submittedPending = savedStore ? hasActivePendingChanges(savedStore) : false;
      setSuccessMsg(
        store
          ? submittedPending
            ? isKn
              ? 'ನಿಮ್ಮ ಬದಲಾವಣೆಗಳನ್ನು Admin ಅನುಮೋದನೆಗಾಗಿ ಸಲ್ಲಿಸಲಾಗಿದೆ.'
              : 'Changes submitted for Admin approval and synced.'
            : isKn
              ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿಂಕ್ ಆಗಿದೆ.'
              : 'Store profile is synced with live platform.'
          : isKn
            ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧವಾಗಿದೆ! ಈಗ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ.'
            : 'Store profile created! Next, add products to complete your submission.'
      );

      await onSaved(savedStore);

      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          const banner = statusBannerRef.current;
          if (!banner) return;
          const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          banner.scrollIntoView({
            behavior: prefersReducedMotion ? 'auto' : 'smooth',
            block: 'start',
          });
          banner.focus({ preventScroll: true });
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save store profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isWizard && wizardStep < 5) {
      handleWizardNext();
      return;
    }
    await saveStoreProfile();
  };

  const activeStepMeta = SETUP_STEPS[wizardStep - 1];

  return (
    <StickyContainer hasBottomBar>
      <form
        id="vendor-store-settings-form"
        onSubmit={handleSubmit}
        className="hd-surface space-y-5 p-4 pb-[calc(10.5rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-36"
      >
        <div
          ref={statusBannerRef}
          tabIndex={-1}
          aria-live="polite"
          className="scroll-mt-20 space-y-2.5 focus:outline-none"
        >
          {hasPendingApproval && (
            <div
              role="status"
              className={`rounded-xl border px-3.5 py-3 text-xs font-semibold ${
                activeStore?.pendingChangesMeta?.status === 'changes_requested'
                  ? 'border-orange-300 bg-orange-50 text-orange-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <p>
                {activeStore?.pendingChangesMeta?.status === 'changes_requested'
                  ? isKn
                    ? 'Admin ನಿಮ್ಮ ಬಾಕಿ ಬದಲಾವಣೆಗಳಿಗೆ ತಿದ್ದುಪಡಿ ಕೋರಿದ್ದಾರೆ. ಕೆಳಗೆ ನವೀಕರಿಸಿ ಮತ್ತೆ ಸಲ್ಲಿಸಿ.'
                    : 'Admin requested updates to your pending changes. Your live store remains online—edit below and resubmit.'
                  : isKn
                    ? 'ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಬದಲಾವಣೆಗಳು Admin ಅನುಮೋದನೆಗಾಗಿ ಬಾಕಿ ಉಳಿದಿವೆ. ನೀವು ಸಂಪಾದನೆ ಮುಂದುವರಿಸಿ ಮತ್ತೆ ಸಲ್ಲಿಸಬಹುದು; ಬದಲಾವಣೆಗಳು ವಿಲೀನಗೊಳ್ಳುತ್ತವೆ.'
                    : 'Your latest changes are pending Admin approval. You can continue editing and submit additional changes—they will be merged with your pending changes.'}
              </p>
              {activeStore?.pendingChangesMeta?.adminNote && (
                <p className="mt-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-xs font-bold text-orange-900">
                  {isKn ? 'Admin ಟಿಪ್ಪಣಿ: ' : 'Admin note: '}
                  {activeStore.pendingChangesMeta.adminNote}
                </p>
              )}
              {activeStore?.pendingChangesMeta?.submittedAt && (
                <span className="mt-1.5 block font-bold">
                  {activeStore.pendingChangesMeta.status === 'changes_requested'
                    ? isKn
                      ? 'ತಿದ್ದುಪಡಿ ಕೋರಲಾಗಿದೆ'
                      : 'Changes Requested'
                    : isKn
                      ? 'Admin ಅನುಮೋದನೆ ಬಾಕಿ'
                      : 'Pending Admin Approval'}{' '}
                  · {formatStoreTimestamp(activeStore.pendingChangesMeta.submittedAt, locale)}
                </span>
              )}
            </div>
          )}
          {errorMsg && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-700">
              {successMsg}
            </div>
          )}
        </div>
        {isWizard ? (
          /* Single Unified Progress Header for Step-by-Step Store Setup */
          <div className="space-y-2.5 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-[200px] flex-1">
                <StickyProgress
                  currentStep={wizardStep}
                  totalSteps={5}
                  label={`${isKn ? 'ಅಂಗಡಿ ಸೆಟಪ್ · ಹಂತ' : 'Store Setup · Step'} ${wizardStep} ${isKn ? '/' : 'of'} 5 · ${isKn ? activeStepMeta.kn : activeStepMeta.en}`}
                  percent={Math.round((wizardStep / 5) * 100)}
                />
              </div>
              {draftSavedAt && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
                  {isKn ? `ಉಳಿಸಲಾಗಿದೆ ${draftSavedAt}` : `Draft saved ${draftSavedAt}`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {SETUP_STEPS.map((st) => {
                const isCurrent = st.step === wizardStep;
                const isDone = st.step < wizardStep;
                return (
                  <button
                    key={st.step}
                    type="button"
                    disabled={st.step > wizardStep}
                    onClick={() => {
                      if (st.step < wizardStep) {
                        setErrorMsg(null);
                        setWizardStep(st.step);
                      }
                    }}
                    className="text-left disabled:cursor-default"
                  >
                    <div
                      className={`h-1.5 w-full rounded-full transition ${
                        isCurrent
                          ? 'bg-[#F59E0B]'
                          : isDone
                            ? 'bg-[#10B981]'
                            : 'bg-slate-200'
                      }`}
                    />
                    <span
                      className={`mt-1 block truncate text-xs font-bold ${
                        isCurrent
                          ? 'text-[#1E3A8A]'
                          : isDone
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {isKn ? st.kn : st.en}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <>
            <StickyBar position="inline-top" ariaLabel="Settings sections" className="hidden sm:block">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-slate-600">
                  <a href="#settings-branding" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Branding</a>
                  <a href="#settings-details" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Details</a>
                  <a href="#settings-bank" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Bank &amp; UPI</a>
                  <a href="#settings-delivery" className="rounded-lg px-2 py-1 hover:bg-slate-100 hover:text-[#1E3A8A]">Delivery</a>
                </div>
                {activeStore && (
                  <button
                    type="button"
                    data-preview-trigger="true"
                    onClick={handlePreviewStore}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[#1E3A8A]/8 px-2.5 py-1 text-xs font-bold text-[#1E3A8A] hover:bg-[#1E3A8A]/15"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Preview Store
                  </button>
                )}
              </div>
            </StickyBar>

            <div id="settings-branding" className="scroll-mt-24">
              <h2 className="text-base font-bold text-[#1E3A8A]">
                {isKn
                  ? 'ಅಂಗಡಿ ವಿವರಗಳು ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಮಗಳು'
                  : 'Store profile, branding & payout settings'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isKn
                  ? 'ಗ್ರಾಹಕರಿಗೆ ಕಾಣಿಸುವ ಅಂಗಡಿ ಮಾಹಿತಿ, ಲೋಗೋ ಮತ್ತು ಡೆಲಿವರಿ ನಿಯಮಗಳನ್ನು ಇಲ್ಲಿ ನಿರ್ವಹಿಸಿ.'
                  : 'Changes auto-sync to your Storefront and Onboarding completion status.'}
              </p>
            </div>
          </>
        )}

        {/* STEP 1 (or Full Mode): Store Identity & Branding */}
        {(!isWizard || wizardStep === 1) && (
          <div className="space-y-4">
            {isWizard && (
              <div>
                <h2 className="text-base font-extrabold text-slate-950">
                  {isKn ? 'ಅಂಗಡಿ ಗುರುತು ಮತ್ತು ಬ್ರ್ಯಾಂಡಿಂಗ್' : 'Store Identity & Branding'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isKn
                    ? 'ಗ್ರಾಹಕರು ನಿಮ್ಮ ಅಂಗಡಿಯನ್ನು ಗುರುತಿಸಲು ಹೆಸರು, ವರ್ಗ ಮತ್ತು ಲೋಗೋ ಸೇರಿಸಿ.'
                    : 'Set your shop name, category, and optional storefront images.'}
                </p>
              </div>
            )}

            <div className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
              <ProductImageUploader
                images={logoUrls}
                onChange={setLogoUrls}
                maxImages={1}
                compactSingle
                label={isKn ? 'ಅಂಗಡಿ ಲೋಗೋ (ಐಚ್ಛಿಕ)' : 'Store Logo (Optional)'}
                helperText="Square logo compressed automatically to WebP."
              />
              <ProductImageUploader
                images={bannerUrls}
                onChange={setBannerUrls}
                maxImages={1}
                compactSingle
                label={isKn ? 'ಅಂಗಡಿ ಬ್ಯಾನರ್ (ಐಚ್ಛಿಕ)' : 'Store Banner (Optional)'}
                helperText="Wide cover image shown on your shop page."
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ಅಂಗಡಿ ಹೆಸರು (ಇಂಗ್ಲಿಷ್) *' : 'Shop Name (English) *'}
                </label>
                <input
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder="e.g. Siddharth Kirana Store"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ಅಂಗಡಿ ಹೆಸರು (ಕನ್ನಡ)' : 'Shop Name (Kannada)'}
                </label>
                <input
                  value={nameKn}
                  onChange={(e) => setNameKn(e.target.value)}
                  placeholder="ಕನ್ನಡ ಅಂಗಡಿ ಹೆಸರು (ಐಚ್ಛಿಕ)"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
                  <Building2 className="h-3.5 w-3.5" /> {isKn ? 'ಅಂಗಡಿ ವರ್ಗ *' : 'Store Category *'}
                </label>
                <BrandedSelectField
                  value={storeCategory}
                  onChange={setStoreCategory}
                  title={isKn ? 'ಅಂಗಡಿ ವರ್ಗ ಆಯ್ಕೆ' : 'Choose store category'}
                  options={STORE_CATEGORIES.map((category) => ({
                    value: category,
                    label: category,
                  }))}
                  searchable
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2 (or Full Mode): Contact & Location */}
        {(!isWizard || wizardStep === 2) && (
          <div id="settings-details" className="scroll-mt-24 space-y-4">
            {isWizard && (
              <div>
                <h2 className="text-base font-extrabold text-slate-950">
                  {isKn ? 'ಸಂಪರ್ಕ ಮತ್ತು ಅಂಗಡಿ ವಿಳಾಸ' : 'Contact & Location'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isKn
                    ? 'ಆರ್ಡರ್ ಸಂಪರ್ಕ ಮತ್ತು ಸ್ಥಳೀಯ ಪಿನ್‌ಕೋಡ್ ವ್ಯಾಪ್ತಿಯನ್ನು ಸೇರಿಸಿ.'
                    : 'Where should orders be picked up or delivered from?'}
                </p>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'WhatsApp / ಮೊಬೈಲ್ ಸಂಖ್ಯೆ *' : 'WhatsApp / Mobile Number *'}
                </label>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile number"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ಕಾರ್ಯನಿರ್ವಹಿಸುವ ನಗರ *' : 'Operating City *'}
                </label>
                <BrandedSelectField
                  value={cityId}
                  onChange={setCityId}
                  title={isKn ? 'ಕಾರ್ಯನಿರ್ವಹಿಸುವ ನಗರ ಆಯ್ಕೆ' : 'Choose operating city'}
                  options={
                    cities.length === 0
                      ? [{ value: 'shiggaon', label: 'Shiggaon' }]
                      : cities.map((city) => ({
                          value: city.id,
                          label: `${city.name?.en || city.id}${city.name?.kn ? ` (${city.name.kn})` : ''}`,
                        }))
                  }
                  searchable
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ಡೆಲಿವರಿ ಪಿನ್‌ಕೋಡ್‌ಗಳು *' : 'Delivery Pincodes *'}
                </label>
                <input
                  required
                  value={pincodesRaw}
                  onChange={(e) => setPincodesRaw(e.target.value)}
                  placeholder="e.g. 581205, 581206"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ತೆರೆಯುವ ಸಮಯ' : 'Opening Hours'}
                </label>
                <input
                  value={openingHours}
                  onChange={(e) => setOpeningHours(e.target.value)}
                  placeholder="07:30 AM - 09:30 PM"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ಅಂಗಡಿ ಬೀದಿ ವಿಳಾಸ *' : 'Shop Street Address *'}
                </label>
                <input
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="e.g. Main Market Road, Shiggaon"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'ಹತ್ತಿರದ ಗುರುತು (ಐಚ್ಛಿಕ)' : 'Nearby Landmark (Optional)'}
                </label>
                <input
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  placeholder="Near Bus Stand"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {isKn ? 'Google Maps ಲಿಂಕ್ (ಐಚ್ಛಿಕ)' : 'Google Maps Link (Optional)'}
                </label>
                <input
                  value={googleMapsUrl}
                  onChange={(e) => setGoogleMapsUrl(e.target.value)}
                  placeholder="Auto-extracts GPS coordinates"
                  className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 3 (or Full Mode): Hours & Fulfillment */}
        {(!isWizard || wizardStep === 3) && (
          <div id="settings-delivery" className="scroll-mt-24 space-y-4">
            {isWizard && (
              <div>
                <h2 className="text-base font-extrabold text-slate-950">
                  {isKn ? 'ತೆರೆಯುವ ಸಮಯ ಮತ್ತು ವಿತರಣಾ ವಿಧಾನ' : 'Hours & Fulfillment'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isKn
                    ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಸಮಯ, ಕನಿಷ್ಠ ಆರ್ಡರ್ ಮತ್ತು ಡೆಲಿವರಿ ಶುಲ್ಕವನ್ನು ನಿಗದಿಪಡಿಸಿ.'
                    : 'Choose how shoppers receive orders and your store hours.'}
                </p>
              </div>
            )}

            <div className="space-y-3 rounded-xl bg-slate-50 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
                {isKn ? 'ಆರ್ಡರ್‌ಗಳನ್ನು ಹೇಗೆ ಪೂರೈಸುತ್ತೀರಿ?' : 'How will you fulfill orders?'}
              </h3>
              {!fulfillmentSettings.runnerEnabled && (
                <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
                  {isKn
                    ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ. ಗ್ರಾಹಕರು ಅಂಗಡಿ-ಡೆಲಿವರಿ ಅಥವಾ ಸೆಲ್ಫ್-ಪಿಕಪ್ ಆಯ್ಕೆಮಾಡಬಹುದು.'
                    : 'HyloDirect Runner is currently unavailable. Customers can choose supported store delivery or self-pickup only.'}
                </p>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setHasOwnDelivery(true)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    hasOwnDelivery
                      ? 'border-[#1E3A8A] bg-white shadow-xs'
                      : 'border-slate-200 bg-transparent text-slate-600'
                  }`}
                >
                  <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">Store-Owned Delivery + Self-Pickup</p>
                    <p className="text-xs text-slate-500">
                      You deliver with your own staff and keep 100% of your delivery fee.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setHasOwnDelivery(false)}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                    !hasOwnDelivery
                      ? 'border-[#10B981] bg-white shadow-xs'
                      : 'border-slate-200 bg-transparent text-slate-600'
                  }`}
                >
                  <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {fulfillmentSettings.runnerEnabled ? 'Self-Pickup + HyloDirect Runner' : 'Self-Pickup Only'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {fulfillmentSettings.runnerEnabled
                        ? 'Shoppers pick up at counter or HyloDirect assigns a runner.'
                        : 'Shoppers collect orders at your counter; runner delivery is currently disabled.'}
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid gap-3 pt-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Min Order (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minOrderValue}
                    onChange={(e) => setMinOrderValue(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>

                {hasOwnDelivery && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Delivery Fee (INR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={deliveryFee}
                        onChange={(e) => setDeliveryFee(e.target.value)}
                        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Free Delivery Above (INR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={freeDeliveryMinCart}
                        onChange={(e) => setFreeDeliveryMinCart(e.target.value)}
                        className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <Clock className="h-3 w-3" /> Pickup Prep (mins)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={pickupPrepMinutes}
                    onChange={(e) => setPickupPrepMinutes(e.target.value)}
                    className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4 (or Full Mode): Payments & Payouts */}
        {(!isWizard || wizardStep === 4) && (
          <div id="settings-bank" className="scroll-mt-24 space-y-4">
            {isWizard && (
              <div>
                <h2 className="text-base font-extrabold text-slate-950">
                  {isKn ? 'ಪಾವತಿಗಳು ಮತ್ತು UPI ವಿವರಗಳು' : 'Payments & Payouts'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isKn
                    ? 'ಗ್ರಾಹಕರಿಂದ ನೇರವಾಗಿ UPI ಪಾವತಿ ಪಡೆಯಲು ನಿಮ್ಮ ಅಂಗಡಿ UPI ID ಸೇರಿಸಿ.'
                    : 'Enter your Shop UPI ID for direct customer payments. Bank details are optional.'}
                </p>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {isKn ? 'ಅಂಗಡಿ UPI ID *' : 'Shop UPI ID *'}
              </label>
              <input
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. shop@ybl"
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <button
                type="button"
                onClick={() => setShowOptionalBank((v) => !v)}
                aria-expanded={showOptionalBank}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-[#1E3A8A]" />
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A]">
                      {isKn ? 'ಬ್ಯಾಂಕ್ ವಿವರಗಳು (ಐಚ್ಛಿಕ — ಬಿಡಬಹುದು)' : 'Bank Settlement Details (Optional — Skippable)'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {isKn
                        ? 'ಅಗತ್ಯವಿದ್ದರೆ ಮಾತ್ರ ಸೇರಿಸಿ. ನೀವು ಈಗಲೇ ಮುಂದುವರಿಯಬಹುದು.'
                        : 'Account numbers are masked on save. You can add or skip this now.'}
                    </p>
                  </div>
                </div>
                {showOptionalBank ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                )}
              </button>

              {(showOptionalBank || !isWizard) && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input
                    value={bankHolderName}
                    onChange={(e) => setBankHolderName(e.target.value)}
                    placeholder="Account Holder Name"
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value)}
                    placeholder="Bank Account Number"
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    value={bankIfsc}
                    onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                    placeholder="IFSC Code (e.g. SBIN0001234)"
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm uppercase"
                  />
                  <input
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="Bank Name"
                    className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 5 (Wizard Only): Account, Language, Notification Preferences & Final Review */}
        {isWizard && wizardStep === 5 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-950">
                {isKn ? 'ಖಾತೆ, ಆದ್ಯತೆಗಳು ಮತ್ತು ಅಂತಿಮ ಪರಿಶೀಲನೆ' : 'Account, Preferences & Final Review'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {isKn
                  ? 'ಭಾಷೆ ಮತ್ತು ಆರ್ಡರ್ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ನಂತರ ನಿಮ್ಮ ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧಪಡಿಸಿ.'
                  : 'Confirm your language, alert preferences, and store summary before creating your profile.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  {isKn ? 'ಪೋರ್ಟಲ್ ಭಾಷೆ' : 'Portal Language'}
                </p>
                <p className="text-xs text-slate-600">
                  {isKn ? 'ಇಂಗ್ಲಿಷ್ ಅಥವಾ ಕನ್ನಡದಲ್ಲಿ ಬಳಸಿ' : 'Choose English or Kannada for your console'}
                </p>
              </div>
              <LanguageSwitcher />
            </div>

            <NotificationPreferencesPanel portal="store_owner" />

            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
              <p className="font-extrabold uppercase tracking-wide text-[#1E3A8A]">
                {isKn ? 'ಅಂಗಡಿ ಸಾರಾಂಶ' : 'Store Profile Summary'}
              </p>
              <dl className="mt-2.5 grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">{isKn ? 'ಅಂಗಡಿ ಹೆಸರು' : 'Shop Name'}</dt>
                  <dd className="font-bold text-slate-900">{nameEn}{nameKn ? ` (${nameKn})` : ''}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{isKn ? 'ವರ್ಗ' : 'Category'}</dt>
                  <dd className="font-bold text-slate-900">{storeCategory}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{isKn ? 'ಸಂಪರ್ಕ & ಪಿನ್‌ಕೋಡ್' : 'Phone & Pincodes'}</dt>
                  <dd className="font-bold text-slate-900">+91 {phone} · {pincodesRaw}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">{isKn ? 'ಅಂಗಡಿ UPI ID' : 'Shop UPI ID'}</dt>
                  <dd className="font-code-id font-bold text-slate-900">{upiId}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">{isKn ? 'ವಿಳಾಸ & ವಿತರಣೆ' : 'Address & Fulfillment'}</dt>
                  <dd className="font-semibold text-slate-800">
                    {addressLine} · {openingHours} ·{' '}
                    {hasOwnDelivery ? 'Store Delivery + Pickup' : 'Self-Pickup + Runner'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}
      </form>

      <StickyBottomBar
        visible={isDirty || Boolean(store)}
        maxWidthClass="max-w-5xl"
        ariaLabel="Store settings actions"
      >
        {isWizard ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {wizardStep > 1 && (
                <StickyButton variant="secondary" onClick={handleWizardBack}>
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಹಿಂದೆ' : 'Back'}</span>
                </StickyButton>
              )}
              <StickyButton variant="secondary" onClick={() => persistWizardDraft(wizardStep)}>
                <Save className="h-3.5 w-3.5" />
                <span>{isKn ? 'ಡ್ರಾಫ್ಟ್ ಉಳಿಸಿ' : 'Save Draft'}</span>
              </StickyButton>
            </div>

            {wizardStep < 5 ? (
              <StickyButton variant="primary" onClick={handleWizardNext} className="text-[#F59E0B]">
                <span>{isKn ? 'ಉಳಿಸಿ ಮತ್ತು ಮುಂದುವರಿಯಿರಿ' : 'Save & Continue'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </StickyButton>
            ) : (
              <StickyButton
                type="submit"
                form="vendor-store-settings-form"
                variant="accent"
                loading={saving}
                loadingLabel={isKn ? 'ಉಳಿಸುತ್ತಿದೆ...' : 'Saving...'}
              >
                <span>{isKn ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಉಳಿಸಿ' : 'Complete Profile'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </StickyButton>
            )}
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
              {isDirty ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-bold text-amber-800">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
                  <span className="truncate">{isKn ? 'ಉಳಿಸದ ಬದಲಾವಣೆಗಳಿವೆ' : 'Unsaved changes'}</span>
                </span>
              ) : hasPendingApproval ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-bold text-amber-900">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                  <span className="truncate">
                    {isKn ? 'ಸಿಂಕ್ ಆಗಿದೆ · Admin ಅನುಮೋದನೆ ಬಾಕಿ' : 'Synced · Pending Admin Approval'}
                  </span>
                </span>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold text-emerald-700">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
                  <span className="truncate">
                    {isKn ? 'ಲೈವ್ ಪ್ಲಾಟ್‌ಫಾರ್ಮ್‌ನೊಂದಿಗೆ ಸಿಂಕ್ ಆಗಿದೆ' : 'Synced with live platform'}
                  </span>
                </span>
              )}
            </div>

            <div className="flex min-w-0 w-full flex-nowrap items-center justify-end gap-1.5 sm:gap-2">
              {isDirty && (
                <StickyButton
                  variant="secondary"
                  onClick={discardChanges}
                  className="min-h-11 min-w-0 shrink-0 whitespace-nowrap px-2.5 sm:px-3.5"
                >
                  {isKn ? 'ತ್ಯಜಿಸಿ' : 'Discard'}
                </StickyButton>
              )}
              {activeStore && (
                <button
                  type="button"
                  data-preview-trigger="true"
                  onClick={handlePreviewStore}
                  className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] sm:flex-initial sm:px-3.5"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">{isKn ? 'ನೋಡಿ' : 'Preview'}</span>
                  <span className="hidden sm:inline">{isKn ? 'ಅಂಗಡಿ ನೋಡಿ' : 'Preview Store'}</span>
                </button>
              )}
              <StickyButton
                type="submit"
                form="vendor-store-settings-form"
                variant="accent"
                loading={saving}
                loadingLabel={isKn ? 'ಉಳಿಸುತ್ತಿದೆ...' : 'Saving...'}
                disabled={!isDirty}
                disabledReason="No changes to save yet"
                className="min-h-11 min-w-0 flex-1 whitespace-nowrap px-2.5 sm:flex-initial sm:px-4"
              >
                <span className="sm:hidden">{isKn ? 'ಸಲ್ಲಿಸಿ' : 'Submit'}</span>
                <span className="hidden sm:inline">{isKn ? 'ಬದಲಾವಣೆಗಳನ್ನು ಸಲ್ಲಿಸಿ' : 'Submit Changes'}</span>
              </StickyButton>
            </div>
          </div>
        )}
      </StickyBottomBar>
      <ConfirmModal
        open={leaveConfirmOpen}
        onClose={() => {
          setLeaveConfirmOpen(false);
          leaveTargetRef.current = null;
        }}
        onConfirm={() => {
          const target = leaveTargetRef.current;
          setLeaveConfirmOpen(false);
          leaveTargetRef.current = null;
          if (target instanceof HTMLElement) {
            allowLeaveClickRef.current = true;
            target.click();
            window.setTimeout(() => {
              allowLeaveClickRef.current = false;
            }, 0);
          }
        }}
        title={isKn ? 'ಉಳಿಸದ ಬದಲಾವಣೆಗಳಿವೆಯೇ?' : 'Unsaved store changes'}
        description={
          isKn
            ? 'ನೀವು ಸಲ್ಲಿಸದೆ ಹೊರಹೋದರೆ ಈ ಬದಲಾವಣೆಗಳು ಕಳೆದುಹೋಗುತ್ತವೆ.'
            : 'Leaving now will discard changes that have not been submitted.'
        }
        severity="warning"
        confirmLabel={isKn ? 'ಬದಲಾವಣೆ ತ್ಯಜಿಸಿ ಮತ್ತು ಮುಂದುವರಿಸಿ' : 'Discard & Continue'}
        cancelLabel={isKn ? 'ಇಲ್ಲಿ ಉಳಿಯಿರಿ' : 'Stay here'}
      />
    </StickyContainer>
  );
}
