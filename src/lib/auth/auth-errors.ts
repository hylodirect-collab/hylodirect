export type HyloLocale = 'en' | 'kn';

export interface MappedAuthError {
  code: string;
  message: string;
  suggestFallback: boolean;
  suggestVisibleCaptcha: boolean;
  isNetworkBlip: boolean;
}

const RAW_INTERNAL_PATTERN = /firebase:\s*error|\(auth\/|internal-error|stack|exception/i;

function extractFirebaseCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const rawCode = String((err as { code?: unknown }).code || '').trim();
    if (rawCode) return rawCode;
  }
  if (err instanceof Error) {
    const match = err.message.match(/\(((?:auth|appCheck)\/[a-z0-9-]+)\)/i);
    if (match?.[1]) return match[1];
  }
  return '';
}

function getSafeUserMessage(err: unknown): string | null {
  if (!(err instanceof Error)) return null;
  const msg = err.message.trim();
  if (!msg || RAW_INTERNAL_PATTERN.test(msg)) return null;
  return msg;
}

export function mapAuthError(err: unknown, locale: HyloLocale): MappedAuthError {
  const isKn = locale === 'kn';
  const code = extractFirebaseCode(err);

  switch (code) {
    case 'auth/network-request-failed':
      return {
        code,
        message: isKn
          ? 'ನೆಟ್‌ವರ್ಕ್ ನಿಧಾನವಾಗಿದೆ ಅಥವಾ ಆಫ್‌ಲೈನ್ ಆಗಿದೆ. ದಯವಿಟ್ಟು ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Network seems slow or offline. Please check your connection and try again.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: true,
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: isKn
          ? 'ಹಲವು OTP ಪ್ರಯತ್ನಗಳಾಗಿವೆ. ದಯವಿಟ್ಟು ಕೆಲವು ನಿಮಿಷ ಕಾಯಿರಿ ಅಥವಾ Google / ಇಮೇಲ್ ಬಳಸಿ.'
          : 'Too many OTP attempts. Please wait a few minutes or continue with Google / Email.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/invalid-verification-code':
      return {
        code,
        message: isKn
          ? 'ತಪ್ಪಾದ OTP. ದಯವಿಟ್ಟು 6-ಅಂಕಿಯ ಕೋಡ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Incorrect OTP. Please check the 6-digit code and try again.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/code-expired':
    case 'auth/session-expired':
      return {
        code,
        message: isKn
          ? 'ಈ OTP ಅವಧಿ ಮುಗಿದಿದೆ. ಹೊಸ ಕೋಡ್ ಪಡೆಯಲು ಮರುಕಳುಹಿಸಿ ಒತ್ತಿರಿ.'
          : 'This OTP has expired. Tap Resend to get a new code.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/invalid-phone-number':
      return {
        code,
        message: isKn
          ? 'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit Indian mobile number.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/billing-not-enabled':
    case 'auth/operation-not-allowed':
      return {
        code,
        message: isKn
          ? 'SMS OTP ಸೇವೆ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು Google ಅಥವಾ ಇಮೇಲ್ ಮೂಲಕ ಮುಂದುವರಿಯಿರಿ.'
          : 'SMS OTP is temporarily unavailable. Please continue with Google or Email.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/quota-exceeded':
      return {
        code,
        message: isKn
          ? 'ದೈನಂದಿನ SMS ಮಿತಿ ತಲುಪಿದೆ. ದಯವಿಟ್ಟು Google ಅಥವಾ ಇಮೇಲ್ ಬಳಸಿ.'
          : 'Daily SMS limit reached. Please continue with Google or Email.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: isKn
          ? 'ಈ ಡೊಮೇನ್‌ಗೆ ಫೋನ್ ಪರಿಶೀಲನೆ ಅಧಿಕೃತಗೊಂಡಿಲ್ಲ. ದಯವಿಟ್ಟು Google ಅಥವಾ ಇಮೇಲ್ ಬಳಸಿ.'
          : 'Phone verification is not authorized on this domain yet. Please use Google or Email.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
    case 'auth/missing-client-identifier':
      return {
        code,
        message: isKn
          ? 'ಭದ್ರತಾ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳ್ಳಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ Google / ಇಮೇಲ್ ಬಳಸಿ.'
          : 'Security verification could not finish. Retry with the visual check below or continue with Google / Email.',
        suggestFallback: true,
        suggestVisibleCaptcha: true,
        isNetworkBlip: false,
      };
    case 'auth/internal-error':
      return {
        code,
        message: isKn
          ? 'ಈಗ ಪರಿಶೀಲನೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : "Couldn't complete verification right now. Please try again.",
        suggestFallback: true,
        suggestVisibleCaptcha: true,
        isNetworkBlip: false,
      };
    case 'auth/firebase-app-check-token-is-invalid':
    case 'appCheck/fetch-status-error':
    case 'appCheck/fetch-network-error':
    case 'appCheck/recaptcha-error':
      return {
        code,
        message: isKn
          ? 'ಆ್ಯಪ್ ಭದ್ರತಾ ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'App security check timed out. Please retry in a moment or refresh the page.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/credential-already-in-use':
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        message: isKn
          ? 'ಈ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಈಗಾಗಲೇ ಮತ್ತೊಂದು ಖಾತೆಗೆ ಲಿಂಕ್ ಆಗಿದೆ. ದಯವಿಟ್ಟು ಬೇರೆ ಸಂಖ್ಯೆ ಬಳಸಿ.'
          : 'This mobile number is already linked to another account. Sign in with Mobile OTP instead or use another number.',
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/provider-already-linked':
      return {
        code,
        message: isKn
          ? 'ಈ ಖಾತೆಗೆ ಈಗಾಗಲೇ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಲಿಂಕ್ ಆಗಿದೆ.'
          : 'A mobile number is already linked to this account.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message: isKn
          ? 'ಇಮೇಲ್ ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.'
          : 'Invalid email or password. Please check and try again.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message: isKn
          ? 'ಈ ಇಮೇಲ್ ಈಗಾಗಲೇ ನೋಂದಾಯಿಸಲ್ಪಟ್ಟಿದೆ. ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'This email is already registered. Please sign in instead.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/weak-password':
      return {
        code,
        message: isKn
          ? 'ಪಾಸ್‌ವರ್ಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳಿರಬೇಕು.'
          : 'Password must be at least 6 characters long.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: isKn ? 'Google ಸೈನ್-ಇನ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' : 'Google sign-in was cancelled.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: isKn
          ? 'ಬ್ರೌಸರ್ ಪಾಪ್-ಅಪ್ ತಡೆದಿದೆ. ದಯವಿಟ್ಟು ಪಾಪ್-ಅಪ್ ಅನುಮತಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
          : 'Your browser blocked the Google popup. Please allow popups and try again.',
        suggestFallback: false,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    default: {
      const safeMsg = getSafeUserMessage(err);
      if (safeMsg && /app[-_\s]?check/i.test(safeMsg)) {
        return {
          code: code || 'app-check',
          message: isKn
            ? 'ಆ್ಯಪ್ ಭದ್ರತಾ ಪರಿಶೀಲನೆ ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'App security check failed. Please retry or refresh the page.',
          suggestFallback: true,
          suggestVisibleCaptcha: false,
          isNetworkBlip: false,
        };
      }
      if (safeMsg && /network|offline|timed out|timeout|fetch/i.test(safeMsg)) {
        return {
          code: code || 'network',
          message: isKn
            ? 'ನೆಟ್‌ವರ್ಕ್ ನಿಧಾನವಾಗಿದೆ ಅಥವಾ ಆಫ್‌ಲೈನ್ ಆಗಿದೆ. ದಯವಿಟ್ಟು ಸಂಪರ್ಕ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Network seems slow or offline. Please check your connection and try again.',
          suggestFallback: true,
          suggestVisibleCaptcha: false,
          isNetworkBlip: true,
        };
      }
      return {
        code: code || 'unknown',
        message:
          safeMsg ||
          (isKn
            ? 'ಈಗ ಪರಿಶೀಲನೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : "Couldn't complete verification right now. Please try again."),
        suggestFallback: true,
        suggestVisibleCaptcha: false,
        isNetworkBlip: false,
      };
    }
  }
}
