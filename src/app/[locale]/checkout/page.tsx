'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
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
  ShieldCheck,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { StoreProfile } from '@/types/catalog';
import { LocalCartItem, LocalCartState } from '@/types/inventory';
import { FulfillmentMode, type DeliveryLocation } from '@/types/order';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';

const DeliveryMapPickerModal = dynamic(
  () =>
    import('@/components/customer/DeliveryMapPickerModal').then(
      (mod) => mod.DeliveryMapPickerModal
    ),
  { ssr: false }
);
import type { SavedAddress } from '@/types/customer';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { BrandedSelectField } from '@/components/common/BrandedSelectionSheet';
import { ConfirmModal } from '@/components/common/ConfirmModal';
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
import { GlowCard } from '@/components/common/GlowSystem';
import { HyloCheckoutSkeleton } from '@/components/common/HyloSkeletons';
import { evaluateStoreAvailability } from '@/lib/store/schedule';
import { MobileOtpWidget, type OtpVerifiedPayload } from '@/components/vendor/MobileOtpWidget';
import { isValidIndianMobile, normalizeIndianMobile } from '@/lib/verification/indian-tax';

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
  const router = useRouter();
  const { user, ready: authReady, completeFirebaseSignIn, refreshSession } = useAuthSession();

  const [cart, setCart] = useState<LocalCartState | null>(null);
  const [store, setStore] = useState<StoreProfile | null>(null);
  const { config: publicConfig, ready: configReady, getCityRule, refreshConfig } = usePublicConfig();
  const activeCityId = store?.cityId || cart?.cityId || 'shiggaon';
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
    if (isPhoneVerified && !editingVerifiedPhone) {
      setPhone(verifiedUserPhone);
      setDeliveryContactPhone((prev) => prev || verifiedUserPhone);
    }
  }, [isPhoneVerified, verifiedUserPhone, editingVerifiedPhone]);
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('581205');
  const [deliveryLocation, setDeliveryLocation] = useState<DeliveryLocation | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [locationPromptVisible, setLocationPromptVisible] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [recipientNameOverride, setRecipientNameOverride] = useState<string | null>(null);
  const [addressLabel, setAddressLabel] = useState('Home');
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [saveNewAddress, setSaveNewAddress] = useState(false);
  const [addressMessage, setAddressMessage] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);
  const [couponStatusNotice, setCouponStatusNotice] = useState<string | null>(null);
  const [removedNotice, setRemovedNotice] = useState<{
    item: LocalCartItem;
    snapshotCart: LocalCartState;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [itemsExpanded, setItemsExpanded] = useState(false);
  const [landmark, setLandmark] = useState('');
  const [checkoutLoading, setCheckoutLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const recipientName =
    recipientNameOverride ?? user?.displayName ?? user?.email?.split('@')[0] ?? '';

  useEffect(() => {
    try {
      const cached = window.localStorage.getItem(`hylodirect:last-checkout-address:${user?.uid || 'guest'}`);
      if (!cached) return;
      const saved = JSON.parse(cached) as CachedCheckoutAddress;
      if (saved.phone) setPhone((previous) => previous || saved.phone || '');
      if (saved.address) setAddress((previous) => previous || saved.address || '');
      if (saved.pincode) setPincode((previous) => previous === '581205' ? saved.pincode || previous : previous);
      if (saved.deliveryLocation) {
        setDeliveryLocation((previous) => previous || saved.deliveryLocation || null);
      }
    } catch {
      setAddressMessage(isKn ? 'ಉಳಿಸಿದ ಸ್ಥಳದ ವಿವರಗಳನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not read the saved location details.');
    }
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
      setLocationPromptVisible(true);
      return () => {
        active = false;
      };
    }
    if (!navigator.permissions?.query) {
      setLocationPromptVisible(true);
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
            profile?: { phone?: string; pincode?: string; defaultAddress?: string };
            error?: string;
          }>,
          addressResponse.json() as Promise<{ addresses?: SavedAddress[]; error?: string }>,
        ]);
        if (!profileResponse.ok) throw new Error(profileResult.error || 'Could not load profile details.');
        if (!addressResponse.ok) throw new Error(addressResult.error || 'Could not load saved addresses.');

        if (!active) return;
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
            setPincode((prev) => prev || data.store?.pincodes?.[0] || '581205');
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
    const fallback = (['STORE_DELIVERY', 'SYSTEM_DELIVERY', 'SELF_PICKUP'] as FulfillmentMode[]).find(
      (candidate) => isFulfillmentModeEnabled(candidate, store, fulfillmentSettings)
    );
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
    if (!activeCouponCode || !cart || cart.items.length === 0) return;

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
  }, [activeCouponCode, cartSubtotalForCoupon, couponDeliveryFee, pincode, locale, cartItemsFingerprint]);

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
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
        {removedNotice && (
          <div className="flex w-full max-w-md items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left text-xs font-semibold text-emerald-900 shadow-sm">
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
        <p className="text-base font-bold text-[#1E3A8A]">
          {getHyloMessage('cart', 'empty', locale)}
        </p>
        <Link
          href={`/${locale}`}
          className="rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-bold text-[#1E3A8A]"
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
    (isKn ? liveCityRule.name?.kn : liveCityRule.name?.en) || liveCityRule.name?.en || 'Shiggaon';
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

  let computedDeliveryFee = 0;
  if (store && mode === 'STORE_DELIVERY') {
    const baseDeliveryFee = Number(store.deliveryFee ?? fulfillmentSettings.defaultDeliveryFee ?? 0);
    const freeAbove = Number(
      store.freeDeliveryMinCart ?? fulfillmentSettings.defaultFreeDeliveryMinCart ?? 0
    );
    computedDeliveryFee =
      freeAbove > 0 && subtotal >= freeAbove ? 0 : baseDeliveryFee;
  } else if (mode === 'SYSTEM_DELIVERY') {
    computedDeliveryFee = systemDeliveryFee;
  }

  const deliveryDiscountAmount =
    appliedCoupon?.valid &&
    (appliedCoupon.waivesDelivery || appliedCoupon.discountType === 'free_delivery')
      ? Math.min(
          computedDeliveryFee,
          Math.max(0, Number(appliedCoupon.deliveryDiscountAmount ?? computedDeliveryFee))
        )
      : 0;
  const effectiveDeliveryFee = Math.max(0, computedDeliveryFee - deliveryDiscountAmount);
  const discountAmount =
    appliedCoupon?.valid &&
    !appliedCoupon.waivesDelivery &&
    appliedCoupon.discountType !== 'free_delivery'
      ? Math.min(
          subtotal,
          Math.max(0, Number(appliedCoupon.itemDiscountAmount ?? appliedCoupon.discountAmount ?? 0))
        )
      : 0;
  const totalCouponSavings = discountAmount + deliveryDiscountAmount;
  const grandTotal = Math.max(0, subtotal - discountAmount + effectiveDeliveryFee + platformFeeInr);

  const freeDeliveryGap =
    store &&
    mode === 'STORE_DELIVERY' &&
    fulfillmentSettings.storeDeliveryEnabled &&
    store.hasOwnDelivery &&
    Number(store.deliveryFee ?? 0) > 0 &&
    Number(store.freeDeliveryMinCart ?? 0) > subtotal &&
    !(appliedCoupon?.valid && (appliedCoupon.waivesDelivery || appliedCoupon.discountType === 'free_delivery'))
      ? Number(store.freeDeliveryMinCart) - subtotal
      : 0;

  const storeAvailability = store ? evaluateStoreAvailability(store, locale as 'en' | 'kn') : null;
  const isStoreClosed = Boolean(storeAvailability && !storeAvailability.isOpen);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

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

      if (
        saveNewAddress &&
        !selectedAddressId &&
        mode !== 'SELF_PICKUP' &&
        store &&
        isValidIndianMobile(effectiveDeliveryContact) &&
        address.trim().length >= 3 &&
        /^\d{6}$/.test(pincode.trim())
      ) {
        try {
          await apiFetch('/api/v1/customer/addresses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              label: addressLabel.trim() || 'Home',
              recipientName: recipientName.trim() || 'Customer',
              phone: effectiveDeliveryContact,
              line1: address.trim(),
              landmark: landmark.trim(),
              ...(deliveryLocation ? { deliveryLocation } : {}),
              pincode: pincode.trim(),
              cityId: store.cityId,
              isDefault: savedAddresses.length === 0,
            }),
          });
        } catch {
          // Order succeeded; ignore optional address save failure.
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
    const saved = savedAddresses.find((item) => item.id === addressId);
    if (!saved) return;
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
    <StickyContainer hasBottomBar className="min-h-screen bg-[#F8FAFC] pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-12">
      {/* Subpage Header: ← Back | Checkout | EN | ಕನ್ನಡ */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <Link
            href={`/${locale}/store/${cart.storeId}`}
            className="hd-hit-expand inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap text-xs font-extrabold text-[#1E3A8A]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>{isKn ? 'ಹಿಂದಕ್ಕೆ' : 'Back'}</span>
          </Link>
          <span className="truncate text-sm font-extrabold text-slate-950">
            {isKn ? 'ಚೆಕ್‌ಔಟ್' : 'Checkout'}
          </span>
          <LanguageSwitcher compact />
        </div>
      </header>

      {/* 3-Step Horizontal Stepper (1. Cart & Coupons → 2. Delivery & Address → 3. Review & Confirm) */}
      <div className="border-b border-slate-200/80 bg-white px-3.5 py-2.5 sm:px-6">
        <div className="mx-auto max-w-md">
          <div className="grid grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-1.5">
            <Link href={`/${locale}/cart`} className="flex flex-col items-center gap-0.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1E3A8A] text-white">
                <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
              </span>
              <span className="whitespace-nowrap text-[10px] font-bold text-[#1E3A8A]">
                {isKn ? '1. ಬುಟ್ಟಿ & ಕೂಪನ್' : '1. Cart & Coupons'}
              </span>
            </Link>
            <div className="h-0.5 rounded-full bg-gradient-to-r from-[#1E3A8A] to-[#F59E0B]" />
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="flex flex-col items-center gap-0.5"
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                  activeStep >= 3
                    ? 'bg-[#1E3A8A] text-white'
                    : 'border-2 border-[#F59E0B] bg-amber-50 text-[#1E3A8A]'
                }`}
              >
                {activeStep >= 3 ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : '2'}
              </span>
              <span className={`whitespace-nowrap text-[10px] ${activeStep === 2 ? 'font-extrabold text-[#1E3A8A]' : 'font-bold text-[#1E3A8A]'}`}>
                {isKn ? '2. ಡೆಲಿವರಿ' : '2. Delivery'}
              </span>
            </button>
            <div className={`h-0.5 rounded-full ${activeStep >= 3 ? 'bg-[#F59E0B]' : 'bg-slate-200'}`} />
            <button
              type="button"
              onClick={() => {
                if (step2Ready) setActiveStep(3);
                else handleContinueToReview();
              }}
              className="flex flex-col items-center gap-0.5"
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold ${
                  activeStep >= 3
                    ? 'border-2 border-[#F59E0B] bg-amber-50 text-[#1E3A8A]'
                    : 'border border-slate-300 bg-slate-50 text-slate-400'
                }`}
              >
                3
              </span>
              <span className={`whitespace-nowrap text-[10px] ${activeStep >= 3 ? 'font-extrabold text-[#1E3A8A]' : 'font-semibold text-slate-400'}`}>
                {isKn ? '3. ದೃಢೀಕರಣ' : '3. Review'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-5xl p-4 sm:p-6">
        {isStoreClosed && storeAvailability && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-900"
          >
            <div>
              <p className="text-sm font-extrabold text-rose-900">
                {isKn ? 'ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ' : 'This store is currently closed'}
              </p>
              <p className="mt-0.5">
                {storeAvailability.nextEventLabel ||
                  (isKn ? 'ಶೀಘ್ರದಲ್ಲೇ ತೆರೆಯುತ್ತದೆ.' : 'Ordering is paused until the store reopens.')}
              </p>
            </div>
            <Link
              href={`/${locale}`}
              className="inline-flex min-h-10 items-center rounded-xl bg-rose-700 px-3.5 text-xs font-extrabold text-white hover:bg-rose-800"
            >
              {isKn ? 'ಮಾರುಕಟ್ಟೆಗೆ ಹಿಂತಿರುಗಿ' : 'Back to Market'}
            </Link>
          </div>
        )}

        <div className="mb-4">
          <h1 className="text-xl font-extrabold text-[#1E3A8A]">
            {activeStep === 3
              ? isKn
                ? 'ಆರ್ಡರ್ ಪರಿಶೀಲಿಸಿ & ದೃಢೀಕರಿಸಿ'
                : 'Review & Confirm Order'
              : isKn
                ? 'ಡೆಲಿವರಿ ಮತ್ತು ವಿಳಾಸ'
                : 'Delivery & Address'}
          </h1>
          <p className="text-xs text-slate-600">
            {activeStep === 3
              ? isKn
                ? 'ಕಳುಹಿಸುವ ಮೊದಲು ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಒಮ್ಮೆ ಪರಿಶೀಲಿಸಿ.'
                : 'Verify your summary below before sending the order to the store.'
              : isKn
                ? 'ಹಂತ 2 / 3 · ಡೆಲಿವರಿ ಅಥವಾ ಪಿಕಪ್ ವಿಧಾನ ಮತ್ತು ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
                : 'Step 2 of 3 · Choose delivery or pickup and confirm where to deliver.'}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="space-y-5">

        {freeDeliveryGap > 0 && (
          <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 p-3 text-xs font-semibold text-[#10B981]">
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
        )}

        {/* Collapsible Items Summary Card */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]">
          <button
            type="button"
            aria-expanded={itemsExpanded}
            onClick={() => setItemsExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2.5 px-4 py-3 text-left transition hover:bg-slate-50/70"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#1E3A8A]">
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-1 truncate text-sm font-extrabold text-slate-950">
                  <span className="truncate">{activeStoreName}</span>
                  <BadgeCheck className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                </p>
                <p className="truncate text-xs font-semibold text-slate-500 tabular-nums">
                  {formatItemCount(totalCount, locale)} • {formatInr(subtotal)}
                  {totalCartSavings > 0 && (
                    <span className="ml-1 font-bold text-emerald-700">
                      ({isKn ? `${formatInr(totalCartSavings)} ಉಳಿತಾಯ` : `Save ${formatInr(totalCartSavings)}`})
                    </span>
                  )}
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-extrabold text-[#1E3A8A]">
              <span>{itemsExpanded ? (isKn ? 'ಮುಚ್ಚಿ' : 'Hide') : isKn ? 'ಬದಲಿಸಿ' : 'Edit items'}</span>
              {itemsExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </span>
          </button>

          {itemsExpanded && (
            <div className="space-y-2.5 border-t border-slate-100 px-4 py-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setConfirmClearCart(true)}
                  className="text-xs font-bold text-rose-600 hover:underline"
                >
                  {isKn ? 'ಬುಟ್ಟಿ ಖಾಲಿ ಮಾಡಿ' : 'Clear cart'}
                </button>
              </div>
              {removedNotice && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                  <span>{isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿಯಿಂದ ವಸ್ತುವನ್ನು ತೆಗೆಯಲಾಗಿದೆ.' : 'Item removed from your cart.'}</span>
                  <button
                    type="button"
                    onClick={handleUndoRemove}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {isKn ? 'ರದ್ದುಮಾಡಿ' : 'Undo'}
                  </button>
                </div>
              )}
              {cart.items.map((item) => {
                const displayName = sanitizeCustomerDisplayLabel(
                  (isKn ? item.name.kn : item.name.en) || item.name.en,
                  isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
                );
                return (
                  <div
                    key={item.storeItemId}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="min-w-0 flex-1 font-medium text-slate-700">
                      {displayName} ({item.unit})
                    </span>
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-1.5 py-1">
                      <button
                        type="button"
                        aria-label={isKn ? 'ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ' : 'Decrease quantity'}
                        onClick={() => updateCartQuantity(item.storeItemId, -1)}
                        className="rounded p-1 text-slate-600 hover:bg-slate-100"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-4 text-center font-bold">{item.qty}</span>
                      <button
                        type="button"
                        aria-label={isKn ? 'ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ' : 'Increase quantity'}
                        onClick={() => updateCartQuantity(item.storeItemId, 1)}
                        className="rounded p-1 text-slate-600 hover:bg-slate-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="min-w-[4.5rem] whitespace-nowrap text-right font-bold tabular-nums text-slate-900">
                      {formatInr(item.sellingPrice * item.qty)}
                    </span>
                    <button
                      type="button"
                      aria-label={isKn ? `${displayName} ತೆಗೆಯಿರಿ` : `Remove ${displayName}`}
                      title={isKn ? 'ತೆಗೆಯಿರಿ' : 'Remove item'}
                      onClick={() => handleRemoveCartItem(item.storeItemId)}
                      className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Promotional Coupon Code Box */}
        {couponStatusNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
            {couponStatusNotice}
          </div>
        )}
        <CouponApplyBox
          locale={locale}
          subtotal={subtotal}
          deliveryFee={computedDeliveryFee}
          pincode={pincode}
          items={cart.items.map((item) => ({
            storeItemId: item.storeItemId,
            qty: item.qty,
            sellingPrice: item.sellingPrice,
            isCombo: Boolean(item.isCombo),
          }))}
          appliedCoupon={appliedCoupon}
          onApply={(res) => {
            setCouponStatusNotice(null);
            setAppliedCoupon(res);
            try {
              window.sessionStorage.setItem(
                `hylodirect:checkout-coupon:${cart.storeId}`,
                JSON.stringify(res)
              );
            } catch {
              // ignore
            }
          }}
          onClear={() => {
            setCouponStatusNotice(null);
            setAppliedCoupon(null);
            try {
              window.sessionStorage.removeItem(
                `hylodirect:checkout-coupon:${cart.storeId}`
              );
            } catch {
              // ignore
            }
          }}
        />

        <form id="checkout-order-form" noValidate onSubmit={handlePlaceOrder} className="space-y-4">
          {/* Step 2: Fulfillment Selector + Contact & Address */}
          <div className={activeStep === 2 ? 'space-y-4' : 'hidden'}>
          <div id="step-fulfillment" className="scroll-mt-24 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">
                {isKn ? 'ಹಂತ 1: ಸಾಮಾನು ಹೇಗೆ ತಲುಪಬೇಕು?' : 'Step 1: Choose Delivery or Pickup'}
              </h2>
              <p className="text-xs text-slate-500">
                {isKn ? 'ನಿಮಗೆ ಅನುಕೂಲವಾಗುವ ಒಂದು ವಿಧಾನವನ್ನು ಒತ್ತಿ:' : 'Select one option below:'}
              </p>
            </div>

            <div className="grid gap-2.5">
              {store?.hasOwnDelivery && fulfillmentSettings.storeDeliveryEnabled && (
                <label
                  className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                    mode === 'STORE_DELIVERY'
                      ? 'border-[#1E3A8A] bg-[#1E3A8A]/5'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="mode"
                      checked={mode === 'STORE_DELIVERY'}
                      onChange={() => setMode('STORE_DELIVERY')}
                    />
                    <Truck className="h-4 w-4 text-[#1E3A8A]" />
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        {isKn ? 'ಅಂಗಡಿಯವರಿಂದ ಮನೆಗೆ ಡೆಲಿವರಿ' : 'Store Home Delivery'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {isKn
                          ? 'ಅಂಗಡಿಯ ಸಿಬ್ಬಂದಿಯೇ ನಿಮ್ಮ ಮನೆ ಬಾಗಿಲಿಗೆ ತಂದು ಕೊಡುತ್ತಾರೆ.'
                          : `Delivered directly to your doorstep by ${activeStoreName}.`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-[#1E3A8A]">
                    {computedDeliveryFee === 0
                      ? isKn
                        ? 'ಉಚಿತ'
                        : 'FREE'
                      : formatInr(computedDeliveryFee)}
                  </span>
                </label>
              )}

              {fulfillmentSettings.selfPickupEnabled && store?.selfPickupEnabled !== false && (
              <label
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                  mode === 'SELF_PICKUP'
                    ? 'border-[#10B981] bg-[#10B981]/5'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'SELF_PICKUP'}
                    onChange={() => setMode('SELF_PICKUP')}
                  />
                  <ShoppingBag className="h-4 w-4 text-[#10B981]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {isKn ? 'ನೀವೇ ಅಂಗಡಿಗೆ ಹೋಗಿ ತೆಗೆದುಕೊಳ್ಳಿ' : 'Self-Pickup at Store'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {isKn
                        ? `~${store?.pickupPrepMinutes ?? fulfillmentSettings.defaultPickupPrepMinutes} ನಿಮಿಷದಲ್ಲಿ ಪ್ಯಾಕ್ ಸಿದ್ಧವಾಗುತ್ತದೆ • 4-ಅಂಕಿಯ OTP ತೋರಿಸಿ ಪಡೆಯಿರಿ`
                        : `Ready in ~${store?.pickupPrepMinutes ?? fulfillmentSettings.defaultPickupPrepMinutes} mins - collect at counter with 4-digit OTP`}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-extrabold text-[#10B981]">
                  {isKn ? 'ಉಚಿತ' : 'FREE'}
                </span>
              </label>
              )}

              {fulfillmentSettings.runnerEnabled && store?.systemDeliveryEnabled !== false && (
              <label
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 transition ${
                  mode === 'SYSTEM_DELIVERY'
                    ? 'border-[#F59E0B] bg-[#F59E0B]/10'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="mode"
                    checked={mode === 'SYSTEM_DELIVERY'}
                    onChange={() => setMode('SYSTEM_DELIVERY')}
                  />
                  <Truck className="h-4 w-4 text-[#F59E0B]" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {isKn ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಡೆಲಿವರಿ' : 'HyloDirect Delivery'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {isKn
                        ? 'ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರ ನಮ್ಮ ಡೆಲಿವರಿ ಪಾರ್ಟ್‌ನರ್ ಮನೆಗೆ ತಲುಪಿಸುತ್ತಾರೆ.'
                        : fulfillmentSettings.runnerNote}
                    </p>
                  </div>
                </div>
                <span className="whitespace-nowrap text-xs font-extrabold tabular-nums text-[#1E3A8A]">
                  {formatInr(systemDeliveryFee)}
                </span>
              </label>
              )}
              {store && (
                !isFulfillmentModeEnabled('STORE_DELIVERY', store, fulfillmentSettings) &&
                !isFulfillmentModeEnabled('SYSTEM_DELIVERY', store, fulfillmentSettings) &&
                !isFulfillmentModeEnabled('SELF_PICKUP', store, fulfillmentSettings)
              ) && (
                <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                  {isKn
                    ? 'ಈ ಅಂಗಡಿಗೆ ಪ್ರಸ್ತುತ ಲಭ್ಯವಿರುವ ಪೂರೈಕೆ ವಿಧಾನವಿಲ್ಲ. ಅಂಗಡಿ ಅಥವಾ ಬೆಂಬಲವನ್ನು ಸಂಪರ್ಕಿಸಿ.'
                    : 'This store currently has no enabled fulfillment mode. Contact the store or support.'}
                </p>
              )}
            </div>
          </div>

          {mode === 'SELF_PICKUP' && store && (
            <section className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4" aria-label={isKn ? 'ಪಿಕಪ್ ವಿವರಗಳು' : 'Pickup details'}>
              <h3 className="text-sm font-extrabold text-emerald-950">
                {isKn ? 'ಅಂಗಡಿಯಿಂದ ಪಿಕಪ್ ವಿವರಗಳು' : 'Store Pickup Details'}
              </h3>
              <dl className="grid gap-2 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-slate-600">{isKn ? 'ಅಂಗಡಿ' : 'Store'}</dt>
                  <dd className="font-bold text-slate-900">{activeStoreName}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">{isKn ? 'ಪಿಕಪ್ ಸಮಯ' : "Today's pickup hours / ready estimate"}</dt>
                  <dd className="font-bold text-slate-900">
                    {getTodayPickupHours(store, locale)} · ~{store.pickupPrepMinutes ?? fulfillmentSettings.defaultPickupPrepMinutes} min
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">{isKn ? 'ಅಂಗಡಿ ವಿಳಾಸ' : 'Shop address'}</dt>
                  <dd className="font-bold text-slate-900">
                    {[store.place?.addressLine, store.place?.landmark].filter(Boolean).join(', ') || (isKn ? 'ಅಂಗಡಿ ವಿಳಾಸ ಲಭ್ಯವಿಲ್ಲ' : 'Store address not provided')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">{isKn ? 'ಅಂಗಡಿ ಸಂಪರ್ಕ' : 'Store contact'}</dt>
                  <dd className="font-bold text-slate-900">{store.phone || (isKn ? 'ಲಭ್ಯವಿಲ್ಲ' : 'Not provided')}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-slate-600">{isKn ? 'ನಿಮ್ಮ ಸಂಪರ್ಕ ವಿವರಗಳು' : 'Your contact summary'}</dt>
                  <dd className="font-bold text-slate-900">{recipientName || (isKn ? 'ಗ್ರಾಹಕ' : 'Customer')} · {phone || (isKn ? 'ಫೋನ್ ನಮೂದಿಸಿ' : 'Enter phone number')}</dd>
                </div>
              </dl>
            </section>
          )}

          {/* Step 2: Contact & Address */}
          <div id="step-address" className="scroll-mt-24 space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div>
              <h2 className="text-sm font-bold text-[#1E3A8A]">
                {isKn ? 'ಹಂತ 2: ಫೋನ್ ನಂಬರ್ & ವಿಳಾಸ' : 'Step 2: Contact & Address'}
              </h2>
              <p className="text-xs text-slate-500">
                {isKn
                  ? 'ಅಂಗಡಿಯವರು ಸಂಪರ್ಕಿಸಲು ನಿಮ್ಮ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ನಂಬರ್ ನಮೂದಿಸಿ.'
                  : 'Enter your 10-digit mobile number so the store can reach you.'}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {(locationPromptVisible || deliveryLocation) && mode !== 'SELF_PICKUP' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 sm:col-span-2">
                  <p className="min-w-0 flex-1 text-xs text-blue-950">
                    {locationPromptVisible
                      ? isKn
                        ? 'ವಿಳಾಸ ಮತ್ತು ನಕ್ಷೆ ಪಿನ್ ಅನ್ನು ವೇಗವಾಗಿ ತುಂಬಲು ಸ್ಥಳ ಬಳಸಿ. ಅನುಮತಿ ನಿಮ್ಮ ಕ್ರಿಯೆಯ ನಂತರವೇ ಕೇಳಲಾಗುತ್ತದೆ.'
                        : 'Use your location to prefill the address and map pin. Your browser will ask only after you choose this.'
                      : isKn
                        ? 'ಪಿನ್ ಉಳಿಸಲಾಗಿದೆ. ಬೇಕಾದರೆ ಅದರಿಂದ ವಿಳಾಸವನ್ನು ತುಂಬಬಹುದು.'
                        : 'A location pin is ready. You can use it to prefill your address.'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {locationPromptVisible && (
                      <button
                        type="button"
                        disabled={locationBusy}
                        onClick={requestCheckoutLocation}
                        className="min-h-[44px] rounded-xl bg-[#1E3A8A] px-3.5 text-xs font-extrabold text-white disabled:opacity-50"
                      >
                        {locationBusy ? (isKn ? 'ಸ್ಥಳ ಪಡೆಯಲಾಗುತ್ತಿದೆ…' : 'Getting location…') : (isKn ? 'ನನ್ನ ಸ್ಥಳ ಬಳಸಿ' : 'Use my location')}
                      </button>
                    )}
                    {deliveryLocation && (
                      <button
                        type="button"
                        disabled={locationBusy}
                        onClick={() => void fillAddressFromPin()}
                        className="min-h-[44px] rounded-xl border border-[#1E3A8A] bg-white px-3.5 text-xs font-extrabold text-[#1E3A8A] disabled:opacity-50"
                      >
                        {isKn ? 'ಪಿನ್‌ನಿಂದ ವಿಳಾಸ ತುಂಬಿ' : 'Fill from pin'}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {user && savedAddresses.length > 0 && mode !== 'SELF_PICKUP' && (
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                  <div className="min-w-[12rem] flex-1">
                    <BrandedSelectField
                      value={selectedAddressId}
                      onChange={handleSelectAddress}
                      title={isKn ? 'ಉಳಿಸಿದ ವಿಳಾಸ ಆಯ್ಕೆಮಾಡಿ' : 'Use a saved address'}
                      aria-label={isKn ? 'ಉಳಿಸಿದ ವಿಳಾಸ ಆಯ್ಕೆಮಾಡಿ' : 'Use a saved address'}
                      options={[
                        {
                          value: '',
                          label: isKn ? 'ಹೊಸ ವಿಳಾಸ ನಮೂದಿಸಿ' : 'Enter a new address',
                        },
                        ...savedAddresses.map((saved) => ({
                          value: saved.id,
                          label: `${saved.label}: ${saved.line1} • ${saved.pincode}`,
                          searchText: `${saved.line1} ${saved.pincode}`,
                        })),
                      ]}
                      searchable
                      className="hd-field w-full px-3 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAddressId('');
                      setAddress('');
                      setLandmark('');
                      setSaveNewAddress(true);
                    }}
                    className="hd-hit-expand inline-flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-extrabold text-[#1E3A8A] hover:bg-blue-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isKn ? 'ಹೊಸದು ಸೇರಿಸಿ' : 'Add New'}</span>
                  </button>
                </div>
              )}
              {mode !== 'SELF_PICKUP' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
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
                    className="hd-field w-full px-3 text-sm"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  {mode === 'SELF_PICKUP'
                    ? isKn
                      ? 'ಪಿಕಪ್ ಸಂಪರ್ಕ ನಂಬರ್'
                      : 'Pickup Contact Number'
                    : isKn
                      ? 'ಡೆಲಿವರಿ ಸಂಪರ್ಕ ನಂಬರ್'
                      : 'Delivery Contact Number'}
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-bold text-slate-500">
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
                    className="hd-field w-full pl-11 pr-3 text-sm font-semibold tabular-nums"
                  />
                </div>
                <p className="mt-1 text-[11px] font-medium text-slate-500">
                  {isKn
                    ? 'ಈ ನಂಬರ್ ಅನ್ನು ಈ ವಿಳಾಸ / ಆರ್ಡರ್‌ಗೆ ಮಾತ್ರ ಉಳಿಸಲಾಗುತ್ತದೆ — ನಿಮ್ಮ ಖಾತೆಯ ಪ್ರಾಥಮಿಕ ಫೋನ್ ನಂಬರ್ ಬದಲಾಗುವುದಿಲ್ಲ.'
                    : 'Used only for this address & order — never changes your primary account phone.'}
                </p>
              </div>

              {/* Conditional OTP Verification ONLY When Account Phone Is Unverified */}
              {(!user || !isPhoneVerified || editingVerifiedPhone) && (
                <div id="checkout-phone-verify" className="space-y-2 sm:col-span-2">
                  <MobileOtpWidget
                    locale={locale}
                    mode={user ? 'link' : 'login'}
                    portal="customer"
                    otpEnabled={true}
                    otpProvider="firebase"
                    initialPhone={phone}
                    title={
                      isKn
                        ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲು ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ'
                        : 'Verify Mobile Number'
                    }
                    subtitle={
                      user
                        ? isKn
                          ? 'ಒಮ್ಮೆ SMS OTP ಮೂಲಕ ನಿಮ್ಮ ಖಾತೆ ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ.'
                          : "We'll send a 6-digit SMS OTP once to verify your account."
                        : isKn
                          ? 'ಕಾರ್ಟ್ ಉಳಿಸಿಕೊಂಡು ಆರ್ಡರ್ ಪೂರ್ಣಗೊಳಿಸಲು OTP ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
                          : 'Verify via SMS OTP to sign in and place your order without losing your cart.'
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
              {mode !== 'SELF_PICKUP' && (
                <div className="grid grid-cols-2 gap-2.5 sm:col-span-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {isKn ? 'ಪಿನ್‌ಕೋಡ್ *' : 'Pincode *'}
                    </label>
                    <input
                      required
                      value={pincode}
                      onChange={(e) => {
                        setPincode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        setSelectedAddressId('');
                      }}
                      placeholder="581205"
                      className="hd-field w-full px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {isKn ? 'ಹತ್ತಿರದ ಗುರುತು' : 'Landmark'}
                    </label>
                    <input
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value.slice(0, 120))}
                      placeholder={isKn ? 'ಉದಾ: ಬಸ್ ಸ್ಟ್ಯಾಂಡ್ ಹತ್ತಿರ' : 'Near Bus Stand'}
                      className="hd-field w-full px-3 text-sm"
                    />
                  </div>
                </div>
              )}
              {mode !== 'SELF_PICKUP' && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    {isKn ? 'ಮನೆ / ಬೀದಿ ವಿಳಾಸ *' : 'House / Street Address *'}
                  </label>
                  <input
                    required
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      setSelectedAddressId('');
                    }}
                    maxLength={320}
                    placeholder={
                      isKn
                        ? 'ಉದಾ: ಬಸವೇಶ್ವರ ನಗರ, 2ನೇ ಕ್ರಾಸ್, ಶಿಗ್ಗಾಂವ್'
                        : 'House / Street in Shiggaon'
                    }
                    className="hd-field w-full px-3 text-sm"
                  />

                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/75 px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <MapPin className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-emerald-950">
                          {deliveryLocation
                            ? isKn
                              ? 'ಡೆಲಿವರಿ ಸ್ಥಳ ಆಯ್ಕೆಯಾಗಿದೆ'
                              : 'Delivery Location Selected'
                            : isKn
                              ? 'ಡೆಲಿವರಿ ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ'
                              : 'Select Delivery Location'}
                        </p>
                        <p className="truncate text-[11px] font-medium text-emerald-800/85">
                          {deliveryLocation
                            ? `${activeCityLabel} ${pincode}`
                            : isKn
                              ? 'ವೇಗದ ಡೆಲಿವರಿಗಾಗಿ ನಕ್ಷೆಯಲ್ಲಿ ಸ್ಥಳ ಆಯ್ಕೆಮಾಡಿ (ಐಚ್ಛಿಕ)'
                              : 'Helps your store deliver faster (optional)'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {deliveryLocation && (
                        <button
                          type="button"
                          onClick={() => setDeliveryLocation(null)}
                          className="text-[11px] font-bold text-slate-600 hover:text-rose-600 hover:underline"
                        >
                          {isKn ? 'ತೆಗೆಯಿರಿ' : 'Clear'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setMapModalOpen(true)}
                        className="hd-hit-expand inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-extrabold text-[#1E3A8A] hover:bg-emerald-100/70"
                      >
                        <span>
                          {deliveryLocation
                            ? isKn
                              ? 'ಬದಲಿಸಿ'
                              : 'Change'
                            : isKn
                              ? 'ಸ್ಥಳ ಆಯ್ಕೆ'
                              : 'Select'}
                        </span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {user && mode !== 'SELF_PICKUP' && !selectedAddressId && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:col-span-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={saveNewAddress}
                      onChange={(e) => setSaveNewAddress(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-[#1E3A8A]"
                    />
                    <span>
                      {isKn
                        ? 'ಮುಂದಿನ ಆರ್ಡರ್‌ಗಳಿಗಾಗಿ ಈ ವಿಳಾಸವನ್ನು ಉಳಿಸಿ'
                        : 'Save this address for future orders'}
                    </span>
                  </label>
                  {saveNewAddress && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <span>{isKn ? 'ಹೆಸರು' : 'Label'}</span>
                      <input
                        value={addressLabel}
                        onChange={(e) => setAddressLabel(e.target.value.slice(0, 40))}
                        maxLength={40}
                        placeholder="Home"
                        className="hd-field h-9 w-28 px-2.5 text-xs"
                        aria-label={isKn ? 'ವಿಳಾಸದ ಹೆಸರು' : 'Address label'}
                      />
                    </label>
                  )}
                </div>
              )}
              {addressMessage && (
                <p role="status" className="text-xs font-medium text-slate-600 sm:col-span-2">
                  {addressMessage}
                </p>
              )}
            </div>
          </div>

          {error && activeStep === 2 && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}
          </div>

          {configSyncNotice && (
            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950">
              {configSyncNotice}
            </div>
          )}

          {/* Step 3: Read-Only Review Summary + Emerald Shopper Protection Card */}
          <div className={activeStep === 3 ? 'space-y-4' : 'hidden'}>
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)] sm:p-5">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-extrabold text-[#1E3A8A]">
                  {isKn ? 'ಹಂತ 3: ನಿಮ್ಮ ಆರ್ಡರ್ ಸಾರಾಂಶ' : 'Step 3: Review Your Order'}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="text-xs font-extrabold text-[#1E3A8A] hover:underline"
                >
                  {isKn ? 'ಬದಲಿಸಿ' : 'Edit details'}
                </button>
              </div>

              <dl className="grid gap-2.5 text-xs sm:grid-cols-2">
                <div>
                  <dt className="font-semibold text-slate-500">{isKn ? 'ಅಂಗಡಿ' : 'Store'}</dt>
                  <dd className="mt-0.5 flex items-center gap-1 font-extrabold text-slate-950">
                    <span>{activeStoreName}</span>
                    <BadgeCheck className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">{isKn ? 'ವಿತರಣಾ ವಿಧಾನ' : 'Fulfillment Mode'}</dt>
                  <dd className="mt-0.5 font-extrabold text-slate-950">
                    {mode === 'SELF_PICKUP'
                      ? isKn
                        ? 'ಅಂಗಡಿಯಿಂದ ಪಿಕಪ್'
                        : 'Self-Pickup at Store'
                      : mode === 'SYSTEM_DELIVERY'
                        ? isKn
                          ? 'ಹೈಲೋಡೈರೆಕ್ಟ್ ಡೆಲಿವರಿ'
                          : 'HyloDirect Delivery'
                        : isKn
                          ? 'ಅಂಗಡಿ ಮನೆ ಡೆಲಿವರಿ'
                          : 'Store Home Delivery'}
                  </dd>
                </div>
                {mode !== 'SELF_PICKUP' && (
                  <div className="sm:col-span-2">
                    <dt className="font-semibold text-slate-500">{isKn ? 'ಡೆಲಿವರಿ ವಿಳಾಸ' : 'Delivery Address'}</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {recipientName} · {fullDeliveryAddress} · {pincode}
                    </dd>
                    {deliveryLocation && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {isKn
                            ? `ಡೆಲಿವರಿ ಸ್ಥಳ ಆಯ್ಕೆಯಾಗಿದೆ · ${activeCityLabel} ${pincode}`
                            : `Delivery Location Selected · ${activeCityLabel} ${pincode}`}
                        </span>
                      </p>
                    )}
                  </div>
                )}
                <div>
                  <dt className="font-semibold text-slate-500">
                    {mode === 'SELF_PICKUP'
                      ? isKn ? 'ಪಿಕಪ್ ಸಂಪರ್ಕ' : 'Pickup Contact'
                      : isKn ? 'ಡೆಲಿವರಿ ಸಂಪರ್ಕ ನಂಬರ್' : 'Delivery Contact Number'}
                  </dt>
                  <dd className="mt-0.5 font-extrabold text-slate-950 tabular-nums">
                    +91 {effectiveDeliveryContact || verifiedUserPhone}
                  </dd>
                </div>
                {appliedCoupon?.valid && (
                  <div>
                    <dt className="font-semibold text-slate-500">{isKn ? 'ಕೂಪನ್' : 'Applied Coupon'}</dt>
                    <dd className="mt-0.5 font-extrabold text-emerald-700">
                      <span className="font-code-id">{appliedCoupon.code}</span> ·{' '}
                      {isKn ? `${formatInr(totalCouponSavings)} ಉಳಿತಾಯ` : `Saved ${formatInr(totalCouponSavings)}`}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/70 px-3">
                {cart.items.map((item) => (
                  <div key={item.storeItemId} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <span className="min-w-0 truncate font-semibold text-slate-800">
                      {item.qty}× {sanitizeCustomerDisplayLabel((isKn ? item.name.kn : item.name.en) || item.name.en, 'Product')}{' '}
                      <span className="text-slate-500">({item.unit})</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap font-bold tabular-nums text-slate-950">
                      {formatInr(item.sellingPrice * item.qty)}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Step 3: Emerald Shopper Protection Card */}
            <div className="space-y-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/75 p-4 text-xs text-emerald-950">
              <div className="flex items-center gap-2 font-extrabold">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                <span>
                  {isKn
                    ? 'ಗ್ರಾಹಕರ ಸುರಕ್ಷತೆ: ಅಂಗಡಿ ಒಪ್ಪಿದ ನಂತರವೇ ಪಾವತಿಸಿ'
                    : 'Shopper Protection: Pay After Store Accepts'}
                </span>
              </div>
              <p className="flex items-center gap-2 pl-6 font-medium text-emerald-900">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
                <span>
                  {isKn
                    ? 'ಅಂಗಡಿ ದೃಢೀಕರಿಸುವವರೆಗೆ ಯಾವುದೇ ಪಾವತಿ ಇಲ್ಲ'
                    : 'Zero payment until the store confirms'}
                </span>
              </p>
              <p className="flex items-center gap-2 pl-6 font-medium text-emerald-900">
                <Clock className="h-3.5 w-3.5 shrink-0 text-[#10B981]" aria-hidden="true" />
                <span>
                  {isKn
                    ? `${autoCancelMinutes} ನಿಮಿಷಗಳಲ್ಲಿ ಪ್ರತಿಕ್ರಿಯೆ ಇಲ್ಲದಿದ್ದರೆ ಸ್ವಯಂ ರದ್ದು`
                    : `Auto-cancels in ${autoCancelMinutes} mins if no response`}
                </span>
              </p>
            </div>
          </div>

          {/* Mobile Inline Total Breakdown (desktop uses StickySidebar) */}
          <GlowCard id="step-summary" variant="prominent" className="scroll-mt-24 space-y-2 p-4 sm:p-5 lg:hidden">
            <div className="flex justify-between gap-2 text-xs text-slate-600">
              <span>{isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ' : 'Items Subtotal'}</span>
              <span className="whitespace-nowrap font-bold tabular-nums text-slate-900">
                {formatInr(subtotal)}
              </span>
            </div>
            <div className="flex justify-between gap-2 text-xs text-slate-600">
              <span>{isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ' : 'Delivery Fee'}</span>
              <span className="whitespace-nowrap font-bold tabular-nums text-slate-900">
                {deliveryDiscountAmount > 0 ? (
                  <>
                    <span className="mr-1.5 text-slate-400 line-through">
                      {formatInr(computedDeliveryFee)}
                    </span>
                    <span className="font-extrabold text-emerald-700">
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
              <div className="flex justify-between gap-2 text-xs text-slate-600">
                <span>{isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಶುಲ್ಕ' : 'Platform Fee'}</span>
                <span className="whitespace-nowrap font-bold tabular-nums text-slate-900">
                  {formatInr(platformFeeInr)}
                </span>
              </div>
            )}
            {discountAmount > 0 && (
              <div className="space-y-0.5">
                <div className="flex justify-between gap-2 text-xs text-[#047857]">
                  <span>
                    {isKn ? 'ಕೂಪನ್ ರಿಯಾಯಿತಿ' : 'Coupon Discount'} ({appliedCoupon?.code})
                  </span>
                  <span className="whitespace-nowrap font-extrabold tabular-nums">
                    {formatInr(-discountAmount)}
                  </span>
                </div>
                {appliedCoupon?.excludedBundlesSubtotal && appliedCoupon.excludedBundlesSubtotal > 0 ? (
                  <p className="text-[11px] text-slate-500">
                    {isKn
                      ? `${formatInr(appliedCoupon.eligibleSubtotal || 0)} ಪ್ರತ್ಯೇಕ ಸಾಮಾನುಗಳಿಗೆ ಅನ್ವಯ (${formatInr(appliedCoupon.excludedBundlesSubtotal)} ಕಾಂಬೊ ಹೊರತುಪಡಿಸಿ)`
                      : `Applied on ${formatInr(appliedCoupon.eligibleSubtotal || 0)} items (${formatInr(appliedCoupon.excludedBundlesSubtotal)} combos excluded)`}
                  </p>
                ) : null}
              </div>
            )}
            <div className="flex justify-between gap-2 border-t border-slate-100 pt-2 text-sm font-extrabold text-[#1E3A8A]">
              <span>{isKn ? 'ಒಟ್ಟು ಪಾವತಿಸಬೇಕಾದ ಮೊತ್ತ' : 'Total Payable'}</span>
              <span className="whitespace-nowrap tabular-nums">{formatInr(grandTotal)}</span>
            </div>

            {error && <p role="alert" className="pt-1 text-xs font-semibold text-rose-600">{error}</p>}
          </GlowCard>
        </form>
          </div>

          <StickySidebar topOffsetClass="lg:top-20" className="hidden lg:block">
            <GlowCard variant="prominent" className="space-y-4 p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-extrabold text-[#1E3A8A]">
                  {isKn ? 'ಆರ್ಡರ್ ಸಾರಾಂಶ' : 'Order Summary'}
                </h2>
                <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                  {formatItemCount(totalCount, locale)}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>{isKn ? 'ಸಾಮಾನುಗಳ ಮೊತ್ತ' : 'Items Subtotal'}</span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-slate-900">
                    {formatInr(subtotal)}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-slate-600">
                  <span>{isKn ? 'ಡೆಲಿವರಿ ಶುಲ್ಕ' : 'Delivery Fee'}</span>
                  <span className="whitespace-nowrap font-bold tabular-nums text-slate-900">
                    {deliveryDiscountAmount > 0 ? (
                      <>
                        <span className="mr-1.5 text-slate-400 line-through">
                          {formatInr(computedDeliveryFee)}
                        </span>
                        <span className="font-extrabold text-emerald-700">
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
                  <div className="flex justify-between gap-2 text-slate-600">
                    <span>{isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಶುಲ್ಕ' : 'Platform Fee'}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums text-slate-900">
                      {formatInr(platformFeeInr)}
                    </span>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div className="space-y-0.5">
                    <div className="flex justify-between gap-2 text-[#047857]">
                      <span>{appliedCoupon?.code || 'Discount'}</span>
                      <span className="whitespace-nowrap font-extrabold tabular-nums">
                        {formatInr(-discountAmount)}
                      </span>
                    </div>
                    {appliedCoupon?.excludedBundlesSubtotal && appliedCoupon.excludedBundlesSubtotal > 0 ? (
                      <p className="text-[11px] text-slate-500">
                        {isKn
                          ? `${formatInr(appliedCoupon.eligibleSubtotal || 0)} ಸಾಮಾನುಗಳಿಗೆ ಮಾತ್ರ (ಕಾಂಬೊ ${formatInr(appliedCoupon.excludedBundlesSubtotal)} ಹೊರತುಪಡಿಸಿ)`
                          : `On ${formatInr(appliedCoupon.eligibleSubtotal || 0)} items (${formatInr(appliedCoupon.excludedBundlesSubtotal)} combos excluded)`}
                      </p>
                    ) : null}
                  </div>
                )}
                <div className="flex justify-between gap-2 border-t border-slate-100 pt-2.5 text-base font-extrabold text-[#1E3A8A]">
                  <span>{isKn ? 'ಒಟ್ಟು ಮೊತ್ತ' : 'Grand Total'}</span>
                  <span className="whitespace-nowrap tabular-nums">{formatInr(grandTotal)}</span>
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-xl bg-rose-50 p-2.5 text-xs font-semibold text-rose-600">
                  {error}
                </p>
              )}

              <StickyButton
                type={
                  !user || !isPhoneVerified || editingVerifiedPhone
                    ? 'button'
                    : activeStep === 2
                      ? 'button'
                      : 'submit'
                }
                form={
                  !user || !isPhoneVerified || editingVerifiedPhone || activeStep === 2
                    ? undefined
                    : 'checkout-order-form'
                }
                onClick={
                  !user || !isPhoneVerified || editingVerifiedPhone
                    ? () => {
                        setActiveStep(2);
                        window.setTimeout(
                          () =>
                            document
                              .getElementById('checkout-phone-verify')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                          60
                        );
                      }
                    : activeStep === 2
                      ? handleContinueToReview
                      : undefined
                }
                variant="primary"
                disabled={isStoreClosed}
                loading={submitting}
                loadingLabel={isKn ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ...' : 'Placing Order...'}
                className="w-full whitespace-nowrap text-sm text-[#F59E0B]"
              >
                {!user || !isPhoneVerified || editingVerifiedPhone
                  ? isKn
                    ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ →'
                    : 'Verify Mobile →'
                  : activeStep === 2
                    ? isKn
                      ? 'ಪರಿಶೀಲನೆಗೆ ಮುಂದುವರಿಯಿರಿ →'
                      : 'Continue to Review →'
                    : isKn
                      ? `ದೃಢೀಕರಿಸಿ & ಕಳುಹಿಸಿ · ${formatInr(grandTotal)}`
                      : `Confirm & Send Order · ${formatInr(grandTotal)}`}
              </StickyButton>

              <Link
                href={`/${locale}/store/${cart.storeId}`}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                {isKn ? 'ಖರೀದಿ ಮುಂದುವರಿಸಿ' : 'Continue Shopping'}
              </Link>
            </GlowCard>
          </StickySidebar>
        </div>
        <HyloTrustFooter locale={locale} variant="customer" compact className="mt-6" />
      </main>

      <StickyBottomBar
        visible
        className="lg:hidden"
        ariaLabel={isKn ? 'ಆರ್ಡರ್ ಕಳುಹಿಸಿ' : 'Place order action bar'}
      >
        <div className="flex items-center justify-between gap-3">
          <StickySummary
            primaryText={formatInr(grandTotal)}
            secondaryText={`${formatItemCount(totalCount, locale)} · ${mode === 'SELF_PICKUP' ? (isKn ? 'ಪಿಕಪ್' : 'Pickup') : isKn ? 'ಡೆಲಿವರಿ' : 'Delivery'}`}
            badge={totalCouponSavings > 0 ? `Saved ${formatInr(totalCouponSavings)}` : undefined}
          />
          <StickyButton
            type={
              !user || !isPhoneVerified || editingVerifiedPhone
                ? 'button'
                : activeStep === 2
                  ? 'button'
                  : 'submit'
            }
            form={
              !user || !isPhoneVerified || editingVerifiedPhone || activeStep === 2
                ? undefined
                : 'checkout-order-form'
            }
            onClick={
              !user || !isPhoneVerified || editingVerifiedPhone
                ? () => {
                    setActiveStep(2);
                    window.setTimeout(
                      () =>
                        document
                          .getElementById('checkout-phone-verify')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
                      60
                    );
                  }
                : activeStep === 2
                  ? handleContinueToReview
                  : undefined
            }
            variant="accent"
            disabled={isStoreClosed}
            loading={submitting}
            loadingLabel={isKn ? 'ಕಳುಹಿಸುತ್ತಿದೆ...' : 'Placing...'}
            className="min-w-[10.5rem] shrink-0 whitespace-nowrap"
          >
            {!user || !isPhoneVerified || editingVerifiedPhone
              ? isKn
                ? 'ಮೊಬೈಲ್ ಪರಿಶೀಲಿಸಿ →'
                : 'Verify Mobile →'
              : activeStep === 2
                ? isKn
                  ? 'ಪರಿಶೀಲಿಸಿ →'
                  : 'Continue to Review →'
                : isKn
                  ? 'ದೃಢೀಕರಿಸಿ & ಕಳುಹಿಸಿ →'
                  : 'Confirm & Send →'}
          </StickyButton>
        </div>
      </StickyBottomBar>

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
        addressQuery={address}
        pincode={pincode}
        cityId={cart?.cityId || 'shiggaon'}
        initialLocation={deliveryLocation}
        onClose={() => setMapModalOpen(false)}
        onSave={(loc, details) => {
          setDeliveryLocation(loc);
          if (details?.combinedAddressLine) setAddress(details.combinedAddressLine);
          if (details?.pincode && /^\d{6}$/.test(details.pincode)) setPincode(details.pincode);
          if (details?.labelChip) setAddressLabel(details.labelChip);
        }}
      />
    </StickyContainer>
  );
}
