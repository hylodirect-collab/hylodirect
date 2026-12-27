'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Clock3, Minus, Plus, Star, Store, Truck, X } from 'lucide-react';
import { HyloShimmerImage } from '@/components/common/HyloSkeletons';
import { useCart } from '@/components/customer/CartProvider';
import { WishlistButton } from '@/components/customer/WishlistButton';
import { ShareProductButton } from '@/components/customer/ShareProductButton';
import { DEFAULT_PRODUCT_PLACEHOLDER, resolveProductImage } from '@/lib/media/product-images';
import { formatInr } from '@/lib/format/currency';
import { hasDisplayableRating } from '@/lib/ratings/constants';
import { sanitizeCustomerDisplayLabel } from '@/lib/store/customer-display';
import type { CatalogSearchItem } from '@/types/inventory';

interface Props {
  item: CatalogSearchItem | null;
  locale: 'en' | 'kn';
  cityId: string;
  returnTo: string;
  onClose: () => void;
}

export function QuickProductPreviewModal({ item, locale, cityId, returnTo, onClose }: Props) {
  const isKn = locale === 'kn';
  const router = useRouter();
  const { getItemQty, addItem, updateQty } = useCart();

  if (!item) return null;

  const qty = getItemQty(item.id);
  const name = sanitizeCustomerDisplayLabel(
    (isKn ? item.nameKn : item.nameEn) || item.nameEn,
    isKn ? 'ಸ್ಥಳೀಯ ಉತ್ಪನ್ನ' : 'Local product'
  );
  const storeName = sanitizeCustomerDisplayLabel(
    (isKn ? item.storeNameKn : item.storeNameEn) || item.storeNameEn,
    isKn ? 'ಸ್ಥಳೀಯ ಅಂಗಡಿ' : 'Local store'
  );
  const productHref = `/${locale}/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.id)}?returnTo=${encodeURIComponent(returnTo)}`;

  const handleAdd = () => {
    if (!item.storeIsOpen) return;
    addItem({
      storeItemId: item.id,
      masterItemId: item.masterItemId || item.id,
      storeId: item.storeId,
      storeName: { en: item.storeNameEn, kn: item.storeNameKn },
      cityId,
      categoryId: item.categoryId,
      name: { en: item.nameEn, kn: item.nameKn },
      unit: item.unit,
      imageUrl: item.imageUrl,
      mrp: item.mrp,
      sellingPrice: item.sellingPrice,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-preview-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative bg-slate-50 dark:bg-slate-800/80 p-6">
          <button
            type="button"
            onClick={onClose}
            aria-label={isKn ? 'ಮುಚ್ಚಿ' : 'Close'}
            className="absolute top-3 right-3 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5">
            <WishlistButton itemId={item.id} locale={locale} className="h-8 w-8 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm" />
            <ShareProductButton
              productPath={`/${locale}/store/${encodeURIComponent(item.storeId)}/product/${encodeURIComponent(item.id)}`}
              productName={name}
              unit={item.unit}
              price={item.sellingPrice}
              locale={locale}
              className="h-8 w-8 border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm"
            />
          </div>
          <div className="mx-auto flex h-44 w-44 items-center justify-center">
            <HyloShimmerImage
              src={resolveProductImage(item.imageUrl, 'detail')}
              fallbackSrc={DEFAULT_PRODUCT_PLACEHOLDER}
              alt={name}
              loading="eager"
              className="h-full w-full rounded-2xl bg-white dark:bg-slate-900"
              imgClassName="object-contain p-1.5"
            />
          </div>
          {item.discountPercent > 0 && (
            <span className="absolute bottom-3 left-3 rounded-lg bg-[#10B981] px-2.5 py-1 text-xs font-extrabold text-white">
              {item.discountPercent}% {isKn ? 'ರಿಯಾಯಿತಿ' : 'OFF'}
            </span>
          )}
        </div>

        <div className="space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 text-[#1E3A8A] dark:text-blue-300">
              <Store className="h-3.5 w-3.5" />
              {storeName}
            </span>
            {hasDisplayableRating(item.averageRating, item.reviewCount) ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-xs font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B]" />
                {item.averageRating!.toFixed(1)} ({item.reviewCount})
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                {isKn ? 'ಹೊಸದು' : 'New'}
              </span>
            )}
          </div>

          <div>
            <h2 id="quick-preview-title" className="text-lg font-extrabold text-slate-950 dark:text-slate-50">
              {name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {item.unit} • {(isKn ? item.categoryNameKn : item.categoryNameEn) || item.categoryNameEn}
            </p>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="whitespace-nowrap text-xl font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">
              {formatInr(item.sellingPrice)}
            </span>
            {item.mrp > item.sellingPrice && (
              <span className="whitespace-nowrap text-sm text-slate-400 line-through tabular-nums">
                {formatInr(item.mrp)}
              </span>
            )}
            {item.savingsInr > 0 && (
              <span className="whitespace-nowrap text-xs font-bold text-emerald-700 dark:text-emerald-300">
                ({isKn ? `${formatInr(item.savingsInr)} ಉಳಿತಾಯ` : `Save ${formatInr(item.savingsInr)}`})
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1">
              <Truck className="h-3.5 w-3.5 text-[#1E3A8A] dark:text-blue-300" />
              {item.hasOwnDelivery
                ? item.freeDeliveryMinCart > 0
                  ? isKn
                    ? `₹${item.freeDeliveryMinCart}+ ಉಚಿತ ಡೆಲಿವರಿ`
                    : `Free delivery above ₹${item.freeDeliveryMinCart}`
                  : isKn
                    ? `ಡೆಲಿವರಿ ₹${item.deliveryFee}`
                    : `Delivery ₹${item.deliveryFee}`
                : isKn
                  ? 'ಸೆಲ್ಫ್-ಪಿಕಪ್ / ರನ್ನರ್'
                  : 'Pickup / Runner delivery'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-emerald-800 dark:text-emerald-300">
              <Clock3 className="h-3.5 w-3.5" />
              {isKn
                ? `ಪಿಕಪ್ ~${item.pickupPrepMinutes || 15} ನಿ.`
                : `Ready in ~${item.pickupPrepMinutes || 15}m`}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/45 px-2.5 py-1 text-[#1E3A8A] dark:text-blue-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isKn ? 'ಒಪ್ಪಿದ ನಂತರ UPI' : 'Pay UPI after confirm'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            {!item.storeIsOpen ? (
              <div className="col-span-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 py-3 text-center text-xs font-bold text-rose-700 dark:text-rose-300">
                {isKn ? 'ಈ ಅಂಗಡಿ ಪ್ರಸ್ತುತ ಮುಚ್ಚಿದೆ' : 'Store is currently closed'}
              </div>
            ) : qty > 0 ? (
              <>
                <div className="inline-flex h-11 items-center justify-between rounded-xl bg-[#1E3A8A] px-2 text-white">
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, -1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#14295F]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="text-sm font-extrabold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, 1)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[#14295F]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(`/${locale}/checkout`);
                  }}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] text-xs font-extrabold text-[#14295F] hover:bg-amber-400"
                >
                  {isKn ? 'ಬುಟ್ಟಿ / ಖರೀದಿಸಿ' : 'Buy Now'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleAdd}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] text-xs font-extrabold text-[#F59E0B] hover:bg-[#14295F]"
                >
                  <Plus className="h-4 w-4" />
                  {isKn ? 'ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿ' : 'Add to Cart'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleAdd();
                    onClose();
                    router.push(`/${locale}/checkout`);
                  }}
                  className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#F59E0B] text-xs font-extrabold text-[#14295F] hover:bg-amber-400"
                >
                  {isKn ? 'ಈಗಲೇ ಖರೀದಿಸಿ' : 'Buy Now'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          <Link
            href={productHref}
            onClick={onClose}
            className="block pt-1 text-center text-xs font-bold text-[#1E3A8A] dark:text-blue-300 hover:underline"
          >
            {isKn ? 'ಸಂಪೂರ್ಣ ವಿವರಗಳು, ವಿಧಗಳು & ವಿಮರ್ಶೆಗಳನ್ನು ನೋಡಿ →' : 'View full details, variants & reviews →'}
          </Link>
        </div>
      </div>
    </div>
  );
}
