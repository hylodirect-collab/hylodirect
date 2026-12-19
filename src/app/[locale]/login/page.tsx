'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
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
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Smartphone,
} from 'lucide-react';
import { clientAuth } from '@/lib/firebase/client';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { SessionUser, useAuthSession } from '@/components/auth/AuthSessionProvider';
import { MobileOtpWidget, type OtpVerifiedPayload } from '@/components/vendor/MobileOtpWidget';
import { HyloFullPageLoader } from '@/components/common/HyloLoaders';
import { getHyloMessage } from '@/lib/messages/catalog';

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

function getSafeNextPath(rawNext: string | null, locale: 'en' | 'kn'): string | null {
  if (!rawNext) return null;
  if (
    rawNext.startsWith('/') &&
    !rawNext.startsWith('//') &&
    !rawNext.includes('\\') &&
    !/[\u0000-\u001f]/.test(rawNext)
  ) {
    try {
      const destination = new URL(rawNext, 'https://hylodirect.invalid');
      const isSameLocale =
        destination.pathname === `/${locale}` ||
        destination.pathname.startsWith(`/${locale}/`);
      const isLoginPage = destination.pathname === `/${locale}/login`;
      if (destination.origin === 'https://hylodirect.invalid' && isSameLocale && !isLoginPage) {
        return `${destination.pathname}${destination.search}${destination.hash}`;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function mapFirebaseError(err: unknown, isKn: boolean): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return isKn
        ? 'ಇಮೇಲ್ ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ತಪ್ಪಾಗಿದೆ.'
        : 'Invalid email or password. Please try again.';
    case 'auth/email-already-in-use':
      return isKn
        ? 'ಈ ಇಮೇಲ್ ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಲ್ಪಟ್ಟಿದೆ. ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.'
        : 'This email is already registered. Please sign in instead.';
    case 'auth/weak-password':
      return isKn
        ? 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು.'
        : 'Password must be at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return isKn ? 'Google ಸೈನ್-ಇನ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' : 'Google sign-in was cancelled.';
    case 'auth/too-many-requests':
      return isKn
        ? 'ಹಲವು ಪ್ರಯತ್ನಗಳಾಗಿವೆ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.'
        : 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error
        ? err.message
        : isKn
        ? 'ಲಾಗಿನ್ ವಿಫಲವಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
        : 'Authentication failed. Please try again.';
  }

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
  onSync: (params: { modeParam: string | null; nextParam: string | null; recoveryParam: string | null }) => void;
}) {
  const searchParams = useSearchParams();
  const modeParam = searchParams.get('mode');
  const nextParam = searchParams.get('next');
  const recoveryParam = searchParams.get('recovery');
  useEffect(() => {
    const id = window.setTimeout(() => {
      onSync({ modeParam, nextParam, recoveryParam });
    }, 0);
    return () => window.clearTimeout(id);
  }, [modeParam, nextParam, recoveryParam, onSync]);
  return null;
}

function CustomerAuthContent() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user: sessionUser, completeFirebaseSignIn, completeCustomTokenSignIn } = useAuthSession();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [authChannel, setAuthChannel] = useState<'standard' | 'otp'>('standard');
  const [rawNextParam, setRawNextParam] = useState<string | null>(null);
  const [isAdminRecoveryMode, setIsAdminRecoveryMode] = useState(false);
  const safeNext = getSafeNextPath(rawNextParam, locale);
  const handleQuerySync = useCallback(
    ({
      modeParam,
      nextParam,
      recoveryParam,
    }: {
      modeParam: string | null;
      nextParam: string | null;
      recoveryParam: string | null;
    }) => {
      if (modeParam === 'signup' && recoveryParam !== 'admin') setMode('signup');
      if (recoveryParam === 'admin') {
        setIsAdminRecoveryMode(true);
        setMode('signin');
      }
      setRawNextParam(nextParam);
    },
    []
  );
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [pincode, setPincode] = useState('581205');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [authStage, setAuthStage] = useState<string | null>(null);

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

    // Protected pages require login; keep guests safely on storefront or browsable routes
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
    if (sessionUser && !busy && !googleBusy) redirectAfterAuth(sessionUser);
    // Redirect when a secure session is established.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionUser, busy, googleBusy, locale, safeNext]);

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
    if (!payload.customToken) return;
    setAuthStage(getHyloMessage('session', 'loading', locale));
    try {
      const session = await completeCustomTokenSignIn(payload.customToken, {
        requestedRole: 'customer',
      });
      redirectAfterAuth(session);
    } catch (err) {
      setErrorMsg(mapFirebaseError(err, isKn));
    } finally {
      setAuthStage(null);
    }
  };

  const handleGoogleAuth = async () => {
    if (googleBusy || busy) return;
    setErrorMsg(null);
    setInfoMsg(null);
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
          profile: mode === 'signup' ? { phone, pincode } : undefined,
        }),
        30_000,
        isKn
          ? 'ಸುರಕ್ಷಿತ ಸೆಷನ್ ಸ್ಥಾಪಿಸಲು ಸಮಯ ಮೀರಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Secure session setup timed out. Please try again.'
      );
      setAuthStage(getHyloMessage('session', 'loading', locale));
      redirectAfterAuth(session);
    } catch (err) {
      setErrorMsg(mapFirebaseError(err, isKn));
    } finally {
      setGoogleBusy(false);
      setAuthStage(null);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setErrorMsg(
        isKn ? 'ದಯವಿಟ್ಟು ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.' : 'Please enter your email and password.'
      );
      return;
    }

    if (mode === 'signup') {
      const cleanName = fullName.trim();
      const cleanPhone = phone.replace(/\D/g, '');
      const cleanPin = pincode.trim();

      if (!cleanName) {
        setErrorMsg(isKn ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your full name.');
        return;
      }
      if (!/^\d{10}$/.test(cleanPhone)) {
        setErrorMsg(
          isKn
            ? 'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
            : 'Please enter a valid 10-digit mobile number.'
        );
        return;
      }
      if (!/^\d{6}$/.test(cleanPin)) {
        setErrorMsg(
          isKn ? 'ಮಾನ್ಯವಾದ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Please enter a valid 6-digit pincode.'
        );
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(clientAuth, cleanEmail, password);
        const session = await completeFirebaseSignIn(cred.user, {
          requestedRole: 'customer',
          profile: { fullName: fullName.trim(), phone, pincode },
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
      setErrorMsg(mapFirebaseError(err, isKn));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg(
        isKn
          ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರುಹೊಂದಿಸಲು ಮೊದಲು ನಿಮ್ಮ ಇಮೇಲ್ ನಮೂದಿಸಿ.'
          : 'Enter your email address above first to reset your password.'
      );
      return;
    }
    try {
      await sendPasswordResetEmail(clientAuth, cleanEmail);
      setInfoMsg(
        isKn
          ? `${cleanEmail} ಗೆ ಪಾಸ್‌ವರ್ಡ್ ರೀಸೆಟ್ ಲಿಂಕ್ ಕಳುಹಿಸಲಾಗಿದೆ.`
          : `Password reset link sent to ${cleanEmail}.`
      );
    } catch (err) {
      setErrorMsg(mapFirebaseError(err, isKn));
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <Suspense fallback={null}>
        <LoginQuerySync onSync={handleQuerySync} />
      </Suspense>
      {authStage && (
        <div className="fixed inset-0 z-[120]">
          <HyloFullPageLoader locale={locale} message={authStage} />
        </div>
      )}
      {/* Compact Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <HyloDirectLogo className="h-9 w-9" />
            <span className="text-lg font-extrabold tracking-tight text-[#1E3A8A]">
              Hylo<span className="text-[#F59E0B]">Direct</span>
            </span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto flex max-w-md flex-col justify-center px-4 py-7">
        {/* Main Auth Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
          {/* 2-Tab Segmented Switcher */}
          <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`rounded-xl py-2.5 text-xs font-extrabold transition ${
                mode === 'signin'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isKn ? 'ಸೈನ್ ಇನ್' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`rounded-xl py-2.5 text-xs font-extrabold transition ${
                mode === 'signup'
                  ? 'bg-[#1E3A8A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isKn ? 'ಹೊಸ ಖಾತೆ' : 'Create Account'}
            </button>
          </div>

          {/* Admin Break-Glass Recovery Banner */}
          {isAdminRecoveryMode && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>
                Admin Break-Glass Recovery Mode: sign in with your verified secondary recovery email or server-configured bootstrap account to restore Super Admin access.
              </span>
            </div>
          )}

          {/* Redirect Context Helper */}
          {isProtectedRedirect && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-semibold text-[#1E3A8A]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A8A]" />
              <span>
                {safeNext?.includes('/checkout')
                  ? isKn
                    ? 'ನಿಮ್ಮ ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ — ನಿಮ್ಮ ಬುಟ್ಟಿಯಲ್ಲಿರುವ ಸಾಮಾನುಗಳು ಸುರಕ್ಷಿತವಾಗಿವೆ.'
                    : 'Sign in to complete your order — your cart items are saved and waiting.'
                  : isKn
                    ? 'ನಿಮ್ಮ ಆರ್ಡರ್‌ಗಳು ಮತ್ತು ಖಾತೆಯನ್ನು ನೋಡಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.'
                    : 'Please sign in to access your orders and account details.'}
              </span>
            </div>
          )}

          {/* Alerts */}
          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Quick Auth Channel Selector (Mobile OTP vs Email / Google) */}
          {!isAdminRecoveryMode && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-700">
                {authChannel === 'otp'
                  ? isKn
                    ? 'ಮೊಬೈಲ್ OTP ಮೂಲಕ ಪ್ರವೇಶ'
                    : 'Signing in with Mobile OTP'
                  : isKn
                    ? 'OTP ಮೂಲಕ ತ್ವರಿತ ಲಾಗಿನ್ ಬೇಕೇ?'
                    : 'Prefer instant Mobile OTP?'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAuthChannel((prev) => (prev === 'otp' ? 'standard' : 'otp'));
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#1E3A8A] ring-1 ring-slate-200 hover:bg-blue-50"
              >
                <Smartphone className="h-3.5 w-3.5 text-[#10B981]" />
                <span>
                  {authChannel === 'otp'
                    ? isKn
                      ? 'ಇಮೇಲ್ / Google ಬಳಸಿ'
                      : 'Use Email / Google'
                    : isKn
                      ? 'ಮೊಬೈಲ್ OTP ಬಳಸಿ'
                      : 'Continue with Mobile OTP'}
                </span>
              </button>
            </div>
          )}

          {authChannel === 'otp' && !isAdminRecoveryMode ? (
            <div className="mt-4">
              <MobileOtpWidget
                locale={locale}
                mode="login"
                portal="customer"
                title={
                  mode === 'signup'
                    ? isKn
                      ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಖಾತೆ ತೆರೆಯಿರಿ'
                      : 'Register with Mobile OTP'
                    : isKn
                      ? 'ಮೊಬೈಲ್ OTP ಮೂಲಕ ಸೈನ್ ಇನ್'
                      : 'Sign In with Mobile OTP'
                }
                subtitle={
                  isKn
                    ? 'ನಿಮ್ಮ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ — ತಕ್ಷಣ ಪರಿಶೀಲನೆ ಕೋಡ್ ಪಡೆಯಿರಿ.'
                    : 'Enter your 10-digit Indian mobile number for instant 1-tap verification.'
                }
                onVerified={handleCustomerOtpSuccess}
                onSmsFallback={() => {
                  setAuthChannel('standard');
                  setErrorMsg(null);
                }}
              />
            </div>
          ) : (
            <>
          {/* Google Sign-In Button */}
          <button
            type="button"
            disabled={googleBusy || busy}
            onClick={handleGoogleAuth}
            className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            {googleBusy ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#1E3A8A]" />
            ) : (
              <GoogleGIcon />
            )}
            <span>
              {mode === 'signup'
                ? isKn
                  ? 'Google ಮೂಲಕ ಖಾತೆ ತೆರೆಯಿರಿ'
                  : 'Sign up with Google'
                : isKn
                ? 'Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ'
                : 'Continue with Google'}
            </span>
          </button>

          {/* Divider */}
          <div className="my-4 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium text-slate-400">
              {mode === 'signup'
                ? isKn
                  ? 'ಅಥವಾ ಇಮೇಲ್‌ನೊಂದಿಗೆ ತೆರೆಯಿರಿ'
                  : 'or create with email'
                : isKn
                ? 'ಅಥವಾ ಇಮೇಲ್‌ನೊಂದಿಗೆ ಸೈನ್ ಇನ್'
                : 'or sign in with email'}
            </span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Email / Profile Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {isKn ? 'ಪೂರ್ಣ ಹೆಸರು' : 'Full Name'}
                  </label>
                  <input
                    required
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isKn ? 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು ನಮೂದಿಸಿ' : 'Enter your full name'}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {isKn ? '10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (+91)' : '10-Digit Mobile Number (+91)'}
                  </label>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="9845012345"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {isKn ? 'ಡಿಫಾಲ್ಟ್ ಪಿನ್‌ಕೋಡ್' : 'Default Pincode'}
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="581205"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
                  />
                  <div className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                    <span>
                      {isKn
                        ? 'ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಫೋನ್ & ಪಿನ್‌ಕೋಡ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಭರ್ತಿಯಾಗುತ್ತದೆ'
                        : 'Auto-fills your phone & pincode at checkout'}
                    </span>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {isKn ? 'ಇಮೇಲ್ ವಿಳಾಸ' : 'Email Address'}
              </label>
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                {isKn ? 'ಪಾಸ್‌ವರ್ಡ್' : 'Password'}
              </label>
              <div className="relative">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-2.5 right-2.5 rounded-lg p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === 'signin' && (
                <div className="mt-1.5 text-right">
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    className="text-[11px] font-bold text-[#1E3A8A] hover:underline"
                  >
                    {isKn ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?' : 'Forgot password?'}
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy || googleBusy}
              className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#1E3A8A]/95 disabled:opacity-50"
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

          {mode === 'signup' && (
            <p className="mt-4 text-center text-xs text-slate-500">
              {isKn ? 'ಈಗಾಗಲೇ ಖಾತೆ ಇದೆಯೇ? ' : 'Already have an account? '}
              <button
                type="button"
                onClick={() => setMode('signin')}
                className="font-bold text-[#1E3A8A] hover:underline"
              >
                {isKn ? 'ಸೈನ್ ಇನ್' : 'Sign In'}
              </button>
            </p>
          )}
            </>
          )}
        </div>

        {/* Secondary Guest Option (Customer Portal Only) */}
        <section
          aria-label={isKn ? 'ಲಾಗಿನ್ ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ' : 'Browse as a guest'}
          className="mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4 text-center shadow-2xs"
        >
          <button
            type="button"
            onClick={handleContinueAsGuest}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-extrabold text-[#1E3A8A] transition hover:border-[#1E3A8A] hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B]"
          >
            <span>{isKn ? 'ಲಾಗಿನ್ ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ' : 'Continue without login'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
            {isKn
              ? 'ಅತಿಥಿಯಾಗಿ ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ ಮತ್ತು ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿ. ಆರ್ಡರ್ ಮಾಡಲು, ಆರ್ಡರ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಮತ್ತು ಇಚ್ಛಾಪಟ್ಟಿ ಸಿಂಕ್ ಮಾಡಲು ಸೈನ್ ಇನ್ ಅಗತ್ಯವಿದೆ.'
              : 'Browse local stores and add items to your cart right away. Sign in is only needed at checkout to place orders, track deliveries, and sync your wishlist.'}
          </p>
        </section>

        {/* Store Owner Partner Link */}
        <div className="mt-5 flex flex-col items-center gap-1.5 text-center">
          <Link
            href={`/${locale}/vendor`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 transition hover:text-[#1E3A8A]"
          >
            <span>{isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕರೇ? ' : 'Store Owner or Seller? '}</span>
            <span className="font-bold text-[#1E3A8A]">
              {isKn ? 'ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್‌ಗೆ ಹೋಗಿ' : 'Open Seller Portal'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#1E3A8A]" />
          </Link>
          <Link
            href={`/${locale}/partner`}
            className="text-[11px] font-medium text-slate-400 hover:text-[#1E3A8A]"
          >
            {isKn ? 'ಪಾರ್ಟ್ನರ್ ಮಾಹಿತಿ ನೋಡಿ' : 'Learn about becoming a store partner'}
          </Link>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return <CustomerAuthContent />;
}
