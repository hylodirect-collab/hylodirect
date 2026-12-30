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
import { usePathname } from 'next/navigation';
import { DEFAULT_VERTICAL_TEMPLATE_MAP } from '@/lib/store/display-templates';
import { DEFAULT_PRICE_COMPARE_MARKETPLACES } from '@/lib/priceCompare/marketplaces';
import {
  GLOBAL_CONFIG_DEFAULTS,
  pickPublicGlobalConfig,
  type PublicGlobalConfig,
} from '@/lib/config/globalConfigSchema';
import type { PriceCompareMarketplaceConfig } from '@/types/priceComparison';
import type {
  LaunchAnimationConfig,
  FulfillmentSettings,
  PhoneOtpProviderType,
  PolicyOverridesConfig,
  VerticalTemplateDefaultsConfig,
} from '@/types/platform';

export interface PublicCityRule {
  id: string;
  name: { en: string; kn: string };
  pincodes: string[];
  systemDeliveryFee: number;
  autoCancelMinutes: number;
  isActive: boolean;
  timezone?: string;
}

export interface PublicRuntimeConfig {
  configVersion: string;
  updatedAt: string;
  currency: string;
  platformFeeInr: number;
  commissionRate?: number;
  gracePeriodDays?: number;
  maxPendingDuesInr?: number;
  minProductsBeforeSubmission: number;
  maxImageSizeMb: number;
  launchAnimation: LaunchAnimationConfig;
  policyOverrides?: PolicyOverridesConfig;
  footerCreditCopy?: string;
  fulfillment: FulfillmentSettings;
  verification?: {
    phoneOtpEnabled: boolean;
    phoneOtpProvider: PhoneOtpProviderType;
  };
  verticalTemplateDefaults?: VerticalTemplateDefaultsConfig;
  priceCompareMarketplaces?: PriceCompareMarketplaceConfig[];
  globalConfig?: PublicGlobalConfig;
  cities: Record<string, PublicCityRule>;
}

const DEFAULT_CONFIG: PublicRuntimeConfig = {
  configVersion: '0',
  updatedAt: '',
  currency: 'INR',
  platformFeeInr: 0,
  commissionRate: 0,
  gracePeriodDays: 3,
  maxPendingDuesInr: 2500,
  minProductsBeforeSubmission: 10,
  maxImageSizeMb: 5,
  launchAnimation: {
    enabled: true,
    mode: 'auto',
    minDurationMs: 1200,
    maxDurationMs: 3200,
  },
  policyOverrides: {},
  footerCreditCopy: 'Crafted with ❤️',
  fulfillment: {
    runnerEnabled: true,
    storeDeliveryEnabled: true,
    selfPickupEnabled: true,
    runnerNote: 'Local delivery partner assigned after the store accepts.',
    defaultPickupPrepMinutes: 15,
    defaultDeliveryFee: 25,
    defaultFreeDeliveryMinCart: 499,
  },
  verification: {
    phoneOtpEnabled: true,
    phoneOtpProvider: 'firebase',
  },
  verticalTemplateDefaults: { ...DEFAULT_VERTICAL_TEMPLATE_MAP },
  priceCompareMarketplaces: DEFAULT_PRICE_COMPARE_MARKETPLACES.map((m) => ({ ...m })),
  globalConfig: pickPublicGlobalConfig(GLOBAL_CONFIG_DEFAULTS),
  cities: {},
};

const EMPTY_CITY_RULE: PublicCityRule = {
  id: '',
  name: { en: '', kn: '' },
  pincodes: [],
  systemDeliveryFee: 25,
  autoCancelMinutes: 20,
  isActive: false,
  timezone: 'Asia/Kolkata',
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
  const pathname = usePathname() || '/';
  const [config, setConfig] = useState<PublicRuntimeConfig>(DEFAULT_CONFIG);
  const configRef = useRef<PublicRuntimeConfig>(DEFAULT_CONFIG);
  const [ready, setReady] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(0);
  const versionRef = useRef<string>('0');
  const inFlightRef = useRef<Promise<PublicRuntimeConfig> | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const portal = /^\/(en|kn)\/admin(\/|$)/.test(pathname)
      ? 'admin'
      : /^\/(en|kn)\/(vendor|seller)(\/|$)/.test(pathname)
        ? 'seller'
        : 'customer';
    root.dataset.portal = portal;
  }, [pathname]);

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
      const res = await fetch('/api/v1/config/public?versionOnly=1');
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

    // 1. Cross-tab instant signal via BroadcastChannel & localStorage event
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

    // 2. Lightweight 300s cached version-check fallback when visible
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkVersionAndRefresh();
      }
    }, 300_000);

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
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
      return config.cities[cityId] || Object.values(config.cities)[0] || EMPTY_CITY_RULE;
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
      getCityRule: (cityId: string) =>
        DEFAULT_CONFIG.cities[cityId] || Object.values(DEFAULT_CONFIG.cities)[0] || EMPTY_CITY_RULE,
    };
  }
  return ctx;
}
