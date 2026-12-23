'use client';

import Link from 'next/link';
import { AlertCircle, ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useLocale } from 'next-intl';
import { CustomerBottomDock } from '@/components/customer/CustomerBottomDock';
import { useAuthSession } from '@/components/auth/AuthSessionProvider';
import { HyloTrustFooter } from '@/components/common/HyloTrustFooter';
import { LanguageSwitcher } from '@/components/common/LanguageSwitcher';
import { useCart } from '@/components/customer/CartProvider';
import { formatInr, formatItemCount } from '@/lib/format/currency';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import { SmoothImage } from '@/components/common/SmoothImage';

export function CartPageClient() {
  const locale = useLocale() as 'en' | 'kn';
  const isKn = locale === 'kn';
  const { user } = useAuthSession();
  const {
    cart,
    cartReady,
    cartIssue,
    retryCartStorage,
    totalCount,
    subtotal,
    totalSavings,
    updateQty,
    removeItem,
  } = useCart();

  const writeIssueNotice =
    cartIssue === 'write' ? (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4"
      >
        <p className="min-w-0 flex-1 text-sm font-medium text-amber-950">
          {isKn
            ? 'ಬುಟ್ಟಿ ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿದಿಲ್ಲ. ನಿಮ್ಮ ಬದಲಾವಣೆಗಳನ್ನು ಮರುಪ್ರಯತ್ನಿಸಿ.'
            : 'Cart changes are not saved on this device yet. Retry persistence.'}
        </p>
        <button
          type="button"
          onClick={retryCartStorage}
          className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-amber-800/30 px-4 text-sm font-bold text-amber-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-800"
        >
          {isKn ? 'ಮತ್ತೆ ಉಳಿಸಿ' : 'Retry save'}
        </button>
      </div>
    ) : null;

  const content = !cartReady ? (
    <div role="status" className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
      <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-[#1E3A8A]" />
      <p className="mt-4 text-sm font-medium text-slate-600">
        {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿಯನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…' : 'Loading your cart…'}
      </p>
    </div>
  ) : cartIssue && cartIssue !== 'write' ? (
    <section
      role="alert"
      className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-center"
    >
      <AlertCircle className="mx-auto h-8 w-8 text-amber-800" aria-hidden="true" />
      <h2 className="mt-3 text-lg font-bold text-slate-950">
        {isKn ? 'ಉಳಿಸಿದ ಬುಟ್ಟಿಯನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ' : 'Your saved cart could not be read'}
      </h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-700">
        {cartIssue === 'invalid'
          ? isKn
            ? 'ಹಾನಿಗೊಂಡ ಸ್ಥಳೀಯ ಬುಟ್ಟಿ ಡೇಟಾವನ್ನು ತೆರವುಗೊಳಿಸಲಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Invalid local cart data was cleared. Retry to confirm your cart is available.'
          : isKn
            ? 'ಬ್ರೌಸರ್ ಸಂಗ್ರಹಣೆ ಲಭ್ಯವಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'
            : 'Browser storage is currently unavailable. Please retry.'}
      </p>
      <button
        type="button"
        onClick={retryCartStorage}
        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1E3A8A] px-5 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A]"
      >
        {isKn ? 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ' : 'Retry'}
      </button>
    </section>
  ) : !cart || totalCount === 0 ? (
    <div className="space-y-4">
      {writeIssueNotice}
      <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center">
        <ShoppingBag className="mx-auto h-10 w-10 text-[#1E3A8A]" aria-hidden="true" />
        <h2 className="mt-3 text-xl font-bold text-slate-950">
          {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿ ಖಾಲಿಯಾಗಿದೆ' : 'Your cart is empty'}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಗಳಿಂದ ವಸ್ತುಗಳನ್ನು ಸೇರಿಸಿ.' : 'Add items from local stores to get started.'}
        </p>
        <Link
          href={`/${locale}/stores`}
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A]"
        >
          {isKn ? 'ಅಂಗಡಿಗಳನ್ನು ನೋಡಿ' : 'Browse stores'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>
    </div>
  ) : (
    <div className="space-y-4">
      {writeIssueNotice}

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-slate-100 p-4 sm:p-5">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {isKn ? 'ಒಂದು ಅಂಗಡಿಯ ಬುಟ್ಟಿ' : 'One-store cart'}
            </p>
            <h2 className="mt-1 truncate text-base font-bold text-slate-950">
              {sanitizeCustomerDisplayLabel(
                (isKn ? cart.storeName.kn : cart.storeName.en) || cart.storeName.en,
                isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
              )}
            </h2>
          </div>
          <Link
            href={`/${locale}/store/${encodeURIComponent(cart.storeId)}`}
            className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-xl px-3 text-sm font-bold text-[#1E3A8A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
          >
            {isKn ? 'ಇನ್ನಷ್ಟು ಸೇರಿಸಿ' : 'Add more'}
          </Link>
        </div>

        <ul className="divide-y divide-slate-100">
          {cart.items.map((item) => {
            const name = sanitizeCustomerDisplayLabel(
              (isKn ? item.name.kn : item.name.en) || item.name.en,
              isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
            );
            const productHref =
              item.isCombo && item.bundleId
                ? `/${locale}/store/${encodeURIComponent(cart.storeId)}#bundle-${encodeURIComponent(item.bundleId)}`
                : item.storeItemId
                  ? `/${locale}/store/${encodeURIComponent(cart.storeId)}/product/${encodeURIComponent(item.storeItemId)}`
                  : null;
            const thumbContent = item.imageUrl ? (
              <SmoothImage
                src={item.imageUrl}
                fallbackSrc="/assets/placeholders/products/default-product.svg"
                alt=""
                className="h-full w-full"
                imageClassName="object-contain p-1"
              />
            ) : (
              <ShoppingBag className="m-auto h-7 w-7 text-slate-400" />
            );
            const metaContent = (
              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-600">
                <span className="font-semibold">
                  {item.isCombo
                    ? isKn
                      ? `ಕಾಂಬೊ · ${formatItemCount(item.bundleConstituents?.length || 0, locale)}`
                      : `Combo · ${formatItemCount(item.bundleConstituents?.length || 0, locale)}`
                    : item.unit}
                </span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap font-extrabold text-[#1E3A8A] tabular-nums">
                  {formatInr(item.sellingPrice)}
                </span>
                {item.mrp > item.sellingPrice && (
                  <>
                    <span className="whitespace-nowrap text-slate-400 line-through tabular-nums">
                      {formatInr(item.mrp)}
                    </span>
                    <span className="whitespace-nowrap rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                      {isKn
                        ? `ಉಳಿತಾಯ ${formatInr(item.mrp - item.sellingPrice)}`
                        : `Save ${formatInr(item.mrp - item.sellingPrice)}`}
                    </span>
                  </>
                )}
              </div>
            );

            return (
              <li key={item.storeItemId} className="p-3 sm:p-3.5">
                <div className="flex items-start gap-2.5">
                  {productHref ? (
                    <Link
                      href={productHref}
                      className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                    >
                      {thumbContent}
                    </Link>
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50">
                      <ShoppingBag className="h-6 w-6 text-slate-400" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {productHref ? (
                          <Link
                            href={productHref}
                            className="block min-w-0 focus-visible:outline-none"
                          >
                            <span className="line-clamp-2 text-sm font-extrabold leading-snug text-slate-950 hover:text-[#1E3A8A]">
                              {name}
                            </span>
                            {metaContent}
                          </Link>
                        ) : (
                          <>
                            <p className="line-clamp-2 text-sm font-extrabold leading-snug text-slate-950">
                              {name}
                            </p>
                            {metaContent}
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          removeItem(item.storeItemId);
                        }}
                        aria-label={isKn ? `${name} ತೆಗೆದುಹಾಕಿ` : `Remove ${name}`}
                        className="hd-hit-expand inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="inline-flex h-8 shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            updateQty(item.storeItemId, -1);
                          }}
                          aria-label={isKn ? `${name} ಪ್ರಮಾಣ ಕಡಿಮೆ ಮಾಡಿ` : `Decrease ${name} quantity`}
                          className="hd-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-l-lg text-slate-700 hover:bg-slate-100"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span aria-live="polite" className="min-w-6 text-center text-xs font-extrabold tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            updateQty(item.storeItemId, 1);
                          }}
                          aria-label={isKn ? `${name} ಪ್ರಮಾಣ ಹೆಚ್ಚಿಸಿ` : `Increase ${name} quantity`}
                          className="hd-hit-expand inline-flex h-8 w-8 items-center justify-center rounded-r-lg text-slate-700 hover:bg-slate-100"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="whitespace-nowrap text-right text-sm font-extrabold text-slate-950 tabular-nums">
                        {formatInr(item.sellingPrice * item.qty)}
                      </p>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 text-sm text-slate-700">
          <span>
            {isKn ? 'ಉಪಮೊತ್ತ' : 'Subtotal'} ({formatItemCount(totalCount, locale)})
          </span>
          <span className="whitespace-nowrap font-bold tabular-nums text-slate-950">
            {formatInr(subtotal)}
          </span>
        </div>
        {totalSavings > 0 && (
          <div className="mt-2 flex items-center justify-between gap-3 text-sm font-semibold text-emerald-800">
            <span>{isKn ? 'ನಿಮ್ಮ ಉಳಿತಾಯ' : 'Your savings'}</span>
            <span className="whitespace-nowrap tabular-nums">{formatInr(-totalSavings)}</span>
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          {isKn
            ? 'ಅಂಗಡಿ ನಿಮ್ಮ ಆರ್ಡರ್ ಒಪ್ಪಿದ ನಂತರವೇ ಪಾವತಿ ವಿವರಗಳು ಮುಂದಿನ ಹಂತದಲ್ಲಿ ತೋರಿಸಲಾಗುತ್ತವೆ.'
            : 'Payment details are shown after the store accepts your order.'}
        </p>
        <Link
          href={`/${locale}/checkout`}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-4 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A]"
        >
          {isKn ? 'ಚೆಕ್‌ಔಟ್‌ಗೆ ಮುಂದುವರಿಯಿರಿ' : 'Continue to checkout'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>
    </div>
  );

  return (
    <div className="min-h-screen min-h-[100svh] bg-slate-50 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 max-w-5xl items-center justify-between gap-3 px-4">
          <Link
            href={`/${locale}`}
            className="rounded-xl text-base font-extrabold tracking-tight text-[#1E3A8A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E3A8A]"
          >
            Hylo<span className="text-[#F59E0B]">Direct</span>
          </Link>
          <LanguageSwitcher compact />
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">
            {isKn ? 'ನಿಮ್ಮ ಬುಟ್ಟಿ' : 'Your cart'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿಯಿಂದ ಆಯ್ಕೆ ಮಾಡಿದ ವಸ್ತುಗಳು.' : 'Items selected from your local store.'}
          </p>
        </div>
        {content}
        <HyloTrustFooter locale={locale} compact />
      </main>
      <CustomerBottomDock locale={locale} activeTab="cart" user={user} userRole={user?.role || 'customer'} />
    </div>
  );
}
