'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  BadgePercent,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
  Store,
  TicketPercent,
  Timer,
  Truck,
  Wallet,
} from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { SessionUser, useAuthSession } from '@/components/auth/AuthSessionProvider';
import {
  MobileOtpWidget,
  type OtpStageMeta,
  type OtpVerifiedPayload,
} from '@/components/vendor/MobileOtpWidget';
import {
  HyloFullPageLoader,
  HyloVerificationStageLoader,
  type HyloVerificationStage,
} from '@/components/common/HyloLoaders';
import { apiFetch } from '@/lib/api/client';
import { mapAuthError } from '@/lib/auth/auth-errors';
import { getHyloMessage } from '@/lib/messages/catalog';
import { getSafeReturnPath } from '@/lib/auth/return-to';
import { captureReferralCodeFromQuery } from '@/lib/referrals/client';
import { normalizeIndianMobile } from '@/lib/verification/indian-tax';

type AuthMode = 'signin' | 'signup';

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

type AuthBannerState =
  | { type: 'idle' }
  | { type: 'error' | 'success'; message: string };

function hasRealCustomerName(rawName?: string | null): boolean {
  if (typeof rawName !== 'string') return false;
  const trimmed = rawName.trim();
  if (trimmed.length < 2) return false;
  return !/^(user|hylodirect shopper(?:\s+\d+)?|seller(?:\s+\d+)?)$/i.test(trimmed);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function LoginQuerySync({
  onSync,
}: {
  onSync: (params: {
    modeParam: string | null;
    nextParam: string | null;
    returnToParam: string | null;
    recoveryParam: string | null;
    refCode: string | null;
  }) => void;
}) {
  const searchParams = useSearchParams();
  const modeParam = searchParams.get('mode');
  const nextParam = searchParams.get('next');
  const returnToParam = searchParams.get('returnTo');
  const recoveryParam = searchParams.get('recovery');
  const refParam = searchParams.get('ref');
  useEffect(() => {
    const refCode = captureReferralCodeFromQuery(refParam);
    const id = window.setTimeout(() => {
      onSync({ modeParam, nextParam, returnToParam, recoveryParam, refCode });
    }, 0);
    return () => window.clearTimeout(id);
  }, [modeParam, nextParam, returnToParam, recoveryParam, refParam, onSync]);
  return null;
}

function CustomerAuthContent() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const t = useTranslations('customerAuth');
  const router = useRouter();
  const {
    user: sessionUser,
    completeFirebaseSignIn,
    completeCustomTokenSignIn,
    refreshSession,
  } = useAuthSession();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [authChannel, setAuthChannel] = useState<'otp' | 'email'>('otp');
  const [rawNextParam, setRawNextParam] = useState<string | null>(null);
  const [isAdminRecoveryMode, setIsAdminRecoveryMode] = useState(false);
  const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);
  const safeNext = getSafeReturnPath(rawNextParam, locale);
  const handleQuerySync = useCallback(
    ({
      modeParam,
      nextParam,
      returnToParam,
      recoveryParam,
      refCode,
    }: {
      modeParam: string | null;
      nextParam: string | null;
      returnToParam: string | null;
      recoveryParam: string | null;
      refCode: string | null;
    }) => {
      if (modeParam === 'signup' && recoveryParam !== 'admin') setMode('signup');
      if (recoveryParam === 'admin') {
        setIsAdminRecoveryMode(true);
        setMode('signin');
      }
      if (refCode) {
        setCapturedRefCode(refCode);
        if (!modeParam && recoveryParam !== 'admin') setMode('signup');
      }
      setRawNextParam(returnToParam ?? nextParam);
    },
    []
  );
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [banner, setBanner] = useState<AuthBannerState>({ type: 'idle' });
  const [authStage, setAuthStage] = useState<string | null>(null);
  const [verifyStage, setVerifyStage] = useState<HyloVerificationStage | null>(null);
  const [verifyStageMeta, setVerifyStageMeta] = useState<OtpStageMeta | undefined>(undefined);
  const [postOtpPending, setPostOtpPending] = useState<{
    session: SessionUser;
    verifiedPhone: string;
  } | null>(null);
  const [savingName, setSavingName] = useState(false);
  const authFlowActiveRef = useRef(false);

  const isProtectedRedirect = Boolean(
    safeNext &&
      (safeNext.includes(`/${locale}/orders`) ||
        safeNext.includes(`/${locale}/account`) ||
        safeNext.includes(`/${locale}/checkout`))
  );

  const handleContinueAsGuest = () => {
    try {
      window.sessionStorage.setItem('hylodirect_guest_mode', '1');
      fetch('/api/v1/storefront/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'guest_continue' }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Ignore storage failures
    }

    const guestSafeDestination =
      safeNext &&
      !safeNext.includes(`/${locale}/orders`) &&
      !safeNext.includes(`/${locale}/account`)
        ? safeNext
        : `/${locale}`;
    router.push(guestSafeDestination);
  };

  const redirectAfterAuth = (user: SessionUser) => {
    if (safeNext) {
      router.replace(safeNext);
      return;
    }
    if (user.experiences?.admin || user.role === 'admin') {
      router.replace(`/${locale}/admin`);
      return;
    }
    if ((user.experiences?.storeOwner || user.role === 'vendor') && !user.experiences?.customer) {
      router.replace(`/${locale}/vendor/dashboard`);
      return;
    }
    router.replace(`/${locale}`);
  };

  useEffect(() => {
    if (sessionUser && !busy && !googleBusy && !postOtpPending && !authFlowActiveRef.current) {
      redirectAfterAuth(sessionUser);
    }
    // Redirect when a secure session is established.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionUser, busy, googleBusy, postOtpPending, locale, safeNext]);

  const attemptBreakGlassClaim = async (fbUser: { getIdToken: (forceRefresh?: boolean) => Promise<string> }) => {
    const token = await fbUser.getIdToken(true);
    const res = await fetch('/api/v1/auth/admin-recovery', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      await clientAuth.signOut().catch(() => undefined);
      throw new Error(data.error || 'Admin recovery verification failed for this account.');
    }
    await fbUser.getIdToken(true);
  };

  const handleCustomerOtpSuccess = async (payload: OtpVerifiedPayload) => {
    authFlowActiveRef.current = true;
    setVerifyStage('resolving_profile');
    setVerifyStageMeta(undefined);
    let navigated = false;
    let awaitingName = false;
    try {
      let session: SessionUser;
      if (payload.firebaseUser) {
        session = await completeFirebaseSignIn(payload.firebaseUser, {
          requestedRole: mode === 'signup' ? 'customer' : undefined,
          profile: {
            phone: payload.verifiedPhone,
          },
        });
      } else if (payload.customToken) {
        session = await completeCustomTokenSignIn(payload.customToken, {
          requestedRole: 'customer',
        });
      } else {
        return;
      }

      const needsFullName =
        (Boolean(payload.isNewUser) || !hasRealCustomerName(session.displayName)) &&
        !payload.hasStore &&
        !payload.isExistingSeller &&
        !session.experiences?.storeOwner &&
        !session.experiences?.admin;

      if (needsFullName) {
        awaitingName = true;
        setFullName('');
        setBanner({ type: 'idle' });
        setVerifyStage(null);
        setPostOtpPending({
          session,
          verifiedPhone: payload.verifiedPhone,
        });
        return;
      }

      setVerifyStage('preparing_workspace');
      navigated = true;
      redirectAfterAuth(session);
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
      setVerifyStage(null);
    } finally {
      if (!awaitingName) {
        authFlowActiveRef.current = false;
      }
      setAuthStage(null);
      if (!navigated) {
        setVerifyStage(null);
      }
    }
  };

  const handleSavePostOtpName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postOtpPending || savingName) return;
    const cleanedName = fullName.replace(/\s+/g, ' ').trim();
    if (cleanedName.length < 2) {
      setBanner({
        type: 'error',
        message: isKn
          ? 'ದಯವಿಟ್ಟು ಕನಿಷ್ಠ 2 ಅಕ್ಷರಗಳ ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter your full name (at least 2 characters).',
      });
      return;
    }

    setSavingName(true);
    setBanner({ type: 'idle' });
    setVerifyStage('preparing_workspace');
    let navigated = false;
    try {
      const res = await apiFetch('/api/v1/customer/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: cleanedName,
          phoneVerification: {
            status: 'verified_otp',
            verifiedAt: new Date().toISOString(),
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        throw new Error(data?.error || 'Could not save your profile name.');
      }
      const updated = (await refreshSession().catch(() => null)) || {
        ...postOtpPending.session,
        displayName: cleanedName,
      };
      authFlowActiveRef.current = false;
      setPostOtpPending(null);
      navigated = true;
      redirectAfterAuth(updated);
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
      setVerifyStage(null);
    } finally {
      setSavingName(false);
      if (!navigated) {
        setVerifyStage(null);
      }
    }
  };

  const handleGoogleAuth = async () => {
    if (googleBusy || busy) return;
    setBanner({ type: 'idle' });
    setGoogleBusy(true);
    setAuthStage(getHyloMessage('google', 'loading', locale));
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await withTimeout(
        signInWithPopup(clientAuth, provider),
        45_000,
        isKn ? 'Google ಸೈನ್-ಇನ್ ಸಮಯ ಮೀರಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.' : 'Google sign-in timed out. Please try again.'
      );
      if (isAdminRecoveryMode) {
        await attemptBreakGlassClaim(cred.user);
      }
      setAuthStage(getHyloMessage('auth', 'loading', locale));
      const session = await withTimeout(
        completeFirebaseSignIn(cred.user, {
          requestedRole: mode === 'signup' ? 'customer' : undefined,
          profile: mode === 'signup' && phone ? { phone } : undefined,
        }),
        30_000,
        isKn
          ? 'ಸುರಕ್ಷಿತ ಸೆಷನ್ ಸ್ಥಾಪಿಸಲು ಸಮಯ ಮೀರಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Secure session setup timed out. Please try again.'
      );
      setAuthStage(getHyloMessage('session', 'loading', locale));
      redirectAfterAuth(session);
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
    } finally {
      setGoogleBusy(false);
      setAuthStage(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
    setBanner({ type: 'idle' });

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setBanner({
        type: 'error',
        message: isKn
          ? 'ದಯವಿಟ್ಟು ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.'
          : 'Please enter your email and password.',
      });
      return;
    }

    if (mode === 'signup') {
      const cleanName = fullName.trim();
      if (!cleanName) {
        setBanner({
          type: 'error',
          message: isKn ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your full name.',
        });
        return;
      }
      if (password.length < 6) {
        setBanner({
          type: 'error',
          message: isKn
            ? 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು.'
            : 'Password must be at least 6 characters.',
        });
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const cleanPhone = phone.replace(/\D/g, '');
        const cred = await createUserWithEmailAndPassword(clientAuth, cleanEmail, password);
        const session = await completeFirebaseSignIn(cred.user, {
          requestedRole: 'customer',
          profile: {
            fullName: fullName.trim(),
            ...(cleanPhone.length === 10 ? { phone: cleanPhone } : {}),
          },
        });
        redirectAfterAuth(session);
      } else {
        const cred = await signInWithEmailAndPassword(clientAuth, cleanEmail, password);
        if (isAdminRecoveryMode) {
          await attemptBreakGlassClaim(cred.user);
        }
        const session = await completeFirebaseSignIn(cred.user);
        redirectAfterAuth(session);
      }
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setBanner({ type: 'idle' });
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setBanner({
        type: 'error',
        message: isKn
          ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಲು ಮೊದಲು ನಿಮ್ಮ ಇಮೇಲ್ ನಮೂದಿಸಿ.'
          : 'Enter your email address above first to reset your password.',
      });
      return;
    }
    try {
      await sendPasswordResetEmail(clientAuth, cleanEmail);
      setBanner({
        type: 'success',
        message: isKn
          ? `${cleanEmail} ಗೆ ಪಾಸ್‌ವರ್ಡ್ ರೀಸೆಟ್ ಲಿಂಕ್ ಕಳುಹಿಸಲಾಗಿದೆ.`
          : `Password reset link sent to ${cleanEmail}.`,
      });
    } catch (err) {
      setBanner({ type: 'error', message: mapAuthError(err, locale).message });
    }
  };

  const benefits = [
    {
      key: 'b1',
      icon: Truck,
      title: t('b1Title'),
      desc: t('b1Desc'),
      badgeClass:
        'bg-gradient-to-br from-blue-100 via-blue-50 to-sky-100 text-[#1E3A8A] ring-blue-200/80 dark:from-blue-900/60 dark:via-blue-950/50 dark:to-sky-950/50 dark:text-blue-300 dark:ring-blue-700/60',
    },
    {
      key: 'b2',
      icon: BadgePercent,
      title: t('b2Title'),
      desc: t('b2Desc'),
      badgeClass:
        'bg-gradient-to-br from-amber-100 via-amber-50 to-orange-100 text-amber-700 ring-amber-200/80 dark:from-amber-900/60 dark:via-amber-950/50 dark:to-orange-950/50 dark:text-amber-300 dark:ring-amber-700/60',
    },
    {
      key: 'b3',
      icon: Wallet,
      title: t('b3Title'),
      desc: t('b3Desc'),
      badgeClass:
        'bg-gradient-to-br from-emerald-100 via-emerald-50 to-teal-100 text-emerald-700 ring-emerald-200/80 dark:from-emerald-900/60 dark:via-emerald-950/50 dark:to-teal-950/50 dark:text-emerald-300 dark:ring-emerald-700/60',
    },
    {
      key: 'b4',
      icon: Timer,
      title: t('b4Title'),
      desc: t('b4Desc'),
      badgeClass:
        'bg-gradient-to-br from-indigo-100 via-indigo-50 to-violet-100 text-indigo-700 ring-indigo-200/80 dark:from-indigo-900/60 dark:via-indigo-950/50 dark:to-violet-950/50 dark:text-indigo-300 dark:ring-indigo-700/60',
    },
    {
      key: 'b5',
      icon: TicketPercent,
      title: t('b5Title'),
      desc: t('b5Desc'),
      badgeClass:
        'bg-gradient-to-br from-rose-100 via-rose-50 to-pink-100 text-rose-700 ring-rose-200/80 dark:from-rose-900/60 dark:via-rose-950/50 dark:to-pink-950/50 dark:text-rose-300 dark:ring-rose-700/60',
    },
    {
      key: 'b6',
      icon: ShieldCheck,
      title: t('b6Title'),
      desc: t('b6Desc'),
      badgeClass:
        'bg-gradient-to-br from-teal-100 via-teal-50 to-emerald-100 text-teal-700 ring-teal-200/80 dark:from-teal-900/60 dark:via-teal-950/50 dark:to-emerald-950/50 dark:text-teal-300 dark:ring-teal-700/60',
    },
  ];

  const vsWalkInPoints = [t('vsWalkIn1'), t('vsWalkIn2'), t('vsWalkIn3'), t('vsWalkIn4')];
  const vsEcommercePoints = [
    t('vsEcommerce1'),
    t('vsEcommerce2'),
    t('vsEcommerce3'),
    t('vsEcommerce4'),
    t('vsEcommerce5'),
  ];

  return (
    <div className="min-h-[100svh] w-full max-w-full overflow-x-clip bg-[#F5F7FB] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Suspense fallback={null}>
        <LoginQuerySync onSync={handleQuerySync} />
      </Suspense>
      {verifyStage ? (
        <HyloVerificationStageLoader
          variant="fullscreen"
          locale={locale}
          stage={verifyStage}
          portal="customer"
          maskedPhone={verifyStageMeta?.maskedPhone}
          showSlowCancel={verifyStageMeta?.showSlowCancel}
          onCancelSlow={verifyStageMeta?.onCancelSlow}
        />
      ) : authStage ? (
        <div className="fixed inset-0 z-[120]">
          <HyloFullPageLoader locale={locale} message={authStage} />
        </div>
      ) : null}

      {/* Compact Sticky Header with EN/KN Toggle + Escape Link */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
          <Link
            href={`/${locale}`}
            className="flex shrink-0 items-center gap-1.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] sm:gap-2"
          >
            <HyloDirectLogo className="h-8 w-8 shrink-0" />
            <span className="text-sm font-extrabold tracking-tight text-[#1E3A8A] dark:text-blue-300 sm:text-base">
              Hylo<span className="text-[#F59E0B]">Direct</span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={handleContinueAsGuest}
              className="inline-flex min-h-[36px] shrink-0 items-center whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-extrabold text-[#1E3A8A] transition hover:border-[#1E3A8A]/40 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B] sm:px-3 sm:text-xs"
            >
              {t('browseAsGuest')}
            </button>
            <LanguageSwitcher compact denseMobile />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 pt-3.5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-6">
        <div className="space-y-4 lg:space-y-5">
          {/* Split Above-the-Fold Layout: Hero + Sign-In Card */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
            {/* Hero Column */}
            <div className="space-y-4 lg:col-span-6">
              <section
                aria-labelledby="customer-auth-hero-title"
                className="relative overflow-hidden rounded-3xl border border-[#1E3A8A]/15 bg-gradient-to-br from-[#14295F] via-[#1E3A8A] to-[#0F4C5C] p-4 text-white shadow-md dark:border-slate-700 sm:p-6"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-[#F59E0B]/20 blur-2xl"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-10 -left-10 h-32 w-32 rounded-full bg-[#10B981]/20 blur-2xl"
                />
                <div className="relative space-y-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold tracking-wide text-[#FDE68A] ring-1 ring-white/20">
                    <Store className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                    <span>{t('heroEyebrow')}</span>
                  </span>

                  <h1
                    id="customer-auth-hero-title"
                    className="text-xl font-black leading-snug tracking-tight text-white sm:text-2xl"
                  >
                    {t('heroTitle')}
                  </h1>

                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1 text-[11px] font-bold text-white ring-1 ring-white/20">
                      <BadgePercent className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                      <span>{t('heroPill1')}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/14 px-2.5 py-1 text-[11px] font-bold text-white ring-1 ring-white/20">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#34D399]" aria-hidden="true" />
                      <span>{t('heroPill2')}</span>
                    </span>
                  </div>
                </div>
              </section>

              {/* Desktop Comparison directly under Hero */}
              <div className="hidden lg:block">
                <CustomerValueComparison
                  t={t}
                  vsWalkInPoints={vsWalkInPoints}
                  vsEcommercePoints={vsEcommercePoints}
                />
              </div>
            </div>

            {/* Auth Card Column */}
            <div className="lg:sticky lg:top-20 lg:col-span-6">
              {postOtpPending ? (
                <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      +91 {postOtpPending.verifiedPhone}
                    </span>
                    <h2 className="pt-1 text-xl font-extrabold tracking-tight text-[#1E3A8A] dark:text-blue-300">
                      {isKn ? 'HyloDirect ಶಿಗ್ಗಾಂವ್‌ಗೆ ಸ್ವಾಗತ!' : 'Welcome to HyloDirect Shiggaon!'}
                    </h2>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
                      {isKn
                        ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು ನಿಮ್ಮನ್ನು ಹೇಗೆ ಸಂಬೋಧಿಸಬೇಕು?'
                        : 'How should local stores address you?'}
                    </p>
                  </div>

                  {banner.type === 'error' && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  <form onSubmit={handleSavePostOtpName} className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="post-otp-full-name"
                        className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300"
                      >
                        {isKn ? 'ಪೂರ್ಣ ಹೆಸರು *' : 'Full Name *'}
                      </label>
                      <input
                        id="post-otp-full-name"
                        type="text"
                        autoFocus
                        required
                        minLength={2}
                        maxLength={80}
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (banner.type === 'error') setBanner({ type: 'idle' });
                        }}
                        placeholder={isKn ? 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು ನಮೂದಿಸಿ' : 'Enter your full name'}
                        className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingName || fullName.trim().length < 2}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
                    >
                      {savingName && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>{isKn ? 'ಉಳಿಸಿ ಮತ್ತು ಮುಂದುವರಿಯಿರಿ' : 'Save & Continue'}</span>
                    </button>
                  </form>
                </div>
              ) : (
                <div className="rounded-3xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
                  {/* 2-Tab Segmented Switcher */}
                  <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setBanner({ type: 'idle' });
                        setVerifyStage(null);
                      }}
                      className={`min-h-[44px] whitespace-nowrap rounded-xl text-xs font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] sm:text-sm ${
                        mode === 'signin'
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600'
                          : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {isKn ? 'ಸೈನ್ ಇನ್' : 'Sign In'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signup');
                        setBanner({ type: 'idle' });
                        setVerifyStage(null);
                      }}
                      className={`min-h-[44px] whitespace-nowrap rounded-xl text-xs font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] sm:text-sm ${
                        mode === 'signup'
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600'
                          : 'text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {isKn ? 'ಹೊಸ ಖಾತೆ' : 'Create Account'}
                    </button>
                  </div>

                  {/* Captured Referral Badge */}
                  {capturedRefCode && !isAdminRecoveryMode && (
                    <div
                      role="status"
                      className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                      <span>
                        {isKn
                          ? `ರೇಫರಲ್ ಕೋಡ್ ${capturedRefCode} ಅನ್ವಯಿಸಲಾಗಿದೆ — ಪೂರ್ಣಗೊಳಿಸಲು ಸೈನ್ ಅಪ್ ಮಾಡಿ.`
                          : `Referral code ${capturedRefCode} applied — complete sign-up to link it.`}
                      </span>
                    </div>
                  )}

                  {/* Admin Break-Glass Recovery Banner */}
                  {isAdminRecoveryMode && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                      <span>
                        Admin Break-Glass Recovery Mode: sign in with your verified secondary recovery email or server-configured bootstrap account to restore Super Admin access.
                      </span>
                    </div>
                  )}

                  {/* Protected Checkout Helper */}
                  {isProtectedRedirect && safeNext?.includes('/checkout') && (
                    <p className="mt-2.5 text-center text-xs font-semibold text-[#1E3A8A] dark:text-blue-300">
                      {isKn
                        ? 'ನಿಮ್ಮ ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ — ಬುಟ್ಟಿಯ ಸಾಮಾನುಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ.'
                        : 'Sign in to finish your order — your cart is saved.'}
                    </p>
                  )}

                  {/* Mutually Exclusive Status Banner */}
                  {banner.type === 'error' && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  {banner.type === 'success' && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  {/* Primary Mobile OTP Flow vs Secondary Email Flow */}
                  {authChannel === 'otp' && !isAdminRecoveryMode ? (
                    <div className="mt-3.5 space-y-3">
                      <MobileOtpWidget
                        locale={locale}
                        mode="login"
                        portal="customer"
                        resetKey={`${mode}:${authChannel}`}
                        onStageChange={(nextStage, meta) => {
                          setVerifyStage(nextStage);
                          setVerifyStageMeta(meta);
                        }}
                        onVerified={handleCustomerOtpSuccess}
                        onSmsFallback={() => {
                          setAuthChannel('email');
                          setBanner({ type: 'idle' });
                        }}
                      />

                      <div className="flex items-center gap-3">
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        <span className="text-xs font-medium text-slate-400">
                          {isKn ? 'ಅಥವಾ' : 'or'}
                        </span>
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      </div>

                      <button
                        type="button"
                        disabled={googleBusy || busy}
                        onClick={handleGoogleAuth}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-xs font-extrabold text-slate-800 shadow-2xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 dark:focus-visible:ring-[#F59E0B]"
                      >
                        {googleBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-[#1E3A8A] dark:text-blue-300" />
                        ) : (
                          <GoogleGIcon />
                        )}
                        <span>{isKn ? 'Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ' : 'Continue with Google'}</span>
                      </button>

                      <div className="border-t border-slate-100 pt-2 text-center dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthChannel('email');
                            setBanner({ type: 'idle' });
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-bold text-[#1E3A8A] hover:bg-slate-50 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-blue-300 dark:hover:bg-slate-800 dark:focus-visible:ring-[#F59E0B]"
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          <span>{isKn ? 'ಬದಲಿಗೆ ಇಮೇಲ್ ಬಳಸಿ' : 'Use Email instead'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3.5 space-y-3">
                      {!isAdminRecoveryMode && (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs dark:bg-slate-800/80">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            {isKn ? 'ಇಮೇಲ್ & ಪಾಸ್‌ವರ್ಡ್' : 'Email & Password'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAuthChannel('otp');
                              setBanner({ type: 'idle' });
                            }}
                            className="inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap font-extrabold text-[#1E3A8A] hover:underline dark:text-blue-300"
                          >
                            <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                            <span>{isKn ? 'ಮೊಬೈಲ್ OTP ಬಳಸಿ' : 'Use Mobile OTP'}</span>
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={googleBusy || busy}
                        onClick={handleGoogleAuth}
                        className="flex min-h-[46px] w-full items-center justify-center gap-2.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-xs font-extrabold text-slate-800 shadow-2xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 dark:focus-visible:ring-[#F59E0B]"
                      >
                        {googleBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin text-[#1E3A8A] dark:text-blue-300" />
                        ) : (
                          <GoogleGIcon />
                        )}
                        <span>{isKn ? 'Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ' : 'Continue with Google'}</span>
                      </button>

                      <div className="flex items-center gap-3">
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        <span className="text-xs font-medium text-slate-400">
                          {isKn ? 'ಅಥವಾ ಇಮೇಲ್‌ನೊಂದಿಗೆ' : 'or with email'}
                        </span>
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      </div>

                      <form onSubmit={handleEmailSubmit} className="space-y-2.5">
                        {mode === 'signup' && (
                          <>
                            <div>
                              <label
                                htmlFor="email-signup-name"
                                className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
                              >
                                {isKn ? 'ಪೂರ್ಣ ಹೆಸರು' : 'Full Name'}
                              </label>
                              <input
                                id="email-signup-name"
                                required
                                type="text"
                                autoComplete="name"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder={isKn ? 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು ನಮೂದಿಸಿ' : 'Enter your full name'}
                                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="email-signup-phone"
                                className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
                              >
                                {isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (ಐಚ್ಛಿಕ, +91)' : 'Mobile Number (Optional, +91)'}
                              </label>
                              <input
                                id="email-signup-phone"
                                type="tel"
                                inputMode="numeric"
                                maxLength={14}
                                autoComplete="tel"
                                value={phone}
                                onChange={(e) => setPhone(normalizeIndianMobile(e.target.value))}
                                placeholder="9845012345"
                                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                              />
                            </div>
                          </>
                        )}

                        <div>
                          <label
                            htmlFor="customer-email"
                            className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
                          >
                            {isKn ? 'ಇಮೇಲ್ ವಿಳಾಸ' : 'Email Address'}
                          </label>
                          <input
                            id="customer-email"
                            required
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                            className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="customer-password"
                            className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
                          >
                            {isKn ? 'ಪಾಸ್‌ವರ್ಡ್' : 'Password'}
                          </label>
                          <div className="relative">
                            <input
                              id="customer-password"
                              required
                              type={showPassword ? 'text' : 'password'}
                              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="••••••••"
                              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-12 pl-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute top-0 right-0 flex h-[44px] w-[44px] items-center justify-center rounded-xl text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          {mode === 'signup' ? (
                            <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                              {isKn ? 'ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು ಅಗತ್ಯ' : 'Minimum 6 characters required'}
                            </p>
                          ) : (
                            <div className="mt-1 text-right">
                              <button
                                type="button"
                                onClick={handleForgotPassword}
                                className="min-h-[40px] whitespace-nowrap text-xs font-bold text-[#1E3A8A] hover:underline dark:text-blue-300"
                              >
                                {isKn ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?' : 'Forgot password?'}
                              </button>
                            </div>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={busy || googleBusy}
                          className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50 dark:bg-[#F59E0B] dark:text-slate-950 dark:hover:bg-amber-400"
                        >
                          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                          <span>
                            {mode === 'signup'
                              ? isKn
                                ? 'ಖಾತೆ ತೆರೆಯಿರಿ'
                                : 'Create Account'
                              : isKn
                                ? 'ಸೈನ್ ಇನ್'
                                : 'Sign In'}
                          </span>
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              )}

              {/* Store Owner Partner Link */}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
                <Link
                  href={`/${locale}/vendor`}
                  className="inline-flex min-h-[40px] items-center gap-1 text-xs font-semibold text-slate-600 transition hover:text-[#1E3A8A] dark:text-slate-300 dark:hover:text-blue-300"
                >
                  <span>{isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕರೇ? ' : 'Store Owner? '}</span>
                  <span className="font-extrabold text-[#1E3A8A] dark:text-blue-300">
                    {isKn ? 'ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್' : 'Open Seller Portal'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                </Link>
              </div>
            </div>
          </div>

          {/* Mobile 3-Way Value Comparison */}
          <div className="lg:hidden">
            <CustomerValueComparison
              t={t}
              vsWalkInPoints={vsWalkInPoints}
              vsEcommercePoints={vsEcommercePoints}
            />
          </div>

          {/* Matching Compact 2-Column Mobile / 3-Column Desktop Icon Benefit Grid */}
          <section
            aria-labelledby="customer-benefits-heading"
            className="space-y-3 rounded-3xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5"
          >
            <div>
              <p className="text-[11px] font-extrabold tracking-wide text-[#1E3A8A] uppercase dark:text-blue-300">
                {t('benefitsEyebrow')}
              </p>
              <h2
                id="customer-benefits-heading"
                className="text-lg font-black tracking-tight text-slate-950 dark:text-slate-50"
              >
                {t('benefitsTitle')}
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-3">
              {benefits.map(({ key, icon: Icon, title, desc, badgeClass }) => (
                <article
                  key={key}
                  className="flex flex-col rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3.5 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 hover:border-[#1E3A8A]/30 hover:bg-white hover:shadow-sm dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-blue-500/40 dark:hover:bg-slate-800/90"
                >
                  <div
                    className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ring-1 shadow-2xs sm:h-[52px] sm:w-[52px] ${badgeClass}`}
                  >
                    <Icon className="h-6 w-6 sm:h-[26px] sm:w-[26px]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-2.5 text-xs font-black leading-snug text-slate-900 dark:text-slate-100 sm:text-sm">
                    {title}
                  </h3>
                  <p className="mt-0.5 text-[11px] font-medium leading-snug text-slate-600 dark:text-slate-300 sm:text-xs">
                    {desc}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </div>

        <HyloTrustFooter locale={locale} variant="customer" compact className="mt-6" />
      </main>
    </div>
  );
}

function CustomerValueComparison({
  t,
  vsWalkInPoints,
  vsEcommercePoints,
}: {
  t: ReturnType<typeof useTranslations<'customerAuth'>>;
  vsWalkInPoints: string[];
  vsEcommercePoints: string[];
}) {
  return (
    <section
      aria-labelledby="customer-compare-heading"
      className="rounded-3xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-extrabold tracking-wide text-[#1E3A8A] uppercase dark:text-blue-300">
            {t('compareEyebrow')}
          </p>
          <h2
            id="customer-compare-heading"
            className="text-sm font-black tracking-tight text-slate-950 dark:text-slate-50 sm:text-base"
          >
            {t('compareTitle')}
          </h2>
        </div>
        <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/60">
          {t('colLocalBadge')}
        </span>
      </div>
      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
        {t('compareSubtitle')}
      </p>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-2xl border border-blue-200/80 bg-blue-50/55 p-3 dark:border-blue-900/60 dark:bg-blue-950/30">
          <h3 className="text-xs font-black text-[#1E3A8A] dark:text-blue-300">
            {t('vsWalkInTitle')}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {vsWalkInPoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-slate-700 dark:text-slate-200"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]"
                  aria-hidden="true"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-amber-200/80 bg-amber-50/55 p-3 dark:border-amber-900/60 dark:bg-amber-950/25">
          <h3 className="text-xs font-black text-amber-900 dark:text-amber-300">
            {t('vsEcommerceTitle')}
          </h3>
          <ul className="mt-2 space-y-1.5">
            {vsEcommercePoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-slate-700 dark:text-slate-200"
              >
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]"
                  aria-hidden="true"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default function LoginPage() {
  return <CustomerAuthContent />;
}
