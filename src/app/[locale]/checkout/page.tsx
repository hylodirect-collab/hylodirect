'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Truck,
  ShoppingBag,
  Minus,
  Plus,
  Clock,
  MapPin,
  Pencil,
  ShieldCheck,
  Store,
  Trash2,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { StoreProfile } from '@/types/catalog';
import { LocalCartItem, LocalCartState } from '@/types/inventory';
import { FulfillmentMode, OrderPaymentMethod, type DeliveryLocation } from '@/types/order';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { formatCleanPackSize, formatReviewUnitLabel } from '@/lib/orders/order-queue';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import {
  validateCheckoutState,
  type CheckoutBlocker,
  type LiveItemStockEntry,
} from '@/lib/orders/checkout-validation';
import { computeDeliveryPricing } from '@/lib/orders/pricing';
import { CheckoutBlockerBanner } from '@/components/customer/CheckoutBlockerBanner';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';

const DeliveryMapPickerModal = dynamic(
  () =>
    import('@/components/customer/DeliveryMapPickerModal').then(
      (mod) => mod.DeliveryMapPickerModal
    ),
  { ssr: false }
);
import type { SavedAddress } from '@/types/customer';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { HyloActionLoader } from '@/components/common/HyloLoaders';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import type { FulfillmentSettings } from '@/types/platform';
import {
  StickyBottomBar,
  StickyButton,
  StickyContainer,
  StickySidebar,
  StickySummary,
} from '@/components/common/StickyActionSystem';
import { CouponApplyBox } from '@/components/offers/CouponApplyBox';
import type { CouponValidationResult } from '@/lib/offers/coupon-engine';
import { readCart, writeCart } from '@/lib/cart/storage';
import { getHyloMessage } from '@/lib/messages/catalog';
import { HyloAsset } from '@/components/common/HyloBrandAssets';
import { HyloCheckoutSkeleton } from '@/components/common/HyloSkeletons';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { MobileOtpWidget, type OtpVerifiedPayload } from '@/components/vendor/MobileOtpWidget';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';
import {
  countOrderItems,
  estimateOrderEta,
  extractValidCoords,
} from '@/lib/logistics/eta';

interface CachedCheckoutAddress {
  address?: string;
  phone?: string;
  pincode?: string;
  deliveryLocation?: DeliveryLocation | null;
}

interface ReverseGeocodeResult {
  address: string;
  pincode?: string;
  landmark?: string;
}

function isFulfillmentModeEnabled(
  mode: FulfillmentMode,
  store: StoreProfile | null,
  settings: FulfillmentSettings
): boolean {
  if (mode === 'SYSTEM_DELIVERY') return settings.runnerEnabled && store?.systemDeliveryEnabled !== false;
  if (mode === 'STORE_DELIVERY') return settings.storeDeliveryEnabled && Boolean(store?.hasOwnDelivery);
  return settings.selfPickupEnabled && store?.selfPickupEnabled !== false;
}

function getTodayPickupHours(store: StoreProfile, locale: 'en' | 'kn'): string {
  const dayKeyByShortName: Record<string, keyof NonNullable<StoreProfile['schedule']>['days']> = {
    mon: 'mon',
    tue: 'tue',
    wed: 'wed',
    thu: 'thu',
    fri: 'fri',
    sat: 'sat',
    sun: 'sun',
  };
  const shortDay = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date()).toLowerCase();
  const dayKey = dayKeyByShortName[shortDay];
  const day = store.schedule?.enabled && dayKey ? store.schedule.days[dayKey] : null;
  if (day) {
    return day.enabled
      ? `${day.open}–${day.close} IST`
      : locale === 'kn'
        ? 'ಇಂದು ಮುಚ್ಚಿದೆ'
        : 'Closed today';
  }
  return store.place?.openingHours || (locale === 'kn' ? 'ಅಂಗಡಿಯ ಸಮಯ' : 'Store hours');
}

async function reverseGeocodeDeliveryLocation(
  location: DeliveryLocation
): Promise<ReverseGeocodeResult | null> {
  const cacheKey = `hylodirect:reverse-geocode:${location.lat.toFixed(5)},${location.lng.toFixed(5)}`;
  try {
    const cached = window.localStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as ReverseGeocodeResult;
      if (typeof parsed.address === 'string' && parsed.address) return parsed;
    }
  } catch {
    // Continue with the on-demand lookup when browser storage is unavailable.
  }

  try {
    const lastRequestKey = 'hylodirect:reverse-geocode:last-request';
    let lastRequestAt = 0;
    try {
      lastRequestAt = Number(window.localStorage.getItem(lastRequestKey) || 0);
    } catch {
      lastRequestAt = 0;
    }
    const waitMs = Math.max(0, 1100 - (Date.now() - lastRequestAt));
    if (waitMs > 0) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, waitMs));
    }
    try {
      window.localStorage.setItem(lastRequestKey, String(Date.now()));
    } catch {
      // Continue without a cross-request throttle if storage is unavailable.
    }
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(location.lat));
    url.searchParams.set('lon', String(location.lng));
    url.searchParams.set('zoom', '18');
    const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    const result = (await response.json()) as {
      address?: Record<string, string>;
    };
    const parts = [
      result.address?.house_number,
      result.address?.road,
      result.address?.neighbourhood,
      result.address?.suburb,
      result.address?.town || result.address?.village || result.address?.city,
    ].filter((part): part is string => Boolean(part?.trim()));
    if (parts.length === 0) return null;
    const mapped: ReverseGeocodeResult = {
      address: Array.from(new Set(parts)).join(', '),
      ...(result.address?.postcode ? { pincode: result.address.postcode } : {}),
      ...(result.address?.neighbourhood || result.address?.suburb
        ? { landmark: result.address.neighbourhood || result.address.suburb }
        : {}),
    };
    try {
      window.localStorage.setItem(cacheKey, JSON.stringify(mapped));
    } catch {
      // The address is still usable even if the cache cannot be written.
    }
    return mapped;
  } catch {
    return null;
  }
}

export default function CheckoutPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const tPay = useTranslations('ordersPayment');
  const router = useRouter();
  const { user, ready: authReady, completeFirebaseSignIn, refreshSession } = useAuthSession();

  const [cart, setCart] = useState<LocalCartState | null>(null);
  const [store, setStore] = useState<StoreProfile | null>(null);
  const { config: publicConfig, ready: configReady, getCityRule, refreshConfig } = usePublicConfig();
  const activeCityId = store?.cityId || cart?.cityId || '';
  const liveCityRule = getCityRule(activeCityId);
  const fulfillmentSettings = publicConfig.fulfillment;
  const systemDeliveryFee = liveCityRule.systemDeliveryFee;
  const autoCancelMinutes = liveCityRule.autoCancelMinutes;
  const platformFeeInr = Math.max(0, Number(publicConfig.platformFeeInr ?? 0));
  const [configSyncNotice, setConfigSyncNotice] = useState<string | null>(null);
  const prevFeeSnapshotRef = useRef<string | null>(null);

  const [mode, setMode] = useState<FulfillmentMode>('SELF_PICKUP');
  const [activeStep, setActiveStep] = useState<2 | 3>(2);
  // Verified account phone (used strictly for auth/account check — never overwritten by delivery contact)
  const [phone, setPhone] = useState('');
  // Separate editable delivery contact phone (persisted solely on address/order doc)
  const [deliveryContactPhone, setDeliveryContactPhone] = useState('');
  const [editingVerifiedPhone, setEditingVerifiedPhone] = useState(false);
  const verifiedUserPhone = normalizeIndianMobile(user?.phone || '');
  const isPhoneVerified = Boolean(user?.phoneVerified && isValidIndianMobile(verifiedUserPhone));

  useEffect(() => {
    if (!isPhoneVerified || editingVerifiedPhone) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setPhone(verifiedUserPhone);
      setDeliveryContactPhone((prev) => prev || verifiedUserPhone);
    });
    return () => {
      active = false;
    };
  }, [isPhoneVerified, verifiedUserPhone, editingVerifiedPhone]);
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [locationPromptVisible, setLocationPromptVisible] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [recipientNameOverride, setRecipientNameOverride] = useState<string | null>(null);
  const [addressLabel, setAddressLabel] = useState('Home');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [baseSavedAddress, setBaseSavedAddress] = useState<SavedAddress | null>(null);
  const [saveNewAddress, setSaveNewAddress] = useState(false);
  const [saveEditedRecipientAsNew, setSaveEditedRecipientAsNew] = useState(true);
  const [addressMessage, setAddressMessage] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponStatusNotice, setCouponStatusNotice] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [referralRules, setReferralRules] = useState({
    isActive: true,
    minOrderInr: 149,
    maxPerOrderInr: 50,
    maxPercent: 20,
  });
  const [applyReferralCredit, setApplyReferralCredit] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('UPI');
  const [liveStockMap, setLiveStockMap] = useState<Record<string, LiveItemStockEntry>>({});
  const [removedNotice, setRemovedNotice] = useState<{
    item: LocalCartItem;
    snapshotCart: LocalCartState;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressSummaryExpanded, setAddressSummaryExpanded] = useState(true);
  const [showRecipientOverride, setShowRecipientOverride] = useState(false);
  const [landmark, setLandmark] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const recipientName =
    recipientNameOverride ?? user?.displayName ?? user?.email?.split('@')[0] ?? '';

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const cached = window.localStorage.getItem(`hylodirect:last-checkout-address:${user?.uid || 'guest'}`);
        if (!cached) return;
        const saved = JSON.parse(cached) as CachedCheckoutAddress;
        if (saved.phone) setPhone((previous) => previous || saved.phone || '');
        if (saved.address) setAddress((previous) => previous || saved.address || '');
        if (saved.pincode) setPincode((previous) => previous || saved.pincode || previous);
        if (saved.deliveryLocation) {
          setDeliveryLocation((previous) => previous || saved.deliveryLocation || null);
        }
      } catch {
        setAddressMessage(isKn ? 'ಉಳಿಸಿದ ಸ್ಥಳದ ವಿವರಗಳನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not read the saved location details.');
      }
    });
    return () => {
      active = false;
    };
  }, [isKn, user?.uid]);

  useEffect(() => {
    let active = true;
    const refreshGrantedLocation = () => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!active) return;
          setDeliveryLocation((previous) => previous || {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        () => {
          if (active) setLocationPromptVisible(true);
        },
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 60_000 }
      );
    };

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      queueMicrotask(() => {
        if (active) setLocationPromptVisible(true);
      });
      return () => {
        active = false;
      };
    }
    if (!navigator.permissions?.query) {
      queueMicrotask(() => {
        if (active) setLocationPromptVisible(true);
      });
      return () => {
        active = false;
      };
    }

    let permissionStatus: PermissionStatus | null = null;
    void navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (!active) return;
        permissionStatus = status;
        if (status.state === 'granted') refreshGrantedLocation();
        else setLocationPromptVisible(true);
        status.onchange = () => {
          if (!active) return;
          if (status.state === 'granted') refreshGrantedLocation();
          else setLocationPromptVisible(true);
        };
      })
      .catch(() => {
        if (active) setLocationPromptVisible(true);
      });

    return () => {
      active = false;
      if (permissionStatus) permissionStatus.onchange = null;
    };
  }, []);

  const requestCheckoutLocation = () => {
    if (!navigator.geolocation) {
      setAddressMessage(isKn ? 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಸ್ಥಳ ಲಭ್ಯವಿಲ್ಲ.' : 'Location is unavailable in this browser.');
      return;
    }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const location = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setDeliveryLocation(location);
        setLocationPromptVisible(false);
        setSelectedAddressId('');
        const mappedAddress = await reverseGeocodeDeliveryLocation(location);
        if (mappedAddress) {
          setAddress(mappedAddress.address);
          if (mappedAddress.pincode && /^\d{6}$/.test(mappedAddress.pincode)) {
            setPincode(mappedAddress.pincode);
          }
          setAddressMessage(
            isKn
              ? 'ಸ್ಥಳದಿಂದ ವಿಳಾಸ ತುಂಬಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ.'
              : 'Address filled from your location. Please review it before ordering.'
          );
        } else {
          setAddressMessage(
            isKn
              ? 'ಸ್ಥಳ ಪಿನ್ ಉಳಿಸಲಾಗಿದೆ; ವಿಳಾಸವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.'
              : 'Location pin saved; enter the address manually if needed.'
          );
        }
        setLocationBusy(false);
      },
      () => {
        setLocationBusy(false);
        setAddressMessage(
          isKn
            ? 'ಸ್ಥಳ ಅನುಮತಿ ಸಿಗಲಿಲ್ಲ. ವಿಳಾಸವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ ಅಥವಾ ನಕ್ಷೆಯಲ್ಲಿ ಪಿನ್ ಮಾಡಿ.'
            : 'Location permission was not granted. Enter the address manually or pin it on the map.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 }
    );
  };

  const fillAddressFromPin = async () => {
    if (!deliveryLocation) return;
    setLocationBusy(true);
    const mappedAddress = await reverseGeocodeDeliveryLocation(deliveryLocation);
    if (mappedAddress) {
      setAddress(mappedAddress.address);
      if (mappedAddress.pincode && /^\d{6}$/.test(mappedAddress.pincode)) {
        setPincode(mappedAddress.pincode);
      }
      setSelectedAddressId('');
      setAddressMessage(
        isKn
          ? 'ಪಿನ್‌ನಿಂದ ವಿಳಾಸ ತುಂಬಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಪರಿಶೀಲಿಸಿ.'
          : 'Address filled from the pin. Please review it before ordering.'
      );
    } else {
      setAddressMessage(
        isKn
          ? 'ಈ ಪಿನ್‌ಗೆ ವಿಳಾಸ ಸಿಗಲಿಲ್ಲ. ವಿಳಾಸವನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.'
          : 'No address was found for this pin. Enter the address manually.'
      );
    }
    setLocationBusy(false);
  };

  useEffect(() => {
    if (!authReady) return;
    if (!user) return;

    let active = true;
    const loadCustomerDetails = async () => {
      try {
        const [profileResponse, addressResponse] = await Promise.all([
          apiFetch('/api/v1/customer/profile'),
          apiFetch('/api/v1/customer/addresses'),
        ]);
        const [profileResult, addressResult] = await Promise.all([
          profileResponse.json() as Promise<{
            profile?: {
              phone?: string;
              pincode?: string;
              defaultAddress?: string;
              walletBalance?: number;
              referralRules?: {
                isActive?: boolean;
                minOrderInr?: number;
                maxPerOrderInr?: number;
                maxPercent?: number;
              };
            };
            error?: string;
          }>,
          addressResponse.json() as Promise<{ addresses?: SavedAddress[]; error?: string }>,
        ]);
        if (!profileResponse.ok) throw new Error(profileResult.error || 'Could not load profile details.');
        if (!addressResponse.ok) throw new Error(addressResult.error || 'Could not load saved addresses.');

        if (!active) return;
        if (typeof profileResult.profile?.walletBalance === 'number') {
          setWalletBalance(Math.max(0, Math.floor(profileResult.profile.walletBalance)));
        }
        if (profileResult.profile?.referralRules) {
          const rules = profileResult.profile.referralRules;
          setReferralRules({
            isActive: rules.isActive !== false,
            minOrderInr: Math.max(149, Math.floor(Number(rules.minOrderInr ?? 149))),
            maxPerOrderInr: Math.max(0, Math.floor(Number(rules.maxPerOrderInr ?? 50))),
            maxPercent: Number(rules.maxPercent ?? 20),
          });
        }
        if (profileResult.profile?.phone) {
          setPhone((previous) => previous || profileResult.profile!.phone!);
          setDeliveryContactPhone((previous) => previous || profileResult.profile!.phone!);
        }
        if (profileResult.profile?.pincode) setPincode(profileResult.profile.pincode);
        if (profileResult.profile?.defaultAddress) setAddress((previous) => previous || profileResult.profile!.defaultAddress!);
        const addresses = addressResult.addresses || [];
        setSavedAddresses(addresses);
        const defaultAddress = addresses.find((item) => item.isDefault);
        if (defaultAddress) {
          setSelectedAddressId(defaultAddress.id);
          setBaseSavedAddress(defaultAddress);
          setRecipientNameOverride(defaultAddress.recipientName);
          if (defaultAddress.phone) {
            setDeliveryContactPhone(defaultAddress.phone);
          }
          setAddress(defaultAddress.line1);
          setLandmark(defaultAddress.landmark || '');
          setDeliveryLocation(defaultAddress.deliveryLocation || null);
          setPincode(defaultAddress.pincode);
          setAddressLabel(defaultAddress.label);
        }
      } catch (loadError) {
        if (active) {
          setAddressMessage(
            loadError instanceof Error
              ? loadError.message
              : isKn
                ? 'ಉಳಿಸಿದ ವಿಳಾಸಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.'
                : 'Could not load saved addresses.'
          );
        }
      }
    };
    void loadCustomerDetails();
    return () => {
      active = false;
    };
  }, [authReady, isKn, user]);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const loadCartAndStore = async () => {
      try {
        const parsed = readCart(user?.uid);
        if (!parsed) {
          if (active) setCheckoutLoading(false);
          return;
        }
        if (active) {
          setCart(parsed);
          try {
            const carried = window.sessionStorage.getItem(
              `hylodirect:checkout-coupon:${parsed.storeId}`
            );
            if (carried) {
              const parsedCoupon = JSON.parse(carried) as CouponValidationResult;
              if (parsedCoupon?.valid && parsedCoupon.code) {
                setAppliedCoupon(parsedCoupon);
              }
            }
          } catch {
            // ignore sessionStorage errors
          }
        }

        const res = await fetch(
          `/api/v1/stores/${encodeURIComponent(parsed.storeId)}?metaOnly=1`
        );
        if (res.ok) {
          const data = (await res.json()) as { store?: StoreProfile | null };
          if (active && data.store) {
            setStore(data.store);
            setPincode((prev) => prev || data.store?.pincodes?.[0] || '');
            setMode(data.store.hasOwnDelivery ? 'STORE_DELIVERY' : 'SELF_PICKUP');
          }
        }
      } catch {
        // ignore parse error
      } finally {
        if (active) setCheckoutLoading(false);
      }
    };
    void loadCartAndStore();
    return () => {
      active = false;
    };
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!configReady || !store || isFulfillmentModeEnabled(mode, store, fulfillmentSettings)) return;
    let active = true;
    const fallback = (['STORE_DELIVERY', 'SYSTEM_DELIVERY', 'SELF_PICKUP'] as FulfillmentMode[]).find(
      (candidate) => isFulfillmentModeEnabled(candidate, store, fulfillmentSettings)
    );
    queueMicrotask(() => {
      if (!active) return;
      if (fallback) {
        setMode(fallback);
        setError(null);
      } else {
        setError(
          isKn
            ? 'ಈ ಅಂಗಡಿಗೆ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿರುವ ವಿತರಣಾ ವಿಧಾನವಿಲ್ಲ. ಅಂಗಡಿ ಅಥವಾ ಬೆಂಬಲವನ್ನು ಸಂಪರ್ಕಿಸಿ.'
            : 'This store has no fulfillment option currently enabled. Contact the store or support.'
        );
      }
    });
    return () => {
      active = false;
    };
  }, [configReady, fulfillmentSettings, isKn, mode, store]);

  useEffect(() => {
    if (!configReady || checkoutLoading) return;
    const key = `${systemDeliveryFee}|${autoCancelMinutes}|${platformFeeInr}`;
    if (prevFeeSnapshotRef.current !== null && prevFeeSnapshotRef.current !== key) {
      queueMicrotask(() => {
        setConfigSyncNotice(
          isKn
            ? `ಡೆಲಿವರಿ ಶುಲ್ಕ / ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ನಿಯಮಗಳು ನವೀಕರಿಸಲಾಗಿದೆ (ಡೆಲಿವರಿ ${formatInr(systemDeliveryFee)}, ರದ್ದು ಅವಧಿ ${autoCancelMinutes} ನಿಮಿಷ). ಒಟ್ಟು ಮೊತ್ತ ತಕ್ಷಣ ನವೀಕರಿಸಲಾಗಿದೆ.`
            : `Updated rates applied live (Runner Delivery: ${formatInr(systemDeliveryFee)}, Auto-cancel: ${autoCancelMinutes}m). Your summary has been refreshed.`
        );
      });
    }
    prevFeeSnapshotRef.current = key;
  }, [configReady, checkoutLoading, systemDeliveryFee, autoCancelMinutes, platformFeeInr, isKn]);

  const nonComboItemIdsKey = cart
    ? cart.items
        .filter((i) => !i.isCombo && i.storeItemId)
        .map((i) => i.storeItemId)
        .join(',')
    : '';

  useEffect(() => {
    let active = true;
    if (!nonComboItemIdsKey) {
      queueMicrotask(() => {
        if (active) setLiveStockMap({});
      });
      return () => {
        active = false;
      };
    }
    const itemIds = nonComboItemIdsKey.split(',').filter(Boolean).slice(0, 25);
    fetch('/api/v1/catalog/items/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemIds }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: Array<{ id: string; isAvailable?: boolean; stockQty?: number }> } | null) => {
        if (!active || !data?.items) return;
        const foundIds = new Set<string>();
        const next: Record<string, LiveItemStockEntry> = {};
        for (const row of data.items) {
          foundIds.add(row.id);
          next[row.id] = {
            isAvailable: row.isAvailable !== false,
            ...(typeof row.stockQty === 'number' ? { stockQty: row.stockQty } : {}),
          };
        }
        for (const id of itemIds) {
          if (!foundIds.has(id)) {
            next[id] = { isAvailable: false, stockQty: 0 };
          }
        }
        setLiveStockMap(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [nonComboItemIdsKey]);

  const activeCouponCode = appliedCoupon?.valid ? appliedCoupon.code : undefined;
  const cartSubtotalForCoupon = cart
    ? cart.items.reduce((sum, item) => sum + item.sellingPrice * item.qty, 0)
    : 0;
  let couponDeliveryFee = 0;
  if (store && mode === 'STORE_DELIVERY') {
    const baseDeliveryFee = Number(store.deliveryFee ?? fulfillmentSettings.defaultDeliveryFee ?? 0);
    const freeAbove = Number(
      store.freeDeliveryMinCart ?? fulfillmentSettings.defaultFreeDeliveryMinCart ?? 0
    );
    couponDeliveryFee =
      freeAbove > 0 && cartSubtotalForCoupon >= freeAbove ? 0 : baseDeliveryFee;
  } else if (mode === 'SYSTEM_DELIVERY') {
    couponDeliveryFee = systemDeliveryFee;
  }
  const cartItemsFingerprint = cart
    ? cart.items.map((i) => `${i.storeItemId}:${i.qty}`).join(',')
    : '';

  useEffect(() => {
    // Wait until store metadata loads so we don't validate a free-delivery coupon
    // against the temporary default SELF_PICKUP (₹0) delivery fee.
    if (!store || !activeCouponCode || !cart || cart.items.length === 0) return;

    const controller = new AbortController();
    const revalidate = async () => {
      try {
        const csrfToken = document.cookie
          .split('; ')
          .find((cookie) => cookie.startsWith('hylo_csrf='))
          ?.slice('hylo_csrf='.length);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (csrfToken) headers['x-csrf-token'] = decodeURIComponent(csrfToken);

        const res = await fetch('/api/v1/offers/validate-coupon', {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          signal: controller.signal,
          body: JSON.stringify({
            code: activeCouponCode,
            subtotal: cartSubtotalForCoupon,
            deliveryFee: couponDeliveryFee,
            pincode,
            locale,
            items: cart.items.map((item) => ({
              storeItemId: item.storeItemId,
              masterItemId: item.masterItemId,
              name: item.name.en,
              qty: item.qty,
              sellingPrice: item.sellingPrice,
              isCombo: Boolean(item.isCombo),
            })),
          }),
        });
        const data = (await res.json()) as CouponValidationResult;
        if (controller.signal.aborted) return;
        if (res.ok && data.valid) {
          setAppliedCoupon(data);
          setCouponStatusNotice(null);
        } else {
          setAppliedCoupon(null);
          setCouponStatusNotice(
            data.reason ||
              (isKn
                ? 'ಕಾರ್ಟ್ ಬದಲಾದ ಕಾರಣ ಕೂಪನ್ ತೆಗೆಯಲಾಗಿದೆ.'
                : 'Coupon removed because your cart no longer meets the offer conditions.')
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    };
    void revalidate();

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, activeCouponCode, cartSubtotalForCoupon, couponDeliveryFee, pincode, locale, cartItemsFingerprint]);

  if (checkoutLoading) {
    return <HyloCheckoutSkeleton />;
  }

  const handleUndoRemove = () => {
    if (!removedNotice) return;
    const base = cart && cart.storeId === removedNotice.snapshotCart.storeId
      ? cart
      : removedNotice.snapshotCart;
    const exists = base.items.some((i) => i.storeItemId === removedNotice.item.storeItemId);
    const restoredItems = exists
      ? base.items
      : [...base.items, removedNotice.item];
    const restoredCart: LocalCartState = {
      ...base,
      items: restoredItems,
      updatedAt: new Date().toISOString(),
    };
    setCart(restoredCart);
    try {
      writeCart(user?.uid, restoredCart);
    } catch {
      setError(isKn ? 'ಬುಟ್ಟಿಯನ್ನು ಮರುಸ್ಥಾಪಿಸಲಾಗಲಿಲ್ಲ.' : 'Could not restore item to your cart.');
    }
    setRemovedNotice(null);
  };

  if (!cart || cart.items.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-950 p-6 text-center">
        {removedNotice && (
          <div className="flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-left text-xs font-semibold text-emerald-900 dark:text-emerald-200 shadow-sm">
            <span>{isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿಯಿಂದ ವಸ್ತುವನ್ನು ತೆಗೆಯಲಾಗಿದೆ.' : 'Item removed from your cart.'}</span>
            <button
              type="button"
              onClick={handleUndoRemove}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <RotateCcw className="h-3 w-3" />
              {isKn ? 'ರದ್ದುಮಾಡಿ' : 'Undo'}
            </button>
          </div>
        )}
        <HyloAsset kind="empty-cart" alt={isKn ? 'ಖಾಲಿ ಬುಟ್ಟಿ' : 'Empty cart'} className="h-44 w-56" />
        <p className="text-base font-bold text-brand dark:text-info">
          {getHyloMessage('cart', 'empty', locale)}
        </p>
        <Link
          href={`/${locale}`}
          className="rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-brand dark:text-info"
        >
          {isKn ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Browse Stores'}
        </Link>
      </div>
    );
  }

  const activeStoreName = sanitizeCustomerDisplayLabel(
    (isKn ? cart.storeName.kn : cart.storeName.en) || cart.storeName.en,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );

  const subtotal = cart.items.reduce((sum, item) => sum + item.sellingPrice * item.qty, 0);
  const totalCount = cart.items.reduce((sum, item) => sum + item.qty, 0);
  const totalCartSavings = cart.items.reduce(
    (sum, item) => sum + Math.max(0, (item.mrp || item.sellingPrice) - item.sellingPrice) * item.qty,
    0
  );
  const activeCityLabel =
    (isKn ? liveCityRule.name?.kn : liveCityRule.name?.en) || liveCityRule.name?.en || liveCityRule.id || '';
  const step2Ready =
    isPhoneVerified &&
    !editingVerifiedPhone &&
    isValidIndianMobile(phone.trim()) &&
    phone.trim() === verifiedUserPhone &&
    (mode === 'SELF_PICKUP' ||
      (address.trim().length >= 3 && /^\d{6}$/.test(pincode.trim())));
  const effectiveDeliveryContact = normalizeIndianMobile(
    deliveryContactPhone.trim() || phone.trim() || verifiedUserPhone
  );
  const fullDeliveryAddress = [address.trim(), landmark.trim()].filter(Boolean).join(', ');

  const isWaiverCoupon = Boolean(
    appliedCoupon?.valid &&
      (appliedCoupon.waivesDelivery || appliedCoupon.discountType === 'free_delivery')
  );
  const rawCouponItemDiscount =
    appliedCoupon?.valid && !isWaiverCoupon
      ? Math.max(0, Number(appliedCoupon.itemDiscountAmount ?? appliedCoupon.discountAmount ?? 0))
      : 0;
  const checkoutDeliveryPricing = computeDeliveryPricing({
    itemsSellingSubtotal: subtotal,
    couponItemDiscount: rawCouponItemDiscount,
    freeDeliveryWaiverCoupon: isWaiverCoupon,
    couponDeliveryWaiverAmount: isWaiverCoupon
      ? Number(appliedCoupon?.deliveryDiscountAmount ?? store?.deliveryFee ?? systemDeliveryFee)
      : 0,
    fulfillmentMode: mode,
    hasStoreOwnDelivery: Boolean(store?.hasOwnDelivery),
    storeDeliveryFee: Number(store?.deliveryFee ?? fulfillmentSettings.defaultDeliveryFee ?? 0),
    freeDeliveryThreshold: Number(
      store?.freeDeliveryMinCart ?? fulfillmentSettings.defaultFreeDeliveryMinCart ?? 0
    ),
    systemDeliveryFee,
  });
  const computedDeliveryFee = checkoutDeliveryPricing.baseDeliveryFee;
  const deliveryDiscountAmount = checkoutDeliveryPricing.deliveryDiscountAmount;
  const effectiveDeliveryFee = checkoutDeliveryPricing.effectiveDeliveryFee;
  const discountAmount = checkoutDeliveryPricing.couponItemDiscount;
  const totalCouponSavings = discountAmount + deliveryDiscountAmount;
  const preReferralPayable = Math.max(
    0,
    checkoutDeliveryPricing.postCouponSubtotal + effectiveDeliveryFee + platformFeeInr
  );
  const maxRedeemableReferral =
    referralRules.isActive && subtotal >= referralRules.minOrderInr
      ? Math.max(
          0,
          Math.min(
            walletBalance,
            referralRules.maxPerOrderInr,
            Math.floor(subtotal * (referralRules.maxPercent / 100)),
            preReferralPayable
          )
        )
      : 0;
  const referralCreditUsed = applyReferralCredit ? maxRedeemableReferral : 0;
  const effectivePaymentMethod: OrderPaymentMethod =
    mode === 'SELF_PICKUP' && store?.allowCashOnPickup === true && paymentMethod === 'CASH'
      ? 'CASH'
      : 'UPI';
  const totalOrderSavings = totalCartSavings + totalCouponSavings + referralCreditUsed;
  const grandTotal = Math.max(0, preReferralPayable - referralCreditUsed);

  const freeDeliveryGap =
    store &&
    mode === 'STORE_DELIVERY' &&
    fulfillmentSettings.storeDeliveryEnabled &&
    store.hasOwnDelivery
      ? checkoutDeliveryPricing.freeDeliveryGap
      : 0;

  const storeAvailability = store ? evaluateStoreAvailability(store, locale as 'en' | 'kn') : null;
  const isStoreClosed = Boolean(storeAvailability && !storeAvailability.isOpen);
  const isPreviewCheckout =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('preview') === '1';

  const checkoutValidation = validateCheckoutState({
    locale,
    store,
    items: cart.items,
    subtotal,
    liveStockByItemId: liveStockMap,
    appliedCoupon,
    couponError: appliedCoupon && !appliedCoupon.valid ? appliedCoupon.reason || couponStatusNotice : null,
    checkStep2: true,
    fulfillmentSettings,
    mode,
    recipientName,
    address,
    pincode,
    deliveryContactPhone,
    isPhoneVerified: Boolean(user && isPhoneVerified && !editingVerifiedPhone && phone.trim() === verifiedUserPhone),
    isPreviewMode: isPreviewCheckout,
  });
  const canAdvanceToReview = checkoutValidation.canAdvanceFromStep2;
  const canSubmitOrder = checkoutValidation.canSubmitOrder;

  const handleBlockerRecovery = (action: NonNullable<CheckoutBlocker['recovery']>) => {
    setError(null);
    if (action === 'SWITCH_PICKUP') {
      setMode('SELF_PICKUP');
    } else if (action === 'ADJUST_CART') {
      router.push(`/${locale}/cart`);
    } else if (action === 'CLEAR_COUPON') {
      setAppliedCoupon(null);
      setCouponStatusNotice(null);
      try {
        window.sessionStorage.removeItem(`hylodirect:checkout-coupon:${cart.storeId}`);
      } catch {
        // ignore
      }
    } else if (action === 'EDIT_ADDRESS') {
      setActiveStep(2);
      window.setTimeout(
        () =>
          document
            .getElementById('step-address')
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        60
      );
    } else if (action === 'VERIFY_PHONE') {
      setActiveStep(2);
      window.setTimeout(
        () =>
          document
            .getElementById('checkout-phone-verify')
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        60
      );
    }
  };

  const handlePlaceOrder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isPreviewCheckout || (store && !store.isApproved)) {
      setError(
        isKn
          ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಮೋಡ್ — ಅನುಮೋದನೆಯ ಮೊದಲು ಆರ್ಡರ್ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ.'
          : 'Preview mode — ordering is disabled for unapproved draft stores.'
      );
      return;
    }
    if (activeStep !== 3) {
      // Never place an order from Step 2 (prevents accidental Enter submit or button transition race)
      handleContinueToReview();
      return;
    }
    setError(null);

    // Hard-stop check across all Step 1 & Step 2 blockers before hitting the API
    if (!checkoutValidation.canSubmitOrder && checkoutValidation.firstBlocker) {
      const blocker = checkoutValidation.firstBlocker;
      setError(blocker.message);
      if (blocker.step === 2 && blocker.recovery === 'VERIFY_PHONE') {
        handleBlockerRecovery('VERIFY_PHONE');
      } else if (blocker.step === 2 && (blocker.recovery === 'EDIT_ADDRESS' || blocker.recovery === 'SWITCH_PICKUP')) {
        setActiveStep(2);
      }
      return;
    }

    if (isStoreClosed && storeAvailability) {
      setError(
        isKn
          ? `ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ (${storeAvailability.nextEventLabel}).`
          : `This store is currently closed (${storeAvailability.nextEventLabel}). Please return when open.`
      );
      return;
    }

    if (submittingRef.current) return;

    if (!user || !isPhoneVerified || editingVerifiedPhone || phone.trim() !== verifiedUserPhone) {
      setError(
        isKn
          ? 'ಆರ್ಡರ್ ಕಳುಹಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮೊಬೈಲ್ ನಂಬರ್ ಅನ್ನು OTP ಮೂಲಕ ಪರಿಶೀಲಿಸಿ.'
          : 'Please verify your mobile number via OTP below before placing your order.'
      );
      document
        .getElementById('checkout-phone-verify')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const currentConfig = await refreshConfig();
      if (!store || !isFulfillmentModeEnabled(mode, store, currentConfig.fulfillment)) {
        setError(
          isKn
            ? 'ಆಯ್ಕೆ ಮಾಡಿದ ವಿತರಣಾ ವಿಧಾನ ಈಗ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಂದು ವಿಧಾನ ಆಯ್ಕೆಮಾಡಿ.'
            : 'The selected fulfillment mode is no longer available. Choose another option.'
        );
        return;
      }
      const fingerprint = JSON.stringify({
        storeId: cart.storeId,
        items: cart.items.map((item) => [item.storeItemId, item.qty]),
        fulfillmentMode: mode,
        customerPhone: phone,
        deliveryContactPhone: effectiveDeliveryContact || null,
        deliveryAddress: fullDeliveryAddress,
        pincode,
        couponCode: appliedCoupon?.valid ? appliedCoupon.code : null,
        referralCreditUsed,
        paymentMethod: effectivePaymentMethod,
      });
      if (idempotencyKeyRef.current?.fingerprint !== fingerprint) {
        idempotencyKeyRef.current = { fingerprint, key: crypto.randomUUID() };
      }
      const idempotencyKey = idempotencyKeyRef.current.key;
      const res = await apiFetch('/api/v1/orders/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          storeId: cart.storeId,
          fulfillmentMode: mode,
          customerPhone: phone,
          ...(effectiveDeliveryContact && isValidIndianMobile(effectiveDeliveryContact)
            ? { deliveryContactPhone: effectiveDeliveryContact }
            : {}),
          ...(mode !== 'SELF_PICKUP' ? { deliveryAddress: fullDeliveryAddress } : {}),
          ...(mode !== 'SELF_PICKUP' && deliveryLocation ? { deliveryLocation } : {}),
          ...(mode !== 'SELF_PICKUP' ? { pincode } : {}),
          couponCode: appliedCoupon?.valid ? appliedCoupon.code : undefined,
          couponOfferId: appliedCoupon?.valid ? appliedCoupon.offerId : undefined,
          discountAmount,
          referralCreditUsed,
          paymentMethod: effectivePaymentMethod,
          items: cart.items.map((i) => ({
            storeItemId: i.storeItemId,
            qty: i.qty,
            ...(i.isCombo ? { isCombo: true } : {}),
            ...(i.bundleId ? { bundleId: i.bundleId } : {}),
          })),
        }),
      });

      const data = (await res.json()) as { error?: string; orderId?: string };
      if (!res.ok) {
        setError(data.error || (isKn ? 'ಆರ್ಡರ್ ವಿಫಲವಾಗಿದೆ.' : 'Could not place order.'));
        return;
      }
      if (!data.orderId) {
        throw new Error(isKn ? 'ಆರ್ಡರ್ ಐಡಿ ಲಭ್ಯವಿಲ್ಲ.' : 'Order confirmation was not returned.');
      }

      if (mode !== 'SELF_PICKUP') {
        try {
          window.localStorage.setItem(
            `hylodirect:last-checkout-address:${user.uid}`,
            JSON.stringify({ address, phone, pincode, deliveryLocation } satisfies CachedCheckoutAddress)
          );
        } catch {
          setAddressMessage(
            isKn
              ? 'ಆರ್ಡರ್ ಯಶಸ್ವಿಯಾಗಿದೆ; ವಿಳಾಸವನ್ನು ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗಲಿಲ್ಲ.'
              : 'Order placed, but this device could not save the last-used address.'
          );
        }
      }

      const normalizedRecipient = recipientName.trim();
      const basePhone = baseSavedAddress ? normalizeIndianMobile(baseSavedAddress.phone) : '';
      const editedPhone = normalizeIndianMobile(effectiveDeliveryContact);
      const isRecipientOrPhoneEdited = Boolean(
        baseSavedAddress &&
          address.trim().toLowerCase() === (baseSavedAddress.line1 || '').trim().toLowerCase() &&
          (normalizedRecipient.toLowerCase() !== (baseSavedAddress.recipientName || '').trim().toLowerCase() ||
            editedPhone !== basePhone)
      );
      const shouldCloneEditedAddress = Boolean(
        isRecipientOrPhoneEdited &&
          saveEditedRecipientAsNew &&
          !selectedAddressId &&
          mode !== 'SELF_PICKUP' &&
          store &&
          savedAddresses.length < 10 &&
          isValidIndianMobile(effectiveDeliveryContact) &&
          normalizedRecipient.length >= 1
      );
      const shouldSaveManualNewAddress = Boolean(
        saveNewAddress &&
          !selectedAddressId &&
          !isRecipientOrPhoneEdited &&
          mode !== 'SELF_PICKUP' &&
          store &&
          isValidIndianMobile(effectiveDeliveryContact) &&
          address.trim().length >= 3 &&
          /^\d{6}$/.test(pincode.trim())
      );

      if (shouldCloneEditedAddress || shouldSaveManualNewAddress) {
        const targetLine1 = shouldCloneEditedAddress
          ? (baseSavedAddress!.line1 || address).trim()
          : address.trim();
        const targetLandmark = shouldCloneEditedAddress
          ? (baseSavedAddress!.landmark || landmark).trim()
          : landmark.trim();
        const targetPincode = shouldCloneEditedAddress
          ? (baseSavedAddress!.pincode || pincode).trim()
          : pincode.trim();
        const targetCityId = shouldCloneEditedAddress
          ? baseSavedAddress!.cityId || store!.cityId
          : store!.cityId;
        const targetLocation = shouldCloneEditedAddress
          ? baseSavedAddress!.deliveryLocation || deliveryLocation
          : deliveryLocation;

        const normStr = (v: string | undefined | null) =>
          String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const duplicateExists = savedAddresses.some(
          (item) =>
            normStr(item.line1) === normStr(targetLine1) &&
            normStr(item.pincode) === normStr(targetPincode) &&
            normalizeIndianMobile(item.phone) === editedPhone &&
            normStr(item.recipientName) === normStr(normalizedRecipient)
        );

        if (!duplicateExists && targetLine1.length >= 3 && /^\d{6}$/.test(targetPincode)) {
          const firstName = normalizedRecipient.split(/\s+/)[0] || 'Recipient';
          const streetShort = targetLine1.split(',')[0].trim().slice(0, 20);
          const smartLabel = shouldCloneEditedAddress
            ? `${firstName} · ${streetShort}`.slice(0, 40)
            : addressLabel.trim() || 'Home';
          try {
            await apiFetch('/api/v1/customer/addresses', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                label: smartLabel,
                recipientName: normalizedRecipient || 'Customer',
                phone: effectiveDeliveryContact,
                line1: targetLine1,
                landmark: targetLandmark,
                ...(targetLocation ? { deliveryLocation: targetLocation } : {}),
                pincode: targetPincode,
                cityId: targetCityId,
                isDefault: savedAddresses.length === 0,
              }),
            });
          } catch {
            // Order succeeded; ignore optional address save failure.
          }
        }
      }

      try {
        window.sessionStorage.removeItem(`hylodirect:checkout-coupon:${cart.storeId}`);
      } catch {
        // ignore
      }
      writeCart(user?.uid, null);
      idempotencyKeyRef.current = null;
      router.push(`/${locale}/orders?placed=1&orderId=${encodeURIComponent(data.orderId)}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Order failed.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSelectAddress = (addressId: string) => {
    setSelectedAddressId(addressId);
    if (!addressId) return;
    setSaveNewAddress(false);
    setSaveEditedRecipientAsNew(true);
    const saved = savedAddresses.find((item) => item.id === addressId);
    if (!saved) return;
    setBaseSavedAddress(saved);
    setRecipientNameOverride(saved.recipientName);
    if (saved.phone) {
      setDeliveryContactPhone(saved.phone);
    }
    setAddress(saved.line1);
    setLandmark(saved.landmark || '');
    setPincode(saved.pincode);
    setAddressLabel(saved.label);
    setDeliveryLocation(saved.deliveryLocation || null);
    setAddressMessage(null);
  };

  const handleContinueToReview = () => {
    setError(null);
    if (checkoutValidation.step1Blockers.length > 0) {
      setError(checkoutValidation.step1Blockers[0].message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!user || !isPhoneVerified || editingVerifiedPhone) {
      setError(
        isKn
          ? 'ಮುಂದುವರಿಯುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮೊಬೈಲ್ ನಂಬರ್ ಅನ್ನು OTP ಮೂಲಕ ಪರಿಶೀಲಿಸಿ.'
          : 'Please verify your account mobile number via OTP to continue.'
      );
      document
        .getElementById('checkout-phone-verify')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const step2Blocker = checkoutValidation.step2Blockers[0];
    if (step2Blocker) {
      setError(step2Blocker.message);
      return;
    }
    if (mode !== 'SELF_PICKUP') {
      if (!recipientName.trim()) {
        setError(isKn ? 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರನ್ನು ನಮೂದಿಸಿ.' : 'Please enter the recipient name.');
        return;
      }
      if (!/^\d{6}$/.test(pincode.trim())) {
        setError(isKn ? 'ಮಾನ್ಯ 6-ಅಂಕಿಯ ಪಿನ್‌ಕೋಡ್ ನಮೂದಿಸಿ.' : 'Please enter a valid 6-digit pincode.');
        return;
      }
      if (address.trim().length < 3) {
        setError(isKn ? 'ಮನೆ / ಬೀದಿ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.' : 'Please enter your house or street address.');
        return;
      }
    }
    if (
      deliveryContactPhone.trim() &&
      !isValidIndianMobile(normalizeIndianMobile(deliveryContactPhone))
    ) {
      setError(
        isKn
          ? 'ಮಾನ್ಯ 10-ಅಂಕಿಯ ಡೆಲಿವರಿ ಸಂಪರ್ಕ ನಂಬರ್ ನಮೂದಿಸಿ.'
          : 'Please enter a valid 10-digit delivery contact number.'
      );
      return;
    }
    setActiveStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateCartQuantity = (storeItemId: string, delta: number) => {
    if (!cart) return;
    const items = cart.items
      .map((item) =>
        item.storeItemId === storeItemId
          ? { ...item, qty: item.qty + delta }
          : item
      )
      .filter((item) => item.qty > 0);
    const nextCart = items.length ? { ...cart, items, updatedAt: new Date().toISOString() } : null;
    setCart(nextCart);
    try {
      writeCart(user?.uid, nextCart);
    } catch {
      setError(isKn ? 'ಬುಟ್ಟಿಯನ್ನು ಉಳಿಸಲಾಗಲಿಲ್ಲ.' : 'Could not save your cart.');
    }
  };

  const handleRemoveCartItem = (storeItemId: string) => {
    if (!cart) return;
    const removedItem = cart.items.find((item) => item.storeItemId === storeItemId);
    if (!removedItem) return;
    const remaining = cart.items.filter((item) => item.storeItemId !== storeItemId);
    const nextCart = remaining.length
      ? { ...cart, items: remaining, updatedAt: new Date().toISOString() }
      : null;
    setRemovedNotice({ item: removedItem, snapshotCart: cart });
    setCart(nextCart);
    try {
      writeCart(user?.uid, nextCart);
    } catch {
      setCart(cart);
      setRemovedNotice(null);
      setError(isKn ? 'ವಸ್ತುವನ್ನು ತೆಗೆಯಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.' : 'Could not remove item right now. Please try again.');
    }
  };

  return (
    <StickyContainer hasBottomBar className="min-h-screen w-full max-w-full overflow-x-hidden bg-canvas dark:bg-slate-950 pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      {/* Subpage Header: ← Back | Checkout | EN | ಕನ್ನಡ */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <SmartBackButton
            fallbackHref={`/${locale}/store/${cart.storeId}`}
            label={isKn ? 'ಹಿಂದಕ್ಕೆ' : 'Back'}
          />
          <span className="truncate text-sm font-bold text-slate-950 dark:text-slate-50">
            {isKn ? 'ಚೆಕ್‌ಔಟ್' : 'Checkout'}
          </span>
        </div>
      </header>

      {/* 3-Step Horizontal Stepper (1. Cart & Coupons → 2. Delivery & Address → 3. Review & Confirm) */}
      <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 sm:px-6">
        <div className="mx-auto max-w-md">
          <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-1.5">
            <Link href={`/${locale}/cart`} className="flex flex-col items-center gap-0.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white">
                <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap text-xs font-bold text-brand dark:text-info">
                {isKn ? '1. ಬುಟ್ಟಿ & ಕೂಪನ್' : '1. Cart & Coupons'}
              </span>
            </Link>
            <div className="h-0.5 rounded-full bg-gradient-to-r from-brand to-accent" />
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="flex flex-col items-center gap-0.5"
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                  activeStep >= 3
                    ? 'bg-brand text-white'
                    : 'border-2 border-accent bg-amber-50 dark:bg-amber-950/40 text-brand dark:text-info'
                }`}
              >
                {activeStep >= 3 ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : '2'}
              </span>
              <span className={`whitespace-nowrap text-xs ${activeStep === 2 ? 'font-bold text-brand dark:text-info' : 'font-bold text-brand dark:text-info'}`}>
                {isKn ? '2. ಡೆಲಿವರಿ' : '2. Delivery'}
              </span>
            </button>
            <div className={`h-0.5 rounded-full ${activeStep >= 3 ? 'bg-accent' : 'bg-slate-200 dark:bg-slate-700'}`} />
            <button
              type="button"
              disabled={!canAdvanceToReview}
              onClick={() => {
                if (canAdvanceToReview) setActiveStep(3);
                else handleContinueToReview();
              }}
              className={`flex flex-col items-center gap-0.5 ${!canAdvanceToReview ? 'cursor-not-allowed opacity-70' : ''}`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                  activeStep >= 3
                    ? 'border-2 border-accent bg-amber-50 dark:bg-amber-950/40 text-brand dark:text-info'
                    : 'border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-400'
                }`}
              >
                3
              </span>
              <span className={`whitespace-nowrap text-xs ${activeStep >= 3 ? 'font-bold text-brand dark:text-info' : 'font-semibold text-slate-400'}`}>
                {isKn ? '3. ದೃಢೀಕರಣ' : '3. Review'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto box-border w-full max-w-5xl overflow-x-hidden px-4 py-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:p-6 lg:pb-10">
        {/* Shared Graceful Hard-Stop Blockers (shown at top on Step 2; inside Bill Summary on Step 3 to avoid duplication) */}
        {activeStep === 2 && checkoutValidation.step1Blockers.length > 0 && (
          <div className="mb-3 space-y-2">
            {checkoutValidation.step1Blockers.map((blocker) => (
              <CheckoutBlockerBanner
                key={blocker.code}
                blocker={blocker}
                locale={locale}
                storeId={cart.storeId}
                onAction={handleBlockerRecovery}
              />
            ))}
          </div>
        )}
        {activeStep === 2 &&
          checkoutValidation.step1Blockers.length === 0 &&
          checkoutValidation.step2Blockers
            .filter((b) => b.code === 'DELIVERY_AREA_NOT_SERVED' || b.code === 'DELIVERY_CONTACT_INVALID')
            .map((blocker) => (
              <CheckoutBlockerBanner
                key={blocker.code}
                blocker={blocker}
                locale={locale}
                storeId={cart.storeId}
                onAction={handleBlockerRecovery}
                className="mb-3"
              />
            ))}

        {/* Compact Checkout Header (Step 2 & Step 3) */}
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <h1 className="text-lg font-bold text-brand dark:text-info">
            {activeStep === 3
              ? isKn
                ? 'ಪರಿಶೀಲಿಸಿ & ದೃಢೀಕರಿಸಿ'
                : 'Review & Confirm'
              : isKn
                ? 'ಡೆಲಿವರಿ & ವಿಳಾಸ'
                : 'Delivery & Address'}
          </h1>
          <span className="shrink-0 text-xs font-bold text-slate-500 dark:text-slate-400">
            {isKn ? `ಹಂತ ${activeStep} / 3` : `Step ${activeStep} of 3`}
          </span>
        </div>

        <div className="grid w-full min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 w-full max-w-full space-y-5">

        {/* Single Delivery-Fee / Coupon Status Notice (never contradictory) */}
        {freeDeliveryGap > 0 && effectiveDeliveryFee > 0 ? (
          <div className="rounded-xl border border-success/30 bg-success-surface p-3 text-xs font-semibold text-success">
            {isKn ? (
              <>
                ಇನ್ನೂ <strong>{formatInr(freeDeliveryGap)}</strong> ಸಾಮಾನು ಸೇರಿಸಿದರೆ{' '}
                <strong>ಉಚಿತ ಮನೆ ಡೆಲಿವರಿ</strong> ಸಿಗುತ್ತದೆ!
              </>
            ) : (
              <>
                Add items worth <strong>{formatInr(freeDeliveryGap)}</strong> more to unlock{' '}
                <strong>FREE store delivery</strong>!
              </>
            )}
          </div>
        ) : couponStatusNotice &&
          !(effectiveDeliveryFee > 0 && /already free|ಈಗಾಗಲೇ ಉಚಿತ/i.test(couponStatusNotice)) ? (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            {couponStatusNotice}
          </div>
        ) : null}

        <form id="checkout-order-form" noValidate onSubmit={handlePlaceOrder} className="space-y-2.5">
          {/* Step 2: Compact Fulfillment Toggle + Single Location Card + Contact & Address (Soft Ice-Blue Container) */}
          <div className={activeStep === 2 ? 'space-y-2.5 rounded-2xl border border-blue-200/70 dark:border-blue-800/60 bg-info-surface dark:bg-blue-950/45 p-2.5 sm:rounded-3xl sm:p-3.5' : 'hidden'}>
          <div id="step-fulfillment" className="scroll-mt-24 space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="grid grid-cols-2 gap-2">
              {store?.hasOwnDelivery && fulfillmentSettings.storeDeliveryEnabled && (
                <label
                  className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2.5 transition ${
                    mode === 'STORE_DELIVERY'
                      ? 'border-brand dark:border-blue-400 bg-info-surface dark:bg-blue-500/10'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <input
                      type="radio"
                      name="mode"
                      checked={mode === 'STORE_DELIVERY'}
                      onChange={() => setMode('STORE_DELIVERY')}
                      className="h-3.5 w-3.5 shrink-0 accent-brand"
                    />
                    <Truck className="h-3.5 w-3.5 shrink-0 text-brand dark:text-info" />
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                      {isKn ? 'ಡೆಲಿವರಿ' : 'Delivery'}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {computedDeliveryFee === 0
                      ? isKn ? 'ಉಚಿತ' : 'FREE'
                      : formatInr(computedDeliveryFee)}
                  </span>
                </label>
              )}

              {fulfillmentSettings.selfPickupEnabled && store?.selfPickupEnabled !== false && (
              <label
                className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2.5 transition ${
                  mode === 'SELF_PICKUP'
                    ? 'border-success bg-success-surface'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'SELF_PICKUP'}
                    onChange={() => setMode('SELF_PICKUP')}
                    className="h-3.5 w-3.5 shrink-0 accent-success"
                  />
                  <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-success" />
                  <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ಪಿಕಪ್' : 'Pickup'}
                  </span>
                </div>
                <span className="shrink-0 text-xs font-bold text-success">
                  {isKn ? 'ಉಚಿತ' : 'FREE'}
                </span>
              </label>
              )}

              {fulfillmentSettings.runnerEnabled && store?.systemDeliveryEnabled !== false && (
              <label
                className={`col-span-2 flex cursor-pointer items-center justify-between rounded-xl border px-2.5 py-2 transition ${
                  mode === 'SYSTEM_DELIVERY'
                    ? 'border-accent bg-accent-surface'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'SYSTEM_DELIVERY'}
                    onChange={() => setMode('SYSTEM_DELIVERY')}
                    className="h-3.5 w-3.5 shrink-0 accent-accent"
                  />
                  <Truck className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಡೆಲಿವರಿ' : 'HyloDirect Delivery'}
                  </span>
                </div>
                <span className="whitespace-nowrap text-xs font-bold tabular-nums text-brand dark:text-info">
                  {formatInr(systemDeliveryFee)}
                </span>
              </label>
              )}
              {store && (
                !isFulfillmentModeEnabled('STORE_DELIVERY', store, fulfillmentSettings) &&
                !isFulfillmentModeEnabled('SYSTEM_DELIVERY', store, fulfillmentSettings) &&
                !isFulfillmentModeEnabled('SELF_PICKUP', store, fulfillmentSettings)
              ) && (
                <p role="status" className="col-span-2 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs font-semibold text-amber-950 dark:text-amber-200">
                  {isKn
                    ? 'ಈ ಅಂಗಡಿಗೆ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿರುವ ಪೂರೈಕೆ ವಿಧಾನವಿಲ್ಲ.'
                    : 'This store currently has no enabled fulfillment mode.'}
                </p>
              )}
            </div>
          </div>

          {mode === 'SELF_PICKUP' && store && (() => {
            const pickupEta = estimateOrderEta({
              fulfillmentType: 'SELF_PICKUP',
              storeCoords: extractValidCoords(store.place?.location),
              addressCoords: extractValidCoords(deliveryLocation),
              prepMinutes: store.pickupPrepMinutes,
              itemCount: countOrderItems(cart?.items),
              defaultPickupMins: fulfillmentSettings.defaultPickupPrepMinutes,
            });
            return (
              <section className="space-y-1.5 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 p-3 text-xs" aria-label={isKn ? 'ಪಿಕಪ್ ವಿವರಗಳು' : 'Pickup details'}>
                <p className="font-bold text-emerald-950 dark:text-emerald-200">
                  {activeStoreName} · ~{pickupEta.etaMinMinutes}–{pickupEta.etaMaxMinutes}m ({getTodayPickupHours(store, locale)})
                  {pickupEta.etaSource === 'COORDS' && typeof pickupEta.distanceKm === 'number'
                    ? ` · ~${pickupEta.distanceKm.toFixed(1)} km`
                    : ''}
                </p>
                <p className="text-emerald-900/90 dark:text-emerald-100/90">
                  {[store.place?.addressLine, store.place?.landmark].filter(Boolean).join(', ') || (isKn ? 'ಅಂಗಡಿ ಕೌಂಟರ್‌ನಲ್ಲಿ OTP ತೋರಿಸಿ ಪಡೆಯಿರಿ.' : 'Show 4-digit OTP at the store counter.')}
                </p>
              </section>
            );
          })()}
          {mode !== 'SELF_PICKUP' && store && (() => {
            const deliveryEta = estimateOrderEta({
              fulfillmentType: mode,
              storeCoords: extractValidCoords(store.place?.location),
              addressCoords: extractValidCoords(deliveryLocation),
              prepMinutes: store.pickupPrepMinutes,
              itemCount: countOrderItems(cart?.items),
              defaultPickupMins: fulfillmentSettings.defaultPickupPrepMinutes,
            });
            return (
              <section className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/80 dark:bg-sky-950/40 px-3 py-2 text-xs text-sky-950 dark:text-sky-100" aria-label={isKn ? 'ಅಂದಾಜು ವಿತರಣಾ ಸಮಯ' : 'Estimated delivery time'}>
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-sky-700 dark:text-sky-300" aria-hidden="true" />
                  {isKn
                    ? `ಅಂದಾಜು ವಿತರಣೆ ~${deliveryEta.etaMinMinutes}–${deliveryEta.etaMaxMinutes} ನಿಮಿಷ`
                    : `Est. delivery ~${deliveryEta.etaMinMinutes}–${deliveryEta.etaMaxMinutes} mins`}
                </span>
                {deliveryEta.etaSource === 'COORDS' && typeof deliveryEta.distanceKm === 'number' ? (
                  <span className="rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-sky-200 dark:bg-slate-900/70 dark:text-slate-200 dark:ring-sky-800/70">
                    {isKn ? `~${deliveryEta.distanceKm.toFixed(1)} ಕಿ.ಮೀ` : `~${deliveryEta.distanceKm.toFixed(1)} km away`}
                  </span>
                ) : null}
              </section>
            );
          })()}

          {/* Step 2: ONLY TWO Clear Address Options (Select Existing w/ Edit icon OR + Add New Address modal) */}
          <div id="step-address" className="scroll-mt-24 space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4">
            {mode !== 'SELF_PICKUP' && (
              <div className="space-y-2">
                {user && savedAddresses.length > 0 && (
                  <BrandedSelectField
                    value={selectedAddressId}
                    onChange={(id) => {
                      if (!id) {
                        setEditingAddressId(null);
                        setMapModalOpen(true);
                        return;
                      }
                      handleSelectAddress(id);
                    }}
                    title={isKn ? 'ಉಳಿಸಿದ ವಿಳಾಸ ಆಯ್ಕೆಮಾಡಿ' : 'Select Existing Address'}
                    aria-label={isKn ? 'ಉಳಿಸಿದ ವಿಳಾಸ ಆಯ್ಕೆಮಾಡಿ' : 'Select Existing Address'}
                    options={savedAddresses.map((saved) => ({
                      value: saved.id,
                      label: `${saved.label}: ${saved.line1} • ${saved.pincode}`,
                      searchText: `${saved.line1} ${saved.pincode}`,
                    }))}
                    searchable={savedAddresses.length > 4}
                    className="hd-field h-11 w-full px-3 text-xs font-bold"
                  />
                )}

                <button
                  type="button"
                  onClick={() => {
                    setEditingAddressId(null);
                    setMapModalOpen(true);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-blue-50/60 dark:bg-blue-950/40 px-3 text-xs font-bold text-brand dark:text-info transition hover:bg-blue-50 dark:hover:bg-blue-900/45"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{isKn ? 'ಹೊಸ ವಿಳಾಸ ಸೇರಿಸಿ' : 'Add New Address'}</span>
                </button>

                {address.trim().length >= 3 && (
                  <div className="overflow-hidden rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60">
                    <div className="flex items-center justify-between gap-2 px-3 py-2">
                      <button
                        type="button"
                        aria-expanded={addressSummaryExpanded}
                        onClick={() => setAddressSummaryExpanded((prev) => !prev)}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-bold text-slate-900 dark:text-slate-100"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                        <span className="truncate">
                          {isKn ? 'ಡೆಲಿವರಿ ವಿಳಾಸ ವಿವರಗಳು' : 'Delivery Address Details'}
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={isKn ? 'ವಿಳಾಸ ಸಂಪಾದಿಸಿ' : 'Edit delivery address'}
                          onClick={() => {
                            setEditingAddressId(selectedAddressId || null);
                            setMapModalOpen(true);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-brand dark:text-info hover:bg-blue-50 dark:hover:bg-blue-900/45"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-expanded={addressSummaryExpanded}
                          onClick={() => setAddressSummaryExpanded((prev) => !prev)}
                          className="inline-flex h-7 items-center gap-0.5 rounded-lg px-1.5 text-xs font-bold text-brand dark:text-info hover:bg-slate-200/60"
                        >
                          <span>{addressSummaryExpanded ? (isKn ? 'ಮುಚ್ಚಿ' : 'Hide') : isKn ? 'ನೋಡಿ' : 'View'}</span>
                          {addressSummaryExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    {addressSummaryExpanded && (
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-200/75 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs">
                        <div className="col-span-2">
                          <dt className="font-semibold text-slate-500 dark:text-slate-400">
                            {isKn ? 'ಮನೆ / ಬೀದಿ' : 'House / Street'}
                          </dt>
                          <dd className="font-bold text-slate-900 dark:text-slate-100">{address}</dd>
                        </div>
                        {landmark.trim() && (
                          <div>
                            <dt className="font-semibold text-slate-500 dark:text-slate-400">
                              {isKn ? 'ಹತ್ತಿರದ ಗುರುತು' : 'Landmark'}
                            </dt>
                            <dd className="font-bold text-slate-900 dark:text-slate-100">{landmark}</dd>
                          </div>
                        )}
                        <div>
                          <dt className="font-semibold text-slate-500 dark:text-slate-400">
                            {isKn ? 'ಪ್ರದೇಶ & ಪಿನ್‌ಕೋಡ್' : 'Area & Pincode'}
                          </dt>
                          <dd className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {activeCityLabel} · {pincode}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-slate-500 dark:text-slate-400">
                            {isKn ? 'ಸ್ವೀಕರಿಸುವವರು' : 'Recipient'}
                          </dt>
                          <dd className="truncate font-bold text-slate-900 dark:text-slate-100">
                            {recipientName || (isKn ? 'ಗ್ರಾಹಕ' : 'Customer')}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-semibold text-slate-500 dark:text-slate-400">
                            {isKn ? 'ಸಂಪರ್ಕ ನಂಬರ್' : 'Contact Number'}
                          </dt>
                          <dd className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {effectiveDeliveryContact ? `+91 ${effectiveDeliveryContact}` : '—'}
                          </dd>
                        </div>
                      </dl>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Recipient + Editable Delivery Contact Number (tucked behind toggle when Address Details card is already shown) */}
            {mode !== 'SELF_PICKUP' && address.trim().length >= 3 && !showRecipientOverride ? (
              <button
                type="button"
                onClick={() => setShowRecipientOverride(true)}
                className="inline-flex items-center gap-1 text-xs font-bold text-brand dark:text-info hover:underline"
              >
                <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  {isKn
                    ? 'ಈ ಆರ್ಡರ್‌ಗೆ ಸ್ವೀಕರಿಸುವವರು / ಫೋನ್ ಬದಲಿಸಿ'
                    : 'Change recipient / phone for this order'}
                </span>
              </button>
            ) : (
            <div className="space-y-2">
              {mode !== 'SELF_PICKUP' && address.trim().length >= 3 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {isKn ? 'ಸ್ವೀಕರಿಸುವವರು & ಸಂಪರ್ಕ' : 'Order Recipient & Contact'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowRecipientOverride(false)}
                    className="text-xs font-bold text-brand dark:text-info hover:underline"
                  >
                    {isKn ? 'ಮುಚ್ಚಿ' : 'Hide'}
                  </button>
                </div>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {mode !== 'SELF_PICKUP' && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                    {isKn ? 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು *' : 'Recipient name *'}
                  </label>
                  <input
                    required
                    value={recipientName}
                    onChange={(e) => {
                      setRecipientNameOverride(e.target.value);
                      setSelectedAddressId('');
                    }}
                    maxLength={80}
                    className="hd-field h-10 w-full px-3 text-xs font-semibold"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                  {mode === 'SELF_PICKUP'
                    ? isKn ? 'ಪಿಕಪ್ ಸಂಪರ್ಕ ನಂಬರ್' : 'Pickup Contact Number'
                    : isKn ? 'ಡೆಲಿವರಿ ಸಂಪರ್ಕ ನಂಬರ್' : 'Delivery Contact Number'}
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-bold text-slate-500 dark:text-slate-400">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={deliveryContactPhone}
                    onChange={(e) => {
                      setDeliveryContactPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                      setSelectedAddressId('');
                    }}
                    placeholder={verifiedUserPhone || '9845012345'}
                    className="hd-field h-10 w-full pl-11 pr-3 text-xs font-bold tabular-nums"
                  />
                </div>
                <p className="mt-0.5 text-xs font-medium text-ink-secondary">
                  {mode !== 'SELF_PICKUP' &&
                  baseSavedAddress &&
                  address.trim().toLowerCase() === (baseSavedAddress.line1 || '').trim().toLowerCase() &&
                  (recipientName.trim().toLowerCase() !== (baseSavedAddress.recipientName || '').trim().toLowerCase() ||
                    normalizeIndianMobile(deliveryContactPhone) !== normalizeIndianMobile(baseSavedAddress.phone)) &&
                  saveEditedRecipientAsNew
                    ? isKn
                      ? 'ಮೂಲ ವಿಳಾಸವನ್ನು ಬದಲಾಯಿಸದೆ ಹೊಸ ಡೆಲಿವರಿ ವಿಳಾಸವಾಗಿ ಉಳಿಸಲಾಗುತ್ತದೆ.'
                      : 'Will be saved as a new delivery address without overwriting your original address.'
                    : isKn
                      ? 'ಈ ಆರ್ಡರ್‌ಗೆ ಮಾತ್ರ — ನಿಮ್ಮ ಖಾತೆ ಫೋನ್ ಬದಲಾಗುವುದಿಲ್ಲ.'
                      : 'Saved for this order only — never overwrites your account phone.'}
                </p>
              </div>
              </div>

              {mode !== 'SELF_PICKUP' &&
                baseSavedAddress &&
                address.trim().toLowerCase() === (baseSavedAddress.line1 || '').trim().toLowerCase() &&
                (recipientName.trim().toLowerCase() !== (baseSavedAddress.recipientName || '').trim().toLowerCase() ||
                  normalizeIndianMobile(deliveryContactPhone) !== normalizeIndianMobile(baseSavedAddress.phone)) && (
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl bg-info-surface/70 px-3 py-2 text-xs font-semibold leading-[1.45] text-ink">
                    <input
                      type="checkbox"
                      checked={saveEditedRecipientAsNew}
                      onChange={(e) => setSaveEditedRecipientAsNew(e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-brand dark:accent-accent"
                    />
                    <span>
                      {isKn
                        ? 'ಭವಿಷ್ಯದ ಆರ್ಡರ್‌ಗಳಿಗಾಗಿ ಹೊಸ ವಿಳಾಸವಾಗಿ ಉಳಿಸಿ'
                        : 'Save as a new address for future orders'}
                    </span>
                  </label>
                )}
            </div>
            )}

            {/* Conditional OTP Verification ONLY When Account Phone Is NOT Verified */}
            {(!user || !isPhoneVerified || editingVerifiedPhone) && (
              <div id="checkout-phone-verify" className="rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/45 dark:bg-blue-950/40 p-3">
                <MobileOtpWidget
                  locale={locale}
                  mode={user ? 'link' : 'login'}
                  portal="customer"
                  otpEnabled={true}
                  otpProvider="firebase"
                  initialPhone={phone || deliveryContactPhone}
                  title={
                    isKn
                      ? 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಪರಿಶೀಲಿಸಿ'
                      : 'Verify Account Mobile Number'
                  }
                  subtitle={
                    user
                      ? isKn
                        ? 'ಒಮ್ಮೆ SMS OTP ಮೂಲಕ ನಿಮ್ಮ ಖಾತೆ ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ.'
                        : "We'll send a 6-digit SMS OTP once to verify your account."
                      : isKn
                        ? 'ಕಾರ್ಟ್ ಉಳಿಸಿಕೊಂಡು ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಲು OTP ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
                        : 'Verify via SMS OTP to sign in and place your order.'
                  }
                  submitLabel={isKn ? 'OTP ಕಳುಹಿಸಿ' : 'Send OTP'}
                  onVerified={async (payload: OtpVerifiedPayload) => {
                    setError(null);
                    if (payload.mode === 'authenticated' && payload.firebaseUser) {
                      await completeFirebaseSignIn(payload.firebaseUser, {
                        requestedRole: 'customer',
                        profile: {
                          phone: payload.verifiedPhone,
                          fullName: recipientName.trim() || undefined,
                        },
                      });
                    } else {
                      await refreshSession();
                    }
                    setPhone(payload.verifiedPhone);
                    setDeliveryContactPhone((prev) => prev || payload.verifiedPhone);
                    setEditingVerifiedPhone(false);
                  }}
                />
              </div>
            )}

            {addressMessage && (
              <p role="status" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {addressMessage}
              </p>
            )}
          </div>

          {error && activeStep === 2 && (
            <p role="alert" className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}
          </div>

          {configSyncNotice && (
            <div role="status" className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs font-semibold text-amber-950 dark:text-amber-200">
              {configSyncNotice}
            </div>
          )}

          {/* Step 3: Sleek Unified Review & Confirm Summary */}
          <div className={activeStep === 3 ? 'min-w-0 w-full max-w-full space-y-3' : 'hidden'}>
            <section className="box-border w-full max-w-full overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.16)]">
              {/* Unified Store + Fulfillment Header Row */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-3.5 py-3 sm:px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-info-surface dark:bg-blue-500/15 text-brand dark:text-info">
                    <Store className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 text-sm font-bold leading-[1.5] text-slate-950 dark:text-slate-50">
                      <span className="truncate">{activeStoreName}</span>
                      <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                    </p>
                    <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-bold text-brand dark:text-info">
                      {mode === 'SELF_PICKUP' ? (
                        <>
                          <ShoppingBag className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>{isKn ? 'ಪಿಕಪ್' : 'Self-Pickup'}</span>
                        </>
                      ) : (
                        <>
                          <Truck className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>
                            {mode === 'SYSTEM_DELIVERY'
                              ? isKn ? 'ಹೈಲೋ ಡೆಲಿವರಿ' : 'Hylo Delivery'
                              : isKn ? 'ಡೆಲಿವರಿ' : 'Delivery'}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 px-2.5 text-xs font-bold text-brand dark:text-info hover:bg-blue-50 dark:hover:bg-blue-900/45"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>{isKn ? 'ಬದಲಿಸಿ' : 'Edit'}</span>
                </button>
              </div>

              {/* Single Clean Address / Pickup & Contact Row */}
              <div className="flex items-start gap-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/60 px-3.5 py-2.5 text-xs sm:px-4">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand dark:text-info" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-bold leading-snug text-slate-900 dark:text-slate-100">
                    {(() => {
                      const step3Eta = estimateOrderEta({
                        fulfillmentType: mode,
                        storeCoords: extractValidCoords(store?.place?.location),
                        addressCoords: extractValidCoords(deliveryLocation),
                        prepMinutes: store?.pickupPrepMinutes,
                        itemCount: countOrderItems(cart?.items),
                        defaultPickupMins: fulfillmentSettings.defaultPickupPrepMinutes,
                      });
                      const kmBadge =
                        step3Eta.etaSource === 'COORDS' && typeof step3Eta.distanceKm === 'number'
                          ? isKn
                            ? ` (~${step3Eta.distanceKm.toFixed(1)} ಕಿ.ಮೀ)`
                            : ` (~${step3Eta.distanceKm.toFixed(1)} km)`
                          : '';
                      if (mode === 'SELF_PICKUP') {
                        return isKn
                          ? `ಅಂಗಡಿಯಲ್ಲಿ ಪಿಕಪ್ · ~${step3Eta.etaMinMinutes}–${step3Eta.etaMaxMinutes} ನಿಮಿಷ${kmBadge}`
                          : `Pickup at store counter · Ready in ~${step3Eta.etaMinMinutes}–${step3Eta.etaMaxMinutes} mins${kmBadge}`;
                      }
                      return `${fullDeliveryAddress || address.trim()} · ${pincode} · ${
                        isKn
                          ? `ಅಂದಾಜು ~${step3Eta.etaMinMinutes}–${step3Eta.etaMaxMinutes} ನಿಮಿಷ${kmBadge}`
                          : `Est. ~${step3Eta.etaMinMinutes}–${step3Eta.etaMaxMinutes} mins${kmBadge}`
                      }`;
                    })()}
                  </p>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                    {recipientName} · +91 {effectiveDeliveryContact || verifiedUserPhone}
                  </p>
                </div>
              </div>

              {/* Clean Itemized List */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 px-3.5 py-1 sm:px-4">
                {cart.items.map((item) => {
                  const unitLabel = formatCleanPackSize(formatReviewUnitLabel(item.unit) || item.unit);
                  const lineMrp = (item.mrp || item.sellingPrice) * item.qty;
                  const linePrice = item.sellingPrice * item.qty;
                  return (
                    <div key={item.storeItemId} className="flex items-center justify-between gap-2.5 py-2.5 text-xs">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {item.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.imageUrl}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 object-contain p-0.5"
                          />
                        ) : null}
                        <span className="inline-flex h-6 min-w-[26px] shrink-0 items-center justify-center rounded-md bg-info-surface dark:bg-blue-500/15 px-1.5 text-xs font-bold text-brand dark:text-info tabular-nums">
                          {item.qty}×
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-slate-900 dark:text-slate-100">
                            {sanitizeCustomerDisplayLabel((isKn ? item.name.kn : item.name.en) || item.name.en, 'Product')}
                          </p>
                          {unitLabel ? (
                            <span className="mt-0.5 inline-block rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                              {unitLabel}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <span className="font-bold text-slate-950 dark:text-slate-50">{formatInr(linePrice)}</span>
                        {lineMrp > linePrice && (
                          <span className="ml-1.5 text-xs font-medium text-slate-400 line-through">
                            {formatInr(lineMrp)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {(walletBalance > 0 || (mode === 'SELF_PICKUP' && store?.allowCashOnPickup === true)) && (
              <section className="space-y-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-[0_2px_12px_-10px_rgba(15,23,42,0.16)] sm:p-4">
                {walletBalance > 0 && (
                  <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 py-2.5">
                    <div className="flex min-w-0 items-start gap-2">
                      <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {tPay('useReferralCredit')}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          {tPay('walletBalanceLabel')}: {formatInr(walletBalance)} ·{' '}
                          {tPay('maxRedeemable')}: {formatInr(maxRedeemableReferral)}
                        </p>
                        {subtotal < referralRules.minOrderInr && (
                          <p className="mt-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            {tPay('minOrderForReferral', { minOrder: referralRules.minOrderInr })}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={applyReferralCredit && maxRedeemableReferral > 0}
                      disabled={maxRedeemableReferral <= 0}
                      onClick={() => setApplyReferralCredit((prev) => !prev)}
                      className={`inline-flex min-h-[36px] shrink-0 items-center rounded-xl px-3 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        applyReferralCredit && maxRedeemableReferral > 0
                          ? 'bg-success text-white'
                          : 'border border-emerald-300 dark:border-emerald-700/60 bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/45'
                      }`}
                    >
                      {applyReferralCredit && maxRedeemableReferral > 0
                        ? isKn
                          ? 'ಅನ್ವಯವಾಗಿದೆ'
                          : 'Applied'
                        : isKn
                          ? 'ಬಳಸಿ'
                          : 'Apply'}
                    </button>
                  </div>
                )}

                {mode === 'SELF_PICKUP' && store?.allowCashOnPickup === true && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-brand dark:text-info">
                      {isKn ? 'ಪಾವತಿ ವಿಧಾನ' : 'Payment Method'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'UPI', label: tPay('payViaUpi') },
                          { id: 'CASH', label: tPay('cashOnPickup') },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setPaymentMethod(opt.id)}
                          className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition ${
                            effectivePaymentMethod === opt.id
                              ? 'border-brand dark:border-blue-400 bg-brand text-accent'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Mobile Bill Summary + Prominent Total Savings (Soft Ice Blue #EEF4FF) */}
            {activeStep === 3 && (
              <div
                id="step-summary"
                className="scroll-mt-24 space-y-2.5 rounded-2xl border border-line bg-info-surface p-3.5 text-ink sm:p-4 dark:bg-surface lg:hidden"
              >
                {totalOrderSavings > 0 && (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 shadow-2xs dark:border-emerald-700/70 dark:bg-emerald-950/75 dark:text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {isKn
                        ? `ಈ ಆರ್ಡರ್‌ನಲ್ಲಿ ನೀವು ${formatInr(totalOrderSavings)} ಉಳಿಸುತ್ತಿದ್ದೀರಿ!`
                        : `You're saving ${formatInr(totalOrderSavings)} on this order!`}
                    </span>
                  </div>
                )}

                <div className="space-y-1.5 pt-0.5 text-xs">
                  <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                    <span>
                      {totalCartSavings > 0
                        ? isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ (MRP)' : 'Items total (MRP)'
                        : isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ' : 'Items total'}
                    </span>
                    <span className="whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatInr(subtotal + totalCartSavings)}
                    </span>
                  </div>
                  {totalCartSavings > 0 && (
                    <div className="flex justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                      <span>{isKn ? 'ವಸ್ತುಗಳ ರಿಯಾಯಿತಿ' : 'Item discount'}</span>
                      <span className="whitespace-nowrap font-bold tabular-nums">
                        {formatInr(-totalCartSavings)}
                      </span>
                    </div>
                  )}
                  {discountAmount > 0 && (
                    <div className="flex justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                      <span>
                        {isKn ? 'ಕೂಪನ್ ರಿಯಾಯಿತಿ' : 'Coupon discount'}{' '}
                        <span className="font-code-id font-bold">({appliedCoupon?.code})</span>
                      </span>
                      <span className="whitespace-nowrap font-bold tabular-nums">
                        {formatInr(-discountAmount)}
                      </span>
                    </div>
                  )}
                  {referralCreditUsed > 0 && (
                    <div className="flex justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                      <span>{tPay('referralCreditApplied')}</span>
                      <span className="whitespace-nowrap font-bold tabular-nums">
                        {formatInr(-referralCreditUsed)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                    <span>{isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ' : 'Delivery Fee'}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">
                      {deliveryDiscountAmount > 0 ? (
                        <>
                          <span className="mr-1.5 text-slate-400 line-through">
                            {formatInr(computedDeliveryFee)}
                          </span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-300">
                            {isKn ? 'ಉಚಿತ' : 'FREE'}
                          </span>
                        </>
                      ) : effectiveDeliveryFee === 0 ? (
                        <span className="font-bold text-emerald-700 dark:text-emerald-300">
                          {isKn ? 'ಉಚಿತ' : 'FREE'}
                        </span>
                      ) : (
                        <span className="text-slate-900 dark:text-slate-100">{formatInr(effectiveDeliveryFee)}</span>
                      )}
                    </span>
                  </div>
                  {platformFeeInr > 0 && (
                    <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>{isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಶುಲ್ಕ' : 'Platform Fee'}</span>
                      <span className="whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatInr(platformFeeInr)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line-strong dark:border-slate-700 pt-2.5 text-base font-bold text-brand dark:text-info">
                  <span>{isKn ? 'ಒಟ್ಟು ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ' : 'Total Payable'}</span>
                  <span className="whitespace-nowrap text-lg tabular-nums dark:text-white">{formatInr(grandTotal)}</span>
                </div>

                {checkoutValidation.firstBlocker ? (
                  <CheckoutBlockerBanner
                    blocker={checkoutValidation.firstBlocker}
                    locale={locale}
                    storeId={cart.storeId}
                    onAction={handleBlockerRecovery}
                    className="mt-1"
                  />
                ) : error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-2.5 text-xs font-semibold text-rose-800 dark:text-rose-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                ) : null}
              </div>
            )}

            {/* Compact 2-Line Emerald Shopper Protection Strip */}
            <div className="mt-1 flex items-start gap-2.5 rounded-2xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/85 dark:bg-emerald-950/60 px-3.5 py-3 text-xs text-emerald-950 dark:text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success dark:text-emerald-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold leading-[1.5]">
                  {isKn ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ ಪಾವತಿಸಿ' : 'Pay After Store Accepts'}
                </p>
                <p className="mt-0.5 text-xs font-medium leading-snug text-emerald-900/90 dark:text-emerald-100/90">
                  {isKn
                    ? `ಈಗ ಯಾವುದೇ ಪಾವತಿ ಇಲ್ಲ — ${autoCancelMinutes} ನಿಮಿಷದಲ್ಲಿ ಪ್ರತಿಕ್ರಿಯೆ ಇಲ್ಲದಿದ್ದರೆ ಸ್ವಯಂ ರದ್ದು.`
                    : `Zero payment now — auto-cancels in ${autoCancelMinutes} mins if no response.`}
                </p>
              </div>
            </div>
          </div>
        </form>
          </div>

          <StickySidebar topOffsetClass="lg:top-20" className="hidden lg:block">
            <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-sm font-bold text-brand dark:text-info">
                  {isKn ? 'ಆರ್ಡರ್ ಸಾರಾಂಶ' : 'Order Summary'}
                </h2>
                <span className="whitespace-nowrap rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                  {formatItemCount(totalCount, locale)}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>
                    {totalCartSavings > 0
                      ? isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ (MRP)' : 'Items total (MRP)'
                      : isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ' : 'Items total'}
                  </span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatInr(subtotal + totalCartSavings)}
                  </span>
                </div>
                {totalCartSavings > 0 && (
                  <div className="flex justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>{isKn ? 'ವಸ್ತುಗಳ ರಿಯಾಯಿತಿ' : 'Item discount'}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">
                      {formatInr(-totalCartSavings)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span>{isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ' : 'Delivery Fee'}</span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {deliveryDiscountAmount > 0 ? (
                      <>
                        <span className="mr-1.5 text-slate-400 line-through">
                          {formatInr(computedDeliveryFee)}
                        </span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-300">
                          {isKn
                            ? `ಉಚಿತ (${formatInr(deliveryDiscountAmount)} ಉಳಿತಾಯ)`
                            : `FREE (Saved ${formatInr(deliveryDiscountAmount)})`}
                        </span>
                      </>
                    ) : effectiveDeliveryFee === 0 ? (
                      isKn ? 'ಉಚಿತ' : 'FREE'
                    ) : (
                      formatInr(effectiveDeliveryFee)
                    )}
                  </span>
                </div>
                {platformFeeInr > 0 && (
                  <div className="flex justify-between gap-2 text-slate-600 dark:text-slate-300">
                    <span>{isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಶುಲ್ಕ' : 'Platform Fee'}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatInr(platformFeeInr)}
                    </span>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div className="space-y-0.5">
                    <div className="flex justify-between gap-2 text-success dark:text-emerald-300">
                      <span>{appliedCoupon?.code || 'Discount'}</span>
                      <span className="whitespace-nowrap font-bold tabular-nums">
                        {formatInr(-discountAmount)}
                      </span>
                    </div>
                    {appliedCoupon?.excludedBundlesSubtotal && appliedCoupon.excludedBundlesSubtotal > 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isKn
                          ? `${formatInr(appliedCoupon.eligibleSubtotal || 0)} ಸಾಮಾನುಗಳಿಗೆ ಮಾತ್ರ (ಕಾಂಬೊ ${formatInr(appliedCoupon.excludedBundlesSubtotal)} ಹೊರತುಪಡಿಸಿ)`
                          : `On ${formatInr(appliedCoupon.eligibleSubtotal || 0)} items (${formatInr(appliedCoupon.excludedBundlesSubtotal)} combos excluded)`}
                      </p>
                    ) : null}
                  </div>
                )}
                {referralCreditUsed > 0 && (
                  <div className="flex justify-between gap-2 text-success dark:text-emerald-300">
                    <span>{tPay('referralCreditApplied')}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">
                      {formatInr(-referralCreditUsed)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-base font-bold text-brand dark:text-info">
                  <span>{isKn ? 'ಒಟ್ಟು ಮೊತ್ತ' : 'Grand Total'}</span>
                  <span className="whitespace-nowrap tabular-nums">{formatInr(grandTotal)}</span>
                </div>
                {totalOrderSavings > 0 && (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200/90 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/60 px-2.5 py-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {isKn
                        ? `ಈ ಆರ್ಡರ್‌ನಲ್ಲಿ ನೀವು ${formatInr(totalOrderSavings)} ಉಳಿಸುತ್ತೀರಿ`
                        : `You save ${formatInr(totalOrderSavings)} on this order`}
                    </span>
                  </div>
                )}
              </div>

              {checkoutValidation.firstBlocker ? (
                <CheckoutBlockerBanner
                  blocker={checkoutValidation.firstBlocker}
                  locale={locale}
                  storeId={cart.storeId}
                  onAction={handleBlockerRecovery}
                />
              ) : error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-2.5 text-xs font-semibold text-rose-800 dark:text-rose-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              ) : null}

              {!user || !isPhoneVerified || editingVerifiedPhone ? (
                <StickyButton
                  key="desktop-verify-mobile"
                  type="button"
                  onClick={() => {
                    setActiveStep(2);
                    window.setTimeout(
                      () =>
                        document
                          .getElementById('checkout-phone-verify')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                      60
                    );
                  }}
                  variant="primary"
                  disabled={checkoutValidation.step1Blockers.length > 0}
                  className="w-full whitespace-nowrap text-sm text-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isKn ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ →' : 'Verify Mobile →'}
                </StickyButton>
              ) : activeStep === 2 ? (
                <StickyButton
                  key="desktop-review-order"
                  type="button"
                  onClick={handleContinueToReview}
                  variant="primary"
                  disabled={!canAdvanceToReview}
                  className="w-full whitespace-nowrap text-sm text-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isKn ? 'ಪರಿಶೀಲನೆಗೆ ಮುಂದುವರಿಯಿರಿ →' : 'Review Order →'}
                </StickyButton>
              ) : (
                <StickyButton
                  key="desktop-confirm-order"
                  type="button"
                  onClick={() => void handlePlaceOrder()}
                  variant="primary"
                  disabled={!canSubmitOrder || submitting}
                  loading={submitting}
                  loadingLabel={isKn ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Placing Order...'}
                  className="w-full whitespace-nowrap text-sm text-accent disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isKn
                    ? `ದೃಢೀಕರಿಸಿ & ಕಳುಹಿಸಿ · ${formatInr(grandTotal)}`
                    : `Confirm & Send Order · ${formatInr(grandTotal)}`}
                </StickyButton>
              )}

              <Link
                href={`/${locale}/store/${cart.storeId}`}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {isKn ? 'ಖರೀದಿ ಮುಂದುವರಿಸಿ' : 'Continue Shopping'}
              </Link>
            </div>
          </StickySidebar>
        </div>
        <HyloTrustFooter locale={locale} variant="customer" compact className="mt-6" />
      </main>

      <StickyBottomBar
        visible
        solid
        className="lg:hidden"
        ariaLabel={isKn ? 'ಚೆಕ್‌ಔಟ್ ಕ್ರಿಯೆಗಳು' : 'Checkout actions'}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-brand dark:text-info tabular-nums">
              {formatInr(grandTotal)}
            </p>
            <p className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400">
              {formatItemCount(totalCount, locale)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {activeStep === 2 ? (
              <Link
                href={`/${locale}/cart`}
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isKn ? 'ಹಿಂದೆ' : 'Back'}</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setActiveStep(2)}
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isKn ? 'ಹಿಂದೆ' : 'Back'}</span>
              </button>
            )}
            {!user || !isPhoneVerified || editingVerifiedPhone ? (
              <StickyButton
                key="mobile-verify-mobile"
                type="button"
                onClick={() => {
                  setActiveStep(2);
                  window.setTimeout(
                    () =>
                      document
                        .getElementById('checkout-phone-verify')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                    60
                  );
                }}
                variant="accent"
                disabled={checkoutValidation.step1Blockers.length > 0}
                className="shrink-0 whitespace-nowrap px-3.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isKn ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ →' : 'Verify Mobile →'}
              </StickyButton>
            ) : activeStep === 2 ? (
              <StickyButton
                key="mobile-review-order"
                type="button"
                onClick={handleContinueToReview}
                variant="accent"
                disabled={!canAdvanceToReview}
                className="shrink-0 whitespace-nowrap px-3.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isKn ? 'ಪರಿಶೀಲಿಸಿ →' : 'Review Order →'}
              </StickyButton>
            ) : (
              <StickyButton
                key="mobile-confirm-order"
                type="button"
                onClick={() => void handlePlaceOrder()}
                variant="accent"
                disabled={!canSubmitOrder || submitting}
                loading={submitting}
                loadingLabel={isKn ? 'ಕಳುಹಿಸುತ್ತಿದೆ...' : 'Placing...'}
                className="shrink-0 whitespace-nowrap px-3.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isKn ? 'ದೃಢೀಕರಿಸಿ & ಕಳುಹಿಸಿ →' : 'Confirm & Send Order →'}
              </StickyButton>
            )}
          </div>
        </div>
      </StickyBottomBar>

      <HyloActionLoader
        open={submitting}
        message={isKn ? 'ನಿಮ್ಮ ಆರ್ಡರ್ ಅನ್ನು ಅಂಗಡಿಗೆ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Sending your order to the store...'}
        submessage={isKn ? 'ದಯವಿಟ್ಟು ಈ ಪುಟವನ್ನು ಮುಚ್ಚಬೇಡಿ' : 'Please wait a moment — no payment is charged now.'}
      />
      <ConfirmModal
        open={confirmClearCart}
        onClose={() => setConfirmClearCart(false)}
        severity="danger"
        title={isKn ? 'ಸಂಪೂರ್ಣ ಬುಟ್ಟಿ ಖಾಲಿ ಮಾಡುವಿರಾ?' : `Clear cart from ${activeStoreName}?`}
        entityName={`${formatItemCount(totalCount, locale)} · ${formatInr(subtotal)}`}
        description={
          isKn
            ? 'ಬುಟ್ಟಿಯಲ್ಲಿರುವ ಎಲ್ಲಾ ಸಾಮಾನುಗಳನ್ನು ತೆಗೆದುಹಾಕಲಾಗುತ್ತದೆ.'
            : 'All items currently selected from this store will be removed from your cart.'
        }
        confirmLabel={isKn ? 'ಬುಟ್ಟಿ ಖಾಲಿ ಮಾಡಿ' : 'Clear Cart'}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Keep Items'}
        onConfirm={() => {
          writeCart(user?.uid, null);
          setCart(null);
          setConfirmClearCart(false);
        }}
      />
      <DeliveryMapPickerModal
        open={mapModalOpen}
        locale={locale}
        addressQuery={editingAddressId ? address : ''}
        pincode={editingAddressId ? pincode : store?.pincodes?.[0] || pincode || ''}
        cityId={cart?.cityId || store?.cityId || ''}
        defaultLabelChip={
          editingAddressId && (addressLabel === 'Work' || addressLabel === 'Shop')
            ? addressLabel
            : 'Home'
        }
        initialLocation={editingAddressId ? deliveryLocation : null}
        confirmLabel={isKn ? 'ಉಳಿಸಿ ಮತ್ತು ಬಳಸಿ' : 'Save & Use Location'}
        onClose={() => {
          setMapModalOpen(false);
          setEditingAddressId(null);
        }}
        onSave={async (loc, details) => {
          const nextLine1 =
            details?.combinedAddressLine?.trim() ||
            details?.streetArea?.trim() ||
            address.trim() ||
            activeCityLabel;
          const nextPincode =
            details?.pincode && /^\d{6}$/.test(details.pincode)
              ? details.pincode
              : pincode || store?.pincodes?.[0] || '';
          const nextLandmark = details?.landmark?.trim() || '';
          const nextLabel = details?.labelChip || 'Home';

          setDeliveryLocation(loc);
          setAddress(nextLine1);
          setPincode(nextPincode);
          setLandmark(nextLandmark);
          setAddressLabel(nextLabel);

          const contactPhone = isValidIndianMobile(effectiveDeliveryContact)
            ? effectiveDeliveryContact
            : isValidIndianMobile(verifiedUserPhone)
              ? verifiedUserPhone
              : '';

          if (user && contactPhone && store) {
            try {
              const targetId = editingAddressId;
              const res = await apiFetch(
                targetId
                  ? `/api/v1/customer/addresses/${encodeURIComponent(targetId)}`
                  : '/api/v1/customer/addresses',
                {
                  method: targetId ? 'PUT' : 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    label: nextLabel,
                    recipientName: recipientName.trim() || 'Customer',
                    phone: contactPhone,
                    line1: nextLine1,
                    landmark: nextLandmark,
                    deliveryLocation: loc,
                    pincode: nextPincode,
                    cityId: store.cityId || cart?.cityId || '',
                    isDefault: targetId ? undefined : savedAddresses.length === 0,
                  }),
                }
              );
              if (res.ok) {
                const json = (await res.json().catch(() => null)) as {
                  address?: SavedAddress;
                } | null;
                if (json?.address) {
                  setSavedAddresses((prev) =>
                    targetId
                      ? prev.map((a) => (a.id === targetId ? json.address! : a))
                      : [json.address!, ...prev]
                  );
                  setSelectedAddressId(json.address.id);
                  setSaveNewAddress(false);
                }
              }
            } catch {
              // Address still applied locally to this order even if background save fails
            }
          }
          setEditingAddressId(null);
        }}
      />
    </StickyContainer>
  );
}
