import type { StoreProfile } from '@/types/catalog';
import type { StorefrontDisplayTemplate, TemplateAccentToken } from '@/lib/store/display-templates';
import type { StoreThemeConfig } from '@/types/phase4';

export type PendingChangesStatus = 'none' | 'pending_admin_approval' | 'changes_requested';

export interface StorePendingChangesMeta {
  status: PendingChangesStatus;
  submittedAt?: string;
  submittedBy?: string;
  submittedByEmail?: string;
  changeCount?: number;
  changedFields?: string[];
  adminNote?: string;
  reviewedAt?: string;
  reviewedByEmail?: string;
}

export interface StorePreviewDraft {
  name?: { en?: string; kn?: string };
  storeCategory?: string;
  phone?: string;
  upiId?: string;
  upiQrImageUrl?: string;
  cityId?: string;
  pincodes?: string[];
  place?: {
    addressLine?: string;
    landmark?: string;
    openingHours?: string;
    googleMapsUrl?: string;
  };
  hasOwnDelivery?: boolean;
  minOrderValue?: number;
  deliveryFee?: number;
  freeDeliveryMinCart?: number;
  pickupPrepMinutes?: number;
  logoUrl?: string;
  bannerUrl?: string;
  displayTemplate?: StorefrontDisplayTemplate;
  templateAccent?: TemplateAccentToken;
  theme?: Partial<StoreThemeConfig> | null;
  savedAt?: string;
}

export interface PendingFieldDiffEntry {
  key: string;
  label: string;
  currentValue: string;
  requestedValue: string;
  isImage?: boolean;
  imageKind?: 'logo' | 'banner';
  currentUrl?: string;
  requestedUrl?: string;
}

export function getPreviewStorageKey(storeId: string): string {
  return `hylodirect_preview_${storeId}`;
}

export function saveStorePreviewDraft(storeId: string, draft: StorePreviewDraft): void {
  if (typeof window === 'undefined' || !storeId) return;
  try {
    window.sessionStorage.setItem(getPreviewStorageKey(storeId), JSON.stringify(draft));
  } catch {
    // Ignore sessionStorage quota/privacy errors
  }
}

export function readStorePreviewDraft(storeId: string): StorePreviewDraft | null {
  if (typeof window === 'undefined' || !storeId) return null;
  try {
    const raw = window.sessionStorage.getItem(getPreviewStorageKey(storeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as StorePreviewDraft;
  } catch {
    return null;
  }
}

export function clearStorePreviewDraft(storeId: string): void {
  if (typeof window === 'undefined' || !storeId) return;
  try {
    window.sessionStorage.removeItem(getPreviewStorageKey(storeId));
  } catch {
    // Ignore storage errors
  }
}

export function hasActivePendingChanges(
  store:
    | {
        hasPendingChanges?: unknown;
        pendingChanges?: unknown;
      }
    | null
    | undefined
): boolean {
  if (!store || store.hasPendingChanges !== true) return false;
  if (!store.pendingChanges || typeof store.pendingChanges !== 'object' || Array.isArray(store.pendingChanges)) {
    return false;
  }
  return Object.keys(store.pendingChanges as Record<string, unknown>).length > 0;
}

export function mergeStoreWithChanges(
  baseStore: StoreProfile,
  overlay: Record<string, unknown> | StorePreviewDraft | null | undefined
): StoreProfile {
  if (!overlay || typeof overlay !== 'object') return baseStore;
  const src = overlay as Record<string, unknown>;
  const overlayName =
    src.name && typeof src.name === 'object' ? (src.name as { en?: string; kn?: string }) : null;
  const overlayPlace =
    src.place && typeof src.place === 'object' ? (src.place as Record<string, unknown>) : null;
  const overlayBank =
    src.bankDetails && typeof src.bankDetails === 'object'
      ? (src.bankDetails as StoreProfile['bankDetails'])
      : undefined;

  return {
    ...baseStore,
    ...(typeof src.storeCategory === 'string' ? { storeCategory: src.storeCategory } : {}),
    ...(typeof src.phone === 'string' ? { phone: src.phone } : {}),
    ...(typeof src.upiId === 'string' ? { upiId: src.upiId } : {}),
    ...(typeof src.upiQrImageUrl === 'string' ? { upiQrImageUrl: src.upiQrImageUrl } : {}),
    ...(typeof src.cityId === 'string' ? { cityId: src.cityId } : {}),
    ...(Array.isArray(src.pincodes)
      ? { pincodes: src.pincodes.filter((p): p is string => typeof p === 'string') }
      : {}),
    ...(typeof src.hasOwnDelivery === 'boolean' ? { hasOwnDelivery: src.hasOwnDelivery } : {}),
    ...(typeof src.systemDeliveryEnabled === 'boolean'
      ? { systemDeliveryEnabled: src.systemDeliveryEnabled }
      : {}),
    ...(typeof src.selfPickupEnabled === 'boolean' ? { selfPickupEnabled: src.selfPickupEnabled } : {}),
    ...(typeof src.minOrderValue === 'number' && Number.isFinite(src.minOrderValue)
      ? { minOrderValue: src.minOrderValue }
      : {}),
    ...(typeof src.deliveryFee === 'number' && Number.isFinite(src.deliveryFee)
      ? { deliveryFee: src.deliveryFee }
      : {}),
    ...(typeof src.freeDeliveryMinCart === 'number' && Number.isFinite(src.freeDeliveryMinCart)
      ? { freeDeliveryMinCart: src.freeDeliveryMinCart }
      : {}),
    ...(typeof src.pickupPrepMinutes === 'number' && Number.isFinite(src.pickupPrepMinutes)
      ? { pickupPrepMinutes: src.pickupPrepMinutes }
      : {}),
    ...(typeof src.closedNote === 'string' ? { closedNote: src.closedNote } : {}),
    ...(typeof src.logoUrl === 'string' ? { logoUrl: src.logoUrl } : {}),
    ...(typeof src.bannerUrl === 'string' ? { bannerUrl: src.bannerUrl } : {}),
    ...(typeof src.displayTemplate === 'string'
      ? { displayTemplate: src.displayTemplate as StorefrontDisplayTemplate }
      : {}),
    ...(typeof src.templateAccent === 'string'
      ? { templateAccent: src.templateAccent as TemplateAccentToken }
      : {}),
    ...(src.theme && typeof src.theme === 'object'
      ? {
          theme: {
            ...(baseStore.theme || {}),
            ...(src.theme as Partial<StoreThemeConfig>),
          } as StoreThemeConfig,
        }
      : {}),
    ...(overlayBank ? { bankDetails: overlayBank } : {}),
    name: overlayName
      ? {
          en: typeof overlayName.en === 'string' ? overlayName.en : baseStore.name?.en || '',
          kn: typeof overlayName.kn === 'string' ? overlayName.kn : baseStore.name?.kn || '',
        }
      : baseStore.name,
    place: overlayPlace
      ? ({
          ...baseStore.place,
          ...overlayPlace,
        } as StoreProfile['place'])
      : baseStore.place,
  };
}

export function formatStoreTimestamp(iso: string | null | undefined, locale: 'en' | 'kn' = 'en'): string {
  if (!iso || typeof iso !== 'string') return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'kn' ? 'kn-IN' : 'en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleString(locale === 'kn' ? 'kn-IN' : 'en-IN');
  }
}

function formatTextVal(val: unknown, emptyLabel = '—'): string {
  if (val === null || val === undefined) return emptyLabel;
  if (typeof val === 'boolean') return val ? 'Enabled' : 'Disabled';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : emptyLabel;
  const str = String(val).trim();
  return str || emptyLabel;
}

function formatInrVal(val: unknown): string {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `₹${n}`;
}

function formatBankSummary(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return '—';
  const b = raw as Record<string, unknown>;
  const parts = [
    typeof b.accountHolderName === 'string' ? b.accountHolderName.trim() : '',
    typeof b.bankName === 'string' ? b.bankName.trim() : '',
    typeof b.accountNumberMasked === 'string' ? b.accountNumberMasked.trim() : '',
    typeof b.ifsc === 'string'
      ? b.ifsc.trim()
      : typeof b.ifscCode === 'string'
        ? b.ifscCode.trim()
        : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' • ') : '—';
}

export function buildPendingDiffEntries(
  liveStore: Record<string, unknown>,
  pendingChanges: Record<string, unknown> | null | undefined
): PendingFieldDiffEntry[] {
  if (!pendingChanges || typeof pendingChanges !== 'object') return [];
  const entries: PendingFieldDiffEntry[] = [];

  const liveName =
    liveStore.name && typeof liveStore.name === 'object'
      ? (liveStore.name as Record<string, unknown>)
      : {};
  const livePlace =
    liveStore.place && typeof liveStore.place === 'object'
      ? (liveStore.place as Record<string, unknown>)
      : {};

  const pushIfChanged = (key: string, label: string, cur: string, req: string) => {
    if (cur !== req) {
      entries.push({ key, label, currentValue: cur, requestedValue: req });
    }
  };

  if (pendingChanges.name && typeof pendingChanges.name === 'object') {
    const reqName = pendingChanges.name as Record<string, unknown>;
    if ('en' in reqName) {
      pushIfChanged('name.en', 'Shop Name (English)', formatTextVal(liveName.en), formatTextVal(reqName.en));
    }
    if ('kn' in reqName) {
      pushIfChanged('name.kn', 'Shop Name (Kannada)', formatTextVal(liveName.kn), formatTextVal(reqName.kn));
    }
  }

  if ('storeCategory' in pendingChanges) {
    pushIfChanged(
      'storeCategory',
      'Category',
      formatTextVal(liveStore.storeCategory),
      formatTextVal(pendingChanges.storeCategory)
    );
  }
  if ('phone' in pendingChanges) {
    pushIfChanged('phone', 'Phone / WhatsApp', formatTextVal(liveStore.phone), formatTextVal(pendingChanges.phone));
  }
  if ('cityId' in pendingChanges) {
    pushIfChanged('cityId', 'Operating City', formatTextVal(liveStore.cityId), formatTextVal(pendingChanges.cityId));
  }
  if ('pincodes' in pendingChanges) {
    pushIfChanged(
      'pincodes',
      'Delivery Pincodes',
      formatTextVal(liveStore.pincodes),
      formatTextVal(pendingChanges.pincodes)
    );
  }

  if (pendingChanges.place && typeof pendingChanges.place === 'object') {
    const reqPlace = pendingChanges.place as Record<string, unknown>;
    if ('addressLine' in reqPlace) {
      pushIfChanged(
        'place.addressLine',
        'Address',
        formatTextVal(livePlace.addressLine ?? liveStore.addressLine),
        formatTextVal(reqPlace.addressLine)
      );
    }
    if ('landmark' in reqPlace) {
      pushIfChanged(
        'place.landmark',
        'Nearby Landmark',
        formatTextVal(livePlace.landmark),
        formatTextVal(reqPlace.landmark)
      );
    }
    if ('openingHours' in reqPlace) {
      pushIfChanged(
        'place.openingHours',
        'Opening Hours',
        formatTextVal(livePlace.openingHours),
        formatTextVal(reqPlace.openingHours)
      );
    }
    if ('googleMapsUrl' in reqPlace) {
      pushIfChanged(
        'place.googleMapsUrl',
        'Google Maps Link',
        formatTextVal(livePlace.googleMapsUrl),
        formatTextVal(reqPlace.googleMapsUrl)
      );
    }
  }

  if ('upiId' in pendingChanges) {
    pushIfChanged('upiId', 'UPI ID', formatTextVal(liveStore.upiId), formatTextVal(pendingChanges.upiId));
  }
  if ('hasOwnDelivery' in pendingChanges) {
    pushIfChanged(
      'hasOwnDelivery',
      'Own Store Delivery',
      formatTextVal(Boolean(liveStore.hasOwnDelivery)),
      formatTextVal(Boolean(pendingChanges.hasOwnDelivery))
    );
  }
  if ('deliveryFee' in pendingChanges) {
    pushIfChanged(
      'deliveryFee',
      'Delivery Fee',
      formatInrVal(liveStore.deliveryFee ?? 0),
      formatInrVal(pendingChanges.deliveryFee)
    );
  }
  if ('freeDeliveryMinCart' in pendingChanges) {
    pushIfChanged(
      'freeDeliveryMinCart',
      'Free Delivery Above',
      formatInrVal(liveStore.freeDeliveryMinCart ?? 0),
      formatInrVal(pendingChanges.freeDeliveryMinCart)
    );
  }
  if ('minOrderValue' in pendingChanges) {
    pushIfChanged(
      'minOrderValue',
      'Min Order',
      formatInrVal(liveStore.minOrderValue ?? 0),
      formatInrVal(pendingChanges.minOrderValue)
    );
  }
  if ('pickupPrepMinutes' in pendingChanges) {
    pushIfChanged(
      'pickupPrepMinutes',
      'Pickup Prep Time',
      `${Number(liveStore.pickupPrepMinutes ?? 15)} mins`,
      `${Number(pendingChanges.pickupPrepMinutes ?? 15)} mins`
    );
  }
  if ('selfPickupEnabled' in pendingChanges) {
    pushIfChanged(
      'selfPickupEnabled',
      'Self-Pickup',
      formatTextVal(liveStore.selfPickupEnabled !== false),
      formatTextVal(Boolean(pendingChanges.selfPickupEnabled))
    );
  }
  if ('systemDeliveryEnabled' in pendingChanges) {
    pushIfChanged(
      'systemDeliveryEnabled',
      'Runner Delivery',
      formatTextVal(Boolean(liveStore.systemDeliveryEnabled)),
      formatTextVal(Boolean(pendingChanges.systemDeliveryEnabled))
    );
  }
  if ('closedNote' in pendingChanges) {
    pushIfChanged(
      'closedNote',
      'Closed / Status Note',
      formatTextVal(liveStore.closedNote),
      formatTextVal(pendingChanges.closedNote)
    );
  }
  if ('bankDetails' in pendingChanges) {
    pushIfChanged(
      'bankDetails',
      'Bank Details',
      formatBankSummary(liveStore.bankDetails),
      formatBankSummary(pendingChanges.bankDetails)
    );
  }

  const liveThemeForImg =
    liveStore.theme && typeof liveStore.theme === 'object'
      ? (liveStore.theme as Record<string, unknown>)
      : {};

  const liveLogo =
    (typeof liveStore.logoUrl === 'string' && liveStore.logoUrl.trim()) ||
    (typeof liveThemeForImg.logoUrl === 'string' && liveThemeForImg.logoUrl.trim()) ||
    '';
  if ('logoUrl' in pendingChanges) {
    const reqLogo = typeof pendingChanges.logoUrl === 'string' ? pendingChanges.logoUrl.trim() : '';
    if (liveLogo !== reqLogo && (liveLogo || reqLogo)) {
      entries.push({
        key: 'logoUrl',
        label: 'Store Logo',
        currentValue: liveLogo ? 'Current image' : 'No logo',
        requestedValue: reqLogo ? 'New image uploaded' : 'Removed',
        isImage: true,
        imageKind: 'logo',
        currentUrl: liveLogo,
        requestedUrl: reqLogo,
      });
    }
  }

  if ('upiQrImageUrl' in pendingChanges) {
    const liveQr = typeof liveStore.upiQrImageUrl === 'string' ? liveStore.upiQrImageUrl.trim() : '';
    const reqQr =
      typeof pendingChanges.upiQrImageUrl === 'string' ? pendingChanges.upiQrImageUrl.trim() : '';
    if (liveQr !== reqQr && (liveQr || reqQr)) {
      entries.push({
        key: 'upiQrImageUrl',
        label: 'Shop UPI QR',
        currentValue: liveQr ? 'Current QR' : 'No QR',
        requestedValue: reqQr ? 'New QR uploaded' : 'Removed',
        isImage: true,
        imageKind: 'logo',
        currentUrl: liveQr,
        requestedUrl: reqQr,
      });
    }
  }

  if ('displayTemplate' in pendingChanges) {
    pushIfChanged(
      'displayTemplate',
      'Display Template',
      formatTextVal(liveStore.displayTemplate || 'bazaar_grid'),
      formatTextVal(pendingChanges.displayTemplate)
    );
  }
  if ('templateAccent' in pendingChanges) {
    pushIfChanged(
      'templateAccent',
      'Template Accent',
      formatTextVal(liveStore.templateAccent || 'navy'),
      formatTextVal(pendingChanges.templateAccent)
    );
  }
  if (pendingChanges.theme && typeof pendingChanges.theme === 'object') {
    const liveTheme =
      liveStore.theme && typeof liveStore.theme === 'object'
        ? (liveStore.theme as Record<string, unknown>)
        : {};
    const reqTheme = pendingChanges.theme as Record<string, unknown>;
    if ('presetId' in reqTheme || 'accentHex' in reqTheme) {
      pushIfChanged(
        'theme.accentHex',
        'Theme Accent',
        `${formatTextVal(liveTheme.presetId, 'default')} (${formatTextVal(liveTheme.accentHex, '#1E3A8A')})`,
        `${formatTextVal(reqTheme.presetId, 'default')} (${formatTextVal(reqTheme.accentHex, '#1E3A8A')})`
      );
    }
    if ('tagline' in reqTheme) {
      pushIfChanged('theme.tagline', 'Store Tagline', formatTextVal(liveTheme.tagline), formatTextVal(reqTheme.tagline));
    }
    if ('story' in reqTheme) {
      pushIfChanged('theme.story', 'Store Story', formatTextVal(liveTheme.story), formatTextVal(reqTheme.story));
    }
    if ('fontPreset' in reqTheme) {
      pushIfChanged('theme.fontPreset', 'Theme Font', formatTextVal(liveTheme.fontPreset), formatTextVal(reqTheme.fontPreset));
    }
    if ('highlightBadges' in reqTheme) {
      pushIfChanged(
        'theme.highlightBadges',
        'Highlight Badges',
        formatTextVal(liveTheme.highlightBadges),
        formatTextVal(reqTheme.highlightBadges)
      );
    }
  }

  // Fallback for any unexpected custom pending key not explicitly mapped above
  const knownKeys = new Set([
    'name',
    'storeCategory',
    'phone',
    'phoneNormalized',
    'ownerPhone',
    'ownerUid',
    'ownerEmail',
    'updatedAt',
    'storeVersion',
    'cityId',
    'pincodes',
    'place',
    'upiId',
    'upiQrImageUrl',
    'hasOwnDelivery',
    'deliveryFee',
    'freeDeliveryMinCart',
    'minOrderValue',
    'pickupPrepMinutes',
    'selfPickupEnabled',
    'systemDeliveryEnabled',
    'closedNote',
    'bankDetails',
    'logoUrl',
    'bannerUrl',
    'displayTemplate',
    'templateAccent',
    'theme',
  ]);
  for (const [k, v] of Object.entries(pendingChanges)) {
    if (knownKeys.has(k)) continue;
    const cur = typeof liveStore[k] === 'object' ? JSON.stringify(liveStore[k] ?? null) : formatTextVal(liveStore[k]);
    const req = typeof v === 'object' ? JSON.stringify(v ?? null) : formatTextVal(v);
    pushIfChanged(k, k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), cur, req);
  }

  return entries;
}
