'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  MessageSquareCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { HyloButtonLoader } from '@/components/common/HyloLoaders';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

export interface OtpVerifiedPayload {
  mode: 'authenticated' | 'linked';
  customToken?: string;
  uid?: string;
  verifiedPhone: string;
  maskedPhone: string;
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
  onVerified: (payload: OtpVerifiedPayload) => Promise<void> | void;
  onSmsFallback?: () => void;
  title?: string;
  subtitle?: string;
}

export function MobileOtpWidget({
  locale,
  mode,
  portal = 'seller',
  initialPhone = '',
  onVerified,
  onSmsFallback,
  title,
  subtitle,
}: Props) {
  const isKn = locale === 'kn';
  const [phone, setPhone] = useState(() => normalizeIndianMobile(initialPhone));
  const [stage, setStage] = useState<'enter_phone' | 'enter_otp'>('enter_phone');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedPhone, setMaskedPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [sandboxOtp, setSandboxOtp] = useState<string | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [smsUnavailable, setSmsUnavailable] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const otpInputRef = useRef<HTMLInputElement | null>(null);
  const lastAutoSubmittedRef = useRef<string>('');

  const cleanPhone = normalizeIndianMobile(phone);
  const phoneLooksValid = isValidIndianMobile(cleanPhone);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  // Attempt WebOTP auto-retrieval when waiting for OTP on supported mobile browsers.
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

  const sendOtp = async (isResend = false) => {
    if (!phoneLooksValid || sending) {
      if (!phoneLooksValid) {
        setErrorMsg(
          isKn
            ? 'ದಯವಿಟ್ಟು 6, 7, 8, ಅಥವಾ 9 ರಿಂದ ಪ್ರಾರಂಭವಾಗುವ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
            : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
        );
      }
      return;
    }
    setSending(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setSmsUnavailable(false);
    try {
      const res = await fetch('/api/v1/seller/auth/otp/send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone,
          portal,
          previousChallengeId: isResend ? challengeId : undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        challengeId?: string;
        maskedPhone?: string;
        resendAfterSeconds?: number;
        channel?: string;
        sandboxOtp?: string;
        error?: string;
        code?: string;
        retryAfterSeconds?: number;
      } | null;

      if (!res.ok || !data?.challengeId) {
        if (data?.retryAfterSeconds) setResendSeconds(data.retryAfterSeconds);
        if (data?.code === 'SMS_PROVIDER_NOT_CONFIGURED') {
          setSmsUnavailable(true);
        }
        throw new Error(
          data?.error ||
            (isKn ? 'OTP ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.' : 'Could not send OTP. Please try again.')
        );
      }

      setChallengeId(data.challengeId);
      setMaskedPhone(data.maskedPhone || cleanPhone);
      setResendSeconds(data.resendAfterSeconds ?? 30);
      setSandboxOtp(data.channel === 'sandbox' && data.sandboxOtp ? data.sandboxOtp : null);
      setOtp('');
      lastAutoSubmittedRef.current = '';
      setStage('enter_otp');
      setInfoMsg(
        isKn
          ? `+91 ${cleanPhone} ಗೆ 6-ಅಂಕಿಯ ಕೋಡ್ ಸಿದ್ಧವಾಗಿದೆ.`
          : `6-digit verification code sent to +91 ${cleanPhone}.`
      );
      window.setTimeout(() => otpInputRef.current?.focus(), 60);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isKn
            ? 'OTP ಕಳುಹಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
            : 'Unable to send verification code.'
      );
    } finally {
      setSending(false);
    }
  };

  const verifyOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? otp).replace(/\D/g, '').slice(0, 6);
    if (!challengeId || code.length !== 6 || verifying) return;

    setVerifying(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/seller/auth/otp/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          otp: code,
          linkToCurrentSession: mode === 'link',
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (OtpVerifiedPayload & { error?: string; code?: string })
        | null;

      if (!res.ok || !data) {
        throw new Error(
          data?.error ||
            (isKn ? 'OTP ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not verify code. Please try again.')
        );
      }

      await onVerified(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isKn
            ? 'OTP ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.'
            : 'Verification failed. Please check the code and try again.'
      );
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

  return (
    <div className="space-y-4">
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
          {smsUnavailable && onSmsFallback && (
            <button
              type="button"
              onClick={onSmsFallback}
              className="inline-flex items-center rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-[#1E3A8A] ring-1 ring-rose-200 hover:bg-blue-50"
            >
              {isKn ? 'ಇಮೇಲ್ / Google ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ →' : 'Switch to Email / Google →'}
            </button>
          )}
        </div>
      )}

      {infoMsg && stage === 'enter_otp' && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
          <span>{infoMsg}</span>
        </div>
      )}

      {stage === 'enter_phone' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendOtp(false);
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="seller-mobile-input" className="mb-1.5 block text-xs font-bold text-slate-700">
              {isKn ? '10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ' : 'Mobile Number'}
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-[#1E3A8A] focus-within:ring-2 focus-within:ring-[#1E3A8A]/15">
              <span className="flex items-center gap-1.5 border-r border-slate-200 bg-slate-50 px-3 py-3 text-xs font-extrabold text-slate-700">
                <Smartphone className="h-3.5 w-3.5 text-[#1E3A8A]" />
                +91
              </span>
              <input
                id="seller-mobile-input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                value={cleanPhone}
                onChange={(e) => {
                  setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setErrorMsg(null);
                }}
                placeholder="9845012345"
                className="w-full bg-transparent px-3.5 py-3 text-base font-bold tracking-wide text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
              />
              {phoneLooksValid && (
                <span className="pr-3 text-[#10B981]" aria-label={isKn ? 'ಮಾನ್ಯ ಸಂಖ್ಯೆ' : 'Valid mobile number'}>
                  <CheckCircle2 className="h-4 w-4" />
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {isKn
                ? 'ಆರ್ಡರ್ ಅಲರ್ಟ್‌ಗಳು ಮತ್ತು ತ್ವರಿತ ಲಾಗಿನ್‌ಗಾಗಿ ಇದನ್ನು ಒಮ್ಮೆ ಮಾತ್ರ ಪರಿಶೀಲಿಸಲಾಗುತ್ತದೆ.'
                : 'Used for secure seller login and instant order alerts — you will never need to enter this again.'}
            </p>
          </div>

          <button
            type="submit"
            disabled={!phoneLooksValid || sending}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-3 text-sm font-extrabold text-[#F59E0B] shadow-xs transition hover:bg-[#14295F] disabled:opacity-50"
          >
            {sending ? (
              <HyloButtonLoader label={isKn ? 'OTP ಕಳುಹಿಸುತ್ತಿದ್ದೇವೆ...' : 'Sending OTP...'} />
            ) : (
              <span>{isKn ? 'OTP ಪಡೆಯಿರಿ' : 'Get Verification Code'}</span>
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
                setStage('enter_phone');
                setOtp('');
                setSandboxOtp(null);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#1E3A8A] hover:bg-blue-50"
            >
              <Edit3 className="h-3 w-3" />
              {isKn ? 'ಬದಲಾಯಿಸಿ' : 'Edit'}
            </button>
          </div>

          {sandboxOtp && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs text-[#1E3A8A]">
              <div className="flex items-center gap-2">
                <MessageSquareCode className="h-4 w-4 shrink-0" />
                <span>
                  {isKn ? 'ಪರೀಕ್ಷಾ OTP ಕೋಡ್:' : 'Verification sandbox code:'}{' '}
                  <strong className="font-mono text-sm tracking-wider">{sandboxOtp}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOtp(sandboxOtp)}
                className="rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#14295F]"
              >
                {isKn ? 'ಸ್ವಯಂ ಭರ್ತಿ' : 'Auto-fill'}
              </button>
            </div>
          )}

          <div>
            <label htmlFor="seller-otp-input" className="mb-1.5 block text-xs font-bold text-slate-700">
              {isKn ? '6-ಅಂಕಿಯ OTP ನಮೂದಿಸಿ' : 'Enter 6-digit OTP'}
            </label>
            <input
              ref={otpInputRef}
              id="seller-otp-input"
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
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-center font-mono text-xl font-extrabold tracking-[0.45em] text-slate-900 placeholder:tracking-[0.3em] placeholder:text-slate-300 focus:border-[#1E3A8A] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]/15"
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
                className="inline-flex items-center gap-1 font-bold text-[#1E3A8A] hover:underline disabled:opacity-50"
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
