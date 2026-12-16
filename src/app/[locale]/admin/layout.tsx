'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const locale = (params?.locale as string) || 'en';

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, (u) => {
      if (!u) {
        setUser(null);
        setChecking(false);
        router.replace(`/${locale}`);
        return;
      }
      setUser(u);
      setChecking(false);
    });

    // Defeat mobile browser bfcache (Back-Forward Cache) after logout
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted || !clientAuth.currentUser) {
        setUser(null);
        window.location.replace(`/${locale}`);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !clientAuth.currentUser) {
        setUser(null);
        window.location.replace(`/${locale}`);
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unsub();
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [locale, router]);

  const switchLocale = (targetLocale: 'en' | 'kn') => {
    if (targetLocale === locale) return;
    const segments = pathname.split('/');
    if (segments[1] === 'en' || segments[1] === 'kn') {
      segments[1] = targetLocale;
    } else {
      segments.splice(1, 0, targetLocale);
    }
    router.push(segments.join('/') || `/${targetLocale}/admin`);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut(clientAuth);
    } finally {
      setUser(null);
      // Full replace wipes in-memory React state and evicts /admin from history
      window.location.replace(`/${locale}`);
    }
  };

  if (checking || signingOut || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-medium text-slate-500">
        {signingOut ? 'Signing out...' : 'Verifying admin session...'}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <HyloDirectLogo className="h-9 w-9 shrink-0 sm:h-10 sm:w-10" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-[#1E3A8A] sm:text-lg">
                  Hylo<span className="text-[#F59E0B]">Direct</span>
                </span>
                <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[#1E3A8A]">
                  Admin
                </span>
              </div>
              {user.email && (
                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => switchLocale('en')}
                className={`rounded-lg px-2 py-1 font-semibold transition ${
                  locale === 'en'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                EN
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => switchLocale('kn')}
                className={`rounded-lg px-2 py-1 font-semibold transition ${
                  locale === 'kn'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                ಕನ್ನಡ
              </button>
            </div>

            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl pb-28">{children}</main>
    </div>
  );
}
