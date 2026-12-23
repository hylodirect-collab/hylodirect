import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from 'firebase/app-check';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

type HyloAppCheckGlobal = typeof globalThis & {
  __hylodirectAppCheck?: AppCheck | null;
  __hylodirectAppCheckWarned?: boolean;
  FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean;
};

export const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);

export function initFirebaseAppCheck(): AppCheck | null {
  if (typeof window === 'undefined') {
    return null;
  }

  const globalRef = globalThis as HyloAppCheckGlobal;
  if (globalRef.__hylodirectAppCheck) {
    return globalRef.__hylodirectAppCheck;
  }

  const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY?.trim();
  if (!siteKey) {
    if (!globalRef.__hylodirectAppCheckWarned) {
      globalRef.__hylodirectAppCheckWarned = true;
      console.warn(
        '[Firebase App Check] NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY is not set; skipping App Check initialization.'
      );
    }
    return null;
  }

  if (process.env.NODE_ENV !== 'production') {
    const debugToken = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN?.trim();
    if (debugToken) {
      (self as HyloAppCheckGlobal).FIREBASE_APPCHECK_DEBUG_TOKEN =
        debugToken.toLowerCase() === 'true' ? true : debugToken;
    }
  }

  try {
    const appCheck = initializeAppCheck(firebaseApp, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    globalRef.__hylodirectAppCheck = appCheck;
    return appCheck;
  } catch (error) {
    if (!globalRef.__hylodirectAppCheckWarned) {
      globalRef.__hylodirectAppCheckWarned = true;
      console.warn('[Firebase App Check] Could not initialize App Check:', error);
    }
    return null;
  }
}

export const clientAppCheck: AppCheck | null =
  typeof window !== 'undefined' ? initFirebaseAppCheck() : null;

export const clientAuth = getAuth(firebaseApp);