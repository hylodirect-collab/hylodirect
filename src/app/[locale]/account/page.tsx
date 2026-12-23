'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Clock3,
  CreditCard,
  Heart,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ReceiptText,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  User as UserIcon,
} from 'lucide-react';
import { SectionHeading } from '@/components/common/BrandUI';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { CustomerReferralCard } from '@/components/customer/CustomerReferralCard';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { SmartBackgroundSelector } from '@/components/common/SmartBackgroundSelector';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useWishlist } from '@/components/customer/WishlistProvider';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { apiFetch } from '@/lib/api/client';
import { normalizeUserRoles, resolveExperienceAccess } from '@/lib/auth/rbac';
import { HyloAsset } from '@/components/common/HyloBrandAssets';
import { createSignInHref } from '@/lib/auth/return-to';

type Tile = {
  href: string;
  label: string;
  description: string;
  icon: typeof ReceiptText;
  tone: 'blue' | 'amber' | 'rose' | 'emerald' | 'slate';
  badge?: string;
};

function CustomerAccountContent() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const searchParams = useSearchParams();
  const deniedWorkspace = searchParams.get('denied');
  const { user, ready: authReady, logout } = useAuthSession();
  const { itemIds: wishlistIds } = useWishlist();
  const [addressCount, setAddressCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const dismissLogoutConfirm = useBackDismiss(logoutConfirmOpen, () => setLogoutConfirmOpen(false));

  const roles = user
    ? normalizeUserRoles({
        role: user.role,
        roles: user.roles,
        adminRole: user.adminRole,
        hasStore: user.hasStore,
      })
    : [];
  const experiences = user?.experiences ?? resolveExperienceAccess(roles);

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

  const experienceTiles: Tile[] = [
    ...(experiences.customer
      ? [
          {
            href: `/${locale}`,
            label: isKn ? 'ಗ್ರಾಹಕ ಮಾರುಕಟ್ಟೆ (ಶಾಪಿಂಗ್)' : 'Customer Storefront',
            description: isKn
              ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳು, ಡೀಲ್‌ಗಳು ಮತ್ತು ಉತ್ಪನ್ನಗಳನ್ನು ಖರೀದಿಸಿ'
              : 'Browse local stores, deals & shop without re-login',
            icon: ShoppingBag,
            tone: 'amber' as const,
          },
        ]
      : []),
    ...(experiences.storeOwner
      ? [
          {
            href: `/${locale}/vendor/dashboard`,
            label: isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕರ ಕನ್ಸೋಲ್' : 'Store Owner Console',
            description: isKn
              ? 'ನಿಮ್ಮ ಅಂಗಡಿ, ಸ್ಟಾಕ್, ಆರ್ಡರ್ ಮತ್ತು ಪಾವತಿಗಳನ್ನು ನಿರ್ವಹಿಸಿ'
              : 'Manage your store, inventory, orders & fulfillment',
            icon: Store,
            tone: 'emerald' as const,
          },
        ]
      : []),
    ...(experiences.admin
      ? [
          {
            href: `/${locale}/admin`,
            label: isKn ? 'ಅಡ್ಮಿನ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' : 'Admin Dashboard',
            description: isKn
              ? 'ನಗರಗಳು, ಅಂಗಡಿಗಳು, ಬಳಕೆದಾರರು, ಆಫರ್‌ಗಳು ಮತ್ತು ವಿಮರ್ಶೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ'
              : 'Manage towns, store approvals, users, catalog & offers',
            icon: LayoutDashboard,
            tone: 'blue' as const,
          },
        ]
      : []),
  ];

  const shoppingTiles: Tile[] = experiences.customer
    ? [
        {
          href: `/${locale}/orders`,
          label: isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'My Orders',
          description: isKn ? 'ಪ್ರಸ್ತುತ ಮತ್ತು ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ' : 'Track current and previous orders',
          icon: ReceiptText,
          tone: 'emerald',
        },
        {
          href: `/${locale}/cart`,
          label: isKn ? 'ನನ್ನ ಬುಟ್ಟಿ' : 'My Cart',
          description: isKn ? 'ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ' : 'Review products and totals',
          icon: ShoppingBag,
          tone: 'amber',
        },
        {
          href: `/${locale}/wishlist?from=account`,
          label: isKn ? 'ನನ್ನ ಇಚ್ಛಾಪಟ್ಟಿ (ಉಳಿಸಿದವು)' : 'Wishlist (Saved Items)',
          description:
            wishlistIds.length > 0
              ? isKn
                ? `${wishlistIds.length} ಉಳಿಸಿದ ಉತ್ಪನ್ನಗಳು`
                : `${wishlistIds.length} saved ${wishlistIds.length === 1 ? 'item' : 'items'}`
              : isKn
                ? 'ಉಳಿಸಿದ ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ'
                : 'View your saved products',
          icon: Heart,
          tone: 'rose',
          badge: wishlistIds.length > 0 ? String(wishlistIds.length) : undefined,
        },
        {
          href: `/${locale}/account/recently-viewed`,
          label: isKn ? 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದ್ದೆ' : 'Recently Viewed',
          description: isKn ? 'ಇತ್ತೀಚೆಗಿನ ಉತ್ಪನ್ನಗಳ ಪಟ್ಟಿಗೆ ಹಿಂತಿರುಗಿ' : 'Return to recently viewed products',
          icon: Clock3,
          tone: 'blue',
        },
      ]
    : [];

  const managementTiles: Tile[] = [
    {
      href: `/${locale}/account#profile`,
      label: isKn ? 'ನನ್ನ ಪ್ರೊಫೈಲ್' : 'My Profile',
      description: isKn ? 'ಖಾತೆ ವಿವರಗಳನ್ನು ನೋಡಿ' : 'View account details',
      icon: UserIcon,
      tone: 'blue',
    },
    ...(experiences.customer
      ? [
          {
            href: `/${locale}/account/addresses`,
            label: isKn ? 'ನನ್ನ ವಿಳಾಸಗಳು' : 'My Addresses',
            description:
              addressCount !== null
                ? isKn
                  ? `${addressCount} ಉಳಿಸಿದ ವಿಳಾಸಗಳು • ನಿರ್ವಹಿಸಿ`
                  : `${addressCount} saved address${addressCount === 1 ? '' : 'es'} • Manage`
                : isKn
                  ? 'ಡೆಲಿವರಿ ವಿಳಾಸಗಳನ್ನು ನಿರ್ವಹಿಸಿ'
                  : 'Manage delivery addresses',
            icon: MapPin,
            tone: 'emerald' as const,
          },
        ]
      : []),
    {
      href: `/${locale}/account/notifications`,
      label: isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications',
      description: isKn ? 'ಆರ್ಡರ್ ಮತ್ತು ಖಾತೆ ನವೀಕರಣಗಳು' : 'Order and account updates',
      icon: Bell,
      tone: 'amber',
    },
    {
      href: `/${locale}/account/settings`,
      label: isKn ? 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Settings',
      description: isKn ? 'ಭಾಷೆ ಮತ್ತು ಖಾತೆ ಆಯ್ಕೆಗಳು' : 'Language and account preferences',
      icon: Settings,
      tone: 'slate',
    },
  ];

  const helpTiles: Tile[] = [
    {
      href: `/${locale}/account/help`,
      label: isKn ? 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' : 'Help & Support',
      description: isKn ? 'ನಂಬಿಕೆಯಿಂದ ಸಹಾಯ ಪಡೆಯಿರಿ' : 'Get help with your account',
      icon: HelpCircle,
      tone: 'blue',
    },
    {
      href: `/${locale}/account/contact`,
      label: isKn ? 'ನಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಿ' : 'Contact Us',
      description: isKn ? 'ತಂಡವನ್ನು ಸಂಪರ್ಕಿಸಿ' : 'Reach the Hylodirect team',
      icon: MessageCircle,
      tone: 'emerald',
    },
    {
      href: `/${locale}/account/faq`,
      label: isKn ? 'ಪದೇ ಪದೇ ಪ್ರಶ್ನೆಗಳು' : 'Frequently Asked Questions',
      description: isKn ? 'ತ್ವರಿತ ಉತ್ತರಗಳನ್ನು ನೋಡಿ' : 'Find quick answers',
      icon: CreditCard,
      tone: 'amber',
    },
    {
      href: `/${locale}/account/privacy`,
      label: isKn ? 'ಗೌಪ್ಯತಾ ನೀತಿ' : 'Privacy Policy',
      description: isKn ? 'ನಿಮ್ಮ ಡೇಟಾ ರಕ್ಷಣೆಯ ವಿಧಾನ' : 'How your data is protected',
      icon: ShieldCheck,
      tone: 'slate',
    },
    {
      href: `/${locale}/account/terms`,
      label: isKn ? 'ನಿಬಂಧನೆಗಳು ಮತ್ತು ಷರತ್ತುಗಳು' : 'Terms & Conditions',
      description: isKn ? 'ಸೇವಾ ನಿಯಮಗಳನ್ನು ನೋಡಿ' : 'Review service terms',
      icon: Scale,
      tone: 'rose',
    },
  ];

  const renderTiles = (tiles: Tile[]) => (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {tiles.map((tile) => {
        const Icon = tile.icon;
        const toneClasses = {
          blue: 'bg-blue-50 text-[#1E3A8A]',
          amber: 'bg-amber-50 text-amber-700',
          rose: 'bg-rose-50 text-rose-700',
          emerald: 'bg-emerald-50 text-emerald-700',
          slate: 'bg-slate-100 text-slate-700',
        }[tile.tone];
        return (
          <Link
            key={tile.label}
            href={tile.href}
            className="group hd-elevation-card flex min-h-[60px] items-center gap-3 rounded-2xl border border-slate-200/90 bg-white px-3 py-2.5 transition hover:border-[#1E3A8A]/35 active:scale-[0.99]"
          >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${toneClasses}`}>
              <Icon className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-extrabold leading-tight text-slate-900">
                {tile.label}
              </h3>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                {tile.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {tile.badge && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-extrabold text-rose-700 tabular-nums">
                  {tile.badge}
                </span>
              )}
              <ChevronRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#1E3A8A]" aria-hidden="true" />
            </div>
          </Link>
        );
      })}
    </div>
  );

  return (
    <div className="hd-smart-bg min-h-screen pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4">
          <Link
            href={experiences.customer ? `/${locale}` : experiences.admin ? `/${locale}/admin` : `/${locale}/vendor/dashboard`}
            className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap text-xs font-bold text-[#1E3A8A]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            {experiences.customer
              ? isKn ? 'ಮುಖಪುಟ' : 'Back to market'
              : experiences.admin
                ? isKn ? 'ಅಡ್ಮಿನ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್' : 'Back to Admin'
                : isKn ? 'ಅಂಗಡಿ ಕನ್ಸೋಲ್' : 'Back to Store Console'}
          </Link>
          <LanguageSwitcher compact />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-3.5 py-4 sm:space-y-6 sm:px-6 sm:py-5">
        {deniedWorkspace && (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
            <span>
              {isKn
                ? 'ಆ ಕಾರ್ಯಕ್ಷೇತ್ರವನ್ನು ತೆರೆಯಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.'
                : 'You do not have permission to open that workspace.'}
            </span>
          </div>
        )}

        <section
          id="profile"
          className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <HyloAsset
                kind="default-avatar"
                alt={isKn ? 'ಪ್ರೊಫೈಲ್ ಚಿತ್ರ' : 'Profile'}
                className="h-14 w-14 rounded-2xl"
              />
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-bold text-[#F59E0B]">
                    {isKn ? 'ನಿಮ್ಮ ಖಾತೆ' : 'Your account'}
                  </p>
                  {experiences.admin && (
                    <span className="rounded-full bg-[#1E3A8A] px-2 py-0.5 text-xs font-extrabold text-[#F59E0B]">
                      {isKn ? 'ಅಡ್ಮಿನ್' : 'Admin'}
                    </span>
                  )}
                  {experiences.storeOwner && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-800">
                      {isKn ? 'ಅಂಗಡಿ ಮಾಲೀಕ' : 'Store Owner'}
                    </span>
                  )}
                  {experiences.customer && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-900">
                      {isKn ? 'ಗ್ರಾಹಕ' : 'Customer'}
                    </span>
                  )}
                </div>
                <h1 className="mt-0.5 text-xl font-extrabold text-slate-950">
                  {isKn ? 'ನಮಸ್ಕಾರ' : 'Hello'},{' '}
                  {user?.displayName || user?.email?.split('@')[0] || 'User'}
                </h1>
              </div>
            </div>
            <div className="min-w-0 space-y-1 text-xs text-slate-600">
              {user?.email && (
                <p className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5" />
                  {user.email}
                </p>
              )}
              {user?.phone && (
                <p className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5" />
                  +91 {user.phone}
                </p>
              )}
            </div>
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </p>
        )}

        {experienceTiles.length > 0 && (
          <section className="space-y-3">
            <SectionHeading
              title={isKn ? 'ನಿಮ್ಮ ಅನುಭವಗಳು ಮತ್ತು ಪಾತ್ರಗಳು' : 'Your Hylodirect Experiences'}
              eyebrow={isKn ? 'ಅನುಮತಿಸಲಾದ ಪೋರ್ಟಲ್‌ಗಳು' : 'Authorized workspaces'}
            />
            {renderTiles(experienceTiles)}
          </section>
        )}

        {shoppingTiles.length > 0 && (
          <section className="space-y-3">
            <SectionHeading
              title={isKn ? 'ಷಾಪಿಂಗ್ ಮತ್ತು ಆರ್ಡರ್‌ಗಳು' : 'Shopping & Orders'}
              eyebrow={isKn ? 'ಯಶಸ್ವಿ ಖರೀದಿ' : 'Your activity'}
            />
            {renderTiles(shoppingTiles)}
          </section>
        )}

        {experiences.customer && <CustomerReferralCard locale={locale} />}

        <section className="space-y-3">
          <SectionHeading
            title={isKn ? 'ಖಾತೆ ನಿರ್ವಹಣೆ' : 'Account Management'}
            eyebrow={isKn ? 'ವೈಯಕ್ತಿಕ ವಿವರಗಳು' : 'Personal details'}
          />
          {renderTiles(managementTiles)}
          <SmartBackgroundSelector portal="customer" locale={locale} />
        </section>

        <section className="space-y-3">
          <SectionHeading
            title={isKn ? 'ಸಹಾಯ ಮತ್ತು ಮಾಹಿತಿ' : 'Help & Information'}
            eyebrow={isKn ? 'ಬೆಂಬಲ ಕೇಂದ್ರ' : 'Support centre'}
          />
          {renderTiles(helpTiles)}
        </section>

        <button
          type="button"
          onClick={() => setLogoutConfirmOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm font-extrabold text-rose-700"
        >
          <LogOut className="h-4 w-4" />
          {isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
        </button>

        <HyloTrustFooter locale={locale} variant="customer" compact className="mt-4 mb-20 sm:mb-4" />
      </main>

      {experiences.customer && (
        <CustomerBottomDock
          locale={locale}
          activeTab="account"
          user={user}
          userRole={user?.role || 'customer'}
        />
      )}

      {logoutConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-logout-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={dismissLogoutConfirm}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="customer-logout-title" className="text-base font-extrabold text-slate-900">
              {isKn ? 'ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out of HyloDirect?'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {isKn
                ? 'ನಿಮ್ಮ ಸೈನ್-ಇನ್ ಸೆಷನ್ ಕೊನೆಗೊಳ್ಳುತ್ತದೆ.'
                : 'Your secure session will end on this device.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={dismissLogoutConfirm}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700"
              >
                {isKn ? 'ರದ್ದುಮಾಡಿ' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  void logout()
                    .then(() => {
                      window.sessionStorage.setItem('hylodirect_logout_notice', '1');
                      router.replace(`/${locale}`);
                    })
                    .catch((err: unknown) => {
                      setError(err instanceof Error ? err.message : 'Unable to sign out.');
                    });
                }}
                className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white"
              >
                {isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CustomerAccountPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--hd-canvas)]" />}>
      <CustomerAccountContent />
    </Suspense>
  );
}
