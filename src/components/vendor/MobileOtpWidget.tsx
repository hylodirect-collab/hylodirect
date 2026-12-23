'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  linkWithPhoneNumber,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import { apiFetch } from '@/lib/api/client';
import { clientAuth, initFirebaseAppCheck } from '@/lib/firebase/client';
import type { PhoneOtpProviderType } from '@/types/platform';
import {
  isValidIndianMobile,
  maskMobile,
  normalizeIndianMobile,
} from '@/lib/verification/indian-tax';

export interface OtpVerifiedPayload {
  mode: 'authenticated' | 'linked';
  customToken?: string;
  firebaseUser?: FirebaseUser;
  uid?: string;
  verifiedPhone: string;
  maskedPhone: string;
  verificationStatus?: 'verified' | 'unverified' | 'temporary_review';
  verificationMethod?: 'otp' | 'wa_assisted' | 'manual_fallback';
  isNewAccount?: boolean;
  isExistingSeller?: boolean;
  hasStore?: boolean;
  onboardingStatus?: string;
  currentStep?: number;
}

interface Props {
  locale: 'en' | 'kn';
  mode: 'login' | 'link';
  portal?: 'customer' | 'seller';
  initialPhone?: string;
  otpEnabled?: boolean;
  otpProvider?: PhoneOtpProviderType;
  onBeforeSend?: () => boolean;
  onVerified: (payload: OtpVerifiedPayload) => Promise<void> | void;
  onContinueUnverified?: (payload: {
    phone: string;
    verificationStatus: 'unverified' | 'temporary_review';
    verificationMethod: 'wa_assisted' | 'manual_fallback';
  }) => Promise<void> | void;
  onSmsFallback?: () => void;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  helperText?: string;
}

function mapFirebasePhoneError(
  err: unknown,
  isKn: boolean
): { message: string; suggestFallback: boolean; suggestVisibleCaptcha: boolean } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-phone-number':
      return {
        message: isKn
          ? 'ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit Indian mobile number.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
      };
    case 'auth/billing-not-enabled':
    case 'auth/operation-not-allowed':
      return {
        message: isKn
          ? 'SMS OTP ಸೇವೆ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಇಮೇಲ್ ಅಥವಾ Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ.'
          : 'SMS OTP is not enabled on this project right now. Please continue with Email or Google.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/quota-exceeded':
      return {
        message: isKn
          ? 'SMS ಮಿತಿ ತಲುಪಿದೆ. ದಯವಿಟ್ಟು ಇಮೇಲ್ ಅಥವಾ Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'Daily SMS quota reached. Please continue with Email or Google.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/too-many-requests':
      return {
        message: isKn
          ? 'ಹಲವು OTP ವಿನಂತಿಗಳಾಗಿವೆ. ಸ್ವಲ್ಪ ಸಮಯ ಕಾಯಿರಿ ಅಥವಾ ಇಮೇಲ್ / Google ಬಳಸಿ.'
          : 'Too many OTP requests from this number. Wait a moment or use Email / Google.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/unauthorized-domain':
      return {
        message: isKn
          ? 'ಈ ಡೊಮೇನ್‌ಗೆ ಫೋನ್ ಪರಿಶೀಲನೆ ಅಧಿಕೃತಗೊಂಡಿಲ್ಲ. ದಯವಿಟ್ಟು ಇಮೇಲ್ ಅಥವಾ Google ಬಳಸಿ.'
          : 'Phone verification is not authorized for this domain yet. Please use Email or Google.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
    case 'auth/missing-client-identifier':
    case 'auth/internal-error':
      return {
        message: isKn
          ? 'reCAPTCHA ಭದ್ರತಾ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳ್ಳಲಿಲ್ಲ. ಕೆಳಗಿನ ಪರಿಶೀಲನೆ ಬಾಕ್ಸ್ ಬಳಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಇಮೇಲ್ / Google ಬಳಸಿ.'
          : 'Security verification (reCAPTCHA) did not complete. Retry with the visible check below, or continue with Email / Google.',
        suggestFallback: true,
        suggestVisibleCaptcha: true,
      };
    case 'auth/firebase-app-check-token-is-invalid':
    case 'appCheck/fetch-status-error':
    case 'appCheck/fetch-network-error':
    case 'appCheck/recaptcha-error':
      return {
        message: isKn
          ? 'ಆ್ಯಪ್ ಭದ್ರತಾ ಪರಿಶೀಲನೆ (App Check) ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.'
          : 'App security verification (App Check) failed or timed out. Please retry in a moment or refresh the page.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/network-request-failed':
      return {
        message: isKn
          ? 'ನೆಟ್‌ವರ್ಕ್ ಸಂಪರ್ಕ ವಿಫಲವಾಗಿದೆ. ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Network issue while verifying security check. Check connection and retry.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/invalid-verification-code':
      return {
        message: isKn
          ? 'ನಮೂದಿಸಿದ OTP ಕೋಡ್ ತಪ್ಪಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.'
          : 'Incorrect verification code. Please check your SMS and try again.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
      };
    case 'auth/credential-already-in-use':
    case 'auth/account-exists-with-different-credential':
      return {
        message: isKn
          ? 'ಈ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಈಗಾಗಲೇ ಮತ್ತೊಂದು ಖಾತೆಗೆ ಲಿಂಕ್ ಆಗಿದೆ. ದಯವಿಟ್ಟು ಬೇರೆ ಸಂಖ್ಯೆ ಬಳಸಿ ಅಥವಾ ಮೊಬೈಲ್ OTP ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'This mobile number is already linked to another account. Sign in with Mobile OTP instead, or use another number.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
      };
    case 'auth/provider-already-linked':
      return {
        message: isKn
          ? 'ಈ ಖಾತೆಗೆ ಈಗಾಗಲೇ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಲಿಂಕ್ ಆಗಿದೆ.'
          : 'A mobile number is already linked to this account.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
      };
    case 'auth/code-expired':
    case 'auth/session-expired':
      return {
        message: isKn
          ? 'OTP ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಹೊಸ OTP ಪಡೆಯಿರಿ.'
          : 'This OTP has expired. Tap Resend OTP to receive a fresh code.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
      };
    default: {
      const rawMessage = err instanceof Error ? err.message : '';
      if (/app[-_\s]?check/i.test(rawMessage)) {
        return {
          message: isKn
            ? 'ಆ್ಯಪ್ ಭದ್ರತಾ ಪರಿಶೀಲನೆ (App Check) ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ.'
            : 'App security verification (App Check) failed. Please retry or refresh the page.',
          suggestFallback: true,
          suggestVisibleCaptcha: false,
        };
      }
      return {
        message:
          rawMessage ||
          (isKn
            ? 'OTP ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Could not complete mobile verification. Please try again or use Email / Google.'),
        suggestFallback: true,
        suggestVisibleCaptcha: true,
      };
    }
  }
}

export function MobileOtpWidget({
  locale,
  mode,
  portal = 'seller',
  initialPhone = '',
  otpEnabled,
  otpProvider,
  onBeforeSend,
  onVerified,
  onContinueUnverified,
  onSmsFallback,
  title,
  subtitle,
  submitLabel,
  helperText,
}: Props) {
  const otpDisabledByConfig =
    mode === 'link' &&
    Boolean(onContinueUnverified) &&
    (otpEnabled === false || otpProvider === 'none' || otpProvider === 'wa_assisted');
  const isKn = locale === 'kn';
  const [phone, setPhone] = useState(() => normalizeIndianMobile(initialPhone));
  const [stage, setStage] = useState<'enter_phone' | 'enter_otp'>('enter_phone');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resendSeconds, setResendSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [smsUnavailable, setSmsUnavailable] = useState(false);
  const [captchaMode, setCaptchaMode] = useState<'invisible' | 'normal'>('invisible');
  const [showCaptchaSwitch, setShowCaptchaSwitch] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const recaptchaHostRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const usedTempPhoneSignInRef = useRef<boolean>(false);
  const lastAutoSubmittedRef = useRef<string>('');

  const cleanPhone = normalizeIndianMobile(phone);
  const phoneLooksValid = isValidIndianMobile(cleanPhone);

  const clearRecaptcha = useCallback(() => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore widget clear error if DOM node was detached
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaHostRef.current) {
      recaptchaHostRef.current.replaceChildren();
    }
  }, []);

  useEffect(() => {
    return () => {
      clearRecaptcha();
      confirmationRef.current = null;
    };
  }, [clearRecaptcha]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  // Attempt WebOTP auto-retrieval strictly during enter_otp after SMS has been sent.
  useEffect(() => {
    if (stage !== 'enter_otp' || typeof window === 'undefined' || !('OTPCredential' in window)) {
      return;
    }
    const controller = new AbortController();
    const nav = navigator as Navigator & {
      credentials?: {
        get: (opts: unknown) => Promise<{ code?: string } | null>;
      };
    };
    nav.credentials
      ?.get({
        otp: { transport: ['sms'] },
        signal: controller.signal,
      })
      .then((cred) => {
        if (cred?.code) {
          const digits = cred.code.replace(/\D/g, '').slice(0, 6);
          if (digits.length === 6) setOtp(digits);
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [stage]);

  const createFreshVerifier = useCallback(
    (widgetSize: 'invisible' | 'normal'): RecaptchaVerifier => {
      clearRecaptcha();
      const host = recaptchaHostRef.current;
      if (!host) {
        throw new Error('Verification container unavailable. Please refresh and try again.');
      }
      // Fresh detached child element guarantees reCAPTCHA never hits "already rendered in this element".
      const mountChild = document.createElement('div');
      host.appendChild(mountChild);

      const verifier = new RecaptchaVerifier(clientAuth, mountChild, {
        size: widgetSize,
        callback: () => {
          setErrorMsg(null);
        },
        'expired-callback': () => {
          clearRecaptcha();
          setErrorMsg(
            isKn
              ? 'ಭದ್ರತಾ ಪರಿಶೀಲನೆ ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : 'Security check expired. Please tap Get Verification Code again.'
          );
        },
      });
      recaptchaVerifierRef.current = verifier;
      return verifier;
    },
    [clearRecaptcha, isKn]
  );

  const sendOtp = async (isResend = false, overrideSize?: 'invisible' | 'normal') => {
    if (sending) return;
    if (isResend && resendSeconds > 0) return;
    if (onBeforeSend && !onBeforeSend()) return;

    if (!phoneLooksValid) {
      setErrorMsg(
        isKn
          ? 'ದಯವಿಟ್ಟು 6, 7, 8, ಅಥವಾ 9 ರಿಂದ ಪ್ರಾರಂಭವಾಗುವ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
      );
      return;
    }

    const activeSize = overrideSize ?? captchaMode;
    setSending(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setSmsUnavailable(false);
    setShowCaptchaSwitch(false);

    try {
      initFirebaseAppCheck();
      const verifier = createFreshVerifier(activeSize);
      const formattedPhone = `+91${cleanPhone}`;
      let confirmation: ConfirmationResult;

      if (mode === 'link' && clientAuth.currentUser) {
        usedTempPhoneSignInRef.current = false;
        confirmation = await linkWithPhoneNumber(
          clientAuth.currentUser,
          formattedPhone,
          verifier
        );
      } else {
        usedTempPhoneSignInRef.current = mode === 'link';
        confirmation = await signInWithPhoneNumber(
          clientAuth,
          formattedPhone,
          verifier
        );
      }

      confirmationRef.current = confirmation;
      setMaskedPhone(maskMobile(cleanPhone));
      setResendSeconds(30);
      setOtp('');
      lastAutoSubmittedRef.current = '';
      setStage('enter_otp');
      setInfoMsg(
        isKn
          ? `+91 ${cleanPhone} ಗೆ 6-ಅಂಕಿಯ OTP ಕಳುಹಿಸಲಾಗಿದೆ.`
          : `6-digit SMS code sent to +91 ${cleanPhone}.`
      );
      window.setTimeout(() => otpInputRef.current?.focus(), 60);
    } catch (err) {
      clearRecaptcha();
      const mapped = mapFirebasePhoneError(err, isKn);
      setErrorMsg(mapped.message);
      setSmsUnavailable(mapped.suggestFallback);
      setShowCaptchaSwitch(mapped.suggestVisibleCaptcha && activeSize === 'invisible');
    } finally {
      setSending(false);
    }
  };

  const verifyOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? otp).replace(/\D/g, '').slice(0, 6);
    if (code.length !== 6 || verifying) return;
    if (!confirmationRef.current) {
      setErrorMsg(
        isKn
          ? 'OTP ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಹೊಸ ಕೋಡ್ ಪಡೆಯಿರಿ.'
          : 'Verification session expired. Please request a fresh OTP.'
      );
      return;
    }

    setVerifying(true);
    setErrorMsg(null);
    try {
      const cred = await confirmationRef.current.confirm(code);

      if (mode === 'link') {
        const firebasePhoneIdToken = await cred.user.getIdToken(true);
        const res = await apiFetch('/api/v1/auth/phone/link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            firebasePhoneIdToken,
            portal,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | (OtpVerifiedPayload & { error?: string })
          | null;

        if (usedTempPhoneSignInRef.current) {
          await signOut(clientAuth).catch(() => undefined);
          usedTempPhoneSignInRef.current = false;
        }

        if (!res.ok || !data) {
          throw new Error(
            data?.error ||
              (isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಲಿಂಕ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not link mobile number.')
          );
        }

        await onVerified(data);
        return;
      }

      await onVerified({
        mode: 'authenticated',
        firebaseUser: cred.user,
        uid: cred.user.uid,
        verifiedPhone: cleanPhone,
        maskedPhone: maskMobile(cleanPhone),
      });
    } catch (err) {
      const mapped = mapFirebasePhoneError(err, isKn);
      setErrorMsg(mapped.message);
      setSmsUnavailable(mapped.suggestFallback);
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    const clean = otp.replace(/\D/g, '');
    if (
      stage === 'enter_otp' &&
      clean.length === 6 &&
      !verifying &&
      lastAutoSubmittedRef.current !== clean
    ) {
      lastAutoSubmittedRef.current = clean;
      void verifyOtp(clean);
    }
    // Auto-submit once per 6-digit entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otp, stage]);

  const resolvedHelper =
    helperText ??
    (portal === 'customer'
      ? isKn
        ? 'ನಿಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗೆ 6-ಅಂಕಿಯ OTP ಕಳುಹಿಸಲಾಗುತ್ತದೆ.'
        : 'We will send a 6-digit verification code via SMS.'
      : isKn
        ? 'ಆರ್ಡರ್ ಅಲರ್ಟ್‌ಗಳು ಮತ್ತು ತ್ವರಿತ ಲಾಗಿನ್‌ಗಾಗಿ ಇದನ್ನು ಒಮ್ಮೆ ಮಾತ್ರ ಪರಿಶೀಲಿಸಲಾಗುತ್ತದೆ.'
        : 'Used for secure seller login and instant order alerts — verified once.');

  return (
    <div className="space-y-3.5">
      {(title || subtitle) && (
        <div>
          {title && <h2 className="text-base font-extrabold text-slate-900">{title}</h2>}
          {subtitle && <p className="mt-1 text-xs leading-relaxed text-slate-600">{subtitle}</p>}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-800"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {showCaptchaSwitch && stage === 'enter_phone' && (
              <button
                type="button"
                onClick={() => {
                  setCaptchaMode('normal');
                  void sendOtp(false, 'normal');
                }}
                className="inline-flex min-h-9 items-center rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
              >
                {isKn ? 'ದೃಶ್ಯ ಪರಿಶೀಲನೆಯೊಂದಿಗೆ ಮರುಪ್ರಯತ್ನಿಸಿ' : 'Retry with Visible CAPTCHA'}
              </button>
            )}
            {smsUnavailable && onContinueUnverified && phoneLooksValid && (
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  void onContinueUnverified({
                    phone: cleanPhone,
                    verificationStatus: 'temporary_review',
                    verificationMethod:
                      otpProvider === 'wa_assisted' ? 'wa_assisted' : 'manual_fallback',
                  });
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F] disabled:opacity-50"
              >
                {isKn
                  ? 'WhatsApp / OTP ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ →'
                  : 'Verify via WhatsApp / Continue without OTP →'}
              </button>
            )}
            {smsUnavailable && onSmsFallback && (
              <button
                type="button"
                onClick={onSmsFallback}
                className="inline-flex min-h-9 items-center rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-[#1E3A8A] ring-1 ring-rose-200 hover:bg-blue-50"
              >
                {isKn ? 'ಇಮೇಲ್ / Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ →' : 'Continue with Email or Google →'}
              </button>
            )}
          </div>
        </div>
      )}

      {infoMsg && stage === 'enter_otp' && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{infoMsg}</span>
        </div>
      )}

      {stage === 'enter_phone' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (otpDisabledByConfig && onContinueUnverified) {
              if (!phoneLooksValid) {
                setErrorMsg(
                  isKn
                    ? 'ದಯವಿಟ್ಟು 6, 7, 8, ಅಥವಾ 9 ರಿಂದ ಪ್ರಾರಂಭವಾಗುವ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
                    : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
                );
                return;
              }
              setSending(true);
              setErrorMsg(null);
              void Promise.resolve(
                onContinueUnverified({
                  phone: cleanPhone,
                  verificationStatus: 'temporary_review',
                  verificationMethod:
                    otpProvider === 'wa_assisted' ? 'wa_assisted' : 'manual_fallback',
                })
              )
                .catch((err) => {
                  setErrorMsg(
                    err instanceof Error
                      ? err.message
                      : isKn
                        ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
                        : 'Could not save mobile number. Please try again.'
                  );
                })
                .finally(() => setSending(false));
              return;
            }
            void sendOtp(false);
          }}
          className="space-y-3"
        >
          <div>
            <label
              htmlFor="hd-phone-otp-mobile"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (+91)' : 'Mobile Number (+91)'}
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-[#1E3A8A] focus-within:ring-2 focus-within:ring-[#1E3A8A]/15">
              <span className="flex min-h-11 items-center gap-1.5 border-r border-slate-200 bg-slate-50 px-3 text-xs font-extrabold text-slate-700">
                <Smartphone className="h-3.5 w-3.5 text-[#1E3A8A]" />
                +91
              </span>
              <input
                id="hd-phone-otp-mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                value={cleanPhone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setErrorMsg(null);
                  setSmsUnavailable(false);
                }}
                placeholder="9845012345"
                className="min-h-11 w-full bg-transparent px-3.5 py-2.5 text-base font-bold tracking-wide text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B]"
              />
              {phoneLooksValid && (
                <span className="pr-3 text-[#10B981]" aria-label={isKn ? 'ಮಾನ್ಯ ಸಂಖ್ಯೆ' : 'Valid mobile number'}>
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              )}
            </div>
            {otpDisabledByConfig ? (
              <p className="mt-1.5 text-xs leading-relaxed text-amber-800">
                {otpProvider === 'wa_assisted'
                  ? isKn
                    ? 'SMS OTP ತಾತ್ಕಾಲಿಕವಾಗಿ ಆಫ್ ಆಗಿದೆ. ನಿಮ್ಮ ಸಂಖ್ಯೆಯನ್ನು ತಾತ್ಕಾಲಿಕ ವಿಮರ್ಶೆಗೆ ಉಳಿಸಿ WhatsApp ಮೂಲಕ ದೃಢೀಕರಿಸಲಾಗುತ್ತದೆ.'
                    : 'Mobile OTP is disabled right now. Your number will be saved for Admin / WhatsApp review so you can complete store setup without waiting.'
                  : isKn
                    ? 'OTP ಇಲ್ಲದೆಯೂ ಮುಂದುವರಿಯಬಹುದು — ಅಂಗಡಿ ಅನುಮೋದನೆಯ ಸಮಯದಲ್ಲಿ ನಿರ್ವಾಹಕರು ನಿಮ್ಮ ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ.'
                    : 'OTP verification is disabled. Continue without OTP — Admin will review and verify your mobile number during approval.'}
              </p>
            ) : (
              resolvedHelper && <p className="mt-1.5 text-xs text-slate-500">{resolvedHelper}</p>
            )}
          </div>

          <div
            ref={recaptchaHostRef}
            className={captchaMode === 'normal' ? 'flex justify-center overflow-x-auto py-1' : ''}
          />

          <button
            type="submit"
            disabled={!phoneLooksValid || sending}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
          >
            {sending ? (
              <HyloButtonLoader
                label={
                  otpDisabledByConfig
                    ? isKn
                      ? 'ಸಂಖ್ಯೆ ಉಳಿಸುತ್ತಿದ್ದೇವೆ...'
                      : 'Saving number...'
                    : isKn
                      ? 'OTP ಕಳುಹಿಸುತ್ತಿದ್ದೇವೆ...'
                      : 'Sending OTP...'
                }
              />
            ) : (
              <span>
                {otpDisabledByConfig
                  ? otpProvider === 'wa_assisted'
                    ? isKn
                      ? 'WhatsApp ಪರಿಶೀಲನೆಯೊಂದಿಗೆ ಮುಂದುವರಿಯಿರಿ'
                      : 'Verify via WhatsApp & Continue'
                    : isKn
                      ? 'OTP ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ'
                      : 'Continue without OTP'
                  : submitLabel || (isKn ? 'ಮೊಬೈಲ್ OTP ಪಡೆಯಿರಿ' : 'Continue with Mobile OTP')}
              </span>
            )}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyOtp();
          }}
          className="space-y-3.5"
        >
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              <span className="font-semibold text-slate-700">
                +91 {cleanPhone} ({maskedPhone})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                clearRecaptcha();
                confirmationRef.current = null;
                setStage('enter_phone');
                setOtp('');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-[#1E3A8A] hover:underline"
            >
              <Edit3 className="h-3 w-3" />
              {isKn ? 'ಬದಲಿಸಿ' : 'Change'}
            </button>
          </div>

          <div ref={recaptchaHostRef} className="hidden" />

          <div>
            <label
              htmlFor="hd-phone-otp-code"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {isKn ? '6-ಅಂಕಿಯ OTP ನಮೂದಿಸಿ' : 'Enter 6-digit OTP'}
            </label>
            <input
              ref={otpInputRef}
              id="hd-phone-otp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(e) => {
                setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                setErrorMsg(null);
              }}
              placeholder="• • • • • •"
              className="font-code-id min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-center text-xl font-extrabold tracking-[0.45em] text-slate-900 placeholder:tracking-[0.3em] placeholder:text-slate-300 focus:border-[#1E3A8A] focus:outline-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:focus-visible:ring-[#F59E0B] focus:ring-2 focus:ring-[#1E3A8A]/15"
            />
          </div>

          <button
            type="submit"
            disabled={otp.length !== 6 || verifying}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 py-3 text-sm font-extrabold text-white shadow-xs transition hover:bg-emerald-600 disabled:opacity-50"
          >
            {verifying ? (
              <HyloButtonLoader label={isKn ? 'ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇವೆ...' : 'Verifying...'} />
            ) : (
              <span>{isKn ? 'ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮುಂದುವರಿಯಿರಿ' : 'Verify & Continue'}</span>
            )}
          </button>

          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {isKn ? 'ಕೋಡ್ ಬಂದಿಲ್ಲವೇ?' : "Didn't receive the code?"}
            </span>
            {resendSeconds > 0 ? (
              <span className="font-semibold text-slate-500 tabular-nums">
                {isKn
                  ? `${resendSeconds} ಸೆ. ನಲ್ಲಿ ಮರುಕಳುಹಿಸಿ`
                  : `Resend in 0:${String(resendSeconds).padStart(2, '0')}`}
              </span>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={() => void sendOtp(true)}
                className="inline-flex min-h-9 items-center gap-1 font-bold text-[#1E3A8A] hover:underline disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" />
                {isKn ? 'OTP ಮರುಕಳುಹಿಸಿ' : 'Resend OTP'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
