'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Gift,
  Globe,
  Palette,
} from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { SmartBackgroundSelector } from '@/components/common/SmartBackgroundSelector';
import { ThemeModeSwitch } from '@/components/ui/glass-controls';
import { CustomerReferralCard } from '@/components/customer/CustomerReferralCard';
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { createSignInHref } from '@/lib/auth/return-to';
import {
  CUSTOMER_BG_PRESETS,
  normalizeCustomerBgTheme,
} from '@/lib/theme/smart-backgrounds';

type SettingsSectionId = 'appearance' | 'language' | 'referrals' | 'notifications';

const VALID_SECTIONS = new Set<SettingsSectionId>([
  'appearance',
  'language',
  'referrals',
  'notifications',
]);

interface ReferralSummaryHint {
  code?: string;
  qualifiedCount?: number;
}

interface NotificationSummaryHint {
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
}

export function SettingsAccordion({ locale }: { locale: 'en' | 'kn' }) {
  const isKn = locale === 'kn';
  const t = useTranslations('settingsAccordion');
  const searchParams = useSearchParams();
  const { user } = useAuthSession();
  const { config, customerBgOverride } = usePublicConfig();

  const initialParam = searchParams.get('section') as SettingsSectionId | null;
  const [openSection, setOpenSection] = useState<SettingsSectionId | null>(
    initialParam && VALID_SECTIONS.has(initialParam) ? initialParam : null
  );
  const [isDark, setIsDark] = useState(false);
  const [refHint, setRefHint] = useState<ReferralSummaryHint | null>(null);
  const [notifHint, setNotifHint] = useState<NotificationSummaryHint | null>(null);

  // Track active light/dark class on <html> so collapsed Appearance summary stays accurate
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncMode = () => setIsDark(document.documentElement.classList.contains('dark'));
    syncMode();
    const observer = new MutationObserver(syncMode);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Lightweight summary fetches for collapsed headers when signed in
  useEffect(() => {
    if (!user) return;
    let active = true;
    void Promise.all([
      apiFetch('/api/v1/referrals/me', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      apiFetch('/api/v1/notifications/preferences', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([refJson, notifJson]) => {
      if (!active) return;
      if (refJson && typeof refJson === 'object') {
        const r = refJson as { code?: string; summary?: { qualifiedCount?: number } };
        setRefHint({
          code: typeof r.code === 'string' ? r.code : undefined,
          qualifiedCount: typeof r.summary?.qualifiedCount === 'number' ? r.summary.qualifiedCount : 0,
        });
      }
      if (notifJson && typeof notifJson === 'object') {
        const p = (notifJson as { preferences?: { push?: { enabled?: boolean }; globalEnabled?: boolean; channels?: { push?: boolean; inApp?: boolean } } }).preferences;
        if (p) {
          const pushEnabled =
            typeof p.channels?.push === 'boolean'
              ? p.channels.push
              : typeof p.push?.enabled === 'boolean'
                ? p.push.enabled
                : false;
          const inAppEnabled =
            typeof p.channels?.inApp === 'boolean'
              ? p.channels.inApp
              : p.globalEnabled !== false;
          setNotifHint({ pushEnabled, inAppEnabled });
        }
      }
    });
    return () => {
      active = false;
    };
  }, [user]);

  const activeThemeId =
    customerBgOverride || normalizeCustomerBgTheme(config.uiAppearance?.customerBgTheme);
  const activeThemePreset =
    CUSTOMER_BG_PRESETS.find((p) => p.id === activeThemeId) || CUSTOMER_BG_PRESETS[0];

  const appearanceSummary = `${isDark ? t('modeDark') : t('modeLight')} · ${
    isKn ? activeThemePreset.labelKn : activeThemePreset.label
  }`;
  const languageSummary = isKn ? 'ಕನ್ನಡ' : 'English';
  const referralSummary = !user
    ? t('signInToView')
    : refHint?.code
      ? `${refHint.code} · ${t('qualifiedCount', { count: refHint.qualifiedCount ?? 0 })}`
      : t('referralDefaultSummary');

  const notifSummary = !user
    ? t('signInToManage')
    : notifHint
      ? [
          notifHint.pushEnabled ? t('channelPush') : null,
          notifHint.inAppEnabled ? t('channelInApp') : null,
        ]
          .filter(Boolean)
          .join(' · ') || t('channelMuted')
      : t('notifDefaultSummary');

  const toggle = (key: SettingsSectionId) => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const sections: Array<{
    id: SettingsSectionId;
    title: string;
    summary: string;
    icon: typeof Palette;
    iconCls: string;
    body: React.ReactNode;
    hidden?: boolean;
  }> = [
    {
      id: 'appearance',
      title: t('appearanceTitle'),
      summary: appearanceSummary,
      icon: Palette,
      iconCls: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
      body: (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 sm:text-sm">
                {t('displayModeTitle')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('displayModeHint')}
              </p>
            </div>
            <ThemeModeSwitch locale={locale} variant="segmented" />
          </div>
          <SmartBackgroundSelector portal="customer" locale={locale} />
        </div>
      ),
    },
    {
      id: 'language',
      title: t('languageTitle'),
      summary: languageSummary,
      icon: Globe,
      iconCls: 'bg-indigo-50 dark:bg-indigo-950/45 text-indigo-700 dark:text-indigo-300',
      body: (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {t('languageHint')}
          </p>
          <LanguageSwitcher />
        </div>
      ),
    },
    {
      id: 'referrals',
      title: t('referralsTitle'),
      summary: referralSummary,
      icon: Gift,
      iconCls: 'bg-amber-50 dark:bg-amber-950/40 text-[#D97706] dark:text-amber-300',
      hidden: !user,
      body: <CustomerReferralCard locale={locale} />,
    },
    {
      id: 'notifications',
      title: t('notificationsTitle'),
      summary: notifSummary,
      icon: Bell,
      iconCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
      body: user ? (
        <NotificationPreferencesPanel portal="customer" />
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('signInForNotif')}
          </p>
          <Link
            href={createSignInHref(locale, `/${locale}/account/settings?section=notifications`)}
            className="inline-flex rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B]"
          >
            {isKn ? 'ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign In'}
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      {sections
        .filter((s) => !s.hidden)
        .map((section) => {
          const isOpen = openSection === section.id;
          const Icon = section.icon;
          return (
            <section
              key={section.id}
              className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(section.id)}
                className="flex min-h-[62px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/70"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${section.iconCls}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
                    {section.title}
                  </span>
                  <span className="block truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                    {section.summary}
                  </span>
                </span>
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                )}
              </button>

              {isOpen && (
                <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/50 p-4">
                  {section.body}
                </div>
              )}
            </section>
          );
        })}
    </div>
  );
}
