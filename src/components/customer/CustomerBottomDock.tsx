'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Home, LayoutGrid, ReceiptText, ShoppingBag, User as UserIcon } from 'lucide-react';
import { SessionUser } from '@/components/auth/AuthSessionProvider';
import { apiFetch } from '@/lib/api/client';
import { readCart } from '@/lib/cart/storage';
import { createSignInHref } from '@/lib/auth/return-to';

interface CustomerBottomDockProps {
  locale: 'en' | 'kn';
  activeTab: 'home' | 'categories' | 'cart' | 'orders' | 'account' | 'wishlist';
  user: SessionUser | null;
  userRole: string;
}

export function CustomerBottomDock({
  locale,
  activeTab,
  user,
}: CustomerBottomDockProps) {
  const isKn = locale === 'kn';
  const router = useRouter();
  const [cartCount, setCartCount] = useState(0);
  const [activeOrdersCount, setActiveOrdersCount] = useState<number | null>(null);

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

  useEffect(() => {
    let active = true;
    let inFlight = false;
    queueMicrotask(() => {
      if (active) setActiveOrdersCount(null);
    });
    const loadActiveOrdersCount = async () => {
      if (inFlight) return;
      if (!user?.uid) {
        setActiveOrdersCount(0);
        return;
      }
      inFlight = true;
      try {
        const response = await apiFetch('/api/v1/customer/orders?limit=20', { cache: 'no-store' });
        const result = (await response.json()) as {
          orders?: Array<{ status?: string; cancellationRequested?: boolean }>;
          error?: string;
        };
        if (!response.ok) throw new Error(result.error || 'Could not load active order count.');
        if (!active) return;
        const activeStatuses = new Set([
          'PENDING_ACCEPTANCE',
          'ACCEPTED',
          'PREPARING',
          'OUT_FOR_DELIVERY',
          'READY_FOR_PICKUP',
          'DELIVERED',
          'NO_SHOW_DISPUTED',
        ]);
        setActiveOrdersCount(
          (result.orders || []).filter(
            (order) => activeStatuses.has(String(order.status || '')) || order.cancellationRequested === true
          ).length
        );
      } catch (error) {
        console.error('[customer-dock] Failed to load active order count:', error);
      } finally {
        inFlight = false;
      }
    };

    const refresh = () => {
      if (document.visibilityState === 'visible') void loadActiveOrdersCount();
    };
    void loadActiveOrdersCount();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user?.uid]);

  const navigateAccount = () => {
    if (!user) {
      router.push(createSignInHref(locale, `/${locale}/account`));
      return;
    }
    router.push(`/${locale}/account`);
  };

  const itemClass = (active: boolean) =>
    `relative flex min-h-[54px] flex-col items-center justify-center py-1.5 text-center transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1E3A8A] ${
      active ? 'text-[#1E3A8A] dark:text-blue-300' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
    }`;

  const indicatorClass = (active: boolean) =>
    `absolute top-0 left-1/2 h-[3px] w-9 -translate-x-1/2 rounded-b-full bg-[#F59E0B] transition-[transform,opacity] ${
      active ? 'scale-x-100 opacity-100' : 'scale-x-0 opacity-0'
    }`;

  return (
    <nav
      aria-label={isKn ? 'ಗ್ರಾಹಕ ಸಂಚರಣೆ' : 'Customer navigation'}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_-12px_rgba(15,23,42,0.14)] backdrop-blur-md sm:hidden"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        <Link
          href={`/${locale}`}
          prefetch
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={itemClass(activeTab === 'home')}
        >
          <span aria-hidden="true" className={indicatorClass(activeTab === 'home')} />
          <span className="relative">
            <Home className="h-5 w-5" strokeWidth={activeTab === 'home' ? 2.4 : 1.9} />
            {activeTab === 'home' && (
              <span aria-hidden="true" className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-[#F59E0B]" />
            )}
          </span>
          <span className={`mt-0.5 whitespace-nowrap text-[11px] ${activeTab === 'home' ? 'font-extrabold' : 'font-semibold'}`}>
            {isKn ? 'ಮುಖಪುಟ' : 'Home'}
          </span>
        </Link>

        <Link
          href={`/${locale}/categories`}
          prefetch
          aria-current={activeTab === 'categories' ? 'page' : undefined}
          className={itemClass(activeTab === 'categories')}
        >
          <span aria-hidden="true" className={indicatorClass(activeTab === 'categories')} />
          <LayoutGrid className="h-5 w-5" strokeWidth={activeTab === 'categories' ? 2.4 : 1.9} />
          <span className={`mt-0.5 whitespace-nowrap text-[11px] ${activeTab === 'categories' ? 'font-extrabold' : 'font-semibold'}`}>
            {isKn ? 'ವರ್ಗಗಳು' : 'Categories'}
          </span>
        </Link>

        <Link
          href={`/${locale}/cart`}
          prefetch
          aria-current={activeTab === 'cart' ? 'page' : undefined}
          className={itemClass(activeTab === 'cart')}
        >
          <span aria-hidden="true" className={indicatorClass(activeTab === 'cart')} />
          <span className="relative">
            <ShoppingBag className="h-5 w-5" strokeWidth={activeTab === 'cart' ? 2.4 : 1.9} />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold leading-none text-white tabular-nums ring-2 ring-white">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </span>
          <span className={`mt-0.5 whitespace-nowrap text-[11px] ${activeTab === 'cart' ? 'font-extrabold' : 'font-semibold'}`}>
            {isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
          </span>
        </Link>

        <Link
          href={`/${locale}/orders`}
          aria-current={activeTab === 'orders' ? 'page' : undefined}
          aria-label={
            activeOrdersCount && activeOrdersCount > 0
              ? `${isKn ? 'ಆರ್ಡರ್‌ಗಳು' : 'Orders'}, ${activeOrdersCount} ${isKn ? 'ಸಕ್ರಿಯ' : 'active'}`
              : undefined
          }
          className={itemClass(activeTab === 'orders')}
        >
          <span aria-hidden="true" className={indicatorClass(activeTab === 'orders')} />
          <span className="relative">
            <ReceiptText className="h-5 w-5" strokeWidth={activeTab === 'orders' ? 2.4 : 1.9} />
            {activeOrdersCount !== null && activeOrdersCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold leading-none text-white tabular-nums ring-2 ring-white"
              >
                {activeOrdersCount > 99 ? '99+' : activeOrdersCount}
              </span>
            )}
          </span>
          <span className={`mt-0.5 whitespace-nowrap text-[11px] ${activeTab === 'orders' ? 'font-extrabold' : 'font-semibold'}`}>
            {isKn ? 'ಆರ್ಡರ್' : 'Orders'}
          </span>
        </Link>

        <button
          type="button"
          onClick={navigateAccount}
          aria-current={activeTab === 'account' || activeTab === 'wishlist' ? 'page' : undefined}
          className={itemClass(activeTab === 'account' || activeTab === 'wishlist')}
        >
          <span aria-hidden="true" className={indicatorClass(activeTab === 'account' || activeTab === 'wishlist')} />
          <span className="relative">
            <UserIcon className="h-5 w-5" strokeWidth={activeTab === 'account' || activeTab === 'wishlist' ? 2.4 : 1.9} />
            {(activeTab === 'account' || activeTab === 'wishlist') && (
              <span aria-hidden="true" className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-[#F59E0B]" />
            )}
          </span>
          <span className={`mt-0.5 whitespace-nowrap text-[11px] ${activeTab === 'account' || activeTab === 'wishlist' ? 'font-extrabold' : 'font-semibold'}`}>
            {user
              ? isKn
                ? 'ಖಾತೆ'
                : 'Account'
              : isKn
              ? 'ಲಾಗಿನ್'
              : 'Account'}
          </span>
        </button>
      </div>
    </nav>
  );
}
