'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Flame,
  HelpCircle,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  PauseCircle,
  Rocket,
  ShieldCheck,
  Smartphone,
  Store,
  Timer,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import {
  HyloFullPageLoader,
  HyloVerificationStageLoader,
  type HyloVerificationStage,
} from '@/components/common/HyloLoaders';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import {
  MobileOtpWidget,
  type OtpStageMeta,
  type OtpVerifiedPayload,
} from '@/components/vendor/MobileOtpWidget';
import {
  SellerAuthInfoSheet,
  type SellerInfoSheetTab,
} from '@/components/vendor/SellerAuthInfoSheet';
import { SellerOnboardingWizard } from '@/components/vendor/SellerOnboardingWizard';
import { apiFetch } from '@/lib/api/client';
import { mapAuthError } from '@/lib/auth/auth-errors';
import { clientAuth } from '@/lib/firebase/client';
import { getHyloMessage } from '@/lib/messages/catalog';
import { captureReferralCodeFromQuery, registerPendingReferralIfPresent } from '@/lib/referrals/client';
import { getClaimedLeadPrefill, saveClaimedLeadPrefill } from '@/lib/leads/claim-client';
import type { ClaimedLeadPrefill } from '@/types/seller-lead';

type AuthEntryTab = 'seller' | 'owner';
type OwnerAuthMode = 'signin' | 'signup';

const HERO_IMAGE_PATH = '/images/seller-login-hero.webp';

function GoogleGIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  );
}

function SellerHeroMedia({ fallbackTag }: { fallbackTag: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={fallbackTag}
        className="relative flex aspect-[16/9] w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#1E3A8A] via-[#1D4ED8] to-[#047857] px-5 py-6 text-center text-white"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-[#F59E0B]/25 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -left-10 h-36 w-36 rounded-full bg-[#10B981]/25 blur-2xl"
        />
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-xs">
          <Store className="h-7 w-7 text-[#FCD34D]" aria-hidden="true" />
        </div>
        <p className="relative mt-3 text-sm font-semibold tracking-wide text-white/95">
          {fallbackTag}
        </p>
      </div>
    );
  }

  return (
    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#14295F] sm:aspect-[16/9]">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-gradient-to-br from-slate-700/60 via-[#1E3A8A]/70 to-slate-800/70"
        />
      )}
      <img
        src={HERO_IMAGE_PATH}
        alt=""
        loading="eager"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover object-top transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#14295F] via-[#14295F]/65 to-transparent"
      />
    </div>
  );
}

function getSafeVendorNext(rawNext: string | null, locale: 'en' | 'kn'): string | null {
  if (!rawNext) return null;
  if (
    rawNext.startsWith('/') &&
    !rawNext.startsWith('//') &&
    !rawNext.includes('\\') &&
    !/[\u0000-\u001f]/.test(rawNext)
  ) {
    try {
      const dest = new URL(rawNext, 'https://hylodirect.invalid');
      if (
        dest.origin === 'https://hylodirect.invalid' &&
        (dest.pathname === `/${locale}` || dest.pathname.startsWith(`/${locale}/`)) &&
        dest.pathname !== `/${locale}/vendor` &&
        dest.pathname !== `/${locale}/login`
      ) {
        return `${dest.pathname}${dest.search}${dest.hash}`;
      }
    } catch {
      return null;
    }
  }
  return null;
}

type SellerBannerState =
  | { type: 'idle' }
  | { type: 'error' | 'info'; message: string };

export function StoreOwnerAuthPortal({ forceOnboardingView = false }: { forceOnboardingView?: boolean }) {
  const locale = useLocale() as 'en' | 'kn';
  const t = useTranslations('sellerAuth');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready, completeFirebaseSignIn, completeCustomTokenSignIn, logout } = useAuthSession();

  const initialTab: AuthEntryTab =
    searchParams.get('entry') === 'owner' ? 'owner' : 'seller';
  const initialMode: OwnerAuthMode =
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin';
  const safeNext = getSafeVendorNext(searchParams.get('next'), locale);
  const rawRefParam = searchParams.get('ref');
  const leadIdParam = searchParams.get('leadId');
  const placeIdParam = searchParams.get('placeId');
  const expParam = searchParams.get('exp');
  const sigParam = searchParams.get('sig');

  const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);
  const [claimedStoreName, setClaimedStoreName] = useState<string | null>(null);
  const [banner, setBanner] = useState<SellerBannerState>({ type: 'idle' });

  // Verify signed lead-claim links directly on canonical /vendor (absorbed from legacy /partner)
  useEffect(() => {
    if (!leadIdParam || !expParam || !sigParam) {
      const prefill = getClaimedLeadPrefill();
      if (!prefill?.name) return;
      queueMicrotask(() => setClaimedStoreName(prefill.name));
      return;
    }

    let active = true;
    void fetch('/api/v1/partner/claim-lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadId: leadIdParam,
        placeId: placeIdParam || '',
        exp: Number(expParam),
        sig: sigParam,
      }),
    })
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          prefill?: ClaimedLeadPrefill;
          error?: string;
        } | null;
        if (!active) return;
        if (res.ok && json?.ok && json.prefill) {
          saveClaimedLeadPrefill(json.prefill);
          setClaimedStoreName(json.prefill.name);
        } else {
          setBanner({
            type: 'error',
            message: json?.error || 'Could not verify this store claim link.',
          });
        }
      })
      .catch(() => {
        if (active) {
          setBanner({
            type: 'error',
            message: 'Could not verify this store claim link right now.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [leadIdParam, placeIdParam, expParam, sigParam]);

  useEffect(() => {
    const code = captureReferralCodeFromQuery(rawRefParam);
    if (!code) return;
    queueMicrotask(() => {
      setCapturedRefCode(code);
    });
    if (user) {
      void registerPendingReferralIfPresent();
    }
  }, [rawRefParam, user]);

  const [entryTab, setEntryTab] = useState<AuthEntryTab>(initialTab);
  const [ownerMode, setOwnerMode] = useState<OwnerAuthMode>(initialMode);
  const [activeInfoSheet, setActiveInfoSheet] = useState<SellerInfoSheetTab>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authStage, setAuthStage] = useState<string | null>(null);
  const [verifyStage, setVerifyStage] = useState<HyloVerificationStage | null>(null);
  const [verifyStageMeta, setVerifyStageMeta] = useState<OtpStageMeta | undefined>(undefined);

  const [checkingStoreState, setCheckingStoreState] = useState(false);
  const [showOnboardingWizard, setShowOnboardingWizard] = useState(forceOnboardingView);
  const [newSellerReadyCard, setNewSellerReadyCard] = useState(false);
  const otpFlowActiveRef = useRef(false);
  const authCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!ready || !user || forceOnboardingView || otpFlowActiveRef.current) return;

    let active = true;
    const inspectSellerStatus = async () => {
      setCheckingStoreState(true);
      try {
        const res = await apiFetch('/api/v1/seller/onboarding');
        if (!res.ok) {
          if (active) setShowOnboardingWizard(true);
          return;
        }
        const data = (await res.json()) as {
          hasStore?: boolean;
          onboarding?: { status?: string };
        };
        if (!active) return;

        const completed =
          Boolean(data.hasStore) ||
          ['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(
            String(data.onboarding?.status || '')
          );

        if (user.experiences?.admin && safeNext) {
          router.replace(safeNext);
          return;
        }

        if (completed && (user.experiences?.storeOwner || user.roles?.includes('vendor'))) {
          router.replace(safeNext || `/${locale}/vendor/dashboard`);
          return;
        }

        setShowOnboardingWizard(true);
      } catch {
        if (active) setShowOnboardingWizard(true);
      } finally {
        if (active) setCheckingStoreState(false);
      }
    };

    void inspectSellerStatus();
    return () => {
      active = false;
    };
  }, [forceOnboardingView, locale, ready, router, safeNext, user]);

  const scrollToRegisterForm = () => {
    setOwnerMode('signup');
    setBanner({ type: 'idle' });
    const card = authCardRef.current;
    if (!card) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    window.setTimeout(() => {
      const target = card.querySelector<HTMLInputElement>('input:not([disabled])');
      target?.focus({ preventScroll: true });
    }, reduced ? 0 : 280);
  };

  const handleOtpLoginSuccess = async (payload: OtpVerifiedPayload) => {
    otpFlowActiveRef.current = true;
    setVerifyStage('resolving_profile');
    let navigatingToDashboard = false;
    try {
      let existingSeller = Boolean(payload.isExistingSeller || payload.hasStore);
      if (payload.firebaseUser) {
        await completeFirebaseSignIn(payload.firebaseUser, {
          requestedRole: 'vendor',
          upgradeToVendor: true,
          profile: { phone: payload.verifiedPhone },
        });
        if (!existingSeller) {
          const onboardingRes = await apiFetch('/api/v1/seller/onboarding').catch(() => null);
          if (onboardingRes?.ok) {
            const obData = (await onboardingRes.json().catch(() => null)) as {
              hasStore?: boolean;
              onboarding?: { status?: string };
            } | null;
            existingSeller =
              Boolean(obData?.hasStore) ||
              ['SUBMITTED', 'VERIFIED', 'PENDING_REVIEW'].includes(
                String(obData?.onboarding?.status || '')
              );
          }
        }
      } else if (payload.customToken) {
        await completeCustomTokenSignIn(payload.customToken, {
          requestedRole: 'vendor',
        });
      } else {
        return;
      }

      if (existingSeller && !forceOnboardingView) {
        navigatingToDashboard = true;
        setVerifyStage('preparing_workspace');
        router.replace(safeNext || `/${locale}/vendor/dashboard`);
        return;
      }
      setNewSellerReadyCard(Boolean(payload.isNewAccount ?? !existingSeller));
      setShowOnboardingWizard(true);
      setVerifyStage(null);
    } finally {
      otpFlowActiveRef.current = false;
      setAuthStage(null);
      if (!navigatingToDashboard) {
        setVerifyStage(null);
      }
    }
  };

  const handleGoogleOwnerAuth = async () => {
    if (googleBusy || busy) return;
    setBanner({ type: 'idle' });
    setGoogleBusy(true);
    setAuthStage(getHyloMessage('google', 'loading', locale));
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(clientAuth, provider);
      setAuthStage(getHyloMessage('auth', 'loading', locale));
      await completeFirebaseSignIn(cred.user, {
        requestedRole: 'vendor',
        upgradeToVendor: true,
      });
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
    } finally {
      setGoogleBusy(false);
      setAuthStage(null);
    }
  };

  const handleEmailOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
    setBanner({ type: 'idle' });

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setBanner({ type: 'error', message: t('errorMissingCreds') });
      return;
    }

    if (ownerMode === 'signup' && !fullName.trim()) {
      setBanner({ type: 'error', message: t('errorMissingName') });
      return;
    }

    setBusy(true);
    setAuthStage(getHyloMessage('auth', 'loading', locale));
    try {
      if (ownerMode === 'signup') {
        const cred = await createUserWithEmailAndPassword(clientAuth, cleanEmail, password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() }).catch(() => undefined);
        }
        await sendEmailVerification(cred.user).catch(() => undefined);
        await completeFirebaseSignIn(cred.user, {
          requestedRole: 'vendor',
          upgradeToVendor: true,
          profile: { fullName: fullName.trim() },
        });
        setBanner({ type: 'info', message: t('verifyEmailSent', { email: cleanEmail }) });
      } else {
        const cred = await signInWithEmailAndPassword(clientAuth, cleanEmail, password);
        await completeFirebaseSignIn(cred.user, {
          requestedRole: 'vendor',
          upgradeToVendor: true,
        });
      }
    } catch (err) {
      const mapped = mapAuthError(err, locale);
      if (mapped.code === 'auth/email-already-in-use') {
        setOwnerMode('signin');
      }
      setBanner({ type: 'error', message: mapped.message });
    } finally {
      setBusy(false);
      setAuthStage(null);
    }
  };

  const handleForgotPassword = async () => {
    setBanner({ type: 'idle' });
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setBanner({ type: 'error', message: t('errorResetEmail') });
      return;
    }
    try {
      await sendPasswordResetEmail(clientAuth, cleanEmail);
      setBanner({ type: 'info', message: t('resetSent', { email: cleanEmail }) });
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
    }
  };

  const phases = [t('phase1'), t('phase2'), t('phase3'), t('phase4')];

  const utilityPills: Array<{
    key: Exclude<SellerInfoSheetTab, null>;
    icon: typeof Crown;
    label: string;
    accent?: boolean;
  }> = [
    { key: 'plans', icon: Crown, label: t('pillPlans'), accent: true },
    { key: 'fees', icon: BadgePercent, label: t('pillFees') },
    { key: 'setup', icon: Rocket, label: t('pillSetup') },
    { key: 'help', icon: HelpCircle, label: t('pillHelp') },
  ];

  const benefits = [
    {
      key: 'b1',
      icon: BadgePercent,
      title: t('b1Title'),
      desc: t('b1Desc'),
      badgeClass:
        'bg-gradient-to-br from-amber-100 via-amber-50 to-orange-100 text-amber-700 ring-amber-200/80 dark:from-amber-900/50 dark:via-amber-950/40 dark:to-orange-950/40 dark:text-amber-300 dark:ring-amber-700/60',
    },
    {
      key: 'b2',
      icon: Zap,
      title: t('b2Title'),
      desc: t('b2Desc'),
      badgeClass:
        'bg-gradient-to-br from-emerald-100 via-emerald-50 to-teal-100 text-emerald-700 ring-emerald-200/80 dark:from-emerald-900/50 dark:via-emerald-950/40 dark:to-teal-950/40 dark:text-emerald-300 dark:ring-emerald-700/60',
    },
    {
      key: 'b3',
      icon: Timer,
      title: t('b3Title'),
      desc: t('b3Desc'),
      badgeClass:
        'bg-gradient-to-br from-blue-100 via-blue-50 to-indigo-100 text-[#1E3A8A] ring-blue-200/80 dark:from-blue-900/50 dark:via-blue-950/40 dark:to-indigo-950/40 dark:text-blue-300 dark:ring-blue-700/60',
    },
    {
      key: 'b4',
      icon: MapPin,
      title: t('b4Title'),
      desc: t('b4Desc'),
      badgeClass:
        'bg-gradient-to-br from-indigo-100 via-indigo-50 to-violet-100 text-indigo-700 ring-indigo-200/80 dark:from-indigo-900/50 dark:via-indigo-950/40 dark:to-violet-950/40 dark:text-indigo-300 dark:ring-indigo-700/60',
    },
    {
      key: 'b5',
      icon: MessageCircle,
      title: t('b5Title'),
      desc: t('b5Desc'),
      badgeClass:
        'bg-gradient-to-br from-teal-100 via-teal-50 to-cyan-100 text-teal-700 ring-teal-200/80 dark:from-teal-900/50 dark:via-teal-950/40 dark:to-cyan-950/40 dark:text-teal-300 dark:ring-teal-700/60',
    },
    {
      key: 'b6',
      icon: PauseCircle,
      title: t('b6Title'),
      desc: t('b6Desc'),
      badgeClass:
        'bg-gradient-to-br from-slate-200 via-slate-100 to-slate-200/80 text-slate-700 ring-slate-300/80 dark:from-slate-700/70 dark:via-slate-800 dark:to-slate-700/60 dark:text-slate-200 dark:ring-slate-600',
    },
  ];

  const isAuthView = !(user && (checkingStoreState || showOnboardingWizard));

  return (
    <div className="min-h-[100svh] w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900 dark:bg-slate-900 dark:text-slate-200">
      {verifyStage ? (
        <HyloVerificationStageLoader
          variant="fullscreen"
          locale={locale}
          stage={verifyStage}
          portal="seller"
          maskedPhone={verifyStageMeta?.maskedPhone}
          showSlowCancel={verifyStageMeta?.showSlowCancel}
          onCancelSlow={verifyStageMeta?.onCancelSlow}
        />
      ) : authStage ? (
        <div className="fixed inset-0 z-[120]">
          <HyloFullPageLoader locale={locale} message={authStage} />
        </div>
      ) : null}

      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-800/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
            <Link
              href={`/${locale}`}
              aria-label={t('backToPartner')}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-[#1E3A8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href={`/${locale}`}
              className="flex min-w-0 items-center gap-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
            >
              <HyloDirectLogo className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-sm font-semibold tracking-tight text-[#1E3A8A] dark:text-blue-300 sm:text-base">
                  Hylo<span className="text-[#F59E0B]">Direct</span>
                </span>
                <span className="block truncate text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {t('portalSubtitle')}
                </span>
              </span>
            </Link>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher compact denseMobile />
            {user && (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{t('signOut')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Fixed Non-Scrollable 4-Item Utility Grid (Zero Horizontal Scroll on 360px EN & KN) */}
        {isAuthView && (
          <nav
            aria-label={t('portalSubtitle')}
            className="border-t border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/90"
          >
            <div className="mx-auto grid max-w-6xl grid-cols-4 gap-1.5 px-2.5 py-1.5 sm:px-6">
              {utilityPills.map(({ key, icon: Icon, label, accent }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveInfoSheet(key)}
                  className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1 text-center text-[11px] font-medium leading-tight transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] sm:flex-row sm:gap-1.5 sm:text-xs dark:focus-visible:ring-[#F59E0B] ${
                    accent
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-[#1E3A8A]/40 hover:text-[#1E3A8A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-400/50 dark:hover:text-blue-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate whitespace-nowrap">{label}</span>
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main
        className={`mx-auto px-3 pt-3 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-5 ${
          isAuthView ? 'max-w-6xl' : 'max-w-2xl'
        }`}
      >
        {user && checkingStoreState ? (
          <HyloVerificationStageLoader
            variant="inline"
            locale={locale}
            stage="resolving_profile"
            portal="seller"
          />
        ) : user && showOnboardingWizard ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs dark:border-slate-700 dark:bg-slate-800">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A] dark:bg-blue-500/15 dark:text-blue-300">
                  <Store className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-200">
                    {newSellerReadyCard ? t('onboardingReadyNew') : t('onboardingReadyExisting')}
                  </p>
                  <p className="truncate text-xs font-normal text-slate-600 dark:text-slate-400">
                    {user.displayName || user.email || (user.phone ? `+91 ${user.phone}` : '')}
                  </p>
                </div>
              </div>
              {user.role === 'vendor' && (
                <Link
                  href={`/${locale}/vendor/dashboard`}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-slate-100 px-3 text-xs font-medium text-[#1E3A8A] hover:bg-blue-50 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-700"
                >
                  <span>{t('dashboardLink')}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              )}
            </div>

            {banner.type === 'info' && (
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                <span>{banner.message}</span>
              </div>
            )}

            <SellerOnboardingWizard locale={locale} />
          </div>
        ) : (
          <div className="space-y-4 lg:space-y-5">
            {/* Launch Offer Banner with 3px Trailing Running Gradient Border (Comet-Tail Beam) */}
            <section
              aria-label={t('foundingPill')}
              className="relative overflow-hidden rounded-2xl bg-amber-200/70 p-[3px] shadow-sm dark:bg-amber-500/20"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[160%] min-w-[700px] -translate-x-1/2 -translate-y-1/2 animate-[border-run_3.2s_linear_infinite] motion-reduce:animate-none"
                style={{
                  background:
                    'conic-gradient(from 0deg, transparent 0deg 215deg, #F59E0B 260deg, #F97316 305deg, #2563EB 340deg, #FEF08A 358deg, #FEF08A 360deg)',
                }}
              />
              <div className="relative z-10 flex flex-col gap-2.5 rounded-[13px] bg-white px-3.5 py-3 text-slate-900 dark:bg-slate-800 dark:text-slate-200 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                      <Flame className="h-3 w-3 shrink-0 motion-safe:animate-pulse" aria-hidden="true" />
                      <span>{t('fomoBannerBadge')}</span>
                    </span>
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {t('fomoBannerSub')}
                    </span>
                  </div>
                  <p className="text-sm font-semibold leading-snug tracking-tight text-slate-900 dark:text-slate-200 sm:text-base">
                    {t('foundingPill')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={scrollToRegisterForm}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-xs font-medium text-white shadow-xs transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] sm:w-auto dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
                >
                  <span>{t('fomoBannerCta')}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </section>

            {/* Above-the-fold Split: Hero Branding Card + Auth Card */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
              <div className="space-y-4 lg:col-span-7">
                <section
                  aria-labelledby="seller-hero-heading"
                  className="overflow-hidden rounded-3xl border border-[#1E3A8A]/20 bg-[#14295F] text-white shadow-sm dark:border-slate-700"
                >
                  <SellerHeroMedia fallbackTag={t('heroFallbackTag')} />

                  <div className="relative space-y-2.5 bg-gradient-to-br from-[#14295F] via-[#1E3A8A] to-[#0F3D5E] px-4 pt-3 pb-4 sm:px-5 sm:pt-3.5 sm:pb-4">
                    <div className="space-y-1">
                      <h1
                        id="seller-hero-heading"
                        className="text-2xl font-bold tracking-tight text-white sm:text-3xl"
                      >
                        {t('heroHeadline')}
                      </h1>
                      <p className="text-sm font-normal leading-relaxed text-blue-50/95">
                        {t('heroSubheadline')}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-white/20">
                        <BadgePercent className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                        <span>{t('trustChip1')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-white/20">
                        <Zap className="h-3.5 w-3.5 shrink-0 text-[#34D399]" aria-hidden="true" />
                        <span>{t('trustChip2')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-white/20">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#93C5FD]" aria-hidden="true" />
                        <span>{t('trustChip3')}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/12 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-white/20">
                        <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#FDE68A]" aria-hidden="true" />
                        <span>{t('trustChip4')}</span>
                      </span>
                    </div>
                  </div>
                </section>

                <div className="hidden lg:block">
                  <LaunchCompareStrip t={t} onClaimClick={scrollToRegisterForm} />
                </div>
              </div>

              {/* Right Column: High-Conversion Auth Card */}
              <div
                ref={authCardRef}
                id="seller-auth-form-card"
                className="scroll-mt-32 space-y-2.5 lg:sticky lg:top-32 lg:col-span-5"
              >
                {claimedStoreName && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-medium text-[#1E3A8A] dark:border-blue-800/60 dark:bg-blue-950/45 dark:text-blue-300"
                  >
                    <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{t('claimedBanner', { name: claimedStoreName })}</span>
                  </div>
                )}

                {capturedRefCode && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                    <span>{t('referralBanner', { code: capturedRefCode })}</span>
                  </div>
                )}

                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-5">
                  <div
                    role="tablist"
                    aria-label={t('portalSubtitle')}
                    className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={ownerMode === 'signup'}
                      onClick={() => {
                        setOwnerMode('signup');
                        setBanner({ type: 'idle' });
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
                        ownerMode === 'signup'
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('tabRegister')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={ownerMode === 'signin'}
                      onClick={() => {
                        setOwnerMode('signin');
                        setBanner({ type: 'idle' });
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
                        ownerMode === 'signin'
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('tabLogin')}
                    </button>
                  </div>

                  {ownerMode === 'signup' && (
                    <div className="mt-2.5 rounded-2xl border border-blue-100 bg-blue-50/70 px-3 py-2 dark:border-blue-900/60 dark:bg-blue-950/35">
                      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#1E3A8A] dark:text-blue-300">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
                        <span>{t('phaseLabel')}</span>
                      </p>
                      <ol className="grid grid-cols-4 gap-1">
                        {phases.map((label, idx) => (
                          <li key={label} className="flex flex-col items-center text-center">
                            <span
                              className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                                idx === 0
                                  ? 'bg-[#1E3A8A] text-[#F59E0B] dark:bg-[#F59E0B] dark:text-slate-900'
                                  : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="mt-0.5 line-clamp-1 text-[10px] font-medium leading-tight text-slate-600 dark:text-slate-400">
                              {label}
                            </span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryTab('seller');
                        setBanner({ type: 'idle' });
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
                        entryTab === 'seller'
                          ? 'border-[#1E3A8A] bg-[#1E3A8A]/8 text-[#1E3A8A] dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('channelOtp')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryTab('owner');
                        setBanner({ type: 'idle' });
                      }}
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
                        entryTab === 'owner'
                          ? 'border-[#1E3A8A] bg-[#1E3A8A]/8 text-[#1E3A8A] dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('channelEmail')}</span>
                    </button>
                  </div>

                  {banner.type === 'error' && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  {banner.type === 'info' && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  {entryTab === 'seller' ? (
                    <div className="mt-3.5 space-y-2.5">
                      <MobileOtpWidget
                        locale={locale}
                        mode="login"
                        portal="seller"
                        resetKey={`${entryTab}:${ownerMode}`}
                        submitLabel={ownerMode === 'signup' ? t('otpRegisterCta') : t('otpLoginCta')}
                        onStageChange={(nextStage, meta) => {
                          setVerifyStage(nextStage);
                          setVerifyStageMeta(meta);
                        }}
                        onSmsFallback={() => {
                          setEntryTab('owner');
                          setBanner({ type: 'idle' });
                        }}
                        title={ownerMode === 'signup' ? t('otpRegisterTitle') : t('otpLoginTitle')}
                        subtitle={ownerMode === 'signup' ? t('otpRegisterSubtitle') : t('otpLoginSubtitle')}
                        onVerified={handleOtpLoginSuccess}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
                        <span className="font-normal text-slate-600 dark:text-slate-400">
                          {t('switchToEmailHint')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEntryTab('owner');
                            setBanner({ type: 'idle' });
                          }}
                          className="min-h-[44px] whitespace-nowrap font-medium text-[#1E3A8A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
                        >
                          {t('switchToEmailLink')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3.5 space-y-3">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-200">
                        {ownerMode === 'signup' ? t('emailRegisterTitle') : t('emailLoginTitle')}
                      </h2>

                      <button
                        type="button"
                        disabled={googleBusy || busy}
                        onClick={() => void handleGoogleOwnerAuth()}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-900 shadow-2xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
                      >
                        {googleBusy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                        ) : (
                          <GoogleGIcon />
                        )}
                        <span>{t('googleCta')}</span>
                      </button>

                      <div className="flex items-center gap-3">
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          {t('orEmail')}
                        </span>
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      </div>

                      <form onSubmit={handleEmailOwnerSubmit} className="space-y-2.5">
                        {ownerMode === 'signup' && (
                          <div>
                            <label
                              htmlFor="so-fullname"
                              className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              {t('fullNameLabel')}
                            </label>
                            <input
                              id="so-fullname"
                              required
                              type="text"
                              autoComplete="name"
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder={t('fullNamePlaceholder')}
                              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                            />
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="so-email"
                            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            {t('emailLabel')}
                          </label>
                          <input
                            id="so-email"
                            required
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder={t('emailPlaceholder')}
                            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="so-password"
                            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            {t('passwordLabel')}
                          </label>
                          <div className="relative">
                            <input
                              id="so-password"
                              required
                              type={showPassword ? 'text' : 'password'}
                              autoComplete={ownerMode === 'signup' ? 'new-password' : 'current-password'}
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="••••••••"
                              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-12 pl-3.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                              className="absolute top-0 right-0 flex h-[44px] w-[44px] items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:text-slate-200 dark:focus-visible:ring-[#F59E0B]"
                            >
                              {showPassword ? (
                                <EyeOff className="h-4 w-4" aria-hidden="true" />
                              ) : (
                                <Eye className="h-4 w-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          {ownerMode === 'signin' && (
                            <div className="mt-1 text-right">
                              <button
                                type="button"
                                onClick={() => void handleForgotPassword()}
                                className="min-h-[44px] whitespace-nowrap px-1 text-xs font-medium text-[#1E3A8A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
                              >
                                {t('forgotPassword')}
                              </button>
                            </div>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={busy || googleBusy}
                          className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-medium text-white shadow-xs transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] focus-visible:ring-offset-2 disabled:opacity-50 dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
                        >
                          {busy && <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />}
                          <span>{ownerMode === 'signup' ? t('registerCta') : t('loginCta')}</span>
                        </button>
                      </form>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-xs dark:border-slate-700">
                        <span className="font-normal text-slate-600 dark:text-slate-400">
                          {t('switchToOtpHint')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEntryTab('seller');
                            setBanner({ type: 'idle' });
                          }}
                          className="min-h-[44px] whitespace-nowrap font-medium text-[#1E3A8A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
                        >
                          {t('switchToOtpLink')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="text-center">
                  <Link
                    href={`/${locale}/login`}
                    className="inline-flex min-h-[44px] items-center justify-center px-2 text-xs font-medium text-slate-600 hover:text-[#1E3A8A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
                  >
                    {t('customerLink')}
                  </Link>
                </div>
              </div>
            </div>

            <div className="lg:hidden">
              <LaunchCompareStrip t={t} onClaimClick={scrollToRegisterForm} />
            </div>

            {/* Horizontal Large-Left-Icon + Right-Text Benefit Tiles */}
            <section
              aria-labelledby="why-sell-heading"
              className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800 sm:p-5"
            >
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-medium tracking-wide text-[#1E3A8A] uppercase dark:text-blue-300">
                    {t('benefitsEyebrow')}
                  </p>
                  <h2
                    id="why-sell-heading"
                    className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-200"
                  >
                    {t('benefitsTitle')}
                  </h2>
                </div>
                <p className="text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                  {t('benefitsSubtitle')}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {benefits.map(({ key, icon: Icon, title, desc, badgeClass }) => (
                  <article
                    key={key}
                    className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 hover:border-[#1E3A8A]/30 hover:bg-white hover:shadow-sm dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-blue-500/40 dark:hover:bg-slate-900"
                  >
                    <div
                      className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ring-1 shadow-2xs ${badgeClass}`}
                    >
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-200">
                        {title}
                      </h3>
                      <p className="mt-0.5 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
                        {desc}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </div>
        )}

        <HyloTrustFooter locale={locale} variant="vendor" compact className="mt-6" />
      </main>

      <SellerAuthInfoSheet
        activeTab={activeInfoSheet}
        locale={locale}
        onClose={() => setActiveInfoSheet(null)}
        onStartRegister={scrollToRegisterForm}
      />
    </div>
  );
}

function LaunchCompareStrip({
  t,
  onClaimClick,
}: {
  t: ReturnType<typeof useTranslations<'sellerAuth'>>;
  onClaimClick: () => void;
}) {
  return (
    <section
      aria-label={t('fomoTitle')}
      className="rounded-3xl border border-amber-300/80 bg-gradient-to-br from-amber-50 via-white to-emerald-50/70 p-4 shadow-xs dark:border-amber-700/60 dark:from-amber-950/30 dark:via-slate-800 dark:to-emerald-950/25 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-200">
          {t('fomoTitle')}
        </h2>
        <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
          {t('fomoBadge')}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200/80 bg-white px-3 py-2.5 dark:border-rose-900/60 dark:bg-slate-900/70">
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-rose-700 uppercase dark:text-rose-300">
              {t('fomoOldLabel')}
            </p>
            <p className="text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
              {t('fomoOldValue')}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-2xl border border-emerald-300/80 bg-emerald-50/90 px-3 py-2.5 dark:border-emerald-800/70 dark:bg-emerald-950/40">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-emerald-800 uppercase dark:text-emerald-300">
              {t('fomoNewLabel')}
            </p>
            <p className="text-xs font-medium leading-relaxed text-slate-900 dark:text-slate-200">
              {t('fomoNewValue')}
            </p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onClaimClick}
        className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-xs font-medium text-white shadow-2xs transition hover:bg-[#14295F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] sm:w-auto dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400"
      >
        <span>{t('fomoCta')}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </button>
    </section>
  );
}
