import { useEffect, useMemo, useState } from 'react';
import { HyloDirectLogo } from '@/components/common/HyloDirectLogo';
import { getHyloMessage, HyloOperation } from '@/lib/messages/catalog';

type LoaderSize = 'sm' | 'md' | 'lg';
type LoaderTone = 'light' | 'dark';
type SpinnerTone = 'brand' | 'inverse';

const logoSizes: Record<LoaderSize, string> = {
  sm: 'h-10 w-10',
  md: 'h-14 w-14',
  lg: 'h-[4.5rem] w-[4.5rem]',
};

const spinnerSizes: Record<LoaderSize, string> = {
  sm: 'h-4 w-4',
  md: 'h-7 w-7',
  lg: 'h-10 w-10',
};

export function HyloLogoLoader({
  message,
  size = 'md',
  tone = 'light',
  className = '',
}: {
  message?: string;
  size?: LoaderSize;
  tone?: LoaderTone;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={message || 'Loading HyloDirect'}
      className={`flex flex-col items-center gap-3 text-center ${className}`}
    >
      <span
        aria-hidden="true"
        className={`hd-logo-loader__mark shrink-0 overflow-hidden ${logoSizes[size]}`}
      >
        <HyloDirectLogo className="block h-full w-full" />
      </span>
      <div className="relative z-10 space-y-1">
        <p className={`text-sm font-extrabold tracking-tight ${tone === 'dark' ? 'text-white' : 'text-[#1E3A8A] dark:text-blue-300'}`}>
          Hylo<span className="text-[#F59E0B]">Direct</span>
        </p>
        {message && (
          <p className={`text-sm ${tone === 'dark' ? 'text-blue-100' : 'text-slate-600 dark:text-slate-300'}`}>
            {message}
          </p>
        )}
      </div>
    </div>
  );
}

export function HyloSpinner({
  size = 'md',
  label = 'Loading',
  tone = 'brand',
  className = '',
}: {
  size?: LoaderSize;
  label?: string | null;
  tone?: SpinnerTone;
  className?: string;
}) {
  const pinColor = tone === 'inverse' ? '#FFFFFF' : '#1E3A8A';
  const centerColor = tone === 'inverse' ? '#1E3A8A' : '#FFFFFF';
  const storeColor = tone === 'inverse' ? '#FFFFFF' : '#1E3A8A';

  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={`hd-spinner ${spinnerSizes[size]} ${className}`}
    >
      <svg viewBox="0 0 42 46" fill="none" className="h-full w-full">
        <path
          d="M21 2.5C11.3 2.5 3.5 10 3.5 19.2c0 8.2 9 18.1 15.1 23.5a3.7 3.7 0 0 0 4.8 0c6.1-5.4 15.1-15.3 15.1-23.5C38.5 10 30.7 2.5 21 2.5Z"
          fill={pinColor}
          className="hd-spinner__pin"
        />
        <circle cx="21" cy="18.5" r="11" fill={centerColor} />
        <path
          d="m12.2 17 1.5-4h14.6l1.5 4c0 1.4-1.1 2.5-2.5 2.5-1 0-1.8-.6-2.2-1.5-.4.9-1.2 1.5-2.2 1.5-.9 0-1.5-.4-1.9-1-.4.6-1 .9-1.9.9-1 0-1.8-.6-2.2-1.5-.4.9-1.2 1.5-2.2 1.5-1.4 0-2.5-1.1-2.5-2.4Z"
          fill={storeColor}
        />
        <path d="M14 20v6.5h14V20h-2v4.5H16V20h-2Z" fill={storeColor} />
        <path
          d="M5 35c5.8 5 17 3.6 26.4-3.1"
          stroke="#F59E0B"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray="28"
          className="hd-spinner__trail"
        />
        <path d="m29 28.5 7 .1-2.7 6.5-4.3-6.6Z" fill="#F59E0B" />
      </svg>
    </span>
  );
}

export function HyloProgressBar({
  value,
  label = 'Loading progress',
  tone = 'light',
  className = '',
}: {
  value?: number;
  label?: string;
  tone?: LoaderTone;
  className?: string;
}) {
  const progress =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.min(100, Math.max(0, value)))
      : null;
  const isDeterminate = progress !== null;

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress ?? undefined}
        className={`hd-progress__track ${tone === 'dark' ? 'hd-progress__track--dark' : ''}`}
      >
        <span
          className={
            isDeterminate
              ? `hd-progress__fill ${tone === 'dark' ? 'hd-progress__fill--dark' : ''}`
              : `hd-progress__fill hd-progress__indeterminate ${tone === 'dark' ? 'hd-progress__fill--dark' : ''}`
          }
          style={progress !== null ? { transform: `scaleX(${progress / 100})` } : undefined}
        />
      </div>
      {progress !== null && (
        <span
          aria-hidden="true"
          className={`min-w-9 text-right text-xs font-bold tabular-nums ${tone === 'dark' ? 'text-white' : 'text-[#1E3A8A] dark:text-blue-300'}`}
        >
          {progress}%
        </span>
      )}
    </div>
  );
}

export function HyloFullPageLoader({
  locale = 'en',
  message,
  progress,
  operation = 'app',
}: {
  locale?: 'en' | 'kn';
  message?: string;
  progress?: number;
  operation?: HyloOperation;
}) {
  const copy =
    locale === 'kn'
      ? {
          message: 'ನಿಮ್ಮ ಶಾಪಿಂಗ್ ಅನುಭವವನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇವೆ...',
          progress: 'ಲೋಡ್ ಪ್ರಗತಿ',
        }
      : {
          message: 'Preparing your shopping experience...',
          progress: 'Loading progress',
        };

  const [seed, setSeed] = useState(() => Date.now());
  useEffect(() => {
    if (message) return;
    const timer = window.setInterval(() => setSeed(Date.now()), 4_500);
    return () => window.clearInterval(timer);
  }, [message]);
  const selectedMessage = useMemo(
    () => message || getHyloMessage(operation, 'loading', locale, seed),
    [message, operation, locale, seed]
  );

  return (
    <main className="hd-full-loader">
      <div aria-hidden="true" className="hd-full-loader__glow" />
      <section className="hd-full-loader__card">
        <HyloLogoLoader
          message={selectedMessage}
          size="lg"
        />
        <HyloProgressBar
          value={progress}
          label={copy.progress}
          className="mt-7 w-full"
        />
      </section>
    </main>
  );
}

export function HyloButtonLoader({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center justify-center gap-2">
      <HyloSpinner size="sm" label={null} tone="inverse" />
      <span>{label}</span>
    </span>
  );
}

export type HyloVerificationStage =
  | 'sending_otp'
  | 'reading_otp'
  | 'verifying_otp'
  | 'refreshing_session'
  | 'resolving_profile'
  | 'preparing_workspace';

const VERIFICATION_STAGE_COPY: Record<
  HyloVerificationStage,
  {
    en: { customer: string; seller: string };
    kn: { customer: string; seller: string };
  }
> = {
  sending_otp: {
    en: {
      customer: 'Sending OTP...',
      seller: 'Sending OTP...',
    },
    kn: {
      customer: 'OTP ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...',
      seller: 'OTP ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...',
    },
  },
  reading_otp: {
    en: {
      customer: 'Reading OTP automatically...',
      seller: 'Reading OTP automatically...',
    },
    kn: {
      customer: 'OTP ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಓದಲಾಗುತ್ತಿದೆ...',
      seller: 'OTP ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಓದಲಾಗುತ್ತಿದೆ...',
    },
  },
  verifying_otp: {
    en: {
      customer: 'Validating OTP...',
      seller: 'Validating OTP...',
    },
    kn: {
      customer: 'OTP ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
      seller: 'OTP ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
    },
  },
  refreshing_session: {
    en: {
      customer: 'Refreshing your session...',
      seller: 'Refreshing your session...',
    },
    kn: {
      customer: 'ನಿಮ್ಮ ಸೆಷನ್ ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...',
      seller: 'ನಿಮ್ಮ ಸೆಷನ್ ನವೀಕರಿಸಲಾಗುತ್ತಿದೆ...',
    },
  },
  resolving_profile: {
    en: {
      customer: 'Setting up your account...',
      seller: 'Checking your store & access...',
    },
    kn: {
      customer: 'ನಿಮ್ಮ ಖಾತೆಯನ್ನು ಸಿದ್ಧಪಡಿಸಲಾಗುತ್ತಿದೆ...',
      seller: 'ನಿಮ್ಮ ಅಂಗಡಿ ಮತ್ತು ಪ್ರವೇಶವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
    },
  },
  preparing_workspace: {
    en: {
      customer: 'Taking you to HyloDirect...',
      seller: 'Opening your dashboard...',
    },
    kn: {
      customer: 'HyloDirect ಗೆ ಕರೆದೊಯ್ಯಲಾಗುತ್ತಿದೆ...',
      seller: 'ನಿಮ್ಮ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಲಾಗುತ್ತಿದೆ...',
    },
  },
};

export function HyloVerificationStageLoader({
  locale = 'en',
  stage,
  portal = 'customer',
  maskedPhone,
  customMessage,
  variant = 'fullscreen',
  showSlowCancel = false,
  onCancelSlow,
  showManualEntry = false,
  onManualEntry,
}: {
  locale?: 'en' | 'kn';
  stage: HyloVerificationStage;
  portal?: 'customer' | 'seller';
  maskedPhone?: string;
  customMessage?: string;
  variant?: 'fullscreen' | 'inline';
  showSlowCancel?: boolean;
  onCancelSlow?: () => void;
  showManualEntry?: boolean;
  onManualEntry?: () => void;
}) {
  const stageConfig = VERIFICATION_STAGE_COPY[stage];
  const dynamicSendMessage =
    stage === 'sending_otp' && maskedPhone
      ? locale === 'kn'
        ? `+91 ${maskedPhone} ಗೆ OTP ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...`
        : `Sending OTP to +91 ${maskedPhone}...`
      : null;
  const message = customMessage || dynamicSendMessage || stageConfig[locale][portal];
  const cancelLabel = locale === 'kn' ? 'ಸಂಖ್ಯೆ ಬದಲಿಸಿ / ರದ್ದುಮಾಡಿ' : 'Change number / Cancel';
  const manualEntryLabel = locale === 'kn' ? 'OTP ಸ್ವತಃ ನಮೂದಿಸಿ' : 'Enter OTP manually';
  const readingHint =
    stage === 'reading_otp'
      ? locale === 'kn'
        ? 'SMS ಬಂದಾಗ “Allow” ಒತ್ತಿ — ಕೋಡ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತುಂಬುತ್ತದೆ.'
        : 'Tap “Allow” when the SMS arrives to fill the code automatically.'
      : null;

  const spinnerContent = (
    <>
      <div className="relative flex h-14 w-14 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-[3px] border-slate-200 border-t-[#1E3A8A] border-r-[#F59E0B] animate-spin motion-reduce:animate-none dark:border-slate-700 dark:border-t-[#F59E0B] dark:border-r-blue-400"
        />
        <HyloDirectLogo className="relative h-8 w-8" />
      </div>
      <p className="mt-3 text-sm font-semibold tracking-tight text-[#1E3A8A] dark:text-blue-300">
        Hylo<span className="text-[#F59E0B]">Direct</span>
      </p>
      <p className="mt-1 text-sm font-medium leading-snug text-slate-900 dark:text-slate-200">
        {message}
      </p>
      {readingHint && (
        <p className="mt-1.5 text-xs font-normal leading-relaxed text-slate-600 dark:text-slate-400">
          {readingHint}
        </p>
      )}
      {showManualEntry && onManualEntry && stage === 'reading_otp' && (
        <button
          type="button"
          onClick={onManualEntry}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-medium text-[#1E3A8A] transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
        >
          {manualEntryLabel}
        </button>
      )}
      {showSlowCancel && onCancelSlow && (
        <button
          type="button"
          onClick={onCancelSlow}
          className="mt-4 inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-medium text-[#1E3A8A] transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300 dark:hover:bg-slate-700 dark:focus-visible:ring-[#F59E0B]"
        >
          {cancelLabel}
        </button>
      )}
    </>
  );

  if (variant === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-5 py-7 text-center shadow-xs dark:border-slate-700 dark:bg-slate-800"
      >
        {spinnerContent}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 px-5 backdrop-blur-[2px]"
    >
      <div className="flex w-full max-w-[300px] flex-col items-center rounded-3xl border border-slate-200 bg-white px-6 py-6 text-center shadow-xl dark:border-slate-700 dark:bg-slate-800">
        {spinnerContent}
      </div>
    </div>
  );
}

/**
 * Reusable branded overlay loader for critical mutating actions
 * (placing/cancelling orders, submitting store edits, admin approvals, OTP, etc.).
 */
export function HyloActionLoader({
  open,
  message,
  submessage,
}: {
  open: boolean;
  message: string;
  submessage?: string;
}) {
  if (!open) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={message}
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/45 px-5 backdrop-blur-[3px]"
    >
      <div className="flex w-full max-w-[300px] flex-col items-center rounded-3xl border border-[#1E3A8A]/15 dark:border-blue-800/50 bg-white dark:bg-slate-900 px-6 py-6 text-center shadow-[0_24px_60px_-20px_rgba(30,58,138,0.45)]">
        <div className="relative flex h-16 w-16 items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-[3px] border-[#1E3A8A]/15 dark:border-blue-800/50 border-t-[#F59E0B] border-r-[#1E3A8A] animate-spin motion-reduce:animate-none"
          />
          <span
            aria-hidden="true"
            className="absolute inset-1.5 rounded-full bg-[#1E3A8A]/6 animate-pulse motion-reduce:animate-none"
          />
          <HyloDirectLogo className="relative h-9 w-9" />
        </div>
        <p className="mt-4 text-xs font-extrabold tracking-tight text-[#1E3A8A] dark:text-blue-300">
          Hylo<span className="text-[#F59E0B]">Direct</span>
        </p>
        <p className="mt-1.5 text-sm font-bold leading-snug text-slate-900 dark:text-slate-100">
          {message}
        </p>
        {submessage && (
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {submessage}
          </p>
        )}
      </div>
    </div>
  );
}
