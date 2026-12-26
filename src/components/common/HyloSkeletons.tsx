'use client';

import type { HTMLAttributes } from 'react';
import { SmoothImage } from './SmoothImage';

export function HyloSkeleton({
  className = '',
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={`hd-skeleton rounded-xl ${className}`}
      {...props}
    />
  );
}

export function HyloTextSkeleton({
  className = '',
  width = 'w-full',
}: {
  className?: string;
  width?: string;
}) {
  return <HyloSkeleton className={`h-3 ${width} ${className}`} />;
}

export function HyloImageSkeleton({ className = '' }: { className?: string }) {
  return <HyloSkeleton className={`aspect-square ${className}`} />;
}

export function HyloButtonSkeleton({ className = '' }: { className?: string }) {
  return <HyloSkeleton className={`h-11 ${className}`} />;
}

export function HyloCardSkeleton({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 ${className}`}>
      <HyloImageSkeleton className="mb-3 aspect-[4/3] w-full rounded-xl" />
      <HyloTextSkeleton width="w-3/4" className="mb-2" />
      <HyloTextSkeleton width="w-1/2" />
    </div>
  );
}

export function HyloBannerSkeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`hd-skeleton-brand relative flex min-h-[164px] w-full flex-col justify-between overflow-hidden rounded-3xl border border-blue-100/80 dark:border-slate-800 p-5 sm:min-h-[184px] ${className}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 space-y-2.5">
          <div className="h-5 w-24 rounded-full bg-white/70 dark:bg-slate-900/70" />
          <div className="h-6 w-3/4 max-w-[260px] rounded-xl bg-white/70 dark:bg-slate-900/70" />
          <div className="h-4 w-2/3 max-w-[220px] rounded-lg bg-white/55 dark:bg-slate-800/60" />
        </div>
        <div className="h-20 w-20 shrink-0 rounded-2xl bg-white/65 dark:bg-slate-800/70 sm:h-24 sm:w-24" />
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="h-7 w-28 rounded-xl bg-white/65 dark:bg-slate-800/70" />
        <div className="h-8 w-32 rounded-xl bg-white/75 dark:bg-slate-900/75" />
      </div>
    </div>
  );
}

export function HyloCarouselBannerSkeleton({
  count = 2,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div aria-hidden="true" aria-busy="true" className={`flex gap-3 overflow-hidden ${className}`}>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className={`shrink-0 ${count > 1 ? 'w-[86%] sm:w-[420px]' : 'w-full'}`}
        >
          <HyloBannerSkeleton />
        </div>
      ))}
    </div>
  );
}

function HyloShimmerImageInner({
  initialSrc,
  alt,
  fallbackSrc,
  className,
  imgClassName,
  loading,
}: {
  initialSrc: string;
  alt: string;
  fallbackSrc: string;
  className: string;
  imgClassName: string;
  loading: 'lazy' | 'eager';
}) {
  return (
    <SmoothImage
      src={initialSrc}
      alt={alt}
      fallbackSrc={fallbackSrc}
      className={className}
      imageClassName={imgClassName}
      loading={loading}
    />
  );
}

export function HyloShimmerImage({
  src,
  alt,
  fallbackSrc = '/assets/placeholders/products/default-product.svg',
  className = '',
  imgClassName = '',
  loading = 'lazy',
}: {
  src?: string | null;
  alt: string;
  fallbackSrc?: string;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
}) {
  const initialSrc = src?.trim() || fallbackSrc;
  return (
    <HyloShimmerImageInner
      initialSrc={initialSrc}
      alt={alt}
      fallbackSrc={fallbackSrc}
      className={className}
      imgClassName={imgClassName}
      loading={loading}
    />
  );
}

export function HyloCategorySkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-6 lg:grid-cols-8">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex w-[74px] shrink-0 flex-col items-center gap-1.5 sm:w-auto">
          <div className="hd-skeleton-brand h-16 w-16 rounded-2xl sm:h-18 sm:w-18" />
          <HyloSkeleton className="h-3 w-14 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function HyloProductCardSkeleton({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 ${className}`}>
      <HyloImageSkeleton className="mb-3 aspect-square w-full rounded-xl" />
      <HyloTextSkeleton width="w-4/5" className="mb-2" />
      <HyloTextSkeleton width="w-2/5" className="mb-3" />
      <div className="flex items-center justify-between gap-3">
        <HyloTextSkeleton width="w-16" />
        <HyloSkeleton className="h-9 w-20 rounded-xl" />
      </div>
    </div>
  );
}

export function HyloProductListingSkeleton({
  count = 6,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div aria-hidden="true" aria-busy="true" className={`grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 ${className}`}>
      {Array.from({ length: count }).map((_, index) => (
        <HyloProductCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function HyloProductDetailSkeleton() {
  return (
    <div aria-hidden="true" aria-busy="true" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,.95fr)]">
        <HyloImageSkeleton className="h-[320px] w-full rounded-3xl sm:h-[420px]" />
        <div className="space-y-4">
          <HyloTextSkeleton width="w-24" />
          <HyloTextSkeleton width="w-4/5" className="h-7" />
          <HyloTextSkeleton width="w-3/5" />
          <HyloTextSkeleton width="w-32" className="h-6" />
          <div className="grid grid-cols-3 gap-2">
            <HyloSkeleton className="h-12 rounded-xl" />
            <HyloSkeleton className="h-12 rounded-xl" />
            <HyloSkeleton className="h-12 rounded-xl" />
          </div>
          <HyloTextSkeleton width="w-full" />
          <HyloTextSkeleton width="w-11/12" />
          <div className="grid grid-cols-2 gap-3 pt-2">
            <HyloButtonSkeleton className="rounded-xl" />
            <HyloButtonSkeleton className="rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function HyloCartSkeleton() {
  return (
    <div aria-hidden="true" aria-busy="true" className="space-y-3">
      {[1, 2, 3].map((item) => (
        <div key={item} className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <HyloSkeleton className="h-16 w-16 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <HyloTextSkeleton width="w-4/5" />
            <HyloTextSkeleton width="w-2/5" />
          </div>
          <HyloSkeleton className="h-9 w-20 shrink-0 rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function HyloCheckoutSkeleton() {
  return (
    <div aria-hidden="true" aria-busy="true" className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <HyloTextSkeleton width="w-48" className="h-6" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <HyloTextSkeleton width="w-36" className="mb-4" />
            <div className="grid gap-3 sm:grid-cols-2">
              <HyloSkeleton className="h-12 rounded-xl" />
              <HyloSkeleton className="h-12 rounded-xl" />
              <HyloSkeleton className="h-12 rounded-xl sm:col-span-2" />
              <HyloSkeleton className="h-12 rounded-xl" />
              <HyloSkeleton className="h-12 rounded-xl" />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <HyloTextSkeleton width="w-28" className="mb-3" />
            <HyloCartSkeleton />
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <HyloTextSkeleton width="w-32" className="mb-5" />
          <HyloTextSkeleton width="w-full" className="mb-3" />
          <HyloTextSkeleton width="w-3/4" className="mb-3" />
          <HyloTextSkeleton width="w-4/5" className="mb-6" />
          <HyloButtonSkeleton className="w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function HyloAccountSkeleton() {
  return (
    <div aria-hidden="true" aria-busy="true" className="space-y-5">
      <div className="flex items-center gap-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <HyloSkeleton className="h-14 w-14 shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <HyloTextSkeleton width="w-24" />
          <HyloTextSkeleton width="w-3/5" className="h-5" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="h-32 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <HyloSkeleton className="h-10 w-10 rounded-xl" />
            <HyloTextSkeleton width="w-3/4" className="mt-4" />
            <HyloTextSkeleton width="w-1/2" className="mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function HyloOrderSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden="true" aria-busy="true" className="space-y-3">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <HyloTextSkeleton width="w-36" />
              <HyloTextSkeleton width="w-4/5" />
            </div>
            <HyloSkeleton className="h-7 w-24 rounded-full" />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <HyloTextSkeleton />
            <HyloTextSkeleton />
            <HyloTextSkeleton />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HyloProfileSkeleton() {
  return (
    <div aria-hidden="true" aria-busy="true" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 6 }).map((_, index) => (
          <HyloSkeleton key={index} className="h-12 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function HyloAdminSkeleton() {
  return (
    <div aria-hidden="true" aria-busy="true" className="min-h-screen bg-[#F8FAFC] dark:bg-slate-950 px-4 py-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <HyloSkeleton className="h-14 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="h-28 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <HyloSkeleton className="h-7 w-7 rounded-lg" />
              <HyloTextSkeleton width="w-3/4" className="mt-4" />
              <HyloTextSkeleton width="w-1/2" className="mt-2" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <HyloTextSkeleton width="w-40" className="mb-5" />
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="grid grid-cols-4 gap-3 border-t border-slate-100 dark:border-slate-800 py-4">
              <HyloTextSkeleton />
              <HyloTextSkeleton />
              <HyloTextSkeleton />
              <HyloTextSkeleton />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HyloWishlistSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" aria-busy="true" className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
          <HyloSkeleton className="h-16 w-16 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <HyloTextSkeleton width="w-4/5" />
            <HyloTextSkeleton width="w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─── Standardized Store Owner & Admin Portal Shimmer Components ─── */

export function HyloShimmer({
  className = '',
  brand = true,
  ...props
}: HTMLAttributes<HTMLDivElement> & { brand?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`${brand ? 'hd-skeleton-brand' : 'hd-skeleton'} rounded-xl ${className}`}
      {...props}
    />
  );
}

export function DashboardCardSkeleton({
  count = 4,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      aria-busy="true"
      className={`grid grid-cols-2 gap-3 lg:grid-cols-4 ${className}`}
    >
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <HyloShimmer className="h-8 w-8 rounded-xl" />
            <HyloShimmer className="h-5 w-14 rounded-full" brand={false} />
          </div>
          <HyloShimmer className="mt-4 h-6 w-20 rounded-lg" />
          <HyloShimmer className="mt-2 h-3 w-3/4 rounded-md" brand={false} />
        </div>
      ))}
    </div>
  );
}

export function ImageSkeleton({ className = '' }: { className?: string }) {
  return <HyloShimmer className={`aspect-square w-full rounded-2xl ${className}`} />;
}

export function BannerSkeleton({ className = '' }: { className?: string }) {
  return <HyloBannerSkeleton className={className} />;
}

export function ProfileSkeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      aria-busy="true"
      className={`rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ${className}`}
    >
      <div className="flex items-center gap-3.5">
        <HyloShimmer className="h-14 w-14 shrink-0 rounded-2xl" />
        <div className="min-w-0 flex-1 space-y-2">
          <HyloShimmer className="h-4 w-40 rounded-md" />
          <HyloShimmer className="h-3 w-56 rounded-md" brand={false} />
        </div>
        <HyloShimmer className="h-8 w-24 rounded-full" />
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <HyloShimmer className="h-14 rounded-2xl" brand={false} />
        <HyloShimmer className="h-14 rounded-2xl" brand={false} />
        <HyloShimmer className="h-14 rounded-2xl" brand={false} />
      </div>
    </div>
  );
}

export function ProductCardSkeleton({ className = '' }: { className?: string }) {
  return <HyloProductCardSkeleton className={className} />;
}

export function ProductGridSkeleton({
  count = 8,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return <HyloProductListingSkeleton count={count} className={className} />;
}

export function ProductListSkeleton({
  count = 5,
  className = '',
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div aria-hidden="true" aria-busy="true" className={`space-y-2.5 ${className}`}>
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5"
        >
          <HyloShimmer className="h-14 w-14 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <HyloShimmer className="h-3.5 w-2/3 max-w-[240px] rounded-md" />
            <HyloShimmer className="h-3 w-1/2 max-w-[180px] rounded-md" brand={false} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <HyloShimmer className="h-8 w-16 rounded-xl" brand={false} />
            <HyloShimmer className="h-8 w-20 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({
  rows = 5,
  cols = 4,
  className = '',
}: {
  rows?: number;
  cols?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      aria-busy="true"
      className={`overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${className}`}
    >
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/70 px-4 py-3">
        <HyloShimmer className="h-4 w-36 rounded-md" />
        <HyloShimmer className="h-8 w-28 rounded-xl" brand={false} />
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800 p-4">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            className="grid gap-3 py-3"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((__, cIdx) => (
              <HyloShimmer
                key={cIdx}
                brand={cIdx === 0}
                className={`h-3.5 rounded-md ${cIdx === 0 ? 'w-4/5' : 'w-2/3'}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function FormSkeleton({
  fields = 6,
  className = '',
}: {
  fields?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      aria-busy="true"
      className={`space-y-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ${className}`}
    >
      <div className="space-y-1.5">
        <HyloShimmer className="h-5 w-44 rounded-md" />
        <HyloShimmer className="h-3 w-72 rounded-md" brand={false} />
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2">
        {Array.from({ length: fields }).map((_, idx) => (
          <div key={idx} className="space-y-1.5">
            <HyloShimmer className="h-3 w-24 rounded-md" brand={false} />
            <HyloShimmer className="h-11 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <HyloShimmer className="h-10 w-24 rounded-xl" brand={false} />
        <HyloShimmer className="h-10 w-36 rounded-xl" />
      </div>
    </div>
  );
}

export function ChartSkeleton({ className = '' }: { className?: string }) {
  const heights = ['42%', '68%', '55%', '84%', '62%', '92%', '74%'];
  return (
    <div
      aria-hidden="true"
      aria-busy="true"
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <HyloShimmer className="h-4 w-40 rounded-md" />
          <HyloShimmer className="h-3 w-28 rounded-md" brand={false} />
        </div>
        <HyloShimmer className="h-8 w-24 rounded-xl" brand={false} />
      </div>
      <div className="mt-6 flex h-40 items-end gap-2.5 px-1">
        {heights.map((h, i) => (
          <HyloShimmer key={i} className="flex-1 rounded-t-xl" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

export function PageSectionSkeleton({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" aria-busy="true" className={`space-y-4 ${className}`}>
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-1.5">
          <HyloShimmer className="h-3 w-24 rounded-md" brand={false} />
          <HyloShimmer className="h-6 w-52 rounded-lg" />
        </div>
        <HyloShimmer className="h-9 w-28 rounded-xl" />
      </div>
      <DashboardCardSkeleton count={4} />
      <TableSkeleton rows={4} cols={4} />
    </div>
  );
}
