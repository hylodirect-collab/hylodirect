'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clock3,
  Heart,
  HelpCircle,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  MapPin,
  Palette,
  Pencil,
  ReceiptText,
  ShieldAlert,
  ShoppingBag,
  Store,
  User as UserIcon,
} from 'lucide-react';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { CustomerReferralCard } from '@/components/customer/CustomerReferralCard';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { SmartBackgroundSelector } from '@/components/common/SmartBackgroundSelector';
import { ThemeModeSwitch } from '@/components/ui/glass-controls';
import { ConfirmModal } from '@/components/common/ConfirmModal';
import { usePublicConfig } from '@/components/common/PublicConfigProvider';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useCart } from '@/components/customer/CartProvider';
import { useWishlist } from '@/components/customer/WishlistProvider';
import { useWorkspaceNavigation } from '@/components/navigation/BackNavigationProvider';
import { SmartBackButton } from '@/components/navigation/SmartBackButton';
import { apiFetch } from '@/lib/api/client';
import { normalizeUserRoles, resolveExperienceAccess } from '@/lib/auth/rbac';
import { formatItemCount } from '@/lib/format/currency';
import { createSignInHref } from '@/lib/auth/return-to';
import {
  CUSTOMER_BG_PRESETS,
  normalizeCustomerBgTheme,
} from '@/lib/theme/smart-backgrounds';

function getInitials(name?: string | null, email?: string | null): string {
  const src = (name || email?.split('@')[0] || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

function AccountPageSkeleton() {
  return (
    <div className="min-h-[100svh] bg-[#F8FAFC] dark:bg-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <div className="h-5 w-16 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
          <div className="h-5 w-20 animate-pulse rounded-md bg-slate-200 dark:bg-slate-700" />
          <div className="h-8 w-16 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6 sm:py-5">
        <div className="h-[106px] animate-pulse rounded-3xl bg-[#1E3A8A]/90 p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="h-14 w-14 shrink-0 rounded-full bg-white/15 ring-2 ring-[#F59E0B]/60" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-36 rounded bg-white/25" />
              <div className="h-3 w-48 rounded bg-white/15" />
              <div className="h-4 w-20 rounded-full bg-white/20" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
            />
          ))}
        </div>

        <div className="min-h-[168px] animate-pulse rounded-2xl border border-[#F59E0B]/25 bg-white dark:bg-slate-900 p-4" />

        <div className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex min-h-[50px] items-center gap-3 border-b border-slate-100 dark:border-slate-800 px-3.5 py-2.5 last:border-b-0"
            >
              <div className="h-4 w-4 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-4 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

function CustomerAccountContent() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const searchParams = useSearchParams();
  const deniedWorkspace = searchParams.get('denied');
  const { user, ready: authReady, logout } = useAuthSession();
  const { totalCount: cartCount } = useCart();
  const { itemIds: wishlistIds } = useWishlist();
  const { config, customerBgOverride } = usePublicConfig();
  const wsNav = useWorkspaceNavigation();
  const [addressCount, setAddressCount] = useState<number | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const roles = user
    ? normalizeUserRoles({
        role: user.role,
        roles: user.roles,
        adminRole: user.adminRole,
        hasStore: user.hasStore,
      })
    : [];
  const experiences = user?.experiences ?? resolveExperienceAccess(roles);

  const activeThemeId =
    customerBgOverride || normalizeCustomerBgTheme(config.uiAppearance?.customerBgTheme);
  const activeThemePreset =
    CUSTOMER_BG_PRESETS.find((p) => p.id === activeThemeId) || CUSTOMER_BG_PRESETS[0];

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      router.replace(createSignInHref(locale, `/${locale}/account`));
      return;
    }
    if (!experiences.customer) return;

    let active = true;
    void apiFetch('/api/v1/customer/addresses')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { addresses?: unknown[] } | null) => {
        if (active && Array.isArray(data?.addresses)) {
          setAddressCount(data.addresses.length);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authReady, experiences.customer, locale, router, user]);

  const workspaceTiles = [
    ...(experiences.customer
      ? [
          {
            ws: 'customer' as const,
            href: `/${locale}`,
            label: isKn ? 'ಮಾರುಕಟ್ಟೆ' : 'Storefront',
            sub: isKn ? 'ಸ್ಥಳೀಯ ಖರೀದಿ' : 'Shop local',
            icon: ShoppingBag,
            tone: 'bg-amber-50 dark:bg-amber-950/40 text-[#D97706] dark:text-amber-300',
          },
        ]
      : []),
    ...(experiences.storeOwner
      ? [
          {
            ws: 'seller' as const,
            href: `/${locale}/vendor/dashboard`,
            label: isKn ? 'ಅಂಗಡಿ ಕನ್ಸೋಲ್' : 'Store Console',
            sub: isKn ? 'ಅಂಗಡಿ ನಿರ್ವಹಣೆ' : 'Manage store',
            icon: Store,
            tone: 'bg-emerald-50 dark:bg-emerald-950/40 text-[#059669] dark:text-emerald-300',
          },
        ]
      : []),
    ...(experiences.admin
      ? [
          {
            ws: 'admin' as const,
            href: `/${locale}/admin`,
            label: isKn ? 'ಅಡ್ಮಿನ್' : 'Admin',
            sub: isKn ? 'ಕನ್ಸೋಲ್' : 'Console',
            icon: LayoutGrid,
            tone: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
          },
        ]
      : []),
  ];

  const activityTiles = experiences.customer
    ? [
        {
          href: `/${locale}/orders`,
          label: isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'My Orders',
          sub: isKn ? 'ಆರ್ಡರ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಿ' : 'Track orders',
          icon: ReceiptText,
          tone: 'bg-emerald-50 dark:bg-emerald-950/40 text-[#059669] dark:text-emerald-300',
        },
        {
          href: `/${locale}/cart`,
          label: isKn ? 'ನನ್ನ ಬುಟ್ಟಿ' : 'My Cart',
          sub: cartCount > 0 ? formatItemCount(cartCount, locale) : isKn ? 'ಖಾಲಿಯಾಗಿದೆ' : 'Empty cart',
          icon: ShoppingBag,
          tone: 'bg-amber-50 dark:bg-amber-950/40 text-[#D97706] dark:text-amber-300',
        },
        {
          href: `/${locale}/wishlist?from=account`,
          label: isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist',
          sub:
            wishlistIds.length > 0
              ? isKn
                ? `${wishlistIds.length} ಉಳಿಸಲಾಗಿದೆ`
                : `${wishlistIds.length} saved`
              : isKn
                ? 'ಉಳಿಸಿದವು'
                : 'Saved items',
          icon: Heart,
          tone: 'bg-rose-50 dark:bg-rose-950/40 text-rose-500 dark:text-rose-300',
        },
        {
          href: `/${locale}/account/recently-viewed`,
          label: isKn ? 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದವು' : 'Recently Viewed',
          sub: isKn ? 'ಇತಿಹಾಸ' : 'History',
          icon: Clock3,
          tone: 'bg-blue-50 dark:bg-blue-950/45 text-[#1E3A8A] dark:text-blue-300',
        },
      ]
    : [];

  const displayName = user?.displayName || user?.email?.split('@')[0] || 'User';
  const initials = getInitials(user?.displayName, user?.email);

  if (!authReady || !user) {
    return <AccountPageSkeleton />;
  }

  return (
    <div className="min-h-[100svh] bg-[#F8FAFC] dark:bg-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      {/* Subpage Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-3.5 sm:px-6">
          <SmartBackButton
            fallbackHref={
              experiences.customer
                ? `/${locale}`
                : experiences.admin
                  ? `/${locale}/admin`
                  : `/${locale}/vendor/dashboard`
            }
            label={
              experiences.customer
                ? isKn
                  ? 'ಮಾರುಕಟ್ಟೆ'
                  : 'Market'
                : experiences.admin
                  ? isKn
                    ? 'ಅಡ್ಮಿನ್'
                    : 'Admin'
                  : isKn
                    ? 'ಕನ್ಸೋಲ್'
                    : 'Console'
            }
          />
          <span className="truncate text-sm font-extrabold text-slate-950 dark:text-slate-50">
            {isKn ? 'ಖಾತೆ' : 'Account'}
          </span>
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-3.5 py-4 sm:px-6 sm:py-5">
        {deniedWorkspace && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-800 dark:text-rose-300"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
            <span>
              {isKn
                ? 'ಆ ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ತೆರೆಯಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.'
                : 'You do not have permission to open that workspace.'}
            </span>
          </div>
        )}

        {/* Deep Navy Gradient Profile Card */}
        <section
          id="profile"
          className="scroll-mt-24 overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F2359] via-[#1E3A8A] to-[#2B4CB0] p-4 text-white shadow-[0_14px_30px_-16px_rgba(30,58,138,0.65)] sm:p-5"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg font-extrabold text-white ring-2 ring-[#F59E0B] shadow-inner">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-extrabold leading-tight sm:text-lg">
                {displayName}
              </h1>
              <p className="mt-0.5 truncate text-xs text-blue-100/90">
                {[user?.email, user?.phone ? `+91 ${user.phone}` : null]
                  .filter(Boolean)
                  .join(' • ')}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {experiences.admin && (
                  <span className="whitespace-nowrap rounded-full bg-[#F59E0B]/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-200 ring-1 ring-[#F59E0B]/40">
                    {isKn ? 'ಅಡ್ಮಿನ್' : 'Admin'}
                  </span>
                )}
                {experiences.storeOwner && (
                  <span className="whitespace-nowrap rounded-full bg-[#10B981]/25 px-2 py-0.5 text-[10px] font-extrabold text-emerald-100 ring-1 ring-[#10B981]/40">
                    {isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕ' : 'Store Owner'}
                  </span>
                )}
                {experiences.customer && (
                  <span className="whitespace-nowrap rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-extrabold text-white ring-1 ring-white/25">
                    {isKn ? 'ಗ್ರಾಹಕ' : 'Customer'}
                  </span>
                )}
              </div>
            </div>
            <Link
              href={`/${locale}/account/settings`}
              aria-label={isKn ? 'ಪ್ರೊಫೈಲ್ ಸಂಪಾದಿಸಿ' : 'Edit profile'}
              className="hd-hit-expand flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/12 text-white ring-1 ring-white/20 transition hover:bg-white/20"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 dark:bg-rose-950/40 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        {/* Your Workspaces (3-tile horizontal row, role-gated) */}
        {workspaceTiles.length > 0 && (
          <section className="space-y-2">
            <h2 className="px-0.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isKn ? 'ನಿಮ್ಮ ಕಾರ್ಯಕ್ಷೇತ್ರಗಳು' : 'Your Workspaces'}
            </h2>
            <div
              className={`grid gap-2 ${
                workspaceTiles.length >= 3
                  ? 'grid-cols-3'
                  : workspaceTiles.length === 2
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
              }`}
            >
              {workspaceTiles.map((tile) => {
                const Icon = tile.icon;
                return (
                  <Link
                    key={tile.label}
                    href={tile.href}
                    onClick={() => wsNav?.setActiveWorkspace(tile.ws)}
                    className="hd-press-card flex min-w-0 flex-col items-start gap-2 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)] transition hover:border-[#1E3A8A]/40 sm:flex-row sm:items-center sm:p-3"
                  >
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tile.tone}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50">
                        {tile.label}
                      </p>
                      <p className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        {tile.sub}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Shopping & Activity (2×2 compact grid) */}
        {activityTiles.length > 0 && (
          <section className="space-y-2">
            <h2 className="px-0.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {isKn ? 'ಶಾಪಿಂಗ್ & ಚಟುವಟಿಕೆ' : 'Shopping & Activity'}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {activityTiles.map((tile) => {
                const Icon = tile.icon;
                return (
                  <Link
                    key={tile.label}
                    href={tile.href}
                    className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)] transition hover:border-[#1E3A8A]/40 active:scale-[0.98]"
                  >
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tile.tone}`}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
                        {tile.label}
                      </p>
                      <p className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                        {tile.sub}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Soft Gold-Bordered Referral Card */}
        {experiences.customer && <CustomerReferralCard locale={locale} />}

        {/* Grouped divide-y Account Settings Card */}
        <section className="space-y-2">
          <h2 className="px-0.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isKn ? 'ಖಾತೆ ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Account Settings'}
          </h2>
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_2px_10px_-8px_rgba(15,23,42,0.14)]">
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <Link
                href={`/${locale}/account/settings`}
                className="flex min-h-[50px] items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <UserIcon className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ನನ್ನ ಪ್ರೊಫೈಲ್' : 'My Profile'}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </Link>

              {experiences.customer && (
                <Link
                  href={`/${locale}/account/addresses`}
                  className="flex min-h-[50px] items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ನನ್ನ ವಿಳಾಸಗಳು' : 'My Addresses'}
                  </span>
                  {addressCount !== null && (
                    <span className="whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {isKn ? `${addressCount} ಉಳಿಸಲಾಗಿದೆ` : `${addressCount} saved`}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </Link>
              )}

              <Link
                href={`/${locale}/account/notifications`}
                className="flex min-h-[50px] items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications'}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </Link>

              <div>
                <button
                  type="button"
                  aria-expanded={themeOpen}
                  onClick={() => setThemeOpen((prev) => !prev)}
                  className="flex min-h-[50px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Palette className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                  <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isKn ? 'ಅಪ್ಲಿಕೇಶನ್ ಥೀಮ್' : 'App Theme'}
                  </span>
                  <span className="whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isKn ? activeThemePreset.labelKn : activeThemePreset.label}
                  </span>
                  {themeOpen ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}
                </button>
                {themeOpen && (
                  <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 p-3">
                    <div className="hd-surface flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-950 dark:text-slate-50 sm:text-sm">
                          {isKn ? 'ಪ್ರದರ್ಶನ ಮೋಡ್' : 'Display Mode'}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {isKn ? 'ಬೆಳಕು ಅಥವಾ ಗಾಢ ಥೀಮ್ ಆಯ್ಕೆಮಾಡಿ' : 'Choose Light or Dark appearance'}
                        </p>
                      </div>
                      <ThemeModeSwitch locale={locale} variant="segmented" />
                    </div>
                    <SmartBackgroundSelector portal="customer" locale={locale} />
                  </div>
                )}
              </div>

              <Link
                href={`/${locale}/account/tickets`}
                className="flex min-h-[50px] items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LifeBuoy className="h-4 w-4 shrink-0 text-[#1E3A8A] dark:text-blue-300" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ನನ್ನ ದೂರು ಟಿಕೆಟ್‌ಗಳು' : 'My Tickets'}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </Link>

              <Link
                href={`/${locale}/account/help`}
                className="flex min-h-[50px] items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <HelpCircle className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span className="min-w-0 flex-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isKn ? 'ಸಹಾಯ & ಬೆಂಬಲ' : 'Help & Support'}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        {/* Rose-Outlined Sign Out */}
        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/50 px-4 text-sm font-extrabold text-rose-700 dark:text-rose-300 transition hover:bg-rose-100/80 dark:hover:bg-rose-900/50 active:scale-[0.99]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}</span>
        </button>

        <HyloTrustFooter locale={locale} variant="customer" compact />
      </main>

      {experiences.customer && (
        <CustomerBottomDock
          locale={locale}
          activeTab="account"
          user={user}
          userRole={user?.role || 'customer'}
        />
      )}

      <ConfirmModal
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        busy={signingOut}
        severity="warning"
        title={isKn ? 'HyloDirect ನಿಂದ ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out of HyloDirect?'}
        entityName={user?.displayName || user?.email || undefined}
        description={
          isKn
            ? 'ಈ ಸಾಧನದಲ್ಲಿ ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಸೆಷನ್ ಕೊನೆಗೊಳ್ಳುತ್ತದೆ.'
            : 'Your secure session will end on this device.'
        }
        confirmLabel={isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
        cancelLabel={isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
        onConfirm={async () => {
          setSigningOut(true);
          try {
            await logout();
            if (typeof window !== 'undefined') {
              window.sessionStorage.setItem('hylodirect_logout_notice', '1');
            }
            setLogoutConfirmOpen(false);
            router.replace(`/${locale}`);
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Unable to sign out.');
          } finally {
            setSigningOut(false);
          }
        }}
      />
    </div>
  );
}

export default function CustomerAccountPage() {
  return (
    <Suspense fallback={<AccountPageSkeleton />}>
      <CustomerAccountContent />
    </Suspense>
  );
}
