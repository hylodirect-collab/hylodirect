'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { clientDb } from '@/lib/firebase/client';
import type { LaunchAnimationConfig } from '@/types/platform';

export interface PublicCityRule {
  id: string;
  name: { en: string; kn: string };
  pincodes: string[];
  systemDeliveryFee: number;
  autoCancelMinutes: number;
  isActive: boolean;
}

export interface PublicRuntimeConfig {
  configVersion: string;
  updatedAt: string;
  currency: string;
  platformFeeInr: number;
  minProductsBeforeSubmission: number;
  maxImageSizeMb: number;
  launchAnimation: LaunchAnimationConfig;
  cities: Record<string, PublicCityRule>;
}

const DEFAULT_CONFIG: PublicRuntimeConfig = {
  configVersion: '0',
  updatedAt: '',
  currency: 'INR',
  platformFeeInr: 0,
  minProductsBeforeSubmission: 10,
  maxImageSizeMb: 5,
  launchAnimation: {
    enabled: true,
    mode: 'auto',
    minDurationMs: 1200,
    maxDurationMs: 3200,
  },
  cities: {
    shiggaon: {
      id: 'shiggaon',
      name: { en: 'Shiggaon', kn: 'ಶಿಗ್ಗಾಂವ್' },
      pincodes: ['581205'],
      systemDeliveryFee: 25,
      autoCancelMinutes: 25,
      isActive: true,
    },
  },
};

const CONFIG_CHANNEL_NAME = 'hylo_public_config_sync';
const CONFIG_STORAGE_KEY = 'hylodirect:public_config_version';
export const LAUNCH_CONFIG_SNAPSHOT_KEY = 'hylodirect:launch_config_snapshot';

export function broadcastPublicConfigChange(reason = 'admin_update'): void {
  const version = `${Date.now()}`;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, version);
  } catch {
    // ignore storage errors
  }
  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CONFIG_CHANNEL_NAME);
      ch.postMessage({ type: 'config.updated', version, reason });
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
  window.dispatchEvent(new CustomEvent('hylo:config-updated', { detail: { version, reason } }));
}

interface PublicConfigContextValue {
  config: PublicRuntimeConfig;
  ready: boolean;
  lastSyncedAt: number;
  refreshConfig: () => Promise<PublicRuntimeConfig>;
  getCityRule: (cityId: string) => PublicCityRule;
}

const PublicConfigContext = createContext<PublicConfigContextValue | null>(null);

export function PublicConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicRuntimeConfig>(DEFAULT_CONFIG);
  const configRef = useRef<PublicRuntimeConfig>(DEFAULT_CONFIG);
  const [ready, setReady] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(0);
  const versionRef = useRef<string>('0');
  const inFlightRef = useRef<Promise<PublicRuntimeConfig> | null>(null);

  const fetchFullConfig = useCallback(async (): Promise<PublicRuntimeConfig> => {
    if (inFlightRef.current) return inFlightRef.current;

    const task = (async () => {
      try {
        const res = await fetch(`/api/v1/config/public?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return configRef.current;
        const json = (await res.json()) as PublicRuntimeConfig;
        const prevVer = versionRef.current;
        versionRef.current = json.configVersion || prevVer;
        configRef.current = json;
        setConfig(json);
        setReady(true);
        setLastSyncedAt(Date.now());
        if (typeof window !== 'undefined' && json.launchAnimation) {
          try {
            window.localStorage.setItem(LAUNCH_CONFIG_SNAPSHOT_KEY, JSON.stringify(json.launchAnimation));
          } catch {
            // ignore storage errors
          }
        }

        if (prevVer !== '0' && prevVer !== json.configVersion && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('hylo:config-updated', {
              detail: { version: json.configVersion, config: json },
            })
          );
        }
        return json;
      } catch {
        setReady(true);
        return configRef.current;
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = task;
    return task;
  }, []);

  const checkVersionAndRefresh = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/config/public?versionOnly=1', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { configVersion?: string };
      if (data.configVersion && data.configVersion !== versionRef.current) {
        await fetchFullConfig();
      }
    } catch {
      // silent retry on next poll or focus
    }
  }, [fetchFullConfig]);

  useEffect(() => {
    void fetchFullConfig();

    // 1. Live Firestore listener on public `cities` rules -> instant cross-session propagation
    let firstSnapshot = true;
    const unsubscribeCities = onSnapshot(
      collection(clientDb, 'cities'),
      (snap) => {
        const nextCities: Record<string, PublicCityRule> = {};
        snap.forEach((doc) => {
          const data = doc.data();
          nextCities[doc.id] = {
            id: doc.id,
            name: (data.name as { en: string; kn: string }) || { en: doc.id, kn: doc.id },
            pincodes: Array.isArray(data.pincodes) ? data.pincodes : [],
            systemDeliveryFee: Math.max(0, Number(data.systemDeliveryFee ?? 25)),
            autoCancelMinutes: Math.min(60, Math.max(5, Number(data.autoCancelMinutes ?? 25))),
            isActive: data.isActive !== false,
          };
        });
        if (Object.keys(nextCities).length > 0) {
          setConfig((prev) => {
            const next = {
              ...prev,
              cities: nextCities,
              updatedAt: new Date().toISOString(),
            };
            configRef.current = next;
            return next;
          });
          setLastSyncedAt(Date.now());
          if (!firstSnapshot && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('hylo:config-updated', { detail: { reason: 'firestore_cities' } }));
          }
          firstSnapshot = false;
        }
      },
      () => {
        // Ignore snapshot errors; HTTP polling fallback handles updates cleanly
      }
    );

    // 2. Cross-tab instant signal via BroadcastChannel & localStorage event
    let channel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      channel = new BroadcastChannel(CONFIG_CHANNEL_NAME);
      channel.onmessage = () => {
        void fetchFullConfig();
      };
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === CONFIG_STORAGE_KEY) {
        void fetchFullConfig();
      }
    };
    const onFocusOrOnline = () => {
      void checkVersionAndRefresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkVersionAndRefresh();
      }
    };

    // 3. Lightweight 60s version-check fallback (tiny ~60-byte payload) when visible
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkVersionAndRefresh();
      }
    }, 60_000);

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      unsubscribeCities();
      channel?.close();
      window.clearInterval(pollId);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchFullConfig, checkVersionAndRefresh]);

  const getCityRule = useCallback(
    (cityId: string): PublicCityRule => {
      return config.cities[cityId] || config.cities.shiggaon || DEFAULT_CONFIG.cities.shiggaon;
    },
    [config.cities]
  );

  return (
    <PublicConfigContext.Provider
      value={{
        config,
        ready,
        lastSyncedAt,
        refreshConfig: fetchFullConfig,
        getCityRule,
      }}
    >
      {children}
    </PublicConfigContext.Provider>
  );
}

export function usePublicConfig(): PublicConfigContextValue {
  const ctx = useContext(PublicConfigContext);
  if (!ctx) {
    return {
      config: DEFAULT_CONFIG,
      ready: false,
      lastSyncedAt: 0,
      refreshConfig: async () => DEFAULT_CONFIG,
      getCityRule: (cityId: string) => DEFAULT_CONFIG.cities[cityId] || DEFAULT_CONFIG.cities.shiggaon,
    };
  }
  return ctx;
}
