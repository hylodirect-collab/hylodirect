'use client';

import { useEffect } from 'react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { AddressManager } from '@/components/customer/AddressManager';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { createSignInHref } from '@/lib/auth/return-to';

export default function AccountAddressesPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user, ready: authReady } = useAuthSession();

  useEffect(() => {
    if (authReady && !user) {
      router.replace(createSignInHref(locale, `/${locale}/account/addresses`));
    }
  }, [authReady, locale, router, user]);

  return (
    <div className="hd-smart-bg min-h-screen pb-24">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <SmartBackButton
            fallbackHref={`/${locale}`}
            label={isKn ? 'ಹಿಂದಕ್ಕೆ' : 'Back'}
          />
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        <div>
          <p className="hd-eyebrow">{isKn ? 'ಖಾತೆ ನಿರ್ವಹಣೆ' : 'Account Management'}</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 dark:text-slate-50">
            {isKn ? 'ನನ್ನ ವಿಳಾಸಗಳು' : 'My Addresses'}
          </h1>
        </div>

        <AddressManager locale={locale} />
      </main>

      <CustomerBottomDock
        locale={locale}
        activeTab="account"
        user={user}
        userRole={user?.role || 'customer'}
      />
    </div>
  );
}
