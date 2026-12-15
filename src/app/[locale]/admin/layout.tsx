'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';

function HyloDirectShieldLogo() {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-10 w-10 shrink-0"
      aria-hidden="true"
    >
      <path
        d="M20 3L6 8.6V19.2C6 28.4 11.97 36.88 20 39C28.03 36.88 34 28.4 34 19.2V8.6L20 3Z"
        fill="#1E3A8A"
      />
      <path
        d="M20 5.6L8.5 10.2V19.1C8.5 26.85 13.43 34.02 20 35.95C26.57 34.02 31.5 26.85 31.5 19.1V10.2L20 5.6Z"
        stroke="#F59E0B"
        strokeWidth="1.5"
      />
      <path
        d="M14.2 20.2L18.1 24.1L26.5 14.8"
        stroke="#F59E0B"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M9.5 25.5C13.5 28.8 23.5 29.2 31.2 22.8"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const locale = (params?.locale as string) || 'en';

  useEffect(() => {
    const unsub = onAuthStateChanged(clientAuth, (u) => {
      setUser(u);
      setChecking(false);
    });
    return () => unsub();
  }, []);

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
    await signOut(clientAuth);
    router.push(`/${locale}`);
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-xs font-medium text-slate-500">
        Loading HyloDirect Admin Console...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3.5 py-3 sm:px-6">
          {/* Left Brand Lockup */}
          <div className="flex min-w-0 items-center gap-2.5">
            <HyloDirectShieldLogo />
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  HyloDirect
                </span>
              </div>
              <p className="text-xs font-bold text-[#D97706] leading-tight">
                Admin Console
              </p>
              {user?.email && (
                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
              )}
            </div>
          </div>

          {/* Right Language Pill & Sign Out Button */}
          <div className="flex shrink-0 items-center gap-2">
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => switchLocale('en')}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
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
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  locale === 'kn'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {'\u0C95\u0CA8\u0CCD\u0CA8\u0CA1'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl pb-10">{children}</main>
    </div>
  );
}