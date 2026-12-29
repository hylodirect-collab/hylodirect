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

  const navItemClass = (active: boolean) =>
    `relative flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center rounded-full px-1 py-1 text-center transition duration-150 ease-out active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent ${
      active
        ? 'bg-info-surface text-brand dark:text-info'
        : 'text-ink-secondary hover:text-ink'
    }`;

  return (
    <nav
      aria-label={isKn ? 'ಗ್ರಾಹಕ ಸಂಚರಣೆ' : 'Customer navigation'}
      className="fixed inset-x-3 bottom-[max(0.625rem,env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-full border border-line bg-surface/95 p-1.5 shadow-sm backdrop-blur-sm sm:hidden"
    >
      <div className="flex items-center gap-1">
        <Link
          href={`/${locale}`}
          prefetch
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={navItemClass(activeTab === 'home')}
        >
          <Home className="h-4 w-4 shrink-0" strokeWidth={activeTab === 'home' ? 2 : 1.75} aria-hidden="true" />
          <span className={`truncate text-xs leading-[1.5] ${activeTab === 'home' ? 'font-bold' : 'font-medium'}`}>
            {isKn ? 'ಹೋಮ್' : 'Home'}
          </span>
        </Link>

        <Link
          href={`/${locale}/categories`}
          prefetch
          aria-current={activeTab === 'categories' ? 'page' : undefined}
          className={navItemClass(activeTab === 'categories')}
        >
          <LayoutGrid className="h-4 w-4 shrink-0" strokeWidth={activeTab === 'categories' ? 2 : 1.75} aria-hidden="true" />
          <span className={`truncate text-xs leading-[1.5] ${activeTab === 'categories' ? 'font-bold' : 'font-medium'}`}>
            {isKn ? 'ವರ್ಗ' : 'Explore'}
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
          className={navItemClass(activeTab === 'orders')}
        >
          <span className="relative">
            <ReceiptText className="h-4 w-4 shrink-0" strokeWidth={activeTab === 'orders' ? 2 : 1.75} aria-hidden="true" />
            {activeOrdersCount !== null && activeOrdersCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-danger"
              />
            )}
          </span>
          <span className={`truncate text-xs leading-[1.5] ${activeTab === 'orders' ? 'font-bold' : 'font-medium'}`}>
            {isKn ? 'ಆರ್ಡರ್' : 'Orders'}
          </span>
        </Link>

        <button
          type="button"
          onClick={navigateAccount}
          aria-current={activeTab === 'account' || activeTab === 'wishlist' ? 'page' : undefined}
          className={navItemClass(activeTab === 'account' || activeTab === 'wishlist')}
        >
          <UserIcon
            className="h-4 w-4 shrink-0"
            strokeWidth={activeTab === 'account' || activeTab === 'wishlist' ? 2 : 1.75}
            aria-hidden="true"
          />
          <span className={`truncate text-xs leading-[1.5] ${activeTab === 'account' || activeTab === 'wishlist' ? 'font-bold' : 'font-medium'}`}>
            {isKn ? 'ಖಾತೆ' : 'Account'}
          </span>
        </button>

        {/* Pinned high-contrast Cart action pill on right */}
        <Link
          href={`/${locale}/cart`}
          prefetch
          aria-current={activeTab === 'cart' ? 'page' : undefined}
          aria-label={
            cartCount > 0
              ? `${isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}, ${cartCount}`
              : isKn
                ? 'ಬುಟ್ಟಿ'
                : 'Cart'
          }
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand px-3.5 text-white transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            activeTab === 'cart' ? 'ring-2 ring-accent' : ''
          }`}
        >
          <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span className="text-xs font-bold leading-[1.5] tabular-nums">
            {cartCount > 0 ? (cartCount > 99 ? '99+' : cartCount) : isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}
          </span>
        </Link>
      </div>
    </nav>
  );
}
