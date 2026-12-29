'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import {
  BellRing,
  ChevronDown,
  ChevronRight,
  FileText,
  History,
  MapPin,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Sparkles,
  Truck,
} from 'lucide-react';
import { apiFetch } from '@/lib/api/client';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { ThemeModeSwitch } from '@/components/ui/glass-controls';
import { broadcastPublicConfigChange } from '@/components/common/PublicConfigProvider';
import { FormSkeleton } from '@/components/common/HyloSkeletons';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import {
  StickyBottomBar,
  StickyButton,
  StickyContainer,
} from '@/components/common/StickyActionSystem';
import { formatSettingsAuditLog } from '@/lib/platform/settings-audit-format';
import {
  CUSTOMER_BG_PRESETS,
  normalizeCustomerBgTheme,
  normalizeSellerBgTheme,
  SELLER_BG_PRESETS,
} from '@/lib/theme/smart-backgrounds';
import {
  DEFAULT_VERTICAL_TEMPLATE_MAP,
  DISPLAY_TEMPLATES_META,
  mergeVerticalTemplateMap,
  type StorefrontDisplayTemplate,
} from '@/lib/store/display-templates';
import { STORE_VERTICALS, type StoreVerticalId } from '@/lib/store/verticals';
import {
  DEFAULT_PRICE_COMPARE_MARKETPLACES,
  normalizePriceCompareMarketplaces,
} from '@/lib/priceCompare/marketplaces';
import { PlanFeaturesMatrixCard } from '@/components/admin/PlanFeaturesMatrixCard';
import { CitiesManager } from '@/components/admin/CitiesManager';
import { TestDataSeederBar } from '@/components/admin/TestDataSeederBar';
import {
  DEFAULT_FULFILLMENT_SETTINGS,
  DEFAULT_PHONE_OTP_SETTINGS,
} from '@/types/platform';
import type {
  CustomerBgTheme,
  FulfillmentSettings,
  PlatformSettings,
  PlatformSettingsAuditLog,
  PhoneOtpProviderReadiness,
  PhoneOtpVerificationSettings,
  SellerBgTheme,
} from '@/types/platform';

export type SettingsSectionKey =
  | 'hub'
  | 'business-rules'
  | 'towns'
  | 'verification'
  | 'fulfillment'
  | 'appearance'
  | 'notifications'
  | 'policies'
  | 'audit-log';

export const SETTINGS_SECTIONS_META: ReadonlyArray<{
  id: Exclude<SettingsSectionKey, 'hub'>;
  title: string;
  subtitle: string;
  icon: typeof Sliders;
  iconCls: string;
}> = [
  {
    id: 'business-rules',
    title: 'Business Rules, Security & Approvals',
    subtitle: '7-day auth session, min SKU rule, upload caps, fees & approval thresholds',
    icon: ShieldCheck,
    iconCls: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
  },
  {
    id: 'towns',
    title: 'Towns & Seeding',
    subtitle: 'Active service towns, pincodes & non-prod QA seed tools',
    icon: MapPin,
    iconCls: 'bg-sky-50 dark:bg-sky-950/45 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'verification',
    title: 'Verification & OTP',
    subtitle: 'Active Firebase Phone Auth status & future DLT readiness',
    icon: Smartphone,
    iconCls: 'bg-violet-50 dark:bg-violet-950/45 text-violet-800 dark:text-violet-300',
  },
  {
    id: 'fulfillment',
    title: 'Delivery & Fulfillment',
    subtitle: 'Runner delivery, store delivery, pickup, and default fees',
    icon: Truck,
    iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
  },
  {
    id: 'appearance',
    title: 'UI Appearance & Motion',
    subtitle: 'Launch splash animation, glow intensity, accents & backgrounds',
    icon: Sparkles,
    iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-[#D97706]',
  },
  {
    id: 'notifications',
    title: 'Notification Templates',
    subtitle: 'Seller onboarding & SKU match notification titles + preview',
    icon: BellRing,
    iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'policies',
    title: 'Policy & Support Copy',
    subtitle: 'Town-wide Terms, Privacy, Refund, About & Support contacts',
    icon: FileText,
    iconCls: 'bg-indigo-50 dark:bg-indigo-950/45 text-indigo-700',
  },
  {
    id: 'audit-log',
    title: 'Settings Audit Log',
    subtitle: 'Human-readable trail of every configuration update',
    icon: History,
    iconCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  },
];

export function PlatformSettingsManager({
  section = 'hub',
  onDataChanged,
  aboveDock = false,
}: {
  section?: SettingsSectionKey;
  onDataChanged?: () => void;
  aboveDock?: boolean;
} = {}) {
  const locale = (useLocale() === 'kn' ? 'kn' : 'en') as 'en' | 'kn';
  const verificationT = useTranslations('adminVerification');
  const fulfillmentT = useTranslations('adminFulfillment');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canManageSettings, setCanManageSettings] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('');
  const [verificationSettings, setVerificationSettings] =
    useState<PhoneOtpVerificationSettings | null>(null);
  const [savedVerificationSnapshot, setSavedVerificationSnapshot] = useState('');
  const [providerReadiness, setProviderReadiness] =
    useState<PhoneOtpProviderReadiness | null>(null);
  const [fulfillmentSettings, setFulfillmentSettings] = useState<FulfillmentSettings | null>(null);
  const [savedFulfillmentSnapshot, setSavedFulfillmentSnapshot] = useState('');
  const [auditLogs, setAuditLogs] = useState<PlatformSettingsAuditLog[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [matrixDirty, setMatrixDirty] = useState(false);
  const [matrixCounts, setMatrixCounts] = useState<{ total: number; enabled: number }>({
    total: 0,
    enabled: 0,
  });
  const matrixSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const matrixDiscardRef = useRef<(() => void) | null>(null);
  const [openRuleSections, setOpenRuleSections] = useState<Record<string, boolean>>({
    catalog: true,
    timeouts: false,
    gates: false,
    compare: false,
    matrix: false,
  });
  const toggleRuleSection = (key: string) =>
    setOpenRuleSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const loadSettings = useCallback(async () => {
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/v1/admin/settings', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load platform settings.');
      setSettings(data.settings || null);
      if (data.settings) setSavedSnapshot(JSON.stringify(data.settings));
      setVerificationSettings(data.verificationSettings || null);
      if (data.verificationSettings) {
        setSavedVerificationSnapshot(JSON.stringify(data.verificationSettings));
      }
      setProviderReadiness(data.providerReadiness || null);
      setFulfillmentSettings(data.fulfillmentSettings || null);
      if (data.fulfillmentSettings) {
        setSavedFulfillmentSnapshot(JSON.stringify(data.fulfillmentSettings));
      }
      setAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
      if (typeof data.canManageSettings === 'boolean') {
        setCanManageSettings(data.canManageSettings);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setLoading(true);
      void loadSettings();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadSettings]);

  const settingsDirty =
    Boolean(settings && savedSnapshot && JSON.stringify(settings) !== savedSnapshot) ||
    Boolean(
      verificationSettings &&
        savedVerificationSnapshot &&
        JSON.stringify(verificationSettings) !== savedVerificationSnapshot
    ) ||
    Boolean(
      fulfillmentSettings &&
        savedFulfillmentSnapshot &&
        JSON.stringify(fulfillmentSettings) !== savedFulfillmentSnapshot
    );

  const executeSave = async () => {
    if (
      !settings ||
      !canManageSettings ||
      (section === 'verification' && !verificationSettings) ||
      (section === 'fulfillment' && !fulfillmentSettings)
    ) return;
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const savedMessages: string[] = [];
      if (settingsDirty || !matrixDirty) {
        const res = await apiFetch('/api/v1/admin/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            section === 'verification'
              ? { ...settings, verificationSettings }
              : section === 'fulfillment'
                ? { ...settings, fulfillmentSettings }
                : settings
          ),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not update platform settings.');
        setSettings(data.settings);
        setSavedSnapshot(JSON.stringify(data.settings));
        if (data.verificationSettings) {
          setVerificationSettings(data.verificationSettings);
          setSavedVerificationSnapshot(JSON.stringify(data.verificationSettings));
        }
        if (data.fulfillmentSettings) {
          setFulfillmentSettings(data.fulfillmentSettings);
          setSavedFulfillmentSnapshot(JSON.stringify(data.fulfillmentSettings));
        }
        setProviderReadiness(data.providerReadiness || null);
        savedMessages.push(
          section === 'verification'
            ? verificationT('saveFeedback')
            : section === 'fulfillment'
              ? fulfillmentT('saveFeedback')
              : 'Settings saved and synced across Customer, Seller & Admin portals.'
        );
      }

      if (section === 'business-rules' && matrixDirty && matrixSaveRef.current) {
        const ok = await matrixSaveRef.current();
        if (!ok) {
          throw new Error('Could not save plan feature matrix changes.');
        }
        savedMessages.push('Plan feature matrix updated.');
      }

      setConfirmSaveOpen(false);
      setFeedback(savedMessages.join(' '));
      broadcastPublicConfigChange('platform_settings_updated');
      if (settingsDirty) {
        await loadSettings();
      }
      onDataChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !settings ||
      !canManageSettings ||
      (section === 'verification' && !verificationSettings) ||
      (section === 'fulfillment' && !fulfillmentSettings)
    ) return;
    setConfirmSaveOpen(true);
  };

  const isDirty = settingsDirty || (section === 'business-rules' && matrixDirty);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  if (loading) {
    return <FormSkeleton fields={5} />;
  }

  if (errorMsg && !settings) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-5 text-xs font-semibold text-red-700 dark:text-rose-300">
        <span>{errorMsg}</span>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadSettings();
          }}
          className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 px-3 py-1.5 font-bold text-red-700 dark:text-rose-300 shadow-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (!settings) return null;

  /* HUB VIEW: Links cleanly to dedicated sub-pages */
  if (section === 'hub') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
              <Sliders className="h-4 w-4 shrink-0" />
              <span className="truncate">Platform Configuration</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Min {settings.minProductsBeforeSubmission} SKUs · Fee ₹{settings.platformFeeInr ?? 0} ·{' '}
              {canManageSettings ? 'Editable' : 'Read-only view'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadSettings();
            }}
            aria-label="Refresh settings"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-2xs">
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
              {locale === 'kn' ? 'ಪ್ರದರ್ಶನ ಮೋಡ್' : 'Display Mode'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {locale === 'kn' ? 'ಈ ಸಾಧನಕ್ಕೆ ಬೆಳಕು ಅಥವಾ ಗಾಢ ಥೀಮ್' : 'Light or Dark theme for this device'}
            </p>
          </div>
          <ThemeModeSwitch locale={locale === 'kn' ? 'kn' : 'en'} variant="segmented" />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {SETTINGS_SECTIONS_META.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={`/${locale}/admin/settings/${item.id}`}
                className="group flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs transition hover:border-[#1E3A8A]/40 hover:shadow-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.iconCls}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                      {item.id === 'verification'
                        ? verificationT('sectionTitle')
                        : item.id === 'fulfillment'
                          ? fulfillmentT('sectionTitle')
                          : item.title}
                    </p>
                    <p className="line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                      {item.id === 'verification'
                        ? verificationT('sectionSubtitle')
                        : item.id === 'fulfillment'
                          ? fulfillmentT('sectionSubtitle')
                          : item.subtitle}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A] dark:group-hover:text-blue-300" />
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  const activeSectionMeta = SETTINGS_SECTIONS_META.find((s) => s.id === section);
  const isEditableSection =
    section !== 'audit-log' && section !== 'towns' && section !== 'verification';
  const verificationProvider = verificationSettings?.phoneOtpProvider || 'firebase';
  const isSelectedSmsProvider =
    verificationProvider === 'firebase' ||
    verificationProvider === 'msg91' ||
    verificationProvider === 'fast2sms';
  const selectedDltReadiness =
    verificationProvider === 'msg91'
      ? providerReadiness?.msg91
      : verificationProvider === 'fast2sms'
        ? providerReadiness?.fast2sms
        : null;
  const showDltWarning =
    Boolean(verificationSettings?.phoneOtpEnabled) &&
    ((verificationProvider === 'firebase' &&
      (!providerReadiness?.firebase?.configured ||
        !providerReadiness?.firebase?.identityPlatformReady)) ||
      ((verificationProvider === 'msg91' || verificationProvider === 'fast2sms') &&
        !selectedDltReadiness?.ready));
  const showMissingProviderWarning =
    Boolean(verificationSettings?.phoneOtpEnabled) && verificationProvider === 'none';

  return (
    <StickyContainer hasBottomBar={isEditableSection && canManageSettings} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs">
        <div className="min-w-0">
          <h2 className="truncate text-base font-extrabold text-[#1E3A8A] dark:text-blue-300">
            {section === 'verification'
              ? verificationT('sectionTitle')
              : section === 'fulfillment'
                ? fulfillmentT('sectionTitle')
                : activeSectionMeta?.title || 'Platform Settings'}
          </h2>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {section === 'verification'
              ? verificationT('sectionSubtitle')
              : section === 'fulfillment'
                ? fulfillmentT('sectionSubtitle')
                : activeSectionMeta?.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {isEditableSection && canManageSettings && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Reset Defaults
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadSettings();
            }}
            aria-label="Refresh settings"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!canManageSettings && isEditableSection && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:text-amber-200">
          Read-only access: Only Super Admin or Settings Admin can save platform configuration changes.
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-rose-800/60 bg-red-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-red-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <form
        id="platform-settings-form"
        onSubmit={handleSave}
        className="min-w-0 space-y-4 pb-[calc(7rem+env(safe-area-inset-bottom))]"
      >
        {/* SECTION 1: BUSINESS RULES & APPROVALS — 5 Compact Collapsible Accordions */}
        {section === 'business-rules' && (() => {
          const gateCount = (
            [
              'requireProductApproval',
              'requireNewSkuReview',
              'autoSyncMasterUpdatesToSeller',
              'requireStoreLogoAndBanner',
              'requireBankDetails',
            ] as const
          ).filter((k) => Boolean(settings[k])).length;
          const marketplaces = normalizePriceCompareMarketplaces(
            settings.priceCompareMarketplaces ?? DEFAULT_PRICE_COMPARE_MARKETPLACES
          );
          const enabledMarketplaces = marketplaces.filter((m) => m.enabled).length;

          const accordionHeaderCls =
            'flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E3A8A] dark:hover:bg-slate-800/50';

          return (
            <div className="space-y-2.5">
              {/* Accordion 1: Catalog, Fees & Security */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  aria-expanded={Boolean(openRuleSections.catalog)}
                  onClick={() => toggleRuleSection('catalog')}
                  className={accordionHeaderCls}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Catalog, Fees &amp; Security
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      Min {settings.minProductsBeforeSubmission} SKUs · Fee ₹{settings.platformFeeInr ?? 0} · {settings.sessionDurationDays ?? 7}d session · {settings.trashRetentionDays ?? 30}d trash
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openRuleSections.catalog ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {openRuleSections.catalog && (
                  <div className="border-t border-slate-100 p-4 dark:border-slate-800">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Min Products (Default 10)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          disabled={!canManageSettings}
                          value={settings.minProductsBeforeSubmission}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              minProductsBeforeSubmission: Math.max(1, Number(e.target.value || 10)),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#1E3A8A] dark:border-slate-700 dark:bg-slate-950 dark:text-blue-300"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Customer Platform Fee (INR)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!canManageSettings}
                          value={settings.platformFeeInr ?? 0}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              platformFeeInr: Math.max(0, Math.min(100, Number(e.target.value || 0))),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Max Images / Product
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          disabled={!canManageSettings}
                          value={settings.maxImagesPerProduct}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              maxImagesPerProduct: Math.max(1, Number(e.target.value || 5)),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Max Upload Size (MB)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          disabled={!canManageSettings}
                          value={settings.maxImageSizeMb}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              maxImageSizeMb: Math.max(1, Number(e.target.value || 5)),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Trash Retention (Days)
                        </label>
                        <input
                          type="number"
                          min={7}
                          max={365}
                          disabled={!canManageSettings}
                          value={settings.trashRetentionDays ?? 30}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              trashRetentionDays: Math.max(7, Math.min(365, Number(e.target.value || 30))),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Session Duration (Days, 1–30)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          disabled={!canManageSettings}
                          value={settings.sessionDurationDays ?? 7}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              sessionDurationDays: Math.max(1, Math.min(30, Math.floor(Number(e.target.value || 7)))),
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Auto-Suspend Dues (INR)
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={!canManageSettings}
                          value={settings.storeSuspensionRules.maxPendingDuesInr}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              storeSuspensionRules: {
                                ...settings.storeSuspensionRules,
                                maxPendingDuesInr: Number(e.target.value || 0),
                              },
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                          Cancel Review Threshold
                        </label>
                        <input
                          type="number"
                          min={1}
                          disabled={!canManageSettings}
                          value={settings.storeSuspensionRules.autoPauseOnHighCancellations}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              storeSuspensionRules: {
                                ...settings.storeSuspensionRules,
                                autoPauseOnHighCancellations: Math.max(1, Number(e.target.value || 5)),
                              },
                            })
                          }
                          className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>
                    <p className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Session default is 7 days, cached in platform_settings with zero per-request session writes.
                    </p>
                  </div>
                )}
              </div>

              {/* Accordion 2: Customer No-Show & Order Timeouts */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  aria-expanded={Boolean(openRuleSections.timeouts)}
                  onClick={() => toggleRuleSection('timeouts')}
                  className={accordionHeaderCls}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Customer No-Show &amp; Order Timeouts
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {settings.customerOrderRestrictions.noShowThreshold} reports / {settings.customerOrderRestrictions.noShowWindowDays}d → {settings.customerOrderRestrictions.restrictionDays}d hold · {settings.orderInactivityTimeouts.pendingAcceptanceMinutes}m accept
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openRuleSections.timeouts ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {openRuleSections.timeouts && (
                  <div className="space-y-4 border-t border-slate-100 p-4 dark:border-slate-800">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold tracking-wide text-[#1E3A8A] uppercase dark:text-blue-300">
                        Customer No-Show Order Restriction
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                            No-show threshold
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            disabled={!canManageSettings}
                            value={settings.customerOrderRestrictions.noShowThreshold}
                            onChange={(event) =>
                              setSettings({
                                ...settings,
                                customerOrderRestrictions: {
                                  ...settings.customerOrderRestrictions,
                                  noShowThreshold: Math.floor(
                                    Math.max(1, Math.min(20, Number(event.target.value || 3)))
                                  ),
                                },
                              })
                            }
                            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                            Rolling window (days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            disabled={!canManageSettings}
                            value={settings.customerOrderRestrictions.noShowWindowDays}
                            onChange={(event) =>
                              setSettings({
                                ...settings,
                                customerOrderRestrictions: {
                                  ...settings.customerOrderRestrictions,
                                  noShowWindowDays: Math.floor(
                                    Math.max(1, Math.min(365, Number(event.target.value || 30)))
                                  ),
                                },
                              })
                            }
                            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                            Restriction (days)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={365}
                            disabled={!canManageSettings}
                            value={settings.customerOrderRestrictions.restrictionDays}
                            onChange={(event) =>
                              setSettings({
                                ...settings,
                                customerOrderRestrictions: {
                                  ...settings.customerOrderRestrictions,
                                  restrictionDays: Math.floor(
                                    Math.max(1, Math.min(365, Number(event.target.value || 7)))
                                  ),
                                },
                              })
                            }
                            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Defaults: 3 reports in 30 days trigger a 7-day ordering restriction. Dismissed reports are excluded.
                      </p>
                    </div>

                    <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <p className="text-xs font-semibold tracking-wide text-[#1E3A8A] uppercase dark:text-blue-300">
                        Order Inactivity Timeouts (Minutes)
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {(
                          [
                            ['pendingAcceptanceMinutes', 'Pending acceptance'],
                            ['acceptedMinutes', 'Accepted'],
                            ['readyForPickupMinutes', 'Ready for pickup'],
                            ['outForDeliveryMinutes', 'Out for delivery'],
                            ['deliveredMinutes', 'Awaiting receipt'],
                          ] as const
                        ).map(([key, label]) => (
                          <div key={key}>
                            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                              {label}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1440}
                              disabled={!canManageSettings}
                              value={settings.orderInactivityTimeouts[key]}
                              onChange={(event) =>
                                setSettings({
                                  ...settings,
                                  orderInactivityTimeouts: {
                                    ...settings.orderInactivityTimeouts,
                                    [key]: Math.floor(
                                      Math.max(0, Math.min(1440, Number(event.target.value || 0)))
                                    ),
                                  },
                                })
                              }
                              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                            />
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Set to 0 to disable auto-action; defaults are 20 minutes.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Accordion 3: Approval & Onboarding Gates */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  aria-expanded={Boolean(openRuleSections.gates)}
                  onClick={() => toggleRuleSection('gates')}
                  className={accordionHeaderCls}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Approval &amp; Onboarding Gates
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {gateCount}/5 gates enabled
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openRuleSections.gates ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {openRuleSections.gates && (
                  <div className="grid gap-2 border-t border-slate-100 p-4 sm:grid-cols-2 dark:border-slate-800">
                    {(
                      [
                        ['requireProductApproval', 'Require Admin approval on newly added seller products'],
                        ['requireNewSkuReview', 'Send seller custom SKUs to Admin Master Sync Review'],
                        ['autoSyncMasterUpdatesToSeller', 'Propagate Master Catalogue metadata updates'],
                        ['requireStoreLogoAndBanner', 'Require Store Logo before submission'],
                        ['requireBankDetails', 'Require Bank Settlement Details alongside Shop UPI ID'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300"
                      >
                        <input
                          type="checkbox"
                          disabled={!canManageSettings}
                          checked={Boolean(settings[key])}
                          onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E3A8A]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Accordion 4: Price Comparison Marketplaces */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  aria-expanded={Boolean(openRuleSections.compare)}
                  onClick={() => toggleRuleSection('compare')}
                  className={accordionHeaderCls}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Price Comparison Marketplaces
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {enabledMarketplaces}/{marketplaces.length} platforms enabled
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openRuleSections.compare ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {openRuleSections.compare && (
                  <div className="space-y-2.5 border-t border-slate-100 p-4 dark:border-slate-800">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Choose which online platforms appear on product pages. Turning all off hides the comparison trigger cleanly.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {marketplaces.map((marketplace) => (
                        <label
                          key={marketplace.id}
                          className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-semibold text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200"
                        >
                          <input
                            type="checkbox"
                            disabled={!canManageSettings}
                            checked={marketplace.enabled}
                            onChange={(e) => {
                              setSettings({
                                ...settings,
                                priceCompareMarketplaces: marketplaces.map((m) =>
                                  m.id === marketplace.id ? { ...m, enabled: e.target.checked } : m
                                ),
                              });
                            }}
                            className="h-4 w-4 shrink-0 accent-[#1E3A8A]"
                          />
                          <span className="inline-flex min-w-0 flex-1 items-center justify-between gap-2">
                            <span className="truncate">{marketplace.label}</span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                              {marketplace.abbr}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Accordion 5: Plans & Feature Matrix (Starter / Growth / Power) */}
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <button
                  type="button"
                  aria-expanded={Boolean(openRuleSections.matrix)}
                  onClick={() => toggleRuleSection('matrix')}
                  className={accordionHeaderCls}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Plans &amp; Feature Matrix (Starter / Growth / Power)
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                      {matrixCounts.total > 0
                        ? `${matrixCounts.enabled}/${matrixCounts.total} features active${matrixDirty ? ' · Unsaved' : ''}`
                        : 'Configure tier access & quotas'}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${openRuleSections.matrix ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <div className={openRuleSections.matrix ? 'border-t border-slate-100 p-4 dark:border-slate-800' : 'hidden'}>
                  <PlanFeaturesMatrixCard
                    canManageSettings={canManageSettings}
                    onDirtyChange={setMatrixDirty}
                    saveTriggerRef={matrixSaveRef}
                    discardTriggerRef={matrixDiscardRef}
                    onLoadedCount={(total, enabled) => setMatrixCounts({ total, enabled })}
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {section === 'verification' && (
          <div className="hd-surface space-y-4 p-4 sm:p-5">
            {/* Clean Read-Only Active Provider Status Card */}
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/35">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#10B981] shadow-2xs dark:bg-slate-900">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium tracking-wide text-emerald-800 uppercase dark:text-emerald-300">
                    Active Auth Provider
                  </p>
                  <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Firebase Phone Auth (Shared Shortcode)
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Phone OTP is live in production for Seller and Customer sign-in via Firebase Authentication. Misleading legacy disable toggles are hidden to prevent accidental misconfiguration.
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                Live
              </span>
            </div>

            {/* Collapsible Future DLT / Custom Provider Readiness (MSG91 / 2Factor) */}
            <details className="group rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60">
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <span>Future DLT / Custom Provider Readiness (MSG91 / 2Factor)</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-90" />
              </summary>
              <div className="space-y-2 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Optional future migration for zero-tap Android WebOTP: configure a DLT-registered template ending with{' '}
                  <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] text-[#1E3A8A] dark:bg-slate-900 dark:text-blue-300">
                    @hylodirect.in #&lt;code&gt;
                  </code>
                  .
                </p>
                {(['msg91', 'fast2sms'] as const).map((dltProviderKey) => {
                  const status = providerReadiness?.[dltProviderKey];
                  return (
                    <div
                      key={dltProviderKey}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {verificationT(
                            dltProviderKey === 'msg91' ? 'providerMsg91' : 'providerFast2sms'
                          )}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            status?.ready
                              ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                          }`}
                        >
                          {verificationT(status?.ready ? 'ready' : 'notReady')}
                        </span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                        <span className={status?.dltEntityIdConfigured ? 'text-emerald-700 dark:text-emerald-300' : ''}>
                          {status?.dltEntityIdConfigured ? '✓' : '○'} {verificationT('dltEntityChecklist')}
                        </span>
                        <span className={status?.senderIdConfigured ? 'text-emerald-700 dark:text-emerald-300' : ''}>
                          {status?.senderIdConfigured ? '✓' : '○'} {verificationT('dltSenderChecklist')}{' '}
                          ({status?.senderId || 'HYLODR'})
                        </span>
                        <span className={status?.templateIdConfigured ? 'text-emerald-700 dark:text-emerald-300' : ''}>
                          {status?.templateIdConfigured ? '✓' : '○'} {verificationT('dltTemplateChecklist')}
                        </span>
                        <span className={status?.apiKeyConfigured ? 'text-emerald-700 dark:text-emerald-300' : ''}>
                          {status?.apiKeyConfigured ? '✓' : '○'} {verificationT('dltApiChecklist')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </details>
          </div>
        )}

        {section === 'fulfillment' && fulfillmentSettings && (
          <div className="hd-surface space-y-4 p-4 sm:p-5">
            <div className="grid min-w-0 gap-2 sm:grid-cols-2">
              {(
                [
                  ['runnerEnabled', 'runner', Truck],
                  ['storeDeliveryEnabled', 'storeDelivery', Truck],
                  ['selfPickupEnabled', 'selfPickup', ShoppingBag],
                ] as const
              ).map(([key, labelKey, Icon]) => (
                <label
                  key={key}
                  className="flex min-h-[48px] min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs font-bold text-slate-900 dark:text-slate-100"
                >
                  <input
                    type="checkbox"
                    disabled={!canManageSettings}
                    checked={fulfillmentSettings[key]}
                    onChange={(e) =>
                      setFulfillmentSettings({ ...fulfillmentSettings, [key]: e.target.checked })
                    }
                    className="h-5 w-5 shrink-0 accent-[#1E3A8A]"
                  />
                  <Icon className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                  <span>{fulfillmentT(labelKey)}</span>
                </label>
              ))}
            </div>
            {!fulfillmentSettings.runnerEnabled &&
              !fulfillmentSettings.storeDeliveryEnabled &&
              !fulfillmentSettings.selfPickupEnabled && (
                <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-bold text-rose-900 dark:text-rose-200">
                  {fulfillmentT('atLeastOne')}
                </p>
              )}
            <div className="grid min-w-0 grid-cols-2 gap-2">
              <div className="col-span-2">
                <label htmlFor="runner-note" className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                  {fulfillmentT('runnerNote')}
                </label>
                <textarea
                  id="runner-note"
                  rows={2}
                  maxLength={240}
                  disabled={!canManageSettings}
                  value={fulfillmentSettings.runnerNote}
                  onChange={(e) =>
                    setFulfillmentSettings({ ...fulfillmentSettings, runnerNote: e.target.value })
                  }
                  className="min-h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              {(
                [
                  ['defaultPickupPrepMinutes', 'pickupPrep', 5, 120],
                  ['defaultDeliveryFee', 'deliveryFee', 0, 500],
                  ['defaultFreeDeliveryMinCart', 'freeDelivery', 0, 50000],
                ] as const
              ).map(([key, labelKey, min, max]) => (
                <div key={key} className="min-w-0">
                  <label htmlFor={`fulfillment-${key}`} className="mb-1 block text-xs font-bold text-slate-800 dark:text-slate-200">
                    {fulfillmentT(labelKey)}
                  </label>
                  <input
                    id={`fulfillment-${key}`}
                    type="number"
                    min={min}
                    max={max}
                    step={1}
                    disabled={!canManageSettings}
                    value={fulfillmentSettings[key]}
                    onChange={(e) =>
                      setFulfillmentSettings({
                        ...fulfillmentSettings,
                        [key]: Number(e.target.value),
                      })
                    }
                    className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                  />
                </div>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{fulfillmentT('help')}</p>
          </div>
        )}

        {/* SECTION 2: UI APPEARANCE & MOTION */}
        {section === 'appearance' && (
          <div className="hd-surface space-y-5 p-4 sm:p-5">
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
                  <Sparkles className="h-4 w-4 text-[#F59E0B]" /> App Launch Animation
                </h3>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('hylo:replay-launch'))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E3A8A]/20 dark:border-blue-700/50 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/45"
                >
                  <Play className="h-3.5 w-3.5" />
                  Replay
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    disabled={!canManageSettings}
                    checked={settings.launchAnimation?.enabled ?? true}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        launchAnimation: {
                          enabled: e.target.checked,
                          mode: settings.launchAnimation?.mode || 'auto',
                          minDurationMs: settings.launchAnimation?.minDurationMs ?? 1200,
                          maxDurationMs: settings.launchAnimation?.maxDurationMs ?? 3200,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#1E3A8A]"
                  />
                  Enable Launch Splash
                </label>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Motion Mode</label>
                  <BrandedSelectField
                    disabled={!canManageSettings}
                    value={settings.launchAnimation?.mode || 'auto'}
                    onChange={(mode) =>
                      setSettings({
                        ...settings,
                        launchAnimation: {
                          enabled: settings.launchAnimation?.enabled ?? true,
                          mode: mode as 'auto' | 'full' | 'reduced' | 'instant',
                          minDurationMs: settings.launchAnimation?.minDurationMs ?? 1200,
                          maxDurationMs: settings.launchAnimation?.maxDurationMs ?? 3200,
                        },
                      })
                    }
                    title="Motion Mode"
                    options={[
                      { value: 'auto', label: 'Auto (Device + Motion Aware)' },
                      { value: 'full', label: 'Full Choreography' },
                      { value: 'reduced', label: 'Reduced Fade Fallback' },
                      { value: 'instant', label: 'Instant Handoff (Skip)' },
                    ]}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Min Duration (ms)</label>
                  <input
                    type="number"
                    min={0}
                    max={2500}
                    step={100}
                    disabled={!canManageSettings}
                    value={settings.launchAnimation?.minDurationMs ?? 1200}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        launchAnimation: {
                          enabled: settings.launchAnimation?.enabled ?? true,
                          mode: settings.launchAnimation?.mode || 'auto',
                          minDurationMs: Math.min(2500, Math.max(0, Number(e.target.value || 0))),
                          maxDurationMs: settings.launchAnimation?.maxDurationMs ?? 3200,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Max Duration (ms)</label>
                  <input
                    type="number"
                    min={800}
                    max={6000}
                    step={100}
                    disabled={!canManageSettings}
                    value={settings.launchAnimation?.maxDurationMs ?? 3200}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        launchAnimation: {
                          enabled: settings.launchAnimation?.enabled ?? true,
                          mode: settings.launchAnimation?.mode || 'auto',
                          minDurationMs: settings.launchAnimation?.minDurationMs ?? 1200,
                          maxDurationMs: Math.min(6000, Math.max(800, Number(e.target.value || 3200))),
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Glow Intensity</label>
                <BrandedSelectField
                  disabled={!canManageSettings}
                  value={settings.uiAppearance?.glowIntensity || 'low'}
                  onChange={(intensity) =>
                    setSettings({
                      ...settings,
                      uiAppearance: {
                        glowIntensity: intensity as 'off' | 'low' | 'medium',
                        accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                        cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                        animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                        customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                        sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                      },
                    })
                  }
                  title="Glow Intensity"
                  options={[
                    { value: 'off', label: 'Off (Minimal Border)' },
                    { value: 'low', label: 'Low (Subtle Brand Glow)' },
                    { value: 'medium', label: 'Medium (Prominent Highlight)' },
                  ]}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Accent Palette Token</label>
                <BrandedSelectField
                  disabled={!canManageSettings}
                  value={settings.uiAppearance?.accentToken || 'navy_amber'}
                  onChange={(accentToken) =>
                    setSettings({
                      ...settings,
                      uiAppearance: {
                        glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                        accentToken: accentToken as 'navy_amber' | 'emerald_gold' | 'indigo_sky' | 'crimson_warm',
                        cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                        animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                        customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                        sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                      },
                    })
                  }
                  title="Accent Palette Token"
                  options={[
                    { value: 'navy_amber', label: 'Hylo Navy & Amber' },
                    { value: 'emerald_gold', label: 'Emerald & Gold' },
                    { value: 'indigo_sky', label: 'Indigo & Sky' },
                    { value: 'crimson_warm', label: 'Crimson & Warm' },
                  ]}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Card Elevation</label>
                <BrandedSelectField
                  disabled={!canManageSettings}
                  value={settings.uiAppearance?.cardElevation || 'soft'}
                  onChange={(cardElevation) =>
                    setSettings({
                      ...settings,
                      uiAppearance: {
                        glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                        accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                        cardElevation: cardElevation as 'flat' | 'soft' | 'elevated',
                        animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                        customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                        sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                      },
                    })
                  }
                  title="Card Elevation"
                  options={[
                    { value: 'flat', label: 'Flat (Crisp 1px Border)' },
                    { value: 'soft', label: 'Soft Shadow (Default)' },
                    { value: 'elevated', label: 'Elevated Cards' },
                  ]}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Customer Smart Background
                </label>
                <BrandedSelectField
                  disabled={!canManageSettings}
                  value={normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme)}
                  onChange={(theme) =>
                    setSettings({
                      ...settings,
                      uiAppearance: {
                        glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                        accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                        cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                        animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                        customerBgTheme: theme as CustomerBgTheme,
                        sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                      },
                    })
                  }
                  title="Customer Smart Background"
                  options={CUSTOMER_BG_PRESETS.map((preset) => ({
                    value: preset.id,
                    label: preset.label,
                  }))}
                  searchable
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Seller Console Background
                </label>
                <BrandedSelectField
                  disabled={!canManageSettings}
                  value={normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme)}
                  onChange={(theme) =>
                    setSettings({
                      ...settings,
                      uiAppearance: {
                        glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                        accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                        cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                        animatedPendingHighlights: settings.uiAppearance?.animatedPendingHighlights ?? true,
                        customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                        sellerBgTheme: theme as SellerBgTheme,
                      },
                    })
                  }
                  title="Seller Console Background"
                  options={SELLER_BG_PRESETS.map((preset) => ({
                    value: preset.id,
                    label: preset.label,
                  }))}
                  searchable
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  disabled={!canManageSettings}
                  checked={settings.uiAppearance?.animatedPendingHighlights ?? true}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      uiAppearance: {
                        glowIntensity: settings.uiAppearance?.glowIntensity || 'low',
                        accentToken: settings.uiAppearance?.accentToken || 'navy_amber',
                        cardElevation: settings.uiAppearance?.cardElevation || 'soft',
                        animatedPendingHighlights: e.target.checked,
                        customerBgTheme: normalizeCustomerBgTheme(settings.uiAppearance?.customerBgTheme),
                        sellerBgTheme: normalizeSellerBgTheme(settings.uiAppearance?.sellerBgTheme),
                      },
                    })
                  }
                  className="h-4 w-4 accent-[#1E3A8A]"
                />
                Animated KPI Card Highlights
              </label>
            </div>

            {/* Store Vertical -> Default Display Template Mapping */}
            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 p-4">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
                  Store Type → Default Storefront Template
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Stores without a custom Seller template or Admin override inherit these smart defaults automatically.
                </p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {STORE_VERTICALS.filter((v) => v.id !== 'all').map((vertical) => {
                  const vKey = vertical.id as Exclude<StoreVerticalId, 'all'>;
                  const currentMap = mergeVerticalTemplateMap(
                    settings.verticalTemplateDefaults as Record<string, unknown> | undefined
                  );
                  return (
                    <div key={vKey}>
                      <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                        {vertical.labelEn}
                      </label>
                      <BrandedSelectField
                        disabled={!canManageSettings}
                        value={currentMap[vKey]}
                        onChange={(template) =>
                          setSettings({
                            ...settings,
                            verticalTemplateDefaults: {
                              ...currentMap,
                              [vKey]: template as StorefrontDisplayTemplate,
                            },
                          })
                        }
                        title={`${vertical.labelEn} storefront template`}
                        options={DISPLAY_TEMPLATES_META.map((template) => ({
                          value: template.id,
                          label: template.labelEn,
                        }))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 3: NOTIFICATION TEMPLATES */}
        {section === 'notifications' && (
          <div className="hd-surface space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ['storeSubmittedTitle', 'On Store Submitted'],
                  ['storeApprovedTitle', 'On Store Approved'],
                  ['storeChangesTitle', 'On Changes Requested'],
                  ['skuApprovedTitle', 'On New Master SKU Approved'],
                  ['skuMatchedTitle', 'On Seller SKU Matched to Master'],
                ] as const
              ).map(([tplKey, label]) => (
                <div key={tplKey}>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">{label}</label>
                  <input
                    type="text"
                    disabled={!canManageSettings}
                    value={settings.notificationTemplates[tplKey]}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        notificationTemplates: {
                          ...settings.notificationTemplates,
                          [tplKey]: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
                  />
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/60 dark:bg-blue-950/40 p-3 text-xs">
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#1E3A8A] dark:text-blue-300">
                Compact Notification Preview
              </p>
              <p className="mt-1 font-bold text-slate-900 dark:text-slate-100">
                {settings.notificationTemplates.storeApprovedTitle}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Sent to Store Owners via Push &amp; In-App Inbox immediately when approved.
              </p>
            </div>
          </div>
        )}

        {/* SECTION 4: POLICY & SUPPORT COPY */}
        {section === 'policies' && (
          <div className="hd-surface space-y-3 p-4 sm:p-5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                Global Footer Credit Copy (Default: Crafted with ❤️)
              </label>
              <input
                type="text"
                maxLength={80}
                disabled={!canManageSettings}
                placeholder="Crafted with ❤️"
                value={settings.footerCreditCopy ?? 'Crafted with ❤️'}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    footerCreditCopy: e.target.value,
                  })
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Support Phone</label>
                <input
                  type="text"
                  disabled={!canManageSettings}
                  placeholder="+91 80000 00000"
                  value={settings.policyOverrides?.supportPhone || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      policyOverrides: {
                        ...settings.policyOverrides,
                        supportPhone: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Support Email</label>
                <input
                  type="email"
                  disabled={!canManageSettings}
                  placeholder="support@hylodirect.in"
                  value={settings.policyOverrides?.supportEmail || ''}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      policyOverrides: {
                        ...settings.policyOverrides,
                        supportEmail: e.target.value,
                      },
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
              </div>
              {(
                [
                  ['aboutEn', 'About Us Note (Optional)'],
                  ['termsEn', 'Terms & Conditions Note (Optional)'],
                  ['privacyEn', 'Privacy Policy Note (Optional)'],
                  ['refundEn', 'Refund & Cancellation Note (Optional)'],
                  ['helpEn', 'Help & Support Note (Optional)'],
                ] as const
              ).map(([fieldKey, label]) => (
                <div key={fieldKey} className={fieldKey === 'helpEn' ? 'sm:col-span-2' : ''}>
                  <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">{label}</label>
                  <textarea
                    rows={3}
                    disabled={!canManageSettings}
                    value={settings.policyOverrides?.[fieldKey] || ''}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        policyOverrides: {
                          ...settings.policyOverrides,
                          [fieldKey]: e.target.value,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* SECTION 5: HUMAN-READABLE SETTINGS AUDIT LOG */}
      {section === 'towns' && (
        <div className="space-y-4">
          <CitiesManager onDataChanged={onDataChanged} />
          {process.env.NODE_ENV !== 'production' && (
            <TestDataSeederBar onSeeded={() => onDataChanged?.()} />
          )}
        </div>
      )}

      {section === 'audit-log' && (
        <div className="hd-surface space-y-3 p-4 sm:p-5">
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No configuration changes recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.slice(0, 25).map((log) => {
                const diffs = formatSettingsAuditLog(log);
                return (
                  <div key={log.id} className="space-y-1.5 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-[#1E3A8A] dark:text-blue-300">
                        {log.actorEmail || 'Admin'}
                      </span>
                      <span className="text-xs text-slate-400">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {diffs.map((row, idx) => (
                        <p key={`${log.id}_${idx}`} className="text-xs text-slate-700 dark:text-slate-300">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{row.label}:</span>{' '}
                          <span className="text-slate-500 dark:text-slate-400">{row.before}</span>{' '}
                          <span className="font-bold text-slate-400">→</span>{' '}
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">{row.after}</span>
                        </p>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          if (section === 'verification') {
            setVerificationSettings({ ...DEFAULT_PHONE_OTP_SETTINGS });
          } else if (section === 'fulfillment') {
            setFulfillmentSettings({ ...DEFAULT_FULFILLMENT_SETTINGS });
          } else {
            setSettings({
              ...settings,
              minProductsBeforeSubmission: 10,
              requireStoreLogoAndBanner: false,
              requireBankDetails: false,
              requireProductApproval: true,
              requireNewSkuReview: true,
              autoSyncMasterUpdatesToSeller: true,
              maxImageSizeMb: 5,
              maxImagesPerProduct: 5,
              trashRetentionDays: 30,
              platformFeeInr: 0,
              footerCreditCopy: 'Crafted with ❤️',
              verticalTemplateDefaults: { ...DEFAULT_VERTICAL_TEMPLATE_MAP },
              launchAnimation: {
                enabled: true,
                mode: 'auto',
                minDurationMs: 1200,
                maxDurationMs: 3200,
              },
            });
          }
          setConfirmReset(false);
        }}
        severity="warning"
        title={
          section === 'verification'
            ? verificationT('resetTitle')
            : section === 'fulfillment'
              ? fulfillmentT('resetTitle')
              : 'Reset platform settings to defaults?'
        }
        entityName={
          section === 'verification'
            ? verificationT('confirmEntity')
            : section === 'fulfillment'
              ? fulfillmentT('confirmEntity')
              : 'Global Platform Settings'
        }
        description={
          section === 'verification'
            ? verificationT('resetDescription')
            : section === 'fulfillment'
              ? fulfillmentT('resetDescription')
              : 'This resets onboarding rules, trash retention (30 days), and platform fees back to system defaults in the form.'
        }
        recoveryHint="Changes are not persisted until you click Save Changes."
        confirmLabel={
          section === 'verification'
            ? verificationT('resetConfirm')
            : section === 'fulfillment'
              ? fulfillmentT('resetConfirm')
              : 'Reset Form Values'
        }
      />

      <ConfirmModal
        open={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={() => void executeSave()}
        busy={saving}
        severity="warning"
        title={
          section === 'verification'
            ? verificationT('confirmTitle')
            : section === 'fulfillment'
              ? fulfillmentT('confirmTitle')
              : 'Apply updated platform settings?'
        }
        entityName={
          section === 'verification'
            ? verificationT('confirmEntity')
            : section === 'fulfillment'
              ? fulfillmentT('confirmEntity')
              : `Min Products: ${settings.minProductsBeforeSubmission} • Retention: ${settings.trashRetentionDays ?? 30}d • Fee: ₹${settings.platformFeeInr ?? 0}`
        }
        description={
          section === 'verification'
            ? verificationT('confirmDescription')
            : section === 'fulfillment'
              ? fulfillmentT('confirmDescription')
              : 'These rules take effect immediately across Customer checkout, Store Owner onboarding, and Admin Trash without a deployment.'
        }
        confirmLabel={
          section === 'verification'
            ? verificationT('saveButton')
            : section === 'fulfillment'
              ? fulfillmentT('saveButton')
              : 'Save & Sync Settings'
        }
      />

      {isEditableSection && canManageSettings && (
        <StickyBottomBar visible aboveDock={aboveDock} solid ariaLabel="Save platform settings">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs">
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  Unsaved changes
                </span>
              ) : (
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">Synced with live platform</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isDirty && (savedSnapshot || matrixDirty) && (
                <StickyButton
                  variant="secondary"
                  onClick={() => {
                    if (section === 'fulfillment' && savedFulfillmentSnapshot) {
                      setFulfillmentSettings(JSON.parse(savedFulfillmentSnapshot) as FulfillmentSettings);
                    } else if (savedSnapshot) {
                      setSettings(JSON.parse(savedSnapshot) as PlatformSettings);
                    }
                    if (section === 'business-rules' && matrixDirty) {
                      matrixDiscardRef.current?.();
                    }
                  }}
                  className="min-h-10 px-3 py-1.5 text-xs"
                >
                  Discard
                </StickyButton>
              )}
              <StickyButton
                type="submit"
                form="platform-settings-form"
                variant="primary"
                loading={saving}
                loadingLabel="Saving..."
                disabled={!isDirty}
                disabledReason="Modify a setting above to save"
                className="min-h-11"
              >
                <Save className="h-4 w-4" />
                <span>Save Changes</span>
              </StickyButton>
            </div>
          </div>
        </StickyBottomBar>
      )}
    </StickyContainer>
  );
}
