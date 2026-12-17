'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Bell,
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
  ShieldCheck,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { SectionHeading } from '@/components/common/BrandUI';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { apiFetch } from '@/lib/api/client';
import { HyloAsset } from '@/components/common/HyloBrandAssets';

type Tile = {
  href: string;
  label: string;
  description: string;
  icon: typeof ReceiptText;
  tone: 'blue' | 'amber' | 'rose' | 'emerald' | 'slate';
};

export default function CustomerAccountPage() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const router = useRouter();
  const { user, ready: authReady, logout } = useAuthSession();
  const [addressCount, setAddressCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const dismissLogoutConfirm = useBackDismiss(logoutConfirmOpen, () => setLogoutConfirmOpen(false));

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      router.replace(`/${locale}/login?next=${encodeURIComponent(`/${locale}/account`)}`);
      return;
    }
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
  }, [authReady, locale, router, user]);

  const adminTiles: Tile[] =
    user?.role === 'admin'
      ? [
          {
            href: `/${locale}/admin`,
            label: isKn ? 'ಅಡ್ಮಿನ್ ಕನ್ಸೋಲ್' : 'Admin Console',
            description: isKn
              ? 'ನಗರಗಳು, ಅಂಗಡಿಗಳು, ಬಳಕೆದಾರರು, ಆಫರ್‌ಗಳು ಮತ್ತು ವಿಮರ್ಶೆಗಳನ್ನು ನಿರ್ವಹಿಸಿ'
              : 'Manage towns, store approvals, users, catalog & offers',
            icon: LayoutDashboard,
            tone: 'blue',
          },
        ]
      : [];

  const shoppingTiles: Tile[] = [
    {
      href: `/${locale}/orders`,
      label: isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'My Orders',
      description: isKn ? 'ಪ್ರಸ್ತುತ ಮತ್ತು ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಿ' : 'Track current and previous orders',
      icon: ReceiptText,
      tone: 'emerald',
    },
    {
      href: `/${locale}/checkout`,
      label: isKn ? 'ನನ್ನ ಬುಟ್ಟಿ' : 'My Cart',
      description: isKn ? 'ಉತ್ಪನ್ನಗಳು ಮತ್ತು ಮೊತ್ತವನ್ನು ಪರಿಶೀಲಿಸಿ' : 'Review products and totals',
      icon: ShoppingBag,
      tone: 'amber',
    },
    {
      href: `/${locale}/wishlist`,
      label: isKn ? 'ನನ್ನ ಇಚ್ಛಾಪಟ್ಟಿ' : 'My Wishlist',
      description: isKn ? 'ಉಳಿಸಿದ ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ' : 'View saved products',
      icon: Heart,
      tone: 'rose',
    },
    {
      href: `/${locale}/account/recently-viewed`,
      label: isKn ? 'ಇತ್ತೀಚೆಗೆ ನೋಡಿದ್ದೆ' : 'Recently Viewed',
      description: isKn ? 'ಇತ್ತೀಚೆಗಿನ ಉತ್ಪನ್ನಗಳ ಪಟ್ಟಿಗೆ ಹಿಂತಿರುಗಿ' : 'Return to recently viewed products',
      icon: Clock3,
      tone: 'blue',
    },
  ];

  const managementTiles: Tile[] = [
    {
      href: `/${locale}/account#profile`,
      label: isKn ? 'ನನ್ನ ಪ್ರೊಫೈಲ್' : 'My Profile',
      description: isKn ? 'ಖಾತೆ ವಿವರಗಳನ್ನು ನೋಡಿ' : 'View account details',
      icon: UserIcon,
      tone: 'blue',
    },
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
      tone: 'emerald',
    },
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
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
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
            className="group min-h-32 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.35)] transition hover:border-[#F59E0B] active:scale-[0.98] sm:p-4"
          >
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${toneClasses}`}>
              <Icon className="h-5 w-5" />
            </span>
            <h3 className="mt-3 text-sm font-extrabold leading-tight text-slate-900">
              {tile.label}
            </h3>
            <p className="mt-1 hidden text-xs leading-5 text-slate-500 sm:block">
              {tile.description}
            </p>
          </Link>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--hd-canvas)] pb-24">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5">
          <Link
            href={`/${locale}`}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#1E3A8A]"
          >
            <ArrowLeft className="h-4 w-4" />
            {isKn ? 'ಮುಖಪುಟ' : 'Back to market'}
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-7 px-4 py-6 sm:px-6">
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
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-bold text-[#F59E0B]">
                    {isKn ? 'ನಿಮ್ಮ ಖಾತೆ' : 'Your account'}
                  </p>
                  {user?.role === 'admin' && (
                    <span className="rounded-full bg-[#1E3A8A] px-2 py-0.5 text-[10px] font-extrabold text-[#F59E0B]">
                      {isKn ? 'ಅಡ್ಮಿನ್' : 'Admin'}
                    </span>
                  )}
                </div>
                <h1 className="mt-0.5 text-xl font-extrabold text-slate-950">
                  {isKn ? 'ನಮಸ್ಕಾರ' : 'Hello'},{' '}
                  {user?.displayName || user?.email?.split('@')[0] || 'Shopper'}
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

        {adminTiles.length > 0 && (
          <section className="space-y-3">
            <SectionHeading
              title={isKn ? 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಆಡಳಿತ' : 'Administration'}
              eyebrow={isKn ? 'ಅಡ್ಮಿನ್ ಪ್ರವೇಶ' : 'Admin access'}
            />
            {renderTiles(adminTiles)}
          </section>
        )}

        <section className="space-y-3">
          <SectionHeading
            title={isKn ? 'ಷಾಪಿಂಗ್ ಮತ್ತು ಆರ್ಡರ್‌ಗಳು' : 'Shopping & Orders'}
            eyebrow={isKn ? 'ಯಶಸ್ವಿ ಖರೀದಿ' : 'Your activity'}
          />
          {renderTiles(shoppingTiles)}
        </section>

        <section className="space-y-3">
          <SectionHeading
            title={isKn ? 'ಖಾತೆ ನಿರ್ವಹಣೆ' : 'Account Management'}
            eyebrow={isKn ? 'ವೈಯಕ್ತಿಕ ವಿವರಗಳು' : 'Personal details'}
          />
          {renderTiles(managementTiles)}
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
      </main>

      <CustomerBottomDock
        locale={locale}
        activeTab="account"
        user={user}
        userRole={user?.role || 'customer'}
      />

      {logoutConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
          onClick={dismissLogoutConfirm}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-base font-extrabold text-slate-900">
              {isKn ? 'ಸೈನ್ ಔಟ್ ಮಾಡುವಿರಾ?' : 'Sign out?'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {isKn ? 'ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಖಾತೆ ಸೆಷನ್ ಮುಗಿಯುತ್ತದೆ.' : 'Your secure account session will end.'}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="min-h-11 rounded-xl border border-slate-200 text-xs font-bold text-slate-700"
              >
                {isKn ? 'ರದ್ದು' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await logout();
                    window.sessionStorage.setItem('hylodirect_logout_notice', '1');
                    router.replace(`/${locale}`);
                  } catch {
                    setError(isKn ? 'ಸೈನ್ ಔಟ್ ವಿಫಲವಾಗಿದೆ.' : 'Sign out failed. Please try again.');
                    setLogoutConfirmOpen(false);
                  }
                }}
                className="min-h-11 rounded-xl bg-rose-600 text-xs font-bold text-white"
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
