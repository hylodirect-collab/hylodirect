'use client';

import { useMemo, useRef, useState } from 'react';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Save,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AdminSubRole,
  CtaDestinationType,
  OfferAudience,
  OfferPlacement,
  OfferStatus,
  OfferType,
  PromotionalOffer,
  StoreOwnerStatusTarget,
} from '@/types/promotional-offers';
import { canCreateAudience, getPromoPermissions } from '@/lib/auth/promo-rbac';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import {
  adaptCtaByVertical,
  CAMPAIGN_GOAL_PRESETS,
  type CampaignGoalPresetId,
  type CampaignVerticalChoice,
} from '@/lib/offers/campaign-presets';

interface OfferWizardModalProps {
  subRole: AdminSubRole;
  existingOffer?: PromotionalOffer | null;
  allOffers?: PromotionalOffer[];
  onClose: () => void;
  onSave: (
    offer: Omit<PromotionalOffer, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
    targetStatus: OfferStatus,
    options?: { closeAfter?: boolean }
  ) => Promise<PromotionalOffer | void>;
}

interface ValidationIssue {
  id: string;
  step: number;
  fieldId: string;
  message: string;
}

const STEPS = [
  { id: 1, label: 'Audience' },
  { id: 2, label: 'Details' },
  { id: 3, label: 'Creative' },
  { id: 4, label: 'Target' },
  { id: 5, label: 'Schedule' },
  { id: 6, label: 'Review' },
] as const;

const PLACEMENT_OPTIONS: Array<{ id: OfferPlacement; label: string; audience: OfferAudience }> = [
  { id: 'customer_landing_carousel', label: 'Customer Landing Top Carousel', audience: 'customer' },
  { id: 'customer_search_banner', label: 'Customer Search Results Banner', audience: 'customer' },
  { id: 'store_owner_landing_carousel', label: 'Store Owner Landing Carousel', audience: 'store_owner' },
  { id: 'store_owner_dashboard_banner', label: 'Store Owner Dashboard Banner', audience: 'store_owner' },
];

const CUSTOMER_OFFER_TYPES: Array<{ id: OfferType; label: string }> = [
  { id: 'discount', label: 'Discount' },
  { id: 'cashback', label: 'Cashback' },
  { id: 'free_delivery', label: 'Free Delivery' },
  { id: 'category_offer', label: 'Category Offer' },
  { id: 'store_spotlight', label: 'Store Spotlight' },
  { id: 'new_user_offer', label: 'New-User Offer' },
];

const SO_OFFER_TYPES: Array<{ id: OfferType; label: string }> = [
  { id: 'onboarding_incentive', label: 'Onboarding Incentive' },
  { id: 'commission_waiver', label: 'Commission Waiver' },
  { id: 'featured_listing', label: 'Featured Listing' },
  { id: 'ad_credits', label: 'Ad Credits' },
  { id: 'subscription_upgrade', label: 'Subscription Upgrade' },
  { id: 'verification_support', label: 'Verification Support' },
];

const THEME_PRESETS = [
  { hex: '#1E3A8A', label: 'Hylo Navy' },
  { hex: '#F59E0B', label: 'Hylo Gold' },
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#0F172A', label: 'Midnight' },
  { hex: '#7C3AED', label: 'Royal Violet' },
];

function toDatetimeLocal(iso?: string, fallbackOffsetDays = 0): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + fallbackOffsetDays * 86400000);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 16);
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

export function OfferWizardModal({
  subRole,
  existingOffer,
  allOffers = [],
  onClose,
  onSave,
}: OfferWizardModalProps) {
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const perms = getPromoPermissions(subRole);
  const isContentOnly = perms.canEditCreativeAndCopyOnly;

  const [step, setStep] = useState<number>(1);
  const [previewLocale, setPreviewLocale] = useState<'en' | 'kn'>('en');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);
  const [showNotesSheet, setShowNotesSheet] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [attemptedSteps, setAttemptedSteps] = useState<Record<number, boolean>>({});
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState<CampaignGoalPresetId | ''>('');
  const [verticalChoice, setVerticalChoice] = useState<CampaignVerticalChoice>('general');

  // Step 1: Audience & Placement
  const defaultAudience: OfferAudience =
    existingOffer?.audience ||
    (canCreateAudience(subRole, 'customer') ? 'customer' : 'store_owner');
  const [audience, setAudience] = useState<OfferAudience>(defaultAudience);
  const [placements, setPlacements] = useState<OfferPlacement[]>(
    existingOffer?.placements ||
      (defaultAudience === 'store_owner'
        ? ['store_owner_landing_carousel']
        : ['customer_landing_carousel'])
  );

  // Step 2: Offer Details (Bilingual)
  const [campaignName, setCampaignName] = useState(existingOffer?.campaignName || '');
  const [titleEn, setTitleEn] = useState(existingOffer?.copy?.title?.en || '');
  const [titleKn, setTitleKn] = useState(existingOffer?.copy?.title?.kn || '');
  const [subtitleEn, setSubtitleEn] = useState(existingOffer?.copy?.subtitle?.en || '');
  const [subtitleKn, setSubtitleKn] = useState(existingOffer?.copy?.subtitle?.kn || '');
  const [badgeEn, setBadgeEn] = useState(existingOffer?.copy?.badge?.en || 'New User');
  const [badgeKn, setBadgeKn] = useState(existingOffer?.copy?.badge?.kn || 'ಹೊಸ ಬಳಕೆದಾರ');
  const [ctaLabelEn, setCtaLabelEn] = useState(
    existingOffer?.copy?.ctaLabel?.en || (defaultAudience === 'store_owner' ? 'Register Store' : 'Shop Now')
  );
  const [ctaLabelKn, setCtaLabelKn] = useState(
    existingOffer?.copy?.ctaLabel?.kn || (defaultAudience === 'store_owner' ? 'ಅಂಗಡಿ ನೋಂದಾಯಿಸಿ' : 'ಈಗ ಖರೀದಿಸಿ')
  );
  const [ctaDestinationType, setCtaDestinationType] = useState<CtaDestinationType>(
    existingOffer?.cta?.destinationType || 'route'
  );
  const [ctaDestinationValue, setCtaDestinationValue] = useState(
    existingOffer?.cta?.destinationValue || (defaultAudience === 'store_owner' ? '/vendor' : '/')
  );
  const [offerType, setOfferType] = useState<OfferType>(
    existingOffer?.offerType || (defaultAudience === 'store_owner' ? 'onboarding_incentive' : 'discount')
  );
  const [couponCode, setCouponCode] = useState(existingOffer?.coupon?.code || '');
  const [discountType, setDiscountType] = useState<'flat' | 'percent' | 'free_delivery'>(
    existingOffer?.coupon?.discountType || 'flat'
  );
  const [discountValue, setDiscountValue] = useState(
    String(existingOffer?.coupon?.discountValue ?? 50)
  );
  const [termsEn, setTermsEn] = useState(existingOffer?.copy?.terms?.en || '');
  const [themeColor, setThemeColor] = useState(existingOffer?.themeColor || '#1E3A8A');

  // Step 3: Creative
  const [mediaUrl, setMediaUrl] = useState(existingOffer?.media?.url || '');
  const [mediaType, setMediaType] = useState<'image' | 'gif' | 'video_url'>(
    existingOffer?.media?.type || 'image'
  );
  const [altText, setAltText] = useState(existingOffer?.media?.altText || '');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '21:9' | '4:3' | '16:7'>(
    existingOffer?.media?.aspectRatio || '16:9'
  );

  // Step 4: Targeting & Eligibility
  const [userSegment, setUserSegment] = useState<'all' | 'new' | 'existing'>(
    existingOffer?.targeting?.userSegment || 'all'
  );
  const [pincodesRaw, setPincodesRaw] = useState(
    existingOffer?.targeting?.pincodes?.join(', ') || '581205'
  );
  const [soStatuses, setSoStatuses] = useState<StoreOwnerStatusTarget[]>(
    existingOffer?.targeting?.storeOwnerStatuses || []
  );
  const [minOrderValue, setMinOrderValue] = useState(
    String(existingOffer?.coupon?.minOrderValue ?? 250)
  );
  const [maxRedemptions, setMaxRedemptions] = useState(
    String(existingOffer?.coupon?.maxRedemptions ?? 100)
  );
  const [perUserLimit, setPerUserLimit] = useState(
    String(existingOffer?.coupon?.perUserLimit ?? 1)
  );
  const [newUserOnly, setNewUserOnly] = useState(Boolean(existingOffer?.coupon?.newUserOnly));
  const [dailyImpressionCap, setDailyImpressionCap] = useState(
    String(existingOffer?.targeting?.dailyImpressionCap ?? 5)
  );

  // Step 5: Schedule & Priority
  const [startAt, setStartAt] = useState(toDatetimeLocal(existingOffer?.schedule?.startAt, 0));
  const [endAt, setEndAt] = useState(toDatetimeLocal(existingOffer?.schedule?.endAt, 30));
  const [priority, setPriority] = useState(String(existingOffer?.priority ?? 100));
  const [displayOrder, setDisplayOrder] = useState(String(existingOffer?.displayOrder ?? 1));
  const [isFallback, setIsFallback] = useState(Boolean(existingOffer?.isFallback));

  const currentSnapshot = JSON.stringify({
    audience,
    placements: [...placements].sort(),
    campaignName,
    titleEn,
    titleKn,
    subtitleEn,
    subtitleKn,
    badgeEn,
    badgeKn,
    ctaLabelEn,
    ctaLabelKn,
    ctaDestinationType,
    ctaDestinationValue,
    offerType,
    couponCode,
    discountType,
    discountValue,
    termsEn,
    themeColor,
    mediaUrl,
    mediaType,
    altText,
    aspectRatio,
    userSegment,
    pincodesRaw,
    soStatuses: [...soStatuses].sort(),
    minOrderValue,
    maxRedemptions,
    perUserLimit,
    newUserOnly,
    dailyImpressionCap,
    startAt,
    endAt,
    priority,
    displayOrder,
    isFallback,
  });
  const [baselineSnapshot, setBaselineSnapshot] = useState<string>(currentSnapshot);
  const isDirty = currentSnapshot !== baselineSnapshot;

  const togglePlacement = (p: OfferPlacement) => {
    setPlacements((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const toggleSoStatus = (s: StoreOwnerStatusTarget) => {
    setSoStatuses((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const applyGoalPreset = (goalId: CampaignGoalPresetId | '') => {
    setSelectedGoal(goalId);
    if (!goalId) return;
    const preset = CAMPAIGN_GOAL_PRESETS.find((g) => g.id === goalId);
    if (!preset) return;
    const allowedAudience =
      canCreateAudience(subRole, preset.audience) || Boolean(existingOffer)
        ? preset.audience
        : defaultAudience;
    setAudience(allowedAudience);
    setPlacements(
      preset.placements.filter((p) => allowedAudience === 'both' || p.startsWith(allowedAudience))
    );
    setOfferType(preset.offerType);
    setThemeColor(preset.themeColor);
    setPriority(String(preset.priority));
    setStartAt(toDatetimeLocal(undefined, 0));
    setEndAt(toDatetimeLocal(undefined, preset.durationDays));
    setUserSegment(preset.userSegment);
    setPincodesRaw(preset.pincodes);
    setSoStatuses(preset.soStatuses);
    setCouponCode(preset.couponCode);
    setDiscountType(preset.discountType);
    setDiscountValue(String(preset.discountValue));
    setMinOrderValue(String(preset.minOrderValue));
    setNewUserOnly(preset.newUserOnly);
    setCtaDestinationType(preset.ctaDestinationType);
    setCtaDestinationValue(preset.ctaDestinationValue);
    setCampaignName(preset.campaignName);
    setTitleEn(preset.titleEn);
    setTitleKn(preset.titleKn);
    setSubtitleEn(preset.subtitleEn);
    setSubtitleKn(preset.subtitleKn);
    setBadgeEn(preset.badgeEn);
    setBadgeKn(preset.badgeKn);
    setCtaLabelEn(preset.ctaLabelEn);
    setCtaLabelKn(preset.ctaLabelKn);
    setAltText(preset.altText);
  };

  const handleVerticalChange = (nextVertical: CampaignVerticalChoice) => {
    setVerticalChoice(nextVertical);
    if (audience === 'store_owner') return;
    setCtaLabelEn(adaptCtaByVertical(nextVertical, 'en'));
    setCtaLabelKn(adaptCtaByVertical(nextVertical, 'kn'));
  };

  const overlapWarnings = useMemo(() => {
    const out: string[] = [];
    const sMs = Date.parse(startAt);
    const eMs = Date.parse(endAt);
    const normCode = couponCode.trim().toUpperCase();
    const normTitle = titleEn.trim().toLowerCase();

    for (const other of allOffers) {
      if (other.id === existingOffer?.id || other.status === 'archived') continue;
      const isLiveOrSched = other.status === 'live' || other.status === 'scheduled';
      if (!isLiveOrSched) continue;

      if (normCode && (other.coupon?.code || '').trim().toUpperCase() === normCode) {
        out.push(`Coupon "${normCode}" is already active on "${other.campaignName}".`);
      } else if (normTitle && (other.copy?.title?.en || '').trim().toLowerCase() === normTitle) {
        out.push(`Duplicate headline with active campaign "${other.campaignName}".`);
      } else {
        const sameAud =
          audience === other.audience || audience === 'both' || other.audience === 'both';
        const sharedPlacement = placements.some((p) => (other.placements || []).includes(p));
        const oStart = Date.parse(other.schedule?.startAt || '');
        const oEnd = Date.parse(other.schedule?.endAt || '');
        if (
          sameAud &&
          sharedPlacement &&
          !Number.isNaN(sMs) &&
          !Number.isNaN(eMs) &&
          !Number.isNaN(oStart) &&
          !Number.isNaN(oEnd) &&
          sMs < oEnd &&
          oStart < eMs
        ) {
          out.push(`Schedule overlaps "${other.campaignName}" on the same placement.`);
        }
      }
    }
    return out.slice(0, 3);
  }, [allOffers, existingOffer?.id, startAt, endAt, couponCode, titleEn, audience, placements]);

  const validationIssues = useMemo<ValidationIssue[]>(() => {
    const list: ValidationIssue[] = [];
    if (placements.length === 0) {
      list.push({
        id: 'placements',
        step: 1,
        fieldId: 'wizard-placements',
        message: 'Select at least one placement.',
      });
    }
    if (!campaignName.trim()) {
      list.push({
        id: 'campaignName',
        step: 2,
        fieldId: 'wizard-campaign-name',
        message: 'Internal campaign name is required.',
      });
    }
    if (!titleEn.trim()) {
      list.push({
        id: 'titleEn',
        step: 2,
        fieldId: 'wizard-title-en',
        message: 'English card title is required.',
      });
    }
    if (mediaUrl.trim() && !/^(\/|https?:\/\/)/i.test(mediaUrl.trim())) {
      list.push({
        id: 'mediaUrl',
        step: 3,
        fieldId: 'wizard-media-url',
        message: 'Creative URL must start with https:// or /.',
      });
    }
    if (!altText.trim()) {
      list.push({
        id: 'altText',
        step: 3,
        fieldId: 'wizard-alt-text',
        message: 'Alt text is mandatory for accessibility.',
      });
    }
    const cleanPincodes = pincodesRaw
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (cleanPincodes.length === 0) {
      list.push({
        id: 'pincodes',
        step: 4,
        fieldId: 'wizard-pincodes',
        message: 'Enter at least one delivery pincode (e.g. 581205).',
      });
    }
    const startMs = Date.parse(startAt);
    const endMs = Date.parse(endAt);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      list.push({
        id: 'endAt',
        step: 5,
        fieldId: 'wizard-end-at',
        message: 'End date must be after start date.',
      });
    }
    return list;
  }, [placements, campaignName, titleEn, mediaUrl, altText, pincodesRaw, startAt, endAt]);

  const warnings = useMemo(
    () => validationIssues.map((v) => `${v.message} (Step ${v.step})`),
    [validationIssues]
  );

  const stepIssues = useMemo(
    () => validationIssues.filter((v) => v.step === step),
    [validationIssues, step]
  );

  const hasFieldError = (issueId: string) =>
    (Boolean(attemptedSteps[step]) || showNotesSheet) &&
    validationIssues.some((v) => v.id === issueId);

  const focusField = (fieldId: string) => {
    setTimeout(() => {
      const el = document.getElementById(fieldId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement
        ) {
          el.focus();
        }
      }
    }, 50);
  };

  const jumpToIssue = (issue: ValidationIssue) => {
    setStep(issue.step);
    setAttemptedSteps((prev) => ({ ...prev, [issue.step]: true }));
    setSubmitError(issue.message);
    focusField(issue.fieldId);
  };

  const handleAttemptClose = () => {
    if (isDirty) {
      setShowUnsavedModal(true);
    } else {
      onClose();
    }
  };

  const handleTopBack = () => {
    if (step > 1) {
      setSubmitError(null);
      setStep((s) => s - 1);
      bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      handleAttemptClose();
    }
  };

  useBackDismiss(true, handleTopBack);

  const buildPayload = (): Omit<
    PromotionalOffer,
    'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'
  > => {
    const pincodes = pincodesRaw
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    return {
      campaignName: campaignName.trim() || titleEn.trim(),
      audience,
      placements,
      status: existingOffer?.status || 'draft',
      priority: Number(priority) || 100,
      displayOrder: Number(displayOrder) || 1,
      isFallback,
      offerType,
      themeColor,
      copy: {
        title: { en: titleEn.trim(), ...(titleKn.trim() ? { kn: titleKn.trim() } : {}) },
        subtitle: { en: subtitleEn.trim(), ...(subtitleKn.trim() ? { kn: subtitleKn.trim() } : {}) },
        badge: { en: badgeEn.trim(), ...(badgeKn.trim() ? { kn: badgeKn.trim() } : {}) },
        ctaLabel: {
          en: ctaLabelEn.trim() || 'Explore',
          ...(ctaLabelKn.trim() ? { kn: ctaLabelKn.trim() } : {}),
        },
        ...(termsEn.trim() ? { terms: { en: termsEn.trim() } } : {}),
      },
      cta: {
        destinationType: ctaDestinationType,
        destinationValue: ctaDestinationValue.trim() || '/',
      },
      media: {
        url: mediaUrl.trim(),
        type: mediaType,
        altText: altText.trim() || titleEn.trim(),
        aspectRatio,
      },
      coupon: {
        ...(couponCode.trim() ? { code: couponCode.trim().toUpperCase() } : {}),
        discountType,
        discountValue: Math.max(0, Number(discountValue) || 0),
        minOrderValue: Math.max(0, Number(minOrderValue) || 0),
        ...(Number(maxRedemptions) > 0 ? { maxRedemptions: Number(maxRedemptions) } : {}),
        redemptionCount: existingOffer?.coupon?.redemptionCount ?? 0,
        perUserLimit: Math.max(1, Number(perUserLimit) || 1),
        newUserOnly,
      },
      targeting: {
        userSegment,
        cityId: 'shiggaon',
        pincodes: pincodes.length > 0 ? pincodes : ['581205'],
        storeOwnerStatuses: soStatuses,
        ...(Number(dailyImpressionCap) > 0
          ? { dailyImpressionCap: Number(dailyImpressionCap) }
          : {}),
      },
      schedule: {
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
        timezone: 'Asia/Kolkata',
      },
      ...(existingOffer?.approvedBy ? { approvedBy: existingOffer.approvedBy } : {}),
    };
  };

  const handleSubmit = async (targetStatus: OfferStatus, closeAfter?: boolean) => {
    setSubmitError(null);
    setDraftSavedNotice(null);
    if (validationIssues.length > 0 && targetStatus !== 'draft') {
      const firstIssue = validationIssues[0];
      setShowNotesSheet(true);
      jumpToIssue(firstIssue);
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      const nowMs = Date.now();
      const startMs = Date.parse(payload.schedule.startAt);
      const resolvedStatus: OfferStatus =
        targetStatus === 'live' && !Number.isNaN(startMs) && startMs > nowMs
          ? 'scheduled'
          : targetStatus;
      const shouldClose = closeAfter ?? targetStatus !== 'draft';
      await onSave(payload, resolvedStatus, { closeAfter: shouldClose });
      setBaselineSnapshot(currentSnapshot);
      setShowUnsavedModal(false);
      if (!shouldClose) {
        setDraftSavedNotice('Draft saved safely (hidden from public feeds).');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save offer. Check Firestore rules.';
      console.error('[OfferWizardModal] save failed:', err);
      setSubmitError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleNextStep = () => {
    if (stepIssues.length > 0) {
      setAttemptedSteps((prev) => ({ ...prev, [step]: true }));
      setShowNotesSheet(true);
      setSubmitError(stepIssues[0].message);
      focusField(stepIssues[0].fieldId);
      return;
    }
    setSubmitError(null);
    setStep((s) => Math.min(6, s + 1));
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isAmberTheme = themeColor.toLowerCase() === '#f59e0b';
  const previewTitle =
    previewLocale === 'kn' && titleKn.trim() ? titleKn : titleEn || 'Flat ₹50 OFF';
  const previewSub =
    previewLocale === 'kn' && subtitleKn.trim()
      ? subtitleKn
      : subtitleEn || 'On your first order in Shiggaon';
  const previewBadge = previewLocale === 'kn' && badgeKn.trim() ? badgeKn : badgeEn || 'Offer';
  const previewCta =
    previewLocale === 'kn' && ctaLabelKn.trim() ? ctaLabelKn : ctaLabelEn || 'Shop Now';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex flex-col bg-[#F8FAFC] dark:bg-slate-950 sm:items-center sm:justify-center sm:bg-slate-900/55 sm:p-4 sm:backdrop-blur-xs"
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-[#F8FAFC] dark:bg-slate-950 sm:max-h-[92svh] sm:max-w-xl sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={handleTopBack}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              aria-label={step > 1 ? 'Previous step' : 'Close wizard'}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {existingOffer ? 'Edit Campaign' : 'Create Campaign'}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {validationIssues.length > 0 && (
              <button
                type="button"
                onClick={() => setShowNotesSheet((v) => !v)}
                aria-expanded={showNotesSheet}
                className="inline-flex min-h-8 items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-900/45 px-2.5 py-1 text-xs font-extrabold text-amber-950 dark:text-amber-200 transition hover:bg-amber-200"
              >
                <span>
                  {validationIssues.length} validation note{validationIssues.length === 1 ? '' : 's'}
                </span>
                {showNotesSheet ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={handleAttemptClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clickable Validation Notes Checklist Sheet */}
        {showNotesSheet && validationIssues.length > 0 && (
          <div className="border-b border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
                Missing or invalid fields ({validationIssues.length}) — tap to jump
              </p>
              <button
                type="button"
                onClick={() => setShowNotesSheet(false)}
                className="text-xs font-bold text-amber-900 dark:text-amber-200 underline"
              >
                Hide
              </button>
            </div>
            <ul className="mt-1.5 space-y-1">
              {validationIssues.map((issue) => (
                <li key={issue.id}>
                  <button
                    type="button"
                    onClick={() => jumpToIssue(issue)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-slate-900/80 px-2.5 py-1.5 text-left text-xs font-semibold text-amber-950 dark:text-amber-200 ring-1 ring-amber-200 hover:bg-white dark:hover:bg-slate-800"
                  >
                    <span>
                      <strong className="text-[#1E3A8A] dark:text-blue-300">Step {issue.step}:</strong> {issue.message}
                    </span>
                    <ArrowRight className="h-3 w-3 shrink-0 text-amber-800 dark:text-amber-300" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 6-Step Progress Bar */}
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5">
          <div className="grid grid-cols-6 gap-1">
            {STEPS.map((s) => {
              const done = step > s.id;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold transition ${
                      active
                        ? 'bg-[#1E3A8A] text-white ring-2 ring-[#F59E0B]'
                        : done
                        ? 'bg-[#10B981] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {done ? <Check className="h-3 w-3" /> : s.id}
                  </span>
                  <span
                    className={`truncate text-xs font-bold ${
                      active ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div ref={bodyScrollRef} className="flex-1 space-y-4 overflow-y-auto p-4 pb-6">
          {draftSavedNotice && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                {draftSavedNotice}
              </span>
              <button
                type="button"
                onClick={() => setDraftSavedNotice(null)}
                aria-label="Dismiss saved notice"
                className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-950"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {submitError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Live Mobile Carousel Preview */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xs">
            <div className="mb-2 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <Eye className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" />
                Mobile Carousel Preview
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-0.5 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setPreviewLocale('en')}
                  className={`rounded-md px-2 py-0.5 ${
                    previewLocale === 'en' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewLocale('kn')}
                  className={`rounded-md px-2 py-0.5 ${
                    previewLocale === 'kn' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  ಕನ್ನಡ
                </button>
              </div>
            </div>

            <div
              style={{ backgroundColor: themeColor }}
              className="relative overflow-hidden rounded-2xl p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      isAmberTheme ? 'bg-[#1E3A8A] text-white' : 'bg-[#F59E0B] text-[#1E3A8A]'
                    }`}
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    {previewBadge}
                  </span>
                  <h3
                    className={`mt-2 text-base font-extrabold leading-tight ${
                      isAmberTheme ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-white'
                    }`}
                  >
                    {previewTitle}
                  </h3>
                  <p
                    className={`mt-1 text-xs ${
                      isAmberTheme ? 'text-slate-900/80' : 'text-blue-100'
                    }`}
                  >
                    {previewSub}
                  </p>
                </div>
                {mediaUrl.trim() && mediaType !== 'video_url' && !imageLoadFailed ? (
                  <img
                    src={mediaUrl.trim()}
                    alt={altText.trim() || previewTitle}
                    onError={() => setImageLoadFailed(true)}
                    className={`shrink-0 rounded-xl bg-white/15 object-cover ${
                      aspectRatio === '4:3'
                        ? 'h-16 w-20'
                        : aspectRatio === '21:9'
                        ? 'h-12 w-24'
                        : 'h-14 w-24'
                    }`}
                  />
                ) : (
                  <div
                    className={`flex shrink-0 flex-col items-center justify-center rounded-xl border border-dashed px-2 text-center ${
                      isAmberTheme
                        ? 'border-[#1E3A8A]/35 bg-white/40 text-[#1E3A8A]'
                        : 'border-white/35 bg-white/10 text-white/90'
                    } ${
                      aspectRatio === '4:3'
                        ? 'h-16 w-20'
                        : aspectRatio === '21:9'
                        ? 'h-12 w-24'
                        : 'h-14 w-24'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 opacity-80" />
                    <span className="mt-0.5 text-xs font-bold uppercase leading-tight">
                      {mediaType === 'video_url' ? 'Video' : mediaType.toUpperCase()} · {aspectRatio}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                {couponCode.trim() ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border border-dashed px-2 py-0.5 text-xs font-extrabold ${
                      isAmberTheme
                        ? 'border-[#1E3A8A]/50 bg-white/60 dark:bg-slate-900/60 text-[#1E3A8A] dark:text-blue-300'
                        : 'border-white/50 bg-white/10 text-white'
                    }`}
                  >
                    <span className="font-code-id">{couponCode.trim().toUpperCase()}</span>
                    <Copy className="h-2.5 w-2.5" />
                  </span>
                ) : (
                  <span />
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-extrabold ${
                    isAmberTheme ? 'bg-[#1E3A8A] text-white' : 'bg-[#F59E0B] text-[#1E3A8A]'
                  }`}
                >
                  {previewCta}
                  <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </div>
          </div>

          {/* STEP 1 */}
          {step === 1 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">1. Smart Goal Preset &amp; Placement</h3>
                <span className="rounded-full bg-amber-100 dark:bg-amber-900/45 px-2 py-0.5 text-xs font-extrabold text-amber-900 dark:text-amber-200">
                  Auto-fills targeting &amp; CTA
                </span>
              </div>

              {!isContentOnly && (
                <div className="grid gap-2.5 rounded-xl border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/50 p-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                      Campaign Goal Preset
                    </label>
                    <BrandedSelectField
                      value={selectedGoal}
                      title="Campaign Goal Preset"
                      aria-label="Campaign Goal Preset"
                      onChange={(val) => applyGoalPreset(val as CampaignGoalPresetId | '')}
                      options={[
                        { value: '', label: 'Custom Campaign (Manual)' },
                        ...CAMPAIGN_GOAL_PRESETS.map((preset) => ({
                          value: preset.id,
                          label: preset.label,
                        })),
                      ]}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1E3A8A] dark:text-blue-300">
                      Store Vertical CTA Adaptation
                    </label>
                    <BrandedSelectField
                      value={verticalChoice}
                      title="Store Vertical CTA Adaptation"
                      aria-label="Store Vertical CTA Adaptation"
                      disabled={audience === 'store_owner'}
                      onChange={(val) => handleVerticalChange(val as CampaignVerticalChoice)}
                      options={[
                        { value: 'general', label: 'All Verticals (Explore Offers)' },
                        { value: 'hotels_tiffins', label: 'Hotels & Tiffins (View Menu)' },
                        { value: 'kirana_groceries', label: 'Kirana & Dairy (View Catalogue)' },
                        { value: 'pharmacy_health', label: 'Pharmacy & Health (View Medicines)' },
                      ]}
                      className="min-h-[44px] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 text-xs font-bold text-slate-900 dark:text-slate-100 disabled:opacity-50"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Target Audience
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['customer', 'store_owner', 'both'] as OfferAudience[]).map((aud) => {
                    const allowed = canCreateAudience(subRole, aud) || Boolean(existingOffer);
                    return (
                      <button
                        key={aud}
                        type="button"
                        disabled={!allowed || isContentOnly}
                        onClick={() => {
                          setAudience(aud);
                          if (aud === 'customer') setPlacements(['customer_landing_carousel']);
                          else if (aud === 'store_owner')
                            setPlacements(['store_owner_landing_carousel']);
                          else
                            setPlacements([
                              'customer_landing_carousel',
                              'store_owner_landing_carousel',
                            ]);
                        }}
                        className={`rounded-xl border px-2.5 py-2 text-xs font-bold capitalize transition disabled:opacity-40 ${
                          audience === aud
                            ? 'border-[#1E3A8A] dark:border-blue-400 bg-[#1E3A8A] text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {aud.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div id="wizard-placements">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Placements *
                </label>
                <div
                  className={`space-y-1.5 rounded-xl p-0.5 ${
                    hasFieldError('placements') ? 'ring-2 ring-rose-400' : ''
                  }`}
                >
                  {PLACEMENT_OPTIONS.filter(
                    (p) => audience === 'both' || p.audience === audience
                  ).map((opt) => (
                    <label
                      key={opt.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      <input
                        type="checkbox"
                        disabled={isContentOnly}
                        checked={placements.includes(opt.id)}
                        onChange={() => togglePlacement(opt.id)}
                        className="h-4 w-4 accent-[#1E3A8A]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">2. Bilingual Offer Details</h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wizard-campaign-name"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Internal Campaign Name *
                  </label>
                  <input
                    id="wizard-campaign-name"
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    placeholder="e.g. Shiggaon New User ₹50 Off"
                    className={`w-full rounded-xl border px-3 py-2 text-xs ${
                      hasFieldError('campaignName')
                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/45'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {hasFieldError('campaignName') && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">
                      Internal campaign name is required.
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="wizard-title-en"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Card Title (English) *
                  </label>
                  <input
                    id="wizard-title-en"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    placeholder="Flat ₹50 OFF"
                    className={`w-full rounded-xl border px-3 py-2 text-xs ${
                      hasFieldError('titleEn')
                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/45'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {hasFieldError('titleEn') && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">
                      English card title is required.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Card Title (ಕನ್ನಡ)
                  </label>
                  <input
                    value={titleKn}
                    onChange={(e) => setTitleKn(e.target.value)}
                    placeholder="ಮೊದಲ ಆರ್ಡರ್‌ನಲ್ಲಿ ₹50 ರಿಯಾಯಿತಿ"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subtitle (English)
                  </label>
                  <input
                    value={subtitleEn}
                    onChange={(e) => setSubtitleEn(e.target.value)}
                    placeholder="On your first order in Shiggaon"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subtitle (ಕನ್ನಡ)
                  </label>
                  <input
                    value={subtitleKn}
                    onChange={(e) => setSubtitleKn(e.target.value)}
                    placeholder="ಶಿಗ್ಗಾಂವ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಮೊದಲ ಆರ್ಡರ್‌ಗೆ"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Badge (EN)
                  </label>
                  <input
                    value={badgeEn}
                    onChange={(e) => setBadgeEn(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Badge (ಕನ್ನಡ)
                  </label>
                  <input
                    value={badgeKn}
                    onChange={(e) => setBadgeKn(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    CTA Label (EN)
                  </label>
                  <input
                    value={ctaLabelEn}
                    onChange={(e) => setCtaLabelEn(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    CTA Label (ಕನ್ನಡ)
                  </label>
                  <input
                    value={ctaLabelKn}
                    onChange={(e) => setCtaLabelKn(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Offer Type
                  </label>
                  <BrandedSelectField
                    value={offerType}
                    title="Offer Type"
                    aria-label="Offer Type"
                    onChange={(val) => setOfferType(val as OfferType)}
                    options={(audience === 'store_owner' ? SO_OFFER_TYPES : CUSTOMER_OFFER_TYPES).map(
                      (t) => ({ value: t.id, label: t.label })
                    )}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Coupon Code (Optional)
                  </label>
                  <input
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="NEW50"
                    className="font-code-id min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base uppercase sm:text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Discount Type
                  </label>
                  <BrandedSelectField
                    value={discountType}
                    title="Discount Type"
                    aria-label="Discount Type"
                    onChange={(val) =>
                      setDiscountType(val as 'flat' | 'percent' | 'free_delivery')
                    }
                    options={[
                      { value: 'flat', label: 'Flat ₹ Off' },
                      { value: 'percent', label: 'Percentage % Off' },
                      { value: 'free_delivery', label: 'Free Delivery' },
                    ]}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Discount Value
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-base sm:text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    CTA Destination Type
                  </label>
                  <BrandedSelectField
                    value={ctaDestinationType}
                    title="CTA Destination Type"
                    aria-label="CTA Destination Type"
                    onChange={(val) => setCtaDestinationType(val as CtaDestinationType)}
                    options={[
                      { value: 'route', label: 'App Route' },
                      { value: 'category', label: 'Category Filter' },
                      { value: 'store', label: 'Store Page' },
                      { value: 'search', label: 'Search Query' },
                      { value: 'signup', label: 'Sign Up / Login' },
                      { value: 'external', label: 'External URL' },
                    ]}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    CTA Destination Value
                  </label>
                  <input
                    value={ctaDestinationValue}
                    onChange={(e) => setCtaDestinationValue(e.target.value)}
                    placeholder="/ or /vendor or rice"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Theme Color
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {THEME_PRESETS.map((t) => (
                      <button
                        key={t.hex}
                        type="button"
                        onClick={() => setThemeColor(t.hex)}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                          themeColor === t.hex
                            ? 'border-[#1E3A8A] dark:border-blue-400 ring-2 ring-[#F59E0B]'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <span
                          className="h-3.5 w-3.5 rounded-full"
                          style={{ backgroundColor: t.hex }}
                        />
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Terms &amp; Conditions (Optional)
                  </label>
                  <input
                    value={termsEn}
                    onChange={(e) => setTermsEn(e.target.value)}
                    placeholder="Valid on orders above ₹250 in Shiggaon."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">3. Creative &amp; Media</h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Media Type
                  </label>
                  <BrandedSelectField
                    value={mediaType}
                    title="Media Type"
                    aria-label="Media Type"
                    onChange={(val) => setMediaType(val as 'image' | 'gif' | 'video_url')}
                    options={[
                      { value: 'image', label: 'Cloudinary WebP / Image' },
                      { value: 'gif', label: 'Lightweight GIF' },
                      { value: 'video_url', label: 'External Video URL' },
                    ]}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Aspect Ratio
                  </label>
                  <BrandedSelectField
                    value={aspectRatio}
                    title="Aspect Ratio"
                    aria-label="Aspect Ratio"
                    onChange={(val) =>
                      setAspectRatio(val as '16:9' | '21:9' | '4:3' | '16:7')
                    }
                    options={[
                      { value: '16:9', label: '16:9 (Standard Card)' },
                      { value: '16:7', label: '16:7 (Wide Banner)' },
                      { value: '21:9', label: '21:9 (Slim Strip)' },
                      { value: '4:3', label: '4:3 (Square Accent)' },
                    ]}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wizard-media-url"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Creative URL (Cloudinary WebP / GIF)
                  </label>
                  <input
                    id="wizard-media-url"
                    value={mediaUrl}
                    onChange={(e) => {
                      setMediaUrl(e.target.value);
                      setImageLoadFailed(false);
                    }}
                    placeholder="https://res.cloudinary.com/... (optional)"
                    className={`w-full rounded-xl border px-3 py-2 text-xs ${
                      hasFieldError('mediaUrl')
                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/45'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {hasFieldError('mediaUrl') && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">
                      Creative URL must start with https:// or /.
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wizard-alt-text"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Alt Text (Mandatory) *
                  </label>
                  <input
                    id="wizard-alt-text"
                    value={altText}
                    onChange={(e) => setAltText(e.target.value)}
                    placeholder="Flat ₹50 off on your first order in Shiggaon"
                    className={`w-full rounded-xl border px-3 py-2 text-xs ${
                      hasFieldError('altText')
                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/45'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {hasFieldError('altText') && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">
                      Alt text is mandatory for accessibility.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">4. Targeting &amp; Eligibility</h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    User Segment
                  </label>
                  <BrandedSelectField
                    disabled={isContentOnly}
                    value={userSegment}
                    title="User Segment"
                    aria-label="User Segment"
                    onChange={(val) => setUserSegment(val as 'all' | 'new' | 'existing')}
                    options={[
                      { value: 'all', label: 'All Users (incl. Guests)' },
                      { value: 'new', label: 'New Users Only' },
                      { value: 'existing', label: 'Existing Users' },
                    ]}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wizard-pincodes"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Pincodes (comma-separated)
                  </label>
                  <input
                    id="wizard-pincodes"
                    disabled={isContentOnly}
                    value={pincodesRaw}
                    onChange={(e) => setPincodesRaw(e.target.value)}
                    placeholder="581205"
                    className={`w-full rounded-xl border px-3 py-2 text-xs disabled:opacity-50 ${
                      hasFieldError('pincodes')
                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/45'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {hasFieldError('pincodes') && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">
                      Enter at least one delivery pincode (e.g. 581205).
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Min Order Value (₹)
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="number"
                    min={0}
                    value={minOrderValue}
                    onChange={(e) => setMinOrderValue(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Max Total Redemptions
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="number"
                    min={0}
                    value={maxRedemptions}
                    onChange={(e) => setMaxRedemptions(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Per-User Usage Limit
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="number"
                    min={1}
                    value={perUserLimit}
                    onChange={(e) => setPerUserLimit(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Daily Impression Cap / User
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="number"
                    min={0}
                    value={dailyImpressionCap}
                    onChange={(e) => setDailyImpressionCap(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  disabled={isContentOnly}
                  checked={newUserOnly}
                  onChange={(e) => setNewUserOnly(e.target.checked)}
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                Enforce New-User-Only coupon eligibility at checkout
              </label>

              {audience !== 'customer' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Store Owner Status Filter
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(['unverified', 'verified', 'new', 'inactive', 'paid'] as StoreOwnerStatusTarget[]).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={isContentOnly}
                          onClick={() => toggleSoStatus(st)}
                          className={`rounded-full px-3 py-1 text-xs font-bold capitalize ${
                            soStatuses.includes(st)
                              ? 'bg-[#1E3A8A] text-white'
                              : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 5 */}
          {step === 5 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                5. Schedule &amp; Priority (Asia/Kolkata)
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Start Date &amp; Time *
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="datetime-local"
                    value={startAt}
                    onChange={(e) => setStartAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wizard-end-at"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    End Date &amp; Time *
                  </label>
                  <input
                    id="wizard-end-at"
                    disabled={isContentOnly}
                    type="datetime-local"
                    value={endAt}
                    onChange={(e) => setEndAt(e.target.value)}
                    className={`w-full rounded-xl border px-3 py-2 text-xs disabled:opacity-50 ${
                      hasFieldError('endAt')
                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/45'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {hasFieldError('endAt') && (
                    <p className="mt-1 text-xs font-semibold text-rose-600">
                      End date must be after start date.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Priority (Higher appears first)
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="number"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Display Order (Tie-breaker)
                  </label>
                  <input
                    disabled={isContentOnly}
                    type="number"
                    min={1}
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs disabled:opacity-50"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  disabled={isContentOnly}
                  checked={isFallback}
                  onChange={(e) => setIsFallback(e.target.checked)}
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                Use as Fallback Card when no live offers are active
              </label>
            </div>
          )}

          {/* STEP 6 */}
          {step === 6 && (
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">6. Review &amp; Publish</h3>

              {warnings.length > 0 ? (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-bold">Please resolve before submitting:</p>
                  <ul className="mt-1 list-disc pl-4">
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                  All validations passed. Ready to submit or publish.
                </div>
              )}

              {overlapWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/55 p-3 text-xs text-amber-950 dark:text-amber-200">
                  <p className="flex items-center gap-1.5 font-extrabold">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
                    Guardrail Advisory (Non-blocking):
                  </p>
                  <ul className="mt-1 list-disc pl-4 text-xs">
                    {overlapWarnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Audience:</span>{' '}
                  <span className="font-bold capitalize text-slate-900 dark:text-slate-100">
                    {audience.replace('_', ' ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Priority:</span>{' '}
                  <span className="font-bold text-slate-900 dark:text-slate-100">{priority}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Coupon:</span>{' '}
                  <span className="font-code-id font-bold text-slate-900 dark:text-slate-100">{couponCode || 'None'}</span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Pincodes:</span>{' '}
                  <span className="font-bold text-slate-900 dark:text-slate-100">{pincodesRaw || '581205'}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Actions: Back · Save Draft · Next / Publish */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={step === 1 || saving}
            onClick={() => {
              setSubmitError(null);
              setStep((s) => Math.max(1, s - 1));
              bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSubmit('draft', false)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>{saving ? 'Saving...' : 'Save Draft'}</span>
            </button>

            {step < 6 ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-[#1E3A8A]/95"
              >
                <span>Next: {STEPS[step].label}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {perms.canSubmitForApproval && (
                  <button
                    type="button"
                    disabled={saving || warnings.length > 0}
                    onClick={() => handleSubmit('pending_approval', true)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-bold text-amber-900 dark:text-amber-200 disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{saving ? 'Saving...' : 'Submit'}</span>
                  </button>
                )}
                {perms.canApproveAndPublish && (
                  <button
                    type="button"
                    disabled={saving || warnings.length > 0}
                    onClick={() => handleSubmit('live', true)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-600 disabled:opacity-40"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{saving ? 'Publishing...' : 'Approve & Publish'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Unsaved Changes Confirmation Dialog (Top-right X / Step-1 exit) */}
      {showUnsavedModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsaved-wizard-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl">
            <h3 id="unsaved-wizard-title" className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
              Unsaved campaign changes
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Save your progress as a draft (stays hidden from customers) or discard changes before closing.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowUnsavedModal(false)}
                className="min-h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setShowUnsavedModal(false);
                  onClose();
                }}
                className="min-h-11 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmit('draft', true)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 text-xs font-extrabold text-white hover:bg-[#14295F] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save Draft'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
