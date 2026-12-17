'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useParams } from 'next/navigation';
import { ArrowLeft, Clock3, ExternalLink } from 'lucide-react';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';

export type RecentlyViewedItem = {
  storeId: string;
  itemId: string;
  nameEn: string;
  nameKn: string;
  viewedAt: string;
};

const RECENTLY_VIEWED_KEY = 'hylodirect_recently_viewed_v1';

const copy: Record<string, { en: string; kn: string }> = {
  notifications: { en: 'Notifications', kn: 'ಅಧಿಸೂಚನೆಗಳು' },
  settings: { en: 'Settings', kn: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' },
  help: { en: 'Help & Support', kn: 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' },
  contact: { en: 'Contact Us', kn: 'ನಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಿ' },
  faq: { en: 'Frequently Asked Questions', kn: 'ಪದೇ ಪದೇ ಕೇಳುವ ಪ್ರಶ್ನೆಗಳು' },
  privacy: { en: 'Privacy Policy', kn: 'ಗೌಪ್ಯತಾ ನೀತಿ' },
  terms: { en: 'Terms & Conditions', kn: 'ನಿಬಂಧನೆಗಳು ಮತ್ತು ಷರತ್ತುಗಳು' },
  'recently-viewed': { en: 'Recently Viewed', kn: 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದ್ದವು' },
};

export default function AccountSectionPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const params = useParams<{ section: string }>();
  const section = params.section;
  const { user } = useAuthSession();
  const [recentItems, setRecentItems] = useState<RecentlyViewedItem[]>([]);

  useEffect(() => {
    if (section !== 'recently-viewed') return;
    queueMicrotask(() => {
      try {
        const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
        if (!raw) {
          setRecentItems([]);
          return;
        }
        const parsed = JSON.parse(raw) as RecentlyViewedItem[];
        setRecentItems(Array.isArray(parsed) ? parsed.slice(0, 20) : []);
      } catch {
        setRecentItems([]);
      }
    });
  }, [section]);

  const title = copy[section]?.[locale] || (isKn ? 'ಖಾತೆ ವಿಭಾಗ' : 'Account Section');
  const unavailable = section !== 'recently-viewed';

  return (
    <div className="min-h-screen bg-[var(--hd-canvas)] pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <Link href={`/${locale}/account`} className="inline-flex items-center gap-2 text-sm font-bold text-[#1E3A8A]">
            <ArrowLeft className="h-4 w-4" />
            {isKn ? 'ಖಾತೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to account'}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <p className="hd-eyebrow">{isKn ? 'ಖಾತೆ' : 'Account'}</p>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-950">{title}</h1>

        {section === 'recently-viewed' ? (
          recentItems.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center">
              <Clock3 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 font-bold text-slate-800">{isKn ? 'ಇನ್ನೂ ನೋಡಿದ ಉತ್ಪನ್ನಗಳಿಲ್ಲ.' : 'No recently viewed products yet.'}</p>
              <Link href={`/${locale}`} className="mt-4 inline-flex rounded-xl bg-[#F59E0B] px-4 py-2.5 text-sm font-bold text-[#1E3A8A]">
                {isKn ? 'ಖರೀದಿ ಪ್ರಾರಂಭಿಸಿ' : 'Start shopping'}
              </Link>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {recentItems.map((item) => (
                <Link
                  key={`${item.storeId}:${item.itemId}`}
                  href={`/${locale}/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.itemId)}`}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-sm font-bold text-slate-800"
                >
                  <span>{isKn ? item.nameKn : item.nameEn}</span>
                  <ExternalLink className="h-4 w-4 text-[#1E3A8A]" />
                </Link>
              ))}
            </div>
          )
        ) : (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
            {unavailable && (
              <>
                <p className="text-sm font-bold text-slate-900">
                  {isKn ? 'ಈ ವೈಶಿಷ್ಟ್ಯವನ್ನು ಸದ್ಯಕ್ಕೆ ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ.' : 'This feature is coming soon.'}
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  {isKn
                    ? 'ನಿಮ್ಮ ಖಾತೆಯ ಈ ವಿಭಾಗವನ್ನು ನಮ್ಮ ತಂಡ ಶೀಘ್ರದಲ್ಲಿಯೇ ಸಕ್ರಿಯಗೊಳಿಸುತ್ತದೆ.'
                    : 'The Hylodirect team is preparing this account section.'}
                </p>
                <Link href={`/${locale}/account`} className="mt-5 inline-flex rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-[#1E3A8A]">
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
