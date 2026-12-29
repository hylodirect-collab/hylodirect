'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  Home,
  ImagePlus,
  Loader2,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { StatusPill } from '@/components/common/BrandUI';
import { apiFetch } from '@/lib/api/client';
import { PLAN_BADGE_STYLES } from '@/lib/design-config';
import {
  uploadTownHubPhoto,
  type TownHubUploadFolder,
} from '@/lib/town-hub/compress-image';
import {
  TOWN_HUB_MAX_ALERT_IMAGES,
  TOWN_HUB_MAX_BUY_SELL_IMAGES,
  TOWN_HUB_MAX_EVENT_IMAGES,
  TOWN_HUB_MAX_FLASH_DEAL_IMAGES,
  TOWN_HUB_MAX_JOB_IMAGES,
  TOWN_HUB_MAX_RENT_IMAGES,
  type AlertTag,
  type BuySellCategory,
  type CanonicalPlanKey,
  type ItemCondition,
  type RentCategory,
  type SalaryPeriod,
  type TownListingImage,
} from '@/lib/town-hub/types';
import {
  normalizeIndianPhoneDigits,
  VALID_ALERT_TAGS,
  VALID_BUY_SELL_CATEGORIES,
  VALID_ITEM_CONDITIONS,
  VALID_RENT_CATEGORIES,
  VALID_SALARY_PERIODS,
} from '@/lib/town-hub/validation';

export type TownHubPostType =
  | 'rent'
  | 'flash_deal'
  | 'job'
  | 'buy_sell'
  | 'event'
  | 'alert';

interface EligibilityState {
  loaded: boolean;
  hasStore: boolean;
  storeName: string | null;
  storeArea: string | null;
  planKey: CanonicalPlanKey | null;
  canPostFlashDeal: boolean;
}

export interface TownHubPostWizardProps {
  open: boolean;
  locale: 'en' | 'kn';
  townId: string;
  townName: string;
  initialMode?: TownHubPostType | null;
  onClose: () => void;
  onCreated: (created: { id: string; type: TownHubPostType; requiresApproval?: boolean }) => void;
}

const PLAN_LABELS: Record<'en' | 'kn', Record<CanonicalPlanKey, string>> = {
  en: { starter: 'Starter', growth: 'Growth', power: 'Power' },
  kn: { starter: 'ಸ್ಟಾರ್ಟರ್', growth: 'ಗ್ರೋತ್', power: 'ಪವರ್' },
};

export function TownHubPostWizard(props: TownHubPostWizardProps) {
  if (!props.open) return null;
  return (
    <TownHubPostWizardInner
      key={`${props.townId}-${props.initialMode ?? 'default'}`}
      {...props}
    />
  );
}

function TownHubPostWizardInner({
  open,
  locale,
  townId,
  townName,
  initialMode = null,
  onClose,
  onCreated,
}: TownHubPostWizardProps) {
  const t = useTranslations('townHub');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState(1);
  const [postType, setPostType] = useState<TownHubPostType>(initialMode || 'rent');
  const [rentCategory, setRentCategory] = useState<RentCategory>('Home');
  const [buySellCategory, setBuySellCategory] = useState<BuySellCategory>('Bike');
  const [itemCondition, setItemCondition] = useState<ItemCondition>('Good');
  const [alertTag, setAlertTag] = useState<AlertTag>('Lost');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [salaryMin, setSalaryMin] = useState('');
  const [salaryMax, setSalaryMax] = useState('');
  const [salaryPeriod, setSalaryPeriod] = useState<SalaryPeriod>('monthly');
  const [timings, setTimings] = useState('');
  const [isUrgentHiring, setIsUrgentHiring] = useState(false);
  const [rentAmount, setRentAmount] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [priceAmount, setPriceAmount] = useState('');
  const [mrpAmount, setMrpAmount] = useState('');
  const [quantityCap, setQuantityCap] = useState('10');
  const [eventDateTime, setEventDateTime] = useState('');
  const [venue, setVenue] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [area, setArea] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [images, setImages] = useState<TownListingImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdInfo, setCreatedInfo] = useState<{
    id: string;
    type: TownHubPostType;
    requiresApproval?: boolean;
  } | null>(null);

  const [eligibility, setEligibility] = useState<EligibilityState>({
    loaded: false,
    hasStore: false,
    storeName: null,
    storeArea: null,
    planKey: null,
    canPostFlashDeal: false,
  });

  useEffect(() => {
    if (!open) return;
    let active = true;
    void apiFetch('/api/v1/town-hub/eligibility', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            hasStore?: boolean;
            storeName?: string | null;
            storeArea?: string | null;
            planKey?: CanonicalPlanKey | null;
            canPostFlashDeal?: boolean;
          } | null
        ) => {
          if (!active) return;
          setEligibility({
            loaded: true,
            hasStore: Boolean(data?.hasStore),
            storeName: data?.storeName ?? null,
            storeArea: data?.storeArea ?? null,
            planKey: data?.planKey ?? null,
            canPostFlashDeal: Boolean(data?.canPostFlashDeal),
          });
          if (data?.storeArea && !area) {
            setArea(data.storeArea);
          }
        }
      )
      .catch(() => {
        if (active) {
          setEligibility((prev) => ({ ...prev, loaded: true }));
        }
      });
    return () => {
      active = false;
    };
  }, [open, area]);

  const totalSteps = postType === 'rent' ? 5 : 4;
  const maxImages =
    postType === 'rent'
      ? TOWN_HUB_MAX_RENT_IMAGES
      : postType === 'buy_sell'
        ? TOWN_HUB_MAX_BUY_SELL_IMAGES
        : postType === 'job'
          ? TOWN_HUB_MAX_JOB_IMAGES
          : postType === 'event'
            ? TOWN_HUB_MAX_EVENT_IMAGES
            : postType === 'alert'
              ? TOWN_HUB_MAX_ALERT_IMAGES
              : TOWN_HUB_MAX_FLASH_DEAL_IMAGES;

  const uploadFolder: TownHubUploadFolder =
    postType === 'rent'
      ? 'hylodirect/town-hub/rent'
      : postType === 'job'
        ? 'hylodirect/town-hub/jobs'
        : postType === 'buy_sell'
          ? 'hylodirect/town-hub/buy-sell'
          : postType === 'event'
            ? 'hylodirect/town-hub/events'
            : postType === 'alert'
              ? 'hylodirect/town-hub/alerts'
              : 'hylodirect/town-hub/flash-deals';

  const resetAndClose = () => {
    setStep(1);
    setErrorMsg(null);
    setCreatedInfo(null);
    onClose();
  };

  const handleBack = () => {
    setErrorMsg(null);
    if (createdInfo || step <= 1) {
      resetAndClose();
      return;
    }
    setStep((s) => s - 1);
  };

  const isDealBlocked =
    postType === 'flash_deal' && eligibility.loaded && !eligibility.canPostFlashDeal;

  const handlePhotoPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remaining = maxImages - images.length;
    if (remaining <= 0) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const batch = Array.from(files).slice(0, remaining);
      const uploaded: TownListingImage[] = [];
      for (const file of batch) {
        const result = await uploadTownHubPhoto(
          file,
          uploadFolder,
          (postType === 'job' ? roleTitle : title) || postType
        );
        uploaded.push(result);
      }
      setImages((prev) => [...prev, ...uploaded].slice(0, maxImages));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('wizardErrorGeneric'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleContinue = () => {
    setErrorMsg(null);
    if (step === 1) {
      if (isDealBlocked) return;
      setStep(2);
      return;
    }

    if (postType === 'rent') {
      if (step === 2) return setStep(3);
      if (step === 3) {
        if (title.trim().length < 3) return setErrorMsg(t('wizardErrorGeneric'));
        return setStep(4);
      }
      if (step === 4) {
        const rentNum = Number(rentAmount);
        if (!Number.isFinite(rentNum) || rentNum < 500 || area.trim().length < 2) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(5);
      }
    } else if (postType === 'buy_sell') {
      if (step === 2) {
        if (title.trim().length < 3) return setErrorMsg(t('wizardErrorGeneric'));
        return setStep(3);
      }
      if (step === 3) {
        const priceNum = Number(priceAmount);
        if (!Number.isFinite(priceNum) || priceNum < 1 || area.trim().length < 2) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(4);
      }
    } else if (postType === 'event') {
      if (step === 2) {
        if (title.trim().length < 3 || organizerName.trim().length < 2) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(3);
      }
      if (step === 3) {
        const eventMs = Date.parse(eventDateTime);
        if (!Number.isFinite(eventMs) || venue.trim().length < 2 || area.trim().length < 2) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(4);
      }
    } else if (postType === 'alert') {
      if (step === 2) return setStep(3);
      if (step === 3) {
        if (title.trim().length < 3 || description.trim().length < 5 || area.trim().length < 2) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(4);
      }
    } else if (postType === 'job') {
      if (step === 2) {
        if (roleTitle.trim().length < 2 || businessName.trim().length < 2) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(3);
      }
      if (step === 3) {
        const minNum = salaryMin.trim() ? Number(salaryMin) : undefined;
        const maxNum = salaryMax.trim() ? Number(salaryMax) : undefined;
        if (
          timings.trim().length < 2 ||
          area.trim().length < 2 ||
          (minNum !== undefined && (!Number.isFinite(minNum) || minNum < 0)) ||
          (maxNum !== undefined && (!Number.isFinite(maxNum) || maxNum < 0)) ||
          (minNum !== undefined && maxNum !== undefined && maxNum < minNum)
        ) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(4);
      }
    } else {
      if (step === 2) {
        if (title.trim().length < 3) return setErrorMsg(t('wizardErrorGeneric'));
        return setStep(3);
      }
      if (step === 3) {
        const priceNum = Number(priceAmount);
        const qtyNum = Number(quantityCap);
        const mrpNum = mrpAmount.trim() ? Number(mrpAmount) : undefined;
        if (
          !Number.isFinite(priceNum) ||
          priceNum < 1 ||
          !Number.isFinite(qtyNum) ||
          qtyNum < 1 ||
          (mrpNum !== undefined && (!Number.isFinite(mrpNum) || mrpNum < priceNum))
        ) {
          return setErrorMsg(t('wizardErrorGeneric'));
        }
        return setStep(4);
      }
    }

    void handleSubmit();
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    const requiresPhone =
      postType === 'rent' ||
      postType === 'job' ||
      postType === 'buy_sell' ||
      postType === 'alert';
    if (requiresPhone && !normalizeIndianPhoneDigits(contactPhone)) {
      setErrorMsg(t('wizardErrorGeneric'));
      return;
    }

    setSubmitting(true);
    try {
      let payload: Record<string, unknown>;
      if (postType === 'rent') {
        payload = {
          type: 'rent',
          townId,
          townName,
          category: rentCategory,
          title: title.trim(),
          description: description.trim(),
          rentAmount: Number(rentAmount),
          ...(depositAmount.trim() ? { depositAmount: Number(depositAmount) } : {}),
          area: area.trim(),
          contactPhone: contactPhone.trim(),
          ...(whatsappNumber.trim() ? { whatsappNumber: whatsappNumber.trim() } : {}),
          images,
        };
      } else if (postType === 'buy_sell') {
        payload = {
          type: 'buy_sell',
          townId,
          townName,
          itemCategory: buySellCategory,
          condition: itemCondition,
          title: title.trim(),
          description: description.trim(),
          priceAmount: Number(priceAmount),
          area: area.trim(),
          contactPhone: contactPhone.trim(),
          ...(whatsappNumber.trim() ? { whatsappNumber: whatsappNumber.trim() } : {}),
          images,
        };
      } else if (postType === 'event') {
        payload = {
          type: 'event',
          townId,
          townName,
          title: title.trim(),
          description: description.trim(),
          eventDateTime: new Date(eventDateTime).toISOString(),
          venue: venue.trim(),
          area: area.trim(),
          organizerName: organizerName.trim(),
          ...(contactPhone.trim() ? { contactPhone: contactPhone.trim() } : {}),
          images,
        };
      } else if (postType === 'alert') {
        payload = {
          type: 'alert',
          townId,
          townName,
          alertTag,
          title: title.trim(),
          description: description.trim(),
          area: area.trim(),
          contactPhone: contactPhone.trim(),
          ...(whatsappNumber.trim() ? { whatsappNumber: whatsappNumber.trim() } : {}),
          images,
        };
      } else if (postType === 'job') {
        payload = {
          type: 'job',
          townId,
          townName,
          roleTitle: roleTitle.trim(),
          businessName: businessName.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(salaryMin.trim() ? { salaryMin: Number(salaryMin) } : {}),
          ...(salaryMax.trim() ? { salaryMax: Number(salaryMax) } : {}),
          salaryPeriod,
          timings: timings.trim(),
          area: area.trim(),
          contactPhone: contactPhone.trim(),
          ...(whatsappNumber.trim() ? { whatsappNumber: whatsappNumber.trim() } : {}),
          isUrgentHiring,
          images,
        };
      } else {
        payload = {
          type: 'flash_deal',
          townId,
          townName,
          title: title.trim(),
          priceAmount: Number(priceAmount),
          ...(mrpAmount.trim() ? { mrpAmount: Number(mrpAmount) } : {}),
          quantityCap: Number(quantityCap),
          area: area.trim() || eligibility.storeArea || townName,
          images,
        };
      }

      const res = await apiFetch('/api/v1/town-hub/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        item?: { id: string; type: TownHubPostType };
        requiresApproval?: boolean;
        error?: string;
      };
      if (!res.ok || !json.item) {
        setErrorMsg(json.error || t('wizardErrorGeneric'));
        return;
      }
      setCreatedInfo({
        id: json.item.id,
        type: json.item.type,
        requiresApproval: Boolean(json.requiresApproval),
      });
      onCreated({
        id: json.item.id,
        type: json.item.type,
        requiresApproval: Boolean(json.requiresApproval),
      });
    } catch {
      setErrorMsg(t('wizardErrorGeneric'));
    } finally {
      setSubmitting(false);
    }
  };

  const isLastStep = step === totalSteps;
  const progressPct = Math.round((step / totalSteps) * 100);
  const currentPlanKey = eligibility.planKey ?? 'starter';

  const typeOptions: Array<{
    id: TownHubPostType;
    icon: typeof Home;
    title: string;
    desc: string;
  }> = [
    { id: 'rent', icon: Home, title: t('wizardTypeRentTitle'), desc: t('wizardTypeRentDesc') },
    { id: 'flash_deal', icon: Tag, title: t('wizardTypeDealTitle'), desc: t('wizardTypeDealDesc') },
    { id: 'job', icon: Briefcase, title: t('wizardTypeJobTitle'), desc: t('wizardTypeJobDesc') },
    { id: 'buy_sell', icon: ShoppingBag, title: t('wizardTypeBuySellTitle'), desc: t('wizardTypeBuySellDesc') },
    { id: 'event', icon: Calendar, title: t('wizardTypeEventTitle'), desc: t('wizardTypeEventDesc') },
    { id: 'alert', icon: AlertTriangle, title: t('wizardTypeAlertTitle'), desc: t('wizardTypeAlertDesc') },
  ];

  const showWhatsappField =
    postType === 'rent' ||
    postType === 'job' ||
    postType === 'buy_sell' ||
    postType === 'alert';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('wizardTitle')}
      className="fixed inset-0 z-[75] flex flex-col bg-canvas text-ink"
    >
      <div className="shrink-0 border-b border-line bg-surface px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label={step <= 1 ? t('wizardClose') : t('wizardBack')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition duration-150 ease-out hover:bg-surface-subtle active:scale-[0.98]"
          >
            {step <= 1 ? (
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-subtle">
            <div
              className="h-full rounded-full bg-brand transition-all duration-200 ease-out dark:bg-accent"
              style={{ width: `${createdInfo ? 100 : progressPct}%` }}
            />
          </div>

          <span className="shrink-0 text-xs font-semibold leading-[1.5] text-muted tabular-nums">
            {createdInfo
              ? t('wizardStepCounter', { step: totalSteps, total: totalSteps })
              : t('wizardStepCounter', { step, total: totalSteps })}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] px-4 py-6">
        <div className="mx-auto w-full max-w-lg space-y-5">
          {createdInfo ? (
            <div className="space-y-4 rounded-2xl border border-line bg-surface p-6 text-center">
              <div
                className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
                  createdInfo.requiresApproval
                    ? 'bg-accent-surface text-accent-ink'
                    : 'bg-success-surface text-success'
                }`}
              >
                {createdInfo.requiresApproval ? (
                  <AlertTriangle className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                )}
              </div>
              <h2 className="text-xl font-bold leading-[1.45] text-ink">
                {createdInfo.requiresApproval
                  ? t('wizardAlertPendingTitle')
                  : t('wizardSuccessTitle')}
              </h2>
              <p className="text-sm leading-[1.6] text-ink-secondary">
                {createdInfo.requiresApproval
                  ? t('wizardAlertPendingDesc', { town: townName })
                  : t('wizardSuccessDesc', { town: townName })}
              </p>
              {createdInfo.requiresApproval ? (
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98]"
                >
                  {t('backToHub')}
                </button>
              ) : (
                <Link
                  href={`/${locale}/town-hub/${createdInfo.type}/${createdInfo.id}`}
                  onClick={resetAndClose}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98]"
                >
                  {t('wizardViewListing')}
                </Link>
              )}
            </div>
          ) : (
            <>
              {step === 1 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardChooseTypeTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardChooseTypeHelper')}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {typeOptions.map((opt) => {
                      const active = postType === opt.id;
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPostType(opt.id);
                            setImages([]);
                            setErrorMsg(null);
                          }}
                          className={`flex min-h-[64px] w-full min-w-0 items-center gap-3 rounded-2xl border p-3.5 text-left transition duration-150 ease-out active:scale-[0.98] ${
                            active
                              ? 'border-brand bg-info-surface dark:border-info'
                              : 'border-line bg-surface hover:border-line-strong'
                          }`}
                        >
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-brand dark:text-info">
                            <Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold leading-[1.5] text-ink">
                              {opt.title}
                            </span>
                            <span className="block text-xs leading-[1.5] text-ink-secondary">
                              {opt.desc}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                              active
                                ? 'border-brand bg-brand text-white dark:border-info dark:bg-info dark:text-canvas'
                                : 'border-line-strong bg-surface'
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {isDealBlocked && (
                    <div className="space-y-3 rounded-2xl border border-accent/40 bg-accent-surface p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Store className="h-4 w-4 text-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                        <span className="text-sm font-semibold leading-[1.5] text-accent-ink">
                          {t('wizardUpgradeTitle')}
                        </span>
                        {eligibility.planKey && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs font-medium leading-[1.5] ${
                              PLAN_BADGE_STYLES[currentPlanKey] ?? PLAN_BADGE_STYLES.starter
                            }`}
                          >
                            {t('wizardPlanLabel', {
                              plan: PLAN_LABELS[locale][currentPlanKey],
                            })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-[1.6] text-accent-ink">
                        {eligibility.hasStore
                          ? t('wizardUpgradeDesc')
                          : t('wizardStoreOnlyDesc')}
                      </p>
                      {eligibility.hasStore && (
                        <Link
                          href={`/${locale}/vendor/dashboard`}
                          onClick={resetAndClose}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand px-4 text-xs font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover"
                        >
                          {t('wizardUpgradeCta')}
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              )}

              {postType === 'rent' && step === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardCategoryTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardCategoryHelper')}
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {VALID_RENT_CATEGORIES.map((cat) => {
                      const active = rentCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setRentCategory(cat)}
                          className={`flex min-h-[56px] w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition duration-150 ease-out active:scale-[0.98] ${
                            active
                              ? 'border-brand bg-info-surface dark:border-info'
                              : 'border-line bg-surface hover:border-line-strong'
                          }`}
                        >
                          <span className="text-sm font-semibold leading-[1.5] text-ink">
                            {t(`categories.${cat}`)}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                              active
                                ? 'border-brand bg-brand text-white dark:border-info dark:bg-info dark:text-canvas'
                                : 'border-line-strong bg-surface'
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {postType === 'alert' && step === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardAlertTagTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardAlertTagHelper')}
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {VALID_ALERT_TAGS.map((tag) => {
                      const active = alertTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setAlertTag(tag)}
                          className={`flex min-h-[56px] w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition duration-150 ease-out active:scale-[0.98] ${
                            active
                              ? tag === 'Blood Donor'
                                ? 'border-danger bg-danger-surface'
                                : 'border-brand bg-info-surface dark:border-info'
                              : 'border-line bg-surface hover:border-line-strong'
                          }`}
                        >
                          <span className="text-sm font-semibold leading-[1.5] text-ink">
                            {t(`alertTags.${tag}`)}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                              active
                                ? tag === 'Blood Donor'
                                  ? 'border-danger bg-danger text-white'
                                  : 'border-brand bg-brand text-white'
                                : 'border-line-strong bg-surface'
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {postType === 'buy_sell' && step === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardBuySellDetailsTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardBuySellDetailsHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardCategoryLabel')}
                        </span>
                        <select
                          value={buySellCategory}
                          onChange={(e) => setBuySellCategory(e.target.value as BuySellCategory)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                        >
                          {VALID_BUY_SELL_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {t(`buySellCategories.${c}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardConditionLabel')}
                        </span>
                        <select
                          value={itemCondition}
                          onChange={(e) => setItemCondition(e.target.value as ItemCondition)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                        >
                          {VALID_ITEM_CONDITIONS.map((c) => (
                            <option key={c} value={c}>
                              {t(`itemConditions.${c}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardTitleLabel')}
                      </span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardBuySellTitlePlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardDescLabel')}
                      </span>
                      <textarea
                        rows={4}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={1000}
                        placeholder={t('wizardDescPlaceholder')}
                        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-base leading-[1.6] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}

              {postType === 'event' && step === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardEventDetailsTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardEventDetailsHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardTitleLabel')}
                      </span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardEventTitlePlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardOrganizerLabel')}
                      </span>
                      <input
                        type="text"
                        value={organizerName}
                        onChange={(e) => setOrganizerName(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardOrganizerPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardDescLabel')}
                      </span>
                      <textarea
                        rows={4}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={1000}
                        placeholder={t('wizardDescPlaceholder')}
                        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-base leading-[1.6] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}

              {postType === 'event' && step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardEventScheduleTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardEventScheduleHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardEventDateLabel')}
                      </span>
                      <input
                        type="datetime-local"
                        value={eventDateTime}
                        onChange={(e) => setEventDateTime(e.target.value)}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink tabular-nums focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardVenueLabel')}
                      </span>
                      <input
                        type="text"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardVenuePlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardAreaLabel')}
                      </span>
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardAreaPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}

              {postType === 'buy_sell' && step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardPricingTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardPricingHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardSellPriceLabel')}
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={priceAmount}
                        onChange={(e) => setPriceAmount(e.target.value)}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold text-ink tabular-nums focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardAreaLabel')}
                      </span>
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardAreaPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}

              {postType === 'alert' && step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardDetailsTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardAlertReviewNotice')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardTitleLabel')}
                      </span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardAlertTitlePlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardDescLabel')}
                      </span>
                      <textarea
                        rows={4}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={800}
                        placeholder={t('wizardDescPlaceholder')}
                        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-base leading-[1.6] text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardAreaLabel')}
                      </span>
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardAreaPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              )}

              {postType === 'job' && step === 2 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardJobDetailsTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardJobDetailsHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardRoleLabel')}
                      </span>
                      <input
                        type="text"
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardRolePlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardBusinessLabel')}
                      </span>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardBusinessPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardDescLabel')}
                      </span>
                      <textarea
                        rows={4}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={800}
                        placeholder={t('wizardDescPlaceholder')}
                        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-base leading-[1.6] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                      />
                    </label>
                  </div>
                </div>
              )}

              {postType === 'job' && step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardJobCompTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardJobCompHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardSalaryPeriodLabel')}
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {VALID_SALARY_PERIODS.map((period) => {
                          const active = salaryPeriod === period;
                          return (
                            <button
                              key={period}
                              type="button"
                              onClick={() => setSalaryPeriod(period)}
                              className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold leading-[1.5] transition duration-150 ease-out active:scale-[0.98] ${
                                active
                                  ? 'border-brand bg-info-surface text-brand dark:border-info dark:text-info'
                                  : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                              }`}
                            >
                              {period === 'monthly'
                                ? t('wizardMonthlyLabel')
                                : t('wizardDailyLabel')}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardSalaryMinLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={salaryMin}
                          onChange={(e) => setSalaryMin(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardSalaryMaxLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={salaryMax}
                          onChange={(e) => setSalaryMax(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardTimingsLabel')}
                      </span>
                      <input
                        type="text"
                        value={timings}
                        onChange={(e) => setTimings(e.target.value)}
                        maxLength={80}
                        placeholder={t('wizardTimingsPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardAreaLabel')}
                      </span>
                      <input
                        type="text"
                        value={area}
                        onChange={(e) => setArea(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardAreaPlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => setIsUrgentHiring((v) => !v)}
                      aria-pressed={isUrgentHiring}
                      className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-4 py-2.5 text-left transition duration-150 ease-out active:scale-[0.98] ${
                        isUrgentHiring
                          ? 'border-accent bg-accent-surface text-accent-ink'
                          : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span className="text-sm font-semibold leading-[1.5]">
                        {t('wizardUrgentLabel')}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                          isUrgentHiring
                            ? 'border-accent bg-accent text-ink'
                            : 'border-line-strong bg-surface'
                        }`}
                      >
                        {isUrgentHiring && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {((postType === 'rent' && step === 3) || (postType === 'flash_deal' && step === 2)) && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardDetailsTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardDetailsHelper')}
                    </p>
                  </div>
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                        {t('wizardTitleLabel')}
                      </span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardTitlePlaceholder')}
                        className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                      />
                    </label>
                    {postType === 'rent' && (
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardDescLabel')}
                        </span>
                        <textarea
                          rows={4}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          maxLength={1000}
                          placeholder={t('wizardDescPlaceholder')}
                          className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-base leading-[1.6] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {((postType === 'rent' && step === 4) || (postType === 'flash_deal' && step === 3)) && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardPricingTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardPricingHelper')}
                    </p>
                  </div>

                  {postType === 'rent' ? (
                    <div className="space-y-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardRentLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={500}
                          value={rentAmount}
                          onChange={(e) => setRentAmount(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardDepositLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={depositAmount}
                          onChange={(e) => setDepositAmount(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardPriceLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={priceAmount}
                          onChange={(e) => setPriceAmount(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardMrpLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={mrpAmount}
                          onChange={(e) => setMrpAmount(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardQtyLabel')}
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={500}
                          value={quantityCap}
                          onChange={(e) => setQuantityCap(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                      {t('wizardAreaLabel')}
                    </span>
                    <input
                      type="text"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      maxLength={100}
                      placeholder={t('wizardAreaPlaceholder')}
                      className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base leading-[1.5] text-ink placeholder:text-muted focus:border-brand focus:outline-none dark:focus:border-accent"
                    />
                  </label>
                </div>
              )}

              {isLastStep && (
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-xl font-bold leading-[1.45] text-ink">
                      {t('wizardContactTitle')}
                    </h2>
                    <p className="text-sm leading-[1.6] text-ink-secondary">
                      {t('wizardContactHelper', { max: maxImages })}
                    </p>
                  </div>

                  {postType !== 'flash_deal' && (
                    <div className="space-y-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                          {t('wizardPhoneLabel')}
                        </span>
                        <input
                          type="tel"
                          inputMode="tel"
                          maxLength={13}
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                        />
                      </label>
                      {showWhatsappField && (
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold leading-[1.5] text-ink-secondary">
                            {t('wizardWhatsappLabel')}
                          </span>
                          <input
                            type="tel"
                            inputMode="tel"
                            maxLength={13}
                            value={whatsappNumber}
                            onChange={(e) => setWhatsappNumber(e.target.value)}
                            className="min-h-[48px] w-full rounded-xl border border-line bg-surface px-3.5 text-base font-semibold leading-[1.5] text-ink tabular-nums focus:border-brand focus:outline-none dark:focus:border-accent"
                          />
                        </label>
                      )}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple={maxImages > 1}
                      onChange={(e) => void handlePhotoPick(e.target.files)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploading || images.length >= maxImages}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface px-4 text-sm font-semibold leading-[1.5] text-ink transition duration-150 ease-out hover:bg-surface-subtle disabled:opacity-50"
                    >
                      {uploading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                          <span>{t('wizardCompressing')}</span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>
                            {t('wizardAddPhoto')} ({images.length}/{maxImages})
                          </span>
                        </>
                      )}
                    </button>

                    {images.length > 0 && (
                      <div className="grid grid-cols-3 gap-2">
                        {images.map((img, idx) => (
                          <div
                            key={`${img.src}-${idx}`}
                            className="relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-surface-subtle"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={img.src}
                              alt={img.alt}
                              className="h-full w-full object-cover"
                            />
                            <button
                              type="button"
                              aria-label={t('wizardRemovePhoto')}
                              onClick={() =>
                                setImages((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="absolute top-1 right-1 flex h-8 w-8 items-center justify-center rounded-full bg-surface/90 text-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div role="alert" className="rounded-xl border border-danger/30 bg-danger-surface px-3.5 py-2.5">
                  <StatusPill tone="danger" className="border-0 bg-transparent px-0 leading-[1.5]">
                    {errorMsg}
                  </StatusPill>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {!createdInfo && (
        <div className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-lg">
            <button
              type="button"
              disabled={submitting || uploading || isDealBlocked}
              onClick={handleContinue}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold leading-[1.5] text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />}
              <span>
                {submitting
                  ? t('wizardPublishing')
                  : isLastStep
                    ? t('wizardPublish')
                    : t('wizardContinue')}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
