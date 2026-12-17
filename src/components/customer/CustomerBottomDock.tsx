'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Heart, Home, ReceiptText, Search, ShoppingBag, User as UserIcon } from 'lucide-react';
import { SessionUser } from '@/components/auth/AuthSessionProvider';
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
  onSearchTap,
}: CustomerBottomDockProps) {
  const isKn = locale === 'kn';
  const router = useRouter();
  const [cartCount, setCartCount] = useState(0);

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

  const navigateAccount = () => {
    if (!user) {
      router.push(`/${locale}/login?next=${encodeURIComponent(`/${locale}/account`)}`);
      return;
    }
    router.push(`/${locale}/account`);
  };

  const itemClass = (active: boolean) =>
    `relative flex flex-col items-center justify-center py-2 text-center ${
      active ? 'text-[#1E3A8A]' : 'text-slate-500'
    }`;

  const indicatorClass = (active: boolean) =>
    `absolute top-0 left-1/2 h-[3px] -translate-x-1/2 rounded-b-full transition-all ${
      active ? 'w-9 bg-[#F59E0B]' : 'w-0 bg-transparent'
    }`;

  return (
    <nav
      aria-label={isKn ? 'ಗ್ರಾಹಕ ಸಂಚರಣೆ' : 'Customer navigation'}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.12)] backdrop-blur-md sm:hidden"
    >
      <div className="mx-auto grid max-w-xl grid-cols-6">
        <Link href={`/${locale}`} className={itemClass(activeTab === 'home')}>
          <span aria-hidden="true" className={indicatorClass(activeTab === 'home')} />
          <Home className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-semibold">{isKn ? 'ಮುಖಪುಟ' : 'Home'}</span>
        </Link>

        <button
          type="button"
          onClick={() => (onSearchTap ? onSearchTap() : router.push(`/${locale}`))}
          className={itemClass(activeTab === 'search')}
        >
          <span aria-hidden="true" className={indicatorClass(activeTab === 'search')} />
          <Search className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-semibold">{isKn ? 'ಹುಡುಕಿ' : 'Search'}</span>
        </button>

        <Link href={`/${locale}/checkout`} className={itemClass(activeTab === 'cart')}>
          <span aria-hidden="true" className={indicatorClass(activeTab === 'cart')} />
          <span className="relative">
            <ShoppingBag className="h-5 w-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white">
                {cartCount}
              </span>
            )}
          </span>
          <span className="mt-1 text-[10px] font-semibold">{isKn ? 'ಬುಟ್ಟಿ' : 'Cart'}</span>
        </Link>

        <Link href={`/${locale}/wishlist`} className={itemClass(activeTab === 'wishlist')}>
          <span aria-hidden="true" className={indicatorClass(activeTab === 'wishlist')} />
          <Heart className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-semibold">{isKn ? 'ಇಚ್ಛಾಪಟ್ಟಿ' : 'Wishlist'}</span>
        </Link>

        <Link href={`/${locale}/orders`} className={itemClass(activeTab === 'orders')}>
          <span aria-hidden="true" className={indicatorClass(activeTab === 'orders')} />
          <ReceiptText className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-semibold">{isKn ? 'ಆರ್ಡರ್' : 'Orders'}</span>
        </Link>

        <button type="button" onClick={navigateAccount} className={itemClass(activeTab === 'account')}>
          <span aria-hidden="true" className={indicatorClass(activeTab === 'account')} />
          <UserIcon className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-semibold">
            {user
              ? isKn
                ? 'ಖಾತೆ'
                : 'Account'
              : isKn
              ? 'ಲಾಗಿನ್'
              : 'Sign In'}
          </span>
        </button>
      </div>
    </nav>
  );
}
