'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  linkWithPhoneNumber,
  RecaptchaVerifier,
  signInWithCustomToken,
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
  X,
} from 'lucide-react';
import {
  HyloButtonLoader,
  HyloVerificationStageLoader,
  type HyloVerificationStage,
} from '@/components/common/HyloLoaders';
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
  onStageChange?: (stage: HyloVerificationStage | null) => void;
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
  onStageChange,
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
  const [otpFocused, setOtpFocused] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyStage, setVerifyStage] = useState<HyloVerificationStage | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [smsUnavailable, setSmsUnavailable] = useState(false);
  const [captchaMode, setCaptchaMode] = useState<'invisible' | 'normal'>('invisible');
  const [normalCaptchaOpen, setNormalCaptchaOpen] = useState(false);
  const [portalMounted, setPortalMounted] = useState(false);
  const [showCaptchaSwitch, setShowCaptchaSwitch] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const recaptchaHostRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const usedTempPhoneSignInRef = useRef<boolean>(false);
  const verifyInFlightRef = useRef<boolean>(false);
  const lastAutoSubmittedRef = useRef<string>('');
  const resendUntilMsRef = useRef<number>(0);

  const cleanPhone = normalizeIndianMobile(phone);
  const phoneLooksValid = isValidIndianMobile(cleanPhone);

  const updateVerifyStage = useCallback(
    (nextStage: HyloVerificationStage | null) => {
      setVerifyStage(nextStage);
      onStageChange?.(nextStage);
    },
    [onStageChange]
  );

  const dismissKeyboard = useCallback(() => {
    otpInputRef.current?.blur();
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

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
    setNormalCaptchaOpen(false);
  }, []);

  useEffect(() => {
    setPortalMounted(true);
    return () => {
      clearRecaptcha();
      confirmationRef.current = null;
    };
  }, [clearRecaptcha]);

  const startResendCooldown = useCallback((seconds = 30) => {
    resendUntilMsRef.current = Date.now() + seconds * 1000;
    setResendSeconds(seconds);
  }, []);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const syncRemaining = () => {
      const remaining = Math.max(0, Math.ceil((resendUntilMsRef.current - Date.now()) / 1000));
      setResendSeconds(remaining);
    };
    const timer = window.setInterval(syncRemaining, 500);
    document.addEventListener('visibilitychange', syncRemaining);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncRemaining);
    };
  }, [resendSeconds > 0]);

  const handleOtpInputChange = useCallback(
    (rawValue: string) => {
      const sixDigitMatch = rawValue.match(/\d{6}/);
      const digits = sixDigitMatch ? sixDigitMatch[0] : rawValue.replace(/\D/g, '').slice(0, 6);
      if (digits.length < 6) {
        lastAutoSubmittedRef.current = '';
      } else {
        dismissKeyboard();
      }
      setOtp(digits);
      setErrorMsg(null);
    },
    [dismissKeyboard]
  );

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
          const sixDigitMatch = cred.code.match(/\d{6}/);
          const digits = sixDigitMatch
            ? sixDigitMatch[0]
            : cred.code.replace(/\D/g, '').slice(0, 6);
          if (digits.length === 6) {
            dismissKeyboard();
            lastAutoSubmittedRef.current = '';
            setOtp(digits);
          }
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [stage, dismissKeyboard]);

  const createFreshVerifier = useCallback(
    (widgetSize: 'invisible' | 'normal'): RecaptchaVerifier => {
      clearRecaptcha();
      const host = recaptchaHostRef.current;
      if (!host) {
        throw new Error('Verification container unavailable. Please refresh and try again.');
      }
      // Fresh detached child element outside clipped card/modal ancestors prevents corner clipping.
      const mountChild = document.createElement('div');
      host.appendChild(mountChild);
      if (widgetSize === 'normal') {
        setNormalCaptchaOpen(true);
      }

      const verifier = new RecaptchaVerifier(clientAuth, mountChild, {
        size: widgetSize,
        ...(widgetSize === 'invisible' ? { badge: 'bottomright' as const } : {}),
        callback: () => {
          setErrorMsg(null);
          setNormalCaptchaOpen(false);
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

      clearRecaptcha();
      confirmationRef.current = confirmation;
      setMaskedPhone(maskMobile(cleanPhone));
      startResendCooldown(30);
      setOtp('');
      lastAutoSubmittedRef.current = '';
      setStage('enter_otp');
      setInfoMsg(
        isKn
          ? `+91 ${cleanPhone} ಗೆ 6-ಅಂಕಿಯ OTP ಕಳುಹಿಸಲಾಗಿದೆ.`
          : `6-digit SMS code sent to +91 ${cleanPhone}.`
      );
      window.setTimeout(() => otpInputRef.current?.focus(), 80);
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
    if (code.length !== 6 || verifying || verifyInFlightRef.current) return;
    if (!confirmationRef.current) {
      setErrorMsg(
        isKn
          ? 'OTP ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಹೊಸ ಕೋಡ್ ಪಡೆಯಿರಿ.'
          : 'Verification session expired. Please request a fresh OTP.'
      );
      return;
    }

    dismissKeyboard();
    verifyInFlightRef.current = true;
    setVerifying(true);
    setErrorMsg(null);
    updateVerifyStage('verifying_otp');

    let verificationSucceeded = false;
    try {
      const cred = await confirmationRef.current.confirm(code);

      if (mode === 'link') {
        updateVerifyStage('resolving_profile');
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

        updateVerifyStage('preparing_workspace');
        await onVerified(data);
        verificationSucceeded = true;
        return;
      }

      updateVerifyStage('resolving_profile');
      const idToken = await cred.user.getIdToken(true);
      const reconcileRes = await apiFetch('/api/v1/auth/reconcile-phone', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const reconcileData = (await reconcileRes.json().catch(() => null)) as {
        status?: string;
        uid?: string;
        customToken?: string;
        hasStore?: boolean;
        isExistingSeller?: boolean;
        onboardingStatus?: string | null;
        error?: string;
      } | null;

      if (!reconcileRes.ok) {
        if (reconcileRes.status === 409 || reconcileRes.status === 403) {
          await signOut(clientAuth).catch(() => undefined);
        }
        throw new Error(
          reconcileData?.error ||
            (isKn
              ? 'ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : 'Could not resolve your HyloDirect account. Please try again.')
        );
      }

      let resolvedUser = cred.user;
      if (reconcileData?.status === 'unified' && reconcileData.customToken) {
        const unifiedCred = await signInWithCustomToken(clientAuth, reconcileData.customToken);
        resolvedUser = unifiedCred.user;
      }

      const resolvedHasStore = Boolean(reconcileData?.hasStore);
      const resolvedIsExistingSeller = Boolean(reconcileData?.isExistingSeller);

      updateVerifyStage('preparing_workspace');
      await onVerified({
        mode: 'authenticated',
        firebaseUser: resolvedUser,
        uid: resolvedUser.uid,
        verifiedPhone: cleanPhone,
        maskedPhone: maskMobile(cleanPhone),
        isExistingSeller: resolvedIsExistingSeller,
        hasStore: resolvedHasStore,
        onboardingStatus: reconcileData?.onboardingStatus ?? undefined,
        isNewAccount: !resolvedHasStore && !resolvedIsExistingSeller,
      });
      verificationSucceeded = true;
    } catch (err) {
      const mapped = mapFirebasePhoneError(err, isKn);
      lastAutoSubmittedRef.current = '';
      setOtp('');
      setErrorMsg(mapped.message);
      setSmsUnavailable(mapped.suggestFallback);
      updateVerifyStage(null);
    } finally {
      verifyInFlightRef.current = false;
      setVerifying(false);
      if (!verificationSucceeded || !onStageChange) {
        updateVerifyStage(null);
      }
    }
  };

  useEffect(() => {
    const clean = otp.replace(/\D/g, '');
    if (
      stage === 'enter_otp' &&
      clean.length === 6 &&
      !verifying &&
      !verifyInFlightRef.current &&
      lastAutoSubmittedRef.current !== clean
    ) {
      dismissKeyboard();
      lastAutoSubmittedRef.current = clean;
      void verifyOtp(clean);
    }
    // Auto-submit once per 6-digit entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otp, stage, dismissKeyboard]);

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
                maxLength={14}
                value={cleanPhone}
                onChange={(e) => {
                  setPhone(normalizeIndianMobile(e.target.value));
                  setErrorMsg(null);
                  setSmsUnavailable(false);
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (pasted) {
                    e.preventDefault();
                    setPhone(normalizeIndianMobile(pasted));
                    setErrorMsg(null);
                    setSmsUnavailable(false);
                  }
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
      ) : verifyStage && !onStageChange ? (
        <HyloVerificationStageLoader
          variant="inline"
          locale={locale}
          stage={verifyStage}
          portal={portal}
        />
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
                lastAutoSubmittedRef.current = '';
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

          <div>
            <label
              htmlFor="hd-phone-otp-code"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {isKn ? '6-ಅಂಕಿಯ OTP ನಮೂದಿಸಿ' : 'Enter 6-digit OTP'}
            </label>
            <div
              className="relative mx-auto w-full max-w-[340px]"
              onClick={() => otpInputRef.current?.focus()}
            >
              <div aria-hidden="true" className="grid grid-cols-6 gap-1.5 sm:gap-2">
                {Array.from({ length: 6 }, (_, index) => {
                  const char = otp[index] || '';
                  const isActiveSlot =
                    otpFocused && (otp.length === index || (otp.length === 6 && index === 5));
                  return (
                    <div
                      key={index}
                      className={`font-code-id flex h-12 min-w-0 items-center justify-center rounded-xl border-2 text-lg font-extrabold transition sm:h-13 sm:text-xl ${
                        isActiveSlot
                          ? 'border-[#1E3A8A] bg-white text-slate-950 ring-2 ring-[#1E3A8A]/20'
                          : char
                            ? 'border-[#1E3A8A]/65 bg-blue-50/45 text-slate-950'
                            : 'border-slate-300 bg-white text-slate-400'
                      }`}
                    >
                      {char ? (
                        char
                      ) : isActiveSlot ? (
                        <span className="h-5 w-0.5 animate-pulse rounded-full bg-[#1E3A8A]" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                      )}
                    </div>
                  );
                })}
              </div>

              <input
                ref={otpInputRef}
                id="hd-phone-otp-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                enterKeyHint="done"
                maxLength={6}
                aria-label={isKn ? '6-ಅಂಕಿಯ OTP ನಮೂದಿಸಿ' : 'Enter 6-digit OTP'}
                value={otp}
                onFocus={() => setOtpFocused(true)}
                onBlur={() => setOtpFocused(false)}
                onChange={(e) => handleOtpInputChange(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (pasted) {
                    e.preventDefault();
                    handleOtpInputChange(pasted);
                  }
                }}
                className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent opacity-0 selection:bg-transparent"
              />
            </div>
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

      {portalMounted &&
        createPortal(
          normalCaptchaOpen && captchaMode === 'normal' ? (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={isKn ? 'ಭದ್ರತಾ ಪರಿಶೀಲನೆ' : 'Security verification'}
              className="fixed inset-0 z-[115] flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]"
            >
              <div className="w-full max-w-[calc(100vw-16px)] sm:max-w-sm rounded-2xl bg-white p-3.5 shadow-xl">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    {isKn ? 'ಭದ್ರತಾ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳಿಸಿ' : 'Complete Security Check'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearRecaptcha();
                      setCaptchaMode('invisible');
                      setSending(false);
                    }}
                    aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex justify-center overflow-visible py-1 max-[348px]:scale-[0.9] max-[348px]:origin-center">
                  <div ref={recaptchaHostRef} />
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={recaptchaHostRef}
              className="pointer-events-none fixed right-2 bottom-2 z-[115]"
            />
          ),
          document.body
        )}
    </div>
  );
}
