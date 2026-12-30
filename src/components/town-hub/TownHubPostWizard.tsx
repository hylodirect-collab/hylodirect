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
  ChevronDown,
  Home,
  ImagePlus,
  Loader2,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { StatusPill, type StatusTone } from '@/components/common/BrandUI';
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

type AccordionSectionId = 'core' | 'location' | 'media';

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

const INPUT_CLS =
  'min-h-[44px] w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/20';

const TEXTAREA_CLS =
  'w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm leading-[1.55] text-ink placeholder:text-muted focus:border-sf-accent focus:outline-none focus:ring-2 focus:ring-sf-accent/20';

const LABEL_CLS = 'block text-xs font-semibold leading-[1.45] text-ink-secondary';

interface AccordionSectionProps {
  id: AccordionSectionId;
  title: string;
  pillLabel: string;
  pillTone: StatusTone;
  open: boolean;
  onToggle: (id: AccordionSectionId) => void;
  children: React.ReactNode;
}

function ComposerSection({
  id,
  title,
  pillLabel,
  pillTone,
  open,
  onToggle,
  children,
}: AccordionSectionProps) {
  const panelId = `town-composer-panel-${id}`;
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => onToggle(id)}
        className="flex min-h-[54px] w-full items-center justify-between gap-2.5 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-surface-subtle/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sf-accent"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate text-sm font-bold leading-[1.35] text-ink">
            {title}
          </span>
          <StatusPill tone={pillTone} className="shrink-0 whitespace-nowrap tabular-nums">
            {pillLabel}
          </StatusPill>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div id={panelId} className="space-y-3 border-t border-line px-3.5 py-3.5">
          {children}
        </div>
      )}
    </section>
  );
}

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

  const [openSections, setOpenSections] = useState<Record<AccordionSectionId, boolean>>({
    core: true,
    location: false,
    media: false,
  });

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

  const toggleSection = (id: AccordionSectionId) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
    setErrorMsg(null);
    setCreatedInfo(null);
    onClose();
  };

  const isDealBlocked =
    postType === 'flash_deal' && eligibility.loaded && !eligibility.canPostFlashDeal;

  const requiresPhone =
    postType === 'rent' ||
    postType === 'job' ||
    postType === 'buy_sell' ||
    postType === 'alert';

  const showWhatsappField = requiresPhone;

  // Section completion statuses (CR-58 / CR-63)
  const coreComplete = (() => {
    if (postType === 'rent') {
      const rentNum = Number(rentAmount);
      return title.trim().length >= 3 && Number.isFinite(rentNum) && rentNum >= 500;
    }
    if (postType === 'buy_sell') {
      const priceNum = Number(priceAmount);
      return title.trim().length >= 3 && Number.isFinite(priceNum) && priceNum >= 1;
    }
    if (postType === 'event') {
      return title.trim().length >= 3 && organizerName.trim().length >= 2;
    }
    if (postType === 'alert') {
      return title.trim().length >= 3 && description.trim().length >= 5;
    }
    if (postType === 'job') {
      const minNum = salaryMin.trim() ? Number(salaryMin) : undefined;
      const maxNum = salaryMax.trim() ? Number(salaryMax) : undefined;
      return (
        roleTitle.trim().length >= 2 &&
        businessName.trim().length >= 2 &&
        (minNum === undefined || (Number.isFinite(minNum) && minNum >= 0)) &&
        (maxNum === undefined || (Number.isFinite(maxNum) && maxNum >= 0)) &&
        (minNum === undefined || maxNum === undefined || maxNum >= minNum)
      );
    }
    const priceNum = Number(priceAmount);
    const qtyNum = Number(quantityCap);
    const mrpNum = mrpAmount.trim() ? Number(mrpAmount) : undefined;
    return (
      title.trim().length >= 3 &&
      Number.isFinite(priceNum) &&
      priceNum >= 1 &&
      Number.isFinite(qtyNum) &&
      qtyNum >= 1 &&
      (mrpNum === undefined || (Number.isFinite(mrpNum) && mrpNum >= priceNum))
    );
  })();

  const locationComplete = (() => {
    if (postType === 'event') {
      return Number.isFinite(Date.parse(eventDateTime)) && venue.trim().length >= 2 && area.trim().length >= 2;
    }
    if (postType === 'job') {
      return timings.trim().length >= 2 && area.trim().length >= 2;
    }
    if (postType === 'flash_deal') {
      return true;
    }
    return area.trim().length >= 2;
  })();

  const phoneValid = Boolean(normalizeIndianPhoneDigits(contactPhone));
  const mediaPillLabel =
    images.length > 0
      ? t('wizardPhotoCount', { count: images.length })
      : requiresPhone
        ? phoneValid
          ? t('wizardStatusComplete')
          : t('wizardStatusRequired')
        : t('wizardStatusOptional');
  const mediaPillTone: StatusTone =
    images.length > 0
      ? 'success'
      : requiresPhone
        ? phoneValid
          ? 'success'
          : 'accent'
        : 'neutral';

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

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isDealBlocked || submitting || uploading) return;
    setErrorMsg(null);

    // Auto-expand the first collapsed section with a validation error
    if (!coreComplete) {
      setOpenSections((prev) => ({ ...prev, core: true }));
      setErrorMsg(t('wizardErrorGeneric'));
      return;
    }
    if (!locationComplete) {
      setOpenSections((prev) => ({ ...prev, location: true }));
      setErrorMsg(t('wizardErrorGeneric'));
      return;
    }
    if (requiresPhone && !phoneValid) {
      setOpenSections((prev) => ({ ...prev, media: true }));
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

  const currentPlanKey = eligibility.planKey ?? 'starter';

  const typeOptions: Array<{
    id: TownHubPostType;
    icon: typeof Home;
    label: string;
  }> = [
    { id: 'rent', icon: Home, label: t('tabRentals') },
    { id: 'flash_deal', icon: Tag, label: t('tabDealsShort') },
    { id: 'job', icon: Briefcase, label: t('tabJobs') },
    { id: 'buy_sell', icon: ShoppingBag, label: t('tabBuySell') },
    { id: 'event', icon: Calendar, label: t('tabEvents') },
    { id: 'alert', icon: AlertTriangle, label: t('tabAlerts') },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('wizardTitle')}
      data-surface="town"
      className="fixed inset-0 z-[75] flex flex-col bg-canvas text-ink"
    >
      {/* Slim Top Header */}
      <div className="shrink-0 border-b border-line bg-surface px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={t('wizardClose')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink transition duration-150 hover:bg-surface-subtle active:scale-[0.97]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold leading-[1.35] text-ink">
              {t('wizardTitle')}
            </h2>
            <p className="truncate text-xs leading-[1.4] text-muted">
              {townName}
            </p>
          </div>
        </div>
      </div>

      {/* Scrollable Collapsible Accordion Body */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] px-3.5 py-4 sm:px-4">
        <div className="mx-auto w-full max-w-lg space-y-3">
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
              <h2 className="text-xl font-bold leading-[1.4] text-ink">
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
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold leading-[1.5] text-white transition hover:bg-brand-hover active:scale-[0.98]"
                >
                  {t('backToHub')}
                </button>
              ) : (
                <Link
                  href={`/${locale}/town-hub/${createdInfo.type}/${createdInfo.id}`}
                  onClick={resetAndClose}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold leading-[1.5] text-white transition hover:bg-brand-hover active:scale-[0.98]"
                >
                  {t('wizardViewListing')}
                </Link>
              )}
            </div>
          ) : (
            <form id="town-hub-composer-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              {/* Compact 6-Type Selector Grid */}
              <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-line bg-surface p-1.5 sm:grid-cols-6">
                {typeOptions.map((opt) => {
                  const active = postType === opt.id;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setPostType(opt.id);
                        setImages([]);
                        setErrorMsg(null);
                      }}
                      className={`hd-press-surface flex min-h-[50px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition-colors duration-150 ${
                        active
                          ? 'bg-sf-cta text-white shadow-xs'
                          : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
                      <span className="w-full truncate text-xs font-semibold leading-[1.25]">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {isDealBlocked && (
                <div className="space-y-2.5 rounded-2xl border border-accent/40 bg-accent-surface p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Store className="h-4 w-4 text-accent-ink" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-xs font-bold leading-[1.4] text-accent-ink">
                      {t('wizardUpgradeTitle')}
                    </span>
                    {eligibility.planKey && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-medium leading-[1.35] ${
                          PLAN_BADGE_STYLES[currentPlanKey] ?? PLAN_BADGE_STYLES.starter
                        }`}
                      >
                        {t('wizardPlanLabel', {
                          plan: PLAN_LABELS[locale][currentPlanKey],
                        })}
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-[1.55] text-accent-ink">
                    {eligibility.hasStore ? t('wizardUpgradeDesc') : t('wizardStoreOnlyDesc')}
                  </p>
                  {eligibility.hasStore && (
                    <Link
                      href={`/${locale}/vendor/dashboard`}
                      onClick={resetAndClose}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-brand px-4 text-xs font-semibold text-white transition hover:bg-brand-hover"
                    >
                      {t('wizardUpgradeCta')}
                    </Link>
                  )}
                </div>
              )}

              {/* Section 1: Core Details (open by default) */}
              <ComposerSection
                id="core"
                title={t('wizardSecCore')}
                pillLabel={coreComplete ? t('wizardStatusComplete') : t('wizardStatusRequired')}
                pillTone={coreComplete ? 'success' : 'accent'}
                open={openSections.core}
                onToggle={toggleSection}
              >
                {postType === 'rent' && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {VALID_RENT_CATEGORIES.map((cat) => {
                        const active = rentCategory === cat;
                        return (
                          <button
                            key={cat}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setRentCategory(cat)}
                            className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold transition ${
                              active
                                ? 'border-sf-cta bg-sf-cta text-white'
                                : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            {t(`categories.${cat}`)}
                          </button>
                        );
                      })}
                    </div>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardTitleLabel')}</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardTitlePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardDescLabel')}</span>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={1000}
                        placeholder={t('wizardDescPlaceholder')}
                        className={TEXTAREA_CLS}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardRentLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={500}
                          value={rentAmount}
                          onChange={(e) => setRentAmount(e.target.value)}
                          className={`${INPUT_CLS} font-semibold tabular-nums`}
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardDepositLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={depositAmount}
                          onChange={(e) => setDepositAmount(e.target.value)}
                          className={`${INPUT_CLS} font-semibold tabular-nums`}
                        />
                      </label>
                    </div>
                  </>
                )}

                {postType === 'flash_deal' && (
                  <>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardTitleLabel')}</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardTitlePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardPriceLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={priceAmount}
                          onChange={(e) => setPriceAmount(e.target.value)}
                          className={`${INPUT_CLS} px-2.5 font-semibold tabular-nums`}
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardMrpLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={mrpAmount}
                          onChange={(e) => setMrpAmount(e.target.value)}
                          className={`${INPUT_CLS} px-2.5 font-semibold tabular-nums`}
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardQtyLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={500}
                          value={quantityCap}
                          onChange={(e) => setQuantityCap(e.target.value)}
                          className={`${INPUT_CLS} px-2.5 font-semibold tabular-nums`}
                        />
                      </label>
                    </div>
                  </>
                )}

                {postType === 'job' && (
                  <>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardRoleLabel')}</span>
                      <input
                        type="text"
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardRolePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardBusinessLabel')}</span>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardBusinessPlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardDescLabel')}</span>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={800}
                        placeholder={t('wizardDescPlaceholder')}
                        className={TEXTAREA_CLS}
                      />
                    </label>
                    <div className="space-y-1.5">
                      <span className={LABEL_CLS}>{t('wizardSalaryPeriodLabel')}</span>
                      <div className="grid grid-cols-2 gap-2">
                        {VALID_SALARY_PERIODS.map((period) => {
                          const active = salaryPeriod === period;
                          return (
                            <button
                              key={period}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setSalaryPeriod(period)}
                              className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition ${
                                active
                                  ? 'border-sf-cta bg-sf-cta text-white'
                                  : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                              }`}
                            >
                              {period === 'monthly' ? t('wizardMonthlyLabel') : t('wizardDailyLabel')}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardSalaryMinLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={salaryMin}
                          onChange={(e) => setSalaryMin(e.target.value)}
                          className={`${INPUT_CLS} font-semibold tabular-nums`}
                        />
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardSalaryMaxLabel')}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={salaryMax}
                          onChange={(e) => setSalaryMax(e.target.value)}
                          className={`${INPUT_CLS} font-semibold tabular-nums`}
                        />
                      </label>
                    </div>
                  </>
                )}

                {postType === 'buy_sell' && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardCategoryLabel')}</span>
                        <select
                          value={buySellCategory}
                          onChange={(e) => setBuySellCategory(e.target.value as BuySellCategory)}
                          className={INPUT_CLS}
                        >
                          {VALID_BUY_SELL_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {t(`buySellCategories.${c}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block min-w-0 space-y-1">
                        <span className={LABEL_CLS}>{t('wizardConditionLabel')}</span>
                        <select
                          value={itemCondition}
                          onChange={(e) => setItemCondition(e.target.value as ItemCondition)}
                          className={INPUT_CLS}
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
                      <span className={LABEL_CLS}>{t('wizardTitleLabel')}</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardBuySellTitlePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardSellPriceLabel')}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={priceAmount}
                        onChange={(e) => setPriceAmount(e.target.value)}
                        className={`${INPUT_CLS} font-semibold tabular-nums`}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardDescLabel')}</span>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={1000}
                        placeholder={t('wizardDescPlaceholder')}
                        className={TEXTAREA_CLS}
                      />
                    </label>
                  </>
                )}

                {postType === 'event' && (
                  <>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardTitleLabel')}</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardEventTitlePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardOrganizerLabel')}</span>
                      <input
                        type="text"
                        value={organizerName}
                        onChange={(e) => setOrganizerName(e.target.value)}
                        maxLength={100}
                        placeholder={t('wizardOrganizerPlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardDescLabel')}</span>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={1000}
                        placeholder={t('wizardDescPlaceholder')}
                        className={TEXTAREA_CLS}
                      />
                    </label>
                  </>
                )}

                {postType === 'alert' && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {VALID_ALERT_TAGS.map((tag) => {
                        const active = alertTag === tag;
                        return (
                          <button
                            key={tag}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setAlertTag(tag)}
                            className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold transition ${
                              active
                                ? tag === 'Blood Donor'
                                  ? 'border-danger bg-danger text-white'
                                  : 'border-sf-cta bg-sf-cta text-white'
                                : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
                            }`}
                          >
                            {t(`alertTags.${tag}`)}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs leading-[1.5] text-muted">
                      {t('wizardAlertReviewNotice')}
                    </p>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardTitleLabel')}</span>
                      <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardAlertTitlePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardDescLabel')}</span>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={800}
                        placeholder={t('wizardDescPlaceholder')}
                        className={TEXTAREA_CLS}
                      />
                    </label>
                  </>
                )}
              </ComposerSection>

              {/* Section 2: Location & Timing (collapsed by default) */}
              <ComposerSection
                id="location"
                title={t('wizardSecLocation')}
                pillLabel={
                  postType === 'flash_deal'
                    ? t('wizardStatusOptional')
                    : locationComplete
                      ? t('wizardStatusComplete')
                      : t('wizardStatusRequired')
                }
                pillTone={
                  postType === 'flash_deal'
                    ? 'neutral'
                    : locationComplete
                      ? 'success'
                      : 'accent'
                }
                open={openSections.location}
                onToggle={toggleSection}
              >
                {postType === 'event' && (
                  <>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardEventDateLabel')}</span>
                      <input
                        type="datetime-local"
                        value={eventDateTime}
                        onChange={(e) => setEventDateTime(e.target.value)}
                        className={`${INPUT_CLS} tabular-nums`}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardVenueLabel')}</span>
                      <input
                        type="text"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        maxLength={120}
                        placeholder={t('wizardVenuePlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                  </>
                )}

                {postType === 'job' && (
                  <>
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardTimingsLabel')}</span>
                      <input
                        type="text"
                        value={timings}
                        onChange={(e) => setTimings(e.target.value)}
                        maxLength={80}
                        placeholder={t('wizardTimingsPlaceholder')}
                        className={INPUT_CLS}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsUrgentHiring((v) => !v)}
                      aria-pressed={isUrgentHiring}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 py-2 text-left transition ${
                        isUrgentHiring
                          ? 'border-accent bg-accent-surface text-accent-ink'
                          : 'border-line bg-surface text-ink hover:bg-surface-subtle'
                      }`}
                    >
                      <span className="text-xs font-semibold leading-[1.4]">
                        {t('wizardUrgentLabel')}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          isUrgentHiring
                            ? 'border-accent bg-accent text-ink'
                            : 'border-line-strong bg-surface'
                        }`}
                      >
                        {isUrgentHiring && <Check className="h-3 w-3" strokeWidth={2.5} />}
                      </span>
                    </button>
                  </>
                )}

                <label className="block space-y-1">
                  <span className={LABEL_CLS}>{t('wizardAreaLabel')}</span>
                  <input
                    type="text"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    maxLength={100}
                    placeholder={t('wizardAreaPlaceholder')}
                    className={INPUT_CLS}
                  />
                </label>
              </ComposerSection>

              {/* Section 3: Media & Contact (collapsed by default) */}
              <ComposerSection
                id="media"
                title={t('wizardSecMedia')}
                pillLabel={mediaPillLabel}
                pillTone={mediaPillTone}
                open={openSections.media}
                onToggle={toggleSection}
              >
                {postType !== 'flash_deal' && (
                  <div className="space-y-3">
                    <label className="block space-y-1">
                      <span className={LABEL_CLS}>{t('wizardPhoneLabel')}</span>
                      <input
                        type="tel"
                        inputMode="tel"
                        maxLength={13}
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className={`${INPUT_CLS} font-semibold tabular-nums`}
                      />
                    </label>
                    {showWhatsappField && (
                      <label className="block space-y-1">
                        <span className={LABEL_CLS}>{t('wizardWhatsappLabel')}</span>
                        <input
                          type="tel"
                          inputMode="tel"
                          maxLength={13}
                          value={whatsappNumber}
                          onChange={(e) => setWhatsappNumber(e.target.value)}
                          className={`${INPUT_CLS} font-semibold tabular-nums`}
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
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-surface px-4 text-xs font-semibold text-ink transition hover:bg-surface-subtle disabled:opacity-50"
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
              </ComposerSection>

              {errorMsg && (
                <div role="alert" className="rounded-xl border border-danger/30 bg-danger-surface px-3.5 py-2.5">
                  <StatusPill tone="danger" className="border-0 bg-transparent px-0 leading-[1.5]">
                    {errorMsg}
                  </StatusPill>
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      {/* Sticky Safe-Area Submit Bar */}
      {!createdInfo && (
        <div className="shrink-0 border-t border-line bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-lg">
            <button
              type="submit"
              form="town-hub-composer-form"
              disabled={submitting || uploading || isDealBlocked}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-brand px-5 text-sm font-semibold leading-[1.5] text-white transition hover:bg-brand-hover active:scale-[0.98] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />}
              <span>{submitting ? t('wizardPublishing') : t('wizardPublish')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
