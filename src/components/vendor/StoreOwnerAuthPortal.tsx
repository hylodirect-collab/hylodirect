'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from 'next-intl';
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
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
  Store,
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
import { MobileOtpWidget, type OtpVerifiedPayload } from '@/components/vendor/MobileOtpWidget';
import { SellerOnboardingWizard } from '@/components/vendor/SellerOnboardingWizard';
import { apiFetch } from '@/lib/api/client';
import { clientAuth } from '@/lib/firebase/client';
import { getHyloMessage } from '@/lib/messages/catalog';
import { captureReferralCodeFromQuery, registerPendingReferralIfPresent } from '@/lib/referrals/client';
import { getClaimedLeadPrefill } from '@/lib/leads/claim-client';

type AuthEntryTab = 'seller' | 'owner';
type OwnerAuthMode = 'signin' | 'signup';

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

function mapSellerAuthError(err: unknown, isKn: boolean): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return isKn
        ? 'ಇಮೇಲ್ ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.'
        : 'Invalid email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return isKn
        ? 'ಈ ಇಮೇಲ್ ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಲ್ಪಟ್ಟಿದೆ. ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಟ್ಯಾಬ್ ಬಳಸಿ.'
        : 'This email is already registered. Switch to Sign In above to continue with this account.';
    case 'auth/weak-password':
      return isKn
        ? 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು.'
        : 'Password must be at least 6 characters long.';
    case 'auth/popup-closed-by-user':
      return isKn ? 'Google ಸೈನ್-ಇನ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' : 'Google sign-in was cancelled.';
    case 'auth/popup-blocked':
      return isKn
        ? 'ಬ್ರೌಸರ್ ಪಾಪ್-ಅಪ್ ತಡೆದಿದೆ. ದಯವಿಟ್ಟು ಪಾಪ್-ಅಪ್ ಅನುಮತಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
        : 'Your browser blocked the Google sign-in popup. Please allow popups and try again.';
    case 'auth/too-many-requests':
      return isKn
        ? 'ಹಲವು ಪ್ರಯತ್ನಗಳಾಗಿವೆ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.'
        : 'Too many attempts. Please wait a moment and try again.';
    case 'auth/firebase-app-check-token-is-invalid':
    case 'appCheck/fetch-status-error':
    case 'appCheck/fetch-network-error':
    case 'appCheck/recaptcha-error':
      return isKn
        ? 'ಆ್ಯಪ್ ಭದ್ರತಾ ಪರಿಶೀಲನೆ (App Check) ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.'
        : 'App security verification (App Check) failed or timed out. Please retry in a moment or refresh the page.';
    default:
      if (err instanceof Error && /app[-_\s]?check/i.test(err.message)) {
        return isKn
          ? 'ಆ್ಯಪ್ ಭದ್ರತಾ ಪರಿಶೀಲನೆ (App Check) ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.'
          : 'App security verification (App Check) failed. Please retry or refresh the page.';
      }
      return err instanceof Error
        ? err.message
        : isKn
          ? 'ಲಾಗಿನ್ ವಿಫಲವಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Authentication failed. Please try again.';
  }
}

export function StoreOwnerAuthPortal({ forceOnboardingView = false }: { forceOnboardingView?: boolean }) {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, ready, completeFirebaseSignIn, completeCustomTokenSignIn, logout } = useAuthSession();

  const initialTab: AuthEntryTab =
    searchParams.get('entry') === 'owner' ? 'owner' : 'seller';
  const initialMode: OwnerAuthMode =
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin';
  const safeNext = getSafeVendorNext(searchParams.get('next'), locale);
  const rawRefParam = searchParams.get('ref');
  const [capturedRefCode, setCapturedRefCode] = useState<string | null>(null);
  const [claimedStoreName, setClaimedStoreName] = useState<string | null>(null);

  useEffect(() => {
    const prefill = getClaimedLeadPrefill();
    if (prefill?.name) {
      setClaimedStoreName(prefill.name);
    }
  }, []);

  useEffect(() => {
    const code = captureReferralCodeFromQuery(rawRefParam);
    if (code) {
      setCapturedRefCode(code);
      if (user) {
        void registerPendingReferralIfPresent();
      }
    }
  }, [rawRefParam, user]);

  const [entryTab, setEntryTab] = useState<AuthEntryTab>(initialTab);
  const [ownerMode, setOwnerMode] = useState<OwnerAuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [authStage, setAuthStage] = useState<string | null>(null);
  const [verifyStage, setVerifyStage] = useState<HyloVerificationStage | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const [checkingStoreState, setCheckingStoreState] = useState(false);
  const [showOnboardingWizard, setShowOnboardingWizard] = useState(forceOnboardingView);
  const [newSellerReadyCard, setNewSellerReadyCard] = useState(false);
  const otpFlowActiveRef = useRef(false);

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
    setErrorMsg(null);
    setInfoMsg(null);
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
      setErrorMsg(mapSellerAuthError(err, isKn));
    } finally {
      setGoogleBusy(false);
      setAuthStage(null);
    }
  };

  const handleEmailOwnerSubmit = async (e: React.FormEvent) => {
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

    if (ownerMode === 'signup' && !fullName.trim()) {
      setErrorMsg(isKn ? 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your full name.');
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
        setInfoMsg(
          isKn
            ? `HyloDirect ಶಿಗ್ಗಾಂವ್: ${cleanEmail} ಗೆ ಪರಿಶೀಲನೆ ಇಮೇಲ್ ಕಳುಹಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಇನ್‌ಬಾಕ್ಸ್ ಅಥವಾ ಸ್ಪ್ಯಾಮ್ ಪರಿಶೀಲಿಸಿ, ಈಗ ಅಂಗಡಿ ನೋಂದಣಿ ಪೂರ್ಣಗೊಳಿಸೋಣ!`
            : `HyloDirect Shiggaon: Verification link sent to ${cleanEmail}. Check your inbox (or spam folder) and let's finish setting up your store!`
        );
      } else {
        const cred = await signInWithEmailAndPassword(clientAuth, cleanEmail, password);
        await completeFirebaseSignIn(cred.user, {
          requestedRole: 'vendor',
          upgradeToVendor: true,
        });
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/email-already-in-use') {
        setOwnerMode('signin');
      }
      setErrorMsg(mapSellerAuthError(err, isKn));
    } finally {
      setBusy(false);
      setAuthStage(null);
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
      setErrorMsg(mapSellerAuthError(err, isKn));
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-slate-900">
      {verifyStage ? (
        <HyloVerificationStageLoader
          variant="fullscreen"
          locale={locale}
          stage={verifyStage}
          portal="seller"
        />
      ) : authStage ? (
        <div className="fixed inset-0 z-[120]">
          <HyloFullPageLoader locale={locale} message={authStage} />
        </div>
      ) : null}

      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3">
          <Link href={`/${locale}/partner`} className="flex items-center gap-2.5">
            <HyloDirectLogo className="h-9 w-9" />
            <div>
              <span className="block text-base font-extrabold tracking-tight text-[#1E3A8A]">
                Hylo<span className="text-[#F59E0B]">Direct</span>
              </span>
              <span className="block text-xs font-bold text-slate-500">
                {isKn ? 'ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್ & ಆನ್‌ಬೋರ್ಡಿಂಗ್' : 'Seller Portal & Store Onboarding'}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {user && (
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isKn ? 'ಹೊರಬನ್ನಿ' : 'Sign Out'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
        {user && checkingStoreState ? (
          <HyloVerificationStageLoader
            variant="inline"
            locale={locale}
            stage="resolving_profile"
            portal="seller"
          />
        ) : user && showOnboardingWizard ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1E3A8A]/15 bg-white px-4 py-3 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A]">
                  <Store className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-slate-900">
                    {newSellerReadyCard
                      ? isKn
                        ? 'ಹೊಸ ಮಾರಾಟಗಾರರಾಗಿ ನೋಂದಾಯಿಸಿ'
                        : 'Register as a Seller on HyloDirect'
                      : isKn
                        ? 'ನಿಮ್ಮ ಅಂಗಡಿ ನೋಂದಣಿ'
                        : 'Complete Your Store Registration'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {user.displayName || user.email || (user.phone ? `+91 ${user.phone}` : '')}
                  </p>
                </div>
              </div>
              {user.role === 'vendor' && (
                <Link
                  href={`/${locale}/vendor/dashboard`}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-[#1E3A8A] hover:bg-blue-50"
                >
                  {isKn ? 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' : 'Dashboard'}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>

            {infoMsg && (
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                <span>{infoMsg}</span>
              </div>
            )}

            <SellerOnboardingWizard locale={locale} />
          </div>
        ) : (
          <div className="space-y-5">
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-extrabold text-[#1E3A8A] ring-1 ring-blue-200">
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                {isKn ? 'ತ್ವರಿತ ಮತ್ತು ಸುರಕ್ಷಿತ ಮಾರಾಟಗಾರರ ಪ್ರವೇಶ' : 'Fast, Hassle-Free Seller Access'}
              </span>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                {isKn ? 'HyloDirect ಮಾರಾಟಗಾರರ ಪೋರ್ಟಲ್' : 'HyloDirect Seller Portal'}
              </h1>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 sm:text-sm">
                {isKn
                  ? 'ಮೊಬೈಲ್ OTP ಮೂಲಕ ತಕ್ಷಣ ಲಾಗಿನ್ ಆಗಿ ಅಥವಾ Store Owner ಖಾತೆಯನ್ನು ರಚಿಸಿ.'
                  : 'Sign in with your mobile number in seconds, or continue with your Store Owner email or Google account.'}
              </p>
            </div>

            {/* Two Distinct Authentication Experiences */}
            {claimedStoreName && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-[#1E3A8A]"
              >
                <Store className="h-4 w-4 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
                <span>
                  {isKn
                    ? `ಅಂಗಡಿ ಕ್ಲೈಮ್ ಸಿದ್ಧವಾಗಿದೆ: ${claimedStoreName} — ವಿವರಗಳನ್ನು ಮೊದಲೇ ಭರ್ತಿ ಮಾಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.`
                    : `Claiming store: ${claimedStoreName} — sign in to prefill your store onboarding.`}
                </span>
              </div>
            )}
            {capturedRefCode && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                <span>
                  {isKn
                    ? `ರೇಫರಲ್ ಕೋಡ್ ${capturedRefCode} ಅನ್ವಯಿಸಲಾಗಿದೆ — ಅಂಗಡಿ ಅನುಮೋದನೆಯ ನಂತರ ಬಹುಮಾನ ಸಿಗುತ್ತದೆ.`
                    : `Referral code ${capturedRefCode} applied — reward activates after store approval.`}
                </span>
              </div>
            )}
            <div className="hd-surface p-5 sm:p-6">
              <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setEntryTab('seller');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-extrabold transition ${
                    entryTab === 'seller'
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಮೊಬೈಲ್ OTP (ಮಾರಾಟಗಾರ)' : 'Mobile OTP'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryTab('owner');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-extrabold transition ${
                    entryTab === 'owner'
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  <span>{isKn ? 'ಇಮೇಲ್ / Google (SO)' : 'Email / Google (SO)'}</span>
                </button>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800"
                >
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

              {entryTab === 'seller' ? (
                <div className="mt-5 space-y-4">
                  <MobileOtpWidget
                    locale={locale}
                    mode="login"
                    portal="seller"
                    onStageChange={setVerifyStage}
                    title={isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಪ್ರವೇಶಿಸಿ' : 'Sign in or Register with Mobile'}
                    subtitle={
                      isKn
                        ? 'ಈಗಾಗಲೇ ಅಂಗಡಿ ಇದ್ದರೆ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹೋಗುತ್ತೀರಿ. ಹೊಸ ಮಾರಾಟಗಾರರಿಗೆ ತ್ವರಿತ ನೋಂದಣಿ ಪ್ರಾರಂಭವಾಗುತ್ತದೆ.'
                        : 'Existing sellers go straight to their dashboard. New numbers start guided onboarding automatically.'
                    }
                    onVerified={handleOtpLoginSuccess}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">
                      {isKn ? 'ಹೊಸ ಮಾರಾಟಗಾರರೇ?' : 'New to selling on HyloDirect?'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryTab('owner');
                        setOwnerMode('signup');
                      }}
                      className="font-bold text-[#1E3A8A] hover:underline"
                    >
                      {isKn ? 'ಅಥವಾ Store Owner ಖಾತೆ ತೆರೆಯಿರಿ →' : 'Or register with Email / Google →'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {ownerMode === 'signup'
                        ? isKn
                          ? 'Store Owner ಖಾತೆ ತೆರೆಯಿರಿ'
                          : 'Create Store Owner Account'
                        : isKn
                          ? 'Store Owner ಸೈನ್ ಇನ್'
                          : 'Store Owner Sign In'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setOwnerMode(ownerMode === 'signup' ? 'signin' : 'signup');
                        setErrorMsg(null);
                      }}
                      className="text-xs font-bold text-[#1E3A8A] hover:underline"
                    >
                      {ownerMode === 'signup'
                        ? isKn
                          ? 'ಈಗಾಗಲೇ ಖಾತೆ ಇದೆಯೇ? ಸೈನ್ ಇನ್'
                          : 'Already registered? Sign In'
                        : isKn
                          ? 'ಹೊಸ ಖಾತೆ ತೆರೆಯಿರಿ'
                          : 'New Store Owner? Sign Up'}
                    </button>
                  </div>

                  {/* Prominent Google Sign-In */}
                  <button
                    type="button"
                    disabled={googleBusy || busy}
                    onClick={() => void handleGoogleOwnerAuth()}
                    className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-extrabold text-slate-800 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    {googleBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#1E3A8A]" />
                    ) : (
                      <GoogleGIcon />
                    )}
                    <span>
                      {isKn ? 'Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ' : 'Continue with Google'}
                    </span>
                  </button>

                  <div className="flex items-center gap-3">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span className="text-xs font-medium text-slate-400">
                      {isKn ? 'ಅಥವಾ ಇಮೇಲ್‌ನೊಂದಿಗೆ' : 'or continue with email'}
                    </span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>

                  <form onSubmit={handleEmailOwnerSubmit} className="space-y-3">
                    {ownerMode === 'signup' && (
                      <div>
                        <label htmlFor="so-fullname" className="mb-1 block text-xs font-bold text-slate-700">
                          {isKn ? 'ಪೂರ್ಣ ಹೆಸರು' : 'Full Name'}
                        </label>
                        <input
                          id="so-fullname"
                          required
                          type="text"
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={isKn ? 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು' : 'Your full name'}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                        />
                      </div>
                    )}

                    <div>
                      <label htmlFor="so-email" className="mb-1 block text-xs font-bold text-slate-700">
                        {isKn ? 'ಇಮೇಲ್ ವಿಳಾಸ' : 'Email Address'}
                      </label>
                      <input
                        id="so-email"
                        required
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@store.com"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
                      />
                    </div>

                    <div>
                      <label htmlFor="so-password" className="mb-1 block text-xs font-bold text-slate-700">
                        {isKn ? 'ಪಾಸ್‌ವರ್ಡ್' : 'Password'}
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
                          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-3.5 text-sm text-slate-900 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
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
                      {ownerMode === 'signin' && (
                        <div className="mt-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleForgotPassword()}
                            className="text-xs font-bold text-[#1E3A8A] hover:underline"
                          >
                            {isKn ? 'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿರಾ?' : 'Forgot password?'}
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy || googleBusy}
                      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
                    >
                      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>
                        {ownerMode === 'signup'
                          ? isKn
                            ? 'Store Owner ಖಾತೆ ರಚಿಸಿ'
                            : 'Create Store Owner Account'
                          : isKn
                            ? 'ಸೈನ್ ಇನ್ ಆಗಿ'
                            : 'Sign In to Seller Portal'}
                      </span>
                    </button>
                  </form>
                </div>
              )}
            </div>

            <div className="text-center">
              <Link
                href={`/${locale}/login`}
                className="text-xs font-semibold text-slate-500 hover:text-[#1E3A8A]"
              >
                {isKn ? 'ಗ್ರಾಹಕರಾಗಿ ಶಾಪಿಂಗ್ ಮಾಡಲು ಬಯಸುವಿರಾ? ಇಲ್ಲಿ ಸೈನ್ ಇನ್ ಮಾಡಿ →' : 'Shopping as a customer? Sign in here →'}
              </Link>
            </div>
          </div>
        )}

        <HyloTrustFooter locale={locale} variant="vendor" compact className="mt-8 mb-20 sm:mb-14" />
      </main>
    </div>
  );
}
