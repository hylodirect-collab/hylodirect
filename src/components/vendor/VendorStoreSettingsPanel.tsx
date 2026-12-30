'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Landmark,
  MapPin,
  Palette,
  Save,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { useLocale, useTranslations } from 'next-intl';
import { FieldInfoTooltip } from '@/components/common/FieldInfoTooltip';
import { isValidGoogleMapsUrl } from '@/lib/maps';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { ThemeModeSwitch } from '@/components/ui/glass-controls';
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { ProductImageUploader } from '@/components/common/ProductImageUploader';
import { UpiQrUploadField } from '@/components/vendor/UpiQrUploadField';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import {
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
import {
  DISPLAY_TEMPLATES_META,
  normalizeDisplayTemplate,
  normalizeTemplateAccent,
  type StorefrontDisplayTemplate,
  type TemplateAccentToken,
} from '@/lib/store/display-templates';
import {
  getContrastRatio,
  getReadableForegroundHex,
  isValidHexColor,
  normalizeStoreThemeConfig,
  resolveCanonicalThemePreset,
  THEME_PRESETS,
} from '@/lib/store/theme-guardrails';
import type { CityConfig } from '@/types/admin';
import type { StoreProfile } from '@/types/catalog';

export type ProfileAccordionSectionId =
  | 'branding'
  | 'identity'
  | 'location'
  | 'fulfillment'
  | 'payments';

interface VendorStoreSettingsPanelProps {
  store: StoreProfile | null;
  cities: CityConfig[];
  initialExpandedSection?: ProfileAccordionSectionId;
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
      (category) => category.toLowerCase().replace(/[^a-z0-9]+/g, '') === normalized
    ) || ''
  );
}

const DRAFT_STORAGE_KEY = 'hylodirect:store_profile_wizard_draft_v1';

type SetupStep = 1 | 2 | 3 | 4 | 5;

const SETUP_STEPS: ReadonlyArray<{ step: SetupStep; en: string; kn: string }> = [
  { step: 1, en: 'Branding & Theme', kn: 'ಬ್ರ್ಯಾಂಡಿಂಗ್ & ಥೀಮ್' },
  { step: 2, en: 'Identity & Contact', kn: 'ಗುರುತು & ಸಂಪರ್ಕ' },
  { step: 3, en: 'Location & Hours', kn: 'ಸ್ಥಳ & ಸಮಯ' },
  { step: 4, en: 'Fulfillment', kn: 'ವಿತರಣೆ' },
  { step: 5, en: 'Payments & Finish', kn: 'ಪಾವತಿ & ಮುಕ್ತಾಯ' },
];

function AccordionSectionCard({
  id,
  index,
  title,
  summary,
  icon,
  expanded,
  errorText,
  onToggle,
  children,
}: {
  id: ProfileAccordionSectionId;
  index: number;
  title: string;
  summary: string;
  icon: ReactNode;
  expanded: boolean;
  errorText?: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section
      id={`section-${id}`}
      className={`overflow-hidden rounded-2xl border bg-white dark:bg-slate-900 shadow-2xs transition ${
        errorText
          ? 'border-rose-300 ring-1 ring-rose-200'
          : expanded
            ? 'border-[#1E3A8A]/35'
            : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={`section-panel-${id}`}
        onClick={onToggle}
        className="flex min-h-[56px] w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E3A8A]"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              errorText
                ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                : expanded
                  ? 'bg-[#1E3A8A] text-[#F59E0B]'
                  : 'bg-slate-100 dark:bg-slate-800 text-[#1E3A8A] dark:text-blue-300'
            }`}
          >
            {icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
                {index}. {title}
              </span>
              {errorText && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-900/45 px-2 py-0.5 text-[11px] font-extrabold text-rose-800 dark:text-rose-300">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  Fix required
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              {errorText || summary}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div
          id={`section-panel-${id}`}
          className="space-y-3 border-t border-slate-100 dark:border-slate-800 px-3.5 py-3.5 sm:px-4"
        >
          {children}
        </div>
      )}
    </section>
  );
}

export function VendorStoreSettingsPanel({
  store,
  cities,
  initialExpandedSection,
  onSaved,
}: VendorStoreSettingsPanelProps) {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const tMaps = useTranslations('maps');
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
    (src: StoreProfile | null) => {
      const normalizedTheme = normalizeStoreThemeConfig(src?.theme);
      const safeAccent = isValidHexColor(normalizedTheme.accentHex)
        ? normalizedTheme.accentHex
        : '#1E3A8A';
      const matchedPreset = resolveCanonicalThemePreset(
        normalizedTheme.presetId,
        safeAccent
      );
      return {
        nameEn: src?.name?.en || '',
        nameKn: src?.name?.kn || '',
        storeCategory:
          canonicalStoreCategory(src?.storeCategory) ||
          (src?.storeCategory ? src.storeCategory : 'Grocery & Kirana'),
        phone: src?.phone || '',
        upiId: src?.upiId || '',
        upiQrImageUrl: src?.upiQrImageUrl || '',
        cityId: src?.cityId || 'shiggaon',
        pincodesRaw: (src?.pincodes && src.pincodes.length > 0 ? src.pincodes : ['581205']).join(', '),
        addressLine: src?.place?.addressLine || '',
        landmark: src?.place?.landmark || '',
        openingHours: src?.place?.openingHours || '07:30 AM - 09:30 PM',
        googleMapsUrl: src?.place?.googleMapsUrl || '',
        hasOwnDelivery: src ? Boolean(src.hasOwnDelivery) : true,
        minOrderValue: String(src?.minOrderValue ?? 0),
        deliveryFee: String(src?.deliveryFee ?? fulfillmentSettings.defaultDeliveryFee),
        freeDeliveryMinCart: String(
          src?.freeDeliveryMinCart ?? fulfillmentSettings.defaultFreeDeliveryMinCart
        ),
        pickupPrepMinutes: String(
          src?.pickupPrepMinutes ?? fulfillmentSettings.defaultPickupPrepMinutes
        ),
        logoUrl: src?.logoUrl || normalizedTheme.logoUrl || '',
        bannerUrl: src?.bannerUrl || normalizedTheme.coverBannerUrl || '',
        themePresetId: matchedPreset?.id || normalizedTheme.presetId || 'hylo_navy',
        accentHex: safeAccent,
        accentForegroundHex: getReadableForegroundHex(safeAccent),
        softSurfaceHex: isValidHexColor(normalizedTheme.softSurfaceHex)
          ? normalizedTheme.softSurfaceHex
          : matchedPreset?.softSurfaceHex || '#EFF6FF',
        tagline: normalizedTheme.tagline || '',
        templateAccent: normalizeTemplateAccent(
          src?.templateAccent,
          matchedPreset?.templateAccentToken || 'navy'
        ),
        displayTemplate: normalizeDisplayTemplate(src?.displayTemplate, 'bazaar_grid'),
        bankHolderName: src?.bankDetails?.accountHolderName || '',
        bankAccountNumber: src?.bankDetails?.accountNumberMasked || '',
        bankIfsc: src?.bankDetails?.ifsc || '',
        bankName: src?.bankDetails?.bankName || '',
      };
    },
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
  const [sectionErrors, setSectionErrors] = useState<
    Partial<Record<ProfileAccordionSectionId, string>>
  >({});
  const statusBannerRef = useRef<HTMLDivElement | null>(null);
  const nameEnInputRef = useRef<HTMLInputElement | null>(null);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const pincodesInputRef = useRef<HTMLInputElement | null>(null);
  const addressLineInputRef = useRef<HTMLInputElement | null>(null);
  const upiIdInputRef = useRef<HTMLInputElement | null>(null);

  const initialSnap = extractSnapshot(effectiveStore);
  const [nameEn, setNameEn] = useState(initialSnap.nameEn);
  const [nameKn, setNameKn] = useState(initialSnap.nameKn);
  const [storeCategory, setStoreCategory] = useState(initialSnap.storeCategory);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const leaveTargetRef = useRef<Element | null>(null);
  const allowLeaveClickRef = useRef(false);
  const [phone, setPhone] = useState(initialSnap.phone);
  const [upiId, setUpiId] = useState(initialSnap.upiId);
  const [upiQrImageUrl, setUpiQrImageUrl] = useState(initialSnap.upiQrImageUrl);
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
  const [bannerUrls, setBannerUrls] = useState<string[]>(
    initialSnap.bannerUrl ? [initialSnap.bannerUrl] : []
  );

  // Unified Storefront Theme & Display Template fields
  const [themePresetId, setThemePresetId] = useState(initialSnap.themePresetId);
  const [accentHex, setAccentHex] = useState(initialSnap.accentHex);
  const [accentForegroundHex, setAccentForegroundHex] = useState(initialSnap.accentForegroundHex);
  const [softSurfaceHex, setSoftSurfaceHex] = useState(initialSnap.softSurfaceHex);
  const [tagline, setTagline] = useState(initialSnap.tagline);
  const [templateAccent, setTemplateAccent] = useState<TemplateAccentToken>(
    initialSnap.templateAccent
  );
  const [displayTemplate, setDisplayTemplate] = useState<StorefrontDisplayTemplate>(
    initialSnap.displayTemplate
  );

  const [bankHolderName, setBankHolderName] = useState(initialSnap.bankHolderName);
  const [bankAccountNumber, setBankAccountNumber] = useState(initialSnap.bankAccountNumber);
  const [bankIfsc, setBankIfsc] = useState(initialSnap.bankIfsc);
  const [bankName, setBankName] = useState(initialSnap.bankName);

  const [baselineFingerprint, setBaselineFingerprint] = useState(() => JSON.stringify(initialSnap));
  const prevHasPendingRef = useRef<boolean>(hasActivePendingChanges(store));

  const computeDefaultExpandedSection = useCallback((): ProfileAccordionSectionId => {
    if (initialExpandedSection) return initialExpandedSection;
    if (!initialSnap.nameEn.trim() || initialSnap.phone.replace(/\D/g, '').length < 10) {
      return 'identity';
    }
    const validPins = initialSnap.pincodesRaw
      .split(',')
      .map((p) => p.trim())
      .filter((p) => /^\d{6}$/.test(p));
    if (validPins.length === 0 || !initialSnap.addressLine.trim()) {
      return 'location';
    }
    if (!initialSnap.upiId.trim() || !initialSnap.upiId.includes('@')) {
      return 'payments';
    }
    return 'branding';
  }, [initialExpandedSection, initialSnap]);

  const [expandedSections, setExpandedSections] = useState<
    Record<ProfileAccordionSectionId, boolean>
  >(() => {
    const defaultId = computeDefaultExpandedSection();
    return {
      branding: defaultId === 'branding',
      identity: defaultId === 'identity',
      location: defaultId === 'location',
      fulfillment: defaultId === 'fulfillment',
      payments: defaultId === 'payments',
    };
  });

  useEffect(() => {
    if (!initialExpandedSection) return;
    queueMicrotask(() => {
      setExpandedSections((prev) => ({
        ...prev,
        [initialExpandedSection]: true,
      }));
    });
  }, [initialExpandedSection]);

  const toggleSection = (sectionId: ProfileAccordionSectionId) => {
    setExpandedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const applySnapshotToForm = useCallback((snap: ReturnType<typeof extractSnapshot>) => {
    setNameEn(snap.nameEn);
    setNameKn(snap.nameKn);
    setStoreCategory(snap.storeCategory);
    setPhone(snap.phone);
    setUpiId(snap.upiId);
    setUpiQrImageUrl(snap.upiQrImageUrl);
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
    setThemePresetId(snap.themePresetId);
    setAccentHex(snap.accentHex);
    setAccentForegroundHex(snap.accentForegroundHex);
    setSoftSurfaceHex(snap.softSurfaceHex);
    setTagline(snap.tagline);
    setTemplateAccent(snap.templateAccent);
    setDisplayTemplate(snap.displayTemplate);
    setBankHolderName(snap.bankHolderName);
    setBankAccountNumber(snap.bankAccountNumber);
    setBankIfsc(snap.bankIfsc);
    setBankName(snap.bankName);
    setBaselineFingerprint(JSON.stringify(snap));
  }, []);

  // Hydrate saved draft once for new store setup
  useEffect(() => {
    if (!isWizard || typeof window === 'undefined') return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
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
        if (typeof d.upiQrImageUrl === 'string') setUpiQrImageUrl(d.upiQrImageUrl);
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
        if (Array.isArray(d.logoUrls))
          setLogoUrls(d.logoUrls.filter((x): x is string => typeof x === 'string'));
        if (Array.isArray(d.bannerUrls))
          setBannerUrls(d.bannerUrls.filter((x): x is string => typeof x === 'string'));
        if (typeof d.themePresetId === 'string') setThemePresetId(d.themePresetId);
        if (typeof d.accentHex === 'string' && isValidHexColor(d.accentHex)) {
          setAccentHex(d.accentHex);
          setAccentForegroundHex(getReadableForegroundHex(d.accentHex));
        }
        if (typeof d.softSurfaceHex === 'string' && isValidHexColor(d.softSurfaceHex)) {
          setSoftSurfaceHex(d.softSurfaceHex);
        }
        if (typeof d.tagline === 'string') setTagline(d.tagline);
        if (typeof d.templateAccent === 'string') {
          setTemplateAccent(normalizeTemplateAccent(d.templateAccent, 'navy'));
        }
        if (typeof d.displayTemplate === 'string') {
          setDisplayTemplate(normalizeDisplayTemplate(d.displayTemplate, 'bazaar_grid'));
        }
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
    });
    return () => {
      active = false;
    };
  }, [isWizard]);

  const currentFingerprint = JSON.stringify({
    nameEn,
    nameKn,
    storeCategory,
    phone,
    upiId,
    upiQrImageUrl,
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
    themePresetId,
    accentHex,
    accentForegroundHex,
    softSurfaceHex,
    tagline,
    templateAccent,
    displayTemplate,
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
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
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
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, extractSnapshot, applySnapshotToForm]);

  const safeAccentHex = isValidHexColor(accentHex) ? accentHex : '#1E3A8A';
  const safeAccentFg = getReadableForegroundHex(safeAccentHex);
  const contrastRatio = getContrastRatio(safeAccentHex, safeAccentFg);
  const contrastPass = contrastRatio >= 4.5;

  const applyThemePreset = (presetId: string) => {
    const preset = resolveCanonicalThemePreset(presetId);
    if (!preset) return;
    setThemePresetId(preset.id);
    setAccentHex(preset.accentHex);
    setAccentForegroundHex(getReadableForegroundHex(preset.accentHex));
    setSoftSurfaceHex(preset.softSurfaceHex);
    setTemplateAccent(preset.templateAccentToken);
  };

  const buildThemePayload = () => {
    const layoutTemplate =
      displayTemplate === 'editorial_hero'
        ? 'featured_hero'
        : displayTemplate === 'ledger_list'
          ? 'compact_list'
          : 'classic_grid';
    return normalizeStoreThemeConfig({
      ...(activeStore?.theme || {}),
      presetId: themePresetId,
      accentHex: safeAccentHex,
      accentForegroundHex: safeAccentFg,
      softSurfaceHex: isValidHexColor(softSurfaceHex) ? softSurfaceHex : '#EFF6FF',
      layoutTemplate,
      tagline: tagline.trim().slice(0, 80),
      logoUrl: logoUrls[0] || '',
      coverBannerUrl: bannerUrls[0] || '',
      status: activeStore?.isApproved ? 'PENDING_REVIEW' : activeStore?.theme?.status || 'DRAFT',
    });
  };

  const discardChanges = () => {
    const snap = extractSnapshot(effectiveStore);
    applySnapshotToForm(snap);
    setSectionErrors({});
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
      upiQrImageUrl: upiQrImageUrl.trim(),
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
      displayTemplate,
      templateAccent,
      theme: buildThemePayload(),
      savedAt: new Date().toISOString(),
    });
    router.push(`/${locale}/store/${encodeURIComponent(activeStore.id)}?preview=1`);
  };

  useEffect(() => {
    if (!isDirty || !activeStore || leaveConfirmOpen) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    const onInternalNavigation = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-hylo-selection-sheet="true"], [role="dialog"]')) {
        return;
      }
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
  }, [isDirty, isKn, activeStore, leaveConfirmOpen]);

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
          upiQrImageUrl,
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
          themePresetId,
          accentHex,
          softSurfaceHex,
          tagline,
          templateAccent,
          displayTemplate,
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

  const validateAllWithRefs = (): {
    valid: boolean;
    errors: Partial<Record<ProfileAccordionSectionId, string>>;
    firstErrorMessage: string | null;
    firstSection: ProfileAccordionSectionId | null;
    firstInput: HTMLInputElement | null;
  } => {
    const errors: Partial<Record<ProfileAccordionSectionId, string>> = {};
    let firstSection: ProfileAccordionSectionId | null = null;
    let firstInput: HTMLInputElement | null = null;
    let firstErrorMessage: string | null = null;

    const record = (
      section: ProfileAccordionSectionId,
      message: string,
      input: HTMLInputElement | null
    ) => {
      if (!errors[section]) errors[section] = message;
      if (!firstSection) {
        firstSection = section;
        firstErrorMessage = message;
        firstInput = input;
      }
    };

    if (!nameEn.trim()) {
      record(
        'identity',
        isKn ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ಇಂಗ್ಲಿಷ್ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your Shop Name in English.',
        nameEnInputRef.current
      );
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 10) {
      record(
        'identity',
        isKn
          ? 'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit WhatsApp / mobile number.',
        phoneInputRef.current
      );
    }

    const pincodes = pincodesRaw
      .split(',')
      .map((p) => p.trim())
      .filter((p) => /^\d{6}$/.test(p));
    if (pincodes.length === 0) {
      record(
        'location',
        isKn
          ? 'ಕನಿಷ್ಠ ಒಂದು ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.'
          : 'Please enter at least one valid 6-digit delivery pincode.',
        pincodesInputRef.current
      );
    }
    if (!addressLine.trim()) {
      record(
        'location',
        isKn ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your shop street address.',
        addressLineInputRef.current
      );
    }

    if (!upiId.trim() || !upiId.includes('@')) {
      record(
        'payments',
        isKn
          ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಅಂಗಡಿ UPI ID (ಉದಾ: shop@ybl) ನಮೂದಿಸಿ.'
          : 'Please enter a valid Shop UPI ID (e.g. shop@ybl).',
        upiIdInputRef.current
      );
    }

    return {
      valid: Object.keys(errors).length === 0,
      errors,
      firstErrorMessage,
      firstSection,
      firstInput,
    };
  };

  const validateWizardStep = (stepToCheck: SetupStep): string | null => {
    if (stepToCheck === 2) {
      if (!nameEn.trim()) {
        return isKn
          ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ಇಂಗ್ಲಿಷ್ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter your Shop Name in English.';
      }
      if (phone.replace(/\D/g, '').length < 10) {
        return isKn
          ? 'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit WhatsApp / mobile number.';
      }
    }
    if (stepToCheck === 3) {
      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d{6}$/.test(p));
      if (pincodes.length === 0) {
        return isKn
          ? 'ಕನಿಷ್ಠ ಒಂದು ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.'
          : 'Please enter at least one valid 6-digit delivery pincode.';
      }
      if (!addressLine.trim()) {
        return isKn ? 'ದಯವಿಟ್ಟು ಅಂಗಡಿಯ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your shop street address.';
      }
    }
    if (stepToCheck === 5) {
      if (!upiId.trim() || !upiId.includes('@')) {
        return isKn
          ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಅಂಗಡಿ UPI ID (ಉದಾ: shop@ybl) ನಮೂದಿಸಿ.'
          : 'Please enter a valid Shop UPI ID (e.g. shop@ybl).';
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
    setSectionErrors({});
    try {
      const validation = validateAllWithRefs();
      if (!validation.valid) {
        setSectionErrors(validation.errors);
        if (validation.firstSection) {
          setExpandedSections((prev) => ({ ...prev, [validation.firstSection!]: true }));
        }
        setErrorMsg(validation.firstErrorMessage || 'Please complete the required fields.');
        if (typeof window !== 'undefined') {
          window.requestAnimationFrame(() => {
            const prefersReducedMotion = window.matchMedia?.(
              '(prefers-reduced-motion: reduce)'
            ).matches;
            const target =
              validation.firstInput ||
              (validation.firstSection
                ? document.getElementById(`section-${validation.firstSection}`)
                : null);
            target?.scrollIntoView({
              behavior: prefersReducedMotion ? 'auto' : 'smooth',
              block: 'center',
            });
            validation.firstInput?.focus({ preventScroll: true });
          });
        }
        return;
      }

      const pincodes = pincodesRaw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => /^\d{6}$/.test(p));

      const accountDigits = bankAccountNumber.replace(/\D/g, '');
      const themePayload = buildThemePayload();

      const payload: Record<string, unknown> = {
        name: { en: nameEn.trim(), kn: (nameKn || nameEn).trim() },
        storeCategory,
        phone: phone.trim(),
        upiId: upiId.trim(),
        ...(upiQrImageUrl.trim() || initialSnap.upiQrImageUrl
          ? { upiQrImageUrl: upiQrImageUrl.trim() }
          : {}),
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
        ...(logoUrls[0] || initialSnap.logoUrl ? { logoUrl: logoUrls[0] || '' } : {}),
        displayTemplate,
        templateAccent,
        theme: themePayload,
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
              ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ & ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಸಿಂಕ್ ಆಗಿದೆ.'
              : 'Store profile & settings synced.'
          : isKn
            ? 'ಅಂಗಡಿ ಪ್ರೊಫೈಲ್ ಸಿದ್ಧವಾಗಿದೆ! ಈಗ ಉತ್ಪನ್ನಗಳನ್ನು ಸೇರಿಸಿ.'
            : 'Store profile created! Next, add products to complete your submission.'
      );

      await onSaved(savedStore);

      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          const banner = statusBannerRef.current;
          if (!banner) return;
          const prefersReducedMotion = window.matchMedia?.(
            '(prefers-reduced-motion: reduce)'
          ).matches;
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
  const selectedPreset = resolveCanonicalThemePreset(themePresetId, safeAccentHex) || THEME_PRESETS[0];
  const selectedTemplateMeta =
    DISPLAY_TEMPLATES_META.find((t) => t.id === displayTemplate) || DISPLAY_TEMPLATES_META[1];
  const activeCityObj = cities.find((c) => c.id === cityId);

  // Live section summaries for collapsed accordion headers
  const brandingSummary = [
    isKn ? selectedPreset.labelKn : selectedPreset.label,
    selectedTemplateMeta.labelEn,
    logoUrls[0] ? 'Logo set' : 'No logo',
  ].join(' · ');

  const identitySummary = [
    nameEn.trim() || 'Name needed',
    storeCategory,
    phone.trim() ? `+91 ${phone.trim()}` : 'No phone',
  ].join(' · ');

  const locationSummary = [
    pincodesRaw.trim() || 'Pincode needed',
    openingHours.trim() || 'Hours not set',
    addressLine.trim() ? 'Address set' : 'Address needed',
  ].join(' · ');

  const fulfillmentSummary = [
    hasOwnDelivery
      ? 'Store Delivery + Pickup'
      : fulfillmentSettings.runnerEnabled
        ? 'Pickup + Runner'
        : 'Self-Pickup',
    `Min ₹${Number(minOrderValue || 0)}`,
    hasOwnDelivery ? `Fee ₹${Number(deliveryFee || 0)}` : `${Number(pickupPrepMinutes || 15)}m prep`,
  ].join(' · ');

  const paymentsSummary = [
    upiId.trim() ? `UPI: ${upiId.trim()}` : 'UPI needed',
    bankAccountNumber.trim() ? 'Bank added' : 'Bank skipped',
  ].join(' · ');

  // Reusable Section Content Blocks (rendered in Accordions when store exists, or Steps in Wizard)
  const renderBrandingContent = () => (
    <div className="space-y-3.5">
      <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-3">
        <ProductImageUploader
          images={logoUrls}
          onChange={setLogoUrls}
          maxImages={1}
          compactSingle
          label={isKn ? 'ಅಂಗಡಿ ಲೋಗೋ (ಐಚ್ಛಿಕ)' : 'Store Logo'}
          helperText={isKn ? 'ಚೌಕಾಕಾರದ ಲೋಗೋ (WebP)' : 'Square logo (WebP) · shown across Customer, Seller & Admin'}
        />
      </div>

      {/* Theme Accent Swatches & Dropdown */}
      <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
            {isKn ? 'ಥೀಮ್ ಬಣ್ಣ (Theme Accent)' : 'Theme Accent (WCAG AA)'}
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
              contrastPass ? 'bg-emerald-100 dark:bg-emerald-900/45 text-emerald-800 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-900/45 text-amber-900 dark:text-amber-200'
            }`}
          >
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            AA {contrastRatio}:1
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isKn ? 'ಬ್ರ್ಯಾಂಡ್ ಥೀಮ್' : 'Theme Preset'}
            </label>
            <BrandedSelectField
              value={selectedPreset.id}
              onChange={(val) => applyThemePreset(val)}
              title={isKn ? 'ಥೀಮ್ ಆಯ್ಕೆಮಾಡಿ' : 'Choose theme preset'}
              swatchHex={safeAccentHex}
              options={THEME_PRESETS.map((p) => ({
                value: p.id,
                label: isKn ? p.labelKn : p.label,
                swatchHex: p.accentHex,
              }))}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              {isKn ? 'ಟೆಂಪ್ಲೇಟ್ ವಿನ್ಯಾಸ' : 'Template Override'}
            </label>
            <BrandedSelectField
              value={displayTemplate}
              onChange={(val) => setDisplayTemplate(normalizeDisplayTemplate(val, 'bazaar_grid'))}
              title={isKn ? 'ಟೆಂಪ್ಲೇಟ್ ಆಯ್ಕೆಮಾಡಿ' : 'Choose display template'}
              options={DISPLAY_TEMPLATES_META.map((tpl) => ({
                value: tpl.id,
                label: isKn ? tpl.labelKn : tpl.labelEn,
              }))}
              searchable
              className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
            {isKn ? 'ಅಂಗಡಿ ಟ್ಯಾಗ್‌ಲೈನ್ (ಐಚ್ಛಿಕ)' : 'Store Tagline (Optional)'}
          </label>
          <input
            value={tagline}
            maxLength={80}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="e.g. Fresh groceries delivered across Shiggaon"
            className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base sm:text-xs"
          />
        </div>
      </div>

      {/* Compact Live Theme & Logo Preview */}
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs">
        <div
          className="h-3 w-full"
          style={{
            background: `linear-gradient(120deg, ${safeAccentHex}, ${safeAccentHex}AA)`,
          }}
        />
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            {logoUrls[0] ? (
              <img
                src={logoUrls[0]}
                alt={nameEn || 'Store logo'}
                className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 object-cover"
              />
            ) : (
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold"
                style={{ backgroundColor: safeAccentHex, color: safeAccentFg }}
              >
                {(nameEn.trim() || 'S').slice(0, 2).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                {nameEn.trim() || activeStore?.name?.en || 'Your Store Name'}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {tagline.trim() || selectedTemplateMeta.labelEn}
              </p>
            </div>
          </div>
          {activeStore && (
            <button
              type="button"
              data-preview-trigger="true"
              onClick={handlePreviewStore}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-extrabold shadow-2xs"
              style={{ backgroundColor: safeAccentHex, color: safeAccentFg }}
            >
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
              <span>{isKn ? 'ಲೈವ್ ನೋಡಿ' : 'Preview'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const renderIdentityContent = () => (
    <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ಅಂಗಡಿ ಹೆಸರು (ಇಂಗ್ಲಿಷ್) *' : 'Shop Name (English) *'}
        </label>
        <input
          ref={nameEnInputRef}
          required
          value={nameEn}
          onChange={(e) => setNameEn(e.target.value)}
          placeholder="e.g. Siddharth Kirana Store"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ಅಂಗಡಿ ಹೆಸರು (ಕನ್ನಡ)' : 'Shop Name (Kannada)'}
        </label>
        <input
          value={nameKn}
          onChange={(e) => setNameKn(e.target.value)}
          placeholder="ಕನ್ನಡ ಹೆಸರು (ಐಚ್ಛಿಕ)"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div className="min-[360px]:col-span-2">
        <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-300">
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
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold sm:text-sm"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'WhatsApp / ಮೊಬೈಲ್ ಸಂಖ್ಯೆ *' : 'WhatsApp / Mobile *'}
        </label>
        <input
          ref={phoneInputRef}
          required
          type="tel"
          inputMode="numeric"
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
          placeholder="10-digit mobile"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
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
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold sm:text-sm"
        />
        {activeCityObj && (
          <span className="sr-only">{activeCityObj.name?.en}</span>
        )}
      </div>
    </div>
  );

  const renderLocationContent = () => (
    <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ಡೆಲಿವರಿ ಪಿನ್‌ಕೋಡ್‌ಗಳು *' : 'Delivery Pincodes *'}
        </label>
        <input
          ref={pincodesInputRef}
          required
          value={pincodesRaw}
          onChange={(e) => setPincodesRaw(e.target.value)}
          placeholder="581205, 581206"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ತೆರೆಯುವ ಸಮಯ' : 'Opening Hours'}
        </label>
        <input
          value={openingHours}
          onChange={(e) => setOpeningHours(e.target.value)}
          placeholder="07:30 AM - 09:30 PM"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div className="min-[360px]:col-span-2">
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ಅಂಗಡಿ ಬೀದಿ ವಿಳಾಸ *' : 'Shop Street Address *'}
        </label>
        <input
          ref={addressLineInputRef}
          required
          value={addressLine}
          onChange={(e) => setAddressLine(e.target.value)}
          placeholder="e.g. Main Market Road, Shiggaon"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ಹತ್ತಿರದ ಗುರುತು (ಐಚ್ಛಿಕ)' : 'Landmark (Optional)'}
        </label>
        <input
          value={landmark}
          onChange={(e) => setLandmark(e.target.value)}
          placeholder="Near Bus Stand"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>
      <div>
        <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
          <span>{tMaps('googleMapsLinkLabel')}</span>
          <FieldInfoTooltip
            text={tMaps('googleMapsLinkTooltip')}
            ariaLabel={tMaps('googleMapsLinkLabel')}
          />
        </label>
        <input
          type="url"
          value={googleMapsUrl}
          onChange={(e) => setGoogleMapsUrl(e.target.value)}
          placeholder="https://maps.app.goo.gl/..."
          className="min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 py-2 text-base sm:text-sm"
        />
        {googleMapsUrl.trim() && !isValidGoogleMapsUrl(googleMapsUrl) && (
          <p className="mt-1 text-xs font-medium leading-[1.45] text-danger">
            {tMaps('googleMapsLinkInvalid')}
          </p>
        )}
      </div>
    </div>
  );

  const renderFulfillmentContent = () => (
    <div className="space-y-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-3">
      {!fulfillmentSettings.runnerEnabled && (
        <p role="status" className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
          {isKn
            ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ರನ್ನರ್ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿಲ್ಲ. ಗ್ರಾಹಕರು ಅಂಗಡಿ-ಡೆಲಿವರಿ ಅಥವಾ ಸೆಲ್ಫ್-ಪಿಕಪ್ ಆಯ್ಕೆಮಾಡಬಹುದು.'
            : 'HyloDirect Runner is currently unavailable. Customers can choose supported store delivery or self-pickup only.'}
        </p>
      )}

      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <button
          type="button"
          onClick={() => setHasOwnDelivery(true)}
          className={`flex min-h-[44px] items-start gap-2 rounded-xl border p-2.5 text-left transition ${
            hasOwnDelivery
              ? 'border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 shadow-xs'
              : 'border-slate-200 dark:border-slate-800 bg-transparent text-slate-600 dark:text-slate-300'
          }`}
        >
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Store Delivery + Pickup</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Own staff · Keep 100% delivery fee</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setHasOwnDelivery(false)}
          className={`flex min-h-[44px] items-start gap-2 rounded-xl border p-2.5 text-left transition ${
            !hasOwnDelivery
              ? 'border-[#10B981] bg-white dark:bg-slate-900 shadow-xs'
              : 'border-slate-200 dark:border-slate-800 bg-transparent text-slate-600 dark:text-slate-300'
          }`}
        >
          <ShoppingBag className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {fulfillmentSettings.runnerEnabled ? 'Pickup + Runner' : 'Self-Pickup Only'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {fulfillmentSettings.runnerEnabled
                ? 'Counter pickup or Hylo runner'
                : 'Shoppers collect at counter'}
            </p>
          </div>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 pt-1 min-[360px]:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">Min Order (INR)</label>
          <input
            type="number"
            min={0}
            value={minOrderValue}
            onChange={(e) => setMinOrderValue(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-base sm:text-sm"
          />
        </div>

        {hasOwnDelivery && (
          <>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Delivery Fee (INR)
              </label>
              <input
                type="number"
                min={0}
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-base sm:text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Free Delivery Above (INR)
              </label>
              <input
                type="number"
                min={0}
                value={freeDeliveryMinCart}
                onChange={(e) => setFreeDeliveryMinCart(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-base sm:text-sm"
              />
            </div>
          </>
        )}

        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <Clock className="h-3 w-3" /> Pickup Prep (mins)
          </label>
          <input
            type="number"
            min={5}
            max={60}
            value={pickupPrepMinutes}
            onChange={(e) => setPickupPrepMinutes(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-base sm:text-sm"
          />
        </div>
      </div>
    </div>
  );

  const renderPaymentsContent = () => (
    <div className="space-y-3">
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
          {isKn ? 'ಅಂಗಡಿ UPI ID *' : 'Shop UPI ID *'}
        </label>
        <input
          ref={upiIdInputRef}
          required
          value={upiId}
          onChange={(e) => setUpiId(e.target.value)}
          placeholder="e.g. shop@ybl"
          className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-sm"
        />
      </div>

      <UpiQrUploadField value={upiQrImageUrl} onChange={setUpiQrImageUrl} />

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-3">
        <button
          type="button"
          onClick={() => setShowOptionalBank((v) => !v)}
          aria-expanded={showOptionalBank}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Landmark className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
                {isKn ? 'ಬ್ಯಾಂಕ್ ವಿವರಗಳು (ಐಚ್ಛಿಕ)' : 'Bank Settlement Details (Optional)'}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {bankAccountNumber.trim()
                  ? `Masked ${bankAccountNumber.slice(-4)} · ${bankIfsc || 'IFSC'}`
                  : isKn
                    ? 'ಅಗತ್ಯವಿದ್ದರೆ ಸೇರಿಸಿ ಅಥವಾ ಬಿಡಬಹುದು'
                    : 'Masked on save · Skippable'}
              </p>
            </div>
          </div>
          {showOptionalBank ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
          )}
        </button>

        {showOptionalBank && (
          <div className="mt-3 grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
            <input
              value={bankHolderName}
              onChange={(e) => setBankHolderName(e.target.value)}
              placeholder="Account Holder Name"
              className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base sm:text-sm"
            />
            <input
              value={bankAccountNumber}
              onChange={(e) => setBankAccountNumber(e.target.value)}
              placeholder="Account Number"
              className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base sm:text-sm"
            />
            <input
              value={bankIfsc}
              onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
              placeholder="IFSC (e.g. SBIN0001234)"
              className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base uppercase sm:text-sm"
            />
            <input
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="Bank Name"
              className="min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-base sm:text-sm"
            />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <StickyContainer hasBottomBar>
      <form
        id="vendor-store-settings-form"
        noValidate
        onSubmit={handleSubmit}
        className="space-y-3 pb-[calc(13.5rem+env(safe-area-inset-bottom))] sm:pb-44"
      >
        <div
          ref={statusBannerRef}
          tabIndex={-1}
          aria-live="polite"
          className="scroll-mt-20 space-y-2 focus:outline-none"
        >
          {hasPendingApproval && (
            <div
              role="status"
              className={`rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
                activeStore?.pendingChangesMeta?.status === 'changes_requested'
                  ? 'border-orange-300 bg-orange-50 dark:bg-orange-950/40 text-orange-950'
                  : 'border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200'
              }`}
            >
              <p>
                {successMsg
                  ? successMsg
                  : activeStore?.pendingChangesMeta?.status === 'changes_requested'
                    ? isKn
                      ? 'Admin ನಿಮ್ಮ ಬಾಕಿ ಬದಲಾವಣೆಗಳಿಗೆ ತಿದ್ದುಪಡಿ ಕೋರಿದ್ದಾರೆ. ಕೆಳಗೆ ನವೀಕರಿಸಿ ಮತ್ತೆ ಸಲ್ಲಿಸಿ.'
                      : 'Admin requested updates to your pending changes. Your live store remains online—edit below and resubmit.'
                    : isKn
                      ? 'ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಬದಲಾವಣೆಗಳು Admin ಅನುಮೋದನೆಗಾಗಿ ಬಾಕಿ ಉಳಿದಿವೆ. ನೀವು ಸಂಪಾದನೆ ಮುಂದುವರಿಸಿ ಮತ್ತೆ ಸಲ್ಲಿಸಬಹುದು.'
                      : 'Your latest changes are pending Admin approval. You can keep editing—new changes merge into your pending request.'}
              </p>
              {activeStore?.pendingChangesMeta?.adminNote && (
                <p className="mt-1.5 rounded-lg bg-white/80 dark:bg-slate-900/80 px-2.5 py-1.5 text-xs font-bold text-orange-900">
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
            <div role="alert" className="rounded-xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-red-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}
          {!hasPendingApproval && successMsg && (
            <div role="status" className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {successMsg}
            </div>
          )}
        </div>

        {isWizard ? (
          <div className="hd-surface space-y-4 p-4 sm:p-5">
            <div className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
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
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3 text-[#10B981]" />
                    {isKn ? `ಉಳಿಸಲಾಗಿದೆ ${draftSavedAt}` : `Draft saved ${draftSavedAt}`}
                  </span>
                )}
              </div>
            </div>

            {wizardStep === 1 && renderBrandingContent()}
            {wizardStep === 2 && renderIdentityContent()}
            {wizardStep === 3 && renderLocationContent()}
            {wizardStep === 4 && renderFulfillmentContent()}
            {wizardStep === 5 && (
              <div className="space-y-4">
                {renderPaymentsContent()}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
                  <LanguageSwitcher />
                  <ThemeModeSwitch locale={isKn ? 'kn' : 'en'} variant="segmented" />
                </div>
                <NotificationPreferencesPanel portal="store_owner" />
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <AccordionSectionCard
              id="branding"
              index={1}
              title={isKn ? 'ಬ್ರ್ಯಾಂಡಿಂಗ್ & ಥೀಮ್' : 'Branding & Storefront Theme'}
              summary={brandingSummary}
              icon={<Palette className="h-4 w-4" />}
              expanded={expandedSections.branding}
              errorText={sectionErrors.branding}
              onToggle={() => toggleSection('branding')}
            >
              {renderBrandingContent()}
            </AccordionSectionCard>

            <AccordionSectionCard
              id="identity"
              index={2}
              title={isKn ? 'ಅಂಗಡಿ ಗುರುತು' : 'Store Identity'}
              summary={identitySummary}
              icon={<Building2 className="h-4 w-4" />}
              expanded={expandedSections.identity}
              errorText={sectionErrors.identity}
              onToggle={() => toggleSection('identity')}
            >
              {renderIdentityContent()}
            </AccordionSectionCard>

            <AccordionSectionCard
              id="location"
              index={3}
              title={isKn ? 'ಸ್ಥಳ & ತೆರೆಯುವ ಸಮಯ' : 'Location & Hours'}
              summary={locationSummary}
              icon={<MapPin className="h-4 w-4" />}
              expanded={expandedSections.location}
              errorText={sectionErrors.location}
              onToggle={() => toggleSection('location')}
            >
              {renderLocationContent()}
            </AccordionSectionCard>

            <AccordionSectionCard
              id="fulfillment"
              index={4}
              title={isKn ? 'ವಿತರಣಾ ನಿಯಮಗಳು' : 'Fulfillment & Delivery Rules'}
              summary={fulfillmentSummary}
              icon={<Truck className="h-4 w-4" />}
              expanded={expandedSections.fulfillment}
              errorText={sectionErrors.fulfillment}
              onToggle={() => toggleSection('fulfillment')}
            >
              {renderFulfillmentContent()}
            </AccordionSectionCard>

            <AccordionSectionCard
              id="payments"
              index={5}
              title={isKn ? 'ಪಾವತಿಗಳು & UPI' : 'Payments & Payouts'}
              summary={paymentsSummary}
              icon={<Landmark className="h-4 w-4" />}
              expanded={expandedSections.payments}
              errorText={sectionErrors.payments}
              onToggle={() => toggleSection('payments')}
            >
              {renderPaymentsContent()}
            </AccordionSectionCard>
          </div>
        )}
      </form>

      <StickyBottomBar
        visible={isDirty || Boolean(store)}
        maxWidthClass="max-w-5xl"
        ariaLabel="Store profile and theme actions"
        solid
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
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-bold text-amber-800 dark:text-amber-300">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
                  <span className="truncate">{isKn ? 'ಉಳಿಸದ ಬದಲಾವಣೆಗಳಿವೆ' : 'Unsaved changes'}</span>
                </span>
              ) : hasPendingApproval ? (
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-bold text-amber-900 dark:text-amber-200">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                  <span className="truncate">
                    {isKn ? 'ಸಿಂಕ್ ಆಗಿದೆ · Admin ಅನುಮೋದನೆ ಬಾಕಿ' : 'Synced · Pending Admin Approval'}
                  </span>
                </span>
              ) : (
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-semibold text-emerald-700 dark:text-emerald-300">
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
                  className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] sm:flex-initial sm:px-3.5"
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
                <span className="hidden sm:inline">
                  {isKn ? 'ಬದಲಾವಣೆಗಳನ್ನು ಸಲ್ಲಿಸಿ' : 'Submit Changes'}
                </span>
              </StickyButton>
            </div>
          </div>
        )}
      </StickyBottomBar>

      <HyloActionLoader
        open={saving}
        message={
          isKn
            ? 'ನಿಮ್ಮ ಅಂಗಡಿ ಬದಲಾವಣೆಗಳನ್ನು ಅನುಮೋದನೆಗಾಗಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...'
            : 'Submitting store updates for approval...'
        }
        submessage={
          isKn
            ? 'ದಯವಿಟ್ಟು ಒಂದು ಕ್ಷಣ ಕಾಯಿರಿ...'
            : 'Your live store remains online while we sync.'
        }
      />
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
