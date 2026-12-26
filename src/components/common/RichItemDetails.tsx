'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronUp, Package } from 'lucide-react';
import { SmoothImage } from '@/components/common/SmoothImage';
import type { BundleConstituent } from '@/types/phase4';

interface RichItemDetailsProps {
  locale: 'en' | 'kn';
  storeId: string;
  productId?: string;
  bundleId?: string;
  name: string;
  unit?: string;
  qty: number;
  unitPrice: number;
  mrp?: number;
  imageUrl?: string;
  isCombo?: boolean;
  bundleConstituents?: BundleConstituent[];
  trailing?: ReactNode;
  className?: string;
}

export function RichItemDetails({
  locale,
  storeId,
  productId,
  bundleId,
  name,
  unit,
  qty,
  unitPrice,
  mrp,
  imageUrl,
  isCombo = false,
  bundleConstituents,
  trailing,
  className = '',
}: RichItemDetailsProps) {
  const [expanded, setExpanded] = useState(false);
  const isKn = locale === 'kn';
  const canNavigate = Boolean(storeId && (isCombo ? bundleId : productId));
  const href = isCombo
    ? `/${locale}/store/${encodeURIComponent(storeId)}#bundle-${encodeURIComponent(bundleId || '')}`
    : `/${locale}/store/${encodeURIComponent(storeId)}/product/${encodeURIComponent(productId || '')}`;
  const fallback = '/assets/placeholders/products/default-product.svg';
  const savings =
    typeof mrp === 'number' && mrp > unitPrice ? (mrp - unitPrice) * qty : 0;
  const lineTotal = unitPrice * qty;

  const title = canNavigate ? (
    <Link
      href={href}
      className="line-clamp-2 text-sm font-extrabold text-slate-950 dark:text-slate-50 hover:text-[#1E3A8A] dark:hover:text-blue-300 hover:underline"
    >
      {name}
    </Link>
  ) : (
    <p className="line-clamp-2 text-sm font-extrabold text-slate-950 dark:text-slate-50">{name}</p>
  );

  return (
    <div className={`flex min-w-0 flex-1 gap-3 ${className}`}>
      {canNavigate ? (
        <Link
          href={href}
          aria-label={name}
          className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80"
        >
          {imageUrl ? (
            <SmoothImage
              src={imageUrl}
              fallbackSrc={fallback}
              alt=""
              className="h-full w-full"
              imageClassName="object-contain p-1"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400" aria-hidden="true">
              <Package className="h-7 w-7" />
            </div>
          )}
        </Link>
      ) : (
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80">
          {imageUrl ? (
            <SmoothImage
              src={imageUrl}
              fallbackSrc={fallback}
              alt=""
              className="h-full w-full"
              imageClassName="object-contain p-1"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400" aria-hidden="true">
              <Package className="h-7 w-7" />
            </div>
          )}
        </div>
      )}

      <div className="min-w-0 flex-1">
        {title}
        <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          {isCombo ? (isKn ? 'ಕಾಂಬೊ' : 'Combo') : unit || (isKn ? 'ಗಾತ್ರ ಲಭ್ಯವಿಲ್ಲ' : 'Unit unavailable')}
          {isCombo && bundleConstituents?.length ? ` · ${bundleConstituents.length} ${isKn ? 'ವಸ್ತುಗಳು' : 'items'}` : ''}
          {' · '}
          {isKn ? `ಪ್ರಮಾಣ ${qty}` : `Qty ${qty}`}
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
          <span className="text-sm font-extrabold text-[#1E3A8A] dark:text-blue-300 tabular-nums">₹{unitPrice} each</span>
          {typeof mrp === 'number' && mrp > unitPrice && (
            <>
              <span className="text-xs text-slate-400 line-through tabular-nums">₹{mrp}</span>
              <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                {isKn ? `₹${savings} ಉಳಿತಾಯ` : `Save ₹${savings}`}
              </span>
            </>
          )}
        </div>
        {isCombo && bundleConstituents && bundleConstituents.length > 0 && (
          <div className="mt-1.5">
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              aria-expanded={expanded}
              className="inline-flex min-h-11 items-center gap-1 text-xs font-bold text-[#1E3A8A] dark:text-blue-300"
            >
              {expanded ? (isKn ? 'ಕಾಂಬೊ ಐಟಂಗಳನ್ನು ಮರೆಮಾಡಿ' : 'Hide combo items') : (isKn ? 'ಕಾಂಬೊ ಐಟಂಗಳನ್ನು ನೋಡಿ' : 'View combo items')}
              {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {expanded && (
              <ul className="mt-1 space-y-1 rounded-xl bg-slate-50 dark:bg-slate-800/80 p-2 text-xs text-slate-700 dark:text-slate-300">
                {bundleConstituents.map((item) => (
                  <li key={`${item.storeItemId}-${item.qtyPerBundle}`}>
                    {item.qtyPerBundle}× {(locale === 'kn' ? item.name.kn : item.name.en) || item.name.en} ({item.unit})
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="mt-1 text-sm font-extrabold text-slate-950 dark:text-slate-50 tabular-nums">
          {isKn ? 'ಮೊತ್ತ' : 'Line total'} ₹{lineTotal}
        </p>
      </div>
      {trailing}
    </div>
  );
}
