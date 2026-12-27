'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useParams } from 'next/navigation';
import { Clock3, ExternalLink, Globe, Palette, Trash2, X } from 'lucide-react';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { SmartBackgroundSelector } from '@/components/common/SmartBackgroundSelector';
import { ThemeModeSwitch } from '@/components/ui/glass-controls';
import { CustomerReferralCard } from '@/components/customer/CustomerReferralCard';
import { CustomerProfileEditor } from '@/components/customer/CustomerProfileEditor';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { NotificationPreferencesPanel } from '@/components/common/NotificationPreferencesPanel';
import { isPolicySectionSlug, PolicySupportView } from '@/components/customer/PolicySupportView';
import { TicketsBoard } from '@/components/tickets/TicketsBoard';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { createSignInHref } from '@/lib/auth/return-to';
import { fetchCityCatalogWithIndexedDB } from '@/lib/search/cityCatalogSearch';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import {
  clearRecentlyViewed,
  RECENTLY_VIEWED_EVENT,
  readRecentlyViewed,
  removeRecentlyViewed,
  type RecentlyViewedEntry,
} from '@/lib/customer/recentlyViewed';

const copy: Record<string, { en: string; kn: string }> = {
  profile: { en: 'My Profile', kn: 'ನನ್ನ ಪ್ರೊಫೈಲ್' },
  notifications: { en: 'Notifications', kn: 'ಅಧಿಸೂಚನೆಗಳು' },
  settings: { en: 'Settings', kn: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' },
  about: { en: 'About HyloDirect', kn: 'HyloDirect ಬಗ್ಗೆ' },
  help: { en: 'Help & Support', kn: 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' },
  contact: { en: 'Contact Us', kn: 'ನಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಿ' },
  faq: { en: 'Frequently Asked Questions', kn: 'ಪದೇ ಪದೇ ಕೇಳುವ ಪ್ರಶ್ನೆಗಳು' },
  privacy: { en: 'Privacy Policy', kn: 'ಗೌಪ್ಯತಾ ನೀತಿ' },
  terms: { en: 'Terms & Conditions', kn: 'ನಿಬಂಧನೆಗಳು ಮತ್ತು ಷರತ್ತುಗಳು' },
  refund: { en: 'Refund & Cancellation Policy', kn: 'ಮರುಪಾವತಿ ಮತ್ತು ರದ್ದತಿ ನೀತಿ' },
  'recently-viewed': { en: 'Recently Viewed', kn: 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದ್ದವು' },
  tickets: { en: 'My Support Tickets', kn: 'ನನ್ನ ದೂರು ಟಿಕೆಟ್‌ಗಳು' },
};

interface EnrichedRecentItem extends RecentlyViewedEntry {
  imageUrl?: string;
  sellingPrice?: number;
  unit?: string;
}

export default function AccountSectionPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const params = useParams<{ section: string }>();
  const section = params.section;
  const { user, ready: authReady } = useAuthSession();
  const uid = authReady ? user?.uid : undefined;
  const [recentItems, setRecentItems] = useState<EnrichedRecentItem[]>([]);

  useEffect(() => {
    if (section !== 'recently-viewed') return;
    let active = true;

    const loadRecentWithLivePrices = async () => {
      const entries = readRecentlyViewed(uid);
      if (!active) return;
      setRecentItems(entries);
      if (entries.length === 0) return;

      const catalog = await fetchCityCatalogWithIndexedDB('shiggaon').catch(() => null);
      const byId = new Map((catalog?.items || []).map((it) => [it.id, it]));

      const missingIds = Array.from(
        new Set(entries.filter((e) => !byId.has(e.itemId)).map((e) => e.itemId))
      ).slice(0, 25);
      const batchItemMap = new Map<
        string,
        {
          imageUrl?: string;
          sellingPrice?: number;
          unit?: string;
          name?: { en?: string; kn?: string };
        }
      >();
      if (missingIds.length > 0) {
        try {
          const res = await fetch('/api/v1/catalog/items/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ itemIds: missingIds }),
          });
          if (res.ok) {
            const payload = (await res.json()) as {
              items?: Array<{
                id: string;
                imageUrl?: string;
                sellingPrice?: number;
                unit?: string;
                name?: { en?: string; kn?: string };
              }>;
            };
            for (const item of payload.items || []) {
              batchItemMap.set(item.id, item);
            }
          }
        } catch {
          // keep local snapshot values
        }
      }

      const enriched = entries.map((entry): EnrichedRecentItem => {
        const cached = byId.get(entry.itemId);
        if (cached) {
          return {
            ...entry,
            nameEn: cached.nameEn || entry.nameEn,
            nameKn: cached.nameKn || entry.nameKn,
            imageUrl: cached.imageUrl,
            sellingPrice: cached.sellingPrice,
            unit: cached.unit,
          };
        }
        const live = batchItemMap.get(entry.itemId);
        if (!live) return entry;
        return {
          ...entry,
          nameEn: live.name?.en || entry.nameEn,
          nameKn: live.name?.kn || entry.nameKn,
          imageUrl: live.imageUrl,
          sellingPrice: typeof live.sellingPrice === 'number' ? live.sellingPrice : undefined,
          unit: live.unit,
        };
      });
      if (active) setRecentItems(enriched);
    };

    const sync = () => void loadRecentWithLivePrices();
    queueMicrotask(sync);
    window.addEventListener(RECENTLY_VIEWED_EVENT, sync);
    return () => {
      active = false;
      window.removeEventListener(RECENTLY_VIEWED_EVENT, sync);
    };
  }, [section, uid]);

  const title = copy[section]?.[locale] || (isKn ? 'ಖಾತೆ ವಿಭಾಗ' : 'Account Section');
  const isProfile = section === 'profile';
  const isSettings = section === 'settings';
  const isNotifications = section === 'notifications';
  const isPolicySection = isPolicySectionSlug(section);
  const unavailable =
    section !== 'recently-viewed' &&
    section !== 'tickets' &&
    !isProfile &&
    !isSettings &&
    !isNotifications &&
    !isPolicySection;

  return (
    <div className="hd-smart-bg min-h-screen pb-24">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <SmartBackButton
            label={isKn ? 'ಹಿಂದಕ್ಕೆ' : 'Back'}
          />
          <span className="text-xs font-bold text-slate-500 dark:text-slate-400">{title}</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="hd-eyebrow">
              {isPolicySection ? (isKn ? 'ಮಾಹಿತಿ & ನೀತಿಗಳು' : 'Info & Policies') : isKn ? 'ಖಾತೆ' : 'Account'}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-950 dark:text-slate-50">{title}</h1>
          </div>
          {section === 'recently-viewed' && recentItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearRecentlyViewed(uid);
                setRecentItems([]);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isKn ? 'ಎಲ್ಲಾ ಅಳಿಸಿ' : 'Clear all'}
            </button>
          )}
        </div>

        {section === 'recently-viewed' ? (
          recentItems.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center">
              <Clock3 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 font-bold text-slate-800 dark:text-slate-200">{isKn ? 'ಇನ್ನೂ ನೋಡಿದ ಉತ್ಪನ್ನಗಳಿಲ್ಲ.' : 'No recently viewed products yet.'}</p>
              <Link href={`/${locale}`} className="mt-4 inline-flex rounded-xl bg-[#F59E0B] px-4 py-2.5 text-sm font-bold text-[#1E3A8A]">
                {isKn ? 'ಖರೀದಿ ಪ್ರಾರಂಭಿಸಿ' : 'Start shopping'}
              </Link>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {recentItems.map((item) => {
                const label = sanitizeCustomerDisplayLabel(
                  (isKn ? item.nameKn : item.nameEn) || item.nameEn,
                  isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
                );
                return (
                  <div
                    key={`${item.storeId}:${item.itemId}`}
                    className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xs"
                  >
                    <Link
                      href={`/${locale}/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.itemId)}`}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <HyloShimmerImage
                        src={item.imageUrl}
                        fallbackSrc="/assets/placeholders/products/default-product.svg"
                        alt={label}
                        className="h-14 w-14 shrink-0 rounded-xl bg-slate-50 dark:bg-slate-800/80"
                        imgClassName="object-contain p-1"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{label}</p>
                        <div className="mt-0.5 flex items-center gap-2 text-xs">
                          {typeof item.sellingPrice === 'number' && (
                            <span className="font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
                              ₹{item.sellingPrice}
                            </span>
                          )}
                          {item.unit && <span className="text-slate-500 dark:text-slate-400">{item.unit}</span>}
                        </div>
                      </div>
                      <ExternalLink className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                    </Link>
                    <button
                      type="button"
                      aria-label={isKn ? `${label} ತೆಗೆಯಿರಿ` : `Remove ${label}`}
                      onClick={() => {
                        removeRecentlyViewed(uid, item.storeId, item.itemId);
                        setRecentItems((prev) =>
                          prev.filter((x) => !(x.storeId === item.storeId && x.itemId === item.itemId))
                        );
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/35 hover:text-rose-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : isProfile ? (
          <div className="mt-6 space-y-5">
            {user ? (
              <CustomerProfileEditor locale={locale} />
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ನಿಮ್ಮ ಪ್ರೊಫೈಲ್ ಸಂಪಾದಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign in to edit your profile'}
                </p>
                <Link
                  href={createSignInHref(locale, `/${locale}/account/profile`)}
                  className="mt-4 inline-flex rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B]"
                >
                  {isKn ? 'ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign In'}
                </Link>
              </div>
            )}
          </div>
        ) : isSettings ? (
          <div className="mt-6 space-y-5">
            {/* 1. Appearance */}
            <section className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:p-5">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  {isKn ? '1. ನೋಟ & ಥೀಮ್' : '1. Appearance'}
                </h2>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100 sm:text-sm">
                    {isKn ? 'ಪ್ರದರ್ಶನ ಮೋಡ್' : 'Display Mode'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isKn ? 'ಬೆಳಕು ಅಥವಾ ಗಾಢ ಥೀಮ್ ಆಯ್ಕೆಮಾಡಿ' : 'Choose Light or Dark mode'}
                  </p>
                </div>
                <ThemeModeSwitch locale={locale} variant="segmented" />
              </div>
              <SmartBackgroundSelector portal="customer" locale={locale} />
            </section>

            {/* 2. Language */}
            <section className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                    <h2 className="text-sm font-extrabold text-slate-950 dark:text-slate-50">
                      {isKn ? '2. ಭಾಷೆ' : '2. Language'}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isKn ? 'ಇಂಗ್ಲಿಷ್ ಅಥವಾ ಕನ್ನಡ ಆಯ್ಕೆಮಾಡಿ' : 'Switch between English and ಕನ್ನಡ'}
                  </p>
                </div>
                <LanguageSwitcher />
              </div>
            </section>

            {/* 3. Refer & Earn (with Terms & Conditions) */}
            {user && (
              <div className="space-y-2">
                <h2 className="px-0.5 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                  {isKn ? '3. ರೇಫರ್ & ಗಳಿಸಿ' : '3. Refer & Earn'}
                </h2>
                <CustomerReferralCard locale={locale} />
              </div>
            )}

            {/* 4. Notifications */}
            <section className="space-y-2">
              <h2 className="px-0.5 text-sm font-extrabold text-slate-950 dark:text-slate-50">
                {user
                  ? isKn ? '4. ಅಧಿಸೂಚನೆಗಳು' : '4. Notifications'
                  : isKn ? '3. ಅಧಿಸೂಚನೆಗಳು' : '3. Notifications'}
              </h2>
              {user ? (
                <NotificationPreferencesPanel portal="customer" />
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ಅಧಿಸೂಚನೆ ಆದ್ಯತೆಗಳನ್ನು ನಿರ್ವಹಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign in to manage notification preferences'}
                  </p>
                  <Link
                    href={createSignInHref(locale, `/${locale}/account/settings`)}
                    className="mt-4 inline-flex rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B]"
                  >
                    {isKn ? 'ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign In'}
                  </Link>
                </div>
              )}
            </section>
          </div>
        ) : isNotifications ? (
          <div className="mt-6 space-y-5">
            {user ? (
              <NotificationPreferencesPanel portal="customer" />
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ಅಧಿಸೂಚನೆ ಆದ್ಯತೆಗಳನ್ನು ನಿರ್ವಹಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign in to manage notification preferences'}
                </p>
                <Link
                  href={createSignInHref(locale, `/${locale}/account/${section}`)}
                  className="mt-4 inline-flex rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B]"
                >
                  {isKn ? 'ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign In'}
                </Link>
              </div>
            )}
          </div>
        ) : section === 'tickets' ? (
          <div className="mt-6 space-y-4">
            {user ? (
              <TicketsBoard portal="customer" locale={locale} compact />
            ) : (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn
                    ? 'ನಿಮ್ಮ ಬೆಂಬಲ ಟಿಕೆಟ್‌ಗಳನ್ನು ನೋಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ'
                    : 'Sign in to view and reply to your support tickets'}
                </p>
                <Link
                  href={createSignInHref(locale, `/${locale}/account/tickets`)}
                  className="mt-4 inline-flex rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-bold text-[#F59E0B]"
                >
                  {isKn ? 'ಸೈನ್ ಇನ್ ಮಾಡಿ' : 'Sign In'}
                </Link>
              </div>
            )}
          </div>
        ) : isPolicySection ? (
          <PolicySupportView section={section} locale={locale} />
        ) : (
          <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
            {unavailable && (
              <>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ಈ ವೈಶಿಷ್ಟ್ಯವನ್ನು ಸದ್ಯಕ್ಕೆ ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ.' : 'This feature is coming soon.'}
                </p>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  {isKn
                    ? 'ನಿಮ್ಮ ಖಾತೆಯ ಈ ವಿಭಾಗವನ್ನು ನಮ್ಮ ತಂಡ ಶೀಘ್ರದಲ್ಲಿಯೇ ಸಕ್ರಿಯಗೊಳಿಸುತ್ತದೆ.'
                    : 'The Hylodirect team is preparing this account section.'}
                </p>
                <Link href={`/${locale}/account`} className="mt-5 inline-flex rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-sm font-bold text-[#1E3A8A] dark:text-blue-300">
                  {isKn ? 'ಖಾತೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to account'}
                </Link>
              </>
            )}
          </div>
        )}
      </main>

      <CustomerBottomDock locale={locale} activeTab="account" user={user} userRole={user?.role || 'customer'} />
    </div>
  );
}
