'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getAdditionalUserInfo,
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
import { mapAuthError } from '@/lib/auth/auth-errors';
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
  isNewUser?: boolean;
  hasDisplayName?: boolean;
  isNewAccount?: boolean;
  isExistingSeller?: boolean;
  hasStore?: boolean;
  onboardingStatus?: string;
  currentStep?: number;
}

export interface OtpStageMeta {
  maskedPhone?: string;
  showSlowCancel?: boolean;
  onCancelSlow?: () => void;
  showManualEntry?: boolean;
  onManualEntry?: () => void;
}

type OtpBannerState =
  | { type: 'idle' }
  | {
      type: 'error' | 'success' | 'info';
      message: string;
      suggestFallback?: boolean;
      suggestVisibleCaptcha?: boolean;
      phoneConflict?: boolean;
    };

const OTP_COOLDOWN_SECONDS = 60;
const OTP_SLOW_THRESHOLD_MS = 10_000;
const WEBOTP_TIMEOUT_MS = 15_000;
const OTP_COOLDOWN_STORAGE_PREFIX = 'hylodirect_otp_cooldown_';

function readPersistedCooldownUntil(phone10: string): number {
  if (typeof window === 'undefined' || !isValidIndianMobile(phone10)) return 0;
  try {
    const raw = window.sessionStorage.getItem(`${OTP_COOLDOWN_STORAGE_PREFIX}${phone10}`);
    const parsed = Number(raw || 0);
    if (!Number.isFinite(parsed) || parsed <= Date.now()) {
      window.sessionStorage.removeItem(`${OTP_COOLDOWN_STORAGE_PREFIX}${phone10}`);
      return 0;
    }
    return parsed;
  } catch {
    return 0;
  }
}

function writePersistedCooldownUntil(phone10: string, untilMs: number): void {
  if (typeof window === 'undefined' || !isValidIndianMobile(phone10)) return;
  try {
    window.sessionStorage.setItem(`${OTP_COOLDOWN_STORAGE_PREFIX}${phone10}`, String(untilMs));
  } catch {
    // Ignore sessionStorage errors
  }
}

interface Props {
  locale: 'en' | 'kn';
  mode: 'login' | 'link';
  portal?: 'customer' | 'seller';
  initialPhone?: string;
  resetKey?: string;
  otpEnabled?: boolean;
  otpProvider?: PhoneOtpProviderType;
  onBeforeSend?: (cleanPhone: string) => Promise<boolean> | boolean;
  onVerified: (payload: OtpVerifiedPayload) => Promise<void> | void;
  onContinueUnverified?: (payload: {
    phone: string;
    verificationStatus: 'unverified' | 'temporary_review';
    verificationMethod: 'wa_assisted' | 'manual_fallback';
  }) => Promise<void> | void;
  onSmsFallback?: () => void;
  onStageChange?: (stage: HyloVerificationStage | null, meta?: OtpStageMeta) => void;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  helperText?: string;
  welcomeBackName?: string | null;
  topSlot?: React.ReactNode;
}

export function MobileOtpWidget({
  locale,
  mode,
  portal = 'seller',
  initialPhone = '',
  resetKey,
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
  welcomeBackName,
  topSlot,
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
  const [sendSlowCancel, setSendSlowCancel] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [isReadingOtp, setIsReadingOtp] = useState(false);
  const [autoReadTimedOut, setAutoReadTimedOut] = useState(false);
  const [activeStage, setActiveStage] = useState<HyloVerificationStage | null>(null);
  const [debugOtpEnabled, setDebugOtpEnabled] = useState(false);
  const [debugWebOtpState, setDebugWebOtpState] = useState('idle');
  const [debugInputLen, setDebugInputLen] = useState(0);
  const [debugAbortReason, setDebugAbortReason] = useState('none');
  const [banner, setBanner] = useState<OtpBannerState>({ type: 'idle' });
  const [captchaMode, setCaptchaMode] = useState<'invisible' | 'normal'>('invisible');
  const [normalCaptchaOpen, setNormalCaptchaOpen] = useState(false);
  const [portalMounted, setPortalMounted] = useState(false);

  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const recaptchaHostRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const usedTempPhoneSignInRef = useRef<boolean>(false);
  const sendInFlightRef = useRef<boolean>(false);
  const sendAttemptIdRef = useRef<number>(0);
  const verifyInFlightRef = useRef<boolean>(false);
  const lastAutoSubmittedRef = useRef<string>('');
  const resendUntilMsRef = useRef<number>(0);
  const slowTimerRef = useRef<number | null>(null);
  const activeOtpAbortRef = useRef<AbortController | null>(null);
  const webOtpTimeoutRef = useRef<number | null>(null);
  const pendingWebOtpCodeRef = useRef<string | null>(null);
  const isReadingOtpRef = useRef<boolean>(false);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  const clearWebOtpTimeout = useCallback(() => {
    if (webOtpTimeoutRef.current !== null) {
      window.clearTimeout(webOtpTimeoutRef.current);
      webOtpTimeoutRef.current = null;
    }
  }, []);

  const abortWebOtp = useCallback(
    (reason?: string) => {
      clearWebOtpTimeout();
      pendingWebOtpCodeRef.current = null;
      if (activeOtpAbortRef.current) {
        if (reason) {
          setDebugAbortReason(reason);
        }
        try {
          activeOtpAbortRef.current.abort(reason);
        } catch {
          activeOtpAbortRef.current.abort();
        }
        activeOtpAbortRef.current = null;
      }
      isReadingOtpRef.current = false;
      setIsReadingOtp(false);
    },
    [clearWebOtpTimeout]
  );

  const cleanPhone = normalizeIndianMobile(phone);
  const phoneLooksValid = isValidIndianMobile(cleanPhone);

  const clearSlowTimer = useCallback(() => {
    if (slowTimerRef.current !== null) {
      window.clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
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

  const handleCancelSlowSend = useCallback(() => {
    sendAttemptIdRef.current += 1;
    sendInFlightRef.current = false;
    abortWebOtp('cancelled');
    clearSlowTimer();
    clearRecaptcha();
    setSending(false);
    setSendSlowCancel(false);
    setActiveStage(null);
    onStageChange?.(null);
    setBanner({ type: 'idle' });
    setStage('enter_phone');
  }, [abortWebOtp, clearRecaptcha, clearSlowTimer, onStageChange]);

  const handleEnterOtpManually = useCallback(() => {
    console.info('[WebOTP] manual_entry_selected');
    setAutoReadTimedOut(false);
    abortWebOtp('manual');
    setActiveStage(null);
    onStageChange?.(null);
  }, [abortWebOtp, onStageChange]);

  const updateStage = useCallback(
    (
      nextStage: HyloVerificationStage | null,
      overrides?: { masked?: string; slow?: boolean; manualEntry?: boolean }
    ) => {
      setActiveStage(nextStage);
      onStageChange?.(
        nextStage,
        nextStage
          ? {
              maskedPhone: overrides?.masked ?? (cleanPhone ? maskMobile(cleanPhone) : maskedPhone),
              showSlowCancel: overrides?.slow ?? false,
              onCancelSlow: handleCancelSlowSend,
              showManualEntry: overrides?.manualEntry ?? nextStage === 'reading_otp',
              onManualEntry: handleEnterOtpManually,
            }
          : undefined
      );
    },
    [cleanPhone, handleCancelSlowSend, handleEnterOtpManually, maskedPhone, onStageChange]
  );

  const dismissKeyboard = useCallback(() => {
    otpInputRef.current?.blur();
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setPortalMounted(true);
      try {
        const params = new URLSearchParams(window.location.search);
        setDebugOtpEnabled(params.get('debugOtp') === '1');
      } catch {
        setDebugOtpEnabled(false);
      }
    });
    return () => {
      abortWebOtp('unmount');
      clearSlowTimer();
      clearRecaptcha();
      confirmationRef.current = null;
    };
  }, [abortWebOtp, clearRecaptcha, clearSlowTimer]);

  // Reset error/OTP flow cleanly on parent tab switch (e.g., Sign In <-> Create Account <-> Email)
  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    sendAttemptIdRef.current += 1;
    sendInFlightRef.current = false;
    verifyInFlightRef.current = false;
    abortWebOtp('reset');
    clearSlowTimer();
    clearRecaptcha();
    confirmationRef.current = null;
    lastAutoSubmittedRef.current = '';
    setSending(false);
    setVerifying(false);
    setSendSlowCancel(false);
    setOtp('');
    setAutoReadTimedOut(false);
    setStage('enter_phone');
    setBanner({ type: 'idle' });
    updateStage(null);
  }, [abortWebOtp, clearRecaptcha, clearSlowTimer, resetKey, updateStage]);

  // Hydrate per-phone cooldown from sessionStorage so page refreshes preserve the 60s lock
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (!isValidIndianMobile(cleanPhone)) {
        resendUntilMsRef.current = 0;
        setResendSeconds(0);
        return;
      }
      const persistedUntil = readPersistedCooldownUntil(cleanPhone);
      resendUntilMsRef.current = persistedUntil;
      setResendSeconds(
        persistedUntil > Date.now() ? Math.ceil((persistedUntil - Date.now()) / 1000) : 0
      );
    });
    return () => {
      active = false;
    };
  }, [cleanPhone]);

  const startResendCooldown = useCallback((phone10: string, seconds = OTP_COOLDOWN_SECONDS) => {
    const untilMs = Date.now() + seconds * 1000;
    resendUntilMsRef.current = untilMs;
    writePersistedCooldownUntil(phone10, untilMs);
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

  const dismissKeyboardRef = useRef(dismissKeyboard);
  const verifyOtpRef = useRef<(codeOverride?: string) => Promise<void>>(async () => undefined);
  useEffect(() => {
    dismissKeyboardRef.current = dismissKeyboard;
  });

  // Start a single WebOTP listener synchronously when the user taps "Send OTP"
  // (BEFORE signInWithPhoneNumber resolves, so an SMS arriving quickly is never missed).
  // Uses a single ref slot (activeOtpAbortRef) so there is at most one active call.
  const startWebOtpListener = useCallback(() => {
    if (typeof window === 'undefined' || !('OTPCredential' in window)) {
      setDebugWebOtpState('unsupported');
      return;
    }

    // Abort any previous listener slot before creating a new one.
    clearWebOtpTimeout();
    pendingWebOtpCodeRef.current = null;
    if (activeOtpAbortRef.current) {
      setDebugAbortReason('superseded');
      try {
        activeOtpAbortRef.current.abort('superseded');
      } catch {
        activeOtpAbortRef.current.abort();
      }
      activeOtpAbortRef.current = null;
    }

    const controller = new AbortController();
    activeOtpAbortRef.current = controller;
    isReadingOtpRef.current = true;
    setAutoReadTimedOut(false);
    setIsReadingOtp(true);
    setDebugWebOtpState('listening');
    setDebugAbortReason('none');

    console.info('[WebOTP] listening_pre_send', { host: window.location.hostname });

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
        if (controller.signal.aborted) return;
        clearWebOtpTimeout();
        if (activeOtpAbortRef.current === controller) {
          activeOtpAbortRef.current = null;
        }
        isReadingOtpRef.current = false;
        setIsReadingOtp(false);

        const rawCode = cred?.code ?? '';
        const digits = rawCode.replace(/\D/g, '').slice(0, 6);
        if (!digits) {
          setDebugWebOtpState('resolved-empty');
          console.info('[WebOTP] resolved-empty');
          return;
        }

        setDebugWebOtpState(`resolved (len=${digits.length})`);
        console.info('[WebOTP] resolved', { length: digits.length });

        if (digits.length === 6) {
          otpInputRef.current?.blur();
          dismissKeyboardRef.current();
          setOtp(digits);
          setAutoReadTimedOut(false);
          if (confirmationRef.current) {
            if (!verifyInFlightRef.current && lastAutoSubmittedRef.current !== digits) {
              lastAutoSubmittedRef.current = digits;
              void verifyOtpRef.current(digits);
            }
          } else {
            // SMS arrived before signInWithPhoneNumber returned confirmationResult.
            pendingWebOtpCodeRef.current = digits;
          }
        }
      })
      .catch((err: unknown) => {
        clearWebOtpTimeout();
        if (activeOtpAbortRef.current === controller) {
          activeOtpAbortRef.current = null;
        }
        isReadingOtpRef.current = false;
        setIsReadingOtp(false);

        if (controller.signal.aborted) {
          const reason = String(controller.signal.reason ?? 'abort');
          setDebugAbortReason(reason);
          console.info('[WebOTP] aborted', { reason });
          if (reason === 'timeout') {
            setAutoReadTimedOut(true);
          }
          return;
        }

        const errorName =
          err instanceof Error
            ? err.name
            : typeof err === 'object' && err && 'name' in err
              ? String((err as { name?: unknown }).name)
              : 'UnknownError';
        const errorMsg =
          err instanceof Error
            ? err.message
            : typeof err === 'object' && err && 'message' in err
              ? String((err as { message?: unknown }).message)
              : String(err ?? '');
        const cleanMsg = errorMsg.replace(/\d{4,8}/g, '***').slice(0, 80);
        setDebugWebOtpState(`error:${errorName}:${cleanMsg}`);
        console.warn('[WebOTP] error', { name: errorName, message: cleanMsg });
      });
  }, [clearWebOtpTimeout]);

  // Start the 15s auto-fallback countdown once the OTP step appears.
  const startWebOtpFallbackTimer = useCallback(() => {
    clearWebOtpTimeout();
    if (!isReadingOtpRef.current || !activeOtpAbortRef.current) return;
    webOtpTimeoutRef.current = window.setTimeout(() => {
      if (!activeOtpAbortRef.current || activeOtpAbortRef.current.signal.aborted) return;
      console.info('[WebOTP] timeout', { timeoutMs: WEBOTP_TIMEOUT_MS });
      setAutoReadTimedOut(true);
      abortWebOtp('timeout');
    }, WEBOTP_TIMEOUT_MS);
  }, [abortWebOtp, clearWebOtpTimeout]);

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
          setBanner((prev) => (prev.type === 'error' ? { type: 'idle' } : prev));
          setNormalCaptchaOpen(false);
        },
        'expired-callback': () => {
          clearRecaptcha();
          setBanner({
            type: 'error',
            message: isKn
              ? 'ಭದ್ರತಾ ಪರಿಶೀಲನೆ ಅವಧಿ ಮುಗಿದಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
              : 'Security check expired. Please tap Continue again.',
          });
        },
      });
      recaptchaVerifierRef.current = verifier;
      return verifier;
    },
    [clearRecaptcha, isKn]
  );

  const sendOtp = async (isResend = false, overrideSize?: 'invisible' | 'normal') => {
    if (sendInFlightRef.current || sending || verifying || verifyInFlightRef.current) return;
    if (onBeforeSend) {
      const ok = await onBeforeSend(cleanPhone);
      if (!ok) return;
    }

    if (!phoneLooksValid) {
      setBanner({
        type: 'error',
        message: isKn
          ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit Indian mobile number.',
      });
      return;
    }

    const persistedUntil = readPersistedCooldownUntil(cleanPhone);
    const activeCooldown =
      persistedUntil > Date.now()
        ? Math.ceil((persistedUntil - Date.now()) / 1000)
        : resendSeconds;
    if (activeCooldown > 0) {
      setResendSeconds(activeCooldown);
      if (isResend) return;
      setMaskedPhone(maskMobile(cleanPhone));
      setStage('enter_otp');
      setBanner({
        type: 'info',
        message: isKn
          ? `ಈಗಾಗಲೇ OTP ಕಳುಹಿಸಲಾಗಿದೆ. ಬಂದಿರುವ 6-ಅಂಕಿಯ ಕೋಡ್ ನಮೂದಿಸಿ ಅಥವಾ ಮರುಕಳುಹಿಸಲು ${activeCooldown} ಸೆ. ಕಾಯಿರಿ.`
          : `Verification code already sent. Enter the 6-digit SMS code below or wait ${activeCooldown}s to resend.`,
      });
      return;
    }

    const attemptId = ++sendAttemptIdRef.current;
    sendInFlightRef.current = true;
    const activeSize = overrideSize ?? captchaMode;
    const currentMask = maskMobile(cleanPhone);
    setSending(true);
    setSendSlowCancel(false);
    setBanner({ type: 'idle' });
    updateStage('sending_otp', { masked: currentMask, slow: false });

    clearSlowTimer();
    slowTimerRef.current = window.setTimeout(() => {
      if (sendAttemptIdRef.current === attemptId && sendInFlightRef.current) {
        setSendSlowCancel(true);
        updateStage('sending_otp', { masked: currentMask, slow: true });
      }
    }, OTP_SLOW_THRESHOLD_MS);

    try {
      // Pre-OTP duplicate phone check when linking to an existing account:
      // NEVER send an SMS OTP, start resend cooldown, or open the 6-digit box for a taken number.
      if (mode === 'link') {
        const checkRes = await apiFetch('/api/v1/auth/phone/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: cleanPhone, portal }),
        }).catch(() => null);

        if (checkRes?.ok) {
          const checkData = (await checkRes.json().catch(() => null)) as {
            conflict?: boolean;
            message?: string;
          } | null;
          if (checkData?.conflict) {
            if (sendAttemptIdRef.current !== attemptId) return;
            clearSlowTimer();
            updateStage(null);
            setStage('enter_phone');
            setBanner({
              type: 'error',
              phoneConflict: true,
              message:
                isKn
                  ? 'ಈ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಈಗಾಗಲೇ ಬೇರೆ ಖಾತೆಗೆ ಲಿಂಕ್ ಆಗಿದೆ. OTP ಕಳುಹಿಸಲಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೇರೆ ಸಂಖ್ಯೆಯನ್ನು ಬಳಸಿ ಅಥವಾ ಆ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
                  : checkData.message ||
                    'This mobile number is already linked to another account. Use another number or sign in with this number.',
            });
            return;
          }
        }
      }

      initFirebaseAppCheck();
      const verifier = createFreshVerifier(activeSize);
      const formattedPhone = `+91${cleanPhone}`;

      // Start WebOTP listener SYNCHRONOUSLY before awaiting signInWithPhoneNumber
      // so fast SMS arrivals never beat the listener.
      if (isResend && activeOtpAbortRef.current) {
        abortWebOtp('resend');
      }
      startWebOtpListener();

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

      if (sendAttemptIdRef.current !== attemptId) {
        abortWebOtp('superseded');
        return;
      }

      clearSlowTimer();
      clearRecaptcha();
      confirmationRef.current = confirmation;
      setMaskedPhone(currentMask);
      startResendCooldown(cleanPhone, OTP_COOLDOWN_SECONDS);
      lastAutoSubmittedRef.current = '';

      // If WebOTP resolved before signInWithPhoneNumber returned, verify immediately!
      const earlyCode = pendingWebOtpCodeRef.current;
      pendingWebOtpCodeRef.current = null;
      if (earlyCode && earlyCode.length === 6) {
        setOtp(earlyCode);
        setStage('enter_otp');
        lastAutoSubmittedRef.current = earlyCode;
        void verifyOtpRef.current(earlyCode);
        return;
      }

      setOtp('');
      setDebugInputLen(0);
      // Do NOT cover the <input autoComplete="one-time-code"> with a fullscreen modal!
      // Render the unobscured 6-box row immediately alongside a compact inline spinner bar.
      updateStage(null);
      setStage('enter_otp');
      setBanner({
        type: 'success',
        message: isKn
          ? `+91 ${cleanPhone} ಗೆ 6-ಅಂಕಿಯ OTP ಕಳುಹಿಸಲಾಗಿದೆ.`
          : `6-digit SMS code sent to +91 ${cleanPhone}.`,
      });
      startWebOtpFallbackTimer();
      const supportsWebOtp = typeof window !== 'undefined' && 'OTPCredential' in window;
      if (!supportsWebOtp) {
        window.setTimeout(() => otpInputRef.current?.focus(), 80);
      }
    } catch (err) {
      abortWebOtp('send-failed');
      if (sendAttemptIdRef.current !== attemptId) return;

      clearSlowTimer();
      clearRecaptcha();
      updateStage(null);
      const mapped = mapAuthError(err, locale);

      if (mapped.isNetworkBlip) {
        startResendCooldown(cleanPhone, OTP_COOLDOWN_SECONDS);
        setMaskedPhone(currentMask);
        setStage('enter_otp');
        setBanner({
          type: 'info',
          message: isKn
            ? 'ಸಂಪರ್ಕದಲ್ಲಿ ಸಣ್ಣ ಅಡಚಣೆಯಾಗಿದೆ — SMS ಬಂದಿದ್ದರೆ ಕೆಳಗೆ 6-ಅಂಕಿಯ ಕೋಡ್ ನಮೂದಿಸಿ, ಅಥವಾ ಮರುಕಳುಹಿಸಲು 60 ಸೆ. ಕಾಯಿರಿ.'
            : 'Connection blipped — if your SMS arrived, enter the 6-digit code below, or wait 60s to resend.',
        });
        return;
      }

      setBanner({
        type: 'error',
        message: mapped.message,
        suggestFallback: mapped.suggestFallback,
        suggestVisibleCaptcha: mapped.suggestVisibleCaptcha && activeSize === 'invisible',
      });
    } finally {
      if (sendAttemptIdRef.current === attemptId) {
        clearSlowTimer();
        sendInFlightRef.current = false;
        setSending(false);
        setSendSlowCancel(false);
      }
    }
  };

  const verifyOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? otp).replace(/\D/g, '').slice(0, 6);
    if (code.length !== 6 || verifying || verifyInFlightRef.current) return;
    if (!confirmationRef.current) {
      setBanner({
        type: 'error',
        message: isKn
          ? 'ಸಂಪರ್ಕ ಕಡಿತಗೊಂಡಿರುವುದರಿಂದ ಈ OTP ಅಧಿವೇಶನ ಲಿಂಕ್ ಆಗಲಿಲ್ಲ. ಟೈಮರ್ ನಂತರ ಮರುಕಳುಹಿಸಿ ಒತ್ತಿರಿ.'
          : 'Verification session could not be linked after the connection drop. Wait for the timer and tap Resend OTP.',
      });
      return;
    }

    abortWebOtp('verify_started');
    dismissKeyboard();
    verifyInFlightRef.current = true;
    setVerifying(true);
    setBanner({ type: 'idle' });
    updateStage('verifying_otp');

    let verificationSucceeded = false;
    try {
      const cred = await confirmationRef.current.confirm(code);
      const isNewFirebaseUser = Boolean(getAdditionalUserInfo(cred)?.isNewUser);

      if (mode === 'link') {
        updateStage('resolving_profile');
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

        updateStage('preparing_workspace');
        await onVerified({
          ...data,
          isNewUser: isNewFirebaseUser,
        });
        verificationSucceeded = true;
        return;
      }

      updateStage('refreshing_session');
      let idToken = await cred.user.getIdToken(true);

      // Call reconcile-phone with raw same-origin fetch (NOT apiFetch):
      // unauthenticated OTP logins do not have hylo_csrf yet until session cookies are minted.
      // Includes 1 controlled retry for transient token/claim lag.
      const callReconcile = async (token: string) =>
        fetch('/api/v1/auth/reconcile-phone', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

      let reconcileRes = await callReconcile(idToken);
      if (reconcileRes.status === 401) {
        idToken = await cred.user.getIdToken(true);
        reconcileRes = await callReconcile(idToken);
      }

      const reconcileData = (await reconcileRes.json().catch(() => null)) as {
        status?: string;
        uid?: string;
        customToken?: string;
        hasStore?: boolean;
        isExistingSeller?: boolean;
        hasDisplayName?: boolean;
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
        await resolvedUser.getIdToken(true);
      }

      updateStage('resolving_profile');
      const resolvedHasStore = Boolean(reconcileData?.hasStore);
      const resolvedIsExistingSeller = Boolean(reconcileData?.isExistingSeller);
      const resolvedHasDisplayName = Boolean(reconcileData?.hasDisplayName);

      updateStage('preparing_workspace');
      await onVerified({
        mode: 'authenticated',
        firebaseUser: resolvedUser,
        uid: resolvedUser.uid,
        verifiedPhone: cleanPhone,
        maskedPhone: maskMobile(cleanPhone),
        isNewUser: isNewFirebaseUser && !resolvedHasDisplayName && !resolvedHasStore,
        hasDisplayName: resolvedHasDisplayName,
        isExistingSeller: resolvedIsExistingSeller,
        hasStore: resolvedHasStore,
        onboardingStatus: reconcileData?.onboardingStatus ?? undefined,
        isNewAccount: !resolvedHasStore && !resolvedIsExistingSeller,
      });
      verificationSucceeded = true;
    } catch (err) {
      const mapped = mapAuthError(err, locale);
      lastAutoSubmittedRef.current = '';
      setOtp('');
      setBanner({
        type: 'error',
        message: mapped.message,
        suggestFallback: mapped.suggestFallback,
      });
      updateStage(null);
    } finally {
      verifyInFlightRef.current = false;
      setVerifying(false);
      if (!verificationSucceeded || !onStageChange) {
        updateStage(null);
      }
    }
  };

  const handleOtpInputChange = (rawValue: string) => {
    const sixDigitMatch = rawValue.match(/\d{6}/);
    const digits = sixDigitMatch ? sixDigitMatch[0] : rawValue.replace(/\D/g, '').slice(0, 6);
    setDebugInputLen(digits.length);
    setOtp(digits);
    setBanner((prev) => (prev.type === 'error' ? { type: 'idle' } : prev));
    if (digits.length > 0 && isReadingOtpRef.current) {
      // User started typing manually — cancel fallback timeout and inline spinner cleanly.
      clearWebOtpTimeout();
      setAutoReadTimedOut(false);
      abortWebOtp('manual');
    }
    if (digits.length < 6) {
      lastAutoSubmittedRef.current = '';
      return;
    }
    // Blur to close mobile keyboard cleanly and submit directly with fresh digits
    // (never rely on stale React state or secondary effects).
    otpInputRef.current?.blur();
    dismissKeyboard();
    if (!verifyInFlightRef.current && lastAutoSubmittedRef.current !== digits) {
      lastAutoSubmittedRef.current = digits;
      void verifyOtp(digits);
    }
  };

  useEffect(() => {
    verifyOtpRef.current = verifyOtp;
  });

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
          {title && <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{title}</h2>}
          {subtitle && <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{subtitle}</p>}
        </div>
      )}

      {banner.type === 'error' && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-300"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{banner.message}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {banner.phoneConflict && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPhone('');
                    setBanner({ type: 'idle' });
                  }}
                  className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {isKn ? 'ಬೇರೆ ಸಂಖ್ಯೆ ಬಳಸಿ' : 'Use another number'}
                </button>
                <a
                  href={`/${locale}/login`}
                  className="inline-flex min-h-9 items-center rounded-lg bg-[#1E3A8A] px-3 py-1.5 text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
                >
                  {isKn ? 'ಈ ಸಂಖ್ಯೆಯೊಂದಿಗೆ ಸೈನ್ ಇನ್' : 'Sign in with this number'}
                </a>
              </>
            )}
            {banner.suggestVisibleCaptcha && stage === 'enter_phone' && (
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
            {banner.suggestFallback && onContinueUnverified && phoneLooksValid && (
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
            {banner.suggestFallback && onSmsFallback && (
              <button
                type="button"
                onClick={onSmsFallback}
                className="inline-flex min-h-9 items-center rounded-lg bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-[#1E3A8A] dark:text-blue-300 ring-1 ring-rose-200 hover:bg-blue-50 dark:hover:bg-blue-900/45"
              >
                {isKn ? 'ಇಮೇಲ್ / Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ →' : 'Continue with Email or Google →'}
              </button>
            )}
          </div>
        </div>
      )}

      {(banner.type === 'success' || banner.type === 'info') && stage === 'enter_otp' && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
            banner.type === 'info'
              ? 'border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300'
              : 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <CheckCircle2
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              banner.type === 'info' ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-[#10B981]'
            }`}
          />
          <span>{banner.message}</span>
        </div>
      )}

      {activeStage && !onStageChange ? (
        <HyloVerificationStageLoader
          variant="inline"
          locale={locale}
          stage={activeStage}
          portal={portal}
          maskedPhone={cleanPhone ? maskMobile(cleanPhone) : maskedPhone}
          showSlowCancel={activeStage === 'sending_otp' && sendSlowCancel}
          onCancelSlow={handleCancelSlowSend}
          showManualEntry={activeStage === 'reading_otp' && isReadingOtp}
          onManualEntry={handleEnterOtpManually}
        />
      ) : stage === 'enter_phone' ? (
        <div
          role="group"
          aria-label={isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಪರಿಶೀಲನೆ' : 'Mobile number verification'}
          className="space-y-3"
        >
          {topSlot}
          <div>
            <label
              htmlFor="hd-phone-otp-mobile"
              className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300"
            >
              {isKn ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (+91)' : 'Mobile Number (+91)'}
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus-within:border-[#1E3A8A] dark:focus-within:border-[#F59E0B] focus-within:ring-2 focus-within:ring-[#1E3A8A]/15">
              <span className="flex min-h-11 items-center gap-1.5 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3 text-xs font-extrabold text-slate-700 dark:text-slate-300">
                <Smartphone className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" />
                +91
              </span>
              <input
                id="hd-phone-otp-mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                disabled={sending}
                value={cleanPhone}
                onChange={(e) => {
                  setPhone(normalizeIndianMobile(e.target.value));
                  setBanner((prev) => (prev.type === 'error' ? { type: 'idle' } : prev));
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (pasted) {
                    e.preventDefault();
                    setPhone(normalizeIndianMobile(pasted));
                    setBanner((prev) => (prev.type === 'error' ? { type: 'idle' } : prev));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (otpDisabledByConfig && onContinueUnverified) {
                      if (!phoneLooksValid) {
                        setBanner({
                          type: 'error',
                          message: isKn
                            ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
                            : 'Please enter a valid 10-digit Indian mobile number.',
                        });
                        return;
                      }
                      setSending(true);
                      setBanner({ type: 'idle' });
                      void Promise.resolve(
                        onContinueUnverified({
                          phone: cleanPhone,
                          verificationStatus: 'temporary_review',
                          verificationMethod:
                            otpProvider === 'wa_assisted' ? 'wa_assisted' : 'manual_fallback',
                        })
                      )
                        .catch((err) => {
                          setBanner({
                            type: 'error',
                            message: mapAuthError(err, locale).message,
                          });
                        })
                        .finally(() => setSending(false));
                    } else {
                      void sendOtp(false);
                    }
                  }
                }}
                placeholder="9845012345"
                className="min-h-11 w-full border-0 bg-transparent px-3.5 py-2.5 text-base font-bold tracking-wide text-slate-900 dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-0 focus:outline-none focus:ring-0 focus-visible:border-0 focus-visible:outline-none focus-visible:ring-0"
              />
              {phoneLooksValid && (
                <span className="pr-3 text-[#10B981]" aria-label={isKn ? 'ಮಾನ್ಯ ಸಂಖ್ಯೆ' : 'Valid mobile number'}>
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              )}
            </div>
            {otpDisabledByConfig ? (
              <p className="mt-1.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                {otpProvider === 'wa_assisted'
                  ? isKn
                    ? 'SMS OTP ತಾತ್ಕಾಲಿಕವಾಗಿ ಆಫ್ ಆಗಿದೆ. ನಿಮ್ಮ ಸಂಖ್ಯೆಯನ್ನು ತಾತ್ಕಾಲಿಕ ವಿಮರ್ಶೆಗೆ ಉಳಿಸಿ WhatsApp ಮೂಲಕ ದೃಢೀಕರಿಸಲಾಗುತ್ತದೆ.'
                    : 'Mobile OTP is disabled right now. Your number will be saved for Admin / WhatsApp review so you can complete store setup without waiting.'
                  : isKn
                    ? 'OTP ಇಲ್ಲದೆಯೂ ಮುಂದುವರಿಯಬಹುದು — ಅಂಗಡಿ ಅನುಮೋದನೆಯ ಸಮಯದಲ್ಲಿ ನಿರ್ವಾಹಕರು ನಿಮ್ಮ ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ.'
                    : 'OTP verification is disabled. Continue without OTP — Admin will review and verify your mobile number during approval.'}
              </p>
            ) : (
              resolvedHelper && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{resolvedHelper}</p>
            )}
          </div>

          <button
            type="button"
            disabled={!phoneLooksValid || sending}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (otpDisabledByConfig && onContinueUnverified) {
                if (!phoneLooksValid) {
                  setBanner({
                    type: 'error',
                    message: isKn
                      ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
                      : 'Please enter a valid 10-digit Indian mobile number.',
                  });
                  return;
                }
                setSending(true);
                setBanner({ type: 'idle' });
                void Promise.resolve(
                  onContinueUnverified({
                    phone: cleanPhone,
                    verificationStatus: 'temporary_review',
                    verificationMethod:
                      otpProvider === 'wa_assisted' ? 'wa_assisted' : 'manual_fallback',
                  })
                )
                  .catch((err) => {
                    setBanner({
                      type: 'error',
                      message: mapAuthError(err, locale).message,
                    });
                  })
                  .finally(() => setSending(false));
                return;
              }
              void sendOtp(false);
            }}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#14295F] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none dark:bg-[#F59E0B] dark:text-slate-900 dark:hover:bg-amber-400 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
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
                  : submitLabel || (isKn ? 'ಮೊಬೈಲ್ OTP ಪಡೆಯಿರಿ' : 'Continue')}
              </span>
            )}
          </button>
        </div>
      ) : (
        <div
          role="group"
          aria-label={isKn ? 'OTP ನಮೂದಿಸಿ' : 'Enter verification code'}
          className="space-y-3.5"
        >
          {welcomeBackName && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
              <span>
                {isKn
                  ? `ಮರಳಿ ಸ್ವಾಗತ, ${welcomeBackName}`
                  : `Welcome back, ${welcomeBackName}`}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                +91 {cleanPhone} ({maskedPhone})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                abortWebOtp('change_number');
                clearRecaptcha();
                confirmationRef.current = null;
                lastAutoSubmittedRef.current = '';
                setAutoReadTimedOut(false);
                setStage('enter_phone');
                setOtp('');
                setBanner({ type: 'idle' });
              }}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
            >
              <Edit3 className="h-3 w-3" />
              {isKn ? 'ಬದಲಿಸಿ' : 'Change'}
            </button>
          </div>

          <div>
            {debugOtpEnabled && (
              <div
                role="status"
                aria-label="OTP diagnostics"
                className="mb-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-mono text-[11px] leading-relaxed text-amber-950 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <div>
                  OTPCredential:{' '}
                  {typeof window !== 'undefined' && 'OTPCredential' in window ? 'yes' : 'no'}
                </div>
                <div className="break-all">WebOTP: {debugWebOtpState}</div>
                <div>DOM onChange/onInput: last len={debugInputLen}</div>
                <div>Abort reason: {debugAbortReason}</div>
              </div>
            )}

            {/* Compact non-blocking inline spinner bar directly above the unobscured 6-box input */}
            {isReadingOtp && (
              <div
                role="status"
                aria-live="polite"
                className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-2 dark:border-blue-800/70 dark:bg-blue-950/45"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-300 border-t-[#1E3A8A] border-r-[#F59E0B] animate-spin motion-reduce:animate-none dark:border-slate-600 dark:border-t-[#F59E0B]"
                  />
                  <span className="truncate text-xs font-medium text-[#1E3A8A] dark:text-blue-200">
                    {isKn ? 'SMS OTP ಓದಲಾಗುತ್ತಿದೆ...' : 'Reading SMS OTP...'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleEnterOtpManually}
                  className="inline-flex min-h-[36px] shrink-0 items-center whitespace-nowrap rounded-lg border border-blue-200 bg-white px-2.5 text-[11px] font-medium text-[#1E3A8A] transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-blue-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-800"
                >
                  {isKn ? 'ಸ್ವತಃ ನಮೂದಿಸಿ' : 'Enter manually'}
                </button>
              </div>
            )}

            {!isReadingOtp && autoReadTimedOut && (
              <p
                role="status"
                className="mb-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-normal text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300"
              >
                {isKn
                  ? 'SMS ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಓದಲಾಗಲಿಲ್ಲ — 6-ಅಂಕಿಯ ಕೋಡ್ ಸ್ವತಃ ನಮೂದಿಸಿ.'
                  : "Couldn't auto-read SMS — enter the 6-digit code manually."}
              </p>
            )}

            <label
              htmlFor="hd-phone-otp-code"
              className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300"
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
                          ? 'border-[#1E3A8A] dark:border-blue-400 bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-50 ring-2 ring-[#1E3A8A]/20'
                          : char
                            ? 'border-[#1E3A8A]/65 dark:border-blue-500/60 bg-blue-50/45 dark:bg-blue-950/50 text-slate-950 dark:text-slate-50'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400'
                      }`}
                    >
                      {char ? (
                        char
                      ) : isActiveSlot ? (
                        <span className="h-5 w-0.5 animate-pulse rounded-full bg-[#1E3A8A] motion-reduce:animate-none dark:bg-blue-400" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                      )}
                    </div>
                  );
                })}
              </div>

              <input
                ref={otpInputRef}
                id="hd-phone-otp-code"
                name="one-time-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                enterKeyHint="done"
                maxLength={6}
                aria-label={isKn ? '6-ಅಂಕಿಯ OTP ನಮೂದಿಸಿ' : 'Enter 6-digit OTP'}
                value={otp}
                onFocus={() => setOtpFocused(true)}
                onBlur={() => setOtpFocused(false)}
                onChange={(e) => handleOtpInputChange(e.target.value)}
                onInput={(e) => handleOtpInputChange((e.target as HTMLInputElement).value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData?.getData('text');
                  if (pasted) {
                    e.preventDefault();
                    handleOtpInputChange(pasted);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    void verifyOtp();
                  }
                }}
                className="absolute inset-0 z-10 h-full w-full cursor-text opacity-100 bg-transparent text-base text-transparent caret-transparent selection:bg-transparent"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void verifyOtp();
            }}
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
            <span className="text-slate-500 dark:text-slate-400">
              {isKn ? 'ಕೋಡ್ ಬಂದಿಲ್ಲವೇ?' : "Didn't receive the code?"}
            </span>
            {resendSeconds > 0 ? (
              <span className="font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {isKn
                  ? `${resendSeconds} ಸೆ. ನಲ್ಲಿ ಮರುಕಳುಹಿಸಿ`
                  : `Resend in 0:${String(resendSeconds).padStart(2, '0')}`}
              </span>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  void sendOtp(true);
                }}
                className="inline-flex min-h-9 items-center gap-1 font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline disabled:opacity-50"
              >
                <RefreshCw className="h-3 w-3" />
                {isKn ? 'OTP ಮರುಕಳುಹಿಸಿ' : 'Resend OTP'}
              </button>
            )}
          </div>
        </div>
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
              <div className="w-full max-w-[calc(100vw-16px)] sm:max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-3.5 shadow-xl">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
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
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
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
