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
  BadgePercent,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  Store,
  TicketPercent,
  Timer,
  Truck,
  Wallet,
  Zap,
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
type CompareTab = 'shops' | 'apps';

const HERO_IMAGE_PATH = '/images/customer-login-hero.webp';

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

function CustomerHeroCard({
  capsule,
  headline,
  subtitle,
  fallbackTag,
}: {
  capsule: string;
  headline: string;
  subtitle: string;
  fallbackTag: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  return (
    <section
      aria-labelledby="customer-hero-heading"
      className="relative h-52 w-full overflow-hidden rounded-3xl border border-slate-200 bg-[#14295F] shadow-sm dark:border-slate-700 sm:h-56"
    >
      {failed ? (
        <div
          role="img"
          aria-label={fallbackTag}
          className="absolute inset-0 bg-gradient-to-br from-[#1E3A8A] via-[#1D4ED8] to-[#047857]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 -right-10 h-36 w-36 rounded-full bg-[#F59E0B]/25 blur-2xl"
          />
          <Store
            className="absolute top-6 right-6 h-12 w-12 text-white/25"
            aria-hidden="true"
          />
        </div>
      ) : (
        <>
          {!loaded && (
            <div
              aria-hidden="true"
              className="absolute inset-0 animate-pulse bg-gradient-to-br from-slate-700/60 via-[#1E3A8A]/70 to-slate-800/70"
            />
          )}
          <img
            src={HERO_IMAGE_PATH}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300 ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </>
      )}

      {/* Dark gradient scrim for crisp WCAG AA contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/92 via-slate-950/48 to-slate-950/12"
      />

      <div className="relative z-10 flex h-full flex-col justify-end gap-1.5 p-4 sm:p-5">
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-1 text-[11px] font-medium text-[#FDE68A] ring-1 ring-white/25 backdrop-blur-xs">
          <BadgePercent className="h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
          <span>{capsule}</span>
        </span>
        <h2
          id="customer-hero-heading"
          className="text-xl font-bold leading-tight tracking-tight text-white sm:text-2xl"
        >
          {headline}
        </h2>
        <p className="text-xs font-normal text-slate-200 sm:text-sm">
          {subtitle}
        </p>
      </div>
    </section>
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
  const [compareTab, setCompareTab] = useState<CompareTab>('shops');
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
  const compareRef = useRef<HTMLElement | null>(null);
  const benefitsRef = useRef<HTMLElement | null>(null);

  const scrollToElement = (el: HTMLElement | null) => {
    if (!el) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  };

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

  const handleCustomerBeforeOtpSend = (): boolean => {
    if (mode !== 'signup') return true;
    const cleaned = fullName.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) {
      setBanner({ type: 'error', message: t('fullNameRequired') });
      return false;
    }
    setBanner({ type: 'idle' });
    return true;
  };

  const handleCustomerOtpSuccess = async (payload: OtpVerifiedPayload) => {
    authFlowActiveRef.current = true;
    setVerifyStage('refreshing_session');
    setVerifyStageMeta(undefined);
    let navigated = false;
    let awaitingName = false;
    const upfrontName = fullName.replace(/\s+/g, ' ').trim();
    try {
      let session: SessionUser;
      if (payload.firebaseUser) {
        await payload.firebaseUser.getIdToken(true).catch(() => undefined);
        session = await completeFirebaseSignIn(payload.firebaseUser, {
          requestedRole: mode === 'signup' ? 'customer' : undefined,
          profile: {
            phone: payload.verifiedPhone,
            ...(mode === 'signup' && upfrontName.length >= 2 ? { fullName: upfrontName } : {}),
          },
        });
      } else if (payload.customToken) {
        session = await completeCustomTokenSignIn(payload.customToken, {
          requestedRole: 'customer',
          ...(mode === 'signup' && upfrontName.length >= 2
            ? { profile: { fullName: upfrontName } }
            : {}),
        });
      } else {
        return;
      }

      const needsFullName =
        !upfrontName &&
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

  const comparePoints =
    compareTab === 'shops'
      ? [t('vsWalkIn1'), t('vsWalkIn2'), t('vsWalkIn3')]
      : [t('vsEcommerce1'), t('vsEcommerce2'), t('vsEcommerce3')];

  const benefits = [
    {
      key: 'b1',
      icon: Truck,
      title: t('b1Title'),
      desc: t('b1Desc'),
      badgeClass:
        'bg-blue-50 text-[#1E3A8A] ring-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-800/70',
    },
    {
      key: 'b2',
      icon: Wallet,
      title: t('b2Title'),
      desc: t('b2Desc'),
      badgeClass:
        'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/70',
    },
    {
      key: 'b3',
      icon: Timer,
      title: t('b3Title'),
      desc: t('b3Desc'),
      badgeClass:
        'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800/70',
    },
    {
      key: 'b4',
      icon: TicketPercent,
      title: t('b4Title'),
      desc: t('b4Desc'),
      badgeClass:
        'bg-blue-50 text-[#1E3A8A] ring-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-800/70',
    },
  ];

  const legalMicrocopy = (
    <p className="text-center text-[11px] font-normal leading-relaxed text-slate-600 dark:text-slate-400">
      {t('legalPrefix')}{' '}
      <Link
        href={`/${locale}/terms-of-service`}
        className="font-medium text-[#1E3A8A] underline-offset-2 hover:underline dark:text-blue-300"
      >
        {t('termsLink')}
      </Link>{' '}
      &amp;{' '}
      <Link
        href={`/${locale}/privacy-policy`}
        className="font-medium text-[#1E3A8A] underline-offset-2 hover:underline dark:text-blue-300"
      >
        {t('privacyLink')}
      </Link>
      {isKn ? 'ಗೆ ಒಪ್ಪುತ್ತೀರಿ.' : '.'}
    </p>
  );

  return (
    <div className="min-h-[100svh] w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900 dark:bg-slate-900 dark:text-slate-200">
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
          showManualEntry={verifyStageMeta?.showManualEntry}
          onManualEntry={verifyStageMeta?.onManualEntry}
        />
      ) : authStage ? (
        <div className="fixed inset-0 z-[120]">
          <HyloFullPageLoader locale={locale} message={authStage} />
        </div>
      ) : null}

      {/* 1. Minimal Header (320px-360px safe) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-700 dark:bg-slate-800/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2 sm:px-6">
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
                {t('headerTown')}
              </span>
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleContinueAsGuest}
              className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-[#1E3A8A] transition hover:border-[#1E3A8A]/40 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
            >
              {t('browseAsGuest')}
            </button>
            <LanguageSwitcher compact denseMobile />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 pt-3 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-5">
        <div className="space-y-3.5">
          {/* 2. Slim Value Strip */}
          <section
            aria-label={t('stripTitle')}
            className="flex items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-white px-3 py-2 shadow-xs dark:border-emerald-800/70 dark:bg-slate-800 sm:px-4"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-[#047857] dark:bg-emerald-500/20 dark:text-emerald-300">
                <Zap className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-200 sm:text-sm">
                  {t('stripTitle')}
                </p>
                <p className="truncate text-[11px] font-normal text-slate-600 dark:text-slate-400">
                  {t('stripSubtitle')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => scrollToElement(compareRef.current)}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981] dark:border-emerald-700/70 dark:bg-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-500/30"
            >
              <span>{t('stripAction')}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </section>

          {/* Primary Conversion Grid: Auth Card FIRST (Above the Fold!) */}
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12 lg:items-start lg:gap-5">
            {/* 3. Auth Card */}
            <div className="space-y-2.5 lg:col-span-6">
              {postOtpPending ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-6">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                      +91 {postOtpPending.verifiedPhone}
                    </span>
                    <h1 className="pt-1 text-xl font-semibold tracking-tight text-[#1E3A8A] dark:text-blue-300">
                      {isKn ? 'HyloDirect‌ಗೆ ಸ್ವಾಗತ!' : 'Welcome to HyloDirect!'}
                    </h1>
                    <p className="text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                      {isKn
                        ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು ನಿಮ್ಮನ್ನು ಹೇಗೆ ಸಂಬೋಧಿಸಬೇಕು?'
                        : 'How should local stores address you?'}
                    </p>
                  </div>

                  {banner.type === 'error' && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  <form onSubmit={handleSavePostOtpName} className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="post-otp-full-name"
                        className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                        className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={savingName || fullName.trim().length < 2}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
                    >
                      {savingName && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>{isKn ? 'ಉಳಿಸಿ ಮತ್ತು ಮುಂದುವರಿಯಿರಿ' : 'Save & Continue'}</span>
                    </button>
                  </form>
                </div>
              ) : (
                <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-5">
                  {/* 2-segment toggle: Sign In | Create Account */}
                  <div
                    role="tablist"
                    aria-label={t('heroEyebrow')}
                    className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signin'}
                      onClick={() => {
                        setMode('signin');
                        setBanner({ type: 'idle' });
                        setVerifyStage(null);
                      }}
                      className={`min-h-[44px] whitespace-nowrap rounded-xl px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
                        mode === 'signin'
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('tabSignIn')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={mode === 'signup'}
                      onClick={() => {
                        setMode('signup');
                        setBanner({ type: 'idle' });
                        setVerifyStage(null);
                      }}
                      className={`min-h-[44px] whitespace-nowrap rounded-xl px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] ${
                        mode === 'signup'
                          ? 'bg-[#1E3A8A] text-white shadow-xs dark:bg-blue-600'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {t('tabCreate')}
                    </button>
                  </div>

                  {capturedRefCode && !isAdminRecoveryMode && (
                    <div
                      role="status"
                      className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                      <span>
                        {isKn
                          ? `ರೇಫರಲ್ ಕೋಡ್ ${capturedRefCode} ಅನ್ವಯಿಸಲಾಗಿದೆ — ಪೂರ್ಣಗೊಳಿಸಲು ಸೈನ್ ಅಪ್ ಮಾಡಿ.`
                          : `Referral code ${capturedRefCode} applied — complete sign-up to link it.`}
                      </span>
                    </div>
                  )}

                  {isAdminRecoveryMode && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                      <span>
                        Admin Break-Glass Recovery Mode: sign in with your verified secondary recovery email or server-configured bootstrap account to restore Super Admin access.
                      </span>
                    </div>
                  )}

                  {isProtectedRedirect && safeNext?.includes('/checkout') && (
                    <p className="mt-2.5 text-center text-xs font-medium text-[#1E3A8A] dark:text-blue-300">
                      {isKn
                        ? 'ನಿಮ್ಮ ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ — ಬುಟ್ಟಿಯ ಸಾಮಾನುಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ.'
                        : 'Sign in to finish your order — your cart is saved.'}
                    </p>
                  )}

                  {banner.type === 'error' && (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  {banner.type === 'success' && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      <span>{banner.message}</span>
                    </div>
                  )}

                  {authChannel === 'otp' && !isAdminRecoveryMode ? (
                    <div className="mt-4 space-y-3.5">
                      <MobileOtpWidget
                        locale={locale}
                        mode="login"
                        portal="customer"
                        resetKey={`${mode}:${authChannel}`}
                        title={mode === 'signup' ? t('otpCreateTitle') : t('otpTitle')}
                        subtitle={mode === 'signup' ? t('otpCreateSubtitle') : t('otpSubtitle')}
                        helperText={t('otpHelper')}
                        submitLabel={t('otpCta')}
                        onBeforeSend={handleCustomerBeforeOtpSend}
                        topSlot={
                          mode === 'signup' ? (
                            <div>
                              <label
                                htmlFor="cust-otp-fullname"
                                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                              >
                                {t('fullNameLabel')} *
                              </label>
                              <input
                                id="cust-otp-fullname"
                                type="text"
                                autoComplete="name"
                                value={fullName}
                                onChange={(e) => {
                                  setFullName(e.target.value);
                                  if (banner.type === 'error') setBanner({ type: 'idle' });
                                }}
                                placeholder={t('fullNamePlaceholder')}
                                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                              />
                            </div>
                          ) : undefined
                        }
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
                        <span className="text-[11px] font-medium tracking-wider text-slate-500 uppercase dark:text-slate-400">
                          {t('orDivider')}
                        </span>
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={googleBusy || busy}
                          onClick={handleGoogleAuth}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 shadow-2xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
                        >
                          {googleBusy ? (
                            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1E3A8A] dark:text-blue-300" />
                          ) : (
                            <GoogleGIcon />
                          )}
                          <span>{t('channelGoogle')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={googleBusy || busy}
                          onClick={() => {
                            setAuthChannel('email');
                            setBanner({ type: 'idle' });
                          }}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 shadow-2xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
                        >
                          <Mail className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" />
                          <span>{t('channelEmail')}</span>
                        </button>
                      </div>

                      {legalMicrocopy}
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-200">
                          {mode === 'signup' ? t('tabCreate') : t('tabSignIn')}
                        </h1>
                        {!isAdminRecoveryMode && (
                          <button
                            type="button"
                            onClick={() => {
                              setAuthChannel('otp');
                              setBanner({ type: 'idle' });
                            }}
                            className="min-h-[36px] whitespace-nowrap text-xs font-medium text-[#1E3A8A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
                          >
                            {t('backToOtp')}
                          </button>
                        )}
                      </div>

                      <form onSubmit={handleEmailSubmit} className="space-y-2.5">
                        {mode === 'signup' && (
                          <>
                            <div>
                              <label
                                htmlFor="email-signup-name"
                                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                              />
                            </div>

                            <div>
                              <label
                                htmlFor="email-signup-phone"
                                className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                              />
                            </div>
                          </>
                        )}

                        <div>
                          <label
                            htmlFor="customer-email"
                            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="customer-password"
                            className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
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
                              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-12 pl-3.5 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-[#F59E0B] dark:focus-visible:ring-[#F59E0B] sm:text-sm"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((prev) => !prev)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute top-0 right-0 flex h-[44px] w-[44px] items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          {mode === 'signup' ? (
                            <p className="mt-1 text-xs font-normal text-slate-600 dark:text-slate-400">
                              {isKn ? 'ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು ಅಗತ್ಯ' : 'Minimum 6 characters required'}
                            </p>
                          ) : (
                            <div className="mt-1 text-right">
                              <button
                                type="button"
                                onClick={handleForgotPassword}
                                className="min-h-[36px] whitespace-nowrap text-xs font-medium text-[#1E3A8A] hover:underline dark:text-blue-300"
                              >
                                {isKn ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?' : 'Forgot password?'}
                              </button>
                            </div>
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={busy || googleBusy}
                          className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 text-sm font-medium text-white shadow-xs transition hover:bg-[#14295F] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                        >
                          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                          <span>
                            {mode === 'signup' ? t('tabCreate') : t('tabSignIn')}
                          </span>
                        </button>
                      </form>

                      <div className="flex items-center gap-3">
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        <span className="text-[11px] font-medium tracking-wider text-slate-500 uppercase dark:text-slate-400">
                          {t('orDivider')}
                        </span>
                        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                      </div>

                      <button
                        type="button"
                        disabled={googleBusy || busy}
                        onClick={handleGoogleAuth}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-900 shadow-2xs transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
                      >
                        {googleBusy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1E3A8A] dark:text-blue-300" />
                        ) : (
                          <GoogleGIcon />
                        )}
                        <span>{t('channelGoogle')}</span>
                      </button>

                      {legalMicrocopy}
                    </div>
                  )}
                </div>
              )}

              <div className="text-center">
                <Link
                  href={`/${locale}/vendor`}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1 px-2 text-xs font-normal text-slate-600 transition hover:text-[#1E3A8A] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:text-slate-400 dark:hover:text-blue-300 dark:focus-visible:ring-[#F59E0B]"
                >
                  <span>{t('sellerLinkPrefix')}</span>
                  <span className="font-medium text-[#1E3A8A] dark:text-blue-300">
                    {t('sellerLinkCta')}
                  </span>
                </Link>
              </div>
            </div>

            {/* Right Column on desktop / Below Auth Card on mobile: Hero Card + 3-Col Quick Info Row */}
            <div className="space-y-3.5 lg:col-span-6">
              {/* 4. Compact Visual Hero Card */}
              <CustomerHeroCard
                capsule={t('heroCapsule')}
                headline={t('heroTitle')}
                subtitle={t('heroSubtitle')}
                fallbackTag={t('heroFallbackTag')}
              />

              {/* 5. 3-Column Quick Info Row */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => scrollToElement(benefitsRef.current)}
                  className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-1.5 py-2.5 text-center shadow-2xs transition hover:border-[#1E3A8A]/35 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/70 dark:focus-visible:ring-[#F59E0B]"
                >
                  <Timer className="h-5 w-5 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-tight text-slate-900 dark:text-slate-200 sm:text-xs">
                    {t('quickPickup')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => scrollToElement(benefitsRef.current)}
                  className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-1.5 py-2.5 text-center shadow-2xs transition hover:border-[#1E3A8A]/35 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/70 dark:focus-visible:ring-[#F59E0B]"
                >
                  <TicketPercent className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-tight text-slate-900 dark:text-slate-200 sm:text-xs">
                    {t('quickRefer')}
                  </span>
                </button>

                <Link
                  href={`/${locale}/how-it-works`}
                  className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-1.5 py-2.5 text-center shadow-2xs transition hover:border-[#1E3A8A]/35 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700/70 dark:focus-visible:ring-[#F59E0B]"
                >
                  <CircleHelp className="h-5 w-5 shrink-0 text-[#047857] dark:text-emerald-300" aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-tight text-slate-900 dark:text-slate-200 sm:text-xs">
                    {t('quickHow')}
                  </span>
                </Link>
              </div>
            </div>
          </div>

          {/* 6. Tabbed Comparison Card (flat single card, no nested heavy borders) */}
          <section
            ref={compareRef}
            id="customer-how-section"
            aria-labelledby="customer-compare-heading"
            className="scroll-mt-20 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-800 sm:p-5"
          >
            <div>
              <p className="text-[11px] font-medium tracking-wider text-[#1E3A8A] uppercase dark:text-blue-300">
                {t('compareEyebrow')}
              </p>
              <h2
                id="customer-compare-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-200 sm:text-lg"
              >
                {t('compareTitle')}
              </h2>
            </div>

            <div
              role="tablist"
              aria-label={t('compareTitle')}
              className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={compareTab === 'shops'}
                onClick={() => setCompareTab('shops')}
                className={`min-h-[40px] whitespace-nowrap rounded-xl px-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] sm:text-sm ${
                  compareTab === 'shops'
                    ? 'bg-white text-[#1E3A8A] shadow-2xs dark:bg-slate-800 dark:text-blue-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t('tabVsShops')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compareTab === 'apps'}
                onClick={() => setCompareTab('apps')}
                className={`min-h-[40px] whitespace-nowrap rounded-xl px-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] sm:text-sm ${
                  compareTab === 'apps'
                    ? 'bg-white text-[#1E3A8A] shadow-2xs dark:bg-slate-800 dark:text-blue-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t('tabVsApps')}
              </button>
            </div>

            <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-700/70">
              {comparePoints.map((point) => (
                <li
                  key={point}
                  className="flex items-start gap-2.5 py-2.5 text-xs font-normal leading-snug text-slate-700 dark:text-slate-300 sm:text-sm"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]"
                    aria-hidden="true"
                  />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* 7. Benefits List (4 compact horizontal white cards) */}
          <section
            ref={benefitsRef}
            id="customer-benefits-heading"
            aria-labelledby="customer-benefits-title"
            className="scroll-mt-20 space-y-2.5"
          >
            <div className="px-0.5">
              <p className="text-[11px] font-medium tracking-wider text-[#1E3A8A] uppercase dark:text-blue-300">
                {t('benefitsEyebrow')}
              </p>
              <h2
                id="customer-benefits-title"
                className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-200 sm:text-xl"
              >
                {t('benefitsTitle')}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {benefits.map(({ key, icon: Icon, title, desc, badgeClass }) => (
                <article
                  key={key}
                  className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 dark:border-slate-700 dark:bg-slate-800"
                >
                  <span
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${badgeClass}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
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

        {/* 8. Footer */}
        <HyloTrustFooter
          locale={locale}
          variant="customer"
          compact
          customMessage={t('footerLine')}
          className="mt-5"
        />
      </main>
    </div>
  );
}

export default function LoginPage() {
  return <CustomerAuthContent />;
}
