'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  Heart,
  PackageCheck,
  RotateCcw,
  TicketPercent,
  X,
} from 'lucide-react';
import { useAppLaunch } from '@/components/common/AppLaunchOrchestrator';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { getSafeReturnPath } from '@/lib/auth/return-to';

const DISMISS_STORAGE_KEY = 'hd_guest_login_prompt_v1';
const SESSION_GUEST_KEY = 'hylodirect_guest_mode';
const COOLDOWN_MS = 24 * 60 * 60 * 1000;
const DEEP_LINK_PARAMS = ['q', 'category', 'store', 'item', 'product', 'checkout'];

interface GuestLoginPromptModalProps {
  locale: 'en' | 'kn';
  authReady: boolean;
  isAuthenticated: boolean;
  blocked?: boolean;
  returnTo: string;
}

function isCooldownActive(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (window.sessionStorage.getItem(SESSION_GUEST_KEY) === '1') {
      return true;
    }
    const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { dismissedAt?: unknown };
    if (typeof parsed?.dismissedAt !== 'number') return false;
    return Date.now() - parsed.dismissedAt < COOLDOWN_MS;
  } catch {
    return false;
  }
}

function persistDismissal(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DISMISS_STORAGE_KEY,
      JSON.stringify({ dismissedAt: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
  try {
    window.sessionStorage.setItem(SESSION_GUEST_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.hasAttribute('aria-hidden') && el.offsetParent !== null);
}

export function GuestLoginPromptModal({
  locale,
  authReady,
  isAuthenticated,
  blocked = false,
  returnTo,
}: GuestLoginPromptModalProps) {
  const t = useTranslations('guestLoginPrompt');
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { launchActive } = useAppLaunch();

  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const primaryCtaRef = useRef<HTMLAnchorElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  const isDirectCustomerHome =
    (pathname === `/${locale}` || pathname === `/${locale}/`) &&
    !/\/(vendor|seller|partner|admin)(\/|$)/.test(pathname) &&
    !DEEP_LINK_PARAMS.some((key) => {
      const value = searchParams.get(key);
      return Boolean(value && value.trim());
    });

  useEffect(() => {
    if (isAuthenticated) {
      try {
        window.localStorage.removeItem(DISMISS_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      queueMicrotask(() => setOpen(false));
      return;
    }

    if (!mounted || !authReady || launchActive || blocked || !isDirectCustomerHome) {
      return;
    }

    if (isCooldownActive()) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (!isCooldownActive()) {
        restoreFocusRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setOpen(true);
      }
    }, 450);

    return () => window.clearTimeout(timer);
  }, [authReady, blocked, isAuthenticated, isDirectCustomerHome, launchActive, mounted]);

  const dismiss = useCallback(() => {
    persistDismissal();
    setOpen(false);
    const prev = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (prev && prev.isConnected) {
      window.setTimeout(() => prev.focus({ preventScroll: true }), 0);
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      primaryCtaRef.current?.focus({ preventScroll: true });
    }, 20);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = getFocusableElements(panelRef.current);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey) {
        if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !panelRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [dismiss, open]);

  if (!mounted || !open || isAuthenticated || !authReady) {
    return null;
  }

  const safeDest = getSafeReturnPath(returnTo, locale) || `/${locale}`;
  const signInHref = `/${locale}/login?returnTo=${encodeURIComponent(safeDest)}`;

  const perks = [
    { key: 'perk1', icon: Heart, label: t('perk1') },
    { key: 'perk2', icon: PackageCheck, label: t('perk2') },
    { key: 'perk3', icon: TicketPercent, label: t('perk3') },
    { key: 'perk4', icon: RotateCcw, label: t('perk4') },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/55 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-login-prompt-title"
        aria-describedby="guest-login-prompt-desc"
        className="hd-sticky-enter-bottom relative max-h-[90svh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200/90 bg-white px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:rounded-3xl sm:p-6"
      >
        {/* Top Grab Handle (mobile visual cue) */}
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden"
        />

        {/* Top-right Close Button */}
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('closeAria')}
          className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white dark:focus-visible:ring-[#F59E0B]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Brand Header */}
        <div className="flex items-center gap-2.5 pr-11">
          <HyloDirectLogo className="h-9 w-9 shrink-0" />
          <span className="text-xs font-extrabold tracking-wide text-[#1E3A8A] uppercase dark:text-blue-300">
            {t('eyebrow')}
          </span>
        </div>

        {/* Copy */}
        <h2
          id="guest-login-prompt-title"
          className="mt-3 text-lg font-black leading-snug tracking-tight text-slate-950 dark:text-slate-50 sm:text-xl"
        >
          {t('title')}
        </h2>
        <p
          id="guest-login-prompt-desc"
          className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm"
        >
          {t('subtitle')}
        </p>

        {/* Perks List */}
        <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {perks.map(({ key, icon: Icon, label }) => (
            <li
              key={key}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] dark:bg-blue-500/20 dark:text-blue-300">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="leading-snug">{label}</span>
            </li>
          ))}
        </ul>

        {/* Actions */}
        <div className="mt-5 space-y-2.5">
          <Link
            ref={primaryCtaRef}
            href={signInHref}
            onClick={() => {
              persistDismissal();
              setOpen(false);
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] focus-visible:ring-offset-2 dark:bg-[#F59E0B] dark:text-slate-950 dark:hover:bg-amber-400"
          >
            <span>{t('primaryCta')}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>

          <button
            type="button"
            onClick={dismiss}
            className="flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:ring-[#F59E0B]"
          >
            {t('skipCta')}
          </button>

          <p className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {t('skipHint')}
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
