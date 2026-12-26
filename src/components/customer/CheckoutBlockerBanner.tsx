'use client';

import Link from 'next/link';
import { AlertCircle, ArrowRight, Plus, ShoppingBag, Store, Trash2 } from 'lucide-react';
import type { CheckoutBlocker } from '@/lib/orders/checkout-validation';

interface Props {
  blocker: CheckoutBlocker;
  locale: 'en' | 'kn';
  storeId?: string;
  onAction?: (action: NonNullable<CheckoutBlocker['recovery']>) => void;
  className?: string;
}

export function CheckoutBlockerBanner({
  blocker,
  locale,
  storeId,
  onAction,
  className = '',
}: Props) {
  const isRose = blocker.severity === 'rose';

  const cardCls = isRose
    ? 'border-rose-200 dark:border-rose-800/70 bg-rose-50/90 dark:bg-rose-950/60 text-rose-950 dark:text-rose-200'
    : 'border-amber-200 dark:border-amber-700/70 bg-amber-50/95 dark:bg-amber-950/55 text-amber-950 dark:text-amber-200';
  const iconCls = isRose
    ? 'text-rose-600 dark:text-rose-400'
    : 'text-amber-600 dark:text-amber-400';
  const subCls = isRose
    ? 'text-rose-800/90 dark:text-rose-100/90'
    : 'text-amber-900/90 dark:text-amber-100/90';
  const btnCls = isRose
    ? 'bg-rose-700 text-white hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500'
    : 'bg-[#1E3A8A] text-[#F59E0B] hover:bg-[#14295F]';

  const renderIcon = () => {
    switch (blocker.recovery) {
      case 'ADD_ITEMS':
        return <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'SWITCH_PICKUP':
        return <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'BACK_TO_MARKET':
        return <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      case 'CLEAR_COUPON':
        return <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
      default:
        return <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    }
  };

  const renderRecoveryControl = () => {
    if (!blocker.recovery || !blocker.recoveryLabel) return null;

    if (blocker.recovery === 'ADD_ITEMS' && storeId) {
      return (
        <Link
          href={`/${locale}/store/${encodeURIComponent(storeId)}`}
          className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold shadow-2xs transition ${btnCls}`}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{blocker.recoveryLabel.replace(/^\+\s*/, '')}</span>
        </Link>
      );
    }

    if (blocker.recovery === 'BACK_TO_MARKET') {
      return (
        <Link
          href={`/${locale}`}
          className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold shadow-2xs transition ${btnCls}`}
        >
          {renderIcon()}
          <span>{blocker.recoveryLabel}</span>
        </Link>
      );
    }

    if (!onAction) return null;

    return (
      <button
        type="button"
        onClick={() => onAction(blocker.recovery!)}
        className={`inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-extrabold shadow-2xs transition ${btnCls}`}
      >
        {renderIcon()}
        <span>{blocker.recoveryLabel}</span>
      </button>
    );
  };

  return (
    <div
      role="alert"
      className={`flex flex-col gap-2.5 rounded-2xl border p-3 sm:flex-row sm:items-center sm:justify-between ${cardCls} ${className}`}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs font-extrabold leading-tight">{blocker.title}</p>
          <p className={`text-[11px] font-semibold leading-snug ${subCls}`}>{blocker.message}</p>
        </div>
      </div>
      {renderRecoveryControl() && (
        <div className="flex shrink-0 pl-6 sm:pl-0">{renderRecoveryControl()}</div>
      )}
    </div>
  );
}
