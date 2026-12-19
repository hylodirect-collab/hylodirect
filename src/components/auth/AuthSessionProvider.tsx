'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  inMemoryPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithCustomToken,
  signOut,
  User,
} from 'firebase/auth';
import { useLocale } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { HyloFullPageLoader } from '@/components/common/HyloLoaders';
import { useAppLaunch } from '@/components/common/AppLaunchOrchestrator';
import { clientAuth } from '@/lib/firebase/client';
import { clearAllCartStorage, clearGuestCartStorage, migrateGuestCartToUser } from '@/lib/cart/storage';
import { getHyloMessage } from '@/lib/messages/catalog';
import type { ExperienceAccess, UserRole } from '@/types/domain';

export type SessionUser = {
  uid: string;
  email: string | null;
  emailVerified?: boolean;
  displayName: string | null;
  phone?: string | null;
  phoneVerified?: boolean;
  photoURL?: string | null;
  role: UserRole;
  roles?: UserRole[];
  experiences?: ExperienceAccess;
  hasStore?: boolean;
  adminRole: string | null;
  approvalStatus: string | null;
};

type ProfileInput = { fullName?: string; phone?: string; pincode?: string };

type SignInOptions = {
  requestedRole?: 'customer' | 'vendor';
  upgradeToVendor?: boolean;
  profile?: ProfileInput;
};

type AuthSessionContextValue = {
  user: SessionUser | null;
  ready: boolean;
  error: string | null;
  completeFirebaseSignIn: (
    firebaseUser: User,
    options?: SignInOptions
  ) => Promise<SessionUser>;
  completeCustomTokenSignIn: (
    customToken: string,
    options?: SignInOptions
  ) => Promise<SessionUser>;
  refreshSession: () => Promise<SessionUser | null>;
  logout: () => Promise<void>;
  clearError: () => void;
};

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);
const SESSION_EVENT = 'hylo:session-expired';
const AUTH_CHANNEL_NAME = 'hylo-auth-state';

function getErrorMessage(data: unknown, fallback: string): string {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    const message = (data as { error?: unknown }).error;
    if (typeof message === 'string') return message;
  }
  return fallback;
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit, timeoutMs = 15_000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function waitForFirebaseAuth(): Promise<User | null> {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    unsubscribe = onAuthStateChanged(
      clientAuth,
      (user) => {
        unsubscribe();
        resolve(user);
      },
      (error) => {
        unsubscribe();
        reject(error);
      }
    );
  });
}

async function fetchCurrentSession(): Promise<SessionUser | null> {
  const response = await fetchWithTimeout('/api/v1/auth/session', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (response.status === 401) return null;
  const data = await readJson(response);
  if (!response.ok) {
    throw new Error(getErrorMessage(data, 'Unable to verify your sign-in.'));
  }
  return (data as { user: SessionUser }).user;
}

async function createServerSession(
  firebaseUser: User,
  options: SignInOptions = {}
): Promise<SessionUser> {
  const idToken = await firebaseUser.getIdToken();
  const profileResponse = await fetchWithTimeout('/api/v1/auth/set-role', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      requestedRole: options.requestedRole,
      upgradeToVendor: options.upgradeToVendor,
      profile: options.profile,
    }),
  });
  const profileData = await readJson(profileResponse);
  if (!profileResponse.ok) {
    throw new Error(getErrorMessage(profileData, 'Unable to set up your account.'));
  }

  const refreshedIdToken = await firebaseUser.getIdToken(true);
  const sessionResponse = await fetchWithTimeout('/api/v1/auth/session', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      Authorization: `Bearer ${refreshedIdToken}`,
    },
  });
  const sessionData = await readJson(sessionResponse);
  if (!sessionResponse.ok) {
    throw new Error(getErrorMessage(sessionData, 'Unable to start a secure session.'));
  }

  const currentSession = (sessionData as { user?: SessionUser }).user;
  if (!currentSession) {
    throw new Error('The secure session could not be verified. Please sign in again.');
  }
  await signOut(clientAuth);
  return currentSession;
}

function getCsrfToken(): string {
  const cookiePrefix = 'hylo_csrf=';
  const cookie = document.cookie.split('; ').find((item) => item.startsWith(cookiePrefix));
  return cookie ? decodeURIComponent(cookie.slice(cookiePrefix.length)) : '';
}

function isProtectedPath(pathname: string): boolean {
  if (/^\/[a-z]{2}\/account\/(about|terms|privacy|refund|help|contact|faq)\/?$/.test(pathname)) {
    return false;
  }
  return /^\/[a-z]{2}\/(account|orders|checkout|admin|vendor\/dashboard)(\/|$)/.test(pathname);
}

function getAuthRedirectBase(locale: 'en' | 'kn', pathname: string): string {
  return /^\/[a-z]{2}\/vendor(\/|$)/.test(pathname) ? `/${locale}/vendor` : `/${locale}/login`;
}

function getCurrentDestination(pathname: string): string {
  return `${pathname}${typeof window === 'undefined' ? '' : window.location.search}`;
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const locale = useLocale() as 'en' | 'kn';
  const pathname = usePathname();
  const router = useRouter();
  const { launchActive, setAuthReady, markForceNextLaunch } = useAppLaunch();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const userRef = useRef<SessionUser | null>(null);
  const redirectingRef = useRef(false);
  const sessionCheckInFlightRef = useRef(false);
  const logoutInFlightRef = useRef(false);

  const setCurrentUser = useCallback((nextUser: SessionUser | null) => {
    userRef.current = nextUser;
    setUser(nextUser);
  }, []);

  const refreshSession = useCallback(async () => {
    const currentSession = await fetchCurrentSession();
    setCurrentUser(currentSession);
    return currentSession;
  }, [setCurrentUser]);

  const completeFirebaseSignIn = useCallback(
    async (
      firebaseUser: User,
      options: SignInOptions = {}
    ) => {
      setError(null);
      const currentSession = await createServerSession(firebaseUser, options);
      migrateGuestCartToUser(currentSession.uid);
      setCurrentUser(currentSession);
      return currentSession;
    },
    [setCurrentUser]
  );

  const completeCustomTokenSignIn = useCallback(
    async (customToken: string, options: SignInOptions = {}) => {
      setError(null);
      const cred = await signInWithCustomToken(clientAuth, customToken);
      const currentSession = await createServerSession(cred.user, options);
      migrateGuestCartToUser(currentSession.uid);
      setCurrentUser(currentSession);
      return currentSession;
    },
    [setCurrentUser]
  );

  const logout = useCallback(async () => {
    if (logoutInFlightRef.current) return;
    logoutInFlightRef.current = true;
    setLoggingOut(true);
    const csrfToken = getCsrfToken();
    let logoutError: Error | null = null;
    try {
      const response = await fetch('/api/v1/auth/session', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': csrfToken },
      });
      if (!response.ok) {
        const data = await readJson(response);
        logoutError = new Error(
          getErrorMessage(data, getHyloMessage('signout', 'error', locale))
        );
      }
    } catch (caught) {
      logoutError = caught instanceof Error ? caught : new Error('Unable to end your secure session.');
    }

    if (logoutError) {
      logoutInFlightRef.current = false;
      setLoggingOut(false);
      setError(logoutError.message);
      throw logoutError;
    }

    try {
      try {
        await signOut(clientAuth);
      } catch (signOutError) {
        console.error('[auth/session] Failed to clear client auth on logout:', signOutError);
        logoutError = new Error('Unable to clear the local sign-in state.');
      }
      clearAllCartStorage();
      clearGuestCartStorage();
      setCurrentUser(null);
      markForceNextLaunch();
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channel.postMessage({ type: 'logout' });
        channel.close();
      }
    } finally {
      logoutInFlightRef.current = false;
      setLoggingOut(false);
    }
  }, [locale, setCurrentUser, markForceNextLaunch]);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        await setPersistence(clientAuth, inMemoryPersistence);
        const existingSession = await fetchCurrentSession();
        if (existingSession) {
          if (clientAuth.currentUser) await signOut(clientAuth);
          if (active) setCurrentUser(existingSession);
        } else {
          const restoredFirebaseUser = await waitForFirebaseAuth();
          if (restoredFirebaseUser) {
            const migratedSession = await createServerSession(restoredFirebaseUser);
            if (active) setCurrentUser(migratedSession);
          }
        }
      } catch (caught) {
        if (clientAuth.currentUser) {
          await signOut(clientAuth).catch((signOutError) => {
            console.error('[auth/session] Failed to clear legacy client auth:', signOutError);
          });
        }
        if (active) {
          const message =
            caught instanceof Error
              ? caught.message
              : 'Unable to initialize your secure session.';
          setError(message);
        }
      } finally {
        if (active) setReady(true);
      }
    };

    void bootstrap();
    return () => {
      active = false;
    };
  }, [setCurrentUser]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === 'logout' || event.data?.type === 'session-expired') {
        setCurrentUser(null);
        void signOut(clientAuth).catch((signOutError) => {
          console.error('[auth/session] Failed to clear client auth in another tab:', signOutError);
        });
        if (isProtectedPath(pathname)) {
          router.replace(
            `${getAuthRedirectBase(locale, pathname)}?next=${encodeURIComponent(getCurrentDestination(pathname))}`
          );
        }
      }
    };
    return () => channel.close();
  }, [locale, pathname, router, setCurrentUser]);

  useEffect(() => {
    const revalidateVisibleSession = async () => {
      if (
        document.visibilityState !== 'visible' ||
        !userRef.current ||
        sessionCheckInFlightRef.current
      ) {
        return;
      }
      sessionCheckInFlightRef.current = true;
      try {
        const currentSession = await fetchCurrentSession();
        if (currentSession) setCurrentUser(currentSession);
        else window.dispatchEvent(new CustomEvent(SESSION_EVENT));
      } catch (sessionError) {
        console.error('[auth/session] Failed to revalidate session:', sessionError);
      } finally {
        sessionCheckInFlightRef.current = false;
      }
    };

    document.addEventListener('visibilitychange', revalidateVisibleSession);
    window.addEventListener('pageshow', revalidateVisibleSession);
    return () => {
      document.removeEventListener('visibilitychange', revalidateVisibleSession);
      window.removeEventListener('pageshow', revalidateVisibleSession);
    };
  }, [setCurrentUser]);

  useEffect(() => {
    const handleExpiredSession = () => {
      if (!userRef.current || redirectingRef.current) return;
      redirectingRef.current = true;
      setCurrentUser(null);
      markForceNextLaunch();
      void signOut(clientAuth).catch((signOutError) => {
        console.error('[auth/session] Failed to clear client auth after expiry:', signOutError);
      });

      const csrfToken = getCsrfToken();
      void fetch('/api/v1/auth/session', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': csrfToken },
      }).catch((logoutError) => {
        console.error('[auth/session] Failed to clear expired session cookie:', logoutError);
      });
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channel.postMessage({ type: 'session-expired' });
        channel.close();
      }

      if (isProtectedPath(pathname)) {
        const destination = `${getAuthRedirectBase(locale, pathname)}?next=${encodeURIComponent(getCurrentDestination(pathname))}`;
        router.replace(destination);
      }
      window.setTimeout(() => {
        redirectingRef.current = false;
      }, 1000);
    };

    window.addEventListener(SESSION_EVENT, handleExpiredSession);
    return () => window.removeEventListener(SESSION_EVENT, handleExpiredSession);
  }, [locale, pathname, router, setCurrentUser, markForceNextLaunch]);

  const clearError = useCallback(() => setError(null), []);
  useEffect(() => {
    setAuthReady(ready);
  }, [ready, setAuthReady]);

  const contextValue = useMemo(
    () => ({
      user,
      ready,
      error,
      completeFirebaseSignIn,
      completeCustomTokenSignIn,
      refreshSession,
      logout,
      clearError,
    }),
    [user, ready, error, completeFirebaseSignIn, completeCustomTokenSignIn, refreshSession, logout, clearError]
  );

  if (!ready && !launchActive) {
    return <HyloFullPageLoader locale={locale} operation="session" />;
  }

  if (loggingOut) {
    return (
      <HyloFullPageLoader
        locale={locale}
        operation="signout"
      />
    );
  }

  return (
    <AuthSessionContext.Provider value={contextValue}>
      {error && (
        <div
          role="alert"
          className="fixed inset-x-0 top-0 z-[100] bg-rose-700 px-4 py-3 text-center text-sm font-semibold text-white"
        >
          <span>{error}</span>
          <button type="button" onClick={clearError} className="ml-3 underline">
            Dismiss
          </button>
        </div>
      )}
      {children}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession(): AuthSessionContextValue {
  const context = useContext(AuthSessionContext);
  if (!context) throw new Error('useAuthSession must be used within AuthSessionProvider.');
  return context;
}
