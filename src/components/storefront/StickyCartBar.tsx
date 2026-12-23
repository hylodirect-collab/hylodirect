'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { useCart } from '@/components/customer/CartProvider';
import { formatInr, formatItemCount } from '@/lib/format/currency';

interface StickyCartBarProps {
  locale: 'en' | 'kn';
  hasBottomDock?: boolean;
  /** When set, only show the bar for this store's cart. */
  storeId?: string;
}

export function StickyCartBar({ locale, hasBottomDock, storeId }: StickyCartBarProps) {
  const isKn = locale === 'kn';
  const pathname = usePathname() || '';
  const { cart, totalCount, subtotal, totalSavings } = useCart();

  if (!cart || totalCount <= 0) return null;
  if (storeId && cart.storeId !== storeId) return null;

  const isStorefrontRoute = /^\/(en|kn)\/store\/[^/]+(\/|$)/.test(pathname);
  const dockPresent = hasBottomDock ?? !isStorefrontRoute;

  const storeLabel = (isKn ? cart.storeName.kn : cart.storeName.en) || cart.storeName.en;

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 z-40 sm:bottom-5 sm:left-auto sm:right-6 sm:max-w-md sm:px-0 ${
        dockPresent
          ? 'bottom-[calc(4.4rem+env(safe-area-inset-bottom))] px-3'
          : 'bottom-0 px-3 pb-[calc(0.65rem+env(safe-area-inset-bottom))] sm:pb-0'
      }`}
    >
      <Link
        href={`/${locale}/cart`}
        className="pointer-events-auto flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-[#1E3A8A] px-4 py-2.5 text-white shadow-xl ring-1 ring-white/15 transition hover:bg-[#14295F] active:scale-[0.99]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] text-[#14295F]">
            <ShoppingBag className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold">
              <span className="whitespace-nowrap">{formatItemCount(totalCount, locale)}</span>
              <span className="text-white/50">·</span>
              <span className="whitespace-nowrap text-sm text-[#F59E0B] tabular-nums">
                {formatInr(subtotal)}
              </span>
              {totalSavings > 0 && (
                <span className="whitespace-nowrap rounded-full bg-[#10B981] px-2 py-0.5 text-[11px] font-extrabold text-white">
                  {isKn ? `${formatInr(totalSavings)} ಉಳಿತಾಯ` : `Saved ${formatInr(totalSavings)}`}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-blue-100">{storeLabel}</p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-white/12 px-3 py-2 text-xs font-extrabold text-white">
          {isKn ? 'ಬುಟ್ಟಿ ನೋಡಿ' : 'View Cart'}
          <ArrowRight className="h-3.5 w-3.5 text-[#F59E0B]" />
        </span>
      </Link>
    </div>
  );
}
