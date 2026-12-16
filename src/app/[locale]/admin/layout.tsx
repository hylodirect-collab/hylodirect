'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { LogOut, DoorOpen, X } from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';

type ActiveModal = 'none' | 'logout' | 'exit';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');

  const activeModalRef = useRef<ActiveModal>('none');
  const guardArmedRef = useRef(false);
  const exitingRef = useRef(false);

  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const locale = (params?.locale as string) || 'en';

  useEffect(() => {
    activeModalRef.current = activeModal;
  }, [activeModal]);

  const armHistoryGuard = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.history.pushState({ hyloAdminGuard: true }, '', window.location.href);
    guardArmedRef.current = true;
  }, []);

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

      if (!guardArmedRef.current) {
        armHistoryGuard();
      }
    });

    // Intelligent Back button interceptor
    const handlePopState = () => {
      if (exitingRef.current) return;

      if (!clientAuth.currentUser) {
        window.location.replace(`/${locale}`);
        return;
      }

      // If any modal is open, Back dismisses it and re-arms the guard
      if (activeModalRef.current !== 'none') {
        setActiveModal('none');
        armHistoryGuard();
        return;
      }

      // Step back to Home workspace first if on a secondary tab
      const backEvent = new CustomEvent('hylo:admin-back', { cancelable: true });
      window.dispatchEvent(backEvent);

      // Re-arm sentinel so Back never wanders through old path history
      armHistoryGuard();

      // Already on Home workspace -> prompt Exit App (without logging out)
      if (!backEvent.defaultPrevented) {
        setActiveModal('exit');
      }
    };

    // Defeat mobile browser bfcache after logout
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

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unsub();
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [locale, router, armHistoryGuard]);

  const switchLocale = (targetLocale: 'en' | 'kn') => {
    if (targetLocale === locale) return;
    const segments = pathname.split('/');
    if (segments[1] === 'en' || segments[1] === 'kn') {
      segments[1] = targetLocale;
    } else {
      segments.splice(1, 0, targetLocale);
    }
    router.replace(segments.join('/') || `/${targetLocale}/admin`);
  };

  // Sign Out button modal action: logout and navigate to homepage
  const handleConfirmLogout = async () => {
    setSigningOut(true);
    setActiveModal('none');
    try {
      await signOut(clientAuth);
    } finally {
      setUser(null);
      window.location.replace(`/${locale}`);
    }
  };

  // Back button modal action: exit app cleanly without logging out
  const handleConfirmExitApp = () => {
    exitingRef.current = true;
    setActiveModal('none');
    // Attempt native PWA close; fallback to stepping past the sentinel out of the app
    window.close();
    window.history.go(-2);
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
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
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
              onClick={() => setActiveModal('logout')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl pb-24">{children}</main>

      {/* Modal 1: Sign Out Confirmation (triggered by Sign Out button) */}
      {activeModal === 'logout' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-[#F59E0B]" />
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                    <LogOut className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 id="logout-modal-title" className="text-base font-extrabold text-slate-900">
                      Sign out of Admin?
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      You will be redirected to the homepage.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  aria-label="Close"
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleConfirmLogout}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-rose-700 disabled:opacity-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Log Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Exit App Confirmation (triggered by Back button on Home tab) */}
      {activeModal === 'exit' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={() => setActiveModal('none')}
        >
          <div
            className="w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-1.5 w-full bg-[#1E3A8A]" />
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#1E3A8A]">
                    <DoorOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 id="exit-modal-title" className="text-base font-extrabold text-slate-900">
                      Exit HyloDirect?
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Your admin session will stay signed in.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  aria-label="Close"
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveModal('none')}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  Stay
                </button>
                <button
                  type="button"
                  onClick={handleConfirmExitApp}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-bold text-[#F59E0B] shadow-2xs transition hover:bg-[#1E3A8A]/95"
                >
                  <DoorOpen className="h-3.5 w-3.5" />
                  Exit App
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
