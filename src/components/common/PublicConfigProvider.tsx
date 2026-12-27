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
import {
  CUSTOMER_BG_OVERRIDE_STORAGE_KEY,
  isValidCustomerBgThemeInput,
  isValidSellerBgThemeInput,
  normalizeCustomerBgTheme,
  normalizeSellerBgTheme,
  SELLER_BG_OVERRIDE_STORAGE_KEY,
  type CanonicalCustomerBgTheme,
} from '@/lib/theme/smart-backgrounds';
import { DEFAULT_VERTICAL_TEMPLATE_MAP } from '@/lib/store/display-templates';
import { DEFAULT_PRICE_COMPARE_MARKETPLACES } from '@/lib/priceCompare/marketplaces';
import type { PriceCompareMarketplaceConfig } from '@/types/priceComparison';
import type {
  LaunchAnimationConfig,
  FulfillmentSettings,
  PhoneOtpProviderType,
  PolicyOverridesConfig,
  SellerBgTheme,
  UiAppearanceConfig,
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
  maxPendingDuesInr?: number;
  minProductsBeforeSubmission: number;
  maxImageSizeMb: number;
  launchAnimation: LaunchAnimationConfig;
  uiAppearance: UiAppearanceConfig;
  policyOverrides?: PolicyOverridesConfig;
  footerCreditCopy?: string;
  fulfillment: FulfillmentSettings;
  verification?: {
    phoneOtpEnabled: boolean;
    phoneOtpProvider: PhoneOtpProviderType;
  };
  verticalTemplateDefaults?: VerticalTemplateDefaultsConfig;
  priceCompareMarketplaces?: PriceCompareMarketplaceConfig[];
  cities: Record<string, PublicCityRule>;
}

const DEFAULT_CONFIG: PublicRuntimeConfig = {
  configVersion: '0',
  updatedAt: '',
  currency: 'INR',
  platformFeeInr: 0,
  maxPendingDuesInr: 2500,
  minProductsBeforeSubmission: 10,
  maxImageSizeMb: 5,
  launchAnimation: {
    enabled: true,
    mode: 'auto',
    minDurationMs: 1200,
    maxDurationMs: 3200,
  },
  uiAppearance: {
    glowIntensity: 'low',
    accentToken: 'navy_amber',
    cardElevation: 'soft',
    animatedPendingHighlights: true,
    customerBgTheme: 'shiggaon_ivory',
    sellerBgTheme: 'trust_blue_mist',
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
  cities: {
    shiggaon: {
      id: 'shiggaon',
      name: { en: 'Shiggaon', kn: 'ಶಿಗ್ಗಾಂವ್' },
      pincodes: ['581205'],
      systemDeliveryFee: 25,
      autoCancelMinutes: 20,
      isActive: true,
      timezone: 'Asia/Kolkata',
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
  customerBgOverride: CanonicalCustomerBgTheme | null;
  sellerBgOverride: SellerBgTheme | null;
  setCustomerBgOverride: (preset: CanonicalCustomerBgTheme | null) => void;
  setSellerBgOverride: (preset: SellerBgTheme | null) => void;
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
  const [customerBgOverride, setCustomerBgOverrideState] = useState<CanonicalCustomerBgTheme | null>(null);
  const [sellerBgOverride, setSellerBgOverrideState] = useState<SellerBgTheme | null>(null);
  const versionRef = useRef<string>('0');
  const inFlightRef = useRef<Promise<PublicRuntimeConfig> | null>(null);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedCust = window.localStorage.getItem(CUSTOMER_BG_OVERRIDE_STORAGE_KEY);
        if (savedCust && isValidCustomerBgThemeInput(savedCust)) {
          setCustomerBgOverrideState(normalizeCustomerBgTheme(savedCust));
        }
        const savedSeller = window.localStorage.getItem(SELLER_BG_OVERRIDE_STORAGE_KEY);
        if (savedSeller && isValidSellerBgThemeInput(savedSeller)) {
          setSellerBgOverrideState(normalizeSellerBgTheme(savedSeller));
        }
      } catch {
        // ignore localStorage read errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setCustomerBgOverride = useCallback((preset: CanonicalCustomerBgTheme | null) => {
    setCustomerBgOverrideState(preset);
    if (typeof window === 'undefined') return;
    try {
      if (preset) {
        window.localStorage.setItem(CUSTOMER_BG_OVERRIDE_STORAGE_KEY, preset);
      } else {
        window.localStorage.removeItem(CUSTOMER_BG_OVERRIDE_STORAGE_KEY);
      }
    } catch {
      // ignore localStorage write errors
    }
  }, []);

  const setSellerBgOverride = useCallback((preset: SellerBgTheme | null) => {
    setSellerBgOverrideState(preset);
    if (typeof window === 'undefined') return;
    try {
      if (preset) {
        window.localStorage.setItem(SELLER_BG_OVERRIDE_STORAGE_KEY, preset);
      } else {
        window.localStorage.removeItem(SELLER_BG_OVERRIDE_STORAGE_KEY);
      }
    } catch {
      // ignore localStorage write errors
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const portal = /^\/(en|kn)\/admin(\/|$)/.test(pathname)
      ? 'admin'
      : /^\/(en|kn)\/(vendor|seller)(\/|$)/.test(pathname)
        ? 'seller'
        : 'customer';
    root.dataset.portal = portal;
    root.dataset.bgTheme = normalizeCustomerBgTheme(
      customerBgOverride || config.uiAppearance?.customerBgTheme
    );
    root.dataset.sellerBgTheme = normalizeSellerBgTheme(
      sellerBgOverride || config.uiAppearance?.sellerBgTheme
    );
  }, [
    pathname,
    customerBgOverride,
    sellerBgOverride,
    config.uiAppearance?.customerBgTheme,
    config.uiAppearance?.sellerBgTheme,
  ]);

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
        if (typeof document !== 'undefined' && json.uiAppearance) {
          const ui = json.uiAppearance;
          const root = document.documentElement;
          root.dataset.glowIntensity = ui.glowIntensity || 'low';
          root.dataset.glowAnimated = String(ui.animatedPendingHighlights !== false);
          const elevationMap: Record<string, string> = {
            flat: 'none',
            soft: '0 12px 32px -24px rgb(15 23 42 / 35%)',
            elevated: '0 18px 36px -18px rgb(15 23 42 / 28%)',
          };
          const accentMap: Record<string, { primary: string; secondary: string }> = {
            navy_amber: { primary: '#1e3a8a', secondary: '#f59e0b' },
            emerald_gold: { primary: '#065f46', secondary: '#d97706' },
            indigo_sky: { primary: '#312e81', secondary: '#0284c7' },
            crimson_warm: { primary: '#991b1b', secondary: '#d97706' },
          };
          const chosenAccent = accentMap[ui.accentToken] || accentMap.navy_amber;
          root.style.setProperty('--hd-shadow-card', elevationMap[ui.cardElevation] || elevationMap.soft);
          root.style.setProperty('--hd-navy', chosenAccent.primary);
          root.style.setProperty('--hd-saffron', chosenAccent.secondary);
        }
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
        customerBgOverride,
        sellerBgOverride,
        setCustomerBgOverride,
        setSellerBgOverride,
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
      customerBgOverride: null,
      sellerBgOverride: null,
      setCustomerBgOverride: () => {},
      setSellerBgOverride: () => {},
      refreshConfig: async () => DEFAULT_CONFIG,
      getCityRule: (cityId: string) => DEFAULT_CONFIG.cities[cityId] || DEFAULT_CONFIG.cities.shiggaon,
    };
  }
  return ctx;
}
