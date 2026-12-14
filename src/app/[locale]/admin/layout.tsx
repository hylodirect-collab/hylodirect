'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { ShieldCheck, LogOut } from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  const router = useRouter();
  const t = useTranslations('admin');
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, async (user) => {
      if (!user) {
        router.replace(`/${locale}/login`);
        return;
      }
      const tokenResult = await user.getIdTokenResult(true);
      if (tokenResult.claims.role !== 'admin') {
        router.replace(`/${locale}`);
        return;
      }
      setAdminEmail(user.email ?? '');
      setAuthorized(true);
    });
    return () => unsub();
  }, [locale, router]);

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Verifying Admin access...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#1E3A8A]">{t('portalTitle')}</h1>
              <p className="text-xs text-slate-500">{adminEmail}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={async () => {
                await signOut(clientAuth);
                router.replace(`/${locale}/login`);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('signOut')}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl p-4 sm:p-6">{children}</main>
    </div>
  );
}