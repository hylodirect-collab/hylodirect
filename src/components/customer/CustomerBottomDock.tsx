'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Home,
  Heart,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Search,
  ShoppingBag,
  Store,
  User as UserIcon,
  X,
} from 'lucide-react';
import { SessionUser, useAuthSession } from '@/components/auth/AuthSessionProvider';
import { useBackDismiss } from '@/components/navigation/BackNavigationProvider';
import { readCart } from '@/lib/cart/storage';

interface CustomerBottomDockProps {
  locale: 'en' | 'kn';
  activeTab: 'home' | 'search' | 'cart' | 'wishlist' | 'orders' | 'account';
  user: SessionUser | null;
  userRole: string;
  onSearchTap?: () => void;
}

export function CustomerBottomDock({
  locale,
  activeTab,
  user,
  userRole,
  onSearchTap,
}: CustomerBottomDockProps) {
  const isKn = locale === 'kn';
  const router = useRouter();
  const { logout } = useAuthSession();
  const [cartCount, setCartCount] = useState(0);
  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const dismissAccountSheet = useBackDismiss(accountSheetOpen, () => setAccountSheetOpen(false));
  const dismissLogoutConfirm = useBackDismiss(
    logoutConfirmOpen,
    () => setLogoutConfirmOpen(false)
  );

  useEffect(() => {
    const readCartCount = () => {
      const parsed = readCart(user?.uid);
      const total = (parsed?.items || []).reduce((sum, item) => sum + Number(item.qty || 0), 0);
      setCartCount(total);
    };

    readCartCount();
    window.addEventListener('storage', readCartCount);
    window.addEventListener('hylodirect:cart-changed', readCartCount);
    window.addEventListener('focus', readCartCount);
    return () => {
      window.removeEventListener('storage', readCartCount);
      window.removeEventListener('hylodirect:cart-changed', readCartCount);
      window.removeEventListener('focus', readCartCount);
    };
  }, [user?.uid]);

  const handleAccountTap = () => {
    if (!user) {
      router.push(`/${locale}/login`);
      return;
    }
    setAccountSheetOpen(true);
  };

  return (
    <>
      <nav
        aria-label="Customer navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.12)] backdrop-blur-md sm:hidden"
      >
        <div className="mx-auto grid max-w-xl grid-cols-6">
          {/* Home */}
          <Link
            href={`/${locale}`}
            className="relative flex flex-col items-center justify-center py-2 text-center"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
                activeTab === 'home' ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
              }`}
            />
            <Home
              className={`h-5 w-5 ${
                activeTab === 'home' ? 'text-[#1E3A8A]' : 'text-slate-500'
              }`}
            />
            <span
              className={`mt-1 text-[10px] ${
                activeTab === 'home'
                  ? 'font-extrabold text-[#1E3A8A]'
                  : 'font-semibold text-slate-500'
              }`}
            >
              {isKn ? 'ಮುಖಪುಟ' : 'Home'}
            </span>
          </Link>

          {/* Search */}
          <button
            type="button"
            onClick={() => {
              if (onSearchTap) {
                onSearchTap();
              } else {
                router.push(`/${locale}`);
              }
            }}
            className="relative flex flex-col items-center justify-center py-2 text-center"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
                activeTab === 'search' ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
              }`}
            />
            <Search
              className={`h-5 w-5 ${
                activeTab === 'search' ? 'text-[#1E3A8A]' : 'text-slate-500'
              }`}
            />
            <span
              className={`mt-1 text-[10px] ${
                activeTab === 'search'
                  ? 'font-extrabold text-[#1E3A8A]'
                  : 'font-semibold text-slate-500'
              }`}
            >
              {isKn ? 'ಹುಡುಕಿ' : 'Search'}
            </span>
          </button>

          {/* Cart */}
          <Link
            href={`/${locale}/checkout`}
            className="relative flex flex-col items-center justify-center py-2 text-center"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
                activeTab === 'cart' ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
              }`}
            />
            <div className="relative">
              <ShoppingBag
                className={`h-5 w-5 ${
                  activeTab === 'cart' ? 'text-[#1E3A8A]' : 'text-slate-500'
                }`}
              />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white shadow-2xs">
                  {cartCount}
                </span>
              )}
            </div>
            <span
              className={`mt-1 text-[10px] ${
                activeTab === 'cart'
                  ? 'font-extrabold text-[#1E3A8A]'
                  : 'font-semibold text-slate-500'
              }`}
            >
              {isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
            </span>
          </Link>

          {/* Wishlist */}
          <Link
            href={`/${locale}/wishlist`}
            className="relative flex flex-col items-center justify-center py-2 text-center"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
                activeTab === 'wishlist' ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
              }`}
            />
            <Heart
              className={`h-5 w-5 ${
                activeTab === 'wishlist' ? 'text-rose-600' : 'text-slate-500'
              }`}
            />
            <span
              className={`mt-1 text-[10px] ${
                activeTab === 'wishlist'
                  ? 'font-extrabold text-[#1E3A8A]'
                  : 'font-semibold text-slate-500'
              }`}
            >
              {isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Saved'}
            </span>
          </Link>

          {/* Orders */}
          <Link
            href={`/${locale}/orders`}
            className="relative flex flex-col items-center justify-center py-2 text-center"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
                activeTab === 'orders' ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
              }`}
            />
            <ReceiptText
              className={`h-5 w-5 ${
                activeTab === 'orders' ? 'text-[#1E3A8A]' : 'text-slate-500'
              }`}
            />
            <span
              className={`mt-1 text-[10px] ${
                activeTab === 'orders'
                  ? 'font-extrabold text-[#1E3A8A]'
                  : 'font-semibold text-slate-500'
              }`}
            >
              {isKn ? 'ಆರ್ಡರ್' : 'Orders'}
            </span>
          </Link>

          {/* Account */}
          <button
            type="button"
            onClick={handleAccountTap}
            className="relative flex flex-col items-center justify-center py-2 text-center"
          >
            <span
              aria-hidden="true"
              className={`absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
                activeTab === 'account' ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
              }`}
            />
            <UserIcon
              className={`h-5 w-5 ${
                activeTab === 'account' ? 'text-[#1E3A8A]' : 'text-slate-500'
              }`}
            />
            <span
              className={`mt-1 text-[10px] ${
                activeTab === 'account'
                  ? 'font-extrabold text-[#1E3A8A]'
                  : 'font-semibold text-slate-500'
              }`}
            >
              {user ? (isKn ? 'ಖಾತೆ' : 'Account') : isKn ? 'ಲಾಗಿನ್' : 'Sign In'}
            </span>
          </button>
        </div>
      </nav>

      {/* Account Bottom Sheet (Logged-in Users) */}
      {accountSheetOpen && user && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center"
          onClick={dismissAccountSheet}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-sm font-extrabold text-slate-900">
                  {user.displayName || user.email?.split('@')[0] || 'HyloDirect Shopper'}
                </p>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={dismissAccountSheet}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {accountNotice && (
                <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  {accountNotice}
                </div>
              )}

              <Link
                href={`/${locale}/wishlist`}
                onClick={dismissAccountSheet}
                className="flex items-center gap-2.5 rounded-xl border border-rose-100 bg-rose-50/60 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-rose-50"
              >
                <Heart className="h-4 w-4 text-rose-500" />
                <span>{isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}</span>
              </Link>

              <Link
                href={`/${locale}/account`}
                onClick={dismissAccountSheet}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <UserIcon className="h-4 w-4 text-[#1E3A8A]" />
                <span>{isKn ? 'ಖಾತೆ ವಿವರಗಳು' : 'Account settings'}</span>
              </Link>

              <Link
                href={`/${locale}/account`}
                onClick={dismissAccountSheet}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <UserIcon className="h-4 w-4 text-[#1E3A8A]" />
                <span>{isKn ? 'ನನ್ನ ವಿಳಾಸಗಳು' : 'My Addresses'}</span>
              </Link>

              <Link
                href={`/${locale}/checkout`}
                onClick={dismissAccountSheet}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <ShoppingBag className="h-4 w-4 text-[#F59E0B]" />
                <span>{isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}</span>
              </Link>

              <Link
                href={`/${locale}/orders`}
                onClick={dismissAccountSheet}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100"
              >
                <ReceiptText className="h-4 w-4 text-[#10B981]" />
                <span>{isKn ? 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು' : 'My Orders'}</span>
              </Link>

              {(userRole === 'admin' || userRole === 'vendor') && (
                <Link
                  href={userRole === 'admin' ? `/${locale}/admin` : `/${locale}/vendor/dashboard`}
                  onClick={dismissAccountSheet}
                  className="flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-bold text-[#1E3A8A]"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  <span>
                    {userRole === 'admin'
                      ? 'Admin Console'
                      : isKn
                      ? 'ನನ್ನ ಅಂಗಡಿ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'
                      : 'Store Owner Dashboard'}
                  </span>
                </Link>
              )}

              <Link
                href={`/${locale}/partner`}
                onClick={() => setAccountSheetOpen(false)}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <Store className="h-4 w-4 text-[#F59E0B]" />
                <span>{isKn ? 'ಅಂಗಡಿ ಪಾರ್ಟ್ನರ್ ಪೋರ್ಟಲ್' : 'Store Owner Partner Portal'}</span>
              </Link>

              {[
                isKn ? 'ಅಧಿಸೂಚನೆಗಳು' : 'Notifications',
                isKn ? 'ಸಹಾಯ ಮತ್ತು ಬೆಂಬಲ' : 'Help & Support',
                isKn ? 'ಗೌಪ್ಯತಾ ನೀತಿ' : 'Privacy Policy',
                isKn ? 'ನಿಬಂಧನೆಗಳು' : 'Terms & Conditions',
                isKn ? 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' : 'Settings',
              ].map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() =>
                    setAccountNotice(
                      isKn
                        ? `${label} ವೈಶಿಷ್ಟ್ಯವನ್ನು ಸದ್ಯಕ್ಕೆ ನಿರ್ವಹಿಸಲಾಗುತ್ತಿದೆ.`
                        : `${label} is coming soon.`
                    )
                  }
                  className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <span className="h-4 w-4 rounded-full bg-slate-100" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(true)}
                className="flex w-full items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="h-4 w-4" />
                <span>{isKn ? 'ಸೈನ್ ಔಟ್' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {logoutConfirmOpen && user && (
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
              {isKn
                ? 'ನಿಮ್ಮ ಸುರಕ್ಷಿತ ಖಾತೆ ಸೆಷನ್ ಅನ್ನು ಮುಗಿಸಲಾಗುತ್ತದೆ.'
                : 'Your secure account session will end.'}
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
                    setLogoutConfirmOpen(false);
                    setAccountSheetOpen(false);
                    router.replace(`/${locale}`);
                  } catch {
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
    </>
  );
}
